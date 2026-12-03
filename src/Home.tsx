"use client";
import {useState,useEffect,useRef,useCallback,useLayoutEffect,type MouseEvent,type DragEvent,type ChangeEvent} from "react";
import {
  Layers,HardDrive,BookOpen,LockKeyhole,Globe,Lock,FolderOpen,FileText,
  Image as ImageIcon,Clapperboard,Package,Upload,Search,Download,
  Trash2,X,Plus,AlignLeft,CloudUpload,RefreshCw,NotebookPen,
  ChevronDown,Folder as FolderIcon,FolderPlus,FolderInput,ChevronRight,
  ImagePlus,RotateCcw,Maximize2,Minimize2,SlidersHorizontal,Share2,Check,Link2,Copy
} from "lucide-react";

import {FolderDialog,type FolderAction,type Folder} from "../components/folder-dialog";
import {
  request, readList as entries, readPublicCatalog, readPublicNote,
  uploadFile, download, downloadNote, downloadBatch,
  setVisibility, setVisibilityBatch, deleteItemsBatch, moveItemsBatch, getPublicUrl
} from "./storage";
import {
  loadHeroCover,saveHeroCover,clearHeroCover,prepareHeroCover,resolveCoverMode,
  type HeroCover,type CoverFit,type CoverPos
} from "./cover";

type Entry={folderId?:string,id:string,name:string,size:number,date:string,sha?:string,isPublic?:boolean,publicPath?:string};
type Note={id?:string,name:string,text:string,folderId?:string,isPublic?:boolean,publicPath?:string};
type ShareLinkItem={id:string,name:string,url:string};
type Section="files"|"notes";
type VisFilter="all"|"private"|"public";

const types=[
  {name:"文档资料",short:"DOCS",icon:FileText,color:"sprout",ext:/^(pdf|docx?|pptx?|xlsx?|txt|md|csv|rtf|epub|od[tps])$/i},
  {name:"图片素材",short:"IMAGES",icon:ImageIcon,color:"sky",ext:/^(jpe?g|png|gif|webp|svg|heic|heif|bmp|tiff?|avif|raw)$/i},
  {name:"影音文件",short:"MEDIA",icon:Clapperboard,color:"peach",ext:/^(mp[34]|mov|wav|m4[av]|aac|flac|ogg|avi|webm|mkv)$/i},
  {name:"其他文件",short:"OTHERS",icon:Package,color:"wisteria",ext:/.*/}
];
const typeOf=(s:string)=>{const ext=s.includes(".")?s.split(".").pop()||"":"";return types.find(t=>t.ext.test(ext))!};
const sizeText=(n:number)=>{if(n<1024)return n+" B";const i=Math.min(4,Math.floor(Math.log(n)/Math.log(1024)));return (n/1024**i).toFixed(i===1?0:1)+" "+["B","KB","MB","GB","TB"][i]};
const fmt=(s:string)=>new Date(s).toLocaleDateString("zh-CN",{year:"numeric",month:"2-digit",day:"2-digit"});
function body(method:string,data:unknown){return {method,headers:{"Content-Type":"application/json"},body:JSON.stringify(data)}}

const fitLabels:Record<CoverFit,string>={auto:"智能适配",cover:"铺满裁切",contain:"完整显示"};
const posLabels:Record<CoverPos,string>={center:"居中",top:"偏上",bottom:"偏下"};

