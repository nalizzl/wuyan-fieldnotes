import {receivePart,inviteUsage,maxFileMb as maxDropMb} from "./drop-parts.js";
import {objectStorage, serveObject, directUploadAvailable} from "./object-storage.js";

const SESSION_TTL_REMEMBER = 7 * 24 * 60 * 60; // 7 days
const SESSION_TTL_SHORT = 12 * 60 * 60;        // 12 hours
const LOGIN_RL_WINDOW = 15 * 60;               // 15 min
const LOGIN_RL_MAX = 8;
const DROP_RL_WINDOW = 15 * 60;                // 15 min
const DROP_RL_MAX = 30;
const HARD_DROP_MAX_MB = 25;
const DROPS_INDEX_KEY = "drops:index";

function allowedOrigins(env) {
  return String(env.ALLOWED_ORIGINS || "https://nalizzl.github.io")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
}

function corsHeaders(request, env) {
  const origin = request.headers.get("Origin") || "";
  const allowed = allowedOrigins(env);
  const headers = new Headers({
    Vary: "Origin",
    "Cache-Control": "no-store",
  });
  if (origin && allowed.includes(origin)) {
    headers.set("Access-Control-Allow-Origin", origin);
    headers.set("Access-Control-Allow-Methods", "GET, POST, PUT, PATCH, DELETE, OPTIONS");
    headers.set("Access-Control-Allow-Headers", "Content-Type, Authorization, Accept, Range, X-Upload-Part, X-Vault-Client, X-File-Name, X-Sender-Name");
    headers.set("Access-Control-Max-Age", "86400");
  }
  return headers;
}

function jsonResponse(request, env, data, status = 200) {
  const headers = corsHeaders(request, env);
  headers.set("Content-Type", "application/json; charset=utf-8");
  return new Response(JSON.stringify(data), { status, headers });
}

function randomHex(byteLength) {
  const bytes = new Uint8Array(byteLength);
  crypto.getRandomValues(bytes);
  let out = "";
  for (let i = 0; i < bytes.length; i++) {
    out += bytes[i].toString(16).padStart(2, "0");
  }
  return out;
}

async function sha256Hex(input) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(input));
  const bytes = new Uint8Array(digest);
  let out = "";
  for (let i = 0; i < bytes.length; i++) {
    out += bytes[i].toString(16).padStart(2, "0");
  }
  return out;
}

async function timingSafeStringEqual(a, b) {
  const enc = new TextEncoder();
  const [hashA, hashB] = await Promise.all([
    crypto.subtle.digest("SHA-256", enc.encode(a)),
    crypto.subtle.digest("SHA-256", enc.encode(b)),
  ]);
  return crypto.subtle.timingSafeEqual(hashA, hashB);
}

function getBearerToken(request) {
  const auth = request.headers.get("Authorization") || "";
  const match = auth.match(/^Bearer\s+(.+)$/i);
  return match ? match[1].trim() : "";
}

async function requireOwnerSession(request, env) {
  const token = getBearerToken(request);
  if (!token) return null;
  const hash = await sha256Hex(token);
  const raw = await env.WUYAN_KV.get("sess:" + hash);
  if (!raw) return null;
  try {
    const data = JSON.parse(raw);
    if (!data || (data.expiresAt && Date.now() > Date.parse(data.expiresAt))) {
      await env.WUYAN_KV.delete("sess:" + hash);
      return null;
    }
    return { hash, ...data };
  } catch {
    return null;
  }
}

async function checkRateLimit(env, key, maxCount, windowSec) {
  const raw = await env.WUYAN_KV.get(key);
  const count = raw ? Number.parseInt(raw, 10) || 0 : 0;
  if (count >= maxCount) return { allowed: false, count };
  return { allowed: true, count };
}

async function bumpRateLimit(env, key, currentCount, windowSec) {
  await env.WUYAN_KV.put(key, String(currentCount + 1), { expirationTtl: windowSec });
}

