const mib = 1024 * 1024;
export const maxFileMb = 640000;
export const chunkSize = (bytes, minimumMiB = 5) => Math.max(minimumMiB, Math.ceil(bytes / (10000 * mib))) * mib;

export function inviteUsage(drop, counts, bytes) {
    const uploadedCount = counts[drop.id] || 0;
    // Older, already-used invitations had no byte ledger.
    const shared = drop.sharedBudget || uploadedCount === 0 || bytes[drop.id] !== undefined;
    return {uploadedCount, totalBytes:shared ? drop.maxFileMb * mib : null, uploadedBytes:shared ? bytes[drop.id] || 0 : null};
}

export async function storePart(session, number, request, length) {
    if (length > 8 * mib) return session.uploadPart(number, request.body);
    const bytes = await request.arrayBuffer();
    if (bytes.byteLength !== length) throw new Error("Incomplete upload part");
    return session.uploadPart(number, bytes);
}

// Bind each receipt to its invitation, object, upload and declared byte count.
async function ticketKey(env) {
    return crypto.subtle.importKey("raw", new TextEncoder().encode("drop-parts-v1:" + env.GITHUB_PAT), {name:"HMAC", hash:"SHA-256"}, false, ["sign","verify"]);
}

export async function receivePart(request, env, drop, action, objects, filename, reply) {
    if (!env.FILES || !drop.multipart) return reply({error:"请使用此链接原有的上传方式。"}, 400);
    const encode = value => new TextEncoder().encode(value);
    const key = await ticketKey(env);
    if (action === "start") {
        const {size} = await request.json();
        if (!Number.isSafeInteger(size) || size <= 0 || size > drop.maxFileMb * mib) return reply({error:"文件超出此链接的单文件上限。"}, 413);
        const {counts,bytes} = await objects.dropUsage(env);
        const usage = inviteUsage(drop, counts, bytes);
        if (usage.totalBytes !== null && size > usage.totalBytes - usage.uploadedBytes) return reply({error:"此链接剩余总容量不足。"},413);
        if (drop.maxFiles && usage.uploadedCount >= drop.maxFiles) return reply({error:"收件数量已满。"}, 410);
        const id = crypto.randomUUID();
        const session = await env.FILES.createMultipartUpload("files/" + id, {customMetadata:{
            name:filename, size:String(size), folderId:drop.folderId || "", date:new Date().toISOString(),
        }});
        const partBytes = chunkSize(size);
        const payload = btoa(JSON.stringify([id,session.uploadId,size,partBytes]));
        const sig = await crypto.subtle.sign("HMAC",key,encode(drop.id + "." + payload));
        return reply({ticket:payload + "." + btoa(String.fromCharCode(...new Uint8Array(sig))), partBytes});
    }
    let id, uploadId, size, partBytes;
    try {
        const [payload,sig] = (request.headers.get("X-Drop-Session") || "").split(".");
        if (!await crypto.subtle.verify("HMAC",key,Uint8Array.from(atob(sig),c=>c.charCodeAt(0)),encode(drop.id + "." + payload))) throw Error();
        [id,uploadId,size,partBytes] = JSON.parse(atob(payload));
        // Invitations already uploading at deployment used the previous 8 MiB minimum.
        partBytes ??= chunkSize(size, 8);
    } catch { return reply({error:"上传会话无效。"}, 403); }
    const objectKey = "files/" + id;
    const session = env.FILES.resumeMultipartUpload(objectKey,uploadId);
    const count = Math.ceil(size / partBytes);
    if (action === "part") {
        const n = Number(new URL(request.url).searchParams.get("part"));
        const expected = Math.min(partBytes,size-(n-1)*partBytes);
        if (!Number.isInteger(n) || n<1 || n>count || !request.body || Number(request.headers.get("Content-Length"))!==expected) return reply({error:"分片长度无效。"},400);
        return reply(await storePart(session,n,request,expected));
    }
    if (action === "abort") { await session.abort(); return reply({ok:true}); }
    const {parts} = await request.json();
    if (!Array.isArray(parts) || parts.length!==count || !parts.every((p,i)=>p?.partNumber===i+1 && typeof p.etag==="string")) return reply({error:"分片清单不完整。"},400);
    let object = await env.FILES.head(objectKey);
    if (!object) {
        await session.complete(parts);
        object = await env.FILES.head(objectKey);
    }
    if (!object || object.size!==size) return reply({error:"无法确认文件大小。"},503);
    try {
        const [entry] = await objects.registerFiles(env,[{id,size,meta:object.customMetadata}],drop);
        return reply({ok:true,name:entry.name,size,uploadedCount:entry.uploadedCount,uploadedBytes:entry.uploadedBytes});
    } catch (e) {
        if (!["DROP_FULL","DROP_BYTES"].includes(e.code)) throw e;
        await env.FILES.delete(objectKey);
        if (e.code==="DROP_BYTES") return reply({error:"此链接剩余总容量不足。"},413);
        return reply({error:"收件数量已满。"},410);
    }
}
