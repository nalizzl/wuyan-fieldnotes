import React, {useCallback, useEffect, useRef, useState} from 'react';
import {createRoot} from 'react-dom/client';
import {KeyRound, ShieldCheck, Cloud, ExternalLink, X} from 'lucide-react';
import Home from './Home';
import {
    buildDropShareUrl,
    CF_SECRETS_URL,
    checkCloudAuthStatus,
    getAuthMode,
    login,
    loginWithPassword,
    logout,
    restoreWorkerSession,
} from './storage';
import {
    canEncryptLocally,
    clearCloudSession,
    clearSavedVault,
    clearSessionToken,
    hasSavedVault,
    loadCloudSession,
    loadSessionToken,
    saveCloudSession,
    saveEncryptedToken,
    saveSessionToken,
    unlockEncryptedToken,
} from './auth-vault';

type AuthTab = 'cloud' | 'pat';
type PatMode = 'unlock' | 'token';

function readDropTokenFromHash(): string {
    const hash = location.hash || '';
    if (!hash.startsWith('#drop/')) return '';
    return hash.slice(6).trim();
}

function App() {
    const [dropToken, setDropToken] = useState<string>(() => readDropTokenFromHash());
    const [ready, setReady] = useState(false);
    const [authMode, setAuthMode] = useState<'worker' | 'pat' | ''>('');
    const [cloudStatus, setCloudStatus] = useState<{ok: boolean; configured: boolean} | null>(null);
    const [saved, setSaved] = useState(() => hasSavedVault());
    const [tab, setTab] = useState<AuthTab>('cloud');
    const [patMode, setPatMode] = useState<PatMode>(() => (hasSavedVault() ? 'unlock' : 'token'));
    const [rememberCloud, setRememberCloud] = useState(true);
    const [rememberPat, setRememberPat] = useState(() => canEncryptLocally());
    const [error, setError] = useState('');
    const [busy, setBusy] = useState(false);
    const [restoring, setRestoring] = useState(() => Boolean(loadCloudSession() || loadSessionToken()));

    const dialog = useRef<HTMLDialogElement>(null);
    const cloudPassInput = useRef<HTMLInputElement>(null);
    const tokenInput = useRef<HTMLInputElement>(null);
    const passInput = useRef<HTMLInputElement>(null);
    const confirmPassInput = useRef<HTMLInputElement>(null);
    const unlockPassInput = useRef<HTMLInputElement>(null);

    useEffect(() => {
        const onHash = () => setDropToken(readDropTokenFromHash());
        window.addEventListener('hashchange', onHash);
        return () => window.removeEventListener('hashchange', onHash);
    }, []);

    const clearInputs = () => {
        if (cloudPassInput.current) cloudPassInput.current.value = '';
        if (tokenInput.current) tokenInput.current.value = '';
        if (passInput.current) passInput.current.value = '';
        if (confirmPassInput.current) confirmPassInput.current.value = '';
        if (unlockPassInput.current) unlockPassInput.current.value = '';
    };

    const close = () => {
        clearInputs();
        setError('');
        dialog.current?.close();
    };

    const open = useCallback(() => {
        const exists = hasSavedVault();
        setSaved(exists);
        setPatMode(exists ? 'unlock' : 'token');
        setRememberPat(canEncryptLocally());
        if (restoring) return;
        setError('');
        clearInputs();
        checkCloudAuthStatus().then(status => {
            setCloudStatus(status);
        });
        dialog.current?.showModal();
    }, [restoring]);

    const handleLogout = useCallback(() => {
        clearCloudSession();
        clearSessionToken();
        logout();
        setReady(false);
        setAuthMode('');
        setSaved(hasSavedVault());
    }, []);

    useEffect(() => {
        window.addEventListener('vault-login', open);
        return () => window.removeEventListener('vault-login', open);
    }, [open]);


    // Auto-restore cloud session first (works across refreshes & 7-day remembered devices), then legacy PAT tab session
    useEffect(() => {
        if (dropToken) {
            location.replace(buildDropShareUrl(dropToken));
            setRestoring(false);
            return;
        }
        const cloudTok = loadCloudSession();
        const patTok = loadSessionToken();
        if (!cloudTok && !patTok) {
            setRestoring(false);
            return;
        }
        let active = true;
        (async () => {
            if (cloudTok) {
                try {
                    await restoreWorkerSession(cloudTok);
                    if (active) {
                        setReady(true);
                        setAuthMode('worker');
                    }
                    return;
                } catch (err) {
                    if ((err as {status?: number}).status === 401) clearCloudSession();
                }
            }
            if (patTok) {
                try {
                    await login(patTok);
                    if (active) {
                        setReady(true);
                        setAuthMode('pat');
                    }
                    return;
                } catch (err) {
                    if ((err as {status?: number}).status === 401) clearSessionToken();
                }
            }
        })().finally(() => {
            if (active) setRestoring(false);
        });
        return () => {
            active = false;
        };
    }, [dropToken]);

    if (dropToken) {
        return <p>正在打开收件箱…</p>;
    }

    async function handleCloudLoginSubmit(e: React.FormEvent) {
        e.preventDefault();
        if (busy) return;
        const password = cloudPassInput.current?.value || '';
        if (!password) {
            setError('请输入你的登录密码。');
            return;
        }
        setBusy(true);
        setError('');
        try {
            const res = await loginWithPassword(password, rememberCloud);
            saveCloudSession(res.token, rememberCloud);
            setReady(true);
            setAuthMode(getAuthMode() as 'worker');
            close();
        } catch (err) {
            setError((err as Error).message);
        } finally {
            if (cloudPassInput.current) cloudPassInput.current.value = '';
            setBusy(false);
        }
    }

    async function handleUnlockSubmit(e: React.FormEvent) {
        e.preventDefault();
        if (busy) return;
        const pass = unlockPassInput.current?.value || '';
        if (!pass) {
            setError('请输入解锁口令。');
            return;
        }
        setBusy(true);
        setError('');
        try {
            const token = await unlockEncryptedToken(pass);
            try {
                await login(token);
            } catch (authErr) {
                const status = (authErr as {status?: number}).status;
                if (status === 401 || status === 403) {
                    throw new Error('已保存的 GitHub 令牌已失效或权限不足，请点击下方「更换令牌」重新绑定。');
                }
                throw authErr;
            }
            saveSessionToken(token);
            setReady(true);
            setAuthMode('pat');
            close();
        } catch (err) {
            setError((err as Error).message);
        } finally {
            if (unlockPassInput.current) unlockPassInput.current.value = '';
            setBusy(false);
        }
    }

    async function handleTokenSubmit(e: React.FormEvent) {
        e.preventDefault();
        if (busy) return;
        const rawToken = tokenInput.current?.value.trim() || '';
        const pass = passInput.current?.value || '';
        const confirmPass = confirmPassInput.current?.value || '';

        if (rememberPat && canEncryptLocally()) {
            if (pass.length < 4) {
                setError('请设置至少 4 位的解锁口令。');
                return;
            }
            if (pass !== confirmPass) {
                setError('两次输入的解锁口令不一致，请检查。');
                return;
            }
        }

        setBusy(true);
        setError('');
        try {
            await login(rawToken);
            if (rememberPat && canEncryptLocally()) {
                await saveEncryptedToken(rawToken, pass);
                setSaved(true);
            }
            saveSessionToken(rawToken);
            setReady(true);
            setAuthMode('pat');
            close();
        } catch (err) {
            setError((err as Error).message);
        } finally {
            clearInputs();
            setBusy(false);
        }
    }

    function handleForgetVault() {
        if (!confirm('确认清除本机加密保存的 GitHub 令牌？下次使用令牌方式登录将需要重新粘贴。')) return;
        clearSavedVault();
        setSaved(false);
        setPatMode('token');
        setError('');
        clearInputs();
    }

    const encryptAvailable = canEncryptLocally();
    const cloudNotConfigured = cloudStatus && cloudStatus.ok && !cloudStatus.configured;

    return (
        <>
            <Home
                key={String(ready) + ':' + authMode}
                ready={ready}
                authMode={authMode}
                hasSavedVault={saved}
                restoring={restoring}
                onLogin={ready ? handleLogout : open}
            />
            <dialog
                ref={dialog}
                onCancel={e => {
                    if (busy) {
                        e.preventDefault();
                        return;
                    }
                    close();
                }}
            >
                <div className="dialogInner">
                    <div className="dialogTop">
                        <h2 className="authHeading">
                            {tab === 'cloud' ? <Cloud size={20}/> : <KeyRound size={20}/>}
                            {tab === 'cloud' ? '跨设备密码登录' : patMode === 'unlock' ? '本机口令解锁' : 'GitHub 令牌登录'}
                        </h2>
                        <button type="button" aria-label="关闭" disabled={busy} onClick={close}><X size={18}/></button>
                    </div>

                    <div className="authModeTabs" role="tablist" aria-label="登录方式">
                        <button
                            type="button"
                            role="tab"
                            aria-selected={tab === 'cloud'}
                            className={tab === 'cloud' ? 'active' : ''}
                            disabled={busy}
                            onClick={() => { setTab('cloud'); setError(''); }}
                        >
                            <Cloud size={14}/>云端单密码（跨设备）
                        </button>
                        <button
                            type="button"
                            role="tab"
                            aria-selected={tab === 'pat'}
                            className={tab === 'pat' ? 'active' : ''}
                            disabled={busy}
                            onClick={() => { setTab('pat'); setError(''); }}
                        >
                            <KeyRound size={14}/>GitHub 令牌（备用）
                        </button>
                    </div>

                    {tab === 'cloud' ? (
                        <form onSubmit={handleCloudLoginSubmit}>
                            {cloudNotConfigured ? (
                                <div className="authSetupCallout">
                                    <strong>云端服务已部署，还差最后 1 步密钥配置：</strong>
                                    <p>前往 Cloudflare 后台添加两个加密 Secret：<code>GITHUB_PAT</code> 和 <code>LOGIN_PASSWORD</code>，保存后任意设备都能直接凭单密码登录并生成仅上传收件链接。</p>
                                    <a className="outline miniSetupBtn" target="_blank" rel="noreferrer" href={CF_SECRETS_URL}>
                                        <ExternalLink size={14}/>打开 Cloudflare Secret 设置页
                                    </a>
                                </div>
                            ) : (
                                <p className="authBadge">
                                    <ShieldCheck size={15}/>
                                    任意电脑、手机或浏览器直接输入你的个人登录密码即可进入，无需粘贴 GitHub 令牌。
                                </p>
                            )}
                            <label>
                                登录密码
                                <input
                                    ref={cloudPassInput}
                                    type="password"
                                    autoComplete="current-password"
                                    autoFocus
                                    required
                                    placeholder="输入你在 Cloudflare 设置的登录密码"
                                />
                            </label>
                            <label className="rememberToggle compactToggle">
                                <input
                                    type="checkbox"
                                    checked={rememberCloud}
                                    onChange={e => setRememberCloud(e.target.checked)}
                                />
                                <span>本机保持 7 天登录（公共电脑请取消勾选）</span>
                            </label>
                            <p role="status">{error}</p>
                            <div className="end">
                                <button type="button" className="outline" disabled={busy} onClick={close}>取消</button>
                                <button disabled={busy} className="solid">{busy ? '验证中…' : '密码登录'}</button>
                            </div>
                        </form>
                    ) : patMode === 'unlock' ? (
                        <form onSubmit={handleUnlockSubmit}>
                            <p className="authBadge"><ShieldCheck size={15}/>本机已通过 AES-GCM 加密保存你的 GitHub 令牌，输入短口令即可解锁。</p>
                            <label>
                                本机解锁口令
                                <input
                                    ref={unlockPassInput}
                                    type="password"
                                    autoComplete="current-password"
                                    autoFocus
                                    required
                                    placeholder="输入你设置的本机短口令"
                                />
                            </label>
                            <p role="status">{error}</p>
                            <div className="authFooterRow">
                                <div className="authSubLinks">
                                    <button
                                        type="button"
                                        className="textLink"
                                        disabled={busy}
                                        onClick={() => { setError(''); clearInputs(); setPatMode('token'); }}
                                    >
                                        更换令牌
                                    </button>
                                    <span aria-hidden="true">·</span>
                                    <button
                                        type="button"
                                        className="textLink dangerLink"
                                        disabled={busy}
                                        onClick={handleForgetVault}
                                    >
                                        清除本机令牌
                                    </button>
                                </div>
                                <div className="end compactEnd">
                                    <button type="button" className="outline" disabled={busy} onClick={close}>取消</button>
                                    <button disabled={busy} className="solid">{busy ? '解锁中…' : '解锁进入'}</button>
                                </div>
                            </div>
                        </form>
                    ) : (
                        <form onSubmit={handleTokenSubmit}>
                            <p>直连 GitHub 备用方式：输入 GitHub 细粒度访问令牌（勾选 <b>wuyan-vault-data</b> 与 <b>wuyan-fieldnotes</b> 的 Contents 读写权限）。</p>
                            <p>
                                <a
                                    className="outline"
                                    target="_blank"
                                    rel="noreferrer"
                                    href="https://github.com/settings/personal-access-tokens/new?name=Wuyan%20Vault&target_name=nalizzl&contents=write"
                                >
                                    在 GitHub 创建专用令牌
                                </a>
                            </p>
                            <label>
                                GitHub 专用令牌
                                <input
                                    ref={tokenInput}
                                    type="password"
                                    autoComplete="off"
                                    required
                                    pattern="github_pat_.+"
                                    placeholder="github_pat_..."
                                />
                            </label>
                            {encryptAvailable && (
                                <div className="rememberCard">
                                    <label className="rememberToggle">
                                        <input
                                            type="checkbox"
                                            checked={rememberPat}
                                            onChange={e => setRememberPat(e.target.checked)}
                                        />
                                        <span>在本机用短口令加密记住此令牌</span>
                                    </label>
                                    {rememberPat && (
                                        <div className="passGrid">
                                            <label>
                                                设置本机短口令（≥4位）
                                                <input
                                                    ref={passInput}
                                                    type="password"
                                                    autoComplete="new-password"
                                                    minLength={4}
                                                    required={rememberPat}
                                                    placeholder="例如 6 位数字或短词"
                                                />
                                            </label>
                                            <label>
                                                确认短口令
                                                <input
                                                    ref={confirmPassInput}
                                                    type="password"
                                                    autoComplete="new-password"
                                                    minLength={4}
                                                    required={rememberPat}
                                                    placeholder="再次输入确认"
                                                />
                                            </label>
                                        </div>
                                    )}
                                </div>
                            )}
                            <p role="status">{error}</p>
                            <div className="authFooterRow">
                                <div className="authSubLinks">
                                    {saved && (
                                        <button
                                            type="button"
                                            className="textLink"
                                            disabled={busy}
                                            onClick={() => { setError(''); clearInputs(); setPatMode('unlock'); }}
                                        >
                                            返回本机口令解锁
                                        </button>
                                    )}
                                </div>
                                <div className="end compactEnd">
                                    <button type="button" className="outline" disabled={busy} onClick={close}>取消</button>
                                    <button disabled={busy} className="solid">{busy ? '验证中…' : rememberPat && encryptAvailable ? '验证并加密保存' : '登录'}</button>
                                </div>
                            </div>
                        </form>
                    )}
                </div>
            </dialog>
        </>
    );
}

createRoot(document.getElementById('root')!).render(<App/>);
