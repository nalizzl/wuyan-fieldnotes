import {transferLanes} from './transfer-parts.js';

const rangeUnit = 2 * 1024 * 1024;

// At most six contiguous ranges, including for multi-GiB objects. Each request goes
// through the normal visibility/session check. A 200 response to the first range
// is already the full file and can be consumed without another request.
export async function receiveFile(url, headers, size, allowRanges, signal, report, writer) {
    const count = allowRanges ? Math.max(1, Math.min(transferLanes(rangeUnit), Math.floor(size / rangeUnit))) : 1;
    const span = Math.ceil(size / count);
    const group = new AbortController();
    const cancel = () => group.abort();
    if (signal?.aborted) throw new DOMException('下载已取消。', 'AbortError');
    signal?.addEventListener('abort', cancel, {once:true});
    const blobs = new Array(count);
    const pending = [];
    let received = 0, etag, failure;

    async function read(index) {
        const start = index * span, end = Math.min(size, start + span) - 1;
        const controller = new AbortController();
        const stop = () => controller.abort();
        if (group.signal.aborted) return;
        group.signal.addEventListener('abort', stop, {once:true});
        let timer;
        const arm = () => { clearTimeout(timer); timer = setTimeout(stop, 30000); };
        try {
            arm();
            const h = new Headers(headers);
            if (count > 1) h.set('Range', 'bytes=' + start + '-' + end);
            const response = await fetch(url, {headers:h, cache:'no-store', referrerPolicy:'no-referrer', signal:controller.signal});
            if (!response.ok) {
                const message = response.status === 404 ? '此文件已转为私密或已删除。'
                    : [401, 403].includes(response.status) ? '当前没有读取权限，请确认登录状态。' : '暂时无法读取文件，请重试。';
                throw Object.assign(new Error(message), {status:response.status});
            }
            const partial = response.status === 206;
            if (partial || index > 0) {
                const tag = response.headers.get('ETag');
                if (count === 1 || !partial || response.headers.get('Content-Range') !== 'bytes ' + start + '-' + end + '/' + size ||
                    (index && etag && etag !== tag)) {
                    throw Object.assign(new Error('服务器未返回一致的文件区间。'), {rangeUnsupported:true});
                }
                if (!index) {
                    etag = tag;
                    for (let i = 1; i < count; i++) pending.push(guarded(i));
                }
            }
            const expected = partial ? end - start + 1 : size || Number(response.headers.get('Content-Length')) || 0;
            const chunks = [];
            const reader = response.body?.getReader();
            let offset = 0;
            async function accept(bytes) {
                if (expected && offset + bytes.byteLength > expected) throw new Error('文件长度不匹配。');
                if (writer) {
                    try { await writer.write({type:'write', position:start + offset, data:bytes}); }
                    catch (error) { throw Object.assign(new Error('无法写入所选文件。'), {diskError:true, cause:error}); }
                } else chunks.push(bytes);
                offset += bytes.byteLength;
                received += bytes.byteLength;
                report(received, size || expected);
            }
            if (reader) {
                while (true) {
                    arm();
                    const {done, value} = await reader.read();
                    if (done) break;
                    if (value?.byteLength) await accept(value);
                }
            } else await accept(new Uint8Array(await response.arrayBuffer()));
            if (expected && offset !== expected) throw new Error('文件接收不完整。');
            if (!writer) blobs[index] = new Blob(chunks, {type:response.headers.get('Content-Type') || 'application/octet-stream'});
        } finally {
            clearTimeout(timer);
            group.signal.removeEventListener('abort', stop);
            stop();
        }
    }
    async function guarded(index) {
        try { await read(index); }
        catch (error) { failure ??= error; cancel(); }
    }
    try {
        await guarded(0);
        await Promise.all(pending);
        if (signal?.aborted) throw new DOMException('下载已取消。', 'AbortError');
        if (failure) throw failure;
        if (size && received !== size) throw new Error('文件接收不完整。');
        return writer ? undefined : new Blob(blobs.filter(Boolean), {type:blobs[0].type});
    } finally {
        signal?.removeEventListener('abort', cancel);
        cancel();
    }
}
