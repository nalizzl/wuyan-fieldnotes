const owner = 'nalizzl';
const privateRepo = 'wuyan-vault-data';
const siteRepo = 'wuyan-fieldnotes';
const apiRoot = 'https://api.github.com/repos/' + owner + '/';
const rawRoot = 'https://raw.githubusercontent.com/' + owner + '/' + siteRepo + '/main/';
const workerOrigins = ['https://wuyan-vault-login.pages.dev', 'https://wuyan-vault-api.wuyan-space.workers.dev'];
let routeProbe;

function findWorkerRoute() {
    if (!routeProbe) {
        routeProbe = Promise.any(workerOrigins.map(async origin => {
            const response = await fetchAuth(origin + '/health', {cache: 'no-store', referrerPolicy: 'no-referrer'});
            const health = await response.json();
            if (!response.ok || health.ok !== true) throw new Error();
            return {origin, health};
        })).catch(() => {
            routeProbe = undefined;
            throw new Error('当前网络无法连接登录服务。仍可浏览公开资料，请稍后重试登录。');
        });
    }
    return routeProbe;
}

async function workerFetch(path, init, authRequest = false) {
    const route = await findWorkerRoute();
    try {
        const send = authRequest ? fetchAuth : fetch;
        return await send(route.origin + path, init);
    } catch (error) {
        routeProbe = undefined;
        throw error;
    }
}
export const CF_SECRETS_URL = 'https://dash.cloudflare.com/2f7335670227e682f30e2ce2a37911a3/workers/services/view/wuyan-vault-api/production/settings';
const publicIndexPath = 'docs/public/index.json';
const limit = 50 * 1024 * 1024;
let credential = '';
let authMode = ''; // 'worker' | 'pat' | ''

export function getAuthMode() {
    return authMode;
}

export function legacyDropUrl(token) {
    return 'https://file-intake-7c31.pages.dev/#' + encodeURIComponent(token);
}

function isLocalHost() {
    return typeof location !== 'undefined' && ['localhost', '127.0.0.1'].includes(location.hostname);
}

