"use client";
import {useEffect, useRef, useState, type DragEvent} from "react";
import {
  Layers, CloudUpload, CheckCircle2, AlertCircle, Clock,
  FolderOpen, ShieldCheck, RefreshCw, FileUp
} from "lucide-react";
import {getPublicDropInfo, uploadViaDrop} from "./storage";

type DropMeta = {
  title: string;
  note: string;
  folderName: string;
  expiresAt: string;
  maxFiles: number;
  maxFileMb: number;
  uploadedCount: number;
};

type UploadRecord = {
  id: string;
  name: string;
  size: number;
  status: "uploading" | "done" | "error";
  detail?: string;
};

function sizeText(n: number) {
  if (n < 1024) return n + " B";
  const i = Math.min(4, Math.floor(Math.log(n) / Math.log(1024)));
  return (n / 1024 ** i).toFixed(i === 1 ? 0 : 1) + " " + ["B", "KB", "MB", "GB", "TB"][i];
}

function formatExpiry(iso: string) {
  const diffMs = Date.parse(iso) - Date.now();
  if (diffMs <= 0) return "已过期";
  const hours = Math.ceil(diffMs / 3600000);
  if (hours < 24) return `${hours} 小时后过期`;
  const days = Math.ceil(hours / 24);
  return `${days} 天后过期`;
}