function toBase64(bytes) {
  const parts = [];
  for (let offset = 0; offset < bytes.length; offset += 24576) {
    parts.push(btoa(String.fromCharCode(...bytes.subarray(offset, offset + 24576))));
  }
  return parts.join("");
}

async function githubResponse(env, repo, route, method = "GET", payload, raw = false) {
  const owner = env.GITHUB_OWNER || "nalizzl";
  const headers = {
    Authorization: "Bearer " + env.GITHUB_PAT,
    Accept: raw ? "application/vnd.github.raw+json" : "application/vnd.github+json",
    "User-Agent": "wuyan-vault-api",
  };
  if (payload !== undefined) headers["Content-Type"] = "application/json";
  const res = await fetch(`https://api.github.com/repos/${owner}/${repo}${route ? "/" + route : ""}`, {
    method,
    headers,
    cache: "no-store",
    body: payload !== undefined ? JSON.stringify(payload) : undefined,
  });
  if (!res.ok) {
    const err = new Error(`GitHub API ${res.status}`);
    err.status = res.status;
    throw err;
  }
  return res;
}

async function githubApi(env, repo, route, method = "GET", payload, raw = false) {
  const res = await githubResponse(env, repo, route, method, payload, raw);
  if (raw) return res.arrayBuffer();
  return res.status === 204 ? null : res.json();
}

function publicMetadata({ id, name, date, size, folderId }) {
  return { id, name, date, size, folderId: folderId || "", isPublic: true };
}

const COVER_MIME = {
  webp: "image/webp",
  png: "image/png",
  jpg: "image/jpeg",
  gif: "image/gif",
  svg: "image/svg+xml",
  avif: "image/avif",
};

async function servePublicCover(request, env, ctx, filename) {
  const ext = filename.split(".").pop()?.toLowerCase() || "";
  const contentType = COVER_MIME[ext];
  if (!contentType) return jsonResponse(request, env, { error: "封面格式不受支持。" }, 404);

  const reqUrl = new URL(request.url);
  const hasVersion = Boolean(reqUrl.searchParams.get("v"));
  const cache = typeof caches !== "undefined" ? caches.default : null;
  const cacheKey = new Request(reqUrl.toString(), { method: "GET" });
  if (cache) {
    const cached = await cache.match(cacheKey);
    if (cached) return cached;
  }

  const owner = env.GITHUB_OWNER || "nalizzl";
  const siteRepo = env.SITE_REPO || "wuyan-fieldnotes";
  const version = reqUrl.searchParams.get("v") || "";
  const upstreamUrl = `https://raw.githubusercontent.com/${owner}/${siteRepo}/main/docs/public/covers/${filename}` +
    (version ? `?v=${encodeURIComponent(version)}` : "");
  const upstream = await fetch(upstreamUrl, {
    headers: { "User-Agent": "wuyan-vault-api" },
    cache: "no-store",
  });
  if (!upstream.ok) {
    return jsonResponse(request, env, { error: "封面暂不可用。" }, upstream.status === 404 ? 404 : 502);
  }

  const headers = new Headers({
    "Content-Type": contentType,
    "Access-Control-Allow-Origin": "*",
    "Cache-Control": hasVersion
      ? "public, max-age=86400, stale-while-revalidate=604800"
      : "public, max-age=300, stale-while-revalidate=3600",
    "X-Content-Type-Options": "nosniff",
    "Content-Security-Policy": "sandbox; default-src 'none'",
  });
  const response = new Response(upstream.body, { status: 200, headers });
  if (cache) {
    ctx.waitUntil(cache.put(cacheKey, response.clone()));
  }
  return response;
}

