"use client";
import {useState,useEffect,useRef,useCallback,useLayoutEffect,type MouseEvent} from "react";
import {Layers,HardDrive,BookOpen,LockKeyhole,FolderOpen,FileText,Image as ImageIcon,Clapperboard,Package,Upload,Search,Download,Trash2,X,Plus,AlignLeft,CloudUpload,RefreshCw,NotebookPen,ChevronDown} from "lucide-react";

import {FolderDialog,type FolderAction,type Folder} from "../components/folder-dialog";
import {Folder as FolderIcon,FolderPlus,FolderInput,ChevronRight} from "lucide-react";

type Entry={folderId?:string,id:string,name:string,size:number,date:string};
type Note={id?:string,name:string,text:string};
type Section="files"|"notes";
const types=[
 {name:"文档资料",short:"DOCS",icon:FileText,color:"violet",ext:/^(pdf|docx?|pptx?|xlsx?|txt|md|csv|rtf|epub|od[tps])$/i},
 {name:"图片素材",short:"IMAGES",icon:ImageIcon,color:"green",ext:/^(jpe?g|png|gif|webp|svg|heic|heif|bmp|tiff?|avif|raw)$/i},
 {name:"影音文件",short:"MEDIA",icon:Clapperboard,color:"orange",ext:/^(mp[34]|mov|wav|m4[av]|aac|flac|ogg|avi|webm|mkv)$/i},
 {name:"其他文件",short:"OTHERS",icon:Package,color:"blue",ext:/.*/}];