function safeDownloadFilename(name, fallbackExt) {
    const clean = (name || 'untitled').replace(/[\\/:*?"<>|]/g, '_').trim() || 'untitled';
    if (!fallbackExt) return clean;
    return /\.(md|markdown|txt)$/i.test(clean) ? clean : clean + fallbackExt;
}

function encodeRepoPath(path) {
    return path.split('/').map(encodeURIComponent).join('/');
}

function relativeFromDocs(repoPath) {
    return './' + encodeRepoPath(repoPath.replace(/^docs\//, ''));
}

function folderKeyFor(kind) {
    return kind === 'notes' ? 'noteFolders' : 'folders';
}

export function getPublicUrl(kind, item) {
    if (kind === 'notes') {
        const base = typeof location !== 'undefined' && !isLocalHost()
            ? location.origin + location.pathname
            : 'https://' + owner + '.github.io/' + siteRepo + '/';
        return base + '#note/' + item.id;
    }
    return workerOrigins[0] + '/api/public/files/' + encodeURIComponent(item.id);
}

async function fetchAuth(url, init) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8000);
    try {
        const response = await fetch(url, {...init, signal: controller.signal});
        const data = await response.text();
        return new Response(data, {status: response.status, headers: response.headers});
    } catch {
        throw new Error('当前网络无法连接登录服务。仍可浏览公开资料，请稍后重试登录。');
    } finally {
        clearTimeout(timer);
    }
}

async function api(repo, route, method = 'GET', payload, raw = false) {
    if (!credential) throw new Error('请先登录私人仓库。');
    const headers = {Authorization: 'Bearer ' + credential, Accept: raw ? 'application/vnd.github.raw+json' : 'application/vnd.github+json'};
    if (payload) headers['Content-Type'] = 'application/json';
    if (authMode === 'worker' && repo === siteRepo && method !== 'GET') headers['X-Vault-Client'] = 'covers-v1';
    const path = repo + (route ? '/' + route : '');
    const init = {method, headers, body: payload && JSON.stringify(payload), cache: 'no-store', referrerPolicy: 'no-referrer'};
    const response = authMode === 'worker'
        ? await workerFetch('/api/gh/' + path, init)
        : await (!route ? fetchAuth : fetch)(apiRoot + path, init);
    if (!response.ok) {
        const error = new Error(
            response.status === 401 && authMode === 'worker'
                ? '登录会话已失效，请重新输入密码。'
                : 'GitHub 请求失败（' + response.status + '），请检查网络及仓库权限。'
        );
        error.status = response.status;
        throw error;
    }
    if (raw) return response.blob();
    return response.status === 204 ? null : response.json();
}

async function workerJson(path, opts = {}) {
    const headers = {'Content-Type': 'application/json', ...(opts.headers || {})};
    if (opts.auth) {
        if (!credential || authMode !== 'worker') throw new Error('请使用云端密码登录后再操作。');
        headers.Authorization = 'Bearer ' + credential;
    }
    const res = await workerFetch(path, {
        method: opts.method || 'GET',
        headers,
        body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
        cache: 'no-store',
        referrerPolicy: 'no-referrer',
    }, path.startsWith('/api/auth/'));
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
        const err = new Error(data?.error || ('云端服务请求失败（' + res.status + '）'));
        err.status = res.status;
        throw err;
    }
    return data;
}

export async function checkCloudAuthStatus() {
    try {
        return (await findWorkerRoute()).health;
    } catch {
        return {ok: false, configured: false};
    }
}

export async function loginWithPassword(password, remember = true) {
    const data = await workerJson('/api/auth/login', {
        method: 'POST',
        body: {password, remember},
    });
    authMode = 'worker';
    credential = data.token;
    return data;
}

export async function restoreWorkerSession(token) {
    const clean = (token || '').trim();
    if (!clean) throw new Error('无有效会话。');
    authMode = 'worker';
    credential = clean;
    try {
        await workerJson('/api/auth/me', {auth: true});
        return true;
    } catch (err) {
        authMode = '';
        credential = '';
        throw err;
    }
}

export async function login(token) {
    authMode = 'pat';
    credential = token.trim();
    try {
        const repo = await api(privateRepo, '');
        if (!repo.private || !repo.permissions?.push) throw new Error('需要私人仓库的写入权限。');
    } catch (error) {
        authMode = '';
        credential = '';
        throw error;
    }
}

export function logout() {
    const prevMode = authMode;
    const prevCred = credential;
    authMode = '';
    credential = '';
    if (prevMode === 'worker' && prevCred) {
        workerFetch('/api/auth/logout', {
            method: 'POST',
            headers: {Authorization: 'Bearer ' + prevCred},
            cache: 'no-store',
            referrerPolicy: 'no-referrer',
        }).catch(() => {});
    }
}

async function privateDropBase() {
    const config = await api(privateRepo, 'contents/settings/intake.json', 'GET', undefined, true);
    const {baseUrl} = JSON.parse(await config.text());
    const url = new URL(baseUrl);
    if (url.protocol !== 'https:' || !url.pathname.endsWith('/') || url.search || url.hash) {
        throw new Error('收件地址配置无效。');
    }
    return url.href;
}

function withDropLink(drop, base) {
    if (!/^drop_[a-f0-9]{36}$/.test(drop.token)) throw new Error('收件码无效。');
    return {...drop, shareUrl: base + drop.token.slice(5)};
}

export async function listDrops() {
    const [base, data] = await Promise.all([privateDropBase(), workerJson('/api/drops', {auth: true})]);
    return (data.drops || []).map(drop => withDropLink(drop, base));
}

export async function createDrop(payload) {
    const base = await privateDropBase();
    const data = await workerJson('/api/drops', {method: 'POST', auth: true, body: payload});
    return withDropLink(data.drop, base);
}

export async function revokeDrop(id) {
    await workerJson('/api/drops/' + encodeURIComponent(id), {method: 'DELETE', auth: true});
}

function toBase64(bytes) {
    const parts = [];
    for (let offset = 0; offset < bytes.length; offset += 24576) {
        parts.push(btoa(String.fromCharCode(...bytes.subarray(offset, offset + 24576))));
    }
    return parts.join('');
}

function normalizeCatalog(catalog) {
    const out = catalog && typeof catalog === 'object' ? catalog : {};
    if (!Array.isArray(out.files)) out.files = [];
    if (!Array.isArray(out.notes)) out.notes = [];
    if (!Array.isArray(out.folders)) out.folders = [];
    if (!Array.isArray(out.noteFolders)) out.noteFolders = [];
    if (!out.covers || typeof out.covers !== 'object') out.covers = {};
    return out;
}

export function resolvePublicAssetUrls(repoPath, version) {
    const q = version ? '?v=' + encodeURIComponent(version) : '';
    const localUrl = relativeFromDocs(repoPath) + q;
    const remoteUrl = rawRoot + encodeRepoPath(repoPath) + q;
    const coverMatch = /^docs\/public\/covers\/((?:files|notes)\.[a-z0-9]+)$/i.exec(repoPath || '');
    if (coverMatch) {
        const file = encodeURIComponent(coverMatch[1]);
        return {
            src: localUrl,
            edgeSrc: workerOrigins[0] + '/api/public/cover/' + file + q,
            edgeFallbackSrc: workerOrigins[1] + '/api/public/cover/' + file + q,
            fallbackSrc: remoteUrl,
        };
    }
    return {src: localUrl, fallbackSrc: remoteUrl};
}

async function readCatalog(repo, path, revision = 'main') {
    let info;
    try {
        info = await api(repo, 'contents/' + path + '?ref=' + revision);
    } catch (error) {
        if (error.status !== 404) throw error;
        return {catalog: normalizeCatalog({}), sha: null};
    }
    let text;
    if (info.encoding === 'base64' && typeof info.content === 'string') {
        const bytes = Uint8Array.from(atob(info.content), c => c.charCodeAt(0));
        text = new TextDecoder().decode(bytes);
    } else {
        const file = await api(repo, 'git/blobs/' + info.sha, 'GET', undefined, true);
        text = await file.text();
    }
    return {catalog: normalizeCatalog(JSON.parse(text)), sha: info.sha};
}

async function snapshotRepo(repo, catalogPath) {
    const head = await api(repo, 'git/ref/heads/main');
    const revision = head.object.sha;
    const [commit, snapshot] = await Promise.all([
        api(repo, 'git/commits/' + revision),
        readCatalog(repo, catalogPath, revision),
    ]);
    return {catalog: snapshot.catalog, revision, tree: commit.tree.sha};
}

function snapshot() {
    return readCatalog(privateRepo, 'vault.json');
}

// Contents API atomically compares the file SHA and commits the new catalog.
async function changeCatalog(repo, path, message, edit) {
    for (let attempt = 0; attempt < 3; attempt++) {
        const {catalog, sha} = await readCatalog(repo, path);
        const result = edit(catalog);
        if (result === unchangedCatalog) return;
        const content = toBase64(new TextEncoder().encode(JSON.stringify(catalog)));
        try {
            await api(repo, 'contents/' + path, 'PUT', {message, content, ...(sha ? {sha} : {})});
            return result;
        } catch (error) {
            if (![409, 422].includes(error.status) || attempt === 2) throw error;
        }
    }
}

const unchangedCatalog = Symbol('unchanged catalog');

async function changeRepo(repo, catalogPath, message, edit) {
    for (let attempt = 0; attempt < 3; attempt++) {
        const {catalog, revision, tree} = await snapshotRepo(repo, catalogPath);
        const changes = [];
        const result = await edit(catalog, changes, revision, tree);
        if (result === unchangedCatalog) return;
        changes.push({path: catalogPath, mode: '100644', type: 'blob', content: JSON.stringify(catalog)});
        const next = await api(repo, 'git/trees', 'POST', {base_tree: tree, tree: changes});
        const commit = await api(repo, 'git/commits', 'POST', {message, tree: next.sha, parents: [revision]});
        try {
            await api(repo, 'git/refs/heads/main', 'PATCH', {sha: commit.sha, force: false});
            return result;
        } catch (error) {
            if (![409, 422].includes(error.status) || attempt === 2) throw error;
        }
    }
}

function change(message, edit) {
    return changeRepo(privateRepo, 'vault.json', message, edit);
}

async function pathExistsInRepo(repo, path, ref) {
    try {
        await api(repo, 'contents/' + encodeRepoPath(path) + (ref ? '?ref=' + ref : ''));
        return true;
    } catch (error) {
        if (error.status === 404) return false;
        throw error;
    }
}

async function fetchPublicJson(repoPath) {
    const localUrl = relativeFromDocs(repoPath) + '?t=' + Date.now();
    const remoteUrl = rawRoot + encodeRepoPath(repoPath) + '?t=' + Date.now();
    const candidates = isLocalHost() ? [localUrl] : [localUrl, remoteUrl];
    let lastErr;
    for (const url of candidates) {
        try {
            const res = await fetch(url, {cache: 'no-store', referrerPolicy: 'no-referrer'});
            if (res.ok) return await res.json();
            if (res.status === 404) lastErr = Object.assign(new Error('未找到公开内容。'), {status: 404});
            else lastErr = new Error('读取公开内容失败（' + res.status + '）。');
        } catch (err) {
            lastErr = err;
        }
    }
    throw lastErr || new Error('无法读取公开内容。');
}

async function publicResponse(path) {
    const response = await workerFetch('/api/public/' + path, {cache: 'no-store', referrerPolicy: 'no-referrer'});
    if (response.status === 404) throw new Error('此内容已转为私密或已删除。');
    if (!response.ok) throw new Error('暂时无法读取公开内容，请稍后重试。');
    return response;
}

export async function readFastCoverCatalog() {
    const localUrl = relativeFromDocs(publicIndexPath) + '?t=' + Date.now();
    if (isLocalHost()) {
        const res = await fetch(localUrl, {cache: 'no-store', referrerPolicy: 'no-referrer'});
        if (!res.ok) throw new Error('无法读取本地封面配置。');
        const data = await res.json();
        return data.covers || {};
    }
    const fetchJson = async (url, signal) => {
        const res = await fetch(url, {cache: 'no-store', referrerPolicy: 'no-referrer', signal});
        if (!res.ok) throw new Error('HTTP ' + res.status);
        const data = await res.json();
        if (!data || typeof data !== 'object') throw new Error('Invalid cover catalog');
        return data.covers || {};
    };
    const acLocal = new AbortController();
    const acEdge = new AbortController();
    const timeout = setTimeout(() => {
        acLocal.abort();
        acEdge.abort();
    }, 8000);
    let triggerEdge;
    const edgeGate = new Promise(resolve => { triggerEdge = resolve; });
    const headStart = setTimeout(() => triggerEdge(), 220);

    const localTask = fetchJson(localUrl, acLocal.signal)
        .then(covers => { clearTimeout(headStart); acEdge.abort(); return covers; })
        .catch(err => { clearTimeout(headStart); triggerEdge(); throw err; });
    const edgeTask = edgeGate
        .then(() => {
            if (acEdge.signal.aborted) throw new Error('Aborted');
            return fetchJson(workerOrigins[0] + '/api/public/covers', acEdge.signal);
        })
        .then(covers => { acLocal.abort(); return covers; });

    try {
        return await Promise.any([localTask, edgeTask]);
    } finally {
        clearTimeout(headStart);
        clearTimeout(timeout);
    }
}

export async function readPublicCatalog() {
    const [catalog, covers] = await Promise.all([
        publicResponse('catalog').then(response => response.json()),
        readFastCoverCatalog().catch(() => fetchPublicJson(publicIndexPath).then(d => d.covers || {}).catch(() => ({}))),
    ]);
    return {...catalog, covers};
}

export async function readOwnerCoverCatalog() {
    const file = await api(siteRepo, 'contents/' + publicIndexPath + '?ref=main', 'GET', undefined, true);
    return JSON.parse(await file.text()).covers || {};
}

export async function saveCloudCover(slot, coverData) {
    const ext = (coverData.ext || 'webp').replace(/[^a-z0-9]/gi, '').toLowerCase() || 'webp';
    const nextPath = 'docs/public/covers/' + slot + '.' + ext;
    const siteBlob = await api(siteRepo, 'git/blobs', 'POST', {
        encoding: 'base64',
        content: toBase64(coverData.bytes),
    });
    const updatedAt = new Date().toISOString();
    const meta = {
        path: nextPath,
        name: coverData.name || '自定义封面',
        width: coverData.width || 1600,
        height: coverData.height || 1000,
        fit: coverData.fit || 'auto',
        pos: coverData.pos || 'center',
        ...(coverData.placeholder ? {placeholder: coverData.placeholder} : {}),
        updatedAt,
    };
    await changeRepo(siteRepo, publicIndexPath, 'Update ' + slot + ' cover image', async (publicCatalog, changes, revision) => {
        const prevPath = publicCatalog.covers?.[slot]?.path;
        if (prevPath && prevPath !== nextPath && await pathExistsInRepo(siteRepo, prevPath, revision)) {
            changes.push({path: prevPath, mode: '100644', type: 'blob', sha: null});
        }
        changes.push({path: nextPath, mode: '100644', type: 'blob', sha: siteBlob.sha});
        publicCatalog.covers = {...(publicCatalog.covers || {}), [slot]: meta};
    });
    return meta;
}

export async function updateCloudCoverMeta(slot, patch) {
    let saved = null;
    await changeRepo(siteRepo, publicIndexPath, 'Adjust ' + slot + ' cover display', publicCatalog => {
        const prev = publicCatalog.covers?.[slot];
        if (!prev) throw new Error('云端封面不存在，请重新插入图片。');
        saved = {...prev, ...patch, updatedAt: new Date().toISOString()};
        publicCatalog.covers = {...(publicCatalog.covers || {}), [slot]: saved};
    });
    return saved;
}

export async function clearCloudCover(slot) {
    await changeRepo(siteRepo, publicIndexPath, 'Reset ' + slot + ' cover image', async (publicCatalog, changes, revision) => {
        const prevPath = publicCatalog.covers?.[slot]?.path;
        if (prevPath && await pathExistsInRepo(siteRepo, prevPath, revision)) {
            changes.push({path: prevPath, mode: '100644', type: 'blob', sha: null});
        }
        if (publicCatalog.covers && slot in publicCatalog.covers) {
            const nextCovers = {...publicCatalog.covers};
            delete nextCovers[slot];
            publicCatalog.covers = nextCovers;
        }
    });
}

export async function readPublicNote(id) {
    return (await publicResponse('notes/' + encodeURIComponent(id))).json();
}

export async function readList(kind) {
    return (await snapshot()).catalog[kind];
}

export async function readVaultData() {
    const [{catalog}, repoInfo] = await Promise.all([snapshot(), api(privateRepo, '')]);
    return {
        files: catalog.files,
        notes: catalog.notes,
        folders: catalog.folders,
        noteFolders: catalog.noteFolders,
        repoDiskBytes: Math.max(0, Number(repoInfo?.size || 0) * 1024),
        directUploads: authMode === 'worker' && (await findWorkerRoute()).health.directUploads === true,
        objectStorage: authMode === 'worker' && (await findWorkerRoute()).health.objectStorage === true,
    };
}

function entry(catalog, kind, id) {
    const found = catalog[kind].find(x => x.id === id);
    if (!found) throw new Error('此项目已经移除，请刷新。');
    return found;
}

const STREAM_DOWNLOAD_LIMIT = 40 * 1024 * 1024; // Files <= 40 MiB stream in-app with live progress; larger files hand off directly to native browser download

function createProgressMeter(direction, totalBytes, totalCount, emit) {
    const startedAt = performance.now();
    let lastSampleAt = startedAt;
    let lastSampleBytes = 0;
    let emaSpeed = 0;
    let lastEmitAt = 0;

    return function report({label, phase = '', loadedBytes = 0, total = totalBytes, doneCount = 0, percentOverride = undefined, force = false}) {
        if (!emit) return;
        const now = performance.now();
        if (!force && now - lastEmitAt < 75) return;

        const clampedLoaded = total > 0 ? Math.min(total, Math.max(0, loadedBytes)) : Math.max(0, loadedBytes);
        const dtSec = (now - lastSampleAt) / 1000;
        if (dtSec >= 0.14 && clampedLoaded >= lastSampleBytes) {
            const inst = (clampedLoaded - lastSampleBytes) / dtSec;
            emaSpeed = emaSpeed > 0 ? emaSpeed * 0.72 + inst * 0.28 : inst;
            lastSampleAt = now;
            lastSampleBytes = clampedLoaded;
        }
        lastEmitAt = now;

        let percent = percentOverride;
        if (percent === undefined) {
            percent = total > 0 ? Math.min(100, Math.round((clampedLoaded / total) * 100)) : null;
        }
        const elapsedMs = now - startedAt;
        const speedBps = elapsedMs > 250 && emaSpeed > 0 ? emaSpeed : 0;
        const remaining = total > clampedLoaded ? total - clampedLoaded : 0;
        const etaSeconds = speedBps > 0 && remaining > 0 ? Math.ceil(remaining / speedBps) : undefined;

        emit({
            direction,
            label,
            phase,
            percent,
            loadedBytes: clampedLoaded,
            totalBytes: total,
            speedBps,
            etaSeconds,
            doneCount,
            totalCount,
        });
    };
}

function xhrJson(url, {method = 'GET', headers = {}, body = undefined, onUploadProgress = undefined, timeoutMs = 0} = {}) {
    if (typeof XMLHttpRequest === 'undefined') {
        return fetch(url, {method, headers, body, cache: 'no-store', referrerPolicy: 'no-referrer', signal:timeoutMs ? AbortSignal.timeout(timeoutMs) : undefined}).then(async response => {
            const result = await response.json().catch(() => ({}));
            if (!response.ok) throw Object.assign(new Error(result.error || '文件传输失败。'), {status: response.status});
            return result;
        });
    }
    return new Promise((resolve, reject) => {
        const xhr = new XMLHttpRequest();
        xhr.open(method, url, true);
        xhr.timeout = timeoutMs;
        xhr.ontimeout = () => reject(new Error('传输超时，请重试。'));
        for (const [key, value] of Object.entries(headers)) {
            if (value !== undefined && value !== null) xhr.setRequestHeader(key, String(value));
        }
        if (onUploadProgress && xhr.upload) {
            let lastTotal = 0;
            xhr.upload.onprogress = evt => {
                if (evt.lengthComputable && evt.total > 0) lastTotal = evt.total;
                onUploadProgress(evt.loaded, evt.lengthComputable ? evt.total : lastTotal);
            };
            xhr.upload.onload = () => {
                onUploadProgress(lastTotal || 1, lastTotal || 1);
            };
        }
        xhr.onerror = () => reject(new Error('网络连接中断，请重试。'));
        xhr.onabort = () => reject(new Error('传输已取消。'));
        xhr.onload = () => {
            let result = {};
            try { result = xhr.responseText ? JSON.parse(xhr.responseText) : {}; } catch {}
            if (xhr.status >= 200 && xhr.status < 300) {
                resolve(result);
            } else {
                reject(Object.assign(new Error(result.error || result.message || ('文件传输失败（' + xhr.status + '）。')), {status: xhr.status}));
            }
        };
        xhr.send(body);
    });
}

async function storageUploadRequest(path, method, body, extraHeaders = {}, onUploadProgress = undefined, timeoutMs = 0) {
    const route = await findWorkerRoute();
    const headers = {...extraHeaders, Authorization: 'Bearer ' + credential};
    try {
        return await xhrJson(route.origin + '/api/storage/' + path, {method, headers, body, onUploadProgress, timeoutMs});
    } catch (error) {
        if (!error.status) routeProbe = undefined;
        throw error;
    }
}

async function readResponseBlobWithProgress(response, fallbackSize, itemName, onProgress, resetTimeout) {
    const headerLength = Number(response.headers?.get?.('Content-Length') || 0);
    const totalBytes = headerLength > 0 ? headerLength : Math.max(0, Number(fallbackSize) || 0);
    if (!response.body || typeof response.body.getReader !== 'function') {
        const blob = await response.blob();
        onProgress?.({
            direction: 'download',
            label: itemName,
            percent: 100,
            loadedBytes: blob.size,
            totalBytes: Math.max(totalBytes, blob.size),
        });
        return blob;
    }

    const meter = createProgressMeter('download', totalBytes, 1, onProgress);
    const reader = response.body.getReader();
    const chunks = [];
    let loaded = 0;
    meter({label: itemName, phase: '正在接收数据', loadedBytes: 0, total: totalBytes, force: true});

    while (true) {
        const {done, value} = await reader.read();
        if (done) break;
        if (value && value.byteLength) {
            resetTimeout();
            chunks.push(value);
            loaded += value.byteLength;
            const knownTotal = totalBytes > 0 ? Math.max(totalBytes, loaded) : 0;
            meter({
                label: itemName,
                phase: '正在下载',
                loadedBytes: loaded,
                total: knownTotal,
                percentOverride: knownTotal > 0 ? Math.min(99, Math.round((loaded / knownTotal) * 100)) : null,
            });
        }
    }

    const mime = response.headers?.get?.('Content-Type') || 'application/octet-stream';
    const blob = new Blob(chunks, {type: mime});
    meter({label: itemName, phase: '已完成', loadedBytes: blob.size, total: Math.max(totalBytes, blob.size), percentOverride: 100, force: true});
    return blob;
}

function storageRequest(path, method, body, json = true, extraHeaders = {}) {
    const headers = {...extraHeaders, Authorization: 'Bearer ' + credential};
    if (json && body !== undefined) headers['Content-Type'] = 'application/json';
    return workerFetch('/api/storage/' + path, {
        method, headers, body: json ? JSON.stringify(body) : body,
        cache: 'no-store', referrerPolicy: 'no-referrer',
    }).then(async response => {
        const result = await response.json();
        if (!response.ok) throw Object.assign(new Error(result.error || '文件传输失败。'), {status: response.status});
        return result;
    });
}

async function retryTransfer(send) {
    for (let attempt = 0; ; attempt++) {
        try { return await send(); }
        catch (error) {
            if (attempt >= 2 || (error.status && error.status < 500 && ![408,429].includes(error.status))) throw error;
            await new Promise(resolve => setTimeout(resolve, 500 * (attempt + 1)));
        }
    }
}

let preferDirectUpload = false;

async function directPart(base, query, number, part, onProgress) {
    const {url} = await storageRequest(base + 'sign-part' + query, 'POST', {number, size:part.size});
    return new Promise((resolve, reject) => {
        const xhr = new XMLHttpRequest();
        const fail = () => reject(new Error('R2 直传未成功，请检查网络和存储桶跨域设置。'));
        xhr.open('PUT', url);
        xhr.timeout = 120000;
        xhr.onerror = xhr.ontimeout = xhr.onabort = fail;
        if (onProgress) xhr.upload.onprogress = e => onProgress(e.loaded, part.size);
        xhr.onload = () => {
            const etag = xhr.getResponseHeader('ETag')?.replace(/^"|"$/g, '');
            if (xhr.status < 200 || xhr.status >= 300 || !etag) return fail();
            resolve({partNumber:number, etag});
        };
        xhr.send(part);
    });
}

function relayPart(base, query, number, part, onProgress, timeoutMs = 0) {
    return storageUploadRequest(base + 'part' + query, 'PUT', part, {'X-Upload-Part':String(number)}, onProgress, timeoutMs);
}

// Reuse one part number so that the benchmark never creates a catalog entry.
export async function compareUploadRoutes(onStage) {
    preferDirectUpload = false;
    const size = 8 * 1024 * 1024;
    const bytes = new Uint8Array(size);
    for (let i = 0; i < size; i += 65536) crypto.getRandomValues(bytes.subarray(i, i + 65536));
    const part = new Blob([bytes]);
    const {id, uploadId} = await storageRequest('uploads', 'POST', {name:'upload-route-check.bin', size, folderId:''});
    const base = 'uploads/' + encodeURIComponent(id) + '/';
    const query = '?uploadId=' + encodeURIComponent(uploadId);
    const totals = {direct:0, relay:0};
    let expectedTag;
    try {
        const order = ['relay','direct','direct','relay'];
        for (const [i, route] of order.entries()) {
            onStage((route === 'relay' ? '当前线路' : 'R2 直传') + ' · ' + (i + 1) + '/4');
            const start = performance.now();
            const result = route === 'relay' ? await relayPart(base, query, 1, part, undefined, 120000)
                : await directPart(base, query, 1, part);
            totals[route] += performance.now() - start;
            const tag = result.etag.replace(/^"|"$/g, '');
            if (expectedTag && tag !== expectedTag) throw new Error('两条线路返回的分片校验值不同。');
            expectedTag = tag;
        }
    } finally {
        await retryTransfer(() => storageRequest(base + 'abort' + query, 'DELETE'));
    }
    preferDirectUpload = totals.direct < totals.relay * 0.85;
    return {direct: totals.direct / 2000, relay: totals.relay / 2000, useDirect:preferDirectUpload};
}

async function uploadObject(file, folderId, onBytesProgress) {
    // Remember only transfer receipts. Check the actual bytes before reusing a part.
    const fingerprint = JSON.stringify([folderId || '', file.name, file.size, file.lastModified]);
    const digest = async bytes => Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)),
        n => n.toString(16).padStart(2, '0')).join('');
    const checkpoint = 'wuyan-r2-transfer:' + await digest(new TextEncoder().encode(fingerprint));
    let state;
    try { state = JSON.parse(localStorage.getItem(checkpoint)); } catch {}
    if (!state || Date.now() - state.started > 6 * 86400000) {
        onBytesProgress?.(0, '正在初始化分片传输…', true);
        const session = await storageRequest('uploads', 'POST', {name: file.name, size: file.size, folderId});
        if (session.entry) {
            onBytesProgress?.(file.size, '上传完成', true);
            return session.entry;
        }
        state = {session, receipts: [], started: Date.now()};
    }
    const remember = () => {try {localStorage.setItem(checkpoint, JSON.stringify(state));} catch {}};
    const forget = () => {try {localStorage.removeItem(checkpoint);} catch {}};
    remember();
    const {id, uploadId, partBytes} = state.session;
    const base = 'uploads/' + encodeURIComponent(id) + '/';
    const query = '?uploadId=' + encodeURIComponent(uploadId);
    const count = Math.ceil(file.size / partBytes);
    const parts = new Array(count);
    const partLoaded = new Float64Array(count);
    const sumLoaded = () => {
        let s = 0;
        for (let i = 0; i < count; i++) s += partLoaded[i];
        return Math.min(file.size, s);
    };

    let next = 0, failure;
    async function sendNext() {
        while (!failure && next < count) {
            const index = next++;
            const part = file.slice(index * partBytes, (index + 1) * partBytes);
            try {
                const hash = await digest(await part.arrayBuffer());
                let receipt = state.receipts[index];
                if (!receipt || receipt.hash !== hash) {
                    const result = await retryTransfer(() => {
                        partLoaded[index] = 0;
                        const progress = (loaded, total) => {
                            const scaled = total > 0 ? Math.round((loaded / total) * part.size) : loaded;
                            partLoaded[index] = Math.min(part.size, scaled);
                            onBytesProgress?.(sumLoaded(), '分片并行传输中');
                        };
                        if (preferDirectUpload) {
                            return directPart(base, query, index + 1, part, progress).catch(() => {
                                preferDirectUpload = false;
                                return relayPart(base, query, index + 1, part, progress);
                            });
                        }
                        return relayPart(base, query, index + 1, part, progress);
                    });
                    receipt = {hash, part: result};
                    state.receipts[index] = receipt;
                    remember();
                }
                parts[index] = receipt.part;
                partLoaded[index] = part.size;
                onBytesProgress?.(sumLoaded(), '分片并行传输中', true);
            } catch (error) {
                failure ??= error;
            }
        }
    }
    await Promise.all(Array.from({length: Math.min(3, count)}, sendNext));
    if (failure) {
        if (failure.status === 404 || failure.status === 410) forget();
        throw failure;
    }
    onBytesProgress?.(file.size, '正在合并分片并写入目录…', true);
    const entry = await retryTransfer(() => storageRequest(base + 'complete' + query, 'POST', {parts}));
    forget();
    return entry;
}

