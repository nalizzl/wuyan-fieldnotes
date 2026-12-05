import { getDocument, GlobalWorkerOptions } from "pdfjs-dist/legacy/build/pdf.mjs";
import { fetchFileBlob } from "./storage.js";

GlobalWorkerOptions.workerSrc = globalThis.wuyanPdfWorkerUrl || new URL("./pdf-assets/worker.js", location.href).href;
const status = document.querySelector("#status");
const prev = document.querySelector("#prev");
const next = document.querySelector("#next");
const retry = document.querySelector("#retry");
const canvas = document.querySelector("canvas");
let pdf;
let current = 0;

async function render(number) {
    retry.hidden = true;
    prev.disabled = next.disabled = true;
    status.textContent = "正在绘制第 " + number + " 页…";
    try {
        const page = await pdf.getPage(number);
        const natural = page.getViewport({ scale: 1 });
        const width = Math.min(2400, document.querySelector("main").clientWidth * Math.max(2, devicePixelRatio));
        const scale = Math.min(width / natural.width, Math.sqrt(6000000 / (natural.width * natural.height)));
        const viewport = page.getViewport({ scale });
        canvas.width = Math.max(1, Math.ceil(viewport.width));
        canvas.height = Math.max(1, Math.ceil(viewport.height));
        await page.render({ canvasContext: canvas.getContext("2d"), viewport }).promise;
        canvas.hidden = false;
        current = number;
        canvas.setAttribute("aria-label", "PDF 第 " + number + " 页");
        status.textContent = number + " / " + pdf.numPages;
        window.scrollTo(0, 0);
        page.cleanup();
    } catch {
        retry.hidden = false;
        canvas.hidden = true;
        status.textContent = "此页无法显示，请下载原文件查看。";
        current = number;
    }
    notifyParent();
    prev.disabled = current <= 1;
    next.disabled = current >= pdf.numPages;
}

function notifyParent() {
    if (parent !== window) parent.postMessage("wuyan-pdf-displayed", location.origin);
}

async function openReader() {
    const args = new URLSearchParams(location.hash.slice(1));
    const source = args.get("blob");
    let blob;
    if (source && source.startsWith("blob:" + location.origin + "/")) {
        const response = await fetch(source);
        if (!response.ok) throw new Error();
        blob = await response.blob();
    } else {
        const id = args.get("file");
        if (!id || !/^[a-zA-Z0-9_-]+$/.test(id)) throw new Error("阅读链接无效。");
        const name = args.get("name") || "document.pdf";
        if (args.has("name")) document.title = name;
        blob = await fetchFileBlob({id, name}, false);
    }
    pdf = await getDocument({ data: new Uint8Array(await blob.arrayBuffer()), isEvalSupported: false,
        cMapUrl: new URL("./pdf-assets/cmaps/", location.href).href, cMapPacked: true, standardFontDataUrl: new URL("./pdf-assets/standard_fonts/", location.href).href }).promise;
    await render(1);
}
prev.onclick = () => render(current - 1);
next.onclick = () => render(current + 1);
async function load() {
    retry.hidden = true;
    status.textContent = "正在打开 PDF…";
    try {
        await openReader();
    } catch (error) {
        status.textContent = "无法打开 PDF。" + (error.message?.match(/[一-鿿]/) ? error.message : "请重试或下载原文件查看。");
        retry.hidden = false;
        notifyParent();
    }
}
retry.onclick = () => pdf ? render(current) : load();
load();
