"use client";
import {useEffect, useRef, useState, type DragEvent} from "react";
import {
  Layers, CloudUpload, CheckCircle2, AlertCircle, Clock,
  ShieldCheck, RefreshCw, FileUp
} from "lucide-react";
import {getPublicDropInfo, uploadViaDrop} from "../intake/client";
import {speedText,transferSummary} from "./transfer-parts";
import AuroraSky from "./AuroraSky";
import SnowScene from "./SnowScene";
import {useAuroraEnvironment,ThemeSwitcher} from "./ThemeSwitcher";
import {BrandSantaHat,NoelHollyPin} from "./NoelDecor";

type DropMeta = {
  title: string;
  note: string;
  expiresAt: string;
  maxFiles: number;
  multipart?: boolean;
  maxFileMb: number;
  totalBytes?: number|null;
  uploadedBytes?: number|null;
  uploadedCount: number;
};

type UploadRecord = {
  id: string;
  name: string;
  size: number;
  status: "uploading" | "done" | "error";
  detail?: string;
  percent?: number | null;
  loadedBytes?: number;
  speedBps?: number;
  etaSeconds?: number;
};

type DropUploadProgress = {
  loadedBytes: number;
  totalBytes: number;
  percent: number;
  speedBps?: number;
  etaSeconds?: number;
  phase?: string;
};

function sizeText(n: number) {
  if (n < 1024) return n + " B";
  const i = Math.min(4, Math.floor(Math.log(n) / Math.log(1024)));
  return (n / 1024 ** i).toFixed(i === 1 ? 0 : 1) + " " + ["B", "KB", "MB", "GB", "TB"][i];
}

function etaText(sec?: number) {
  if (sec === undefined || sec === null || sec <= 0 || !Number.isFinite(sec)) return "";
  if (sec < 60) return `剩余约 ${sec} 秒`;
  const m = Math.floor(sec / 60), s = sec % 60;
  return s > 0 ? `剩余约 ${m} 分 ${s} 秒` : `剩余约 ${m} 分钟`;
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
  const {theme, snowOn, setPreset, setMode, toggleAuroraMotion, toggleSnow} = useAuroraEnvironment();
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
  const full = (remaining !== null && remaining <= 0) || Boolean(meta?.totalBytes && (meta.uploadedBytes || 0) >= meta.totalBytes);

  async function handleFiles(fileList: File[]) {
    if (!meta || uploading || !fileList.length || full) return;
    setUploading(true);
    let currentCount = meta.uploadedCount;
    let used = meta.uploadedBytes || 0;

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
      if (file.size > (meta.totalBytes ? meta.totalBytes-used : maxBytes)) {
        setRecords((prev) => [
          {id: recId, name: file.name, size: file.size, status: "error", detail: meta.totalBytes ? "超过链接剩余总容量" : `超过单文件 ${meta.maxFileMb} MB 限制`},
          ...prev,
        ]);
        continue;
      }

      setRecords((prev) => [{id: recId, name: file.name, size: file.size, status: "uploading", percent: 0, loadedBytes: 0}, ...prev]);
      const started=performance.now();
      try {
        const res = await uploadViaDrop(token, file, sender, (p: DropUploadProgress) => {
          setRecords((prev) =>
            prev.map((r) =>
              r.id === recId
                ? {
                    ...r,
                    percent: p.percent,
                    loadedBytes: p.loadedBytes,
                    speedBps: p.speedBps,
                    etaSeconds: p.etaSeconds,
                    detail: p.phase === "finishing" ? "正在写入空间…" : undefined,
                  }
                : r
            )
          );
        }, meta.multipart);
        currentCount = typeof res.uploadedCount === "number" ? res.uploadedCount : currentCount + 1;
        used = res.uploadedBytes ?? used;
        setMeta((curr) => (curr ? {...curr, uploadedBytes:used, uploadedCount: currentCount} : curr));
        setRecords((prev) =>
          prev.map((r) => (r.id === recId ? {...r, name: res.name || r.name, status: "done", percent: 100, loadedBytes: r.size, detail: "已送达 · "+transferSummary(r.size,started)} : r))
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
      <AuroraSky preset={theme.preset} mode={theme.mode} motion={theme.auroraMotion}/>
      <SnowScene enabled={snowOn} preset={theme.preset} mode={theme.mode}/>

      <div className="dropShell">
        <div className="dropCard">
          {theme.preset==="noel"&&<NoelHollyPin/>}
          <div className="dropBrandRow">
            <span className="brandicon"><Layers size={20}/>{theme.preset==="noel"&&<BrandSantaHat/>}</span>
            <div className="dropBrandTitle">
              <strong>文件收件箱</strong>
              <small>FILE DROP · 只接收文件，无法查看他人或主人文件</small>
            </div>
            <ThemeSwitcher
              compact
              theme={theme}
              snowOn={snowOn}
              onSelectPreset={setPreset}
              onSelectMode={setMode}
              onToggleAuroraMotion={toggleAuroraMotion}
              onToggleSnow={toggleSnow}
            />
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
                  <span className="dropMetaChip"><Clock size={13}/>{formatExpiry(meta.expiresAt)}</span>
                  <span className="dropMetaChip">
                    <FileUp size={13}/>
                    {remaining !== null ? `剩余可传 ${remaining} / ${meta.maxFiles} 份` : `已接收 ${meta.uploadedCount} 份`}
                  </span>
                  <span className="dropMetaChip"><ShieldCheck size={13}/>{meta.totalBytes ? "所有文件共用总容量 " : "单文件 ≤ "}{meta.maxFileMb % 1024 === 0 ? (meta.maxFileMb / 1024)+" GiB" : meta.maxFileMb+" MiB"}{meta.totalBytes ? " · 剩余 "+((meta.totalBytes-(meta.uploadedBytes || 0))/1048576).toFixed(2)+" MiB" : ""}</span>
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
                  {records.map((rec) => {
                    const liveMeta = rec.status === "uploading"
                      ? [
                          rec.size > 0 ? `${sizeText(Math.min(rec.size, rec.loadedBytes || 0))} / ${sizeText(rec.size)}` : sizeText(rec.size),
                          speedText(rec.speedBps),
                          etaText(rec.etaSeconds),
                          rec.detail,
                        ].filter(Boolean).join(" · ")
                      : sizeText(rec.size) + (rec.detail ? " · " + rec.detail : "");
                    return (
                      <div className={"dropRecordRow status-" + rec.status} key={rec.id}>
                        <div className="dropRecordTop">
                          <div className="dropRecordInfo">
                            <strong>{rec.name}</strong>
                            <small>{liveMeta}</small>
                          </div>
                          <span className="dropRecordState">
                            {rec.status === "uploading" ? (
                              <>
                                <span className="dropRecordPct">{rec.percent ?? 0}%</span>
                                <RefreshCw size={15} className="spinIcon"/>
                              </>
                            ) : rec.status === "done" ? (
                              <CheckCircle2 size={16}/>
                            ) : (
                              <AlertCircle size={16}/>
                            )}
                          </span>
                        </div>
                        {rec.status === "uploading" && (
                          <progress
                            className={"transferBar dropRowBar" + (rec.percent === null ? " isIndeterminate" : "")}
                            max={100}
                            value={rec.percent === null ? undefined : (rec.percent ?? 0)}
                          />
                        )}
                      </div>
                    );
                  })}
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