const documentBatchBytes = 8 * 1024 * 1024;

async function uploadDocuments(files, folderId, onBatchBytes) {
    let pending = files.map(file => ({id:crypto.randomUUID(), file}));
    const entries = [];
    const failed = [];
    const totalBatchBytes = files.reduce((s, f) => s + Math.max(0, f.size), 0);
    let committedBytes = 0;
    // Keep item IDs stable even if the server committed a batch but its reply was lost.
    for (let attempt = 0; pending.length && attempt < 3; attempt++) {
        const pendingBytes = pending.reduce((s, item) => s + Math.max(0, item.file.size), 0);
        const form = new FormData();
        form.append('folderId', folderId || '');
        for (const {id, file} of pending) form.append(id, file, file.name);
        try {
            const result = await storageUploadRequest(
                'documents',
                'POST',
                form,
                {},
                (loaded, total) => {
                    const ratio = total > 0 ? Math.min(1, loaded / total) : 0;
                    const est = committedBytes + Math.round(ratio * pendingBytes);
                    onBatchBytes?.(Math.min(totalBatchBytes, est), ratio >= 0.99 ? '正在写入云端目录…' : '正在传输');
                }
            );
            entries.push(...result.entries);
            const retryIds = new Set(result.failed);
            for (const item of pending) {
                if (!retryIds.has(item.id)) committedBytes += Math.max(0, item.file.size);
            }
            pending = pending.filter(item => retryIds.has(item.id));
            onBatchBytes?.(Math.min(totalBatchBytes, committedBytes), pending.length ? '正在重试未完成文件…' : '已完成', true);
        } catch (error) {
            if (attempt === 2 || (error.status && error.status < 500 && ![408,429].includes(error.status))) {
                failed.push(...pending.map(({file}) => file.name + '（' + error.message + '）'));
                return {entries, failed};
            }
        }
        if (pending.length && attempt < 2) await new Promise(resolve => setTimeout(resolve, 500 * (attempt + 1)));
    }
    failed.push(...pending.map(({file}) => file.name + '（写入失败）'));
    return {entries, failed};
}

