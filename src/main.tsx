import React, {useEffect, useRef, useState} from 'react';
import {createRoot} from 'react-dom/client';
import Home from './Home';
import {login} from './storage';

function App() {
    const [ready, setReady] = useState(false);
    const [error, setError] = useState('');
    const [busy, setBusy] = useState(false);
    const dialog = useRef<HTMLDialogElement>(null);
    const token = useRef<HTMLInputElement>(null);
    const open = () => { setError(''); dialog.current?.showModal(); };
    useEffect(() => {
        window.addEventListener('vault-login', open);
        return () => window.removeEventListener('vault-login', open);
    }, []);
    return <><Home key={String(ready)} ready={ready} onLogin={ready ? () => location.reload() : open}/>
        <dialog ref={dialog}><form className="dialogInner" onSubmit={async e => {
            e.preventDefault();
            if (busy) return;
            setBusy(true);
            try { await login(token.current!.value); setReady(true); dialog.current?.close(); }
            catch (e) { setError(e.message); }
            finally { token.current!.value = ''; setBusy(false); }
        }}>
            <h2>登录私人仓库</h2>
            <p>使用 GitHub 细粒度访问令牌登录。令牌仅在当前页面内存中使用，刷新或退出后需要重新输入。</p>
            <p>首次使用请在 GitHub 选择 <b>Only select repositories</b>，勾选 <b>wuyan-vault-data</b> 和 <b>wuyan-fieldnotes</b>，将 <b>Contents</b> 设为 <b>Read and write</b>。</p>
            <p><a className="outline" target="_blank" rel="noreferrer" href="https://github.com/settings/personal-access-tokens/new?name=Wuyan%20Vault&target_name=nalizzl&contents=write">在 GitHub 创建专用令牌</a></p>
            <label>GitHub 专用令牌<input ref={token} type="password" autoComplete="off" required pattern="github_pat_.+" /></label>
            <p role="status">{error}</p>
            <div className="end"><button type="button" className="outline" onClick={() => {token.current!.value='';dialog.current?.close();}}>取消</button><button disabled={busy} className="solid">登录</button></div>
        </form></dialog></>;
}
createRoot(document.getElementById('root')!).render(<App/>);
