const owner = 'nalizzl';
const privateRepo = 'wuyan-vault-data';
const siteRepo = 'wuyan-fieldnotes';
const apiRoot = 'https://api.github.com/repos/' + owner + '/';
const rawRoot = 'https://raw.githubusercontent.com/' + owner + '/' + siteRepo + '/main/';
const publicIndexPath = 'docs/public/index.json';
const limit = 50 * 1024 * 1024;
let credential = '';

function isLocalHost() {
    return typeof location !== 'undefined' && ['localhost', '127.0.0.1'].includes(location.hostname);
}

function safeName(name) {
    return encodeURIComponent(name.replace(/[^\p{L}\p{N}._ -]/gu, '_').slice(0, 90) || 'file');
}

function relativeFromDocs(repoPath) {
    return './' + repoPath.replace(/^docs\//, '');
}

export function getPublicUrl(kind, item) {
    if (kind === 'notes') {
        const base = typeof location !== 'undefined' && !isLocalHost()
            ? location.origin + location.pathname
            : 'https://' + owner + '.github.io/' + siteRepo + '/';
        return base + '#note/' + item.id;
    }
    if (item.publicPath) {
        return rawRoot + item.publicPath;
    }
    return rawRoot + 'docs/public/files/' + item.id + '/' + safeName(item.name);
}

async function api(repo, route, method = 'GET', payload, raw = false) {
    if (!credential) throw new Error('请先登录私人仓库。');
    const headers = {Authorization: 'Bearer ' + credential, Accept: raw ? 'application/vnd.github.raw+json' : 'application/vnd.github+json'};
    if (payload) headers['Content-Type'] = 'application/json';
    const response = await fetch(apiRoot + repo + (route ? '/' + route : ''), {
        method, headers, body: payload && JSON.stringify(payload), cache: 'no-store', referrerPolicy: 'no-referrer'
    });
    if (!response.ok) {
        const error = new Error('GitHub 请求失败（' + response.status + '），请检查网络及仓库权限。');
        error.status = response.status;
        throw error;
    }
    if (raw) return response.blob();
    return response.status === 204 ? null : response.json();
}

export async function login(token) {
    credential = token.trim();
    try {
        const repo = await api(privateRepo, '');
        if (!repo.private || !repo.permissions?.push) throw new Error('需要私人仓库的写入权限。');
    } catch (error) {
        credential = '';
        throw error;
    }
}

export function logout() {
    credential = '';
}

function toBase64(bytes) {
    const parts = [];
    for (let offset = 0; offset < bytes.length; offset += 24576) {
        parts.push(btoa(String.fromCharCode(...bytes.subarray(offset, offset + 24576))));
    }
    return parts.join('');
}

async function snapshotRepo(repo, catalogPath) {
    const head = await api(repo, 'git/ref/heads/main');
    const revision = head.object.sha;
    const commit = await api(repo, 'git/commits/' + revision);
    let catalog;
    try {
        const file = await api(repo, 'contents/' + catalogPath + '?ref=' + revision, 'GET', undefined, true);
        catalog = JSON.parse(await file.text());
    } catch (error) {
        if (error.status !== 404) throw error;
        catalog = {files: [], notes: [], folders: []};
    }
    if (!Array.isArray(catalog.files)) catalog.files = [];
    if (!Array.isArray(catalog.notes)) catalog.notes = [];
    if (!Array.isArray(catalog.folders)) catalog.folders = [];
    return {catalog, revision, tree: commit.tree.sha};
}

function snapshot() {
    return snapshotRepo(privateRepo, 'vault.json');
}

async function changeRepo(repo, catalogPath, message, edit) {
    for (let attempt = 0; attempt < 3; attempt++) {
        const {catalog, revision, tree} = await snapshotRepo(repo, catalogPath);
        const changes = [];
        const result = await edit(catalog, changes, revision);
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
        await api(repo, 'contents/' + path + (ref ? '?ref=' + ref : ''));
        return true;
    } catch (error) {
        if (error.status === 404) return false;
        throw error;
    }
}

function prunePublicFolders(publicCatalog, allFolders) {
    const usedFolderIds = new Set(publicCatalog.files.map(f => f.folderId).filter(Boolean));
    const folderLookup = new Map((allFolders || publicCatalog.folders).map(f => [f.id, f]));
    publicCatalog.folders = Array.from(usedFolderIds)
        .map(id => folderLookup.get(id))
        .filter(Boolean)
        .map(f => ({id: f.id, name: f.name}))
        .sort((a, b) => a.name.localeCompare(b.name, 'zh'));
}

async function fetchPublicJson(repoPath) {
    const localUrl = relativeFromDocs(repoPath) + '?t=' + Date.now();
    const remoteUrl = rawRoot + repoPath + '?t=' + Date.now();
    const candidates = isLocalHost() ? [localUrl] : [remoteUrl, localUrl];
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
        return {
            files: Array.isArray(data?.files) ? data.files.map(f => ({...f, isPublic: true})) : [],
            notes: Array.isArray(data?.notes) ? data.notes.map(n => ({...n, isPublic: true})) : [],
            folders: Array.isArray(data?.folders) ? data.folders : [],
        };
    } catch (error) {
        if (error?.status === 404) return {files: [], notes: [], folders: []};
        throw error;
    }
}

