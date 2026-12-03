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

function safeDownloadFilename(name, fallbackExt) {
    const clean = (name || 'untitled').replace(/[\\/:*?"<>|]/g, '_').trim() || 'untitled';
    if (!fallbackExt) return clean;
    return /\.(md|markdown|txt)$/i.test(clean) ? clean : clean + fallbackExt;
}

function relativeFromDocs(repoPath) {
    return './' + repoPath.replace(/^docs\//, '');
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

function normalizeCatalog(catalog) {
    const out = catalog && typeof catalog === 'object' ? catalog : {};
    if (!Array.isArray(out.files)) out.files = [];
    if (!Array.isArray(out.notes)) out.notes = [];
    if (!Array.isArray(out.folders)) out.folders = [];
    if (!Array.isArray(out.noteFolders)) out.noteFolders = [];
    return out;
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
        catalog = {};
    }
    return {catalog: normalizeCatalog(catalog), revision, tree: commit.tree.sha};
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
            files: Array.isArray(data?.files) ? data.files.map(f => ({...f, folderId: f.folderId || '', isPublic: true})) : [],
            notes: Array.isArray(data?.notes) ? data.notes.map(n => ({...n, folderId: n.folderId || '', isPublic: true})) : [],
            folders: Array.isArray(data?.folders) ? data.folders : [],
            noteFolders: Array.isArray(data?.noteFolders) ? data.noteFolders : [],
        };
    } catch (error) {
        if (error?.status === 404) return {files: [], notes: [], folders: [], noteFolders: []};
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
    await change(
        uniqueIds.length === 1 ? 'Delete ' + kind : 'Delete ' + uniqueIds.length + ' ' + kind,
        async (catalog, changes, revision) => {
            const existing = catalog[kind].filter(x => idSet.has(x.id));
            if (!existing.length) throw new Error('所选项目已不存在，请刷新。');
            deletedCount = existing.length;
            removedPublic = existing.filter(x => x.isPublic);
            remainingFolders = [...catalog[folderKey]];
            catalog[kind] = catalog[kind].filter(x => !idSet.has(x.id));
            if (kind === 'files') {
                for (const file of existing) {
                    const objPath = 'objects/' + file.id;
                    if (await pathExistsInRepo(privateRepo, objPath, revision)) {
                        changes.push({path: objPath, mode: '100644', type: 'blob', sha: null});
                    }
                }
            }
        }
    );

    if (removedPublic.length) {
        onProgress?.(`正在同步清理 ${removedPublic.length} 项公开副本…`);
        await removeManyFromPublicSite(kind, removedPublic, remainingFolders);
    }
    return {deleted: deletedCount, unpublished: removedPublic.length};
}

export async function moveItemsBatch(kind, ids, targetFolderId) {
    const uniqueIds = Array.from(new Set(ids));
    if (!uniqueIds.length) return [];
    const folderKey = folderKeyFor(kind);
    const idSet = new Set(uniqueIds);

    let movedPublicIds = [];
    let allFolders = [];

    await change(
        uniqueIds.length === 1 ? 'Move ' + kind : 'Move ' + uniqueIds.length + ' ' + kind,
        catalog => {
            if (targetFolderId) entry(catalog, folderKey, targetFolderId);
            for (const item of catalog[kind]) {
                if (idSet.has(item.id)) {
                    item.folderId = targetFolderId || '';
                    if (item.isPublic) movedPublicIds.push(item.id);
                }
            }
            allFolders = [...catalog[folderKey]];
        }
    );

    if (movedPublicIds.length) {
        const pubSet = new Set(movedPublicIds);
        await changeRepo(siteRepo, publicIndexPath, 'Sync moved public ' + kind, publicCatalog => {
            for (const pubItem of publicCatalog[kind]) {
                if (pubSet.has(pubItem.id)) pubItem.folderId = targetFolderId || '';
            }
            prunePublicFoldersFor(publicCatalog, kind, allFolders);
        });
    }
    return [];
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
        await deleteItemsBatch(kind, [{id}]);
        return;
    }

    if (action === 'location') {
        await moveItemsBatch(kind, [id], data.folderId || '');
        return;
    }

    let syncTask = null;
    const result = await change('Update ' + kind, catalog => {
        const name = data.name.trim();
        if (!name) throw new Error('请输入名称。');
        if ((kind === 'folders' || kind === 'noteFolders') && catalog[kind].some(x => x.name.toLowerCase() === name.toLowerCase())) {
            throw new Error('已有同名文件夹。');
        }
        const item = id ? entry(catalog, kind, id) : {id: crypto.randomUUID(), isPublic: false};
        Object.assign(item, {name, date: new Date().toISOString()});
        if (kind === 'notes') {
            if (!id) item.folderId = data.folderId || '';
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
