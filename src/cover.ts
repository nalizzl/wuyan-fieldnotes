export type CoverFit = "auto" | "cover" | "contain";
export type CoverPos = "center" | "top" | "bottom";

export type HeroCover = {
  src: string;
  name: string;
  width: number;
  height: number;
  fit: CoverFit;
  pos: CoverPos;
};

const DB_NAME = "wuyan-fieldnotes-ui";
const STORE_NAME = "preferences";
const COVER_KEY = "hero-cover-v1";
const META_KEY = "wuyan-hero-cover-meta-v1";
const FALLBACK_KEY = "wuyan-hero-cover-data-v1";
const MAX_EDGE = 1800;
const MAX_FILE_BYTES = 20 * 1024 * 1024;

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === "undefined") {
      reject(new Error("IndexedDB unavailable"));
      return;
    }
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      if (!req.result.objectStoreNames.contains(STORE_NAME)) {
        req.result.createObjectStore(STORE_NAME);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error("Failed to open IndexedDB"));
  });
}

export async function loadHeroCover(): Promise<HeroCover | null> {
  try {
    const db = await openDb();
    const record = await new Promise<HeroCover | null>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readonly");
      const req = tx.objectStore(STORE_NAME).get(COVER_KEY);
      req.onsuccess = () => resolve((req.result as HeroCover | undefined) ?? null);
      req.onerror = () => reject(req.error);
    });
    db.close();
    if (record && typeof record.src === "string" && record.src.startsWith("data:image/")) {
      return normalizeCover(record);
    }
  } catch {
    // Fallback to localStorage below
  }

  try {
    const raw = localStorage.getItem(FALLBACK_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as HeroCover;
    if (parsed && typeof parsed.src === "string" && parsed.src.startsWith("data:image/")) {
      return normalizeCover(parsed);
    }
  } catch {
    // Ignore corrupt cache
  }
  return null;
}

export async function saveHeroCover(cover: HeroCover): Promise<void> {
  const normalized = normalizeCover(cover);
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readwrite");
      tx.objectStore(STORE_NAME).put(normalized, COVER_KEY);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
    try {
      localStorage.removeItem(FALLBACK_KEY);
      localStorage.setItem(META_KEY, JSON.stringify({fit: normalized.fit, pos: normalized.pos}));
    } catch {
      // Ignore storage quota issues for meta
    }
    return;
  } catch {
    // Fallback to localStorage for environments without IndexedDB
  }

  try {
    localStorage.setItem(FALLBACK_KEY, JSON.stringify(normalized));
  } catch {
    throw new Error("图片体积过大，浏览器本地空间不足，请换一张小一点的图片。");
  }
}

export async function clearHeroCover(): Promise<void> {
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readwrite");
      tx.objectStore(STORE_NAME).delete(COVER_KEY);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    // Ignore DB errors
  }
  try {
    localStorage.removeItem(FALLBACK_KEY);
    localStorage.removeItem(META_KEY);
  } catch {
    // Ignore
  }
}

function normalizeCover(c: Partial<HeroCover>): HeroCover {
  const fit: CoverFit = c.fit === "cover" || c.fit === "contain" || c.fit === "auto" ? c.fit : "auto";
  const pos: CoverPos = c.pos === "top" || c.pos === "bottom" || c.pos === "center" ? c.pos : "center";
  return {
    src: c.src || "",
    name: c.name || "自定义封面",
    width: Number.isFinite(c.width) && (c.width as number) > 0 ? (c.width as number) : 1600,
    height: Number.isFinite(c.height) && (c.height as number) > 0 ? (c.height as number) : 1000,
    fit,
    pos,
  };
}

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

export async function prepareHeroCover(file: File): Promise<HeroCover> {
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

  // Keep SVG and GIF as-is to preserve vector sharpness and animation
  const keepOriginal = file.type === "image/svg+xml" || file.type === "image/gif";
  let finalSrc = rawDataUrl;
  let finalWidth = width;
  let finalHeight = height;

  if (!keepOriginal && (Math.max(width, height) > MAX_EDGE || file.size > 1.8 * 1024 * 1024)) {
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
      const mime = file.type === "image/png" ? "image/png" : "image/webp";
      const encoded = canvas.toDataURL(mime, 0.9);
      if (encoded.startsWith("data:image/")) {
        finalSrc = encoded;
      }
    }
  }

  return {
    src: finalSrc,
    name: file.name,
    width: finalWidth,
    height: finalHeight,
    fit: "auto",
    pos: "center",
  };
}

/**
 * Determine effective display mode for adaptive rendering:
 * - Balanced landscape images (ratio 1.15 ~ 2.35) fill cleanly via "cover"
 * - Portrait, square, or ultrawide images use "contain" with a blurred ambient glass backdrop
 *   so subjects are never awkwardly cropped and the card never distorts.
 */
export function resolveCoverMode(cover: HeroCover): "cover" | "contain" {
  if (cover.fit === "cover") return "cover";
  if (cover.fit === "contain") return "contain";
  const ratio = cover.width / Math.max(1, cover.height);
  return ratio >= 1.15 && ratio <= 2.35 ? "cover" : "contain";
}