function DefaultHeroArtwork({cloud}:{cloud:boolean}){
  return (
    <div className="heroDefaultArt" aria-hidden="true">
      <svg className="heroArtSvg" viewBox="0 0 640 400" preserveAspectRatio="xMidYMid slice">
        <defs>
          <linearGradient id="wuyan-base" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor={cloud?"#dff3e7":"#e5f2ea"}/>
            <stop offset="52%" stopColor={cloud?"#e8f1fa":"#eceff9"}/>
            <stop offset="100%" stopColor={cloud?"#f9ede4":"#eef5e5"}/>
          </linearGradient>
          <radialGradient id="wuyan-leaf-a" cx="20%" cy="24%" r="52%">
            <stop offset="0%" stopColor="#6edba0" stopOpacity="0.46"/>
            <stop offset="100%" stopColor="#6edba0" stopOpacity="0"/>
          </radialGradient>
          <radialGradient id="wuyan-leaf-b" cx="82%" cy="22%" r="48%">
            <stop offset="0%" stopColor="#85c8f8" stopOpacity="0.40"/>
            <stop offset="100%" stopColor="#85c8f8" stopOpacity="0"/>
          </radialGradient>
          <radialGradient id="wuyan-leaf-c" cx="76%" cy="84%" r="50%">
            <stop offset="0%" stopColor="#ffc59e" stopOpacity="0.38"/>
            <stop offset="100%" stopColor="#ffc59e" stopOpacity="0"/>
          </radialGradient>
          <radialGradient id="wuyan-leaf-d" cx="24%" cy="86%" r="46%">
            <stop offset="0%" stopColor="#c4ec84" stopOpacity="0.36"/>
            <stop offset="100%" stopColor="#c4ec84" stopOpacity="0"/>
          </radialGradient>
          <linearGradient id="wuyan-ribbon-1" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#ffffff" stopOpacity="0.74"/>
            <stop offset="50%" stopColor="#d4f3e0" stopOpacity="0.38"/>
            <stop offset="100%" stopColor="#e2effd" stopOpacity="0.46"/>
          </linearGradient>
          <linearGradient id="wuyan-ribbon-2" x1="0%" y1="100%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="#c7eed3" stopOpacity="0.42"/>
            <stop offset="54%" stopColor="#ffffff" stopOpacity="0.66"/>
            <stop offset="100%" stopColor="#ffe5d0" stopOpacity="0.38"/>
          </linearGradient>
        </defs>
        <rect width="640" height="400" fill="url(#wuyan-base)"/>
        <rect width="640" height="400" fill="url(#wuyan-leaf-a)"/>
        <rect width="640" height="400" fill="url(#wuyan-leaf-b)"/>
        <rect width="640" height="400" fill="url(#wuyan-leaf-c)"/>
        <rect width="640" height="400" fill="url(#wuyan-leaf-d)"/>
        <path d="M-40 166 C110 74, 260 228, 434 118 C535 54, 608 78, 680 42 L680 264 C560 318, 420 210, 266 286 C140 348, 36 300, -40 260 Z" fill="url(#wuyan-ribbon-1)"/>
        <path d="M-30 330 C130 236, 290 364, 470 256 C552 206, 616 218, 670 194 L670 430 L-30 430 Z" fill="url(#wuyan-ribbon-2)"/>
        <circle cx="508" cy="108" r="66" fill="#ffffff" fillOpacity="0.34"/>
        <circle cx="508" cy="108" r="38" fill="#ffffff" fillOpacity="0.60"/>
      </svg>
      <div className="heroFloatStack">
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
      </div>
    </div>
  );
}

