import {maxFileMb, chunkSize, storePart, inviteUsage} from "./drop-parts.js";
import {getR2UsageReport, abortIncompleteMultipartUploads} from "./r2-usage.js";
import {AwsV4Signer} from "aws4fetch";

const partBytes = 8 * 1024 * 1024;
const maxParts = 10000;
const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
const key = id => "files/" + id;

export const directUploadAvailable = env => Boolean(env.FILES && env.R2_ACCOUNT_ID && env.R2_BUCKET_NAME && env.R2_ACCESS_KEY_ID && env.R2_SECRET_ACCESS_KEY);

async function signPart(env, id, uploadId, number, size) {
  const target = new URL("https://" + env.R2_ACCOUNT_ID + ".r2.cloudflarestorage.com/" + env.R2_BUCKET_NAME + "/" + key(id));
  target.search = new URLSearchParams({uploadId, partNumber:String(number), "X-Amz-Expires":"300"});
  const signer = new AwsV4Signer({url:target, method:"PUT", service:"s3", region:"auto", signQuery:true,
    accessKeyId:env.R2_ACCESS_KEY_ID, secretAccessKey:env.R2_SECRET_ACCESS_KEY,
    headers:{"content-length":String(size)}, allHeaders:true});
  return (await signer.sign()).url.href;
}

