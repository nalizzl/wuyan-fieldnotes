"use client";
import {memo,useState,useEffect,useRef,useCallback,useLayoutEffect,type MouseEvent,type DragEvent,type ChangeEvent,type FormEvent} from "react";
import {
  Layers,HardDrive,BookOpen,LockKeyhole,Globe,Lock,FolderOpen,FileText,
  Image as ImageIcon,Clapperboard,Package,Upload,Search,Download,
  Trash2,X,Plus,AlignLeft,CloudUpload,RefreshCw,NotebookPen,
  ChevronDown,Folder as FolderIcon,FolderPlus,FolderInput,ChevronRight,
  ImagePlus,RotateCcw,Maximize2,Minimize2,ZoomIn,ZoomOut,SlidersHorizontal,Share2,Check,Link2,Copy,Eye,ExternalLink,Inbox,Clock,TreePine,Gift
} from "lucide-react";

import AuroraSky from "./AuroraSky";
import SnowScene from "./SnowScene";
import {useAuroraEnvironment,ThemeSwitcher} from "./ThemeSwitcher";
import {AURORA_PRESETS,type AuroraPresetId,type ThemeMode} from "./aurora-theme";
import {BrandSantaHat,NoelHeaderGarland,NoelHeroOrnaments,NoelHollyPin,NoelCategoryMotif,getNoelCountdownLabel} from "./NoelDecor";

import {FolderDialog,type FolderAction,type Folder} from "../components/folder-dialog";
import {speedText,transferSummary} from "./transfer-parts";
import {
  request, readVaultData, readPublicCatalog, readPublicNote,
  compareUploadRoutes, uploadFiles, download, downloadNote, downloadBatch, fetchFileBlob, previewKindFor, saveBlobLocally,
  setVisibility, setVisibilityBatch, deleteItemsBatch, moveItemsBatch, removeFolder, getPublicUrl,
  resolvePublicAssetUrls, readFastCoverCatalog, readOwnerCoverCatalog, saveCloudCover, updateCloudCoverMeta, clearCloudCover,
  listDrops, createDrop, revokeDrop, readR2Usage, abortIncompleteUploads, CF_SECRETS_URL
} from "./storage";
import {
  prepareHeroCover, normalizeCoverMeta, resolveCoverMode,
  readCachedCovers, writeCachedCovers, coverCacheKey,
  getSyncCoverDisplayUrl, loadCoverImageUrl, prefetchCoverImage, primeCoverCache,
  type HeroCover, type CoverFit, type CoverPos
} from "./cover";

type Entry={folderId?:string,id:string,name:string,size:number,date:string,sha?:string,storage?:string,isPublic?:boolean,publicPath?:string};
type Note={id?:string,name:string,text:string,folderId?:string,isPublic?:boolean,publicPath?:string};
type ShareLinkItem={id:string,name:string,url:string};
type DropRecord={
  id:string;
  token:string;
  shareUrl:string;
  title:string;
  note:string;
  folderId:string;
  folderName:string;
  createdAt:string;
  expiresAt:string;
  maxFiles:number;
  maxFileMb:number; totalBytes?:number|null; sharedBudget?:boolean;
  uploadedCount:number;
};
type PreviewKind="pdf"|"image"|"video"|"audio"|"text"|"unsupported";
type TransferProgress={
  direction:"upload"|"download"|"preview"|"task";
  label:string;
  phase?:string;
  percent:number|null;
  loadedBytes?:number;
  totalBytes?:number;
  speedBps?:number;
  etaSeconds?:number;
  doneCount?:number;
  totalCount?:number;
};
type R2UsageBreakdown={action:string,tier:"classA"|"classB"|"free"|"other",requests:number};
type R2UsageBucketMetrics={
  payloadBytes:number;
  metadataBytes:number;
  totalBytes:number;
  objectCount:number;
  uploadCount:number;
  classA:number;
  classB:number;
  freeOps:number;
  errorOps:number;
  otherOps:number;
  breakdown?:R2UsageBreakdown[];
};
type R2IncompleteUploadItem={
  key:string;
  initiated:string;
  partCount?:number|null;
  uploadedBytes?:number|null;
  partsTruncated?:boolean;
};
type R2IncompleteUploadInfo={
  supported:boolean;
  ok:boolean;
  count:number;
  truncated:boolean;
  items:R2IncompleteUploadItem[];
  error:string;
};
type R2UsageReport={
  fetchedAt:string;
  cached:boolean;
  cooldown?:boolean;
  cacheTtlSec?:number;
  bucketName:string;
  period:{month:string,start:string,resetAt:string};
  limits:{storageBytes:number,classA:number,classB:number};
  live:{
    objectCount:number;
    bytes:number;
    fileObjectCount:number;
    fileBytes:number;
    truncated:boolean;
    incompleteUploads?:R2IncompleteUploadInfo;
  };
  analytics:{
    configured:boolean;
    ok:boolean;
    error:string;
    sampleAt?:string;
    bucket?:R2UsageBucketMetrics;
    account?:R2UsageBucketMetrics & {bucketCount:number};
  };
};
type FilePreviewState={
  item:Entry;
  kind:PreviewKind;
  loading:boolean;
  error?:string;
  url?:string;
  text?:string;
  truncated?:boolean;
  blob?:Blob;
  transfer?:TransferProgress;
};
type Section="files"|"notes";
type VisFilter="all"|"private"|"public";

const types=[
  {name:"文档资料",short:"DOCS",icon:FileText,color:"sprout",ext:/^(pdf|docx?|pptx?|xlsx?|txt|md|csv|rtf|epub|od[tps])$/i,accept:".pdf,.doc,.docx,.ppt,.pptx,.xls,.xlsx,.txt,.md,.csv,.rtf,.epub,.odt,.odp,.ods"},
  {name:"图片素材",short:"IMAGES",icon:ImageIcon,color:"sky",ext:/^(jpe?g|png|gif|webp|svg|heic|heif|bmp|tiff?|avif|raw)$/i,accept:"image/*,.heic,.heif,.raw"},
  {name:"影音文件",short:"MEDIA",icon:Clapperboard,color:"peach",ext:/^(mp[34]|mov|wav|m4[av]|aac|flac|ogg|avi|webm|mkv)$/i,accept:"audio/*,video/*,.mp3,.mp4,.mov,.wav,.m4a,.m4v,.aac,.flac,.ogg,.avi,.webm,.mkv"},
  {name:"其他文件",short:"OTHERS",icon:Package,color:"wisteria",ext:/.*/,accept:""}
];
const typeOf=(s:string)=>{const ext=s.includes(".")?s.split(".").pop()||"":"";return types.find(t=>t.ext.test(ext))!};
const limitForPreview=64*1024*1024;
const imageZoomSteps=[
  {label:"适应",cls:"zoom-fit"},
  {label:"150%",cls:"zoom-150"},
  {label:"225%",cls:"zoom-225"},
  {label:"300%",cls:"zoom-300"},
] as const;
const sizeText=(n:number)=>{if(n<1024)return n+" B";const i=Math.min(4,Math.floor(Math.log(n)/Math.log(1024)));return (n/1024**i).toFixed(i===1?0:1)+" "+["B","KB","MB","GB","TB"][i]};
const fmtTime=(d:string)=>d?new Date(d).toLocaleTimeString("zh-CN",{hour:"2-digit",minute:"2-digit",second:"2-digit"}):"—";
const sizeDecimal=(n:number)=>{
  if(!n||n<=0)return "0 B";
  if(n<1000)return `${n} B`;
  if(n<1_000_000)return `${(n/1000).toFixed(n<10_000?2:1)} KB`;
  if(n<1_000_000_000)return `${(n/1_000_000).toFixed(n<10_000_000?2:1)} MB`;
  return `${(n/1_000_000_000).toFixed(2)} GB`;
};
const fmtCount=(n:number)=>Math.max(0,Math.round(n||0)).toLocaleString("zh-CN");
const quotaMeter=(used:number,limit:number)=>{
  if(!limit||limit<=0)return {pct:0,label:"0%",level:""};
  const raw=(Math.max(0,used)/limit)*100;
  const pct=Math.min(100,raw);
  const label=raw===0?"0%":raw<0.01?"< 0.01%":raw<1?`${raw.toFixed(2)}%`:raw<10?`${raw.toFixed(1)}%`:`${Math.round(raw)}%`;
  const level=raw>=90?" isDanger":raw>=70?" isWarn":"";
  return {pct,label,level};
};
const etaText=(sec?:number)=>{
  if(sec===undefined||sec===null||sec<=0||!Number.isFinite(sec))return "";
  if(sec<60)return `剩余约 ${sec} 秒`;
  const m=Math.floor(sec/60),s=sec%60;
  return s>0?`剩余约 ${m} 分 ${s} 秒`:`剩余约 ${m} 分钟`;
};
function toTransferProgress(v:TransferProgress|string|null|undefined,fallbackDir:TransferProgress["direction"]="task"):TransferProgress|null{
  if(!v)return null;
  if(typeof v==="string")return {direction:fallbackDir,label:v,percent:null};
  return v;
}
function TransferBarCard({transfer,compact=false}:{transfer:TransferProgress,compact?:boolean}){
  const indeterminate=transfer.percent===null||transfer.percent===undefined;
  const pct=indeterminate?undefined:Math.max(0,Math.min(100,Math.round(transfer.percent!)));
  const metaParts:string[]=[];
  if(transfer.totalBytes&&transfer.totalBytes>0){
    metaParts.push(`${sizeText(Math.min(transfer.totalBytes,transfer.loadedBytes||0))} / ${sizeText(transfer.totalBytes)}`);
  }else if(transfer.loadedBytes&&transfer.loadedBytes>0){
    metaParts.push(`已传输 ${sizeText(transfer.loadedBytes)}`);
  }
  const sp=speedText(transfer.speedBps);
  if(sp)metaParts.push(sp);
  const eta=etaText(transfer.etaSeconds);
  if(eta)metaParts.push(eta);
  if(transfer.totalCount&&transfer.totalCount>1){
    metaParts.push(`${Math.min(transfer.totalCount,transfer.doneCount||0)}/${transfer.totalCount} 个文件`);
  }
  return (
    <div role="status" aria-live="polite" className={"transferCard"+(compact?" isCompact":"")+(transfer.direction==="download"?" isDownload":"")}>
      <div className="transferTop">
        <div className="transferHeading">
          <span className="transferIcon" aria-hidden="true">
            {transfer.direction==="upload"?<CloudUpload size={17}/>
              :transfer.direction==="download"||transfer.direction==="preview"?<Download size={17}/>
              :<RefreshCw size={16} className="spinIcon"/>}
          </span>
          <strong className="transferLabel">{transfer.label}</strong>
          {transfer.phase&&<span className="transferPhase">{transfer.phase}</span>}
        </div>
        <span className="transferPct">{indeterminate?"处理中…":`${pct}%`}</span>
      </div>
      <progress
        className={"transferBar"+(indeterminate?" isIndeterminate":"")}
        max={100}
        value={pct}
      />
      {metaParts.length>0&&(
        <div className="transferMeta">
          {metaParts.map((part,i)=>(
            <span key={i}>{part}</span>
          ))}
        </div>
      )}
    </div>
  );
}
const fmt=(s:string)=>new Date(s).toLocaleDateString("zh-CN",{year:"numeric",month:"2-digit",day:"2-digit"});
function formatDropExpiry(iso:string){
  const diffMs=Date.parse(iso)-Date.now();
  if(diffMs<=0)return "已过期";
  const hours=Math.ceil(diffMs/3600000);
  if(hours<24)return `${hours} 小时后过期`;
  return `${Math.ceil(hours/24)} 天后过期`;
}
function body(method:string,data:unknown){return {method,headers:{"Content-Type":"application/json"},body:JSON.stringify(data)}}

const fitLabels:Record<CoverFit,string>={auto:"智能适配",cover:"铺满裁切",contain:"完整显示"};
const posLabels:Record<CoverPos,string>={center:"居中",top:"偏上",bottom:"偏下"};

