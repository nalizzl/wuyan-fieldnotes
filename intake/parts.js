import {abortWhenStalled, partProgress, uploadWithMeasuredConcurrency} from '../src/transfer-parts.js';

export async function uploadParts(base, file, sender, onProgress) {
    const call = async (action, body, headers) => {
        const response = await fetch(base + action, {method:'POST', body, headers, referrerPolicy:'no-referrer'});
        const data = await response.json();
        if (!response.ok) throw Object.assign(new Error(data.error || '分片传输失败。'), {status:response.status});
        return data;
    };
    const retry = async send => {
        for (let i = 0; ; i++) {
            try { return await send(); }
            catch (error) {
                if (i >= 2 || (error.status && error.status < 500 && ![408, 429].includes(error.status))) throw error;
                await new Promise(resolve => setTimeout(resolve, 500 * (i + 1)));
            }
        }
    };
    const started = performance.now();
    const {ticket, partBytes} = await call('start', JSON.stringify({size:file.size}), {
        'Content-Type':'application/json', 'X-File-Name':encodeURIComponent(file.name), 'X-Sender-Name':encodeURIComponent(sender || ''),
    });
    const headers = {'X-Drop-Session':ticket};
    const count = Math.ceil(file.size / partBytes);
    const parts = new Array(count);
    const report = (loaded, phase = 'uploading') => {
        const speed = loaded * 1000 / Math.max(1, performance.now() - started);
        onProgress?.({phase, percent:Math.min(99, Math.round(loaded / file.size * 100)),
            loadedBytes:loaded, totalBytes:file.size, speedBps:speed,
            etaSeconds:speed > 0 ? Math.ceil((file.size-loaded)/speed) : undefined});
    };
    const progress = partProgress(count, report);
    try {
        await uploadWithMeasuredConcurrency(count, partBytes, 'inbox', async index => {
            const number = index + 1;
            const part = file.slice(index * partBytes, number * partBytes);
            parts[index] = await retry(() => new Promise((resolve, reject) => {
                progress(index, 0);
                const xhr = new XMLHttpRequest();
                xhr.open('POST', base + 'part?part=' + number);
                xhr.setRequestHeader('X-Drop-Session', ticket);
                xhr.responseType = 'json';
                abortWhenStalled(xhr);
                xhr.upload.onprogress = e => progress(index, Math.min(part.size, e.loaded));
                xhr.onerror = xhr.onabort = () => reject(new Error('分片传输中断。'));
                xhr.onload = () => {
                    if (xhr.status === 200 && xhr.response?.partNumber === number && xhr.response.etag) resolve(xhr.response);
                    else reject(Object.assign(new Error(xhr.response?.error || '分片传输失败。'), {status:xhr.status}));
                };
                xhr.send(part);
            }));
            progress(index, part.size);
            return part.size;
        });
        report(file.size, 'finishing');
        return await retry(() => call('complete', JSON.stringify({parts}), {...headers, 'Content-Type':'application/json'}));
    } catch (error) {
        await call('abort', undefined, headers).catch(() => {});
        throw error;
    }
}