async function uploadToObjects(files, folderId, progress, onSaved) {
    const entries = [], failed = [];
    const totalBytes = files.reduce((s, f) => s + Math.max(0, f.size), 0);
    const meter = createProgressMeter('upload', totalBytes, files.length, progress);
    let cursor = 0;
    let completedBytes = 0;
    let doneFiles = 0;
    function saved(items) {
        entries.push(...items);
        if (items.length) onSaved?.(items);
    }
    meter({
        label: files.length === 1 ? '正在上传 ' + files[0].name : '正在上传 ' + files.length + ' 个文件',
        phase: '准备传输',
        loadedBytes: 0,
        doneCount: 0,
        force: true,
    });
    while (cursor < files.length) {
        const file = files[cursor];
        if (!file.name.trim() || file.name.length > 255) {
            failed.push(file.name + '（文件名无效）');
            completedBytes += Math.max(0, file.size);
            doneFiles++;
            cursor++;
        } else if (file.size > documentBatchBytes) {
            cursor++;
            const itemLabel = files.length === 1 ? '正在上传 ' + file.name : `正在上传 (${doneFiles + 1}/${files.length}) · ${file.name}`;
            try {
                const entryItem = await uploadObject(file, folderId, (bytes, phase, force = false) => {
                    const totalLoaded = completedBytes + bytes;
                    const pct = totalBytes > 0
                        ? Math.min(phase.includes('合并') ? 99 : 99, Math.round((totalLoaded / totalBytes) * 100))
                        : null;
                    meter({label: itemLabel, phase, loadedBytes: totalLoaded, doneCount: doneFiles, percentOverride: pct, force});
                });
                saved([entryItem]);
            } catch (error) {
                failed.push(file.name + '（' + error.message + '）');
            }
            completedBytes += Math.max(0, file.size);
            doneFiles++;
        } else {
            const batch = [];
            let batchBytes = 0;
            while (cursor < files.length && batch.length < 16) {
                const next = files[cursor];
                if (batchBytes + next.size > documentBatchBytes || !next.name.trim() || next.name.length > 255) break;
                batch.push(next);
                batchBytes += next.size;
                cursor++;
            }
            const batchLabel = batch.length === 1
                ? '正在上传 ' + batch[0].name
                : `正在上传 ${batch.length} 个文件（${doneFiles + 1}–${doneFiles + batch.length}/${files.length}）`;
            const result = await uploadDocuments(batch, folderId, (bytes, phase, force = false) => {
                const totalLoaded = completedBytes + bytes;
                const pct = totalBytes > 0
                    ? Math.min(99, Math.round((totalLoaded / totalBytes) * 100))
                    : null;
                meter({label: batchLabel, phase, loadedBytes: totalLoaded, doneCount: doneFiles, percentOverride: pct, force});
            });
            saved(result.entries);
            failed.push(...result.failed);
            completedBytes += batchBytes;
            doneFiles += batch.length;
        }
        meter({
            label: doneFiles >= files.length ? '传输完成' : `已完成 ${doneFiles}/${files.length} 个文件`,
            phase: doneFiles >= files.length ? '全部入库' : '',
            loadedBytes: completedBytes,
            doneCount: doneFiles,
            percentOverride: doneFiles >= files.length ? 100 : (totalBytes > 0 ? Math.min(99, Math.round((completedBytes / totalBytes) * 100)) : null),
            force: true,
        });
    }
    return {saved:entries.length, entries, failed};
}