function DefaultHeroArtwork({cloud,preset="noel",mode="dark"}:{cloud:boolean,preset?:AuroraPresetId,mode?:ThemeMode}){
  const v=AURORA_PRESETS[preset][mode];
  const isDark=mode==="dark";
  const isNoel=preset==="noel";
  const treeX=cloud?502:142;
  return (
    <div className="heroDefaultArt" aria-hidden="true">
      <svg className="heroArtSvg" viewBox="0 0 640 400" preserveAspectRatio="xMidYMid slice">
        <defs>
          <filter id="hero-aurora-blur" x="-25%" y="-60%" width="150%" height="220%">
            <feGaussianBlur stdDeviation="24"/>
          </filter>
          <linearGradient id="wuyan-base" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor={v.themeColor}/>
            <stop offset="100%" stopColor={isDark?(isNoel?"#09100d":"#0f0e0d"):(isNoel?"#e6ece7":"#e8e5e2")}/>
          </linearGradient>
          <radialGradient id="wuyan-hz" cx="50%" cy="100%" r="78%">
            <stop offset="0%" stopColor={v.horizonColor} stopOpacity={isDark?"0.42":"0.34"}/>
            <stop offset="100%" stopColor={v.horizonColor} stopOpacity="0"/>
          </radialGradient>
          <linearGradient id="wuyan-ribbon-1" x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor={v.g1[0]}/>
            <stop offset="50%" stopColor={v.g1[1]}/>
            <stop offset="100%" stopColor={v.g1[2]}/>
          </linearGradient>
          <linearGradient id="wuyan-ribbon-2" x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor={v.g2[0]}/>
            <stop offset="100%" stopColor={v.g2[1]}/>
          </linearGradient>
          <linearGradient id="wuyan-ribbon-3" x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor={v.g3[0]}/>
            <stop offset="100%" stopColor={v.g3[1]}/>
          </linearGradient>
          <linearGradient id="noel-tree-grad" x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor={isDark?"#389e6e":"#2a8a5e"} stopOpacity={isDark?"0.72":"0.60"}/>
            <stop offset="100%" stopColor={isDark?"#123827":"#195238"} stopOpacity={isDark?"0.86":"0.72"}/>
          </linearGradient>
        </defs>
        <rect width="640" height="400" fill="url(#wuyan-base)"/>
        <rect width="640" height="400" fill="url(#wuyan-hz)"/>
        {isDark&&(
          <g fill={v.starColor}>
            <circle cx="88" cy="58" r="1.6" fillOpacity="0.72"/>
            <circle cx="178" cy="92" r="1.2" fillOpacity="0.52"/>
            <circle cx="286" cy="54" r="1.8" fillOpacity="0.76"/>
            <circle cx="378" cy="106" r="1.3" fillOpacity="0.60"/>
            <circle cx="436" cy="52" r="1.4" fillOpacity="0.64"/>
            <circle cx="578" cy="154" r="1.6" fillOpacity="0.68"/>
            <circle cx="248" cy="186" r="1.1" fillOpacity="0.48"/>
            <circle cx="468" cy="212" r="1.4" fillOpacity="0.56"/>
            <circle cx="116" cy="246" r="1.5" fillOpacity="0.62"/>
            <circle cx="348" cy="284" r="1.2" fillOpacity="0.50"/>
            <circle cx="552" cy="272" r="1.1" fillOpacity="0.46"/>
            <circle cx="84" cy="330" r="1.3" fillOpacity="0.52"/>
          </g>
        )}
        <g filter="url(#hero-aurora-blur)" fill="none" strokeLinecap="round">
          {cloud?(
            <>
              <path d="M-40 185 C120 88, 270 250, 420 138 S610 92, 690 165" stroke="url(#wuyan-ribbon-1)" strokeWidth="62" opacity={isDark?"0.62":"0.48"}/>
              <path d="M-40 260 C130 180, 290 308, 460 210 S616 168, 690 236" stroke="url(#wuyan-ribbon-2)" strokeWidth="44" opacity={isDark?"0.48":"0.38"}/>
              <path d="M-40 112 C140 144, 300 66, 468 106 S612 126, 690 88" stroke="url(#wuyan-ribbon-3)" strokeWidth="28" opacity={isDark?"0.36":"0.28"}/>
            </>
          ):(
            <>
              <path d="M-40 148 C130 228, 290 98, 456 184 S615 210, 690 156" stroke="url(#wuyan-ribbon-1)" strokeWidth="60" opacity={isDark?"0.62":"0.48"}/>
              <path d="M-40 252 C150 176, 320 292, 488 206 S620 186, 690 224" stroke="url(#wuyan-ribbon-2)" strokeWidth="42" opacity={isDark?"0.48":"0.38"}/>
              <path d="M-40 96 C126 68, 296 142, 462 94 S612 86, 690 116" stroke="url(#wuyan-ribbon-3)" strokeWidth="28" opacity={isDark?"0.36":"0.28"}/>
            </>
          )}
        </g>
        {isNoel?(
          <g>
            <path d="M0,400 L0,362 Q160,342 330,368 T640,354 L640,400 Z" fill={isDark?"#12241c":"#d6e4dc"} fillOpacity="0.66"/>
            <circle cx={treeX} cy="92" r="56" fill="#ffd97d" fillOpacity={isDark?"0.18":"0.24"}/>
            <circle cx={treeX} cy="92" r="26" fill="#ffd97d" fillOpacity={isDark?"0.32":"0.38"}/>
            <path
              d={`M${treeX},108 L${treeX+34},176 L${treeX+19},176 L${treeX+50},246 L${treeX+31},246 L${treeX+66},328 L${treeX-66},328 L${treeX-31},246 L${treeX-50},246 L${treeX-19},176 L${treeX-34},176 Z`}
              fill="url(#noel-tree-grad)"
              stroke={isDark?"#8cf0be":"#ffffff"}
              strokeOpacity={isDark?"0.28":"0.65"}
              strokeWidth="1.2"
            />
            <path
              d={`M${treeX},74 Q${treeX},92 ${treeX+18},92 Q${treeX},92 ${treeX},110 Q${treeX},92 ${treeX-18},92 Q${treeX},92 ${treeX},74 Z`}
              fill="#ffe49c"
            />
            <circle cx={treeX-16} cy="166" r="3.4" fill="#ff7582"/>
            <circle cx={treeX+20} cy="212" r="3.6" fill="#ffd878"/>
            <circle cx={treeX-26} cy="236" r="3.4" fill="#7ee8b2"/>
            <circle cx={treeX+14} cy="282" r="3.8" fill="#ff7582"/>
            <circle cx={treeX-32} cy="302" r="3.4" fill="#ffd878"/>
            <circle cx={treeX+34} cy="306" r="3.2" fill="#9ad8ff"/>
          </g>
        ):(
          <>
            <circle cx={cloud?"514":"142"} cy="98" r="66" fill={v.swatchPrimary} fillOpacity={isDark?"0.16":"0.20"}/>
            <circle cx={cloud?"514":"142"} cy="98" r="34" fill={v.swatchPrimary} fillOpacity={isDark?"0.26":"0.32"}/>
            <circle cx={cloud?"514":"142"} cy="98" r="14" fill={isDark?v.starColor:"#ffffff"} fillOpacity={isDark?"0.72":"0.88"}/>
          </>
        )}
      </svg>
      <div className="heroFloatStack">
        {cloud?(
          <>
            <div className="heroMiniCard cardA">
              <span className="miniDot sprout"/>
              <div className="miniLines"><i/><i/></div>
            </div>
            <div className="heroMiniCard cardB">
              <span className="miniDot sky"/>
              <div className="miniLines"><i/><i/></div>
            </div>
            <div className="heroMiniCard cardC">
              <span className="miniDot peach"/>
              <div className="miniLines"><i/><i/></div>
            </div>
          </>
        ):(
          <>
            <div className="heroMiniCard cardBlogA">
              <span className="miniDot wisteria"/>
              <div className="miniLines"><i/><i/></div>
            </div>
            <div className="heroMiniCard cardBlogB">
              <span className="miniDot sprout"/>
              <div className="miniLines"><i/><i/></div>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

const HeroCoverMedia=memo(function HeroCoverMedia({cover,mode}:{cover:HeroCover,mode:"cover"|"contain"}){
  const key=coverCacheKey(cover);
  const syncUrl=getSyncCoverDisplayUrl(cover);
  const [resolved,setResolved]=useState<{key:string,url:string,ready:boolean}>(()=>({
    key,
    url:syncUrl,
    ready:Boolean(syncUrl),
  }));

  useEffect(()=>{
    const immediate=getSyncCoverDisplayUrl(cover);
    if(immediate){
      setResolved({key,url:immediate,ready:true});
      return;
    }
    let active=true;
    setResolved(curr=>curr.key===key?curr:{key,url:"",ready:false});
    loadCoverImageUrl(cover).then(url=>{
      if(!active)return;
      setResolved({key,url,ready:true});
    });
    return ()=>{active=false;};
  },[key,cover]);

  const activeUrl=resolved.key===key?resolved.url:syncUrl;
  const isReady=resolved.key===key?resolved.ready:Boolean(syncUrl);

  return (
    <>
      {mode==="contain"&&cover.placeholder&&(
        <img
          className="heroImgBackdrop"
          src={cover.placeholder}
          alt=""
          aria-hidden="true"
          decoding="async"
        />
      )}
      {!isReady&&cover.placeholder&&(
        <img
          className="heroImgPlaceholder"
          src={cover.placeholder}
          alt=""
          aria-hidden="true"
          decoding="async"
        />
      )}
      {!isReady&&!cover.placeholder&&<div className="heroImgSkeleton" aria-hidden="true"/>}
      {activeUrl&&(
        <img
          className={"heroImgMain"+(isReady?" isReady":" isLoading")}
          src={activeUrl}
          width={cover.width}
          height={cover.height}
          alt={cover.name||"主卡片自定义图片"}
          decoding="async"
          fetchPriority="high"
          onLoad={()=>setResolved(curr=>curr.key===key?{...curr,ready:true}:curr)}
          onError={e=>{
            const el=e.currentTarget;
            const cur=el.getAttribute("src")||"";
            const tried=el.dataset.tried||"";
            const chain=[cover.edgeSrc,cover.edgeFallbackSrc,cover.fallbackSrc,cover.src].filter((u):u is string=>Boolean(u));
            const next=chain.find(u=>u!==cur&&!tried.includes(u));
            if(next){
              el.dataset.tried=tried+"|"+cur;
              el.src=next;
            }
          }}
        />
      )}
    </>
  );
});

function PdfPreview({url,name}:{url:string,name:string}){
  const frame=useRef<HTMLIFrameElement>(null);
  const [attempt,setAttempt]=useState(0);
  const [state,setState]=useState<"loading"|"slow"|"ready">("loading");
  useLayoutEffect(()=>{
    const timer=window.setTimeout(()=>setState("slow"),15000);
    const onMessage=(event:MessageEvent)=>{
      if(event.origin!==location.origin||event.source!==frame.current?.contentWindow||event.data!=="wuyan-pdf-displayed")return;
      clearTimeout(timer);
      setState("ready");
    };
    window.addEventListener("message",onMessage);
    return ()=>{
      clearTimeout(timer);
      window.removeEventListener("message",onMessage);
    };
  },[attempt]);
  return <>
    <iframe key={attempt} ref={frame} className="previewFrame" src={"./reader.html?v=aurora1#blob="+encodeURIComponent(url)} title={"预览 "+name}/>
    {state!=="ready"&&<div className="previewFallback readerStatus" role="status">
      <strong>{state==="slow"?"阅读器打开较慢":"文件已接收，正在打开 PDF…"}</strong>
      {state==="slow"&&<>
        <small>可以重新打开阅读器，或点击「下载原文件」在手机或电脑上查看。</small>
        <button className="btn" onClick={()=>{setState("loading");setAttempt(n=>n+1)}}>重新打开阅读器</button>
      </>}
    </div>}
  </>;
}

export default function Home({ready,authMode="",hasSavedVault=false,restoring=false,onLogin}:{ready:boolean,authMode?:"worker"|"pat"|"",hasSavedVault?:boolean,restoring?:boolean,onLogin:()=>void}){
  const [section,setSection]=useState<Section>("files"),[files,setFiles]=useState<Entry[]>([]),[notes,setNotes]=useState<Entry[]>([]);
  const [category,setCat]=useState(""),[q,setQ]=useState(""),[sort,setSort]=useState("date"),[visFilter,setVisFilter]=useState<VisFilter>("all");
  const [busy,setBusy]=useState(false),[loaded,setLoaded]=useState(false),[loadError,setLoadError]=useState("");
  const [directAvailable,setDirectAvailable]=useState(false),[testRunning,setTestRunning]=useState(false),[routeMessage,setRouteMessage]=useState("");
  const [uploadTransfer,setUploadTransfer]=useState<TransferProgress|null>(null);
  const [taskTransfer,setTaskTransfer]=useState<TransferProgress|null>(null),[notice,setNotice]=useState(""),[drag,setDrag]=useState(false);
  const [downloadingId,setDownloadingId]=useState("");
  const [removeList,setRemoveList]=useState<Entry[]|null>(null),[note,setNote]=useState<Note|null>(null),[batchLinks,setBatchLinks]=useState<ShareLinkItem[]|null>(null),[preview,setPreview]=useState<FilePreviewState|null>(null);
  const [imageFull,setImageFull]=useState(false),[imageZoom,setImageZoom]=useState(0);
  const [quotaOpen,setQuotaOpen]=useState(false),[quotaData,setQuotaData]=useState<R2UsageReport|null>(null),[quotaLoading,setQuotaLoading]=useState(false),[quotaError,setQuotaError]=useState(""),[cleaningUploads,setCleaningUploads]=useState(false),[cleaningKey,setCleaningKey]=useState(""),[incompleteOpen,setIncompleteOpen]=useState(false);
  const [dropManagerOpen,setDropManagerOpen]=useState(false),[drops,setDrops]=useState<DropRecord[]>([]),[dropsLoading,setDropsLoading]=useState(false),[dropCreating,setDropCreating]=useState(false),[dropRevokingId,setDropRevokingId]=useState("");
  const [dropTitle,setDropTitle]=useState(""),[dropNote,setDropNote]=useState(""),[dropFolderId,setDropFolderId]=useState(""),[dropHours,setDropHours]=useState(72),[dropMaxFiles,setDropMaxFiles]=useState(0),[dropMaxMb,setDropMaxMb]=useState(640000),[dropError,setDropError]=useState("");
  const previewAbort=useRef<AbortController|null>(null);
  const previewSeq=useRef(0),previewUrlRef=useRef("");
  const [editing,setEditing]=useState(false),[saving,setSaving]=useState(false),[batchBusy,setBatchBusy]=useState(false),[togglingId,setTogglingId]=useState("");
  const picker=useRef<HTMLInputElement>(null),catPickers=useRef<Record<string,HTMLInputElement|null>>({}),coverPicker=useRef<HTMLInputElement>(null),list=useRef<HTMLElement>(null),lock=useRef(false),seq=useRef(0),modal=useRef<HTMLDialogElement>(null);
  const [catDrag,setCatDrag]=useState("");
  const [folders,setFolders]=useState<Folder[]>([]),[noteFolders,setNoteFolders]=useState<Folder[]>([]),[folderId,setFolderId]=useState(""),[selected,setSelected]=useState<string[]>([]),[folderAction,setFolderAction]=useState<FolderAction|null>(null);
  const [objectStorage,setObjectStorage]=useState(false);
  const [repoDiskBytes,setRepoDiskBytes]=useState(0);
  const [covers,setCovers]=useState<Record<Section,HeroCover|null>>(()=>readCachedCovers(resolvePublicAssetUrls)),[coverDrag,setCoverDrag]=useState(false),[coverBusy,setCoverBusy]=useState(false);
  const [sortOpen,setSortOpen]=useState(false);
  const {theme,snowOn,setPreset,setMode,toggleAuroraMotion,toggleSnow}=useAuroraEnvironment();
  const sortRef=useRef<HTMLDivElement>(null);
  const lastClickedId=useRef<string>("");
  const [routeNoteId,setRouteNoteId]=useState("");

  useEffect(()=>{
    if(!sortOpen)return;
    const onDown=(e:globalThis.MouseEvent)=>{if(sortRef.current&&!sortRef.current.contains(e.target as Node))setSortOpen(false)};
    const onKey=(e:KeyboardEvent)=>{if(e.key==="Escape")setSortOpen(false)};
    document.addEventListener("mousedown",onDown);
    document.addEventListener("keydown",onKey);
    return ()=>{document.removeEventListener("mousedown",onDown);document.removeEventListener("keydown",onKey)};
  },[sortOpen]);

  // A refresh started before or during a cover edit must not replace that edit.
  const coverRevision=useRef(0);
  function markCoverBusy(value:boolean){
    coverRevision.current++;
    setCoverBusy(value);
  }
  const syncCoversFromPublic=useCallback((pubCovers:{files?:Partial<HeroCover>|null,notes?:Partial<HeroCover>|null}|undefined)=>{
    if(!pubCovers)return;
    setCovers(current=>{
      function resolve(slot:Section){
        const next=normalizeCoverMeta(pubCovers?.[slot],resolvePublicAssetUrls);
        const previous=current[slot];
        if(
          previous&&next&&
          previous.path===next.path&&
          previous.updatedAt===next.updatedAt&&
          previous.fit===next.fit&&
          previous.pos===next.pos&&
          previous.placeholder===next.placeholder
        )return previous;
        return next;
      }
      const nextCovers={files:resolve("files"),notes:resolve("notes")};
      writeCachedCovers(nextCovers);
      return nextCovers;
    });
  },[]);

  useEffect(()=>{
    const revision=coverRevision.current;
    let active=true;
    readFastCoverCatalog()
      .then(pubCovers=>{
        if(!active||revision!==coverRevision.current||coverRevision.current%2!==0)return;
        syncCoversFromPublic(pubCovers);
      })
      .catch(()=>{});
    return ()=>{active=false;};
  },[syncCoversFromPublic]);

  const cover=covers[section];
  const otherCover=covers[section==="files"?"notes":"files"];

  useEffect(()=>{
    if(!otherCover)return;
    const win=window as Window & {requestIdleCallback?:(cb:()=>void,opts?:{timeout:number})=>number;cancelIdleCallback?:(id:number)=>void};
    if(typeof win.requestIdleCallback==="function"){
      const id=win.requestIdleCallback(()=>prefetchCoverImage(otherCover),{timeout:1500});
      return ()=>win.cancelIdleCallback?.(id);
    }
    const timer=window.setTimeout(()=>prefetchCoverImage(otherCover),320);
    return ()=>window.clearTimeout(timer);
  },[otherCover]);

  async function applyCoverFile(file:File|undefined){
    if(!ready){onLogin();return;}
    if(!file||coverBusy)return;
    const slot=section;
    const prevCover=covers[slot];
    markCoverBusy(true);
    try{
      const prepared=await prepareHeroCover(file);
      // Show optimistic preview right away while syncing to GitHub
      setCovers(curr=>({...curr,[slot]:prepared}));
      const meta=await saveCloudCover(slot,prepared);
      const synced=normalizeCoverMeta(meta,resolvePublicAssetUrls);
      if(synced) void primeCoverCache(synced,prepared.bytes,prepared.mime);
      // Keep data URL displayed in current session for instant rendering while storing synced cloud path
      setCovers(curr=>{
        const nextCovers={...curr,[slot]:synced?{...synced,src:prepared.src,fallbackSrc:synced.src}:prepared};
        writeCachedCovers({...nextCovers,[slot]:synced||prevCover});
        return nextCovers;
      });
      const mode=resolveCoverMode(prepared);
      const label=slot==="files"?"文件仓库":"个人博客";
      setNotice(mode==="contain"?`已将${label}封面同步至云端（自动完整自适应展示）`:`已将${label}封面同步至云端，所有设备均可看到`);
    }catch(err){
      setCovers(curr=>({...curr,[slot]:prevCover}));
      setNotice((err as Error).message||"封面同步云端失败");
    }finally{
      markCoverBusy(false);
    }
  }

  async function cycleCoverFit(){
    if(!ready){onLogin();return;}
    const current=covers[section];
    if(!current||coverBusy)return;
    const slot=section;
    const order:CoverFit[]=["auto","cover","contain"];
    const nextFit=order[(order.indexOf(current.fit)+1)%order.length];
    const next={...current,fit:nextFit};
    setCovers(curr=>({...curr,[slot]:next}));
    markCoverBusy(true);
    try{
      const saved=await updateCloudCoverMeta(slot,{fit:nextFit});
      const synced=normalizeCoverMeta(saved,resolvePublicAssetUrls);
      setCovers(curr=>{
        const merged={...curr,[slot]:synced?{...synced,src:current.src.startsWith("data:")?current.src:synced.src}:next};
        writeCachedCovers({...merged,[slot]:synced||next});
        return merged;
      });
      setNotice(`已同步显示模式：${fitLabels[nextFit]}`);
    }catch(err){
      setCovers(curr=>({...curr,[slot]:current}));
      setNotice((err as Error).message);
    }finally{
      markCoverBusy(false);
    }
  }

  async function cycleCoverPos(){
    if(!ready){onLogin();return;}
    const current=covers[section];
    if(!current||coverBusy)return;
    const slot=section;
    const order:CoverPos[]=["center","top","bottom"];
    const nextPos=order[(order.indexOf(current.pos)+1)%order.length];
    const next={...current,pos:nextPos};
    setCovers(curr=>({...curr,[slot]:next}));
    markCoverBusy(true);
    try{
      const saved=await updateCloudCoverMeta(slot,{pos:nextPos});
      const synced=normalizeCoverMeta(saved,resolvePublicAssetUrls);
      setCovers(curr=>{
        const merged={...curr,[slot]:synced?{...synced,src:current.src.startsWith("data:")?current.src:synced.src}:next};
        writeCachedCovers({...merged,[slot]:synced||next});
        return merged;
      });
      setNotice(`已同步裁切对齐：${posLabels[nextPos]}`);
    }catch(err){
      setCovers(curr=>({...curr,[slot]:current}));
      setNotice((err as Error).message);
    }finally{
      markCoverBusy(false);
    }
  }

  async function resetCover(){
    if(!ready){onLogin();return;}
    if(coverBusy)return;
    const slot=section;
    const prevCover=covers[slot];
    setCovers(curr=>{
      const nextCovers={...curr,[slot]:null};
      writeCachedCovers(nextCovers);
      return nextCovers;
    });
    markCoverBusy(true);
    try{
      await clearCloudCover(slot);
      setNotice(`已清除云端${slot==="files"?"文件仓库":"个人博客"}封面，恢复默认玻璃视觉`);
    }catch(err){
      setCovers(curr=>{
        const nextCovers={...curr,[slot]:prevCover};
        writeCachedCovers(nextCovers);
        return nextCovers;
      });
      setNotice((err as Error).message);
    }finally{
      markCoverBusy(false);
    }
  }

  function handleCoverDrop(e:DragEvent<HTMLDivElement>){
    e.preventDefault();
    e.stopPropagation();
    setCoverDrag(false);
    if(!ready){onLogin();return;}
    const file=Array.from(e.dataTransfer.files).find(f=>f.type.startsWith("image/"));
    if(file)applyCoverFile(file);
    else setNotice("请拖入图片文件（PNG、JPG、WebP、GIF 或 SVG）");
  }

  async function copyOrPromptLink(link:string,label:string){
    try{
      if(navigator.clipboard?.writeText){
        await navigator.clipboard.writeText(link);
        setNotice(label+"已复制到剪贴板");
        return;
      }
    }catch{
      // Fallback below
    }
    prompt("复制"+label,link);
  }

  const revokePreviewUrl=()=>{
    previewAbort.current?.abort();
    previewAbort.current=null;
    if(previewUrlRef.current){
      URL.revokeObjectURL(previewUrlRef.current);
      previewUrlRef.current="";
    }
  };

  useEffect(()=>()=>revokePreviewUrl(),[]);

  async function openFilePreview(item:Entry){
    const token=++previewSeq.current;
    const kind=previewKindFor(item.name) as PreviewKind;
    revokePreviewUrl();
    setImageFull(false);
    setImageZoom(0);
    setNote(null);
    setRemoveList(null);
    setBatchLinks(null);
    setDropManagerOpen(false);
    setQuotaOpen(false);
    if(item.size>limitForPreview){
      setPreview({item,kind:"unsupported",loading:false});
      return;
    }
    if(kind==="unsupported"){
      setPreview({item,kind,loading:false});
      return;
    }
    setPreview({
      item,
      kind,
      loading:true,
      transfer:{
        direction:"preview",
        label:"正在加载预览",
        phase:"正在连接云端",
        percent:item.size>0?0:null,
        loadedBytes:0,
        totalBytes:item.size||0,
      },
    });
    const controller=new AbortController();
    previewAbort.current=controller;
    try{
      const blob=await fetchFileBlob(item,ready,(p:TransferProgress)=>{
        if(token!==previewSeq.current)return;
        setPreview(curr=>curr&&curr.loading?{...curr,transfer:{...p,direction:"preview",label:"正在加载预览"}}:curr);
      },controller.signal);
      if(token!==previewSeq.current)return;
      if(kind==="text"){
        const maxChars=400000;
        const rawText=await blob.text();
        if(token!==previewSeq.current)return;
        const truncated=rawText.length>maxChars;
        setPreview({
          item,
          kind,
          loading:false,
          text:truncated?rawText.slice(0,maxChars):rawText,
          truncated,
          blob,
        });
      }else{
        const url=URL.createObjectURL(blob);
        previewUrlRef.current=url;
        setPreview({item,kind,loading:false,url,blob});
      }
    }catch(err){
      if(controller.signal.aborted||token!==previewSeq.current)return;
      setPreview({item,kind,loading:false,error:(err as Error).message||"文件加载失败"});
    }finally{
      if(previewAbort.current===controller)previewAbort.current=null;
    }
  }

  function mediaPreviewFailed(url:string){
    setPreview(curr=>curr?.url===url?{...curr,error:"浏览器无法显示此文件。可重试或下载原文件查看。"}:curr);
  }

  const openNote=useCallback(async(id:string)=>{
    try{
      const n=ready
        ? await request<Note>("notes/"+id)
        : await readPublicNote(id);
      setEditing(false);
      setBatchLinks(null);
      setRemoveList(null);
      setDropManagerOpen(false);
      setNote(n);
    }catch(err){
      setNotice((err as Error).message);
    }
  },[ready]);

  const directoryRevision=useRef(0);
  const reload=useCallback(async(kind:Section)=>{
    const directoryVersion=directoryRevision.current;
    const revision=coverRevision.current;
    const canSyncCover=()=>revision===coverRevision.current&&revision%2===0;
    const token=++seq.current;setLoadError("");setLoaded(false);
    try{
      if(!ready){
        const pub=await readPublicCatalog();
        if(token!==seq.current)return;
        setFiles(pub.files);
        setNotes(pub.notes);
        setFolders(pub.folders.sort((a:Folder,b:Folder)=>a.name.localeCompare(b.name,"zh")));
        setNoteFolders(pub.noteFolders.sort((a:Folder,b:Folder)=>a.name.localeCompare(b.name,"zh")));
        if(canSyncCover())syncCoversFromPublic(pub.covers);
        setObjectStorage(false);setRepoDiskBytes(0);
        setLoaded(true);
        return;
      }
      const [vault,ownerCovers]=await Promise.all([
        readVaultData(),
        readOwnerCoverCatalog().catch(async()=>{
          if(revision!==0)return null;
          return (await readPublicCatalog().catch(()=>null))?.covers;
        }),
      ]);
      if(token!==seq.current)return;
      if(directoryVersion!==directoryRevision.current){void reload(kind);return;}
      setFiles(vault.files.map((f:Entry)=>({...f,folderId:f.folderId??"",isPublic:Boolean(f.isPublic)})));
      setNotes(vault.notes.map((n:Entry)=>({...n,folderId:n.folderId??"",isPublic:Boolean(n.isPublic)})));
      setFolders(vault.folders.sort((a:Folder,b:Folder)=>a.name.localeCompare(b.name,"zh")));
      setNoteFolders(vault.noteFolders.sort((a:Folder,b:Folder)=>a.name.localeCompare(b.name,"zh")));
      if(ownerCovers&&canSyncCover())syncCoversFromPublic(ownerCovers);
      setDirectAvailable(vault.directUploads);setObjectStorage(vault.objectStorage);setRepoDiskBytes(vault.repoDiskBytes);
      setLoaded(true);
    }catch(err){if(token===seq.current)setLoadError((err as Error).message)}
  },[ready,syncCoversFromPublic]);

  useEffect(()=>{
    if(!routeNoteId||!loaded||section!=="notes")return;
    const targetId=routeNoteId;
    setRouteNoteId("");
    const found=notes.find(n=>n.id===targetId);
    if(found)openNote(found.id);
    else if(ready)openNote(targetId);
    else setNotice("该笔记不存在或未设为公开，登录后可查看私密笔记。");
  },[routeNoteId,loaded,section,notes,ready,openNote]);

  const directoryScroll=useRef<number|null>(null);
  const listingTitle=useRef<HTMLHeadingElement>(null);
  const readRoute=useCallback(()=>{
    const [hash,query]=location.hash.split("?");
    const view=new URLSearchParams(query).get("view");
    setVisFilter(ready&&(view==="private"||view==="public")?view:"all");
    if(hash.startsWith("#folder/")){
      setSection("files");setFolderId(hash.slice(8));setRouteNoteId("");
    }else if(hash.startsWith("#blog-folder/")){
      setSection("notes");setFolderId(hash.slice(13));setRouteNoteId("");
    }else if(hash.startsWith("#note/")){
      setSection("notes");setFolderId("");setRouteNoteId(hash.slice(6));
    }else if(hash==="#blog"){
      setSection("notes");setFolderId("");setRouteNoteId("");
    }else{
      setSection("files");setFolderId("");setRouteNoteId("");
    }
    setSelected([]);lastClickedId.current="";setFolderAction(null);setQ("");setCat("");previewSeq.current++;revokePreviewUrl();setImageFull(false);setImageZoom(0);setPreview(null);setNote(null);setRemoveList(null);setBatchLinks(null);setDropManagerOpen(false);setQuotaOpen(false);
  },[ready]);

  useEffect(()=>{
    readRoute();
    window.addEventListener("hashchange",readRoute);
    return ()=>window.removeEventListener("hashchange",readRoute);
  },[readRoute]);

  function openDirectory(event:MouseEvent<HTMLAnchorElement>){
    if(event.defaultPrevented||event.button!==0||event.ctrlKey||event.metaKey||event.shiftKey||event.altKey)return;
    event.preventDefault();
    const hash=event.currentTarget.hash;
    if(hash===location.hash)return;
    directoryScroll.current=window.scrollY;
    window.history.pushState(window.history.state,"",hash);
    readRoute();
  }

  useLayoutEffect(()=>{
    const previousY=directoryScroll.current;
    if(previousY===null||!list.current)return;
    directoryScroll.current=null;
    const listTop=window.scrollY+list.current.getBoundingClientRect().top;
    listingTitle.current?.focus({preventScroll:true});
    window.scrollTo({top:Math.min(previousY,Math.max(0,listTop-16)),behavior:"instant"});
  },[folderId]);

  useEffect(()=>{
    reload(section);
    const onVisible=()=>{if(document.visibilityState==="visible")reload(section)};
    document.addEventListener("visibilitychange",onVisible);
    return ()=>document.removeEventListener("visibilitychange",onVisible);
  },[section,reload]);

  useEffect(()=>{if(!notice)return;const t=setTimeout(()=>setNotice(""),6500);return()=>clearTimeout(t)},[notice]);

  const modalOpen=Boolean(note||removeList||batchLinks||preview||dropManagerOpen||quotaOpen);
  useEffect(()=>{
    if(modalOpen&&!modal.current?.open)modal.current?.showModal();
    else if(!modalOpen)modal.current?.close();
  },[modalOpen]);

  const closeModal=()=>{previewSeq.current++;revokePreviewUrl();setImageFull(false);setImageZoom(0);setPreview(null);setNote(null);setRemoveList(null);setBatchLinks(null);setDropManagerOpen(false);setQuotaOpen(false)};

  async function loadR2Usage(fresh=false){
    setQuotaLoading(true);
    setQuotaError("");
    try{
      const data=await readR2Usage(fresh);
      setQuotaData(data);
    }catch(err){
      setQuotaError((err as Error).message||"读取 R2 额度失败");
    }finally{
      setQuotaLoading(false);
    }
  }

  async function handleAbortIncompleteUploads(opts:{force?:boolean,key?:string}={}){
    if(cleaningUploads)return;
    if(busy){
      setQuotaError("当前正在上传文件，请等上传完成后再清理未完成分片。");
      return;
    }
    setCleaningUploads(true);
    setCleaningKey(opts.key||"");
    setQuotaError("");
    try{
      const res=await abortIncompleteUploads(opts);
      if(res?.report) setQuotaData(res.report);
      if(!res?.ok){
        setQuotaError(res?.error||"清理未完成分片失败，请稍后重试。");
        return;
      }
      if(res.aborted>0){
        if((res.remaining??0)===0) setIncompleteOpen(false);
        setNotice(`已清理 ${res.aborted} 个未完成分片${res.skippedRecent>0?`（已跳过 ${res.skippedRecent} 个 1 分钟内刚发起的上传）`:""}`);
      }else if(res.skippedRecent>0){
        setNotice(`跳过 ${res.skippedRecent} 个 1 分钟内刚发起的上传（防止误清正在上传的文件）`);
      }else{
        setIncompleteOpen(false);
        setNotice("桶内当前已无未完成的分片上传");
      }
    }catch(err){
      setQuotaError((err as Error).message||"清理未完成分片失败");
    }finally{
      setCleaningUploads(false);
      setCleaningKey("");
    }
  }

  function formatRelativeAge(iso:string){
    const ts=Date.parse(iso||"");
    if(!Number.isFinite(ts))return "";
    const sec=Math.max(0,Math.floor((Date.now()-ts)/1000));
    if(sec<60)return "刚刚";
    if(sec<3600)return `${Math.floor(sec/60)} 分钟前`;
    if(sec<86400)return `${Math.floor(sec/3600)} 小时前`;
    return `${Math.floor(sec/86400)} 天前`;
  }

  function openQuotaModal(){
    if(!ready){onLogin();return;}
    previewSeq.current++;
    revokePreviewUrl();
    setImageFull(false);
    setImageZoom(0);
    setPreview(null);
    setNote(null);
    setRemoveList(null);
    setBatchLinks(null);
    setDropManagerOpen(false);
    setQuotaOpen(true);
    void loadR2Usage(false);
  }

  async function refreshDrops(){
    if(authMode!=="worker")return;
    setDropsLoading(true);
    setDropError("");
    try{
      const items=await listDrops();
      setDrops(items);
    }catch(err){
      setDropError((err as Error).message||"读取收件链接列表失败");
    }finally{
      setDropsLoading(false);
    }
  }

  function openDropManager(){
    if(!ready){onLogin();return;}
    previewSeq.current++;
    revokePreviewUrl();
    setImageFull(false);
    setImageZoom(0);
    setPreview(null);
    setNote(null);
    setRemoveList(null);
    setBatchLinks(null);
    setQuotaOpen(false);
    const currentFolder=section==="files"?folders.find(f=>f.id===folderId):undefined;
    setDropFolderId(currentFolder?currentFolder.id:"");
    setDropTitle("文件收集箱");
    setDropNote("");
    setDropError("");
    setDropManagerOpen(true);
    if(authMode==="worker"){
      refreshDrops();
    }
  }

  async function handleCreateDrop(e:FormEvent){
    e.preventDefault();
    if(dropCreating||authMode!=="worker")return;
    setDropCreating(true);
    setDropError("");
    try{
      const targetFolder=folders.find(f=>f.id===dropFolderId);
      const created=await createDrop({
        title:dropTitle.trim()||"文件收集箱",
        note:dropNote.trim(),
        folderId:targetFolder?targetFolder.id:"",
        folderName:targetFolder?targetFolder.name:"仓库根目录",
        expiresInHours:dropHours,
        maxFiles:dropMaxFiles,
        maxFileMb:dropMaxMb,
      });
      setDrops(curr=>[created,...curr.filter(d=>d.id!==created.id)]);
      setDropNote("");
      const shareUrl=created.shareUrl;
      await copyOrPromptLink(shareUrl,"仅上传收件链接");
    }catch(err){
      setDropError((err as Error).message||"生成收件链接失败");
    }finally{
      setDropCreating(false);
    }
  }

  async function handleRevokeDrop(d:DropRecord){
    if(dropRevokingId)return;
    if(!confirm(`确认撤销「${d.title}」的收件链接？撤销后该链接将立即失效，无法继续上传（已收到的文件会保留在你的仓库里）。`))return;
    setDropRevokingId(d.id);
    setDropError("");
    try{
      await revokeDrop(d.id);
      setDrops(curr=>curr.filter(item=>item.id!==d.id));
      setNotice(`已撤销「${d.title}」的收件链接`);
    }catch(err){
      setDropError((err as Error).message||"撤销失败");
    }finally{
      setDropRevokingId("");
    }
  }

  async function upload(all:File[]){
    if(!ready){onLogin();return;}
    if(lock.current||!all.length)return;
    lock.current=true;setBusy(true);
    const started=performance.now();
    const totalBytes=all.reduce((s,f)=>s+Math.max(0,f.size),0);
    setUploadTransfer({
      direction:"upload",
      label:all.length===1?"正在上传 "+all[0].name:`正在上传 ${all.length} 个文件`,
      phase:"准备传输",
      percent:totalBytes>0?0:null,
      loadedBytes:0,
      totalBytes,
      doneCount:0,
      totalCount:all.length,
    });
    try{
      const {saved,failed}=await uploadFiles(all,folderId,(p:TransferProgress|string)=>setUploadTransfer(toTransferProgress(p,"upload")),(entries:Entry[])=>{
        directoryRevision.current++;
        const addedIds=new Set(entries.map(item=>item.id));
        setFiles(current=>[...current.filter(item=>!addedIds.has(item.id)),...entries]);
      });
      setNotice("已上传 "+saved+" 个文件（默认私密）"+(failed.length?"；上传失败："+failed.join("、"):" · "+transferSummary(totalBytes,started)));
    }catch(err){
      setNotice("保存文件目录失败："+(err as Error).message);
    }finally{
      setUploadTransfer(null);setBusy(false);lock.current=false;
    }
  }

  async function handleDownloadFile(item:Entry){
    if(downloadingId||batchBusy)return;
    const started=performance.now();
    setDownloadingId(item.id);
    setTaskTransfer({
      direction:"download",
      label:"正在下载 "+item.name,
      phase:"正在连接云端",
      percent:item.size>0?0:null,
      loadedBytes:0,
      totalBytes:item.size||0,
    });
    try{
      const res=await download(item,ready,(p:TransferProgress)=>setTaskTransfer({
        ...p,
        direction:"download",
        label:"正在下载 "+item.name,
      }));
      if(res?.cancelled)return;
      if(res?.nativeStream){
        setNotice(`已交由浏览器流式下载「${item.name}」`);
      }else{
        setNotice(`已下载「${item.name}」 · ${transferSummary(item.size,started)}`);
      }
    }catch(err){
      setNotice((err as Error).message||"下载失败");
    }finally{
      setTaskTransfer(null);
      setDownloadingId("");
    }
  }

  function triggerCategoryUpload(catName:string){
    if(!ready){onLogin();return;}
    if(busy)return;
    catPickers.current[catName]?.click();
  }

  function handleCategoryUploadFiles(catName:string,picked:File[]){
    if(!picked.length)return;
    if(category&&category!==catName)setCat(catName);
    list.current?.scrollIntoView({behavior:"smooth",block:"start"});
    void upload(picked);
  }

  async function handleCategoryDownload(catName:string,catEntries:Entry[]){
    if(!catEntries.length||batchBusy||downloadingId)return;
    if(catEntries.length===1){
      list.current?.scrollIntoView({behavior:"smooth",block:"start"});
      await handleDownloadFile(catEntries[0]);
      return;
    }
    if(!confirm(`确认批量下载「${catName}」分类下的 ${catEntries.length} 个文件？`))return;
    list.current?.scrollIntoView({behavior:"smooth",block:"start"});
    setBatchBusy(true);
    try{
      const failed=await downloadBatch("files",catEntries,ready,(p:TransferProgress|string)=>setTaskTransfer(toTransferProgress(p,"download")));
      setTaskTransfer(null);
      setNotice(
        failed.length
          ? `部分下载失败：${failed.join("、")}`
          : `已下载「${catName}」分类下的 ${catEntries.length} 个文件`
      );
    }catch(err){
      setTaskTransfer(null);
      setNotice((err as Error).message||"批量下载失败");
    }finally{
      setBatchBusy(false);
    }
  }

  async function saveNote(){
    if(!note||saving)return;
    setSaving(true);
    try{
      const savedNote=await request<Entry>("notes"+(note.id?"/"+note.id:""),body(note.id?"PUT":"POST",{name:note.name.trim(),text:note.text,folderId:note.id?note.folderId:folderId}));
      directoryRevision.current++;
      setNotes(current=>[...current.filter(item=>item.id!==savedNote.id),savedNote]);
      setNote(null);
      setNotice(note.id?"笔记已保存":"笔记已创建（默认私密）");
    }catch(err){setNotice((err as Error).message)}
    finally{setSaving(false)}
  }

  async function confirmRemove(){
    if(!removeList?.length||saving)return;
    setSaving(true);
    const targets=[...removeList];
    try{
      const res=await deleteItemsBatch(section,targets,msg=>setTaskTransfer(toTransferProgress(msg,"task")));
      directoryRevision.current++;
      const removed=new Set(targets.map(item=>item.id));
      const update=section==="files"?setFiles:setNotes;
      update(current=>current.filter(item=>!removed.has(item.id)));
      setTaskTransfer(null);
      setRemoveList(null);
      setSelected(curr=>curr.filter(id=>!targets.some(t=>t.id===id)));
      const unit=section==="files"?"个文件":"篇笔记";
      setNotice(
        res.unpublished>0
          ? `已删除 ${res.deleted} ${unit}，并撤回 ${res.unpublished} 项公开访问`
          : `已删除 ${res.deleted} ${unit}`
      );
    }catch(err){
      setTaskTransfer(null);
      setNotice((err as Error).message);
      await reload(section);
    }finally{setSaving(false)}
  }

  async function handleToggleVisibility(item:Entry){
    if(!ready){onLogin();return;}
    if(togglingId||batchBusy)return;
    const makePublic=!item.isPublic;
    const kindLabel=section==="files"?"文件":"笔记";
    const msg=makePublic
      ? `将${kindLabel}「${item.name}」设为公开？未登录访客也能在网站上看到并访问它。`
      : `将${kindLabel}「${item.name}」改回私密？未登录访客将无法再在网站上看到它。`;
    if(!confirm(msg))return;

    setTogglingId(item.id);
    try{
      await setVisibility(section,item,makePublic);
      setNotice(makePublic?`已将「${item.name}」设为公开`:`已将「${item.name}」改回私密`);
      if(note?.id===item.id)setNote(curr=>curr?{...curr,isPublic:makePublic}:curr);
      if(preview?.item.id===item.id)setPreview(curr=>curr?{...curr,item:{...curr.item,isPublic:makePublic}}:curr);
      await reload(section);
    }catch(err){
      setNotice((err as Error).message);
    }finally{
      setTogglingId("");
    }
  }

  async function handleShareItem(item:Entry){
    if(item.isPublic){
      const link=getPublicUrl(section,item);
      await copyOrPromptLink(link,"公开链接");
      return;
    }
    if(!ready){onLogin();return;}
    if(togglingId||batchBusy)return;
    if(!confirm(`「${item.name}」当前为私密，是否将其设为公开并复制公开链接？`))return;
    setTogglingId(item.id);
    try{
      const link=await setVisibility(section,item,true);
      await reload(section);
      await copyOrPromptLink(link,"公开链接");
    }catch(err){
      setNotice((err as Error).message);
    }finally{
      setTogglingId("");
    }
  }

  const cloud=section==="files",items=cloud?files:notes;
  const activeFolders=cloud?folders:noteFolders;
  const activeFolder=activeFolders.find(f=>f.id===folderId);
  const globalSearch=!folderId&&Boolean((cloud&&category)||q.trim());
  const filteredItems=items.filter(x=>!ready||visFilter==="all"||(visFilter==="public"?Boolean(x.isPublic):!x.isPublic));
  const folderCounts=new Map<string,number>();
  for(const item of filteredItems){
    if(item.folderId)folderCounts.set(item.folderId,(folderCounts.get(item.folderId)||0)+1);
  }
  const occupiedFolders=new Set(items.map(x=>x.folderId));
  const visibleFolders=!folderId&&!(cloud&&category)
    ? activeFolders.filter(f=>f.name.toLocaleLowerCase().includes(q.trim().toLocaleLowerCase())&&(
        visFilter==="all"||folderCounts.has(f.id)||(visFilter==="private"&&!occupiedFolders.has(f.id))))
    : [];
  const shown=filteredItems
    .filter(x=>globalSearch||(x.folderId||"")===folderId)
    .filter(x=>(!cloud||!category||typeOf(x.name).name===category)&&x.name.toLocaleLowerCase().includes(q.trim().toLocaleLowerCase()))
    .sort((a,b)=>sort==="name"?a.name.localeCompare(b.name,"zh"):sort==="size"?b.size-a.size:b.date.localeCompare(a.date));

  const unitLabel=cloud?"个文件":"篇笔记";
  let listingCount=String(shown.length);
  if(visibleFolders.length){
    listingCount=!globalSearch
      ? `${visibleFolders.length} 个文件夹，共 ${filteredItems.length} ${unitLabel}`
      : `${visibleFolders.length} 个文件夹，${shown.length} ${unitLabel}`;
  }
  const foldersOnly=loaded&&!loadError&&visibleFolders.length>0&&shown.length===0;
  const selectedEntries=shown.filter(x=>selected.includes(x.id));
  const selectedShown=selectedEntries.map(x=>x.id);
  const selectedPrivateCount=selectedEntries.filter(x=>!x.isPublic).length;
  const selectedPublicCount=selectedEntries.filter(x=>x.isPublic).length;
  const needle=q.trim().toLocaleLowerCase();
  const scopedItems=items
    .filter(x=>!folderId||(x.folderId||"")===folderId)
    .filter(x=>(!cloud||!category||typeOf(x.name).name===category)&&(!needle||x.name.toLocaleLowerCase().includes(needle)));
  const totalCount=scopedItems.length;
  const publicCount=scopedItems.filter(x=>x.isPublic).length;
  const privateCount=totalCount-publicCount;
  const imageStageOpen=Boolean(imageFull&&preview&&preview.kind==="image"&&preview.url&&!preview.loading&&!preview.error);

  function toggleRowSelect(id:string,checked:boolean,shiftKey:boolean){
    if(shiftKey&&lastClickedId.current){
      const from=shown.findIndex(x=>x.id===lastClickedId.current);
      const to=shown.findIndex(x=>x.id===id);
      if(from!==-1&&to!==-1){
        const [start,end]=from<to?[from,to]:[to,from];
        const rangeIds=shown.slice(start,end+1).map(x=>x.id);
        setSelected(curr=>{
          const set=new Set(curr);
          for(const rid of rangeIds){
            if(checked)set.add(rid);
            else set.delete(rid);
          }
          return Array.from(set);
        });
        lastClickedId.current=id;
        return;
      }
    }
    setSelected(curr=>checked?(curr.includes(id)?curr:[...curr,id]):curr.filter(x=>x!==id));
    lastClickedId.current=id;
  }

  async function handleBatchVisibility(makePublic:boolean){
    if(!ready){onLogin();return;}
    if(batchBusy||togglingId||!selectedEntries.length)return;
    const toChange=selectedEntries.filter(x=>Boolean(x.isPublic)!==makePublic);
    const kindLabel=cloud?"个文件":"篇笔记";
    if(!toChange.length){
      setNotice(makePublic?"所选项目均已是公开状态":"所选项目均已是私密状态");
      return;
    }
    const msg=makePublic
      ? `将选中的 ${toChange.length} ${kindLabel}批量设为公开？未登录访客将可在网站浏览与访问。`
      : `将选中的 ${toChange.length} ${kindLabel}批量改回私密？未登录访客将无法再看到这些项目。`;
    if(!confirm(msg))return;

    setBatchBusy(true);
    try{
      const res=await setVisibilityBatch(section,toChange,makePublic,m=>setTaskTransfer(toTransferProgress(m,"task")));
      setTaskTransfer(null);
      setSelected([]);
      setNotice(makePublic?`已批量将 ${res.changed} ${kindLabel}设为公开`:`已批量将 ${res.changed} ${kindLabel}改回私密`);
      await reload(section);
    }catch(err){
      setTaskTransfer(null);
      setNotice((err as Error).message);
    }finally{
      setBatchBusy(false);
    }
  }

  async function handleBatchDownload(){
    if(batchBusy||downloadingId||!selectedEntries.length)return;
    setBatchBusy(true);
    try{
      const failed=await downloadBatch(section,selectedEntries,ready,(p:TransferProgress|string)=>setTaskTransfer(toTransferProgress(p,"download")));
      setTaskTransfer(null);
      const kindLabel=cloud?"个文件":"篇笔记";
      setNotice(
        failed.length
          ? `部分下载失败：${failed.join("、")}`
          : `已下载 ${selectedEntries.length} ${kindLabel}`
      );
    }catch(err){
      setTaskTransfer(null);
      setNotice((err as Error).message);
    }finally{
      setBatchBusy(false);
    }
  }

  async function handleBatchShare(){
    if(batchBusy||togglingId||!selectedEntries.length)return;
    const privateItems=selectedEntries.filter(x=>!x.isPublic);
    if(!privateItems.length){
      const links=selectedEntries.map(x=>({id:x.id,name:x.name,url:getPublicUrl(section,x)}));
      if(links.length===1){
        await copyOrPromptLink(links[0].url,"公开链接");
      }else{
        setNote(null);setRemoveList(null);setBatchLinks(links);
      }
      return;
    }
    if(!ready){onLogin();return;}
    const kindLabel=cloud?"项文件":"篇笔记";
    if(!confirm(`所选 ${selectedEntries.length} 项中有 ${privateItems.length} ${kindLabel}当前为私密，是否先批量设为公开并汇总全部公开链接？`))return;

    setBatchBusy(true);
    try{
      const res=await setVisibilityBatch(section,selectedEntries,true,m=>setTaskTransfer(toTransferProgress(m,"task")));
      setTaskTransfer(null);
      await reload(section);
      if(res.links.length===1){
        await copyOrPromptLink(res.links[0].url,"公开链接");
      }else{
        setNote(null);setRemoveList(null);setBatchLinks(res.links);
        setNotice(`已批量公开 ${res.changed} 项并汇总 ${res.links.length} 条链接`);
      }
    }catch(err){
      setTaskTransfer(null);
      setNotice((err as Error).message);
    }finally{
      setBatchBusy(false);
    }
  }

  async function createFolder(name:string){
    const folderKind=cloud?"folders":"noteFolders";
    const folder=await request<Folder>(folderKind,body("POST",{name}));
    const updater=(current:Folder[])=>[...current.filter(f=>f.id!==folder.id),folder].sort((a,b)=>a.name.localeCompare(b.name,"zh"));
    if(cloud)setFolders(updater);
    else setNoteFolders(updater);
    if(folderAction?.kind==="create")setNotice("已创建「"+folder.name+"」");
    return folder;
  }

  function confirmFolderDeletion(folder:Folder){
    setFolderAction({kind:"delete",folder,count:items.filter(item=>item.folderId===folder.id).length});
  }
  async function deleteFolder(id:string){
    await removeFolder(section,id);
    if(folderId===id){
      window.history.replaceState(window.history.state,"",rootHash);
      readRoute();
    }
    setSelected([]);
    await reload(section);
    setNotice("文件夹已删除");
  }

  async function moveItems(ids:string[],target:string){
    const moved=await moveItemsBatch(section,ids,target);
    directoryRevision.current++;
    const updated=new Map<string,Entry>(moved.map((item:Entry)=>[item.id,item]));
    const update=cloud?setFiles:setNotes;
    update(current=>current.map(item=>updated.get(item.id)??item));
    setSelected([]);
    const rootName=cloud?"仓库根目录":"博客根目录";
    const unit=cloud?"个文件":"篇笔记";
    const targetName=activeFolders.find(f=>f.id===target)?.name||(target?"新文件夹":rootName);
    setNotice(`已将 ${ids.length} ${unit}移至「${targetName}」`);
    return [];
  }

  const addNote=()=>{if(!ready){onLogin();return;}setBatchLinks(null);setRemoveList(null);setNote({name:"",text:"",folderId});setEditing(true)};
  const browse=()=>list.current?.scrollIntoView({behavior:"smooth",block:"start"});
  const chooseType=(n:string)=>{setSelected([]);setCat(category===n?"":n);browse()};
  const effectiveCoverMode=cover?resolveCoverMode(cover):"cover";
  const sortOptions=[{value:"date",label:"最近更新"},{value:"name",label:"名称顺序"},{value:"size",label:cloud?"文件大小":"正文大小"}];
  const activeSortLabel=sortOptions.find(o=>o.value===sort)?.label||"最近更新";
  const viewSuffix=visFilter==="all"?"":"?view="+visFilter;
  const rootHash=(cloud?"#files":"#blog")+viewSuffix;
  function chooseVisibility(view:VisFilter){
    const hash=location.hash.split("?")[0]||(cloud?"#files":"#blog");
    history.replaceState(history.state,"",hash+(view==="all"?"":"?view="+view));
    setSelected([]);setVisFilter(view);
  }
  const folderHashPrefix=cloud?"#folder/":"#blog-folder/";
  const activeNoteEntry=note?.id?notes.find(n=>n.id===note.id):undefined;
  const deleteBusy=saving||batchBusy||Boolean(togglingId);
  const anyBusy=busy||batchBusy||Boolean(togglingId);
  const filesBytes=files.reduce((s,f)=>s+f.size,0);
  const notesBytes=notes.reduce((s,n)=>s+n.size,0);
  const catalogUsedBytes=filesBytes+notesBytes;
  const r2Items=files.filter(f=>f.storage==="r2");
  const r2Bytes=r2Items.reduce((sum,f)=>sum+f.size,0);
  const r2Count=r2Items.length;
  const totalUsedBytes=catalogUsedBytes;
  const quotaTip=ready
    ? `当前文件和笔记 ${sizeText(totalUsedBytes)}，其中 R2 文件 ${sizeText(r2Bytes)}。Git 仓库含历史记录占用 ${sizeText(repoDiskBytes)}。`
    : `当前公开文件与笔记共 ${sizeText(totalUsedBytes)}。`;
  async function testRoutes(){
    if(testRunning)return;
    setTestRunning(true);
    setRouteMessage("准备测速…");
    try{
      const r=await compareUploadRoutes(setRouteMessage);
      setRouteMessage(`中转 ${(8 * 1048576 / r.relay / 1e6).toFixed(2)} MB/s，直传 ${(8 * 1048576 / r.direct / 1e6).toFixed(2)} MB/s。后续分片优先使用${r.useDirect?"直传":"中转"}。`);
    }catch(err){setRouteMessage((err as Error).message)}
    finally{setTestRunning(false)}
  }
  const storagePill=ready&&loaded&&objectStorage&&authMode==="worker"?(
    <button
      type="button"
      className="smallstat smallstatBtn"
      title={quotaTip+" 点击查看 R2 免费额度详情"}
      onClick={openQuotaModal}
    >
      <HardDrive size={15}/>
      <span>{`${sizeText(totalUsedBytes)} 已使用`}</span>
      <span className="statRemain statAction">R2 额度<ChevronRight size={13}/></span>
    </button>
  ):(
    <span className="smallstat" title={quotaTip}>
      <HardDrive size={15}/>
      <span>{loaded?`${sizeText(totalUsedBytes)} ${ready?"已使用":"已公开"}`:"—"}</span>
      {ready&&loaded&&<span className="statRemain">{objectStorage?"R2 按量存储":"GitHub 存储"}</span>}
    </span>
  );

  return <>
    <AuroraSky preset={theme.preset} mode={theme.mode} motion={theme.auroraMotion}/>
    <SnowScene enabled={snowOn} preset={theme.preset} mode={theme.mode}/>
    <header>
      <div className="navwrap">
        <a className="brand" href="#files">
          <span className="brandicon">
            <Layers size={21}/>
            {theme.preset==="noel"&&<BrandSantaHat/>}
          </span>
          戊炎空间
        </a>
        <div className="brandline"/>
        <nav aria-label="主导航">
          <a href="#files" className={cloud?"active":""}><HardDrive/>文件仓库</a>
          <a href="#blog" className={!cloud?"active":""}><BookOpen/>个人博客</a>
        </nav>
        <span className={"private"+(ready?" online":"")}>
          {ready?<LockKeyhole size={14}/>:hasSavedVault?<LockKeyhole size={14}/>:<Globe size={14}/>}
          {ready?(authMode==="worker"?"云端已连接":"已连接私人库"):hasSavedVault?"口令已锁定":"公开浏览"}
        </span>
        <ThemeSwitcher
          theme={theme}
          snowOn={snowOn}
          onSelectPreset={setPreset}
          onSelectMode={setMode}
          onToggleAuroraMotion={toggleAuroraMotion}
          onToggleSnow={toggleSnow}
        />
        <button className="outline navAuth" disabled={restoring} onClick={onLogin}>
          {restoring?"恢复中…":ready?(authMode==="worker"?"退出":hasSavedVault?"锁定":"退出"):(hasSavedVault?"解锁":"登录")}
        </button>
      </div>
      {theme.preset==="noel"&&<NoelHeaderGarland/>}
    </header>

    <main>
      <section className="hero">
        {theme.preset==="noel"&&<NoelHeroOrnaments/>}
        <div className="heroContent">
          <div className={"overline"+(theme.preset==="noel"?" isNoelOverline":"")}>
            {theme.preset==="noel"?<TreePine size={13} className="overlinePine"/>:<i/>}
            {theme.preset==="noel"?(cloud?"WINTER NOEL · FILE VAULT":"WINTER NOEL · JOURNAL"):(cloud?"PERSONAL FILE VAULT":"PERSONAL JOURNAL")}
          </div>
          <h1>{cloud?"我的文件仓库":"个人博客"}<span>.</span></h1>
          <p>{cloud?(ready?"文档、图片与日常资料，支持私密收纳、批量整理与一键公开分享。":"公开分享的资料可直接浏览下载，登录账号后可管理全部私密文件。"):(ready?"把学习中的发现、项目进展和日常灵感安放在这里，支持目录整理、导出与批量管理。":"公开分享的学习记录与想法可直接阅读下载，登录后可查看与编辑私密笔记。")}</p>
          <div className="actions">
            <button className="primary" disabled={cloud&&busy} onClick={cloud?()=>ready?picker.current?.click():onLogin():addNote}>
              {cloud?<Upload/>:<Plus/>}{cloud?(busy?"正在上传":ready?"上传文件":(hasSavedVault?"口令解锁":"登录管理")):(ready?"写笔记":(hasSavedVault?"口令解锁":"登录写笔记"))}
            </button>
            <button className="ghost" onClick={browse}>
              {cloud?<FolderOpen/>:<BookOpen/>}{cloud?(ready?"浏览文件":"浏览公开文件"):(ready?"浏览笔记":"浏览公开笔记")}
            </button>
          </div>
          <div className="heroMeta">
            {theme.preset==="noel"&&(
              <span className="noelCountdownPill">
                <Gift size={13}/>
                {getNoelCountdownLabel()}
              </span>
            )}
            <span className="heroMark"><i/>{theme.preset==="noel"?"WUYAN ARCHIVE · MERRY CHRISTMAS":"WUYAN ARCHIVE"}</span>
          </div>
        </div>

        <div
          className={"heroVisual"+(coverDrag?" draggingCover":"")+(cover?" hasCover":"")}
          onDragOver={e=>{if(!ready)return;e.preventDefault();e.stopPropagation();setCoverDrag(true)}}
          onDragLeave={e=>{if(!e.currentTarget.contains(e.relatedTarget as Node))setCoverDrag(false)}}
          onDrop={handleCoverDrop}
        >
          {theme.preset==="noel"&&<NoelHollyPin/>}
          <div className={"heroStage mode-"+effectiveCoverMode+" pos-"+(cover?.pos||"center")}>
            {cover?(
              <HeroCoverMedia cover={cover} mode={effectiveCoverMode}/>
            ):(
              <DefaultHeroArtwork cloud={cloud} preset={theme.preset} mode={theme.mode}/>
            )}

            {coverDrag&&ready&&(
              <div className="coverDropOverlay">
                <ImagePlus size={26}/>
                <span>松开即可上传并云端同步封面</span>
              </div>
            )}

            {ready&&(
              <div className="coverToolbar">
                <button
                  type="button"
                  className="glassChip"
                  disabled={coverBusy}
                  onClick={()=>coverPicker.current?.click()}
                  title="选择图片并同步到云端仓库，所有设备均可见"
                >
                  <ImagePlus size={14}/>
                  <span>{coverBusy?"同步中…":cover?"更换图片":"插入图片"}</span>
                </button>
                {cover&&(
                  <>
                    <button
                      type="button"
                      className="glassChip iconText"
                      disabled={coverBusy}
                      onClick={cycleCoverFit}
                      title={"切换图片适配模式（当前："+fitLabels[cover.fit]+"）"}
                    >
                      {effectiveCoverMode==="cover"?<Maximize2 size={13}/>:<Minimize2 size={13}/>}
                      <span>{fitLabels[cover.fit]}</span>
                    </button>
                    {effectiveCoverMode==="cover"&&(
                      <button
                        type="button"
                        className="glassChip iconText"
                        disabled={coverBusy}
                        onClick={cycleCoverPos}
                        title={"调整裁切对齐位置（当前："+posLabels[cover.pos]+"）"}
                      >
                        <SlidersHorizontal size={13}/>
                        <span>{posLabels[cover.pos]}</span>
                      </button>
                    )}
                    <button
                      type="button"
                      className="glassChip iconOnly"
                      disabled={coverBusy}
                      onClick={resetCover}
                      aria-label="恢复默认封面"
                      title="清除云端封面并恢复默认"
                    >
                      <RotateCcw size={13}/>
                    </button>
                  </>
                )}
              </div>
            )}
          </div>
          <input
            type="file"
            accept="image/*"
            ref={coverPicker}
            hidden
            onChange={e=>{const f=e.target.files?.[0];e.target.value="";applyCoverFile(f)}}
          />
        </div>
      </section>

      <input type="file" multiple ref={picker} hidden onChange={e=>{const f=Array.from(e.target.files||[]);e.target.value="";upload(f)}}/>

      {cloud&&(
        <section className="categories">
          <div className="sectionHead">
            <div><span className="eyebrow">CATEGORIES</span><h2>文件分类</h2></div>
            {storagePill}
          </div>
          {ready&&directAvailable&&<div className="folderActions">
            <button className="btn" disabled={testRunning||busy} onClick={testRoutes}>上传线路测速（32 MiB）</button>
            {routeMessage&&<span role="status">{routeMessage}</span>}
          </div>}
          <div className="grid">
            {types.map(t=>{
              const catEntries=filteredItems.filter(x=>(!folderId||(x.folderId||"")===folderId)&&typeOf(x.name).name===t.name);
              const isCatDragging=catDrag===t.name;
              return (
                <div
                  key={t.name}
                  className={"cat "+t.color+(category===t.name?" selected":"")+(isCatDragging?" catDragging":"")}
                  onDragOver={e=>{if(!ready)return;e.preventDefault();e.stopPropagation();setCatDrag(t.name)}}
                  onDragLeave={e=>{if(!e.currentTarget.contains(e.relatedTarget as Node))setCatDrag(curr=>curr===t.name?"":curr)}}
                  onDrop={e=>{
                    if(!ready)return;
                    e.preventDefault();
                    e.stopPropagation();
                    setCatDrag("");
                    handleCategoryUploadFiles(t.name,Array.from(e.dataTransfer.files));
                  }}
                >
                  <button
                    type="button"
                    className="catMain"
                    aria-pressed={category===t.name}
                    onClick={()=>chooseType(t.name)}
                  >
                    <span className="catTop">
                      <span className="catIcon"><t.icon size={20}/></span>
                      <span className="code">{t.short}</span>
                    </span>
                    <span className="catName">{t.name}</span>
                  </button>
                  {theme.preset==="noel"&&<NoelCategoryMotif kind={t.color as "sprout"|"sky"|"peach"|"wisteria"}/>}
                  <div className="catFoot">
                    <span className="count">{loaded?`${catEntries.length} 个文件`:"—"}</span>
                    <div className="catActions">
                      {loaded&&catEntries.length>0&&(
                        <button
                          type="button"
                          className="catActionBtn catDownBtn"
                          disabled={batchBusy||Boolean(downloadingId)}
                          aria-label={`下载${t.name}全部 ${catEntries.length} 个文件`}
                          title={catEntries.length===1?`下载 ${catEntries[0].name}`:`批量下载「${t.name}」全部 ${catEntries.length} 个文件`}
                          onClick={()=>handleCategoryDownload(t.name,catEntries)}
                        >
                          <Download size={13}/>
                        </button>
                      )}
                      <button
                        type="button"
                        className="catActionBtn catUploadBtn"
                        disabled={busy}
                        aria-label={`传输上传${t.name}`}
                        title={ready?`选择并上传${t.name}（也可直接拖拽到此卡片）`:`登录后上传${t.name}`}
                        onClick={()=>triggerCategoryUpload(t.name)}
                      >
                        {busy?<RefreshCw size={12} className="spinIcon"/>:<Upload size={12.5}/>}
                        <span>{busy?"传输中":"上传"}</span>
                      </button>
                    </div>
                  </div>
                  <input
                    type="file"
                    multiple
                    accept={t.accept||undefined}
                    hidden
                    ref={el=>{catPickers.current[t.name]=el}}
                    onChange={e=>{
                      const picked=Array.from(e.target.files||[]);
                      e.target.value="";
                      handleCategoryUploadFiles(t.name,picked);
                    }}
                  />
                </div>
              );
            })}
          </div>
        </section>
      )}

      <section
        className={cloud?"listing fileListing":"listing"}
        ref={list}
        onDragOver={e=>{if(cloud&&ready){e.preventDefault();setDrag(true)}}}
        onDragLeave={e=>{if(!e.currentTarget.contains(e.relatedTarget as Node))setDrag(false)}}
        onDrop={e=>{if(cloud&&ready){e.preventDefault();setDrag(false);upload(Array.from(e.dataTransfer.files))}}}
      >
        <div className="sectionHead listHead">
          <div>
            <span className="eyebrow">{cloud?(ready?"FILE LIBRARY":"PUBLIC FILES"):(ready?"JOURNAL":"PUBLIC JOURNAL")}</span>
            <h2 ref={listingTitle} tabIndex={-1}>
              {(cloud&&category)||(folderId?(activeFolder?.name||"文件夹"):globalSearch?"筛选结果":cloud?(ready?"仓库根目录":"公开文件库"):(ready?"博客根目录":"公开笔记库"))} <em>{loaded?listingCount:"–"}</em>
            </h2>
          </div>
          <div className="tools">
            {!cloud&&storagePill}
            {ready&&(
              <div className="visTabs" role="group" aria-label="可见性筛选">
                <button type="button" className={visFilter==="all"?"active":""} onClick={()=>chooseVisibility("all")}>全部 {loaded?totalCount:""}</button>
                <button type="button" className={visFilter==="private"?"active":""} onClick={()=>chooseVisibility("private")}>私密 {loaded?privateCount:""}</button>
                <button type="button" className={visFilter==="public"?"active":""} onClick={()=>chooseVisibility("public")}>公开 {loaded?publicCount:""}</button>
              </div>
            )}
            {cloud&&category&&<button className="clear" onClick={()=>setCat("")}>清除筛选 <X size={14}/></button>}
            <label className="search">
              <Search size={16}/>
              <input value={q} onChange={e=>{setSelected([]);setQ(e.target.value)}} placeholder={cloud?(folderId?"搜索此文件夹…":ready?"搜索整个仓库…":"搜索全部公开文件…"):(folderId?"搜索此文件夹…":ready?"搜索全部笔记…":"搜索公开笔记…")} aria-label="搜索名称"/>
            </label>
            <div className={"sorting"+(sortOpen?" open":"")} ref={sortRef}>
              <button
                type="button"
                className="sortTrigger"
                aria-label="排序"
                aria-haspopup="listbox"
                aria-expanded={sortOpen}
                onClick={()=>setSortOpen(o=>!o)}
              >
                <span>{activeSortLabel}</span>
                <ChevronDown size={14}/>
              </button>
              {sortOpen&&(
                <div className="sortMenu" role="listbox" aria-label="排序方式">
                  {sortOptions.map(opt=>(
                    <button
                      key={opt.value}
                      type="button"
                      role="option"
                      aria-selected={sort===opt.value}
                      className={"sortOption"+(sort===opt.value?" active":"")}
                      onClick={()=>{setSort(opt.value);setSortOpen(false)}}
                    >
                      <span>{opt.label}</span>
                      {sort===opt.value&&<Check size={14}/>}
                    </button>
                  ))}
                </div>
              )}
            </div>
            <button className="refresh" title="刷新" aria-label="刷新" onClick={()=>reload(section)}><RefreshCw size={15}/></button>
          </div>
        </div>

        {(ready||folderId||(loaded&&shown.length>0))&&(
          <div className="folderTools">
            {folderId&&(
              <div className="folderPath">
                <a href={rootHash} onClick={openDirectory}>{cloud?(ready?"仓库根目录":"公开文件库"):(ready?"博客根目录":"公开笔记库")}</a>
                <ChevronRight size={16}/>
                <strong>{activeFolder?.name||"文件夹"}</strong>
              </div>
            )}
            {ready&&activeFolder&&<button className="outline" onClick={()=>confirmFolderDeletion(activeFolder)}><Trash2 size={16}/>删除文件夹</button>}
            {ready&&!folderId&&<button className="outline" onClick={()=>setFolderAction({kind:"create"})}><FolderPlus size={16}/>新建文件夹</button>}
            {ready&&folderId&&cloud&&<button className="outline" disabled={busy||!activeFolder} onClick={()=>picker.current?.click()}><Upload size={16}/>上传到此文件夹</button>}
            {ready&&folderId&&!cloud&&<button className="outline" disabled={!activeFolder} onClick={addNote}><Plus size={16}/>写笔记到此文件夹</button>}
            {ready&&cloud&&<button type="button" className="outline dropTriggerBtn" onClick={openDropManager}><Inbox size={16}/>收件链接</button>}
            {loaded&&shown.length>0&&(
              <label className="checkAll">
                <input
                  type="checkbox"
                  aria-label="全选当前列表"
                  checked={selectedShown.length>0&&selectedShown.length===shown.length}
                  onChange={e=>setSelected(e.target.checked?shown.map(f=>f.id):[])}
                />
                全选
              </label>
            )}
          </div>
        )}

        {selectedShown.length>0&&(
          <div className="batchBar" role="region" aria-label="批量操作栏">
            <span className="batchCount">已选 <strong>{selectedShown.length}</strong> {unitLabel}</span>
            <div className="batchActions">
              {ready&&(
                <>
                  <button
                    type="button"
                    className="batchBtn pubBtn"
                    disabled={anyBusy||selectedPrivateCount===0}
                    onClick={()=>handleBatchVisibility(true)}
                  >
                    <Globe size={14}/>设为公开{selectedPrivateCount>0&&selectedPrivateCount<selectedShown.length?`（${selectedPrivateCount}）`:""}
                  </button>
                  <button
                    type="button"
                    className="batchBtn"
                    disabled={anyBusy||selectedPublicCount===0}
                    onClick={()=>handleBatchVisibility(false)}
                  >
                    <Lock size={14}/>设为私密{selectedPublicCount>0&&selectedPublicCount<selectedShown.length?`（${selectedPublicCount}）`:""}
                  </button>
                </>
              )}
              <button
                type="button"
                className="batchBtn"
                disabled={anyBusy||Boolean(downloadingId)}
                onClick={handleBatchDownload}
              >
                <Download size={14}/>下载{cloud?"":"（MD）"}
              </button>
              <button
                type="button"
                className="batchBtn"
                disabled={anyBusy}
                onClick={handleBatchShare}
              >
                <Share2 size={14}/>{selectedPrivateCount===0?"批量复制链接":"批量分享"}
              </button>
              {ready&&(
                <>
                  <button
                    type="button"
                    className="batchBtn"
                    disabled={anyBusy}
                    onClick={()=>setFolderAction({kind:"move",ids:selectedShown})}
                  >
                    <FolderInput size={14}/>移动到…
                  </button>
                  <button
                    type="button"
                    className="batchBtn dangerBatchBtn"
                    disabled={deleteBusy}
                    onClick={()=>{setNote(null);setBatchLinks(null);setRemoveList(selectedEntries)}}
                  >
                    <Trash2 size={14}/>删除
                  </button>
                </>
              )}
              <button
                type="button"
                className="batchClear"
                disabled={deleteBusy}
                onClick={()=>setSelected([])}
              >
                取消选择
              </button>
            </div>
          </div>
        )}

        {loaded&&visibleFolders.length>0&&(
          <div className="folderGrid">
            {visibleFolders.map(f=>(
              <div className={ready?"folderCard managedFolder":"folderCard"} key={f.id}>
              <a href={folderHashPrefix+f.id+viewSuffix} onClick={openDirectory}>
                <span className="folderGlyph"><FolderIcon size={18}/></span>
                <span>{f.name}</span>
                <small>{folderCounts.get(f.id)||0} {unitLabel}</small>
              </a>
              {ready&&<button type="button" className="folderDelete" title="删除文件夹" aria-label={"删除文件夹 "+f.name} onClick={()=>confirmFolderDeletion(f)}><Trash2 size={16}/></button>}
              </div>
            ))}
          </div>
        )}

        {uploadTransfer&&<TransferBarCard transfer={uploadTransfer}/>}
        {!foldersOnly&&<div className={"panel"+(drag?" dragging":"")} aria-busy={!loaded&&!loadError}>
          <div className="tablehead">
            <span>{cloud?"文件名称":"笔记标题"}</span>
            <span>权限</span>
            <span>{cloud?"文件大小":"正文大小"}</span>
            <span>更新时间</span>
            <span>操作</span>
          </div>
          {taskTransfer&&<TransferBarCard transfer={taskTransfer} compact/>}
          {loadError?(
            <div className="empty">
              <p>{loadError}</p>
              {!restoring&&(
                <div className="emptyBtns">
                  <button className="outline" onClick={()=>reload(section)}>重新加载</button>
                  {!ready&&<button className="solid" onClick={onLogin}>{hasSavedVault?"口令解锁仓库":"登录私人仓库"}</button>}
                </div>
              )}
            </div>
          ):!loaded?(
            <div className="empty">正在读取…</div>
          ):shown.length?shown.map(x=>{
            const t=typeOf(x.name),Icon=cloud?t.icon:AlignLeft;
            const isPub=Boolean(x.isPublic);
            const isChecked=selected.includes(x.id);
            const isBusyRow=togglingId===x.id;
            return (
              <div className={"row"+(isChecked?" rowSelected":"")} key={x.id}>
                <div className="fileCell">
                  <input
                    type="checkbox"
                    aria-label={"选择 "+x.name}
                    checked={isChecked}
                    onClick={e=>{
                      const me=e as unknown as globalThis.MouseEvent;
                      const cb=e.currentTarget;
                      if(me.shiftKey){
                        toggleRowSelect(x.id,cb.checked,true);
                      }
                    }}
                    onChange={(e:ChangeEvent<HTMLInputElement>)=>{
                      const native=e.nativeEvent as unknown as globalThis.MouseEvent;
                      if(!native.shiftKey){
                        toggleRowSelect(x.id,e.target.checked,false);
                      }
                    }}
                  />
                  <i className={"fileIcon "+(cloud?t.color:"sprout")}><Icon size={17}/></i>
                  <div className="fileTitle">
                    {cloud?(
                      <button title={"点击在线预览 "+x.name} onClick={()=>openFilePreview(x)}>{x.name}</button>
                    ):(
                      <button onClick={()=>openNote(x.id)}>{x.name}</button>
                    )}
                    {globalSearch&&x.folderId&&<small>{activeFolders.find(f=>f.id===x.folderId)?.name}</small>}
                  </div>
                </div>
                <div className="visCell">
                  {ready?(
                    <button
                      type="button"
                      disabled={anyBusy}
                      className={"visPill "+(isPub?"isPublic":"isPrivate")}
                      title={isPub?"当前公开，点击改回私密":"当前私密，点击设为公开"}
                      aria-label={(isPub?"公开，点击改回私密：":"私密，点击设为公开：")+x.name}
                      onClick={()=>handleToggleVisibility(x)}
                    >
                      {isPub?<Globe size={12}/>:<Lock size={12}/>}
                      <span>{isBusyRow?"同步中…":isPub?"公开":"私密"}</span>
                    </button>
                  ):(
                    <span className="visPill isPublic staticPill">
                      <Globe size={12}/>
                      <span>公开</span>
                    </span>
                  )}
                </div>
                <span className="metaCell">{sizeText(x.size)}</span>
                <span className="metaCell">{fmt(x.date)}</span>
                <div className="rowActions">
                  {cloud?(
                    <>
                      <button aria-label={"预览 "+x.name} title="在线预览" onClick={()=>openFilePreview(x)}><Eye size={16}/></button>
                      <button
                        aria-label={"下载 "+x.name}
                        title={downloadingId===x.id?"正在下载…":"下载"}
                        disabled={Boolean(downloadingId)||batchBusy}
                        onClick={()=>handleDownloadFile(x)}
                      >
                        {downloadingId===x.id?<RefreshCw size={15} className="spinIcon"/>:<Download size={16}/>}
                      </button>
                    </>
                  ):(
                    <>
                      <button title="阅读" aria-label={"阅读 "+x.name} onClick={()=>openNote(x.id)}><BookOpen size={16}/></button>
                      <button title="下载笔记（Markdown）" aria-label={"下载 "+x.name} onClick={()=>downloadNote(x,ready).catch(e=>setNotice(e.message))}><Download size={15}/></button>
                    </>
                  )}
                  <button
                    className="shareBtn"
                    disabled={anyBusy}
                    title={isPub?"复制公开链接":"设为公开并获取链接"}
                    aria-label={(isPub?"复制公开链接 ":"公开分享 ")+x.name}
                    onClick={()=>handleShareItem(x)}
                  >
                    {isPub?<Link2 size={14}/>:<Share2 size={14}/>}
                    <span>{isPub?"链接":"分享"}</span>
                  </button>
                  {ready&&<button className="delBtn" disabled={deleteBusy} title="删除" aria-label={"删除 "+x.name} onClick={()=>{setNote(null);setBatchLinks(null);setRemoveList([x])}}><Trash2 size={15}/></button>}
                </div>
              </div>
            );
          }):(
            <div className="empty">
              {cloud?<FolderOpen size={30}/>:<NotebookPen size={30}/>}
              <strong>
                {q?"没有匹配的结果"
                  :cloud&&category?"这个分类还没有文件"
                  :ready&&visFilter==="public"?(cloud?"还没有设为公开的文件":"还没有设为公开的笔记")
                  :ready&&visFilter==="private"?(cloud?"没有私密文件":"没有私密笔记")
                  :!ready?(cloud?"暂无公开文件":"暂无公开笔记")
                  :folderId?(cloud?"文件夹里还没有文件":"文件夹里还没有笔记")
                  :activeFolders.length?(cloud?"根目录暂无散放文件":"根目录暂无散放笔记")
                  :cloud?"仓库里还没有文件":"还没有笔记"}
              </strong>
              <small>
                {q?"试试其他关键词。"
                  :!ready?"未登录状态下仅显示设为「公开」的内容，登录后可查看私密内容并自由切换公开权限。"
                  :ready&&visFilter==="public"?"在列表里点击任意项目的「私密」标签，或勾选后批量设为公开。"
                  :cloud?"拖入文件，或点此选择上传（新上传默认私密）。"
                  :"写下第一篇学习或生活笔记（新建默认私密）。"}
              </small>
              {!ready?(!q&&
                <div className="emptyBtns">
                  <button className="solid" onClick={onLogin}>{hasSavedVault?"口令解锁仓库":"登录私人仓库"}</button>
                </div>
              ):(!q&&visFilter==="all"&&(
                <button aria-label={cloud?"选择文件上传":"写第一篇笔记"} className="emptyAction" disabled={cloud&&busy} onClick={cloud?()=>picker.current?.click():addNote}/>
              ))}
            </div>
          )}
        </div>}
      </section>
    </main>

    <footer>
      <span><Layers size={15}/> 戊炎空间</span>
      <span>WUYAN / PERSONAL SPACE</span>
    </footer>

    {notice&&<div className="toast" role="status">{notice}<button onClick={()=>setNotice("")} aria-label="关闭提示"><X size={16}/></button></div>}
    {folderAction&&(
      <FolderDialog
        action={folderAction}
        folders={activeFolders}
        itemLabel={unitLabel}
        rootLabel={cloud?"仓库根目录":"博客根目录"}
        placeholder={cloud?"例如：通信电子线路实验":"例如：课程笔记与复盘"}
        onClose={()=>setFolderAction(null)}
        onCreate={createFolder}
        onMove={moveItems}
        onDelete={deleteFolder}
      />
    )}
    <dialog
      ref={modal}
      className={preview?("previewDialog"+(imageStageOpen?" isImageFull":"")):quotaOpen?"quotaDialog":dropManagerOpen?"dropManagerDialog":""}
      onCancel={e=>{
        if(saving||dropCreating){e.preventDefault();return}
        if(imageStageOpen){e.preventDefault();setImageFull(false);setImageZoom(0);return}
        closeModal();
      }}
    >
      {imageStageOpen&&preview&&preview.url?(
        <div className="imageFullShell">
          <div className="imageFullBar">
            <button
              type="button"
              className="imageFullBtn"
              onClick={()=>{setImageFull(false);setImageZoom(0)}}
              aria-label="返回预览"
            >
              <Minimize2 size={16}/><span>返回</span>
            </button>
            <div className="imageFullTitle" title={preview.item.name}>{preview.item.name}</div>
            <div className="imageFullActions">
              <button
                type="button"
                className="imageFullBtn iconOnly"
                aria-label="下载原文件"
                title="下载原文件"
                disabled={!preview.blob&&(Boolean(downloadingId)||batchBusy)}
                onClick={()=>{
                  if(preview.blob)saveBlobLocally(preview.blob,preview.item.name);
                  else handleDownloadFile(preview.item);
                }}
              >
                <Download size={16}/>
              </button>
              <button
                type="button"
                className="imageFullBtn iconOnly"
                aria-label="关闭"
                title="关闭"
                onClick={closeModal}
              >
                <X size={17}/>
              </button>
            </div>
          </div>
          <div
            className={"imageFullStage "+(imageZoom>0?"isZoomed":"isFit")}
            onClick={e=>{if(e.target===e.currentTarget&&imageZoom===0){setImageFull(false);setImageZoom(0)}}}
          >
            <img
              className={"imageFullImg "+imageZoomSteps[imageZoom].cls}
              src={preview.url}
              alt={preview.item.name}
              onDoubleClick={()=>setImageZoom(z=>z===0?2:0)}
              onError={e=>{setImageFull(false);setImageZoom(0);mediaPreviewFailed(e.currentTarget.src)}}
            />
          </div>
          <div className="imageFullDock" role="group" aria-label="图片缩放控制">
            <button
              type="button"
              className="imageFullDockBtn"
              disabled={imageZoom<=0}
              aria-label="缩小"
              onClick={()=>setImageZoom(z=>Math.max(0,z-1))}
            >
              <ZoomOut size={16}/>
            </button>
            <button
              type="button"
              className="imageFullZoomLabel"
              aria-label="重置为适应屏幕"
              onClick={()=>setImageZoom(0)}
            >
              {imageZoomSteps[imageZoom].label}
            </button>
            <button
              type="button"
              className="imageFullDockBtn"
              disabled={imageZoom>=imageZoomSteps.length-1}
              aria-label="放大"
              onClick={()=>setImageZoom(z=>Math.min(imageZoomSteps.length-1,z+1))}
            >
              <ZoomIn size={16}/>
            </button>
          </div>
        </div>
      ):(
      <div className={"dialogInner"+(preview?" previewDialogInner":"")}>
        <div className="dialogTop">
          <div className="dialogTitleWrap">
            <h2>
              {preview?preview.item.name
                :quotaOpen?"R2 容器额度"
                :dropManagerOpen?"仅上传收件链接"
                :removeList?(removeList.length>1?`确认批量删除（${removeList.length} 项）`:"确认删除")
                :batchLinks?`已汇总 ${batchLinks.length} 条公开链接`
                :editing?(note?.id?"编辑笔记":"写笔记")
                :"阅读笔记"}
            </h2>
            {quotaOpen&&quotaData&&(
              <div className="previewMetaRow">
                <span>{quotaData.bucketName}</span>
                <span>·</span>
                <span>{quotaData.period.month}（UTC 自然月，次月 1 日重置）</span>
              </div>
            )}
            {preview&&(
              <div className="previewMetaRow">
                <span>{sizeText(preview.item.size)}</span>
                <span>·</span>
                <span>{fmt(preview.item.date)}</span>
                {ready?(
                  <button
                    type="button"
                    disabled={anyBusy}
                    className={"visPill "+(preview.item.isPublic?"isPublic":"isPrivate")}
                    onClick={()=>handleToggleVisibility(preview.item)}
                    title={preview.item.isPublic?"点击改回私密":"点击设为公开"}
                  >
                    {preview.item.isPublic?<Globe size={12}/>:<Lock size={12}/>}
                    <span>{togglingId===preview.item.id?"同步中…":preview.item.isPublic?"公开":"私密"}</span>
                  </button>
                ):(
                  <span className="visPill isPublic staticPill"><Globe size={12}/><span>公开</span></span>
                )}
              </div>
            )}
          </div>
          <button aria-label="关闭" disabled={saving||dropCreating} onClick={closeModal}><X/></button>
        </div>

        {quotaOpen?(
          <div className="quotaBody">
            {quotaLoading&&!quotaData?(
              <div className="quotaState">
                <RefreshCw size={22} className="spinIcon"/>
                <strong>正在读取 R2 容器用量…</strong>
                <small>将汇总实时对象容量与本月 Cloudflare 账单统计</small>
              </div>
            ):quotaError&&!quotaData?(
              <div className="quotaState">
                <strong>读取 R2 额度失败</strong>
                <small>{quotaError}</small>
                <button type="button" className="btn" onClick={()=>loadR2Usage(true)}>重试</button>
              </div>
            ):quotaData&&(()=>{
              const a=quotaData.analytics;
              const multiBucket=Boolean(a.ok&&a.account&&a.account.bucketCount>1);
              const analyticsStorageBytes=a.ok&&a.account
                ? (multiBucket?a.account.totalBytes:(a.bucket?.totalBytes||0))
                : 0;
              const effectiveStorageBytes=Math.max(quotaData.live.bytes,analyticsStorageBytes);
              const storageStat=quotaMeter(effectiveStorageBytes,quotaData.limits.storageBytes);
              const storageRemain=Math.max(0,quotaData.limits.storageBytes-effectiveStorageBytes);
              const classAUsed=a.ok&&a.account?a.account.classA:0;
              const classBUsed=a.ok&&a.account?a.account.classB:0;
              const classAStat=quotaMeter(classAUsed,quotaData.limits.classA);
              const classBStat=quotaMeter(classBUsed,quotaData.limits.classB);
              const extraObjects=Math.max(0,quotaData.live.objectCount-r2Count);
              const liveIncomplete=quotaData.live.incompleteUploads;
              const analyticsPending=a.ok&&a.bucket?a.bucket.uploadCount:0;
              const livePending=liveIncomplete?.ok?liveIncomplete.count:null;
              const pendingUploads=livePending!==null?livePending:analyticsPending;
              const canCleanup=Boolean(liveIncomplete?.supported&&(pendingUploads>0||analyticsPending>0));
              const breakdown=a.ok&&a.bucket?.breakdown?a.bucket.breakdown:[];
              return (
                <>
                  {quotaError&&<div className="quotaNotice isError">{quotaError}</div>}
                  {multiBucket&&a.account&&(
                    <div className="quotaNotice">
                      当前账号共有 <b>{a.account.bucketCount}</b> 个 R2 桶（免费额度按账号共享），以下进度条已按账号总计展示；本桶存储占比 {sizeDecimal(Math.max(quotaData.live.bytes,a.bucket?.totalBytes||0))}。
                    </div>
                  )}

                  <div className="quotaCards">
                    <div className="quotaCard">
                      <div className="quotaCardHead">
                        <div>
                          <strong>存储空间</strong>
                          <span className="quotaCardSub">Standard 免费额度 10 GB / 月 · 已启用 7 天未完成分片自动清理</span>
                        </div>
                        <span className={"quotaPct"+storageStat.level}>{storageStat.label}</span>
                      </div>
                      <div className="quotaValRow">
                        <b>{sizeDecimal(effectiveStorageBytes)}</b>
                        <span>/ 10 GB · 剩余 {sizeDecimal(storageRemain)}</span>
                      </div>
                      <progress className={"r2QuotaBar"+storageStat.level} max={100} value={storageStat.pct}/>
                      <div className="quotaMetaLine">
                        <span>桶内实时对象 {fmtCount(quotaData.live.objectCount)}{quotaData.live.truncated?"+":""} 个</span>
                        <span>目录已登记 {fmtCount(r2Count)} 个（{sizeDecimal(r2Bytes)}）</span>
                        {pendingUploads>0&&(
                          <button
                            type="button"
                            className={"quotaTagWarnBtn"+(incompleteOpen?" isOpen":"")}
                            aria-expanded={incompleteOpen}
                            onClick={()=>setIncompleteOpen(v=>!v)}
                            title="点击查看未完成分片明细"
                          >
                            <span>未完成分片：{pendingUploads}{liveIncomplete?.truncated?"+":""} 个</span>
                            <ChevronDown size={13} className="quotaTagChevron"/>
                          </button>
                        )}
                        {livePending===0&&analyticsPending>0&&(
                          <span className="quotaTagOk">未完成分片已清空（账单统计延迟更新中）</span>
                        )}
                        {canCleanup&&pendingUploads>0&&(
                          <button
                            type="button"
                            className="quotaCleanupBtn"
                            disabled={cleaningUploads||quotaLoading||busy}
                            onClick={()=>handleAbortIncompleteUploads()}
                          >
                            {cleaningUploads&&!cleaningKey?"清理中…":"一键清理分片"}
                          </button>
                        )}
                      </div>
                      {pendingUploads>0&&incompleteOpen&&(
                        <div className="quotaIncompleteBox">
                          <div className="quotaIncompleteHead">
                            <strong>未完成分片明细</strong>
                            <span>对象键 · 发起时间 · 已传分片</span>
                          </div>
                          {liveIncomplete?.ok&&liveIncomplete.items.length>0?(
                            <ul className="quotaIncompleteList">
                              {liveIncomplete.items.map(item=>{
                                const age=formatRelativeAge(item.initiated);
                                const partsText=typeof item.partCount==="number"
                                  ? `${item.partCount}${item.partsTruncated?"+":""} 个分片 · ${sizeDecimal(item.uploadedBytes||0)}`
                                  : "已传分片数未知";
                                const isThisCleaning=cleaningUploads&&cleaningKey===item.key;
                                return (
                                  <li key={item.key+item.initiated} className="quotaIncompleteItem">
                                    <div className="quotaIncompleteMain">
                                      <code className="quotaIncompleteKey" title={item.key}>{item.key}</code>
                                      <div className="quotaIncompleteSub">
                                        <span>发起于 {item.initiated?fmtTime(item.initiated):"未知"}{age?`（${age}）`:""}</span>
                                        <span>{partsText}</span>
                                      </div>
                                    </div>
                                    <button
                                      type="button"
                                      className="quotaItemCleanBtn"
                                      disabled={cleaningUploads||quotaLoading||busy}
                                      onClick={()=>handleAbortIncompleteUploads({key:item.key,force:true})}
                                    >
                                      {isThisCleaning?"清理中…":"清理"}
                                    </button>
                                  </li>
                                );
                              })}
                            </ul>
                          ):(
                            <p className="quotaHint">
                              {liveIncomplete?.error
                                ? liveIncomplete.error
                                : !liveIncomplete?.supported
                                  ? "当前尚未配置 R2 直传密钥，暂无法读取具体对象键（7 天后由 R2 自动清理）。"
                                  : "暂无实时分片明细，点击底部「立即刷新」可重新检测。"}
                            </p>
                          )}
                          <p className="quotaHint">未完成分片仅在桶内暂存，不会出现在你的文件目录；超过 7 天也会由 R2 自动清理。</p>
                        </div>
                      )}
                      {extraObjects>0&&(
                        <p className="quotaHint">桶内对象比目录多 {extraObjects} 个（可能是测速残留或上传中断对象）。</p>
                      )}
                    </div>

                    {a.configured&&a.ok&&a.account?(
                      <>
                        <div className="quotaCard">
                          <div className="quotaCardHead">
                            <div>
                              <strong>Class A 操作（写入 / 列举）</strong>
                              <span className="quotaCardSub">免费额度 100 万次 / 月</span>
                            </div>
                            <span className={"quotaPct"+classAStat.level}>{classAStat.label}</span>
                          </div>
                          <div className="quotaValRow">
                            <b>{fmtCount(classAUsed)} 次</b>
                            <span>/ 1,000,000 次 · 剩余 {fmtCount(Math.max(0,quotaData.limits.classA-classAUsed))} 次</span>
                          </div>
                          <progress className={"r2QuotaBar"+classAStat.level} max={100} value={classAStat.pct}/>
                          <div className="quotaMetaLine">
                            <span>含 PutObject、UploadPart、ListObjects 等写入与列举请求</span>
                          </div>
                        </div>

                        <div className="quotaCard">
                          <div className="quotaCardHead">
                            <div>
                              <strong>Class B 操作（读取 / 校验）</strong>
                              <span className="quotaCardSub">免费额度 1,000 万次 / 月</span>
                            </div>
                            <span className={"quotaPct"+classBStat.level}>{classBStat.label}</span>
                          </div>
                          <div className="quotaValRow">
                            <b>{fmtCount(classBUsed)} 次</b>
                            <span>/ 10,000,000 次 · 剩余 {fmtCount(Math.max(0,quotaData.limits.classB-classBUsed))} 次</span>
                          </div>
                          <progress className={"r2QuotaBar"+classBStat.level} max={100} value={classBStat.pct}/>
                          <div className="quotaMetaLine">
                            <span>含 GetObject、HeadObject 等读取请求 · 下载流量（Egress）永久免费</span>
                          </div>
                        </div>
                      </>
                    ):(
                      <div className="quotaSetupBox">
                        <strong>{a.configured?"暂时无法读取 Class A / Class B 统计":"还差 1 个只读令牌即可解锁 Class A / Class B 统计"}</strong>
                        <p>
                          {a.configured
                            ? (a.error||"请检查 CF_ANALYTICS_TOKEN 配置后重试。")
                            : "在 Cloudflare 创建一个仅含 Account → Account Analytics → Read 权限的只读 API Token，以 Secret 类型保存到 wuyan-vault-api（名称：CF_ANALYTICS_TOKEN），刷新本面板即可看到本月 100 万次 Class A 与 1,000 万次 Class B 额度进度。"}
                        </p>
                        <div className="quotaSetupActions">
                          <a className="outline" href={CF_SECRETS_URL} target="_blank" rel="noreferrer">
                            <ExternalLink size={14}/>打开 Worker 设置
                          </a>
                          {a.configured&&(
                            <button type="button" className="btn" disabled={quotaLoading} onClick={()=>loadR2Usage(true)}>
                              重新检测
                            </button>
                          )}
                        </div>
                      </div>
                    )}
                  </div>

                  {a.ok&&a.bucket&&(
                    <div className="quotaDetails">
                      <div className="quotaDetailsHead">
                        <span>本月本桶操作分布</span>
                        <span>免费删除/中止：{fmtCount(a.bucket.freeOps)} 次{a.bucket.errorOps>0?` · 4xx/错误探测：${fmtCount(a.bucket.errorOps)} 次`:""}</span>
                      </div>
                      {breakdown.length>0?(
                        <div className="quotaChips">
                          {breakdown.map(item=>(
                            <span key={item.action} className={"quotaChip tier-"+item.tier}>
                              <em>{item.tier==="classA"?"A":item.tier==="classB"?"B":item.tier==="free"?"免":"他"}</em>
                              {item.action}
                              <b>{fmtCount(item.requests)}</b>
                            </span>
                          ))}
                        </div>
                      ):(
                        <p className="quotaHint">本月暂无成功操作记录。</p>
                      )}
                    </div>
                  )}

                  <div className="quotaSummaryRow">
                    <span>Git 仓库磁盘占用：{sizeText(repoDiskBytes)}</span>
                    <span>
                      <Clock size={12}/>{" "}
                      更新于 {fmtTime(quotaData.fetchedAt)}
                      {quotaData.cooldown?"（刚刚已刷新，15 秒后再试）":quotaData.cached?"（10 分钟缓存）":"（最新）"}
                    </span>
                  </div>
                </>
              );
            })()}
            <div className="end quotaFooter">
              <button type="button" className="outline" disabled={quotaLoading} onClick={()=>loadR2Usage(true)}>
                <RefreshCw size={14} className={quotaLoading?"spinIcon":""}/>{quotaLoading?"刷新中…":"立即刷新"}
              </button>
              <button type="button" className="solid" onClick={closeModal}>关闭</button>
            </div>
          </div>
        ):dropManagerOpen?(
          authMode!=="worker"?(
            <div className="dropNeedCloud">
              <div className="authSetupCallout">
                <strong>生成“仅上传收件链接”需要通过云端单密码登录</strong>
                <p>他人打开收件链接时，文件由你的 Cloudflare 云端服务安全代写入私人仓库，不会暴露你的 GitHub 令牌。请先切换为「云端单密码（跨设备）」方式登录。</p>
              </div>
              <div className="end">
                <button type="button" className="outline" onClick={closeModal}>稍后再说</button>
                <button
                  type="button"
                  className="solid"
                  onClick={()=>{
                    closeModal();
                    onLogin();
                    setTimeout(()=>window.dispatchEvent(new CustomEvent("vault-login")),80);
                  }}
                >
                  退出并切换云端单密码登录
                </button>
              </div>
            </div>
          ):(
            <div className="dropManagerBody">
              <p className="dropManagerIntro">生成的链接打开后<strong>只有上传文件功能</strong>，对方看不到你的仓库列表与博客，收到的文件会自动私密归档到指定文件夹。</p>
              <form className="dropModalForm" onSubmit={handleCreateDrop}>
                <div className="dropFormGrid">
                  <label>
                    收件标题
                    <input
                      type="text"
                      required
                      maxLength={80}
                      disabled={dropCreating}
                      value={dropTitle}
                      onChange={e=>setDropTitle(e.target.value)}
                      placeholder="例如：实验三报告提交"
                    />
                  </label>
                  <label>
                    归档文件夹
                    <select
                      disabled={dropCreating}
                      value={dropFolderId}
                      onChange={e=>setDropFolderId(e.target.value)}
                    >
                      <option value="">仓库根目录</option>
                      {folders.map(f=>(
                        <option key={f.id} value={f.id}>{f.name}</option>
                      ))}
                    </select>
                  </label>
                </div>
                <label>
                  给上传者的说明（选填）
                  <input
                    type="text"
                    maxLength={200}
                    disabled={dropCreating}
                    value={dropNote}
                    onChange={e=>setDropNote(e.target.value)}
                    placeholder="例如：请上传 PDF 格式，文件名写学号+姓名"
                  />
                </label>
                <div className="dropFormGrid threeCol">
                  <label>
                    链接有效期
                    <select disabled={dropCreating} value={dropHours} onChange={e=>setDropHours(Number(e.target.value))}>
                      <option value={24}>24 小时</option>
                      <option value={72}>3 天</option>
                      <option value={168}>7 天</option>
                      <option value={720}>30 天</option>
                    </select>
                  </label>
                  <label>
                    最多接收份数
                    <select disabled={dropCreating} value={dropMaxFiles} onChange={e=>setDropMaxFiles(Number(e.target.value))}>
                      <option value={0}>不限份数</option>
                      <option value={1}>仅限 1 份</option>
                      <option value={5}>最多 5 份</option>
                      <option value={20}>最多 20 份</option>
                      <option value={50}>最多 50 份</option>
                    </select>
                  </label>
                  <label>
                    全部文件共用总容量
                    <select disabled={dropCreating} value={dropMaxMb} onChange={e=>setDropMaxMb(Number(e.target.value))}>
                      <option value={10}>10 MiB</option>
                      <option value={25}>25 MiB</option>
                      <option value={1024}>1 GiB</option>
                      <option value={10240}>10 GiB</option>
                      <option value={640000}>625 GiB</option>
                    </select>
                  </label>
                </div>
                {dropError&&<p role="status">{dropError}</p>}
                <div className="end">
                  <button type="button" className="outline" disabled={dropsLoading} onClick={refreshDrops}>
                    <RefreshCw size={14} className={dropsLoading?"spinIcon":""}/>刷新列表
                  </button>
                  <button type="submit" className="solid" disabled={dropCreating}>
                    <Inbox size={15}/>{dropCreating?"生成中…":"生成并复制收件链接"}
                  </button>
                </div>
              </form>

              <div className="dropListSection">
                <div className="dropListHead">
                  <h3>生效中的收件链接</h3>
                  <span>{dropsLoading?"加载中…":`${drops.length} 条`}</span>
                </div>
                {dropsLoading&&!drops.length?(
                  <div className="dropListEmpty">正在读取有效收件链接…</div>
                ):!drops.length?(
                  <div className="dropListEmpty">还没有生效中的收件链接，点击上方「生成并复制收件链接」即可创建。</div>
                ):(
                  <div className="dropList">
                    {drops.map(d=>{
                      const shareUrl=d.shareUrl;
                      const isRevoking=dropRevokingId===d.id;
                      return (
                        <div className="dropItemCard" key={d.id}>
                          <div className="dropItemTop">
                            <strong>{d.title}</strong>
                            <span className="dropFolderTag"><FolderIcon size={12}/>{d.folderName||"仓库根目录"}</span>
                          </div>
                          {d.note&&<p className="dropItemNote">{d.note}</p>}
                          <div className="dropItemMeta">
                            <span><Clock size={12}/>{formatDropExpiry(d.expiresAt)}</span>
                            <span>·</span>
                            <span>{d.maxFiles>0?`已收 ${d.uploadedCount} / ${d.maxFiles} 份`:`已收 ${d.uploadedCount} 份`}</span>
                            <span>·</span>
                            <span>{d.totalBytes || d.sharedBudget ? "共用总容量 " : "单文件上限 "}{d.maxFileMb % 1024 === 0 ? (d.maxFileMb / 1024)+" GiB" : d.maxFileMb+" MiB"}</span>
                          </div>
                          <div className="dropItemActions">
                            <button
                              type="button"
                              className="outline miniCopyBtn"
                              onClick={()=>copyOrPromptLink(shareUrl,`「${d.title}」的收件链接`)}
                            >
                              <Copy size={13}/>复制链接
                            </button>
                            <a className="outline miniCopyBtn" href={shareUrl} target="_blank" rel="noreferrer">
                              <ExternalLink size={13}/>打开页面
                            </a>
                            <button
                              type="button"
                              className="outline miniCopyBtn dropRevokeBtn"
                              disabled={Boolean(dropRevokingId)}
                              onClick={()=>handleRevokeDrop(d)}
                            >
                              <Trash2 size={13}/>{isRevoking?"撤销中…":"撤销"}
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          )
        ):preview?(
          <>
            <div className={"previewBody kind-"+preview.kind}>
              {preview.loading?(
                <div className="previewFallback previewLoading">
                  <RefreshCw size={24} className="spinIcon"/>
                  <strong>
                    正在加载预览
                    {preview.transfer&&preview.transfer.percent!==null?` · ${preview.transfer.percent}%`:"…"}
                  </strong>
                  <small>{preview.item.name}</small>
                  {preview.transfer&&(
                    <div className="previewProgressWrap">
                      <progress
                        className={"transferBar"+(preview.transfer.percent===null?" isIndeterminate":"")}
                        max={100}
                        value={preview.transfer.percent===null?undefined:preview.transfer.percent}
                      />
                      <div className="transferMeta previewProgressMeta">
                        {preview.transfer.totalBytes&&preview.transfer.totalBytes>0&&(
                          <span>{sizeText(Math.min(preview.transfer.totalBytes,preview.transfer.loadedBytes||0))} / {sizeText(preview.transfer.totalBytes)}</span>
                        )}
                        {speedText(preview.transfer.speedBps)&&<span>{speedText(preview.transfer.speedBps)}</span>}
                        {etaText(preview.transfer.etaSeconds)&&<span>{etaText(preview.transfer.etaSeconds)}</span>}
                      </div>
                    </div>
                  )}
                </div>
              ):preview.error?(
                <div className="previewFallback">
                  <FileText size={28}/>
                  <strong>预览加载失败</strong>
                  <small>{preview.error}</small>
                  <button className="btn" onClick={()=>openFilePreview(preview.item)}>重试预览</button>
                </div>
              ):preview.kind==="pdf"&&preview.url?(
                <PdfPreview key={preview.url} url={preview.url} name={preview.item.name}/>
              ):preview.kind==="image"&&preview.url?(
                <button
                  type="button"
                  className="previewImageTrigger"
                  onClick={()=>{setImageZoom(0);setImageFull(true)}}
                  aria-label="独立全屏查看图片"
                  title="点击独立全屏查看"
                >
                  <img className="previewImage" key={preview.url} src={preview.url} onError={e=>mediaPreviewFailed(e.currentTarget.src)} alt={preview.item.name}/>
                </button>
              ):preview.kind==="video"&&preview.url?(
                <video className="previewVideo" key={preview.url} src={preview.url} onError={e=>mediaPreviewFailed(e.currentTarget.src)} controls playsInline/>
              ):preview.kind==="audio"&&preview.url?(
                <div className="previewAudioWrap">
                  <Clapperboard size={34}/>
                  <strong>{preview.item.name}</strong>
                  <audio className="previewAudio" key={preview.url} src={preview.url} onError={e=>mediaPreviewFailed(e.currentTarget.src)} controls/>
                </div>
              ):preview.kind==="text"?(
                <div className="previewTextWrap">
                  {preview.truncated&&<p className="previewTruncHint">文件较长，已展示前 400,000 字符；如需完整内容请点击下方下载。</p>}
                  <pre className="previewText">{preview.text}</pre>
                </div>
              ):(
                <div className="previewFallback">
                  <Package size={32}/>
                  <strong>{preview.item.size>limitForPreview?"大文件请下载后打开":"暂不支持直接在线预览此格式"}</strong>
                  <small>可点击下方「下载原文件」保存到本地打开查看。</small>
                </div>
              )}
            </div>
            {downloadingId===preview.item.id&&taskTransfer&&(
              <div className="previewDownloadBanner">
                <TransferBarCard transfer={taskTransfer} compact/>
              </div>
            )}
            <div className="end previewFooter">
              {preview.url&&preview.kind==="pdf"&&(
                <a className="outline"
                  href={"./reader.html?v=aurora1#"+(preview.item.isPublic?"file="+encodeURIComponent(preview.item.id)+"&name="+encodeURIComponent(preview.item.name):"blob="+encodeURIComponent(preview.url))}
                  target={preview.item.isPublic?"_self":"_blank"} rel="noreferrer">
                  <ExternalLink size={15}/>独立阅读
                </a>
              )}
              {preview.url&&preview.kind==="image"&&(
                <button
                  type="button"
                  className="outline"
                  onClick={()=>{setImageZoom(0);setImageFull(true)}}
                >
                  <Maximize2 size={15}/>独立查看
                </button>
              )}
              {preview.item.isPublic&&(
                <button
                  type="button"
                  className="outline"
                  onClick={()=>copyOrPromptLink(getPublicUrl("files",preview.item),"公开链接")}
                >
                  <Link2 size={15}/>复制公开链接
                </button>
              )}
              <button
                type="button"
                className="solid"
                disabled={!preview.blob&&(Boolean(downloadingId)||batchBusy)}
                onClick={()=>{
                  if(preview.blob)saveBlobLocally(preview.blob,preview.item.name);
                  else handleDownloadFile(preview.item);
                }}
              >
                {downloadingId===preview.item.id?<RefreshCw size={15} className="spinIcon"/>:<Download size={15}/>}
                {downloadingId===preview.item.id?"正在下载…":"下载原文件"}
              </button>
            </div>
          </>
        ):removeList?(
          <>
            {removeList.length===1?(
              <p>删除「{removeList[0].name}」后将无法恢复{removeList[0].isPublic?"，分享链接也将失效":""}。</p>
            ):(
              <>
                <p>
                  即将永久删除所选的 <b>{removeList.length}</b> {unitLabel}
                  {removeList.some(x=>x.isPublic)?`，其中 ${removeList.filter(x=>x.isPublic).length} 项的分享链接也将失效`:""}
                  ，此操作无法恢复。
                </p>
                <ul className="removePreview">
                  {removeList.slice(0,6).map(x=><li key={x.id}>{x.name}{x.isPublic?"（公开）":""}</li>)}
                  {removeList.length>6&&<li>… 以及另外 {removeList.length-6} 项</li>}
                </ul>
              </>
            )}
            <div className="end">
              <button className="outline" disabled={saving} onClick={closeModal}>取消</button>
              <button className="danger" disabled={saving} onClick={confirmRemove}>{saving?"删除中…":removeList.length>1?`确认删除（${removeList.length}）`:"确认删除"}</button>
            </div>
          </>
        ):batchLinks?(
          <>
            <p className="batchShareHint">所有链接均已设为公开，访客无需登录即可直接打开或下载：</p>
            <div className="batchLinksList">
              {batchLinks.map(item=>(
                <div className="batchLinkRow" key={item.id}>
                  <div className="batchLinkMeta">
                    <strong>{item.name}</strong>
                    <code>{item.url}</code>
                  </div>
                  <button
                    type="button"
                    className="outline miniCopyBtn"
                    onClick={()=>copyOrPromptLink(item.url,"「"+item.name+"」的公开链接")}
                  >
                    <Copy size={13}/>复制
                  </button>
                </div>
              ))}
            </div>
            <div className="end">
              <button
                type="button"
                className="outline"
                onClick={()=>copyOrPromptLink(batchLinks.map(x=>x.url).join("\n"),"全部纯链接")}
              >
                仅复制链接
              </button>
              <button
                type="button"
                className="solid"
                onClick={()=>copyOrPromptLink(batchLinks.map(x=>`${x.name}\n${x.url}`).join("\n\n"),"全部名称与链接")}
              >
                <Copy size={15}/>一键复制全部
              </button>
            </div>
          </>
        ):note&&(editing?(
          <form onSubmit={e=>{e.preventDefault();saveNote()}}>
            <label>标题<input required maxLength={300} value={note.name} onChange={e=>setNote({...note,name:e.target.value})}/></label>
            <label>正文<textarea required maxLength={120000} rows={12} value={note.text} onChange={e=>setNote({...note,text:e.target.value})}/></label>
            <div className="end"><button className="solid" disabled={saving}>{saving?"保存中…":"保存笔记"}</button></div>
          </form>
        ):(
          <>
            <div className="noteReadHead">
              <h3>{note.name}</h3>
              {ready&&activeNoteEntry?(
                <button
                  type="button"
                  disabled={anyBusy}
                  className={"visPill "+(note.isPublic?"isPublic":"isPrivate")}
                  onClick={()=>handleToggleVisibility(activeNoteEntry)}
                  title={note.isPublic?"点击改回私密":"点击设为公开"}
                >
                  {note.isPublic?<Globe size={12}/>:<Lock size={12}/>}
                  <span>{togglingId===activeNoteEntry.id?"同步中…":note.isPublic?"公开":"私密"}</span>
                </button>
              ):(
                <span className={"visPill staticPill "+(note.isPublic?"isPublic":"isPrivate")}>
                  {note.isPublic?<Globe size={12}/>:<Lock size={12}/>}
                  <span>{note.isPublic?"公开":"私密"}</span>
                </span>
              )}
            </div>
            <article>{note.text}</article>
            <div className="end">
              <button className="outline" onClick={()=>downloadNote(note,ready).catch(e=>setNotice(e.message))}>
                <Download size={15}/>下载 MD
              </button>
              {note.id&&note.isPublic&&(
                <button className="outline" onClick={()=>copyOrPromptLink(getPublicUrl("notes",note),"公开链接")}>
                  <Link2 size={15}/>复制公开链接
                </button>
              )}
              {ready&&<button className="solid" onClick={()=>setEditing(true)}>编辑笔记</button>}
            </div>
          </>
        ))}
      </div>
      )}
    </dialog>
  </>;
}
