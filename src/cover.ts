export type CoverFit = "auto" | "cover" | "contain";
export type CoverPos = "center" | "top" | "bottom";
export type CoverSlot = "files" | "notes";

export type CoverUrls = {
  src: string;
  edgeSrc?: string;
  edgeFallbackSrc?: string;
  fallbackSrc?: string;
};

export type HeroCover = {
  src: string;
  edgeSrc?: string;
  edgeFallbackSrc?: string;
  fallbackSrc?: string;
  path?: string;
  placeholder?: string;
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
  mime: string;
};

const MAX_EDGE = 1440;
const REENCODE_THRESHOLD_BYTES = 160 * 1024;
const MAX_FILE_BYTES = 20 * 1024 * 1024;
const COVER_META_CACHE_KEY = "wuyan_covers_cache_v1";
const COVER_MEDIA_CACHE_NAME = "wuyan-covers-v1";
const RACE_HEADSTART_MS = 220;

const memoryCoverUrls = new Map<string, string>();
const inFlightCoverLoads = new Map<string, Promise<string>>();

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

function decodeImageUrl(src: string): Promise<void> {
  return new Promise((resolve) => {
    const img = new Image();
    img.decoding = "async";
    img.src = src;
    if (typeof img.decode === "function") {
      img.decode().then(() => resolve(), () => resolve());
    } else {
      img.onload = () => resolve();
      img.onerror = () => resolve();
    }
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

function sanitizePlaceholder(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  if (!value.startsWith("data:image/") || value.length > 4096) return undefined;
  return value;
}

function buildLqipDataUrl(img: HTMLImageElement, width: number, height: number): string | undefined {
  try {
    const tw = 32;
    const th = Math.max(1, Math.round((height / Math.max(1, width)) * tw));
    const canvas = document.createElement("canvas");
    canvas.width = tw;
    canvas.height = th;
    const ctx = canvas.getContext("2d");
    if (!ctx) return undefined;
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "medium";
    if ("filter" in ctx) {
      ctx.filter = "blur(1px)";
    }
    ctx.drawImage(img, 0, 0, tw, th);
    let encoded = canvas.toDataURL("image/webp", 0.55);
    if (!encoded.startsWith("data:image/webp")) {
      encoded = canvas.toDataURL("image/jpeg", 0.52);
    }
    return sanitizePlaceholder(encoded);
  } catch {
    return undefined;
  }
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
  const originalBytes = new Uint8Array(await file.arrayBuffer());
  let finalSrc = rawDataUrl;
  let finalWidth = width;
  let finalHeight = height;
  let finalMime = file.type || "image/webp";
  let finalBytes: Uint8Array = originalBytes;

  const needsResize = Math.max(width, height) > MAX_EDGE;
  const shouldCompress = !keepOriginal && (
    needsResize ||
    file.size > REENCODE_THRESHOLD_BYTES ||
    file.type !== "image/webp"
  );

  if (shouldCompress) {
    const scale = Math.min(1, MAX_EDGE / Math.max(width, height));
    const targetWidth = Math.max(1, Math.round(width * scale));
    const targetHeight = Math.max(1, Math.round(height * scale));
    const canvas = document.createElement("canvas");
    canvas.width = targetWidth;
    canvas.height = targetHeight;
    const ctx = canvas.getContext("2d");
    if (ctx) {
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = "high";
      ctx.drawImage(img, 0, 0, targetWidth, targetHeight);
      const encoded = canvas.toDataURL("image/webp", 0.84);
      if (encoded.startsWith("data:image/webp")) {
        const encodedBytes = dataUrlToBytes(encoded);
        if (needsResize || encodedBytes.byteLength < originalBytes.byteLength) {
          finalSrc = encoded;
          finalWidth = targetWidth;
          finalHeight = targetHeight;
          finalMime = "image/webp";
          finalBytes = encodedBytes;
        }
      } else if (needsResize) {
        const fallbackMime = file.type === "image/png" ? "image/png" : "image/jpeg";
        const fallbackEncoded = canvas.toDataURL(fallbackMime, 0.86);
        if (fallbackEncoded.startsWith("data:image/")) {
          finalSrc = fallbackEncoded;
          finalWidth = targetWidth;
          finalHeight = targetHeight;
          finalMime = fallbackEncoded.slice(5, fallbackEncoded.indexOf(";")) || fallbackMime;
          finalBytes = dataUrlToBytes(fallbackEncoded);
        }
      }
    }
  }

  const placeholder = file.type === "image/svg+xml" ? undefined : buildLqipDataUrl(img, finalWidth, finalHeight);

  return {
    src: finalSrc,
    bytes: finalBytes,
    ext: extFromMimeOrName(finalMime, file.name),
    mime: finalMime,
    placeholder,
    name: file.name,
    width: finalWidth,
    height: finalHeight,
    fit: "auto",
    pos: "center",
  };
}

export function normalizeCoverMeta(
  meta: Partial<HeroCover> | null | undefined,
  resolveUrls: (path: string, version?: string) => CoverUrls
): HeroCover | null {
  if (!meta || typeof meta.path !== "string" || !meta.path) return null;
  const fit: CoverFit = meta.fit === "cover" || meta.fit === "contain" || meta.fit === "auto" ? meta.fit : "auto";
  const pos: CoverPos = meta.pos === "top" || meta.pos === "bottom" || meta.pos === "center" ? meta.pos : "center";
  const urls = resolveUrls(meta.path, meta.updatedAt);
  return {
    src: urls.src,
    edgeSrc: urls.edgeSrc,
    edgeFallbackSrc: urls.edgeFallbackSrc,
    fallbackSrc: urls.fallbackSrc,
    path: meta.path,
    placeholder: sanitizePlaceholder(meta.placeholder),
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

function serializeCoverMeta(cover: HeroCover | null): Partial<HeroCover> | null {
  if (!cover || !cover.path) return null;
  return {
    path: cover.path,
    name: cover.name,
    width: cover.width,
    height: cover.height,
    fit: cover.fit,
    pos: cover.pos,
    updatedAt: cover.updatedAt,
    ...(cover.placeholder ? { placeholder: cover.placeholder } : {}),
  };
}

export function readCachedCovers(
  resolveUrls: (path: string, version?: string) => CoverUrls
): Record<CoverSlot, HeroCover | null> {
  try {
    const raw = localStorage.getItem(COVER_META_CACHE_KEY);
    if (!raw) return { files: null, notes: null };
    const parsed = JSON.parse(raw) as { files?: Partial<HeroCover> | null; notes?: Partial<HeroCover> | null };
    return {
      files: normalizeCoverMeta(parsed?.files, resolveUrls),
      notes: normalizeCoverMeta(parsed?.notes, resolveUrls),
    };
  } catch {
    return { files: null, notes: null };
  }
}

export function writeCachedCovers(covers: Record<CoverSlot, HeroCover | null>): void {
  try {
    const payload = {
      files: serializeCoverMeta(covers.files),
      notes: serializeCoverMeta(covers.notes),
    };
    localStorage.setItem(COVER_META_CACHE_KEY, JSON.stringify(payload));
  } catch {
    // Ignore storage quota / privacy mode errors
  }
}

export function coverCacheKey(cover: HeroCover): string {
  if (cover.path) {
    return `${cover.path}?v=${cover.updatedAt || "1"}`;
  }
  return cover.src;
}

function coverMediaRequestUrl(cover: HeroCover): string {
  try {
    return new URL(cover.src, location.href).href;
  } catch {
    return cover.src;
  }
}

function coverSlotPrefix(path: string | undefined): string {
  const match = /(?:^|\/)covers\/(files|notes)\./i.exec(path || "");
  return match ? `/covers/${match[1].toLowerCase()}.` : "";
}

async function pruneOldSlotMedia(cache: Cache, keepUrl: string, path: string | undefined): Promise<void> {
  const prefix = coverSlotPrefix(path);
  if (!prefix) return;
  try {
    const keys = await cache.keys();
    await Promise.all(
      keys
        .filter((req) => req.url !== keepUrl && req.url.toLowerCase().includes(prefix))
        .map((req) => cache.delete(req))
    );
  } catch {
    // Non-fatal cleanup
  }
}

export function getSyncCoverDisplayUrl(cover: HeroCover | null): string {
  if (!cover) return "";
  if (cover.src.startsWith("data:") || cover.src.startsWith("blob:")) return cover.src;
  return memoryCoverUrls.get(coverCacheKey(cover)) || "";
}

export async function primeCoverCache(cover: HeroCover, bytes: Uint8Array, mime: string): Promise<void> {
  if (!cover.path) return;
  const key = coverCacheKey(cover);
  const blob = new Blob([bytes as BlobPart], { type: mime || "image/webp" });
  const objectUrl = URL.createObjectURL(blob);
  const previous = memoryCoverUrls.get(key);
  memoryCoverUrls.set(key, objectUrl);
  if (previous && previous !== objectUrl && previous.startsWith("blob:")) {
    URL.revokeObjectURL(previous);
  }
  if (typeof caches === "undefined") return;
  try {
    const cache = await caches.open(COVER_MEDIA_CACHE_NAME);
    const reqUrl = coverMediaRequestUrl(cover);
    await cache.put(
      reqUrl,
      new Response(blob, {
        status: 200,
        headers: {
          "Content-Type": mime || "image/webp",
          "Cache-Control": "public, max-age=31536000, immutable",
        },
      })
    );
    await pruneOldSlotMedia(cache, reqUrl, cover.path);
  } catch {
    // Cache API unavailable or full
  }
}

function isLocalEnvironment(): boolean {
  try {
    const host = location.hostname;
    return host === "localhost" || host === "127.0.0.1" || host === "[::1]";
  } catch {
    return false;
  }
}

async function fetchImageBlob(url: string, signal: AbortSignal): Promise<Blob> {
  const res = await fetch(url, {
    cache: "default",
    referrerPolicy: "no-referrer",
    signal,
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const ct = (res.headers.get("Content-Type") || "").toLowerCase();
  if (ct && !ct.startsWith("image/") && !ct.includes("octet-stream")) {
    throw new Error(`Invalid image type: ${ct}`);
  }
  const blob = await res.blob();
  if (!blob.size) throw new Error("Empty image");
  return blob;
}

async function fetchCoverBlobWithRace(cover: HeroCover): Promise<Blob> {
  const localOnly = isLocalEnvironment();
  const primary = cover.src;
  const edge = !localOnly ? cover.edgeSrc : undefined;
  const backups = localOnly
    ? []
    : [cover.edgeFallbackSrc, cover.fallbackSrc].filter((u): u is string => Boolean(u && u !== primary && u !== edge));

  if (!edge) {
    const ac = new AbortController();
    const timer = setTimeout(() => ac.abort(), 12_000);
    try {
      return await fetchImageBlob(primary, ac.signal);
    } finally {
      clearTimeout(timer);
    }
  }

  // Give same-origin a brief head start; if slow or failed (e.g. China latency or GitHub Pages rebuild delay),
  // race Cloudflare edge-cached cover proxy in parallel and keep whichever wins first.
  const acPrimary = new AbortController();
  const acEdge = new AbortController();
  const hardTimeout = setTimeout(() => {
    acPrimary.abort();
    acEdge.abort();
  }, 14_000);

  let startEdgeNow!: () => void;
  const edgeTrigger = new Promise<void>((resolve) => {
    startEdgeNow = resolve;
  });
  const headStartTimer = setTimeout(() => startEdgeNow(), RACE_HEADSTART_MS);

  const primaryTask = fetchImageBlob(primary, acPrimary.signal)
    .then((blob) => {
      clearTimeout(headStartTimer);
      acEdge.abort();
      return blob;
    })
    .catch((err) => {
      clearTimeout(headStartTimer);
      startEdgeNow();
      throw err;
    });

  const edgeTask = edgeTrigger
    .then(() => {
      if (acEdge.signal.aborted) throw new Error("Aborted");
      return fetchImageBlob(edge, acEdge.signal);
    })
    .then((blob) => {
      acPrimary.abort();
      return blob;
    });

  try {
    return await Promise.any([primaryTask, edgeTask]);
  } catch {
    for (const url of backups) {
      const ac = new AbortController();
      const t = setTimeout(() => ac.abort(), 10_000);
      try {
        return await fetchImageBlob(url, ac.signal);
      } catch {
        // Try next backup
      } finally {
        clearTimeout(t);
      }
    }
    throw new Error("封面图片加载失败");
  } finally {
    clearTimeout(headStartTimer);
    clearTimeout(hardTimeout);
  }
}

export function loadCoverImageUrl(cover: HeroCover): Promise<string> {
  const syncUrl = getSyncCoverDisplayUrl(cover);
  if (syncUrl) return Promise.resolve(syncUrl);

  const key = coverCacheKey(cover);
  const existing = inFlightCoverLoads.get(key);
  if (existing) return existing;

  const task = (async () => {
    const reqUrl = coverMediaRequestUrl(cover);
    let blob: Blob | null = null;
    let fromCache = false;

    if (typeof caches !== "undefined") {
      try {
        const cache = await caches.open(COVER_MEDIA_CACHE_NAME);
        const hit = await cache.match(reqUrl);
        if (hit && hit.ok) {
          const cachedBlob = await hit.blob();
          if (cachedBlob.size > 0) {
            blob = cachedBlob;
            fromCache = true;
          }
        }
      } catch {
        // Ignore cache read error
      }
    }

    if (!blob) {
      blob = await fetchCoverBlobWithRace(cover);
      if (typeof caches !== "undefined") {
        try {
          const cache = await caches.open(COVER_MEDIA_CACHE_NAME);
          await cache.put(
            reqUrl,
            new Response(blob, {
              status: 200,
              headers: {
                "Content-Type": blob.type || "image/webp",
                "Cache-Control": "public, max-age=31536000, immutable",
              },
            })
          );
          void pruneOldSlotMedia(cache, reqUrl, cover.path);
        } catch {
          // Non-fatal cache write error
        }
      }
    }

    const objectUrl = URL.createObjectURL(blob);
    await decodeImageUrl(objectUrl);
    const prev = memoryCoverUrls.get(key);
    memoryCoverUrls.set(key, objectUrl);
    if (prev && prev !== objectUrl && prev.startsWith("blob:")) {
      URL.revokeObjectURL(prev);
    }
    if (!fromCache && cover.path) {
      // Drop stale in-memory URLs for the same slot
      const prefix = coverSlotPrefix(cover.path);
      if (prefix) {
        for (const [oldKey, oldUrl] of memoryCoverUrls.entries()) {
          if (oldKey !== key && oldKey.toLowerCase().includes(prefix)) {
            memoryCoverUrls.delete(oldKey);
            if (oldUrl.startsWith("blob:")) URL.revokeObjectURL(oldUrl);
          }
        }
      }
    }
    return objectUrl;
  })()
    .catch(() => cover.edgeSrc || cover.src)
    .finally(() => {
      inFlightCoverLoads.delete(key);
    });

  inFlightCoverLoads.set(key, task);
  return task;
}

export function prefetchCoverImage(cover: HeroCover | null | undefined): void {
  if (!cover || getSyncCoverDisplayUrl(cover)) return;
  void loadCoverImageUrl(cover);
}