export async function readPublicNote(id, publicPath) {
    const path = publicPath || ('docs/public/notes/' + id + '.json');
    return await fetchPublicJson(path);
}

export async function readList(kind) {
    return (await snapshot()).catalog[kind];
}

function entry(catalog, kind, id) {
    const found = catalog[kind].find(x => x.id === id);
    if (!found) throw new Error('此项目已经移除，请刷新。');
    return found;
}

export async function uploadFile(file, folderId, progress) {
    if (file.size > limit) throw new Error('单个文件最大为 50 MiB。');
    const blob = await api(privateRepo, 'git/blobs', 'POST', {encoding: 'base64', content: toBase64(new Uint8Array(await file.arrayBuffer()))});
    progress(65);
    const id = crypto.randomUUID();
    await change('Upload file', (catalog, changes) => {
        if (folderId) entry(catalog, 'folders', folderId);
        catalog.files.push({id, name: file.name, date: new Date().toISOString(), size: file.size, folderId, sha: blob.sha, isPublic: false});
        changes.push({path: 'objects/' + id, mode: '100644', type: 'blob', sha: blob.sha});
    });
    progress(100);
}

async function removeFromPublicSite(kind, id, knownPublicPath, allFolders) {
    await changeRepo(siteRepo, publicIndexPath, 'Unpublish ' + kind, async (publicCatalog, changes, revision) => {
        const existing = publicCatalog[kind].find(x => x.id === id);
        const targetPath = existing?.publicPath || knownPublicPath || (kind === 'notes' ? 'docs/public/notes/' + id + '.json' : '');
        publicCatalog[kind] = publicCatalog[kind].filter(x => x.id !== id);
        if (targetPath && await pathExistsInRepo(siteRepo, targetPath, revision)) {
            changes.push({path: targetPath, mode: '100644', type: 'blob', sha: null});
        }
        prunePublicFolders(publicCatalog, allFolders);
    });
}

