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

function safeName(name) {
    return encodeURIComponent(name.replace(/[^\p{L}\p{N}._ -]/gu, '_').slice(0, 90) || 'file');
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
    const path = item.publicPath || ('docs/public/files/' + item.id + '/' + safeName(item.name));
    return new URL(relativeFromDocs(path), isLocalHost() ? 'https://' + owner + '.github.io/' + siteRepo + '/' : location.href).href;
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

function prunePublicFoldersFor(publicCatalog, kind, allFolders) {
    const folderKey = folderKeyFor(kind);
    const usedFolderIds = new Set(publicCatalog[kind].map(item => item.folderId).filter(Boolean));
    const folderLookup = new Map((allFolders || publicCatalog[folderKey] || []).map(f => [f.id, f]));
    publicCatalog[folderKey] = Array.from(usedFolderIds)
        .map(id => folderLookup.get(id))
        .filter(Boolean)
        .map(f => ({id: f.id, name: f.name}))
        .sort((a, b) => a.name.localeCompare(b.name, 'zh'));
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

export async function readPublicCatalog() {
    try {
        const data = await fetchPublicJson(publicIndexPath);
        const covers = data?.covers && typeof data.covers === 'object' ? data.covers : {};
        return {
            files: Array.isArray(data?.files) ? data.files.map(f => ({...f, folderId: f.folderId || '', isPublic: true})) : [],
            notes: Array.isArray(data?.notes) ? data.notes.map(n => ({...n, folderId: n.folderId || '', isPublic: true})) : [],
            folders: Array.isArray(data?.folders) ? data.folders : [],
            noteFolders: Array.isArray(data?.noteFolders) ? data.noteFolders : [],
            covers: {
                files: covers.files || null,
                notes: covers.notes || null,
            },
        };
    } catch (error) {
        if (error?.status === 404) return {files: [], notes: [], folders: [], noteFolders: [], covers: {files: null, notes: null}};
        throw error;
    }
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

export async function readPublicNote(id, publicPath) {
    const path = publicPath || ('docs/public/notes/' + id + '.json');
    return await fetchPublicJson(path);
}

export const STORAGE_QUOTA_BYTES = 1024 * 1024 * 1024; // 1 GiB GitHub recommended repo & Pages limit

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
        quotaBytes: STORAGE_QUOTA_BYTES,
    };
}

function entry(catalog, kind, id) {
    const found = catalog[kind].find(x => x.id === id);
    if (!found) throw new Error('此项目已经移除，请刷新。');
    return found;
}

export async function uploadFiles(files, folderId, progress) {
    const prepared = new Array(files.length);
    const failed = [];
    let cursor = 0;
    let completed = 0;
    async function prepareNext() {
        while (cursor < files.length) {
            const index = cursor++;
            const file = files[index];
            try {
                if (file.size > limit) throw new Error('单个文件最大为 50 MiB。');
                const blob = await api(privateRepo, 'git/blobs', 'POST', {
                    encoding: 'base64', content: toBase64(new Uint8Array(await file.arrayBuffer()))
                });
                prepared[index] = {id: crypto.randomUUID(), name: file.name, date: new Date().toISOString(), size: file.size, folderId, sha: blob.sha, isPublic: false};
            } catch (error) {
                failed.push(file.name + '（' + error.message + '）');
            }
            progress('传输完成 ' + (++completed) + '/' + files.length);
        }
    }
    await Promise.all(Array.from({length: Math.min(files.length, 2)}, prepareNext));
    const entries = prepared.filter(Boolean);
    if (entries.length) {
        progress('正在保存 ' + entries.length + ' 个文件到目录…');
        await change('Upload ' + entries.length + ' files', (catalog, changes) => {
            if (folderId) entry(catalog, 'folders', folderId);
            for (const item of entries) {
                catalog.files.push(item);
                changes.push({path: 'objects/' + item.id, mode: '100644', type: 'blob', sha: item.sha});
            }
        });
    }
    return {saved: entries.length, entries, failed};
}

async function removeManyFromPublicSite(kind, itemsToRemove, allFolders) {
    if (!itemsToRemove.length) return;
    const removeIds = new Set(itemsToRemove.map(x => x.id));
    await changeRepo(
        siteRepo,
        publicIndexPath,
        itemsToRemove.length === 1 ? 'Unpublish ' + kind : 'Unpublish ' + itemsToRemove.length + ' ' + kind,
        async (publicCatalog, changes, revision) => {
            const pathSet = new Set();
            for (const item of itemsToRemove) {
                const existing = publicCatalog[kind].find(x => x.id === item.id);
                const targetPath = existing?.publicPath || item.publicPath || (kind === 'notes' ? 'docs/public/notes/' + item.id + '.json' : '');
                if (targetPath) pathSet.add(targetPath);
            }
            publicCatalog[kind] = publicCatalog[kind].filter(x => !removeIds.has(x.id));
            for (const targetPath of pathSet) {
                if (await pathExistsInRepo(siteRepo, targetPath, revision)) {
                    changes.push({path: targetPath, mode: '100644', type: 'blob', sha: null});
                }
            }
            prunePublicFoldersFor(publicCatalog, kind, allFolders);
        }
    );
}

export async function setVisibilityBatch(kind, items, makePublic, onProgress) {
    const uniqueIds = Array.from(new Set(items.map(x => x.id)));
    if (!uniqueIds.length) return {changed: 0, links: []};

    const {catalog: privCatalog} = await snapshot();
    const targets = uniqueIds
        .map(id => privCatalog[kind].find(x => x.id === id))
        .filter(Boolean);
    if (!targets.length) throw new Error('所选项目已不存在，请刷新。');

    const folderKey = folderKeyFor(kind);
    const toChange = targets.filter(t => Boolean(t.isPublic) !== makePublic);

    if (makePublic) {
        if (toChange.length) {
            const prepared = [];
            if (kind === 'files') {
                for (let i = 0; i < toChange.length; i++) {
                    const current = toChange[i];
                    onProgress?.(`正在同步公开文件 ${i + 1}/${toChange.length} · ${current.name}`);
                    const blobBytes = new Uint8Array(await (await api(privateRepo, 'git/blobs/' + current.sha, 'GET', undefined, true)).arrayBuffer());
                    const siteBlob = await api(siteRepo, 'git/blobs', 'POST', {encoding: 'base64', content: toBase64(blobBytes)});
                    const nextPath = 'docs/public/files/' + current.id + '/' + safeName(current.name);
                    prepared.push({current, nextPath, siteBlobSha: siteBlob.sha});
                }
                onProgress?.('正在写入公开目录索引…');
                await changeRepo(
                    siteRepo,
                    publicIndexPath,
                    prepared.length === 1 ? 'Publish file: ' + prepared[0].current.name : 'Publish ' + prepared.length + ' files',
                    async (publicCatalog, changes, revision) => {
                        const changedIds = new Set(prepared.map(p => p.current.id));
                        for (const {current, nextPath, siteBlobSha} of prepared) {
                            const prev = publicCatalog.files.find(x => x.id === current.id);
                            if (prev?.publicPath && prev.publicPath !== nextPath && await pathExistsInRepo(siteRepo, prev.publicPath, revision)) {
                                changes.push({path: prev.publicPath, mode: '100644', type: 'blob', sha: null});
                            }
                            changes.push({path: nextPath, mode: '100644', type: 'blob', sha: siteBlobSha});
                        }
                        const newEntries = prepared.map(({current, nextPath}) => ({
                            id: current.id,
                            name: current.name,
                            size: current.size,
                            date: current.date,
                            folderId: current.folderId || '',
                            isPublic: true,
                            publicPath: nextPath,
                        }));
                        publicCatalog.files = [...publicCatalog.files.filter(x => !changedIds.has(x.id)), ...newEntries];
                        prunePublicFoldersFor(publicCatalog, 'files', privCatalog.folders);
                    }
                );
            } else {
                onProgress?.(`正在发布 ${toChange.length} 篇公开笔记…`);
                for (const current of toChange) {
                    const nextPath = 'docs/public/notes/' + current.id + '.json';
                    prepared.push({
                        current,
                        nextPath,
                        content: JSON.stringify({
                            id: current.id,
                            name: current.name,
                            text: current.text || '',
                            size: current.size,
                            date: current.date,
                            folderId: current.folderId || '',
                            isPublic: true,
                        }),
                    });
                }
                await changeRepo(
                    siteRepo,
                    publicIndexPath,
                    prepared.length === 1 ? 'Publish note: ' + prepared[0].current.name : 'Publish ' + prepared.length + ' notes',
                    (publicCatalog, changes) => {
                        const changedIds = new Set(prepared.map(p => p.current.id));
                        for (const {nextPath, content} of prepared) {
                            changes.push({path: nextPath, mode: '100644', type: 'blob', content});
                        }
                        const newEntries = prepared.map(({current, nextPath}) => ({
                            id: current.id,
                            name: current.name,
                            size: current.size,
                            date: current.date,
                            folderId: current.folderId || '',
                            isPublic: true,
                            publicPath: nextPath,
                        }));
                        publicCatalog.notes = [...publicCatalog.notes.filter(x => !changedIds.has(x.id)), ...newEntries];
                        prunePublicFoldersFor(publicCatalog, 'notes', privCatalog.noteFolders);
                    }
                );
            }

            const pathById = new Map(prepared.map(p => [p.current.id, p.nextPath]));
            await change(
                prepared.length === 1 ? 'Mark ' + kind + ' public' : 'Mark ' + prepared.length + ' ' + kind + ' public',
                catalog => {
                    for (const [id, nextPath] of pathById.entries()) {
                        const target = catalog[kind].find(x => x.id === id);
                        if (target) {
                            target.isPublic = true;
                            target.publicPath = nextPath;
                        }
                    }
                }
            );
            for (const t of targets) {
                if (pathById.has(t.id)) {
                    t.isPublic = true;
                    t.publicPath = pathById.get(t.id);
                }
            }
        }
        return {
            changed: toChange.length,
            links: targets.map(t => ({id: t.id, name: t.name, url: getPublicUrl(kind, t)})),
        };
    } else {
        if (toChange.length) {
            onProgress?.(`正在移除 ${toChange.length} 项公开副本…`);
            await removeManyFromPublicSite(kind, toChange, privCatalog[folderKey]);
            const privateIds = new Set(toChange.map(t => t.id));
            await change(
                toChange.length === 1 ? 'Mark ' + kind + ' private' : 'Mark ' + toChange.length + ' ' + kind + ' private',
                catalog => {
                    for (const id of privateIds) {
                        const target = catalog[kind].find(x => x.id === id);
                        if (target) {
                            target.isPublic = false;
                            delete target.publicPath;
                        }
                    }
                }
            );
        }
        return {changed: toChange.length, links: []};
    }
}

export async function setVisibility(kind, item, makePublic) {
    const res = await setVisibilityBatch(kind, [item], makePublic);
    return makePublic ? (res.links[0]?.url || getPublicUrl(kind, item)) : '';
}

export async function deleteItemsBatch(kind, items, onProgress) {
    const uniqueIds = Array.from(new Set(items.map(x => x.id)));
    if (!uniqueIds.length) return {deleted: 0, unpublished: 0};
    const idSet = new Set(uniqueIds);
    const folderKey = folderKeyFor(kind);

    let removedPublic = [];
    let remainingFolders = [];
    let deletedCount = 0;

    onProgress?.(`正在删除 ${uniqueIds.length} 项…`);
    const message = 'Delete ' + kind;
    function removeEntries(catalog) {
        const existing = catalog[kind].filter(item => idSet.has(item.id));
        if (!existing.length) throw new Error('所选项目已不存在，请刷新。');
        deletedCount = existing.length;
        removedPublic = existing.filter(item => item.isPublic);
        remainingFolders = catalog[folderKey];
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

    if (removedPublic.length) {
        onProgress?.(`正在同步清理 ${removedPublic.length} 项公开副本…`);
        await removeManyFromPublicSite(kind, removedPublic, remainingFolders);
    }
    return {deleted: deletedCount, unpublished: removedPublic.length};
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

    // Finish the public copy first so the owner can retry while the folder is still visible.
    await changeRepo(siteRepo, publicIndexPath, 'Remove public folder', async (catalog, changes, revision) => {
        const members = moveToRoot(catalog);
        if (members === unchangedCatalog) return unchangedCatalog;
        if (kind === 'notes') {
            for (const note of members) {
                const path = note.publicPath || ('docs/public/notes/' + note.id + '.json');
                const file = await api(siteRepo, 'contents/' + encodeRepoPath(path) + '?ref=' + revision, 'GET', undefined, true);
                const body = JSON.parse(await file.text());
                changes.push({path, mode: '100644', type: 'blob', content: JSON.stringify({...body, folderId: ''})});
            }
        }
    });
    await changeCatalog(privateRepo, 'vault.json', 'Remove folder', moveToRoot);
}

export async function moveItemsBatch(kind, ids, targetFolderId) {
    const selected = new Set(ids);
    if (!selected.size) return [];
    const folder = targetFolderId || '';
    const folderKey = folderKeyFor(kind);
    const state = await changeCatalog(privateRepo, 'vault.json', 'Move ' + kind, catalog => {
        if (folder) entry(catalog, folderKey, folder);
        const moving = catalog[kind].filter(item => selected.has(item.id));
        if (moving.length !== selected.size) throw new Error('部分项目已被删除，请刷新后重试。');
        for (const item of moving) item.folderId = folder;
        return {moving, folders: catalog[folderKey]};
    });
    const publicIds = new Set(state.moving.filter(item => item.isPublic).map(item => item.id));
    if (publicIds.size) {
        await changeCatalog(siteRepo, publicIndexPath, 'Sync moved public ' + kind, catalog => {
            for (const item of catalog[kind]) {
                if (publicIds.has(item.id)) item.folderId = folder;
            }
            prunePublicFoldersFor(catalog, kind, state.folders);
        });
    }
    return state.moving;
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
        else await deleteItemsBatch(kind, [{id}]);
        return;
    }

    if (action === 'location') {
        await moveItemsBatch(kind, [id], data.folderId || '');
        return;
    }

    let syncTask = null;
    const result = await changeCatalog(privateRepo, 'vault.json', 'Update ' + kind, catalog => {
        syncTask = null;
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
        if (kind === 'notes' && item.isPublic) {
            syncTask = {type: 'updateNote', item: {...item}, noteFolders: [...catalog.noteFolders]};
        }
        return item;
    });

    if (syncTask && syncTask.type === 'updateNote') {
        const n = syncTask.item;
        const nextPath = n.publicPath || ('docs/public/notes/' + n.id + '.json');
        await changeRepo(siteRepo, publicIndexPath, 'Update public note: ' + n.name, (publicCatalog, changes) => {
            changes.push({
                path: nextPath,
                mode: '100644',
                type: 'blob',
                content: JSON.stringify({
                    id: n.id,
                    name: n.name,
                    text: n.text || '',
                    size: n.size,
                    date: n.date,
                    folderId: n.folderId || '',
                    isPublic: true,
                }),
            });
            const pubEntry = {
                id: n.id,
                name: n.name,
                size: n.size,
                date: n.date,
                folderId: n.folderId || '',
                isPublic: true,
                publicPath: nextPath,
            };
            publicCatalog.notes = [...publicCatalog.notes.filter(x => x.id !== n.id), pubEntry];
            prunePublicFoldersFor(publicCatalog, 'notes', syncTask.noteFolders);
        });
    }

    return result;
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

export async function fetchFileBlob(item, authenticated = true) {
    let rawBlob;
    if (authenticated && credential && item.sha) {
        rawBlob = await api(privateRepo, 'git/blobs/' + item.sha, 'GET', undefined, true);
    } else {
        const repoPath = item.publicPath || ('docs/public/files/' + item.id + '/' + safeName(item.name));
        const localUrl = relativeFromDocs(repoPath);
        const remoteUrl = rawRoot + encodeRepoPath(repoPath);
        const candidates = isLocalHost() ? [localUrl] : [localUrl, remoteUrl];
        let lastErr;
        for (const url of candidates) {
            try {
                const res = await fetch(url, {cache: 'no-store', referrerPolicy: 'no-referrer'});
                if (res.ok) {
                    rawBlob = await res.blob();
                    break;
                }
                lastErr = new Error('读取公开文件失败（' + res.status + '）。');
            } catch (err) {
                lastErr = err;
            }
        }
        if (!rawBlob) throw lastErr || new Error('无法读取此公开文件。');
    }
    const ext = (item.name && item.name.includes('.') ? item.name.split('.').pop() || '' : '').toLowerCase();
    const mime = MIME_BY_EXT[ext] || rawBlob.type || 'application/octet-stream';
    return rawBlob.type === mime ? rawBlob : new Blob([rawBlob], {type: mime});
}

export function saveBlobLocally(blob, filename) {
    triggerBlobDownload(blob, filename);
}

export async function download(item, authenticated = true) {
    const blob = await fetchFileBlob(item, authenticated);
    triggerBlobDownload(blob, item.name);
}

export async function downloadNote(item, authenticated = true) {
    let full = item;
    if (typeof full.text !== 'string') {
        full = authenticated && credential
            ? await request('notes/' + item.id)
            : await readPublicNote(item.id, item.publicPath);
    }
    const content = `# ${full.name}\n\n${full.text || ''}\n`;
    const blob = new Blob([content], {type: 'text/markdown;charset=utf-8'});
    triggerBlobDownload(blob, safeDownloadFilename(full.name, '.md'));
}

export async function downloadBatch(kind, items, authenticated = true, onProgress) {
    const failed = [];
    for (let i = 0; i < items.length; i++) {
        const item = items[i];
        onProgress?.(`正在下载 ${i + 1}/${items.length} · ${item.name}`);
        try {
            if (kind === 'notes') await downloadNote(item, authenticated);
            else await download(item, authenticated);
        } catch (err) {
            failed.push(`${item.name}（${(err && err.message) || '下载失败'}）`);
        }
        if (i < items.length - 1) {
            await new Promise(r => setTimeout(r, 320));
        }
    }
    return failed;
}

export async function share(kind, item) {
    if (item.isPublic && item.publicPath) {
        return getPublicUrl(kind, item);
    }
    return await setVisibility(kind, item, true);
}
