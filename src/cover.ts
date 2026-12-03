export type CoverFit = "auto" | "cover" | "contain";
export type CoverPos = "center" | "top" | "bottom";
export type CoverSlot = "files" | "notes";

export type HeroCover = {
  src: string;
  fallbackSrc?: string;
  path?: string;
  name: string;
  width: number;
  height: number;
  fit: CoverFit;
  pos: CoverPos;
  updatedAt?: string;
};

export type PreparedHeroCover = HeroCover & {
  bytes: Uint8Array;
  ext: string;
};

const MAX_EDGE = 1800;
const MAX_FILE_BYTES = 20 * 1024 * 1024;

function readAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ""));
    reader.onerror = () => reject(new Error("无法读取所选图片文件。"));
    reader.readAsDataURL(file);
  });
}

function loadImageElement(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("图片格式暂不支持或文件已损坏。"));
    img.src = src;
  });
}

function dataUrlToBytes(dataUrl: string): Uint8Array {
  const idx = dataUrl.indexOf(",");
  if (idx === -1) throw new Error("图片数据编码异常。");
  const bin = atob(dataUrl.slice(idx + 1));
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

function extFromMimeOrName(mime: string, name: string): string {
  if (mime === "image/webp") return "webp";
  if (mime === "image/png") return "png";
  if (mime === "image/jpeg") return "jpg";
  if (mime === "image/gif") return "gif";
  if (mime === "image/svg+xml") return "svg";
  if (mime === "image/avif") return "avif";
  const rawExt = (name.includes(".") ? name.split(".").pop() || "" : "").toLowerCase();
  if (/^(webp|png|jpe?g|gif|svg|avif|bmp)$/.test(rawExt)) return rawExt === "jpeg" ? "jpg" : rawExt;
  return "webp";
}

export async function prepareHeroCover(file: File): Promise<PreparedHeroCover> {
  if (!file.type.startsWith("image/")) {
    throw new Error("请选择图片文件（PNG、JPG、WebP、GIF 或 SVG）。");
  }
  if (file.size > MAX_FILE_BYTES) {
    throw new Error("图片大小请控制在 20 MB 以内。");
  }

  const rawDataUrl = await readAsDataUrl(file);
  const img = await loadImageElement(rawDataUrl);
  const width = img.naturalWidth || 1600;
  const height = img.naturalHeight || 1000;

  const keepOriginal = file.type === "image/svg+xml" || file.type === "image/gif";
  let finalSrc = rawDataUrl;
  let finalWidth = width;
  let finalHeight = height;
  let finalMime = file.type;
  let finalBytes: Uint8Array;

  if (!keepOriginal && (Math.max(width, height) > MAX_EDGE || file.size > 1.2 * 1024 * 1024)) {
    const scale = Math.min(1, MAX_EDGE / Math.max(width, height));
    finalWidth = Math.max(1, Math.round(width * scale));
    finalHeight = Math.max(1, Math.round(height * scale));
    const canvas = document.createElement("canvas");
    canvas.width = finalWidth;
    canvas.height = finalHeight;
    const ctx = canvas.getContext("2d");
    if (ctx) {
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = "high";
      ctx.drawImage(img, 0, 0, finalWidth, finalHeight);
      const preferredMime = file.type === "image/png" ? "image/png" : "image/webp";
      const encoded = canvas.toDataURL(preferredMime, 0.88);
      if (encoded.startsWith("data:image/")) {
        finalSrc = encoded;
        finalMime = encoded.slice(5, encoded.indexOf(";")) || preferredMime;
      }
    }
    finalBytes = dataUrlToBytes(finalSrc);
  } else {
    finalBytes = new Uint8Array(await file.arrayBuffer());
  }

  return {
    src: finalSrc,
    bytes: finalBytes,
    ext: extFromMimeOrName(finalMime, file.name),
    name: file.name,
    width: finalWidth,
    height: finalHeight,
    fit: "auto",
    pos: "center",
  };
}

export function normalizeCoverMeta(
  meta: Partial<HeroCover> | null | undefined,
  resolveUrls: (path: string, version?: string) => {src: string; fallbackSrc: string}
): HeroCover | null {
  if (!meta || typeof meta.path !== "string" || !meta.path) return null;
  const fit: CoverFit = meta.fit === "cover" || meta.fit === "contain" || meta.fit === "auto" ? meta.fit : "auto";
  const pos: CoverPos = meta.pos === "top" || meta.pos === "bottom" || meta.pos === "center" ? meta.pos : "center";
  const urls = resolveUrls(meta.path, meta.updatedAt);
  return {
    src: urls.src,
    fallbackSrc: urls.fallbackSrc,
    path: meta.path,
    name: meta.name || "自定义封面",
    width: Number.isFinite(meta.width) && (meta.width as number) > 0 ? (meta.width as number) : 1600,
    height: Number.isFinite(meta.height) && (meta.height as number) > 0 ? (meta.height as number) : 1000,
    fit,
    pos,
    updatedAt: meta.updatedAt,
  };
}

export function resolveCoverMode(cover: HeroCover): "cover" | "contain" {
  if (cover.fit === "cover") return "cover";
  if (cover.fit === "contain") return "contain";
  const ratio = cover.width / Math.max(1, cover.height);
  return ratio >= 1.15 && ratio <= 2.35 ? "cover" : "contain";
}
