const VAULT_KEY = 'wuyan-vault-enc-v1';
const SESSION_KEY = 'wuyan-vault-session-v1';
const CLOUD_SESS_KEY = 'wuyan-cloud-sess-v1';
const PBKDF2_ITERATIONS = 210000;

type EncryptedRecord = {
  v: 1;
  kdf: 'PBKDF2-SHA256';
  iter: number;
  salt: string;
  iv: string;
  ct: string;
  savedAt: string;
};

function bytesToBase64(bytes: Uint8Array): string {
  let bin = '';
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin);
}

function base64ToBytes(b64: string): Uint8Array {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

export function canEncryptLocally(): boolean {
  return typeof window !== 'undefined' && Boolean(window.crypto?.subtle);
}

export function hasSavedVault(): boolean {
  try {
    const raw = localStorage.getItem(VAULT_KEY);
    if (!raw) return false;
    const parsed = JSON.parse(raw) as Partial<EncryptedRecord>;
    return Boolean(parsed && parsed.v === 1 && parsed.salt && parsed.iv && parsed.ct);
  } catch {
    return false;
  }
}

export function getSavedVaultMeta(): {savedAt?: string} | null {
  try {
    const raw = localStorage.getItem(VAULT_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<EncryptedRecord>;
    if (!parsed || parsed.v !== 1 || !parsed.ct) return null;
    return {savedAt: parsed.savedAt};
  } catch {
    return null;
  }
}

export function saveSessionToken(token: string): void {
  try {
    sessionStorage.setItem(SESSION_KEY, token);
  } catch {
    // Ignore storage restriction
  }
}

export function loadSessionToken(): string {
  try {
    return sessionStorage.getItem(SESSION_KEY) || '';
  } catch {
    return '';
  }
}

export function clearSessionToken(): void {
  try {
    sessionStorage.removeItem(SESSION_KEY);
  } catch {
    // Ignore
  }
}

export function clearSavedVault(): void {
  clearSessionToken();
  try {
    localStorage.removeItem(VAULT_KEY);
  } catch {
    // Ignore
  }
}

export function saveCloudSession(token: string, persistLocal: boolean): void {
  try {
    sessionStorage.setItem(CLOUD_SESS_KEY, token);
  } catch {
    // Ignore
  }
  try {
    if (persistLocal) localStorage.setItem(CLOUD_SESS_KEY, token);
    else localStorage.removeItem(CLOUD_SESS_KEY);
  } catch {
    // Ignore
  }
}

export function loadCloudSession(): string {
  try {
    const s = sessionStorage.getItem(CLOUD_SESS_KEY);
    if (s) return s;
  } catch {
    // Ignore
  }
  try {
    return localStorage.getItem(CLOUD_SESS_KEY) || '';
  } catch {
    return '';
  }
}

export function clearCloudSession(): void {
  try {
    sessionStorage.removeItem(CLOUD_SESS_KEY);
  } catch {
    // Ignore
  }
  try {
    localStorage.removeItem(CLOUD_SESS_KEY);
  } catch {
    // Ignore
  }
}

async function deriveKey(passphrase: string, salt: Uint8Array, iterations: number): Promise<CryptoKey> {
  const enc = new TextEncoder();
  const baseKey = await crypto.subtle.importKey(
    'raw',
    enc.encode(passphrase),
    'PBKDF2',
    false,
    ['deriveKey']
  );
  return crypto.subtle.deriveKey(
    {name: 'PBKDF2', salt: salt as BufferSource, iterations, hash: 'SHA-256'},
    baseKey,
    {name: 'AES-GCM', length: 256},
    false,
    ['encrypt', 'decrypt']
  );
}

export async function saveEncryptedToken(token: string, passphrase: string): Promise<void> {
  if (!canEncryptLocally()) {
    throw new Error('当前页面非 HTTPS 安全环境，无法使用浏览器加密保存。');
  }
  if (passphrase.length < 4) {
    throw new Error('解锁口令至少需要 4 位字符。');
  }
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await deriveKey(passphrase, salt, PBKDF2_ITERATIONS);
  const cipher = await crypto.subtle.encrypt(
    {name: 'AES-GCM', iv: iv as BufferSource},
    key,
    new TextEncoder().encode(token.trim())
  );
  const record: EncryptedRecord = {
    v: 1,
    kdf: 'PBKDF2-SHA256',
    iter: PBKDF2_ITERATIONS,
    salt: bytesToBase64(salt),
    iv: bytesToBase64(iv),
    ct: bytesToBase64(new Uint8Array(cipher)),
    savedAt: new Date().toISOString(),
  };
  localStorage.setItem(VAULT_KEY, JSON.stringify(record));
}

export async function unlockEncryptedToken(passphrase: string): Promise<string> {
  if (!canEncryptLocally()) {
    throw new Error('当前页面非 HTTPS 安全环境，无法解密本地令牌。');
  }
  const raw = localStorage.getItem(VAULT_KEY);
  if (!raw) throw new Error('本机尚未保存加密令牌，请先输入 GitHub 令牌。');

  let record: EncryptedRecord;
  try {
    record = JSON.parse(raw) as EncryptedRecord;
  } catch {
    throw new Error('本地加密数据已损坏，请点击「更换令牌」重新绑定。');
  }

  try {
    const salt = base64ToBytes(record.salt);
    const iv = base64ToBytes(record.iv);
    const ct = base64ToBytes(record.ct);
    const key = await deriveKey(passphrase, salt, record.iter || PBKDF2_ITERATIONS);
    const plain = await crypto.subtle.decrypt(
      {name: 'AES-GCM', iv: iv as BufferSource},
      key,
      ct as BufferSource
    );
    const token = new TextDecoder().decode(plain).trim();
    if (!token) throw new Error('empty');
    return token;
  } catch {
    throw new Error('解锁口令不正确，请重新输入。');
  }
}