export default function Home({ready,hasSavedVault=false,restoring=false,onLogin}:{ready:boolean,hasSavedVault?:boolean,restoring?:boolean,onLogin:()=>void}){
  const [section,setSection]=useState<Section>("files"),[files,setFiles]=useState<Entry[]>([]),[notes,setNotes]=useState<Entry[]>([]);
  const [category,setCat]=useState(""),[q,setQ]=useState(""),[sort,setSort]=useState("date"),[visFilter,setVisFilter]=useState<VisFilter>("all");
  const [busy,setBusy]=useState(false),[loaded,setLoaded]=useState(false),[loadError,setLoadError]=useState("");
  const [progress,setProgress]=useState(""),[notice,setNotice]=useState(""),[drag,setDrag]=useState(false);
  const [removeList,setRemoveList]=useState<Entry[]|null>(null),[note,setNote]=useState<Note|null>(null),[batchLinks,setBatchLinks]=useState<ShareLinkItem[]|null>(null);
  const [editing,setEditing]=useState(false),[saving,setSaving]=useState(false),[batchBusy,setBatchBusy]=useState(false),[togglingId,setTogglingId]=useState("");
  const picker=useRef<HTMLInputElement>(null),coverPicker=useRef<HTMLInputElement>(null),list=useRef<HTMLElement>(null),lock=useRef(false),seq=useRef(0),modal=useRef<HTMLDialogElement>(null);
  const [folders,setFolders]=useState<Folder[]>([]),[noteFolders,setNoteFolders]=useState<Folder[]>([]),[folderId,setFolderId]=useState(""),[selected,setSelected]=useState<string[]>([]),[folderAction,setFolderAction]=useState<FolderAction|null>(null);
  const [cover,setCover]=useState<HeroCover|null>(null),[coverDrag,setCoverDrag]=useState(false),[coverBusy,setCoverBusy]=useState(false);
  const [sortOpen,setSortOpen]=useState(false);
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

  useEffect(()=>{
    let active=true;
    loadHeroCover().then(saved=>{if(active&&saved)setCover(saved)}).catch(()=>{});
    return ()=>{active=false};
  },[]);

  async function applyCoverFile(file:File|undefined){
    if(!file||coverBusy)return;
    setCoverBusy(true);
    try{
      const next=await prepareHeroCover(file);
      await saveHeroCover(next);
      setCover(next);
      const mode=resolveCoverMode(next);
      setNotice(mode==="contain"?"已更新封面，已自动切换为完整自适应展示":"已更新主卡片封面图片");
    }catch(err){
      setNotice((err as Error).message||"封面图片加载失败");
    }finally{
      setCoverBusy(false);
    }
  }

  async function cycleCoverFit(){
    if(!cover)return;
    const order:CoverFit[]=["auto","cover","contain"];
    const nextFit=order[(order.indexOf(cover.fit)+1)%order.length];
    const next={...cover,fit:nextFit};
    setCover(next);
    try{await saveHeroCover(next)}catch{}
  }

  async function cycleCoverPos(){
    if(!cover)return;
    const order:CoverPos[]=["center","top","bottom"];
    const nextPos=order[(order.indexOf(cover.pos)+1)%order.length];
    const next={...cover,pos:nextPos};
    setCover(next);
    try{await saveHeroCover(next)}catch{}
  }

  async function resetCover(){
    setCover(null);
    await clearHeroCover();
    setNotice("已恢复默认玻璃视觉封面");
  }

  function handleCoverDrop(e:DragEvent<HTMLDivElement>){
    e.preventDefault();
    e.stopPropagation();
    setCoverDrag(false);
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

  const openNote=useCallback(async(id:string,publicPath?:string)=>{
    try{
      const n=ready
        ? await request<Note>("notes/"+id)
        : await readPublicNote(id,publicPath);
      setEditing(false);
      setBatchLinks(null);
      setRemoveList(null);
      setNote(n);
    }catch(err){
      setNotice((err as Error).message);
    }
  },[ready]);

  const reload=useCallback(async(kind:Section)=>{
    if(restoring){setLoadError("正在恢复登录状态…");setLoaded(false);return;}
    const token=++seq.current;setLoadError("");setLoaded(false);
    try{
      if(!ready){
        const pub=await readPublicCatalog();
        if(token!==seq.current)return;
        setFiles(pub.files);
        setNotes(pub.notes);
        setFolders(pub.folders.sort((a:Folder,b:Folder)=>a.name.localeCompare(b.name,"zh")));
        setNoteFolders(pub.noteFolders.sort((a:Folder,b:Folder)=>a.name.localeCompare(b.name,"zh")));
        setLoaded(true);
        return;
      }
      if(kind==="files"){
        const [data,dirs]=await Promise.all([entries("files"),entries("folders")]);
        if(token!==seq.current)return;
        setFiles(data.map((f:Entry)=>({...f,folderId:f.folderId??"",isPublic:Boolean(f.isPublic)})));
        setFolders(dirs.sort((a:Folder,b:Folder)=>a.name.localeCompare(b.name,"zh")));
      }else{
        const [data,dirs]=await Promise.all([entries("notes"),entries("noteFolders")]);
        if(token!==seq.current)return;
        setNotes(data.map((n:Entry)=>({...n,folderId:n.folderId??"",isPublic:Boolean(n.isPublic)})));
        setNoteFolders((dirs||[]).sort((a:Folder,b:Folder)=>a.name.localeCompare(b.name,"zh")));
      }
      setLoaded(true);
    }catch(err){if(token===seq.current)setLoadError((err as Error).message)}
  },[ready,restoring]);

  useEffect(()=>{
    if(!routeNoteId||!loaded||section!=="notes")return;
    const targetId=routeNoteId;
    setRouteNoteId("");
    const found=notes.find(n=>n.id===targetId);
    if(found)openNote(found.id,found.publicPath);
    else if(ready)openNote(targetId);
    else setNotice("该笔记不存在或未设为公开，登录后可查看私密笔记。");
  },[routeNoteId,loaded,section,notes,ready,openNote]);

  const directoryScroll=useRef<number|null>(null);
  const listingTitle=useRef<HTMLHeadingElement>(null);
  const readRoute=useCallback(()=>{
    const hash=location.hash;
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
    setSelected([]);lastClickedId.current="";setFolderAction(null);setQ("");setCat("");setVisFilter("all");setNote(null);setRemoveList(null);setBatchLinks(null);
  },[]);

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

  const modalOpen=Boolean(note||removeList||batchLinks);
  useEffect(()=>{
    if(modalOpen&&!modal.current?.open)modal.current?.showModal();
    else if(!modalOpen)modal.current?.close();
  },[modalOpen]);

  const closeModal=()=>{setNote(null);setRemoveList(null);setBatchLinks(null)};

  async function upload(all:File[]){
    if(!ready){onLogin();return;}
    if(lock.current||!all.length)return;
    lock.current=true;setBusy(true);const failed:string[]=[];
    for(const [index,file] of all.entries()){
      const prefix=(index+1)+"/"+all.length+" · "+file.name;
      setProgress(prefix);
      try{await uploadFile(file,folderId,n=>setProgress(prefix+" · "+n+"%"))}
      catch(e){failed.push(file.name+"（"+(e as Error).message+"）")}
    }
    setProgress("");setBusy(false);lock.current=false;
    setNotice(failed.length?"上传失败："+failed.join("、"):"已上传 "+all.length+" 个文件（默认私密）");
    if(section==="files")await reload("files");
  }

  async function saveNote(){
    if(!note||saving)return;
    setSaving(true);
    try{
      await request("notes"+(note.id?"/"+note.id:""),body(note.id?"PUT":"POST",{name:note.name.trim(),text:note.text,folderId:note.id?note.folderId:folderId}));
      setNote(null);
      setNotice(note.id?"笔记已保存":"笔记已创建（默认私密）");
      await reload("notes");
    }catch(err){setNotice((err as Error).message)}
    finally{setSaving(false)}
  }

  async function confirmRemove(){
    if(!removeList?.length||saving)return;
    setSaving(true);
    const targets=[...removeList];
    try{
      const res=await deleteItemsBatch(section,targets,msg=>setProgress(msg));
      setProgress("");
      setRemoveList(null);
      setSelected(curr=>curr.filter(id=>!targets.some(t=>t.id===id)));
      const unit=section==="files"?"个文件":"篇笔记";
      setNotice(
        res.unpublished>0
          ? `已删除 ${res.deleted} ${unit}，并同步移除 ${res.unpublished} 项公开副本`
          : `已删除 ${res.deleted} ${unit}`
      );
      await reload(section);
    }catch(err){
      setProgress("");
      setNotice((err as Error).message);
    }finally{setSaving(false)}
  }

  async function handleToggleVisibility(item:Entry){
    if(!ready){onLogin();return;}
    if(togglingId||batchBusy)return;
    const makePublic=!item.isPublic;
    const kindLabel=section==="files"?"文件":"笔记";
    const msg=makePublic
      ? `将${kindLabel}「${item.name}」设为公开？未登录访客也能在网站上看到并访问它（公开仓库的 Git 提交历史可能保留旧记录）。`
      : `将${kindLabel}「${item.name}」改回私密？未登录访客将无法再在网站上看到它。`;
    if(!confirm(msg))return;

    setTogglingId(item.id);
    try{
      await setVisibility(section,item,makePublic);
      setNotice(makePublic?`已将「${item.name}」设为公开`:`已将「${item.name}」改回私密`);
      if(note?.id===item.id)setNote(curr=>curr?{...curr,isPublic:makePublic}:curr);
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
    if(!confirm(`「${item.name}」当前为私密，是否将其设为公开并复制公开链接？（公开仓库历史可能保留已发布的版本）`))return;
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
  const globalSearch=!folderId&&Boolean((cloud&&category)||q.trim()||(ready&&visFilter!=="all"));
  const visibleFolders=!folderId&&!(cloud&&category)&&visFilter==="all"
    ? activeFolders.filter(f=>f.name.toLocaleLowerCase().includes(q.trim().toLocaleLowerCase()))
    : [];
  const shown=items
    .filter(x=>globalSearch||(x.folderId||"")===folderId)
    .filter(x=>!ready||visFilter==="all"||(visFilter==="public"?Boolean(x.isPublic):!x.isPublic))
    .filter(x=>(!cloud||!category||typeOf(x.name).name===category)&&x.name.toLocaleLowerCase().includes(q.trim().toLocaleLowerCase()))
    .sort((a,b)=>sort==="name"?a.name.localeCompare(b.name,"zh"):sort==="size"?b.size-a.size:b.date.localeCompare(a.date));

  const selectedEntries=shown.filter(x=>selected.includes(x.id));
  const selectedShown=selectedEntries.map(x=>x.id);
  const selectedPrivateCount=selectedEntries.filter(x=>!x.isPublic).length;
  const selectedPublicCount=selectedEntries.filter(x=>x.isPublic).length;
  const publicCount=items.filter(x=>x.isPublic).length;
  const privateCount=items.length-publicCount;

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
      ? `将选中的 ${toChange.length} ${kindLabel}批量设为公开？未登录访客将可在网站浏览与访问（公开仓库历史可能保留旧记录）。`
      : `将选中的 ${toChange.length} ${kindLabel}批量改回私密？未登录访客将无法再看到这些项目。`;
    if(!confirm(msg))return;

    setBatchBusy(true);
    try{
      const res=await setVisibilityBatch(section,toChange,makePublic,m=>setProgress(m));
      setProgress("");
      setSelected([]);
      setNotice(makePublic?`已批量将 ${res.changed} ${kindLabel}设为公开`:`已批量将 ${res.changed} ${kindLabel}改回私密`);
      await reload(section);
    }catch(err){
      setProgress("");
      setNotice((err as Error).message);
    }finally{
      setBatchBusy(false);
    }
  }

  async function handleBatchDownload(){
    if(batchBusy||!selectedEntries.length)return;
    setBatchBusy(true);
    try{
      const failed=await downloadBatch(section,selectedEntries,ready,m=>setProgress(m));
      setProgress("");
      const kindLabel=cloud?"个文件":"篇笔记";
      setNotice(
        failed.length
          ? `部分下载失败：${failed.join("、")}`
          : `已开始下载 ${selectedEntries.length} ${kindLabel}`
      );
    }catch(err){
      setProgress("");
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
    if(!confirm(`所选 ${selectedEntries.length} 项中有 ${privateItems.length} ${kindLabel}当前为私密，是否先批量设为公开并汇总全部公开链接？（公开仓库历史可能保留已发布的版本）`))return;

    setBatchBusy(true);
    try{
      const res=await setVisibilityBatch(section,selectedEntries,true,m=>setProgress(m));
      setProgress("");
      await reload(section);
      if(res.links.length===1){
        await copyOrPromptLink(res.links[0].url,"公开链接");
      }else{
        setNote(null);setRemoveList(null);setBatchLinks(res.links);
        setNotice(`已批量公开 ${res.changed} 项并汇总 ${res.links.length} 条链接`);
      }
    }catch(err){
      setProgress("");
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

  async function moveItems(ids:string[],target:string){
    await moveItemsBatch(section,ids,target);
    setSelected([]);
    await reload(section);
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
  const rootHash=cloud?"#files":"#blog";
  const folderHashPrefix=cloud?"#folder/":"#blog-folder/";
  const unitLabel=cloud?"个文件":"篇笔记";
  const activeNoteEntry=note?.id?notes.find(n=>n.id===note.id):undefined;
  const anyBusy=busy||batchBusy||Boolean(togglingId);

  return <>
    <div className="ambientBg" aria-hidden="true">
      <svg className="ambientRibbons" viewBox="0 0 1440 900" preserveAspectRatio="xMidYMid slice">
        <defs>
          <linearGradient id="bg-silk-a" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#6edca0" stopOpacity="0.28"/>
            <stop offset="52%" stopColor="#bfe88c" stopOpacity="0.22"/>
            <stop offset="100%" stopColor="#8cc8fb" stopOpacity="0.26"/>
          </linearGradient>
          <linearGradient id="bg-silk-b" x1="100%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor="#ffcaa2" stopOpacity="0.24"/>
            <stop offset="52%" stopColor="#86d8b8" stopOpacity="0.22"/>
            <stop offset="100%" stopColor="#b4c0ff" stopOpacity="0.22"/>
          </linearGradient>
          <linearGradient id="bg-silk-c" x1="0%" y1="50%" x2="100%" y2="50%">
            <stop offset="0%" stopColor="#a7e29a" stopOpacity="0.20"/>
            <stop offset="54%" stopColor="#9ed3f8" stopOpacity="0.18"/>
            <stop offset="100%" stopColor="#ffc6b4" stopOpacity="0.22"/>
          </linearGradient>
        </defs>
        <path d="M-120 250 C220 80, 540 350, 880 175 C1140 40, 1340 120, 1560 65 L1560 390 C1280 460, 1020 310, 720 430 C420 550, 160 440, -120 490 Z" fill="url(#bg-silk-a)"/>
        <path d="M-100 660 C240 500, 560 760, 920 590 C1180 470, 1360 540, 1560 470 L1560 960 L-100 960 Z" fill="url(#bg-silk-b)"/>
        <path d="M180 -60 C460 150, 740 80, 1060 280 C1260 400, 1390 360, 1540 320 L1540 540 C1280 610, 1020 480, 740 560 C420 650, 180 480, -80 560 L-80 -60 Z" fill="url(#bg-silk-c)"/>
      </svg>
      <span className="orb orbSprout"/><span className="orb orbLime"/><span className="orb orbSkyMist"/><span className="orb orbBlossom"/><span className="orb orbPeriwinkle"/>
    </div>
    <header>
      <div className="navwrap">
        <a className="brand" href="#files"><span className="brandicon"><Layers size={21}/></span>戊炎空间</a>
        <div className="brandline"/>
        <nav aria-label="主导航">
          <a href="#files" className={cloud?"active":""}><HardDrive/>文件仓库</a>
          <a href="#blog" className={!cloud?"active":""}><BookOpen/>个人博客</a>
        </nav>
        <span className={"private"+(ready?" online":"")}>
          {ready?<LockKeyhole size={14}/>:hasSavedVault?<LockKeyhole size={14}/>:<Globe size={14}/>}
          {ready?"已连接私人库":hasSavedVault?"口令已锁定":"公开浏览"}
        </span>
        <button className="outline navAuth" disabled={restoring} onClick={onLogin}>
          {restoring?"恢复中…":ready?(hasSavedVault?"锁定":"退出"):(hasSavedVault?"解锁":"登录")}
        </button>
      </div>
    </header>

    <main>
      <section className="hero">
        <div className="heroContent">
          <div className="overline"><i/>{cloud?"PERSONAL FILE VAULT":"PERSONAL JOURNAL"}</div>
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
            <span className="heroMark"><i/>WUYAN ARCHIVE</span>
          </div>
        </div>

        <div
          className={"heroVisual"+(coverDrag?" draggingCover":"")+(cover?" hasCover":"")}
          onDragOver={e=>{e.preventDefault();e.stopPropagation();setCoverDrag(true)}}
          onDragLeave={e=>{if(!e.currentTarget.contains(e.relatedTarget as Node))setCoverDrag(false)}}
          onDrop={handleCoverDrop}
        >
          <div className={"heroStage mode-"+effectiveCoverMode+" pos-"+(cover?.pos||"center")}>
            {cover?(
              <>
                {effectiveCoverMode==="contain"&&<img className="heroImgBackdrop" src={cover.src} alt="" aria-hidden="true"/>}
                <img className="heroImgMain" src={cover.src} alt={cover.name||"主卡片自定义图片"}/>
              </>
            ):(
              <DefaultHeroArtwork cloud={cloud}/>
            )}

            {coverDrag&&(
              <div className="coverDropOverlay">
                <ImagePlus size={26}/>
                <span>松开即可替换封面图片</span>
              </div>
            )}

            <div className="coverToolbar">
              <button
                type="button"
                className="glassChip"
                disabled={coverBusy}
                onClick={()=>coverPicker.current?.click()}
                title="从本地选择图片，支持拖入自适应展示"
              >
                <ImagePlus size={14}/>
                <span>{coverBusy?"处理中…":cover?"更换图片":"插入图片"}</span>
              </button>
              {cover&&(
                <>
                  <button
                    type="button"
                    className="glassChip iconText"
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
                    onClick={resetCover}
                    aria-label="恢复默认封面"
                    title="恢复默认封面"
                  >
                    <RotateCcw size={13}/>
                  </button>
                </>
              )}
            </div>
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
            <span className="smallstat"><HardDrive size={15}/>{loaded?sizeText(files.reduce((s,f)=>s+f.size,0)):"—"} {ready?"已使用":"公开文件"}</span>
          </div>
          <div className="grid">
            {types.map(t=>(
              <button key={t.name} className={"cat "+t.color+(category===t.name?" selected":"")} aria-pressed={category===t.name} onClick={()=>chooseType(t.name)}>
                <span className="catTop">
                  <span className="catIcon"><t.icon size={20}/></span>
                  <span className="code">{t.short}</span>
                </span>
                <span className="catName">{t.name}</span>
                <span className="count">{loaded?files.filter(x=>(!folderId||x.folderId===folderId)&&typeOf(x.name).name===t.name).length:"—"} 个文件</span>
              </button>
            ))}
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
              {(cloud&&category)||(folderId?(activeFolder?.name||"文件夹"):globalSearch?"筛选结果":cloud?(ready?"仓库根目录":"公开文件库"):(ready?"博客根目录":"公开笔记库"))} <em>{loaded?shown.length:"–"}</em>
            </h2>
          </div>
          <div className="tools">
            {ready&&(
              <div className="visTabs" role="group" aria-label="可见性筛选">
                <button type="button" className={visFilter==="all"?"active":""} onClick={()=>{setSelected([]);setVisFilter("all")}}>全部 {loaded?items.length:""}</button>
                <button type="button" className={visFilter==="private"?"active":""} onClick={()=>{setSelected([]);setVisFilter("private")}}>私密 {loaded?privateCount:""}</button>
                <button type="button" className={visFilter==="public"?"active":""} onClick={()=>{setSelected([]);setVisFilter("public")}}>公开 {loaded?publicCount:""}</button>
              </div>
            )}
            {cloud&&category&&<button className="clear" onClick={()=>setCat("")}>清除筛选 <X size={14}/></button>}
            <label className="search">
              <Search size={16}/>
              <input value={q} onChange={e=>{setSelected([]);setQ(e.target.value)}} placeholder={cloud?(folderId?"搜索此文件夹…":ready?"搜索整个仓库…":"搜索公开文件…"):(folderId?"搜索此文件夹…":ready?"搜索全部笔记…":"搜索公开笔记…")} aria-label="搜索名称"/>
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
            {ready&&!folderId&&<button className="outline" onClick={()=>setFolderAction({kind:"create"})}><FolderPlus size={16}/>新建文件夹</button>}
            {ready&&folderId&&cloud&&<button className="outline" disabled={busy||!activeFolder} onClick={()=>picker.current?.click()}><Upload size={16}/>上传到此文件夹</button>}
            {ready&&folderId&&!cloud&&<button className="outline" disabled={!activeFolder} onClick={addNote}><Plus size={16}/>写笔记到此文件夹</button>}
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
                disabled={anyBusy}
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
                    disabled={anyBusy}
                    onClick={()=>{setNote(null);setBatchLinks(null);setRemoveList(selectedEntries)}}
                  >
                    <Trash2 size={14}/>删除
                  </button>
                </>
              )}
              <button
                type="button"
                className="batchClear"
                disabled={anyBusy}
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
              <a key={f.id} href={folderHashPrefix+f.id} onClick={openDirectory}>
                <span className="folderGlyph"><FolderIcon size={18}/></span>
                <span>{f.name}</span>
                <small>{items.filter(x=>x.folderId===f.id).length} {unitLabel}</small>
              </a>
            ))}
          </div>
        )}

        <div className={"panel"+(drag?" dragging":"")} aria-busy={!loaded&&!loadError}>
          <div className="tablehead">
            <span>{cloud?"文件名称":"笔记标题"}</span>
            <span>权限</span>
            <span>{cloud?"文件大小":"正文大小"}</span>
            <span>更新时间</span>
            <span>操作</span>
          </div>
          {progress&&<div role="status" className="uploading"><CloudUpload size={18}/> {progress}</div>}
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
                      <button onClick={()=>download(x,ready).catch(e=>setNotice(e.message))}>{x.name}</button>
                    ):(
                      <button onClick={()=>openNote(x.id,x.publicPath)}>{x.name}</button>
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
                    <button aria-label={"下载 "+x.name} title="下载" onClick={()=>download(x,ready).catch(e=>setNotice(e.message))}><Download size={16}/></button>
                  ):(
                    <>
                      <button title="阅读" aria-label={"阅读 "+x.name} onClick={()=>openNote(x.id,x.publicPath)}><BookOpen size={16}/></button>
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
                  {ready&&<button className="delBtn" disabled={anyBusy} title="删除" aria-label={"删除 "+x.name} onClick={()=>{setNote(null);setBatchLinks(null);setRemoveList([x])}}><Trash2 size={15}/></button>}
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
              {!ready?(
                <div className="emptyBtns">
                  <button className="solid" onClick={onLogin}>{hasSavedVault?"口令解锁仓库":"登录私人仓库"}</button>
                </div>
              ):(!q&&visFilter==="all"&&(
                <button aria-label={cloud?"选择文件上传":"写第一篇笔记"} className="emptyAction" disabled={cloud&&busy} onClick={cloud?()=>picker.current?.click():addNote}/>
              ))}
            </div>
          )}
        </div>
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
      />
    )}
    <dialog ref={modal} onCancel={e=>{if(saving){e.preventDefault();return}closeModal()}}>
      <div className="dialogInner">
        <div className="dialogTop">
          <h2>
            {removeList?(removeList.length>1?`确认批量删除（${removeList.length} 项）`:"确认删除")
              :batchLinks?`已汇总 ${batchLinks.length} 条公开链接`
              :editing?(note?.id?"编辑笔记":"写笔记")
              :"阅读笔记"}
          </h2>
          <button aria-label="关闭" disabled={saving} onClick={closeModal}><X/></button>
        </div>

        {removeList?(
          <>
            {removeList.length===1?(
              <p>删除「{removeList[0].name}」后将无法恢复{removeList[0].isPublic?"，同时会移除对应的公开副本":""}。</p>
            ):(
              <>
                <p>
                  即将永久删除所选的 <b>{removeList.length}</b> {unitLabel}
                  {removeList.some(x=>x.isPublic)?`，其中 ${removeList.filter(x=>x.isPublic).length} 项已公开的副本也会同步移除`:""}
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
    </dialog>
  </>;
}