export async function uploadFiles(files, folderId, progress, onSaved) {
    const useObjects = authMode === 'worker' && (await findWorkerRoute()).health.objectStorage === true;
    if (useObjects) return uploadToObjects(files, folderId, progress, onSaved);
    const totalBytes = files.reduce((s, f) => s + Math.max(0, f.size), 0);
    const meter = createProgressMeter('upload', totalBytes, files.length, progress);
    const prepared = new Array(files.length);
    const fileLoaded = new Float64Array(files.length);
    const sumLoaded = () => {
        let s = 0;
        for (let i = 0; i < files.length; i++) s += fileLoaded[i];
        return Math.min(totalBytes, s);
    };
    const failed = [];
    let cursor = 0;
    let completed = 0;

    meter({
        label: files.length === 1 ? '正在上传 ' + files[0].name : '正在上传 ' + files.length + ' 个文件',
        phase: '正在读取并传输',
        loadedBytes: 0,
        doneCount: 0,
        force: true,
    });

    const route = authMode === 'worker' ? await findWorkerRoute() : null;
    async function prepareNext() {
        while (cursor < files.length) {
            const index = cursor++;
            const file = files[index];
            try {
                if (file.size > limit) throw new Error('GitHub 通道单文件上限为 50 MiB。大文件请使用已启用 R2 的云端密码登录。');
                const payload = JSON.stringify({
                    encoding: 'base64', content: toBase64(new Uint8Array(await file.arrayBuffer()))
                });
                const url = authMode === 'worker'
                    ? route.origin + '/api/gh/' + privateRepo + '/git/blobs'
                    : apiRoot + privateRepo + '/git/blobs';
                const blob = await xhrJson(url, {
                    method: 'POST',
                    headers: {
                        Authorization: 'Bearer ' + credential,
                        Accept: 'application/vnd.github+json',
                        'Content-Type': 'application/json',
                    },
                    body: payload,
                    onUploadProgress: (loaded, total) => {
                        const ratio = total > 0 ? Math.min(1, loaded / total) : 0;
                        fileLoaded[index] = Math.round(ratio * file.size);
                        const loadedAll = sumLoaded();
                        const pct = totalBytes > 0 ? Math.min(95, Math.round((loadedAll / totalBytes) * 95)) : null;
                        meter({
                            label: files.length === 1 ? '正在上传 ' + file.name : `正在上传 (${completed + 1}/${files.length}) · ${file.name}`,
                            phase: '正在传输',
                            loadedBytes: loadedAll,
                            doneCount: completed,
                            percentOverride: pct,
                        });
                    },
                });
                fileLoaded[index] = file.size;
                prepared[index] = {id: crypto.randomUUID(), name: file.name, date: new Date().toISOString(), size: file.size, folderId, sha: blob.sha, isPublic: false};
            } catch (error) {
                fileLoaded[index] = file.size;
                failed.push(file.name + '（' + error.message + '）');
            }
            completed++;
            const loadedAll = sumLoaded();
            meter({
                label: `已传输 ${completed}/${files.length} 个文件`,
                phase: '正在处理',
                loadedBytes: loadedAll,
                doneCount: completed,
                percentOverride: totalBytes > 0 ? Math.min(95, Math.round((loadedAll / totalBytes) * 95)) : null,
                force: true,
            });
        }
    }
    await Promise.all(Array.from({length: Math.min(files.length, 2)}, prepareNext));
    const entries = prepared.filter(Boolean);
    if (entries.length) {
        meter({
            label: '正在保存 ' + entries.length + ' 个文件到目录…',
            phase: '提交索引',
            loadedBytes: totalBytes,
            doneCount: completed,
            percentOverride: 98,
            force: true,
        });
        await change('Upload ' + entries.length + ' files', (catalog, changes) => {
            if (folderId) entry(catalog, 'folders', folderId);
            for (const item of entries) {
                catalog.files.push(item);
                changes.push({path: 'objects/' + item.id, mode: '100644', type: 'blob', sha: item.sha});
            }
        });
    }
    meter({label: '上传完成', phase: '已保存', loadedBytes: totalBytes, doneCount: completed, percentOverride: 100, force: true});
    if (entries.length) onSaved?.(entries);
    return {saved: entries.length, entries, failed};
}

