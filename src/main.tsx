import React, {useCallback, useEffect, useRef, useState} from 'react';
import {createRoot} from 'react-dom/client';
import {KeyRound, ShieldCheck, X} from 'lucide-react';
import Home from './Home';
import {login, logout} from './storage';
import {
    canEncryptLocally,
    clearSavedVault,
    clearSessionToken,
    hasSavedVault,
    loadSessionToken,
    saveEncryptedToken,
    saveSessionToken,
    unlockEncryptedToken,
} from './auth-vault';

type DialogMode = 'unlock' | 'token';

function App() {
    const [ready, setReady] = useState(false);
    const [saved, setSaved] = useState(() => hasSavedVault());
    const [mode, setMode] = useState<DialogMode>(() => (hasSavedVault() ? 'unlock' : 'token'));
    const [remember, setRemember] = useState(() => canEncryptLocally());
    const [error, setError] = useState('');
    const [busy, setBusy] = useState(false);
    const [restoring, setRestoring] = useState(() => Boolean(loadSessionToken()));

    const dialog = useRef<HTMLDialogElement>(null);
    const tokenInput = useRef<HTMLInputElement>(null);
    const passInput = useRef<HTMLInputElement>(null);
    const confirmPassInput = useRef<HTMLInputElement>(null);
    const unlockPassInput = useRef<HTMLInputElement>(null);

    const clearInputs = () => {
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
        setMode(exists ? 'unlock' : 'token');
        setRemember(canEncryptLocally());
        setError('');
        clearInputs();
        dialog.current?.showModal();
    }, []);

    const handleLogout = useCallback(() => {
        clearSessionToken();
        logout();
        setReady(false);
        setSaved(hasSavedVault());
    }, []);

    useEffect(() => {
        window.addEventListener('vault-login', open);
        return () => window.removeEventListener('vault-login', open);
    }, [open]);

    // Auto-restore active tab session on page refresh (cleared when tab closes)
    useEffect(() => {
        const cached = loadSessionToken();
        if (!cached) {
            setRestoring(false);
            return;
        }
        let active = true;
        login(cached)
            .then(() => {
                if (active) setReady(true);
            })
            .catch(() => {
                clearSessionToken();
            })
            .finally(() => {
                if (active) setRestoring(false);
            });
        return () => {
            active = false;
        };
    }, []);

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

        if (remember && canEncryptLocally()) {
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
            if (remember && canEncryptLocally()) {
                await saveEncryptedToken(rawToken, pass);
                setSaved(true);
            }
            saveSessionToken(rawToken);
            setReady(true);
            close();
        } catch (err) {
            setError((err as Error).message);
        } finally {
            clearInputs();
            setBusy(false);
        }
    }

    function handleForgetVault() {
        if (!confirm('确认清除本机加密保存的 GitHub 令牌？下次登录将需要重新粘贴令牌。')) return;
        clearSavedVault();
        setSaved(false);
        setMode('token');
        setError('');
        clearInputs();
    }

    const encryptAvailable = canEncryptLocally();

    return (
        <>
            <Home
                key={String(ready)}
                ready={ready}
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
                {mode === 'unlock' ? (
                    <form className="dialogInner" onSubmit={handleUnlockSubmit}>
                        <div className="dialogTop">
                            <h2 className="authHeading"><KeyRound size={20}/>口令解锁私人仓库</h2>
                            <button type="button" aria-label="关闭" disabled={busy} onClick={close}><X size={18}/></button>
                        </div>
                        <p className="authBadge"><ShieldCheck size={15}/>本机已通过 AES-GCM 加密保存你的 GitHub 令牌，输入短口令即可解锁。</p>
                        <label>
                            解锁口令
                            <input
                                ref={unlockPassInput}
                                type="password"
                                autoComplete="current-password"
                                autoFocus
                                required
                                placeholder="输入你设置的简短解锁口令"
                            />
                        </label>
                        <p role="status">{error}</p>
                        <div className="authFooterRow">
                            <div className="authSubLinks">
                                <button
                                    type="button"
                                    className="textLink"
                                    disabled={busy}
                                    onClick={() => {
                                        setError('');
                                        clearInputs();
                                        setMode('token');
                                    }}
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
                    <form className="dialogInner" onSubmit={handleTokenSubmit}>
                        <div className="dialogTop">
                            <h2 className="authHeading"><KeyRound size={20}/>{saved ? '更换 GitHub 令牌' : '登录私人仓库'}</h2>
                            <button type="button" aria-label="关闭" disabled={busy} onClick={close}><X size={18}/></button>
                        </div>
                        <p>首次绑定输入 GitHub 细粒度访问令牌后，可用简短口令加密保存在本机，后续刷新自动保持登录，新开页面只需输口令即可解锁。</p>
                        <p>请在 GitHub 选择 <b>Only select repositories</b>，勾选 <b>wuyan-vault-data</b> 和 <b>wuyan-fieldnotes</b>，将 <b>Contents</b> 设为 <b>Read and write</b>。</p>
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
                        {encryptAvailable ? (
                            <div className="rememberCard">
                                <label className="rememberToggle">
                                    <input
                                        type="checkbox"
                                        checked={remember}
                                        onChange={e => setRemember(e.target.checked)}
                                    />
                                    <span>使用短口令加密记住此令牌（推荐，下次免粘贴长令牌）</span>
                                </label>
                                {remember && (
                                    <div className="passGrid">
                                        <label>
                                            设置解锁口令（≥4位）
                                            <input
                                                ref={passInput}
                                                type="password"
                                                autoComplete="new-password"
                                                minLength={4}
                                                required={remember}
                                                placeholder="例如 6 位数字或短词"
                                            />
                                        </label>
                                        <label>
                                            确认解锁口令
                                            <input
                                                ref={confirmPassInput}
                                                type="password"
                                                autoComplete="new-password"
                                                minLength={4}
                                                required={remember}
                                                placeholder="再次输入确认"
                                            />
                                        </label>
                                    </div>
                                )}
                            </div>
                        ) : (
                            <p className="authHint">当前连接不是 HTTPS，仅支持本次标签页会话保持（部署到 GitHub Pages HTTPS 后可自动启用加密记住）。</p>
                        )}
                        <p role="status">{error}</p>
                        <div className="authFooterRow">
                            <div className="authSubLinks">
                                {saved && (
                                    <button
                                        type="button"
                                        className="textLink"
                                        disabled={busy}
                                        onClick={() => {
                                            setError('');
                                            clearInputs();
                                            setMode('unlock');
                                        }}
                                    >
                                        返回口令解锁
                                    </button>
                                )}
                            </div>
                            <div className="end compactEnd">
                                <button type="button" className="outline" disabled={busy} onClick={close}>取消</button>
                                <button disabled={busy} className="solid">{busy ? '验证中…' : remember && encryptAvailable ? '验证并加密保存' : '登录'}</button>
                            </div>
                        </div>
                    </form>
                )}
            </dialog>
        </>
    );
}

createRoot(document.getElementById('root')!).render(<App/>);
