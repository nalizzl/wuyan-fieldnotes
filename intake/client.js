async function readResponse(response) {
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || "此收件链接暂不可用。");
    return data;
}
export async function getPublicDropInfo(token) {
    return readResponse(await fetch("/api/drop/" + encodeURIComponent(token), {cache:"no-store"}));
}
async function uploadParts(token,file,sender,onProgress) {
    const base = "/api/drop/" + encodeURIComponent(token) + "/";
    const call = async (action,body,headers) => {
        const response = await fetch(base + action,{method:"POST",body,headers,referrerPolicy:"no-referrer"});
        if (!response.ok) {
            const data = await response.json().catch(()=>({}));
            throw Object.assign(new Error(data.error || "分片传输失败。"),{status:response.status});
        }
        return response.json();
    };
    const state = await call("start",JSON.stringify({size:file.size}),{"Content-Type":"application/json","X-File-Name":encodeURIComponent(file.name),"X-Sender-Name":encodeURIComponent(sender || "")});
    const headers = {"X-Drop-Session":state.ticket};
    const retry = async send => {
        for(let i=0;;i++) {
            try {return await send();} catch(e) {
                if(i>=2 || (e.status && e.status<500 && e.status!==408 && e.status!==429))throw e;
                await new Promise(resolve=>setTimeout(resolve,500*(i+1)));
            }
        }
    };
    try {
        const parts=[];
        const started=performance.now();
        const report=loaded=>{
            const done=loaded===file.size, speed=loaded*1000/Math.max(1,performance.now()-started);
            onProgress?.({phase:done?"finishing":"uploading",percent:Math.min(99,Math.round(loaded/file.size*100)),
                loadedBytes:loaded,totalBytes:file.size,speedBps:speed,etaSeconds:speed>0?Math.ceil((file.size-loaded)/speed):undefined});
        };
        for(let offset=0;offset<file.size;offset+=state.partBytes) {
            const part=file.slice(offset,offset+state.partBytes);
            const number=parts.length+1;
            const send=()=>new Promise((resolve,reject)=>{
                const xhr=new XMLHttpRequest();
                xhr.open("POST",base+"part?part="+number);
                xhr.setRequestHeader("X-Drop-Session",state.ticket);
                xhr.responseType="json";
                xhr.upload.onprogress=e=>report(offset+Math.min(part.size,e.loaded));
                xhr.onerror=xhr.onabort=()=>reject(new Error("分片传输中断。"));
                xhr.onload=()=>{
                    if(xhr.status===200 && xhr.response?.partNumber===number)resolve(xhr.response);
                    else reject(Object.assign(new Error(xhr.response?.error || "分片传输失败。"),{status:xhr.status}));
                };
                xhr.send(part);
            });
            parts.push(await retry(send));
            report(offset+part.size);
        }
        return await retry(()=>call("complete",JSON.stringify({parts}),{...headers,"Content-Type":"application/json"}));
    } catch(e) {
        await call("abort",undefined,headers).catch(()=>{});
        throw e;
    }
}
export function uploadViaDrop(token, file, sender, onProgress, multipart=false) {
    if(multipart)return uploadParts(token,file,sender,onProgress);
    return new Promise((resolve, reject) => {
        const xhr = new XMLHttpRequest();
        const url = "/api/drop/" + encodeURIComponent(token) + "/upload";
        xhr.open("POST", url, true);
        xhr.setRequestHeader("Content-Type", "application/octet-stream");
        xhr.setRequestHeader("X-File-Name", encodeURIComponent(file.name));
        if (sender && sender.trim()) {
            xhr.setRequestHeader("X-Sender-Name", encodeURIComponent(sender.trim()));
        }

        const totalBytes = Math.max(0, Number(file.size) || 0);
        const startedAt = performance.now();
        let lastTime = startedAt;
        let lastLoaded = 0;
        let emaSpeed = 0;
        let lastEmit = 0;

        const emit = (loadedBytes, phase = "uploading", force = false) => {
            if (!onProgress) return;
            const now = performance.now();
            if (!force && now - lastEmit < 75) return;
            const dtSec = (now - lastTime) / 1000;
            if (dtSec >= 0.12 && loadedBytes >= lastLoaded) {
                const inst = (loadedBytes - lastLoaded) / dtSec;
                emaSpeed = emaSpeed > 0 ? emaSpeed * 0.7 + inst * 0.3 : inst;
                lastTime = now;
                lastLoaded = loadedBytes;
            }
            lastEmit = now;
            const safeTotal = Math.max(totalBytes, loadedBytes, 1);
            const rawPct = totalBytes > 0 ? Math.min(99, Math.round((loadedBytes / safeTotal) * 100)) : 0;
            const percent = phase === "finishing" ? 99 : rawPct;
            const speedBps = now - startedAt > 250 && emaSpeed > 0 ? emaSpeed : 0;
            const etaSeconds = speedBps > 0 && totalBytes > loadedBytes
                ? Math.ceil((totalBytes - loadedBytes) / speedBps)
                : undefined;
            onProgress({loadedBytes, totalBytes, percent, speedBps, etaSeconds, phase});
        };

        xhr.upload.onprogress = (evt) => {
            const loaded = evt.lengthComputable && evt.total > 0
                ? Math.min(totalBytes || evt.total, Math.round((evt.loaded / evt.total) * (totalBytes || evt.total)))
                : evt.loaded;
            emit(loaded, "uploading", false);
        };
        xhr.upload.onload = () => emit(totalBytes, "finishing", true);
        xhr.onerror = () => reject(new Error("网络连接中断，上传失败。"));
        xhr.onabort = () => reject(new Error("上传已取消。"));
        xhr.onload = () => {
            let data = {};
            try { data = JSON.parse(xhr.responseText || "{}"); } catch {}
            if (xhr.status >= 200 && xhr.status < 300) {
                onProgress?.({loadedBytes: totalBytes, totalBytes, percent: 100, speedBps: emaSpeed, phase: "done"});
                resolve(data);
            } else {
                reject(new Error(data.error || ("上传失败（" + xhr.status + "）")));
            }
        };
        emit(0, "uploading", true);
        xhr.send(file);
    });
}