export async function setVisibilityBatch(kind, items, makePublic, onProgress) {
    if (!['files', 'notes'].includes(kind)) throw new Error('项目类型无效。');
    const ids = new Set(items.map(item => item.id));
    if (!ids.size) return {changed: 0, links: []};
    onProgress?.(makePublic ? '正在开放访问…' : '正在撤回公开访问…');
    const result = await changeCatalog(privateRepo, 'vault.json', 'Update visibility', catalog => {
        const targets = catalog[kind].filter(item => ids.has(item.id));
        if (targets.length !== ids.size) throw new Error('所选项目已发生变化，请刷新后重试。');
        const changing = targets.filter(item => Boolean(item.isPublic) !== makePublic);
        for (const item of changing) {
            item.isPublic = makePublic;
            delete item.publicPath;
        }
        return {changed: changing.length, links: makePublic
            ? targets.map(item => ({id: item.id, name: item.name, url: getPublicUrl(kind, item)})) : []};
    });
    return result;
}

export async function setVisibility(kind, item, makePublic) {
    const res = await setVisibilityBatch(kind, [item], makePublic);
    return makePublic ? (res.links[0]?.url || getPublicUrl(kind, item)) : '';
}

export async function deleteItemsBatch(kind, items, onProgress) {
    const objectItems = kind === 'files' ? items.filter(item => item.storage === 'r2') : [];
    if (objectItems.length) {
        if (authMode !== 'worker') throw new Error('请使用云端密码登录后删除 R2 文件。');
        onProgress?.(`正在删除 ${items.length} 项…`);
        const result = await storageRequest('delete', 'POST', {ids:objectItems.map(item=>item.id)});
        const others = items.filter(item => item.storage !== 'r2');
        if (!others.length) return result;
        const legacy = await deleteItemsBatch(kind, others, onProgress);
        return {deleted:result.deleted+legacy.deleted, unpublished:result.unpublished+legacy.unpublished};
    }
    const uniqueIds = Array.from(new Set(items.map(x => x.id)));
    if (!uniqueIds.length) return {deleted: 0, unpublished: 0};
    const idSet = new Set(uniqueIds);
    let unpublished = 0;
    let deletedCount = 0;

    onProgress?.(`正在删除 ${uniqueIds.length} 项…`);
    const message = 'Delete ' + kind;
    function removeEntries(catalog) {
        const existing = catalog[kind].filter(item => idSet.has(item.id));
        if (!existing.length) throw new Error('所选项目已不存在，请刷新。');
        deletedCount = existing.length;
        unpublished = existing.filter(item => item.isPublic).length;
        catalog[kind] = catalog[kind].filter(item => !idSet.has(item.id));
        return existing;
    }
    if (kind === 'files') {
        await change(message, async (catalog, changes, revision, tree) => {
            const existing = removeEntries(catalog);
            const root = await api(privateRepo, 'git/trees/' + tree);
            const objects = root.tree.find(item => item.path === 'objects' && item.type === 'tree');
            if (!objects && !root.truncated) return;
            const directory = objects && await api(privateRepo, 'git/trees/' + objects.sha);
            const paths = new Set(directory?.tree.map(item => item.path));
            for (const file of existing) {
                const path = 'objects/' + file.id;
                if (paths.has(file.id) || ((!directory || directory.truncated) && await pathExistsInRepo(privateRepo, path, revision))) {
                    changes.push({path, mode: '100644', type: 'blob', sha: null});
                }
            }
        });
    } else {
        await changeCatalog(privateRepo, 'vault.json', message, removeEntries);
    }

    return {deleted: deletedCount, unpublished};
}

