const owner = 'nalizzl';
const privateRepo = 'wuyan-vault-data';
const siteRepo = 'wuyan-fieldnotes';
const apiRoot = 'https://api.github.com/repos/' + owner + '/';
const limit = 50 * 1024 * 1024;
let credential = '';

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

async function snapshot() {
    const head = await api(privateRepo, 'git/ref/heads/main');
    const revision = head.object.sha;
    const commit = await api(privateRepo, 'git/commits/' + revision);
    let catalog;
    try {
        const file = await api(privateRepo, 'contents/vault.json?ref=' + revision, 'GET', undefined, true);
        catalog = JSON.parse(await file.text());
    } catch (error) {
        if (error.status !== 404) throw error;
        catalog = {files: [], notes: [], folders: []};
    }
    return {catalog, revision, tree: commit.tree.sha};
}

export async function readList(kind) {
    return (await snapshot()).catalog[kind];
}
async function change(message, edit) {
    for (let attempt = 0; attempt < 3; attempt++) {
        const {catalog, revision, tree} = await snapshot();
        const changes = [];
        const result = edit(catalog, changes);
        changes.push({path: 'vault.json', mode: '100644', type: 'blob', content: JSON.stringify(catalog)});
        const next = await api(privateRepo, 'git/trees', 'POST', {base_tree: tree, tree: changes});
        const commit = await api(privateRepo, 'git/commits', 'POST', {message, tree: next.sha, parents: [revision]});
        try {
            await api(privateRepo, 'git/refs/heads/main', 'PATCH', {sha: commit.sha, force: false});
            return result;
        } catch (error) {
            if (![409, 422].includes(error.status) || attempt === 2) throw error;
        }
    }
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
        catalog.files.push({id, name: file.name, date: new Date().toISOString(), size: file.size, folderId, sha: blob.sha});
        changes.push({path: 'objects/' + id, mode: '100644', type: 'blob', sha: blob.sha});
    });
    progress(100);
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
    return change('Update ' + kind, (catalog, changes) => {
        if (method === 'DELETE') {
            entry(catalog, kind, id);
            catalog[kind] = catalog[kind].filter(x => x.id !== id);
            if (kind === 'files') changes.push({path: 'objects/' + id, mode: '100644', type: 'blob', sha: null});
            return;
        }
        if (action === 'location') {
            if (data.folderId) entry(catalog, 'folders', data.folderId);
            entry(catalog, kind, id).folderId = data.folderId;
            return;
        }
        const name = data.name.trim();
        if (!name) throw new Error('请输入名称。');
        if (kind === 'folders' && catalog.folders.some(x => x.name.toLowerCase() === name.toLowerCase())) throw new Error('已有同名文件夹。');
        const item = id ? entry(catalog, kind, id) : {id: crypto.randomUUID()};
        Object.assign(item, {name, date: new Date().toISOString()});
        if (kind === 'notes') Object.assign(item, {text: data.text, size: new Blob([data.text]).size});
        if (!id) catalog[kind].push(item);
        return item;
    });
}

export async function download(item) {
    const file = await api(privateRepo, 'git/blobs/' + item.sha, 'GET', undefined, true);
    const url = URL.createObjectURL(file);
    const a = document.createElement('a');
    a.href = url;
    a.download = item.name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
}

export async function share(kind, item) {
    const part = encodeURIComponent(item.name.replace(/[^\p{L}\p{N}._ -]/gu, '_').slice(0, 90) || 'file');
    const path = 'shared/' + item.id + '/' + part + (kind === 'notes' ? '.txt' : '');
    const content = kind === 'notes' ? new TextEncoder().encode(item.text) : new Uint8Array(await (await api(privateRepo, 'git/blobs/' + item.sha, 'GET', undefined, true)).arrayBuffer());
    let previous;
    try { previous = await api(siteRepo, 'contents/' + path); } catch (error) { if (error.status !== 404) throw error; }
    await api(siteRepo, 'contents/' + path, 'PUT', {message: 'Publish shared item', content: toBase64(content), sha: previous?.sha});
    return 'https://raw.githubusercontent.com/' + owner + '/' + siteRepo + '/main/' + path;
}