export default function DropPage({token}: {token: string}) {
  const [meta, setMeta] = useState<DropMeta | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [sender, setSender] = useState("");
  const [drag, setDrag] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [records, setRecords] = useState<UploadRecord[]>([]);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError("");
    getPublicDropInfo(token)
      .then((data: DropMeta) => {
        if (active) setMeta(data);
      })
      .catch((err: Error) => {
        if (active) setError(err.message || "此收件链接无效或已失效。");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [token]);

  const remaining = meta && meta.maxFiles > 0 ? Math.max(0, meta.maxFiles - meta.uploadedCount) : null;
  const full = remaining !== null && remaining <= 0;

  async function handleFiles(fileList: File[]) {
    if (!meta || uploading || !fileList.length || full) return;
    setUploading(true);
    let currentCount = meta.uploadedCount;

    for (const file of fileList) {
      const recId = crypto.randomUUID();
      const maxBytes = (meta.maxFileMb || 25) * 1024 * 1024;

      if (meta.maxFiles > 0 && currentCount >= meta.maxFiles) {
        setRecords((prev) => [
          {id: recId, name: file.name, size: file.size, status: "error", detail: "已达本链接最大接收份数上限"},
          ...prev,
        ]);
        break;
      }
      if (file.size > maxBytes) {
        setRecords((prev) => [
          {id: recId, name: file.name, size: file.size, status: "error", detail: `超过单文件 ${meta.maxFileMb} MB 限制`},
          ...prev,
        ]);
        continue;
      }

      setRecords((prev) => [{id: recId, name: file.name, size: file.size, status: "uploading"}, ...prev]);
      try {
        const res = await uploadViaDrop(token, file, sender);
        currentCount = typeof res.uploadedCount === "number" ? res.uploadedCount : currentCount + 1;
        setMeta((curr) => (curr ? {...curr, uploadedCount: currentCount} : curr));
        setRecords((prev) =>
          prev.map((r) => (r.id === recId ? {...r, name: res.name || r.name, status: "done", detail: "已安全送达"} : r))
        );
      } catch (err) {
        setRecords((prev) =>
          prev.map((r) =>
            r.id === recId ? {...r, status: "error", detail: (err as Error).message || "上传失败"} : r
          )
        );
      }
    }
    setUploading(false);
  }

  function onDrop(e: DragEvent<HTMLDivElement>) {
    e.preventDefault();
    setDrag(false);
    handleFiles(Array.from(e.dataTransfer.files));
  }

  return (
    <>
      <div className="ambientBg" aria-hidden="true">
        <svg className="ambientRibbons" viewBox="0 0 1440 900" preserveAspectRatio="xMidYMid slice">
          <defs>
            <linearGradient id="drop-silk-a" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#6edca0" stopOpacity="0.28"/>
              <stop offset="52%" stopColor="#bfe88c" stopOpacity="0.22"/>
              <stop offset="100%" stopColor="#8cc8fb" stopOpacity="0.26"/>
            </linearGradient>
            <linearGradient id="drop-silk-b" x1="100%" y1="0%" x2="0%" y2="100%">
              <stop offset="0%" stopColor="#ffcaa2" stopOpacity="0.24"/>
              <stop offset="52%" stopColor="#86d8b8" stopOpacity="0.22"/>
              <stop offset="100%" stopColor="#b4c0ff" stopOpacity="0.22"/>
            </linearGradient>
          </defs>
          <path d="M-120 250 C220 80, 540 350, 880 175 C1140 40, 1340 120, 1560 65 L1560 390 C1280 460, 1020 310, 720 430 C420 550, 160 440, -120 490 Z" fill="url(#drop-silk-a)"/>
          <path d="M-100 660 C240 500, 560 760, 920 590 C1180 470, 1360 540, 1560 470 L1560 960 L-100 960 Z" fill="url(#drop-silk-b)"/>
        </svg>
        <span className="orb orbSprout"/><span className="orb orbLime"/><span className="orb orbSkyMist"/><span className="orb orbBlossom"/>
      </div>

      <div className="dropShell">
        <div className="dropCard">
          <div className="dropBrandRow">
            <span className="brandicon"><Layers size={20}/></span>
            <div>
              <strong>戊炎空间 · 仅上传收件箱</strong>
              <small>FILE DROP · 只接收文件，无法查看他人或主人文件</small>
            </div>
          </div>

          {loading ? (
            <div className="dropStatusBox">
              <RefreshCw size={24} className="spinIcon"/>
              <strong>正在校验收件链接…</strong>
            </div>
          ) : error || !meta ? (
            <div className="dropStatusBox dropErrorBox">
              <AlertCircle size={28}/>
              <strong>收件链接不可用</strong>
              <p>{error || "此收件链接不存在、已过期或已被撤销。"}</p>
            </div>
          ) : (
            <>
              <div className="dropHead">
                <h1>{meta.title}</h1>
                {meta.note && <p className="dropNote">{meta.note}</p>}
                <div className="dropMetaPills">
                  {meta.folderName && (
                    <span className="dropMetaChip"><FolderOpen size={13}/>归档至：{meta.folderName}</span>
                  )}
                  <span className="dropMetaChip"><Clock size={13}/>{formatExpiry(meta.expiresAt)}</span>
                  <span className="dropMetaChip">
                    <FileUp size={13}/>
                    {remaining !== null ? `剩余可传 ${remaining} / ${meta.maxFiles} 份` : `已接收 ${meta.uploadedCount} 份`}
                  </span>
                  <span className="dropMetaChip"><ShieldCheck size={13}/>单文件 ≤ {meta.maxFileMb} MB</span>
                </div>
              </div>

              {full ? (
                <div className="dropStatusBox">
                  <CheckCircle2 size={28}/>
                  <strong>本次文件收集已满额</strong>
                  <p>已收到 {meta.uploadedCount} 份文件，如需补交请联系空间主人重新生成收件链接。</p>
                </div>
              ) : (
                <>
                  <label className="dropSenderField">
                    <span>你的姓名或备注（选填，便于主人区分）</span>
                    <input
                      type="text"
                      maxLength={24}
                      disabled={uploading}
                      value={sender}
                      onChange={(e) => setSender(e.target.value)}
                      placeholder="例如：张三 / 2023级实验三"
                    />
                  </label>

                  <div
                    className={"dropZone" + (drag ? " dropZoneActive" : "") + (uploading ? " dropZoneBusy" : "")}
                    onDragOver={(e) => {
                      e.preventDefault();
                      setDrag(true);
                    }}
                    onDragLeave={(e) => {
                      if (!e.currentTarget.contains(e.relatedTarget as Node)) setDrag(false);
                    }}
                    onDrop={onDrop}
                  >
                    <CloudUpload size={34}/>
                    <strong>{uploading ? "正在安全上传文件…" : "拖拽文件到这里，或点击下方按钮选择"}</strong>
                    <small>支持多文件依次上传，文件将直接加密归档为空间主人的私密文件</small>
                    <button
                      type="button"
                      className="primary dropPickBtn"
                      disabled={uploading}
                      onClick={() => inputRef.current?.click()}
                    >
                      <FileUp size={16}/>{uploading ? "上传中…" : "选择文件上传"}
                    </button>
                    <input
                      ref={inputRef}
                      type="file"
                      multiple
                      hidden
                      onChange={(e) => {
                        const files = Array.from(e.target.files || []);
                        e.target.value = "";
                        handleFiles(files);
                      }}
                    />
                  </div>
                </>
              )}

              {records.length > 0 && (
                <div className="dropRecords">
                  <h3>本次提交记录</h3>
                  {records.map((rec) => (
                    <div className={"dropRecordRow status-" + rec.status} key={rec.id}>
                      <div className="dropRecordInfo">
                        <strong>{rec.name}</strong>
                        <small>{sizeText(rec.size)}{rec.detail ? " · " + rec.detail : ""}</small>
                      </div>
                      <span className="dropRecordState">
                        {rec.status === "uploading" ? (
                          <RefreshCw size={15} className="spinIcon"/>
                        ) : rec.status === "done" ? (
                          <CheckCircle2 size={16}/>
                        ) : (
                          <AlertCircle size={16}/>
                        )}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </>
          )}

          <div className="dropCardFoot">
            <span><ShieldCheck size={14}/> 仅限单向投递，无法浏览或修改空间内容</span>
          </div>
        </div>
      </div>
    </>
  );
}