export async function removeFolder(kind, id) {
    if (!id || !['files', 'notes'].includes(kind)) throw new Error('文件夹无效。');
    const key = folderKeyFor(kind);
    function moveToRoot(catalog) {
        const members = catalog[kind].filter(item => item.folderId === id);
        if (!members.length && !catalog[key].some(folder => folder.id === id)) return unchangedCatalog;
        for (const item of members) item.folderId = '';
        catalog[key] = catalog[key].filter(folder => folder.id !== id);
        return members;
    }

    await changeCatalog(privateRepo, 'vault.json', 'Remove folder', moveToRoot);
}

export async function moveItemsBatch(kind, ids, targetFolderId) {
    const selected = new Set(ids);
    if (!selected.size) return [];
    const folder = targetFolderId || '';
    const folderKey = folderKeyFor(kind);
    return changeCatalog(privateRepo, 'vault.json', 'Move ' + kind, catalog => {
        if (folder) entry(catalog, folderKey, folder);
        const moving = catalog[kind].filter(item => selected.has(item.id));
        if (moving.length !== selected.size) throw new Error('部分项目已被删除，请刷新后重试。');
        for (const item of moving) item.folderId = folder;
        return moving;
    });
}

export async function request(path, opts = {}) {
    const [kind, id, action] = path.split('/');
    const data = opts.body ? JSON.parse(opts.body) : {};
    const method = opts.method || 'GET';
    if (method === 'GET') {
        if (kind === 'locations') return {items: [], cursor: null};
        const {catalog} = await snapshot();
        return id ? entry(catalog, kind, id) : {items: catalog[kind], cursor: null};
    }

    if (method === 'DELETE') {
        if (kind === 'folders' || kind === 'noteFolders') await removeFolder(kind === 'folders' ? 'files' : 'notes', id);
        else await deleteItemsBatch(kind, [entry((await snapshot()).catalog, kind, id)]);
        return;
    }

    if (action === 'location') {
        await moveItemsBatch(kind, [id], data.folderId || '');
        return;
    }

    return changeCatalog(privateRepo, 'vault.json', 'Update ' + kind, catalog => {
        const name = data.name.trim();
        if (!name) throw new Error('请输入名称。');
        if ((kind === 'folders' || kind === 'noteFolders') && catalog[kind].some(x => x.name.toLowerCase() === name.toLowerCase())) {
            throw new Error('已有同名文件夹。');
        }
        const item = id ? entry(catalog, kind, id) : {id: crypto.randomUUID(), isPublic: false};
        Object.assign(item, {name, date: new Date().toISOString()});
        if (kind === 'notes') {
            if (!id) {
                if (data.folderId) entry(catalog, 'noteFolders', data.folderId);
                item.folderId = data.folderId || '';
            }
            Object.assign(item, {text: data.text, size: new Blob([data.text]).size});
        }
        if (!id) catalog[kind].push(item);
        return item;
    });
}

function triggerBlobDownload(blob, filename) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
}

const MIME_BY_EXT = {
    pdf: 'application/pdf',
    png: 'image/png',
    jpg: 'image/jpeg',
    jpeg: 'image/jpeg',
    webp: 'image/webp',
    gif: 'image/gif',
    svg: 'image/svg+xml',
    bmp: 'image/bmp',
    avif: 'image/avif',
    ico: 'image/x-icon',
    mp4: 'video/mp4',
    webm: 'video/webm',
    mov: 'video/quicktime',
    ogv: 'video/ogg',
    mp3: 'audio/mpeg',
    wav: 'audio/wav',
    m4a: 'audio/mp4',
    aac: 'audio/aac',
    flac: 'audio/flac',
    ogg: 'audio/ogg',
    txt: 'text/plain;charset=utf-8',
    md: 'text/plain;charset=utf-8',
    markdown: 'text/plain;charset=utf-8',
    json: 'application/json;charset=utf-8',
    csv: 'text/csv;charset=utf-8',
    tsv: 'text/tab-separated-values;charset=utf-8',
    xml: 'text/plain;charset=utf-8',
    yml: 'text/plain;charset=utf-8',
    yaml: 'text/plain;charset=utf-8',
    log: 'text/plain;charset=utf-8',
    html: 'text/plain;charset=utf-8',
    css: 'text/plain;charset=utf-8',
    js: 'text/plain;charset=utf-8',
    mjs: 'text/plain;charset=utf-8',
    ts: 'text/plain;charset=utf-8',
    tsx: 'text/plain;charset=utf-8',
    jsx: 'text/plain;charset=utf-8',
    py: 'text/plain;charset=utf-8',
    c: 'text/plain;charset=utf-8',
    h: 'text/plain;charset=utf-8',
    cpp: 'text/plain;charset=utf-8',
    java: 'text/plain;charset=utf-8',
    go: 'text/plain;charset=utf-8',
    rs: 'text/plain;charset=utf-8',
    sh: 'text/plain;charset=utf-8',
    sql: 'text/plain;charset=utf-8',
    ini: 'text/plain;charset=utf-8',
    toml: 'text/plain;charset=utf-8',
    tex: 'text/plain;charset=utf-8',
};

export function previewKindFor(name) {
    const ext = (name && name.includes('.') ? name.split('.').pop() || '' : '').toLowerCase();
    if (ext === 'pdf') return 'pdf';
    if (/^(png|jpe?g|webp|gif|svg|bmp|avif|ico)$/.test(ext)) return 'image';
    if (/^(mp4|webm|mov|ogv)$/.test(ext)) return 'video';
    if (/^(mp3|wav|m4a|aac|flac|ogg)$/.test(ext)) return 'audio';
    if (/^(txt|md|markdown|json|csv|tsv|xml|ya?ml|log|html?|css|m?js|tsx?|jsx|py|c|h|cpp|hpp|java|go|rs|sh|sql|ini|toml|tex|conf|env|gitignore)$/.test(ext)) return 'text';
    return 'unsupported';
}

let lastFileOrigin;