const typeOf=(s:string)=>{const ext=s.includes(".")?s.split(".").pop()||"":"";return types.find(t=>t.ext.test(ext))!};
const sizeText=(n:number)=>{if(n<1024)return n+" B";const i=Math.min(4,Math.floor(Math.log(n)/Math.log(1024)));return (n/1024**i).toFixed(i===1?0:1)+" "+["B","KB","MB","GB","TB"][i]};
const fmt=(s:string)=>new Date(s).toLocaleDateString("zh-CN",{year:"numeric",month:"2-digit",day:"2-digit"});
import {request, readList as entries, uploadFile, download, share} from "./storage";
function body(method:string,data:unknown){return {method,headers:{"Content-Type":"application/json"},body:JSON.stringify(data)}}
export default function Home({ready,onLogin}:{ready:boolean,onLogin:()=>void}){
 const [section,setSection]=useState<Section>("files"),[files,setFiles]=useState<Entry[]>([]),[notes,setNotes]=useState<Entry[]>([]);
 const [category,setCat]=useState(""),[q,setQ]=useState(""),[sort,setSort]=useState("date"),[busy,setBusy]=useState(false),[loaded,setLoaded]=useState(false),[loadError,setLoadError]=useState("");
 const [progress,setProgress]=useState(""),[notice,setNotice]=useState(""),[drag,setDrag]=useState(false),[remove,setRemove]=useState<Entry|null>(null),[note,setNote]=useState<Note|null>(null),[editing,setEditing]=useState(false),[saving,setSaving]=useState(false);
 const picker=useRef<HTMLInputElement>(null),list=useRef<HTMLElement>(null),lock=useRef(false),seq=useRef(0),modal=useRef<HTMLDialogElement>(null);
 const [folders,setFolders]=useState<Folder[]>([]),[folderId,setFolderId]=useState(""),[selected,setSelected]=useState<string[]>([]),[folderAction,setFolderAction]=useState<FolderAction|null>(null);
 const reload=useCallback(async(kind:Section)=>{if(!ready){setLoadError("登录后可管理私人文件和笔记。");return;}const token=++seq.current;setLoadError("");setLoaded(false);
 try{
  if(kind==="files"){
   const [data,dirs,moves]=await Promise.all([entries("files"),entries("folders"),Promise.resolve([] as Entry[])]);
   if(token!==seq.current)return;
   const locations=new Map(moves.map(m=>[m.id,m.folderId]));
   setFiles(data.map(f=>({...f,folderId:locations.get(f.id)??f.folderId??""})));
   setFolders(dirs.sort((a,b)=>a.name.localeCompare(b.name,"zh")));
  }else{
   const data=await entries("notes");if(token!==seq.current)return;setNotes(data);
  }
  setLoaded(true)}catch(err){if(token===seq.current)setLoadError((err as Error).message)}},[ready]);
 const directoryScroll=useRef<number|null>(null);
 const listingTitle=useRef<HTMLHeadingElement>(null);
 const readRoute=useCallback(()=>{
  const hash=location.hash;
  setFolderId(hash.startsWith("#folder/")?hash.slice(8):"");
  setSection(hash==="#blog"?"notes":"files");
  setSelected([]);setFolderAction(null);setQ("");setCat("");setNote(null);setRemove(null);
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
 useEffect(()=>{reload(section);const onVisible=()=>{if(document.visibilityState==="visible")reload(section)};document.addEventListener("visibilitychange",onVisible);return()=>document.removeEventListener("visibilitychange",onVisible)},[section,reload]);
 useEffect(()=>{if(!notice)return;const t=setTimeout(()=>setNotice(""),6500);return()=>clearTimeout(t)},[notice]);
 useEffect(()=>{if((note||remove)&&!modal.current?.open)modal.current?.showModal();else if(!note&&!remove)modal.current?.close()},[!!note,!!remove]);
 async function upload(all:File[]){if(!ready){onLogin();return;}if(lock.current||!all.length)return;lock.current=true;setBusy(true);const failed:string[]=[];
 for(const [index,file] of all.entries()){const prefix=(index+1)+"/"+all.length+" · "+file.name;setProgress(prefix);try{await uploadFile(file,folderId,n=>setProgress(prefix+" · "+n+"%"))}catch(e){failed.push(file.name+"（"+(e as Error).message+"）")}}
 setProgress("");setBusy(false);lock.current=false;setNotice(failed.length?"上传失败："+failed.join("、"):"已上传 "+all.length+" 个文件");if(location.hash!=="#blog")await reload("files")}
 async function openNote(id:string){try{const n=await request<Note>("notes/"+id);setEditing(false);setNote(n)}catch(err){setNotice((err as Error).message)}}
 async function saveNote(){if(!note||saving)return;setSaving(true);try{await request("notes"+(note.id?"/"+note.id:""),body(note.id?"PUT":"POST",{name:note.name.trim(),text:note.text}));setNote(null);setNotice("笔记已保存");await reload("notes")}catch(err){setNotice((err as Error).message)}finally{setSaving(false)}}
 async function confirmRemove(){if(!remove||saving)return;setSaving(true);try{await request(section+"/"+remove.id,{method:"DELETE"});setRemove(null);setNotice("已删除");await reload(section)}catch(err){setNotice((err as Error).message)}finally{setSaving(false)}}
 const cloud=section==="files",items=cloud?files:notes;
 const activeFolder=folders.find(f=>f.id===folderId);
 const globalSearch=cloud&&!folderId&&Boolean(category||q.trim());
 const visibleFolders=cloud&&!folderId&&!category?folders.filter(f=>f.name.toLocaleLowerCase().includes(q.trim().toLocaleLowerCase())):[];
 const shown=items.filter(x=>!cloud||globalSearch||(x.folderId||"")===folderId).filter(x=>(!category||typeOf(x.name).name===category)&&x.name.toLocaleLowerCase().includes(q.trim().toLocaleLowerCase())).sort((a,b)=>sort==="name"?a.name.localeCompare(b.name,"zh"):sort==="size"?b.size-a.size:b.date.localeCompare(a.date));
 const selectedShown=shown.filter(x=>selected.includes(x.id)).map(x=>x.id);
 async function createFolder(name:string){
  const folder=await request<Folder>("folders",body("POST",{name}));
  setFolders(current=>[...current.filter(f=>f.id!==folder.id),folder].sort((a,b)=>a.name.localeCompare(b.name,"zh")));
  if(folderAction?.kind==="create")setNotice("已创建「"+folder.name+"」");
  return folder;
 }
 async function moveFiles(ids:string[],target:string){
  const failed:string[]=[];
  for(const id of ids){
   try{await request("files/"+id+"/location",body("PUT",{folderId:target}))}
   catch{failed.push(id)}
  }
  setSelected(failed);
  await reload("files");
  if(!failed.length)setNotice("已将 "+ids.length+" 个文件移至「"+(folders.find(f=>f.id===target)?.name||(target?"新文件夹":"仓库根目录"))+"」");
  return failed;
 }
 const addNote=()=>{if(!ready){onLogin();return;}setNote({name:"",text:""});setEditing(true)};
 const browse=()=>list.current?.scrollIntoView({behavior:"smooth",block:"start"});
 const chooseType=(n:string)=>{setSelected([]);setCat(category===n?"":n);browse()};
 return <><header><div className="navwrap"><a className="brand" href="#files"><span className="brandicon"><Layers size={24}/></span>戊炎空间</a><div className="brandline"/><nav aria-label="主导航"><a href="#files" className={cloud?"active":""}><HardDrive/>文件仓库</a><a href="#blog" className={!cloud?"active":""}><BookOpen/>个人博客</a></nav><span className="private"><LockKeyhole size={14}/> 私人空间</span><button className="outline" onClick={onLogin}>{ready?"退出":"登录"}</button></div></header>
 <main><section className="hero"><div className="heroArt"/><div className="heroContent"><div className="overline"><i/>{cloud?"PERSONAL FILE VAULT":"PERSONAL JOURNAL"}</div><h1>{cloud?"我的文件仓库":"个人博客"}<span>.</span></h1><p>{cloud?"文档、图片与日常资料，随时存取，随处访问。":"把学习中的发现、项目进展和日常想法记在这里。"}</p><div className="actions"><button className="primary" disabled={cloud&&busy} onClick={cloud?()=>ready?picker.current?.click():onLogin():addNote}>{cloud?<Upload/>:<Plus/>}{cloud?(busy?"正在上传":"上传文件"):"写笔记"}</button><button className="ghost" onClick={browse}>{cloud?<FolderOpen/>:<BookOpen/>}{cloud?"浏览文件":"浏览笔记"}</button></div></div><div className="heroMark" aria-hidden="true"><span/> WUYAN ARCHIVE</div></section>
 <input type="file" multiple ref={picker} hidden onChange={e=>{const f=Array.from(e.target.files||[]);e.target.value="";upload(f)}}/>
 {cloud&&<section className="categories"><div className="sectionHead"><div><span className="eyebrow">CATEGORIES</span><h2>文件分类</h2></div><span className="smallstat"><HardDrive size={15}/>{loaded?sizeText(files.reduce((s,f)=>s+f.size,0)):"—"} 已使用</span></div>
 <div className="grid">{types.map(t=><button key={t.name} className={"cat "+t.color+(category===t.name?" selected":"")} aria-pressed={category===t.name} onClick={()=>chooseType(t.name)}><span className="catTop"><span className="catIcon"><t.icon size={22}/></span><span className="code">{t.short}</span></span><span className="catName">{t.name}</span><span className="count">{loaded?files.filter(x=>(!folderId||x.folderId===folderId)&&typeOf(x.name).name===t.name).length:"—"} 个文件</span></button>)}</div></section>}
 <section className={cloud?"listing fileListing":"listing"} ref={list} onDragOver={e=>{if(cloud){e.preventDefault();setDrag(true)}}} onDragLeave={e=>{if(!e.currentTarget.contains(e.relatedTarget as Node))setDrag(false)}} onDrop={e=>{if(cloud){e.preventDefault();setDrag(false);upload(Array.from(e.dataTransfer.files))}}}>
 <div className="sectionHead listHead"><div><span className="eyebrow">{cloud?"FILE LIBRARY":"JOURNAL"}</span><h2 ref={listingTitle} tabIndex={-1}>{category||(cloud?(folderId?(activeFolder?.name||"文件夹"):globalSearch?"搜索结果":"仓库根目录"):"全部笔记")} <em>{loaded?shown.length:"–"}</em></h2></div>
 <div className="tools">{category&&<button className="clear" onClick={()=>setCat("")}>清除筛选 <X size={14}/></button>}<label className="search"><Search size={17}/><input value={q} onChange={e=>{setSelected([]);setQ(e.target.value)}} placeholder={cloud?(folderId?"搜索此文件夹…":"搜索整个仓库…"):"搜索笔记…"} aria-label="搜索名称"/></label><label className="sorting"><select value={sort} onChange={e=>setSort(e.target.value)} aria-label="排序"><option value="date">最近更新</option><option value="name">名称顺序</option>{cloud&&<option value="size">文件大小</option>}</select><ChevronDown size={14}/></label><button className="refresh" title="刷新" aria-label="刷新" onClick={()=>reload(section)}><RefreshCw size={16}/></button></div></div>
 {cloud&&<><div className="folderTools">
  {folderId&&<div className="folderPath"><a href="#files" onClick={openDirectory}>仓库根目录</a><ChevronRight size={16}/><strong>{activeFolder?.name||"文件夹"}</strong></div>}
  {!folderId&&<button className="outline" onClick={()=>ready?setFolderAction({kind:"create"}):onLogin()}><FolderPlus size={17}/>新建文件夹</button>}
  {folderId&&<button className="outline" disabled={busy||!activeFolder} onClick={()=>ready?picker.current?.click():onLogin()}><Upload size={16}/>上传到此文件夹</button>}
  {loaded&&shown.length>0&&<label className="checkAll"><input type="checkbox" aria-label="全选当前列表" checked={selectedShown.length===shown.length} onChange={e=>setSelected(e.target.checked?shown.map(f=>f.id):[])}/>全选</label>}
  {selectedShown.length>0&&<button className="solid" onClick={()=>setFolderAction({kind:"move",ids:selectedShown})}><FolderInput size={17}/>移动到…（{selectedShown.length}）</button>}
 </div>
 {loaded&&visibleFolders.length>0&&<div className="folderGrid">{visibleFolders.map(f=><a key={f.id} href={"#folder/"+f.id} onClick={openDirectory}><FolderIcon size={21}/><span>{f.name}</span><small>{files.filter(x=>x.folderId===f.id).length} 个文件</small></a>)}</div>}</>}
 <div className={"panel"+(drag?" dragging":"")} aria-busy={!loaded&&!loadError}><div className="tablehead"><span>{cloud?"文件名称":"笔记标题"}</span><span>{cloud?"文件大小":"正文大小"}</span><span>更新时间</span><span>操作</span></div>
 {progress&&<div role="status" className="uploading"><CloudUpload size={18}/> 正在上传 {progress}</div>}
 {loadError?<div className="empty"><p>{loadError}</p><button className="outline" onClick={()=>reload(section)}>重新加载</button>{loadError.includes("登录")&&<button className="solid" onClick={onLogin}>登录私人仓库</button>}</div>:!loaded?<div className="empty">正在读取…</div>:shown.length?shown.map(x=>{const t=typeOf(x.name),Icon=cloud?t.icon:AlignLeft;return <div className="row" key={x.id}><div className="fileCell">{cloud&&<input type="checkbox" aria-label={"选择 "+x.name} checked={selected.includes(x.id)} onChange={e=>setSelected(current=>e.target.checked?[...current,x.id]:current.filter(id=>id!==x.id))}/>}<i className={"fileIcon "+(cloud?t.color:"violet")}><Icon size={18}/></i>{cloud?<div className="fileTitle"><button onClick={()=>download(x).catch(e=>setNotice(e.message))}>{x.name}</button>{globalSearch&&x.folderId&&<small>{folders.find(f=>f.id===x.folderId)?.name}</small>}</div>:<button onClick={()=>openNote(x.id)}>{x.name}</button>}</div><span>{sizeText(x.size)}</span><span>{fmt(x.date)}</span><div className="rowActions">{cloud?<button aria-label={"下载 "+x.name} title="下载" onClick={()=>download(x).catch(e=>setNotice(e.message))}><Download size={17}/></button>:<button title="阅读" onClick={()=>openNote(x.id)}><BookOpen size={17}/></button>}<button title="公开分享" aria-label={"公开分享 "+x.name} onClick={async()=>{if(!confirm("将「"+x.name+"」的当前版本发布到公开 GitHub 仓库？任何人都可读取，公开副本和历史版本可能被保留。"))return;try{const link=await share(section,x);prompt("复制公开只读链接",link)}catch(e){setNotice(e.message)}}}>分享</button><button title="删除" aria-label={"删除 "+x.name} onClick={()=>setRemove(x)}><Trash2 size={16}/></button></div></div>}):<div className="empty">{cloud?<FolderOpen size={30}/>:<NotebookPen size={30}/>}<strong>{q?"没有匹配的结果":category?"这个分类还没有文件":cloud?(folderId?"文件夹里还没有文件":folders.length?"根目录暂无散放文件":"仓库里还没有文件"):"还没有笔记"}</strong><small>{q?"试试其他关键词。":cloud?"拖入文件，或点此选择上传。":"写下第一篇学习或生活笔记。"}</small>{!q&&<button aria-label={cloud?"选择文件上传":"写第一篇笔记"} className="emptyAction" disabled={cloud&&busy} onClick={cloud?()=>ready?picker.current?.click():onLogin():addNote}/>}</div>}</div></section></main>
 <footer><span><Layers size={16}/> 戊炎空间</span><span>WUYAN / PERSONAL SPACE</span></footer>
 {notice&&<div className="toast" role="status">{notice}<button onClick={()=>setNotice("")} aria-label="关闭提示"><X size={16}/></button></div>}
 {folderAction&&<FolderDialog action={folderAction} folders={folders} onClose={()=>setFolderAction(null)} onCreate={createFolder} onMove={moveFiles}/>}
 <dialog ref={modal} onCancel={e=>{if(saving){e.preventDefault();return}setNote(null);setRemove(null)}}><div className="dialogInner"><div className="dialogTop"><h2>{remove?"确认删除":editing?(note?.id?"编辑笔记":"写笔记"):"阅读笔记"}</h2><button aria-label="关闭" disabled={saving} onClick={()=>{setNote(null);setRemove(null)}}><X/></button></div>{remove?<><p>删除「{remove.name}」后将无法恢复。</p><div className="end"><button className="outline" disabled={saving} onClick={()=>setRemove(null)}>取消</button><button className="danger" disabled={saving} onClick={confirmRemove}>确认删除</button></div></>:note&&(editing?<form onSubmit={e=>{e.preventDefault();saveNote()}}><label>标题<input required maxLength={300} value={note.name} onChange={e=>setNote({...note,name:e.target.value})}/></label><label>正文<textarea required maxLength={120000} rows={12} value={note.text} onChange={e=>setNote({...note,text:e.target.value})}/></label><button className="solid" disabled={saving}>{saving?"保存中…":"保存笔记"}</button></form>:<><h3>{note.name}</h3><article>{note.text}</article><button className="outline" onClick={()=>setEditing(true)}>编辑笔记</button></>)}</div></dialog></>
}
