import React,{useEffect,useRef,useState} from "react";
import {createPortal} from "react-dom";
import {getSupabaseClient} from "../lib/supabase";
import {captureAccountGuard} from "../lib/accountStorage";
import "./ProofDialog.css";

type Point={x:number;y:number};
type Mark={page:number;note:string}&Partial<Point>;
type Version={path:string;submitted:string;status:string;marks:Mark[];note?:string};
type View={path:string;title:string;file:Blob;editable:boolean};
type Source={count:number;draw:(canvas:HTMLCanvasElement,page:number)=>Promise<void>;dispose:()=>void};

async function openSource(file:Blob):Promise<Source>{
 if(file.type!=="application/pdf"){
  const img=await createImageBitmap(file);
  return {count:1,dispose:()=>img.close(),async draw(canvas){
   const scale=Math.min(1,2400/Math.max(img.width,img.height));
   canvas.width=img.width*scale;canvas.height=img.height*scale;
   canvas.getContext("2d")!.drawImage(img,0,0,canvas.width,canvas.height);
  }};
 }
 const pdf=await import("pdfjs-dist");
 pdf.GlobalWorkerOptions.workerSrc=(await import("pdfjs-dist/build/pdf.worker.min.mjs?url")).default;
 const task=pdf.getDocument({data:await file.arrayBuffer()});
 const doc=await task.promise.catch(async error=>{await task.destroy();throw error});
 return {count:doc.numPages,dispose:()=>{void task.destroy()},async draw(canvas,n){
  const sheet=await doc.getPage(n);
  const size=sheet.getViewport({scale:1});
  const viewport=sheet.getViewport({scale:2200/Math.max(size.width,size.height)});
  canvas.width=viewport.width;canvas.height=viewport.height;
  await sheet.render({canvas,viewport}).promise;
 }};
}

function Sheet({file,page,marks,point,pick,ready}:{file:Blob;page:number;marks:Mark[];point?:Point;pick?:(p:Point)=>void;ready?:(n:number)=>void}){
 const [source,set]=useState<Source>();
 const [error,fail]=useState(false);
 const host=useRef<HTMLDivElement>(null);
 const [shown,display]=useState(0);
 const done=useRef(ready);done.current=ready;
 useEffect(()=>{
  let active=true,opened:Source|undefined;
  openSource(file).then(s=>{if(!active)return s.dispose();opened=s;set(s)}).catch(()=>active&&fail(true));
  return ()=>{active=false;opened?.dispose()};
 },[file]);
 useEffect(()=>{
  if(!source||page>source.count)return;
  let active=true;
  fail(false);display(0);
  const canvas=document.createElement("canvas");
  source.draw(canvas,page).then(()=>{
   if(!active)return;
   host.current?.replaceChildren(canvas);display(page);done.current?.(source.count);
  }).catch(()=>active&&fail(true));
  return ()=>{active=false};
 },[source,page]);
 const visible=shown===page&&!error;
 return <>
 {error?<p role="alert">No se pudo leer esta página. Descarga el original para revisarlo.</p>:source&&page>source.count?<p>Esta versión tiene {source.count} pág.</p>:!visible&&<p>Abriendo página…</p>}
 <div className="proof-paper" hidden={!visible} style={{cursor:pick?"crosshair":"auto"}} onClick={e=>{
  const r=e.currentTarget.getBoundingClientRect();
  pick?.({x:Math.max(0,Math.min(1,(e.clientX-r.left)/r.width)),y:Math.max(0,Math.min(1,(e.clientY-r.top)/r.height))});
 }}>
  <div ref={host}/>
  {marks.map((m,i)=>m.page===page&&m.x!=null&&<b key={i} title={m.note} style={{left:m.x*100+"%",top:m.y!*100+"%"}}>{i+1}</b>)}
  {point&&<b style={{left:point.x*100+"%",top:point.y*100+"%"}}>+</b>}
 </div></>;
}

