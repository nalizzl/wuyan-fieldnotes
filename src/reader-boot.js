// Only the public PDF software is mirrored. Documents are opened in this origin.
async function loadCore() {
    const file = "pdf-core.bin?v=" + CORE_VERSION;
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 60000);
    let startBackup;
    const backupReady = new Promise(resolve => { startBackup = resolve; });
    const hedge = setTimeout(startBackup, 1200);
    async function read(url) {
        const response = await fetch(url, {
            signal: controller.signal, credentials: "omit", referrerPolicy: "no-referrer", integrity: CORE_INTEGRITY, cache: "force-cache",
        });
        if (!response.ok || !response.body) throw new Error("Reader download failed");
        return new Response(response.body.pipeThrough(new DecompressionStream("gzip"))).json();
    }
    try {
        const [reader, worker] = await Promise.any([
            read("https://wuyan-vault-login.pages.dev/" + file).catch(error => { startBackup(); throw error; }),
            backupReady.then(() => read("./" + file)),
        ]);
        const scriptUrl = code => URL.createObjectURL(new Blob([code], {type: "text/javascript"}));
        globalThis.wuyanPdfWorkerUrl = scriptUrl(worker);
        const readerUrl = scriptUrl(reader);
        try { await import(readerUrl); } finally { URL.revokeObjectURL(readerUrl); }
    } finally {
        controller.abort();
        clearTimeout(hedge);
        clearTimeout(timeout);
    }
}

async function start() {
    if (typeof DecompressionStream === "function" && typeof Promise.any === "function") {
        try { await loadCore(); return; } catch { delete globalThis.wuyanPdfWorkerUrl; }
    }
    await import("./reader.js?v=" + CORE_VERSION);
}
start().catch(() => {
    document.querySelector("#status").textContent = "阅读器加载失败，请重试。";
    const retry = document.querySelector("#retry");
    retry.hidden = false;
    retry.onclick = () => location.reload();
    if (parent !== window) parent.postMessage("wuyan-pdf-displayed", location.origin);
});