export async function serveObject(request, env, item, headers) {
  if (!env.FILES || !uuid.test(item.id)) return new Response(null, {status: 404, headers});
  const range = request.headers.get("Range");
  let offset = 0, length = item.size;
  if (range) {
    const match = /^bytes=(\d*)-(\d*)$/.exec(range);
    if (match && (match[1] || match[2])) {
      offset = match[1] ? Number(match[1]) : Math.max(0, item.size - Number(match[2]));
      const end = match[1] && match[2] ? Math.min(item.size - 1, Number(match[2])) : item.size - 1;
      length = end - offset + 1;
      if (!Number.isSafeInteger(offset) || length <= 0) {
        headers.set("Content-Range", "bytes */" + item.size);
        return new Response(null, {status: 416, headers});
      }
    }
  }
  const partial = length !== item.size || offset !== 0 || (range && /^bytes=(?:\d+-\d*|-\d+)$/.test(range));
  const obj = await env.FILES.get(key(item.id), partial ? {range: {offset, length}} : undefined);
  if (!obj) return new Response(null, {status: 404, headers});
  headers.set("Content-Type", "application/octet-stream");
  headers.set("Content-Disposition", "attachment; filename*=UTF-8''" + encodeURIComponent(item.name).replace(/['()*]/g,c=>"%"+c.charCodeAt(0).toString(16)));
  headers.set("Cache-Control", "private, no-store");
  headers.set("X-Content-Type-Options", "nosniff");
  headers.set("Content-Security-Policy", "sandbox; default-src 'none'");
  headers.set("Accept-Ranges", "bytes");
  headers.set("Access-Control-Expose-Headers", "Accept-Ranges, Content-Range, ETag");
  if (obj.httpEtag) headers.set("ETag", obj.httpEtag);
  headers.set("Content-Length", String(length));
  if (partial) headers.set("Content-Range", `bytes ${offset}-${offset+length-1}/${item.size}`);
  return new Response(obj.body, {status: partial ? 206 : 200, headers});
}

// Source of truth for ownership, visibility and filenames remains the private catalog.
export function objectStorage({githubApi, toBase64, requireOwnerSession, corsHeaders, jsonResponse}) {
  async function editCatalog(env, edit) {
    const repo = env.PRIVATE_REPO || "wuyan-vault-data";
    for (let attempt = 0; attempt < 4; attempt++) {
      const info = await githubApi(env, repo, "contents/vault.json?ref=main&t=" + Date.now()).catch(error => {
        if (error.status !== 404) throw error;
        return null;
      });
      const bytes = !info ? null : info.encoding === "base64"
        ? Uint8Array.from(atob(info.content), c => c.charCodeAt(0))
        : await githubApi(env, repo, "git/blobs/" + info.sha, "GET", undefined, true);
      const catalog = bytes ? JSON.parse(new TextDecoder().decode(bytes)) : {};
      catalog.files ||= [];
      const result = edit(catalog);
      if (!result.changed) return result.value;
      try {
        await githubApi(env, repo, "contents/vault.json", "PUT", {
          message: "Update object storage directory", content: toBase64(new TextEncoder().encode(JSON.stringify(catalog))),
          ...(info ? {sha: info.sha} : {}),
        });
        return result.value;
      } catch (error) {
        if (![409,422].includes(error.status) || attempt === 3) throw error;
      }
    }
  }

  function registerFiles(env, files, drop) {
    return editCatalog(env, catalog => {
      const existing = new Map(catalog.files.map(item => [item.id, item]));
      const folders = new Set(catalog.folders?.map(folder => folder.id));
      let changed = false;
      const entries = files.map(({id, size, meta}) => {
        if (existing.has(id)) return existing.get(id);
        if (!meta || size !== Number(meta.size)) throw new Error("Object size mismatch");
        const folderId = folders.has(meta.folderId) ? meta.folderId : "";
        const item = {id, storage: "r2", size, name: meta.name, date: meta.date, folderId, isPublic: false};
        if (drop) {
          catalog.dropCounts ||= {};
          const count = catalog.dropCounts[drop.id] || 0;
          if (drop.maxFiles && count >= drop.maxFiles) throw Object.assign(new Error("Drop full"), {code:"DROP_FULL"});
          catalog.dropBytes ||= {};
          const usage = inviteUsage(drop, catalog.dropCounts, catalog.dropBytes);
          if (usage.totalBytes !== null) {
            if (size > usage.totalBytes - usage.uploadedBytes) throw Object.assign(new Error("Drop quota reached"), {code:"DROP_BYTES"});
            catalog.dropBytes[drop.id] = usage.uploadedBytes + size;
          }
          catalog.dropCounts[drop.id] = count + 1;
        }
        catalog.files.push(item);
        changed = true;
        return item;
      });
      return {changed, value: drop ? entries.map(item=>({...item,...inviteUsage(drop,catalog.dropCounts,catalog.dropBytes || {})})) : entries};
    });
  }

  async function register(env, id, object, meta = object.customMetadata) {
    const [entry] = await registerFiles(env, [{id, size:object.size, meta}]);
    return entry;
  }

  async function saveDrop(env, bytes, name, folderId) {
    const id = crypto.randomUUID();
    const customMetadata = {
      name, size: String(bytes.byteLength), folderId: folderId || "", date: new Date().toISOString(),
    };
    const obj = await env.FILES.put(key(id), bytes, {customMetadata});
    return register(env, id, obj, customMetadata);
  }

  async function handle(request, env) {
    const url = new URL(request.url);
    const path = url.pathname.slice("/api/storage/".length);
    const reply = (data, status = 200) => jsonResponse(request, env, data, status);
    if (!env.FILES) return reply({error: "R2 存储尚未启用。"}, 503);
    // A native browser POST starts a streamed private download without putting the session in a URL.
    const download = /^download\/([a-f0-9-]+)$/.exec(path);
    let authRequest = request;
    if (download && request.method === "POST") {
      if (!request.headers.get("Content-Type")?.startsWith("application/x-www-form-urlencoded")) return reply({}, 400);
      const form = new URLSearchParams(await request.text());
      authRequest = new Request(request.url, {headers: {Authorization: "Bearer " + form.get("session")}});
    }
    if (!await requireOwnerSession(authRequest, env)) return reply({error: "请使用云端密码重新登录。"}, 401);
    if (path === "usage" && request.method === "GET") {
      const fresh = url.searchParams.get("fresh") === "1";
      return reply(await getR2UsageReport(env, { fresh }));
    }
    if (path === "usage/abort-incomplete" && request.method === "POST") {
      const body = await request.json().catch(() => ({}));
      const force = Boolean(body?.force);
      const targetKey = typeof body?.key === "string" ? body.key.trim().slice(0, 256) : "";
      return reply(await abortIncompleteMultipartUploads(env, { force, targetKey }));
    }
    if (download && ["POST","GET"].includes(request.method)) {
      const item = await editCatalog(env, c => ({value: c.files.find(f => f.id === download[1] && f.storage === "r2")}));
      return item ? serveObject(request, env, item, corsHeaders(request, env)) : reply({}, 404);
    }
    if (path === "documents" && request.method === "POST") {
      const length = Number(request.headers.get("Content-Length"));
      if (!length || length > partBytes + 65536) return reply({error:"这批文件过大。"}, 413);
      const form = await request.formData();
      const folderId = form.get("folderId");
      form.delete("folderId");
      const files = Array.from(form);
      if (typeof folderId !== "string" || folderId.length > 128 || !files.length || files.length > 16 ||
          new Set(files.map(([id]) => id)).size !== files.length ||
          files.some(([id, file]) => !uuid.test(id) || !(file instanceof File) || !file.name.trim() || file.name.length > 255) ||
          files.reduce((total, [, file]) => total + file.size, 0) > partBytes) return reply({error:"文件信息无效。"}, 400);
      const stored = [], failed = [];
      for (let start = 0; start < files.length; start += 4) {
        const group = files.slice(start, start + 4);
        const writes = await Promise.allSettled(group.map(async ([id, file]) => {
          const meta = {name:file.name, size:String(file.size), folderId, date:new Date().toISOString()};
          // A retried request uses the same IDs. Never overwrite previously uploaded bytes.
          let object = await env.FILES.put(key(id), await file.arrayBuffer(), {
            customMetadata: meta, onlyIf: new Headers({"If-None-Match":"*"}),
          });
          if (!object) {
            object = await env.FILES.head(key(id));
            if (object?.customMetadata?.name !== file.name) throw new Error("Object mismatch");
          }
          if (object.size !== file.size) throw new Error("Object size mismatch");
          return {id, size:object.size, meta};
        }));
        writes.forEach((write, i) => {
          if (write.status === "fulfilled") stored.push(write.value);
          else failed.push(group[i][0]);
        });
      }
      return reply({entries:stored.length ? await registerFiles(env, stored) : [], failed});
    }
    if (path === "uploads" && request.method === "POST") {
      const {name, size, folderId, signFirst} = await request.json();
      if (!Number.isSafeInteger(size) || size < 0 || size > maxFileMb * 1024 * 1024 || typeof name !== "string" || !name.trim() || name.length > 255 || (folderId && (typeof folderId !== "string" || folderId.length > 128))) return reply({error: "文件大小或名称无效。"}, 400);
      const id = crypto.randomUUID();
      const customMetadata = {name, size: String(size), folderId: folderId || "", date: new Date().toISOString()};
      if (!size) return reply({entry: await register(env, id, await env.FILES.put(key(id), "", {customMetadata}), customMetadata)});
      const {uploadId} = await env.FILES.createMultipartUpload(key(id), {customMetadata});
      const partBytes = chunkSize(size);
      const session = {id, uploadId, partBytes};
      if (signFirst === true && directUploadAvailable(env)) {
        const count = Math.min(6, Math.ceil(size / partBytes));
        session.urls = await Promise.all(Array.from({length:count}, (_, i) =>
          signPart(env, id, uploadId, i + 1, Math.min(partBytes, size - i * partBytes))));
      }
      return reply(session);
    }
    const upload = /^uploads\/([\da-f-]+)\/(part|sign-part|complete|abort)$/.exec(path);
    if (upload && uuid.test(upload[1])) {
      const [, id, action] = upload;
      const uploadId = url.searchParams.get("uploadId");
      if (!uploadId) return reply({}, 400);
      if (action === "sign-part" && request.method === "POST") {
        if (!directUploadAvailable(env)) return reply({error:"直传签名尚未配置。"}, 503);
        const {number, size} = await request.json();
        if (!Number.isSafeInteger(number) || number < 1 || number > maxParts ||
            !Number.isSafeInteger(size) || size < 1 || size > 64 * 1024 * 1024) return reply({error:"分片无效。"}, 400);
        return reply({url:await signPart(env, id, uploadId, number, size)});
      }
      const session = env.FILES.resumeMultipartUpload(key(id), uploadId);
      if (action === "part" && request.method === "PUT") {
        const number = Number(request.headers.get("X-Upload-Part") || url.searchParams.get("part"));
        const len = Number(request.headers.get("Content-Length"));
        if (!Number.isInteger(number) || number < 1 || number > maxParts || len <= 0 || len > 64 * 1024 * 1024 || !request.body) return reply({error:"分片大小无效。"}, 400);
        return reply(await storePart(session,number,request,len));
      }
      if (action === "complete" && request.method === "POST") {
        const {parts} = await request.json();
        if (!Array.isArray(parts) || !parts.length || parts.length > maxParts || !parts.every((p,i)=>p.partNumber === i+1 && typeof p.etag === "string")) return reply({}, 400);
        let obj = await env.FILES.head(key(id));
        if (!obj) {
          await session.complete(parts);
          obj = await env.FILES.head(key(id));
        }
        if (!obj) return reply({error:"暂时无法确认上传结果，请重试。"},503);
        return reply(await register(env, id, obj));
      }
      if (action === "abort" && request.method === "DELETE") {
        await session.abort();
        return reply({ok: true});
      }
    }
    if (path === "delete" && request.method === "POST") {
      const {ids} = await request.json();
      if (!Array.isArray(ids) || !ids.length || !ids.every(id=>uuid.test(id))) return reply({}, 400);
      const selected = new Set(ids);
      // Deletes are idempotent. A stale directory read must not skip a requested object.
      const keys = Array.from(selected, key);
      for (let i=0; i<keys.length; i+=1000) await env.FILES.delete(keys.slice(i,i+1000));
      return reply(await editCatalog(env, c => {
        const matches = c.files.filter(f=>selected.has(f.id) && f.storage === "r2");
        c.files = c.files.filter(f=>!selected.has(f.id) || f.storage !== "r2");
        // Verify the catalog SHA even when this read predates a just-finished upload.
        return {changed: true, value: {deleted: matches.length, unpublished: matches.filter(f=>f.isPublic).length}};
      }));
    }
    return reply({}, 404);
  }
  return {handle, saveDrop, registerFiles, dropUsage:env=>editCatalog(env,c=>({value:{counts:c.dropCounts || {},bytes:c.dropBytes || {}}}))};
}