async function servePublicCoversIndex(request, env, ctx) {
  const reqUrl = new URL(request.url);
  const cache = typeof caches !== "undefined" ? caches.default : null;
  const cacheKey = new Request(reqUrl.origin + "/api/public/covers", { method: "GET" });
  if (cache && !reqUrl.searchParams.get("t")) {
    const cached = await cache.match(cacheKey);
    if (cached) return cached;
  }

  const owner = env.GITHUB_OWNER || "nalizzl";
  const siteRepo = env.SITE_REPO || "wuyan-fieldnotes";
  const upstreamUrl = `https://raw.githubusercontent.com/${owner}/${siteRepo}/main/docs/public/index.json`;
  const upstream = await fetch(upstreamUrl, {
    headers: { "User-Agent": "wuyan-vault-api" },
    cache: "no-store",
  });
  if (!upstream.ok) {
    return jsonResponse(request, env, { error: "无法读取封面配置。" }, upstream.status === 404 ? 404 : 502);
  }
  const data = await upstream.json().catch(() => ({}));
  const headers = new Headers({
    "Content-Type": "application/json; charset=utf-8",
    "Access-Control-Allow-Origin": "*",
    "Cache-Control": "public, max-age=60, stale-while-revalidate=600",
    "X-Content-Type-Options": "nosniff",
  });
  const response = new Response(JSON.stringify({ covers: data.covers || {} }), { status: 200, headers });
  if (cache) {
    ctx.waitUntil(cache.put(cacheKey, response.clone()));
  }
  return response;
}

