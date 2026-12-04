"use client";
import {useEffect,useRef,useState} from "react";
import {X} from "lucide-react";

export type Folder={id:string,name:string};
export type FolderAction={kind:"create"}|{kind:"move",ids:string[]}|{kind:"delete",folder:Folder,count:number};

export function FolderDialog({
 action,folders,onClose,onCreate,onMove,onDelete,
 itemLabel="个文件",rootLabel="仓库根目录",placeholder="例如：通信电子线路实验"
}:{
 action:FolderAction,folders:Folder[],onClose:()=>void,
 onCreate:(name:string)=>Promise<Folder>,onMove:(ids:string[],folderId:string)=>Promise<string[]>,
 onDelete:(id:string)=>Promise<void>,
 itemLabel?:string,rootLabel?:string,placeholder?:string
}){
 const modal=useRef<HTMLDialogElement>(null);
 const [target,setTarget]=useState(""),[name,setName]=useState(""),[saving,setSaving]=useState(false),[error,setError]=useState("");
 const [remaining,setRemaining]=useState(action.kind==="move"?action.ids:[]);
 const create=action.kind==="create"||target==="new";
 useEffect(()=>{modal.current?.showModal()},[]);
 async function submit(){
  if(saving)return;
  setSaving(true);setError("");
  try{
   if(action.kind==="delete"){await onDelete(action.folder.id);onClose();return}
   let destination=target;
   if(create){
    const folder=await onCreate(name.trim());
    destination=folder.id;setTarget(folder.id);
   }
   if(action.kind==="move"){
    const failed=await onMove(remaining,destination);
    if(failed.length){setRemaining(failed);setError("还有 "+failed.length+" "+itemLabel+"未移入，请重试。");return}
   }
   onClose();
  }catch(err){setError((err as Error).message)}finally{setSaving(false)}
 }
 return <dialog ref={modal} aria-labelledby="folder-action-title" onCancel={e=>{e.preventDefault();if(!saving)onClose()}}>
  <form className="dialogInner" onSubmit={e=>{e.preventDefault();submit()}}>
   <div className="dialogTop"><h2 id="folder-action-title">{action.kind==="move"?"移动 "+remaining.length+" "+itemLabel:action.kind==="delete"?"删除文件夹":"新建文件夹"}</h2><button type="button" aria-label="关闭" disabled={saving} onClick={onClose}><X/></button></div>
   {action.kind==="delete"&&<p>删除「{action.folder.name}」？{action.count>0?`其中全部 ${action.count} ${itemLabel}将保留并移至${rootLabel}，公开或私密权限保持原样。`:"这是一个空文件夹。"}</p>}
   {action.kind==="move"&&<label>目标位置<select value={target} disabled={saving} onChange={e=>setTarget(e.target.value)}>
    <option value="">{rootLabel}</option>{folders.map(f=><option value={f.id} key={f.id}>{f.name}</option>)}<option value="new">＋ 新建文件夹…</option></select></label>}
   {create&&<label>文件夹名称<input autoFocus required maxLength={80} disabled={saving} value={name} placeholder={placeholder} onChange={e=>setName(e.target.value)}/></label>}
   {error&&<p className="folderError" role="alert">{error}</p>}
   <div className="end"><button type="button" className="outline" disabled={saving} onClick={onClose}>取消</button><button className={action.kind==="delete"?"danger":"solid"} disabled={saving||(create&&!name.trim())}>{saving?"正在保存…":action.kind==="delete"?"确认删除文件夹":action.kind==="create"?"创建文件夹":create?"创建并移入":"确认移动"}</button></div>
  </form>
 </dialog>
}