export function ProofDialog({view,close,seen,reload}:{view:View;close:()=>void;seen:()=>void;reload:()=>Promise<void>}){
 const dialog=useRef<HTMLDialogElement>(null);
 const [page,go]=useState(1),[count,total]=useState(1),[rendered,setRendered]=useState(0);
 const [versions,list]=useState<Version[]>([]),[prior,compare]=useState<Blob>(),[which,select]=useState("");
 const [marks,set]=useState<Mark[]>([]),[note,write]=useState(""),[point,locate]=useState<Point>();
 const [busy,wait]=useState(false),[error,say]=useState(""),[zoom,scale]=useState(100);
 const [url,link]=useState("");
 const older=versions.find(v=>v.path===which);
 const current=versions[0];
 const editable=view.editable&&current?.status==="sent";
 useEffect(()=>{
  const el=dialog.current!;el.showModal();
  const url=URL.createObjectURL(view.file);link(url);
  let active=true;
  const guard=captureAccountGuard();
  void (async()=>{
   try{
    const res=await getSupabaseClient()!.rpc("proof_versions",{p_path:view.path});
    guard();
    if(res.error||!res.data?.length)throw Error();
    if(active)list(res.data);
   }catch{if(active)say("Historial no disponible. Actualiza la asignación antes de revisar.")}
  })();
  return ()=>{active=false;el.close();URL.revokeObjectURL(url)};
 },[view.file,view.path]);
 useEffect(()=>{
  if(!which)return;
  let active=true;
  const guard=captureAccountGuard();
  void (async()=>{
   try{
    const res=await getSupabaseClient()!.storage.from("assignment-proofs").download(which);
    guard();if(res.error)throw res.error;if(active)compare(res.data);
   }catch{if(active){say("No se pudo abrir la versión anterior.");select("")}}
  })();
  return ()=>{active=false};
 },[which]);
 function leave(){if(!busy&&(!(marks.length||note.trim())||window.confirm("¿Descartar las correcciones sin enviar?")))close()}
 const draft={page,note:note.trim(),...point};
 const valid=draft.note.length>=3&&marks.length<25&&page===rendered;
 function add(){set([...marks,draft]);write("");locate(undefined)}
 function move(n:number){
  if(note.trim()||point){say("Agrega el comentario o limpia el borrador antes de cambiar de página.");return}
  say("");go(n);
 }
 async function send(){
  const guard=captureAccountGuard();
  wait(true);say("");
  try{
   const res=await getSupabaseClient()!.rpc("return_assignment_proof",{p_path:view.path,p_marks:note.trim()?[...marks,draft]:marks});
   guard();if(res.error)throw res.error;
  }catch{say("No se confirmó la devolución. Actualiza y revisa el estado antes de reintentar.");wait(false);return}
  close();await reload();
 }
 return createPortal(<dialog ref={dialog} className="proof-check" aria-label="Revisión de entrega" onCancel={e=>{e.preventDefault();leave()}}>
 <header><strong>{view.title}</strong>
 <a download={view.title+"."+view.path.split(".").pop()} href={url}>Descargar original</a>
 <button type="button" disabled={busy} onClick={leave}>Cerrar</button></header>
 <div className="proof-body"><section>
 <header>
 <button type="button" disabled={page===1} onClick={()=>move(page-1)}>Anterior</button>
 <span>Pág. {page} de {count}</span>
 <button type="button" disabled={page===count} onClick={()=>move(page+1)}>Siguiente</button>
 <select aria-label="Ampliación" value={zoom} onChange={e=>scale(Number(e.target.value))}>{[100,150,200].map(n=><option key={n} value={n}>{n}%</option>)}</select>
 </header>
 <div className="proof-scroll"><div style={{display:"flex",gap:16,width:zoom+"%"}}>
 <div style={{flex:1,minWidth:0}}><strong>Entrega actual</strong>
 <Sheet file={view.file} page={page} marks={editable?marks:current?.marks||[]} point={point} pick={editable&&!busy?locate:undefined} ready={n=>{total(n);setRendered(page);seen()}}/></div>
 {older&&<div style={{flex:1,minWidth:0}}><strong>Entrega anterior</strong>
 {prior?<Sheet file={prior} key={which} page={page} marks={older.marks}/>:<p>Abriendo…</p>}</div>}
 </div></div></section>
 <aside>
 {error&&<p role="alert">{error}</p>}
 {editable&&<fieldset disabled={busy}>
 <legend>Solicitar correcciones</legend>
 <label>Comenta la página {page}. Puedes marcar un punto sobre el documento.
 <textarea maxLength={500} value={note} onChange={e=>write(e.target.value)} rows={3} placeholder="Indica qué debe corregir"/></label>
 <button type="button" disabled={!valid} onClick={add}>Agregar comentario</button>
 {(point||note)&&<button type="button" onClick={()=>{write("");locate(undefined);say("")}}>Limpiar</button>}
 {marks.map((m,i)=><p key={i}><button type="button" onClick={()=>move(m.page)}>{i+1} · Pág. {m.page}</button> {m.note} <button type="button" onClick={()=>set(marks.filter(x=>x!==m))}>Quitar</button></p>)}
 <button className="action-btn-primary" type="button" disabled={note.trim()? !valid:!marks.length||!!point} onClick={()=>void send()}>Devolver al facilitador</button>
 </fieldset>}
 <h3>Historial de entregas</h3>
 {versions.map((v,i)=><article key={v.path}>
 <strong>{new Date(v.submitted).toLocaleString("es-CO",{timeZone:"America/Bogota"})}</strong>
 <p>{v.status==="returned"?"Devuelto":v.status==="approved"?"Aprobado":"En revisión"}</p>
 {i>0&&<button type="button" onClick={()=>{compare(undefined);select(which===v.path?"":v.path)}}>{which===v.path?"Cerrar comparación":"Comparar con actual"}</button>}
 {v.marks.length?v.marks.map((m,j)=><p key={j}><button type="button" disabled={m.page>count} onClick={()=>{move(m.page);if(i&&which!==v.path){compare(undefined);select(v.path)}}}>{j+1} · Pág. {m.page}</button> {m.note}</p>):v.note}
 </article>)}
 </aside></div></dialog>,document.body);
}