export async function setVisibility(kind, item, makePublic) {
    const {catalog: privCatalog} = await snapshot();
    const current = entry(privCatalog, kind, item.id);

    if (makePublic) {
        if (kind === 'files') {
            const blobBytes = new Uint8Array(await (await api(privateRepo, 'git/blobs/' + current.sha, 'GET', undefined, true)).arrayBuffer());
            const siteBlob = await api(siteRepo, 'git/blobs', 'POST', {encoding: 'base64', content: toBase64(blobBytes)});
            const nextPath = 'docs/public/files/' + current.id + '/' + safeName(current.name);
            await changeRepo(siteRepo, publicIndexPath, 'Publish file: ' + current.name, async (publicCatalog, changes, revision) => {
                const prev = publicCatalog.files.find(x => x.id === current.id);
                if (prev?.publicPath && prev.publicPath !== nextPath && await pathExistsInRepo(siteRepo, prev.publicPath, revision)) {
                    changes.push({path: prev.publicPath, mode: '100644', type: 'blob', sha: null});
                }
                changes.push({path: nextPath, mode: '100644', type: 'blob', sha: siteBlob.sha});
                const pubEntry = {
                    id: current.id,
                    name: current.name,
                    size: current.size,
                    date: current.date,
                    folderId: current.folderId || '',
                    isPublic: true,
                    publicPath: nextPath,
                };
                publicCatalog.files = [...publicCatalog.files.filter(x => x.id !== current.id), pubEntry];
                prunePublicFolders(publicCatalog, privCatalog.folders);
            });
            await change('Mark file public', catalog => {
                const target = entry(catalog, 'files', current.id);
                target.isPublic = true;
                target.publicPath = nextPath;
            });
            return getPublicUrl('files', {...current, publicPath: nextPath});
        } else {
            const nextPath = 'docs/public/notes/' + current.id + '.json';
            const notePayload = JSON.stringify({
                id: current.id,
                name: current.name,
                text: current.text || '',
                size: current.size,
                date: current.date,
                isPublic: true,
            });
            await changeRepo(siteRepo, publicIndexPath, 'Publish note: ' + current.name, (publicCatalog, changes) => {
                changes.push({path: nextPath, mode: '100644', type: 'blob', content: notePayload});
                const pubEntry = {
                    id: current.id,
                    name: current.name,
                    size: current.size,
                    date: current.date,
                    isPublic: true,
                    publicPath: nextPath,
                };
                publicCatalog.notes = [...publicCatalog.notes.filter(x => x.id !== current.id), pubEntry];
            });
            await change('Mark note public', catalog => {
                const target = entry(catalog, 'notes', current.id);
                target.isPublic = true;
                target.publicPath = nextPath;
            });
            return getPublicUrl('notes', {...current, publicPath: nextPath});
        }
    } else {
        await removeFromPublicSite(kind, current.id, current.publicPath, privCatalog.folders);
        await change('Mark ' + kind + ' private', catalog => {
            const target = entry(catalog, kind, current.id);
            target.isPublic = false;
            delete target.publicPath;
        });
        return '';
    }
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

    let syncTask = null;
    const result = await change('Update ' + kind, (catalog, changes) => {
        if (method === 'DELETE') {
            const existing = entry(catalog, kind, id);
            catalog[kind] = catalog[kind].filter(x => x.id !== id);
            if (kind === 'files') changes.push({path: 'objects/' + id, mode: '100644', type: 'blob', sha: null});
            if (existing.isPublic) {
                syncTask = {type: 'unpublish', kind, id, publicPath: existing.publicPath, folders: [...catalog.folders]};
            }
            return;
        }
        if (action === 'location') {
            if (data.folderId) entry(catalog, 'folders', data.folderId);
            const target = entry(catalog, kind, id);
            target.folderId = data.folderId;
            if (target.isPublic) {
                syncTask = {type: 'move', id, folderId: data.folderId, folders: [...catalog.folders]};
            }
            return;
        }
        const name = data.name.trim();
        if (!name) throw new Error('请输入名称。');
        if (kind === 'folders' && catalog.folders.some(x => x.name.toLowerCase() === name.toLowerCase())) throw new Error('已有同名文件夹。');
        const item = id ? entry(catalog, kind, id) : {id: crypto.randomUUID(), isPublic: false};
        Object.assign(item, {name, date: new Date().toISOString()});
        if (kind === 'notes') Object.assign(item, {text: data.text, size: new Blob([data.text]).size});
        if (!id) catalog[kind].push(item);
        if (kind === 'notes' && item.isPublic) {
            syncTask = {type: 'updateNote', item: {...item}};
        }
        return item;
    });

    if (syncTask) {
        if (syncTask.type === 'unpublish') {
            await removeFromPublicSite(syncTask.kind, syncTask.id, syncTask.publicPath, syncTask.folders);
        } else if (syncTask.type === 'move') {
            await changeRepo(siteRepo, publicIndexPath, 'Sync moved public file', publicCatalog => {
                const pubFile = publicCatalog.files.find(x => x.id === syncTask.id);
                if (pubFile) pubFile.folderId = syncTask.folderId || '';
                prunePublicFolders(publicCatalog, syncTask.folders);
            });
        } else if (syncTask.type === 'updateNote') {
            const n = syncTask.item;
            const nextPath = n.publicPath || ('docs/public/notes/' + n.id + '.json');
            await changeRepo(siteRepo, publicIndexPath, 'Update public note: ' + n.name, (publicCatalog, changes) => {
                changes.push({
                    path: nextPath,
                    mode: '100644',
                    type: 'blob',
                    content: JSON.stringify({id: n.id, name: n.name, text: n.text || '', size: n.size, date: n.date, isPublic: true}),
                });
                const pubEntry = {id: n.id, name: n.name, size: n.size, date: n.date, isPublic: true, publicPath: nextPath};
                publicCatalog.notes = [...publicCatalog.notes.filter(x => x.id !== n.id), pubEntry];
            });
        }
    }

    return result;
}

export async function download(item, authenticated = true) {
    let blob;
    if (authenticated && credential && item.sha) {
        blob = await api(privateRepo, 'git/blobs/' + item.sha, 'GET', undefined, true);
    } else {
        const repoPath = item.publicPath || ('docs/public/files/' + item.id + '/' + safeName(item.name));
        const localUrl = relativeFromDocs(repoPath);
        const remoteUrl = rawRoot + repoPath;
        const candidates = isLocalHost() ? [localUrl] : [remoteUrl, localUrl];
        let lastErr;
        for (const url of candidates) {
            try {
                const res = await fetch(url, {cache: 'no-store', referrerPolicy: 'no-referrer'});
                if (res.ok) {
                    blob = await res.blob();
                    break;
                }
                lastErr = new Error('下载公开文件失败（' + res.status + '）。');
            } catch (err) {
                lastErr = err;
            }
        }
        if (!blob) throw lastErr || new Error('无法下载此公开文件。');
    }
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = item.name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
}

export async function share(kind, item) {
    if (item.isPublic && item.publicPath) {
        return getPublicUrl(kind, item);
    }
    return await setVisibility(kind, item, true);
}