async function publicAccess(request, env, ctx, path) {
  const missing = () => jsonResponse(request, env, { error: "此内容不可访问。" }, 404);
  if (request.method === "GET") {
    if (path === "/api/public/covers") {
      return servePublicCoversIndex(request, env, ctx);
    }
    const coverMatch = /^\/api\/public\/cover\/((?:files|notes)\.(?:webp|png|jpg|gif|svg|avif))$/.exec(path);
    if (coverMatch) {
      return servePublicCover(request, env, ctx, coverMatch[1]);
    }
  }
  const match = /^\/api\/public\/(files|notes)\/([a-zA-Z0-9_-]+)$/.exec(path);
  if (request.method !== "GET" || (!match && path !== "/api/public/catalog")) return missing();
  const repo = env.PRIVATE_REPO || "wuyan-vault-data";
  // Pin the latest revision before evaluating visibility. Never use a cached public index.
  const head = await githubApi(env, repo, "git/ref/heads/main");
  const raw = await githubResponse(env, repo, "contents/vault.json?ref=" + head.object.sha, "GET", undefined, true)
    .catch(error => { if (error.status !== 404) throw error; return null; });
  const catalog = raw ? await raw.json() : {};
  if (!match) {
    const list = {};
    for (const [kind, folderKey] of [["files", "folders"], ["notes", "noteFolders"]]) {
      list[kind] = (catalog[kind] || []).filter(item => item.isPublic === true).map(publicMetadata);
      const used = new Set(list[kind].map(item => item.folderId).filter(Boolean));
      list[folderKey] = (catalog[folderKey] || []).filter(folder => used.has(folder.id))
        .map(({ id, name }) => ({ id, name }));
    }
    return jsonResponse(request, env, list);
  }
  const [, kind, id] = match;
  const item = (catalog[kind] || []).find(entry => entry.id === id && entry.isPublic === true);
  if (!item) return missing();
  if (kind === "notes") return jsonResponse(request, env, { ...publicMetadata(item), text: item.text || "" });
  if (item.storage === "r2") return serveObject(request, env, item, corsHeaders(request, env));
  if (!/^[0-9a-f]{40}$/.test(item.sha || "")) return missing();
  const blob = await githubResponse(env, repo, "git/blobs/" + item.sha, "GET", undefined, true);
  const headers = corsHeaders(request, env);
  headers.set("Content-Type", "application/octet-stream");
  headers.set("X-Content-Type-Options", "nosniff");
  headers.set("Content-Security-Policy", "sandbox; default-src 'none'");
  headers.set("Content-Disposition", "attachment; filename*=UTF-8''" + encodeURIComponent(item.name).replace(/['()*]/g, c => "%" + c.charCodeAt(0).toString(16)));
  return new Response(blob.body, { headers });
}

async function uploadDropFileToPrivateVault(env, fileBytes, filename, folderId) {
  const privateRepo = env.PRIVATE_REPO || "wuyan-vault-data";
  const blob = await githubApi(env, privateRepo, "git/blobs", "POST", {
    encoding: "base64",
    content: toBase64(fileBytes),
  });
  const fileId = crypto.randomUUID();

  for (let attempt = 0; attempt < 3; attempt++) {
    const head = await githubApi(env, privateRepo, "git/ref/heads/main");
    const revision = head.object.sha;
    const commit = await githubApi(env, privateRepo, "git/commits/" + revision);
    let catalog;
    try {
      const buf = await githubApi(env, privateRepo, "contents/vault.json?ref=" + revision, "GET", undefined, true);
      catalog = JSON.parse(new TextDecoder().decode(buf));
    } catch (e) {
      if (e.status !== 404) throw e;
      catalog = {};
    }
    if (!Array.isArray(catalog.files)) catalog.files = [];
    if (!Array.isArray(catalog.notes)) catalog.notes = [];
    if (!Array.isArray(catalog.folders)) catalog.folders = [];
    if (!Array.isArray(catalog.noteFolders)) catalog.noteFolders = [];

    const validFolderId = folderId && catalog.folders.some((f) => f.id === folderId) ? folderId : "";
    catalog.files.push({
      id: fileId,
      name: filename,
      date: new Date().toISOString(),
      size: fileBytes.byteLength,
      folderId: validFolderId,
      sha: blob.sha,
      isPublic: false,
    });

    const treeChanges = [
      { path: "objects/" + fileId, mode: "100644", type: "blob", sha: blob.sha },
      { path: "vault.json", mode: "100644", type: "blob", content: JSON.stringify(catalog) },
    ];
    const nextTree = await githubApi(env, privateRepo, "git/trees", "POST", {
      base_tree: commit.tree.sha,
      tree: treeChanges,
    });
    const nextCommit = await githubApi(env, privateRepo, "git/commits", "POST", {
      message: "Drop upload: " + filename,
      tree: nextTree.sha,
      parents: [revision],
    });
    try {
      await githubApi(env, privateRepo, "git/refs/heads/main", "PATCH", {
        sha: nextCommit.sha,
        force: false,
      });
      return { id: fileId, name: filename, size: fileBytes.byteLength, folderId: validFolderId };
    } catch (err) {
      if (![409, 422].includes(err.status) || attempt === 2) throw err;
    }
  }
  throw new Error("写入仓库冲突，请重试。");
}

async function readDropsIndex(env) {
  const raw = await env.WUYAN_KV.get(DROPS_INDEX_KEY);
  if (!raw) return [];
  try {
    const list = JSON.parse(raw);
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
}

async function writeDropsIndex(env, list) {
  await env.WUYAN_KV.put(DROPS_INDEX_KEY, JSON.stringify(list));
}

function sanitizeFilename(rawName, senderName) {
  let base = "";
  try {
    base = decodeURIComponent(rawName || "");
  } catch {
    base = rawName || "";
  }
  base = base.replace(/[\\/:*?"<>|\r\n\t]+/g, "_").trim().slice(0, 140) || "uploaded-file";
  let sender = "";
  try {
    sender = decodeURIComponent(senderName || "");
  } catch {
    sender = senderName || "";
  }
  sender = sender.replace(/[\\/:*?"<>|\r\n\t[\]]+/g, "").trim().slice(0, 24);
  return sender ? `[${sender}] ${base}` : base;
}

const objects = objectStorage({githubApi, toBase64, requireOwnerSession, corsHeaders, jsonResponse});

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    const path = url.pathname;

    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: corsHeaders(request, env) });
    }

    try {
      // 1. Health & configuration readiness check (never reveals any secret)
      if (path === "/health" && request.method === "GET") {
        return jsonResponse(request, env, {
          ok: true,
          objectStorage: Boolean(env.FILES),
          directUploads: directUploadAvailable(env),
          analyticsConfigured: Boolean(env.CF_ANALYTICS_TOKEN),
          configured: Boolean(env.GITHUB_PAT && env.LOGIN_PASSWORD),
        });
      }

      if (path.startsWith("/api/storage/")) return await objects.handle(request, env);
      if (path.startsWith("/api/public/")) return await publicAccess(request, env, ctx, path);

      // 2. Owner cross-device single-password login
      if (path === "/api/auth/login" && request.method === "POST") {
        if (!env.GITHUB_PAT || !env.LOGIN_PASSWORD) {
          return jsonResponse(request, env, {
            error: "云端服务尚未配置 GITHUB_PAT 或 LOGIN_PASSWORD，请先在 Cloudflare 后台添加环境变量。",
          }, 503);
        }
        const ip = request.headers.get("CF-Connecting-IP") || "unknown";
        const rlKey = "rl:login:" + ip;
        const rl = await checkRateLimit(env, rlKey, LOGIN_RL_MAX, LOGIN_RL_WINDOW);
        if (!rl.allowed) {
          console.log(JSON.stringify({ event: "login_rate_limited", ip }));
          return jsonResponse(request, env, { error: "密码尝试次数过多，请 15 分钟后再试。" }, 429);
        }

        const body = await request.json().catch(() => null);
        const password = typeof body?.password === "string" ? body.password : "";
        const remember = Boolean(body?.remember);
        if (!password) {
          return jsonResponse(request, env, { error: "请输入登录密码。" }, 400);
        }

        const ok = await timingSafeStringEqual(password, String(env.LOGIN_PASSWORD));
        if (!ok) {
          await bumpRateLimit(env, rlKey, rl.count, LOGIN_RL_WINDOW);
          console.log(JSON.stringify({ event: "login_failed", ip, attempts: rl.count + 1 }));
          return jsonResponse(request, env, { error: "登录密码不正确。" }, 401);
        }

        const ttl = remember ? SESSION_TTL_REMEMBER : SESSION_TTL_SHORT;
        const token = "wuyan_sess_" + randomHex(32);
        const hash = await sha256Hex(token);
        const expiresAt = new Date(Date.now() + ttl * 1000).toISOString();
        await env.WUYAN_KV.put(
          "sess:" + hash,
          JSON.stringify({ createdAt: new Date().toISOString(), expiresAt }),
          { expirationTtl: ttl }
        );
        ctx.waitUntil(env.WUYAN_KV.delete(rlKey));
        console.log(JSON.stringify({ event: "login_success", remember, expiresAt }));
        return jsonResponse(request, env, { token, expiresAt });
      }

      // 3. Session verify & logout
      if (path === "/api/auth/me" && request.method === "GET") {
        const session = await requireOwnerSession(request, env);
        if (!session) return jsonResponse(request, env, { error: "登录会话已过期，请重新输入密码。" }, 401);
        return jsonResponse(request, env, { authenticated: true, expiresAt: session.expiresAt });
      }

      if (path === "/api/auth/logout" && request.method === "POST") {
        const token = getBearerToken(request);
        if (token) {
          const hash = await sha256Hex(token);
          await env.WUYAN_KV.delete("sess:" + hash);
        }
        return jsonResponse(request, env, { ok: true });
      }

      // 4. Streaming GitHub Proxy for owner sessions (GITHUB_PAT never leaves Cloudflare)
      if (path.startsWith("/api/gh/")) {
        const session = await requireOwnerSession(request, env);
        if (!session) return jsonResponse(request, env, { error: "登录会话已过期，请重新登录。" }, 401);
        if (!env.GITHUB_PAT) return jsonResponse(request, env, { error: "服务端未配置 GITHUB_PAT。" }, 503);

        const rest = path.slice("/api/gh/".length);
        const slashIdx = rest.indexOf("/");
        const repo = slashIdx === -1 ? rest : rest.slice(0, slashIdx);
        const route = slashIdx === -1 ? "" : rest.slice(slashIdx + 1);
        const allowedRepos = [env.PRIVATE_REPO || "wuyan-vault-data", env.SITE_REPO || "wuyan-fieldnotes"];
        if (!allowedRepos.includes(repo)) {
          return jsonResponse(request, env, { error: "禁止访问目标仓库。" }, 403);
        }

        if (repo === env.SITE_REPO && !["GET", "HEAD"].includes(request.method) &&
            request.headers.get("X-Vault-Client") !== "covers-v1") {
          return jsonResponse(request, env, { error: "请刷新网站以使用新版分享功能。" }, 409);
        }
        const owner = env.GITHUB_OWNER || "nalizzl";
        const ghUrl = `https://api.github.com/repos/${owner}/${repo}${route ? "/" + route : ""}${url.search}`;
        const fwdHeaders = new Headers({
          Authorization: "Bearer " + env.GITHUB_PAT,
          Accept: request.headers.get("Accept") || "application/vnd.github+json",
          "User-Agent": "wuyan-vault-api",
        });
        const contentType = request.headers.get("Content-Type");
        if (contentType) fwdHeaders.set("Content-Type", contentType);

        const hasBody = !["GET", "HEAD"].includes(request.method);
        const ghRes = await fetch(ghUrl, {
          method: request.method,
          headers: fwdHeaders,
          body: hasBody ? request.body : undefined,
        });

        const outHeaders = corsHeaders(request, env);
        const resCt = ghRes.headers.get("Content-Type");
        if (resCt) outHeaders.set("Content-Type", resCt);
        return new Response(ghRes.body, { status: ghRes.status, headers: outHeaders });
      }

      // 5. Owner File Drop Management (/api/drops)
      if (path === "/api/drops" && request.method === "GET") {
        const session = await requireOwnerSession(request, env);
        if (!session) return jsonResponse(request, env, { error: "请先登录。" }, 401);

        const now = Date.now();
        const index = await readDropsIndex(env);
        const active = [];
        let changed = false;
        for (const entry of index) {
          if (Date.parse(entry.expiresAt) <= now) {
            changed = true;
            continue;
          }
          const liveRaw = await env.WUYAN_KV.get("drop:" + entry.token);
          if (!liveRaw) {
            changed = true;
            continue;
          }
          try {
            const live = JSON.parse(liveRaw);
            active.push(live);
          } catch {
            changed = true;
          }
        }
        if (changed) ctx.waitUntil(writeDropsIndex(env, active));
        if (active.some(d=>d.multipart)) {
          const {counts,bytes} = await objects.dropUsage(env);
          for (const d of active) if (d.multipart) Object.assign(d,inviteUsage(d,counts,bytes));
        }
        return jsonResponse(request, env, { drops: active });
      }

      if (path === "/api/drops" && request.method === "POST") {
        const session = await requireOwnerSession(request, env);
        if (!session) return jsonResponse(request, env, { error: "请先登录。" }, 401);

        const body = await request.json().catch(() => null);
        const title = String(body?.title || "").trim().slice(0, 80) || "文件收集箱";
        const note = String(body?.note || "").trim().slice(0, 300);
        const folderId = String(body?.folderId || "").trim().slice(0, 80);
        const folderName = String(body?.folderName || "").trim().slice(0, 80);
        const expiresInHours = Math.min(24 * 30, Math.max(1, Number(body?.expiresInHours) || 72));
        const maxFiles = Math.min(500, Math.max(0, Math.floor(Number(body?.maxFiles) || 0)));
        const maxFileMb = Math.min(env.FILES ? maxDropMb : HARD_DROP_MAX_MB, Math.max(1, Math.floor(Number(body?.maxFileMb) || 25)));

        const id = crypto.randomUUID();
        const token = "drop_" + randomHex(18);
        const ttlSec = Math.round(expiresInHours * 3600);
        const createdAt = new Date().toISOString();
        const expiresAt = new Date(Date.now() + ttlSec * 1000).toISOString();

        const record = {
          id,
          token,
          title,
          note,
          folderId,
          folderName,
          createdAt,
          expiresAt,
          maxFiles,
          multipart: Boolean(env.FILES),
          sharedBudget: Boolean(env.FILES),
          maxFileMb,
          uploadedCount: 0,
        };
        await env.WUYAN_KV.put("drop:" + token, JSON.stringify(record), { expirationTtl: ttlSec });
        const index = await readDropsIndex(env);
        const nextIndex = [record, ...index.filter((d) => Date.parse(d.expiresAt) > Date.now())].slice(0, 50);
        await writeDropsIndex(env, nextIndex);
        console.log(JSON.stringify({ event: "drop_created", id, expiresInHours, maxFiles }));
        return jsonResponse(request, env, { drop: record }, 201);
      }

      if (path.startsWith("/api/drops/") && request.method === "DELETE") {
        const session = await requireOwnerSession(request, env);
        if (!session) return jsonResponse(request, env, { error: "请先登录。" }, 401);

        const id = path.slice("/api/drops/".length);
        const index = await readDropsIndex(env);
        const target = index.find((d) => d.id === id);
        if (target?.token) {
          await env.WUYAN_KV.delete("drop:" + target.token);
        }
        const nextIndex = index.filter((d) => d.id !== id);
        await writeDropsIndex(env, nextIndex);
        console.log(JSON.stringify({ event: "drop_revoked", id }));
        return jsonResponse(request, env, { ok: true });
      }

      // 6. Public Upload-Only Drop Endpoints (/api/drop/:token)
      const dropInfoMatch = path.match(/^\/api\/drop\/(drop_[a-f0-9]+)$/);
      if (dropInfoMatch && request.method === "GET") {
        const token = dropInfoMatch[1];
        const raw = await env.WUYAN_KV.get("drop:" + token);
        if (!raw) return jsonResponse(request, env, { error: "此收件链接不存在、已过期或已被撤销。" }, 404);
        const drop = JSON.parse(raw);
        if (Date.parse(drop.expiresAt) <= Date.now()) {
          return jsonResponse(request, env, { error: "此收件链接已过期。" }, 410);
        }
        let usage = {uploadedCount:drop.uploadedCount,totalBytes:null,uploadedBytes:null};
        if (drop.multipart) {
          const {counts,bytes} = await objects.dropUsage(env);
          usage = inviteUsage(drop,counts,bytes);
        }
        return jsonResponse(request, env, {
          title: drop.title,
          note: drop.note,
          folderName: drop.folderName,
          expiresAt: drop.expiresAt,
          maxFiles: drop.maxFiles,
          multipart: Boolean(drop.multipart),
          maxFileMb: drop.maxFileMb,
          ...usage,
        });
      }

      const partRoute = /^\/api\/drop\/(drop_[a-f0-9]{36})\/(start|part|complete|abort)$/.exec(path);
      if (partRoute && request.method === "POST") {
        const raw = await env.WUYAN_KV.get("drop:" + partRoute[1]);
        const drop = raw && JSON.parse(raw);
        if (!drop || Date.parse(drop.expiresAt) <= Date.now()) return jsonResponse(request,env,{error:"收件链接已失效。"},410);
        if (partRoute[2] === "start") {
          const key = "rl:drop:" + (request.headers.get("CF-Connecting-IP") || "unknown");
          const rate = await checkRateLimit(env,key,DROP_RL_MAX,DROP_RL_WINDOW);
          if (!rate.allowed) return jsonResponse(request,env,{error:"上传过于频繁，请稍后重试。"},429);
          await bumpRateLimit(env,key,rate.count,DROP_RL_WINDOW);
        }
        return await receivePart(request,env,drop,partRoute[2],objects,
          sanitizeFilename(request.headers.get("X-File-Name"),request.headers.get("X-Sender-Name")),
          (body,status)=>jsonResponse(request,env,body,status));
      }
      const dropUploadMatch = path.match(/^\/api\/drop\/(drop_[a-f0-9]+)\/upload$/);
      if (dropUploadMatch && request.method === "POST") {
        if (!env.GITHUB_PAT) {
          return jsonResponse(request, env, { error: "收件服务暂未就绪，请联系空间主人。" }, 503);
        }
        const ip = request.headers.get("CF-Connecting-IP") || "unknown";
        const rlKey = "rl:drop:" + ip;
        const rl = await checkRateLimit(env, rlKey, DROP_RL_MAX, DROP_RL_WINDOW);
        if (!rl.allowed) {
          return jsonResponse(request, env, { error: "上传过于频繁，请稍后再试。" }, 429);
        }

        const token = dropUploadMatch[1];
        const raw = await env.WUYAN_KV.get("drop:" + token);
        if (!raw) return jsonResponse(request, env, { error: "此收件链接已失效或已被撤销。" }, 404);
        const drop = JSON.parse(raw);
        const remainingSec = Math.floor((Date.parse(drop.expiresAt) - Date.now()) / 1000);
        if (remainingSec <= 0) {
          return jsonResponse(request, env, { error: "此收件链接已过期。" }, 410);
        }
        if (drop.maxFiles > 0 && drop.uploadedCount >= drop.maxFiles) {
          return jsonResponse(request, env, { error: "此收件链接已达到最大接收文件数上限。" }, 410);
        }

        if (drop.multipart) return jsonResponse(request,env,{error:"请刷新收件页以使用分片上传。"},400);
        const maxBytes = Math.min(drop.maxFileMb || HARD_DROP_MAX_MB, HARD_DROP_MAX_MB) * 1024 * 1024;
        const clHeader = Number(request.headers.get("Content-Length") || 0);
        if (clHeader > maxBytes) {
          return jsonResponse(request, env, { error: `单个文件不能超过 ${drop.maxFileMb || HARD_DROP_MAX_MB} MB。` }, 413);
        }

        const buf = await request.arrayBuffer();
        if (buf.byteLength === 0) {
          return jsonResponse(request, env, { error: "不能上传空文件。" }, 400);
        }
        if (buf.byteLength > maxBytes) {
          return jsonResponse(request, env, { error: `单个文件不能超过 ${drop.maxFileMb || HARD_DROP_MAX_MB} MB。` }, 413);
        }

        const filename = sanitizeFilename(
          request.headers.get("X-File-Name"),
          request.headers.get("X-Sender-Name")
        );

        await bumpRateLimit(env, rlKey, rl.count, DROP_RL_WINDOW);
        const saved = env.FILES
          ? await objects.saveDrop(env, buf, filename, drop.folderId)
          : await uploadDropFileToPrivateVault(env, new Uint8Array(buf), filename, drop.folderId);

        const updatedDrop = { ...drop, uploadedCount: (drop.uploadedCount || 0) + 1 };
        await env.WUYAN_KV.put("drop:" + token, JSON.stringify(updatedDrop), {
          expirationTtl: Math.max(60, remainingSec),
        });
        ctx.waitUntil(
          (async () => {
            const idx = await readDropsIndex(env);
            const next = idx.map((d) => (d.id === drop.id ? updatedDrop : d));
            await writeDropsIndex(env, next);
          })()
        );

        console.log(JSON.stringify({ event: "drop_upload_success", dropId: drop.id, size: saved.size }));
        return jsonResponse(request, env, {
          ok: true,
          name: saved.name,
          size: saved.size,
          uploadedCount: updatedDrop.uploadedCount,
          maxFiles: updatedDrop.maxFiles,
        });
      }

      return jsonResponse(request, env, { error: "Not found" }, 404);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      console.error(JSON.stringify({ event: "unhandled_error", path: path.replace(/drop_[a-f0-9]+/g,"[invite]"), method: request.method, error: message }));
      return jsonResponse(request, env, { error: "服务端处理失败，请稍后重试。" }, 500);
    }
  },
};