export async function fetchFileBlob(item, authenticated = true, onProgress = undefined, signal = undefined) {
    const id = encodeURIComponent(item.id);
    let path = '/api/public/files/' + id;
    let headers;
    let directUrl;
    if (authenticated && item.storage === 'r2' && authMode === 'worker') {
        path = '/api/storage/download/' + id;
        headers = {Authorization: 'Bearer ' + credential};
    } else if (authenticated && item.storage === 'r2' && !item.isPublic) {
        throw new Error('请使用云端密码登录以读取私密 R2 文件。');
    } else if (authenticated && credential && item.sha) {
        const gitPath = privateRepo + '/git/blobs/' + item.sha;
        headers = {Authorization: 'Bearer ' + credential, Accept: 'application/vnd.github.raw+json'};
        if (authMode === 'worker') path = '/api/gh/' + gitPath;
        else directUrl = apiRoot + gitPath;
    }
    const origins = lastFileOrigin ? [lastFileOrigin, ...workerOrigins.filter(o => o !== lastFileOrigin)] : workerOrigins;
    const urls = directUrl ? [directUrl] : origins.map(origin => origin + path);
    let rawBlob;
    for (const url of urls) {
        const controller = new AbortController();
        const cancel = () => controller.abort();
        if (signal?.aborted) throw new DOMException('预览已关闭。', 'AbortError');
        signal?.addEventListener('abort', cancel, {once: true});
        let timer;
        const resetTimeout = () => {
            clearTimeout(timer);
            timer = setTimeout(cancel, 15000);
        };
        try {
            resetTimeout();
            const response = await fetch(url, {headers, cache: 'no-store', referrerPolicy: 'no-referrer', signal: controller.signal});
            if (!response.ok) {
                const message = response.status === 404 ? '此文件已转为私密或已删除。'
                    : [401, 403].includes(response.status) ? '当前没有读取权限，请确认登录状态。' : '暂时无法读取文件，请重试。';
                throw Object.assign(new Error(message), {status: response.status});
            }
            resetTimeout();
            rawBlob = await readResponseBlobWithProgress(response, item.size, item.name, onProgress, resetTimeout);
            if (item.size > 0 && rawBlob.size !== Number(item.size)) throw new Error('文件接收不完整，请重试。');
            if (!directUrl) lastFileOrigin = new URL(url).origin;
            break;
        } catch (error) {
            if (signal?.aborted) throw new DOMException('预览已关闭。', 'AbortError');
            if (error.status && error.status < 500 && error.status !== 408) throw error;
            if (url === urls[urls.length - 1]) throw new Error('文件传输中断或服务暂时不可用，请重试。');
        } finally {
            clearTimeout(timer);
            signal?.removeEventListener('abort', cancel);
            controller.abort();
        }
    }
    const ext = (item.name && item.name.includes('.') ? item.name.split('.').pop() || '' : '').toLowerCase();
    const mime = MIME_BY_EXT[ext] || rawBlob.type || 'application/octet-stream';
    return rawBlob.type === mime ? rawBlob : new Blob([rawBlob], {type: mime});
}

export function saveBlobLocally(blob, filename) {
    triggerBlobDownload(blob, filename);
}

export async function download(item, authenticated = true, onProgress = undefined) {
    const tooLargeForMemory = Number(item.size || 0) > STREAM_DOWNLOAD_LIMIT;
    if (!onProgress || tooLargeForMemory) {
        if (item.isPublic || !authenticated) {
            const link = document.createElement('a');
            link.href = (await findWorkerRoute()).origin + '/api/public/files/' + encodeURIComponent(item.id);
            link.rel = 'noreferrer';
            link.click();
            return {nativeStream: true};
        }
        if (item.storage === 'r2') {
            if (authMode !== 'worker') throw new Error('请使用云端密码登录以下载私密 R2 文件。');
            const form = document.createElement('form');
            form.method = 'POST';
            form.action = (await findWorkerRoute()).origin + '/api/storage/download/' + encodeURIComponent(item.id);
            const field = document.createElement('input');
            field.type = 'hidden';
            field.name = 'session';
            field.value = credential;
            form.append(field);
            document.body.append(form);
            form.submit();
            form.remove();
            return {nativeStream: true};
        }
    }
    const blob = await fetchFileBlob(item, authenticated, onProgress);
    triggerBlobDownload(blob, item.name);
    return {nativeStream: false};
}

export async function downloadNote(item, authenticated = true) {
    let full = item;
    if (typeof full.text !== 'string') {
        full = authenticated && credential
            ? await request('notes/' + item.id)
            : await readPublicNote(item.id);
    }
    const content = `# ${full.name}\n\n${full.text || ''}\n`;
    const blob = new Blob([content], {type: 'text/markdown;charset=utf-8'});
    triggerBlobDownload(blob, safeDownloadFilename(full.name, '.md'));
}

export async function downloadBatch(kind, items, authenticated = true, onProgress) {
    const failed = [];
    const totalBytes = items.reduce((s, item) => s + Math.max(0, Number(item.size) || 0), 0);
    const meter = createProgressMeter('download', totalBytes, items.length, onProgress);
    let completedBytes = 0;

    for (let i = 0; i < items.length; i++) {
        const item = items[i];
        const itemLabel = `正在下载 (${i + 1}/${items.length}) · ${item.name}`;
        meter({
            label: itemLabel,
            phase: '正在请求文件',
            loadedBytes: completedBytes,
            doneCount: i,
            force: true,
        });
        try {
            if (kind === 'notes') {
                await downloadNote(item, authenticated);
            } else {
                await download(item, authenticated, sub => {
                    const loaded = completedBytes + Math.min(Math.max(0, item.size || 0), sub.loadedBytes || 0);
                    meter({
                        label: itemLabel,
                        phase: sub.phase || '正在下载',
                        loadedBytes: loaded,
                        doneCount: i,
                    });
                });
            }
        } catch (err) {
            failed.push(`${item.name}（${(err && err.message) || '下载失败'}）`);
        }
        completedBytes += Math.max(0, Number(item.size) || 0);
        meter({
            label: i + 1 >= items.length ? '下载完成' : `已下载 ${i + 1}/${items.length}`,
            phase: i + 1 >= items.length ? '全部完成' : '',
            loadedBytes: completedBytes,
            doneCount: i + 1,
            percentOverride: i + 1 >= items.length ? 100 : (totalBytes > 0 ? Math.min(99, Math.round((completedBytes / totalBytes) * 100)) : Math.round(((i + 1) / items.length) * 100)),
            force: true,
        });
        if (i < items.length - 1) {
            await new Promise(r => setTimeout(r, 260));
        }
    }
    return failed;
}

export async function readR2Usage(fresh = false) {
    if (authMode !== 'worker' || !credential) {
        throw new Error('请使用云端密码登录后查看 R2 额度。');
    }
    const res = await workerFetch('/api/storage/usage' + (fresh ? '?fresh=1' : ''), {
        headers: {Authorization: 'Bearer ' + credential},
        cache: 'no-store',
        referrerPolicy: 'no-referrer',
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || `读取 R2 额度失败（${res.status}）。`);
    return data;
}

export async function abortIncompleteUploads(options = {}) {
    if (authMode !== 'worker' || !credential) {
        throw new Error('请使用云端密码登录后清理未完成分片。');
    }
    const payload = typeof options === 'boolean'
        ? {force: options}
        : {force: Boolean(options?.force), ...(options?.key ? {key: String(options.key)} : {})};
    const res = await workerFetch('/api/storage/usage/abort-incomplete', {
        method: 'POST',
        headers: {
            Authorization: 'Bearer ' + credential,
            'Content-Type': 'application/json',
        },
        body: JSON.stringify(payload),
        cache: 'no-store',
        referrerPolicy: 'no-referrer',
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || `清理未完成分片失败（${res.status}）。`);
    return data;
}

export async function share(kind, item) {
    if (item.isPublic) {
        return getPublicUrl(kind, item);
    }
    return await setVisibility(kind, item, true);
}
