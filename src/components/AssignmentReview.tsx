import React,{useState} from "react";
import {getSupabaseClient} from "../lib/supabase";
import {captureAccountGuard} from "../lib/accountStorage";

type Proof={title:string;path:string|null;duplicate?:boolean;status:"approved"|"returned"|"pending"|"sent";note?:string;closed:boolean};
export type Allocation={ev:string;executed?:number;activityId:string;person:string;worker_name:string;activity:string;mins:number|null;rate:number|null;docs:Proof[]};
const labels={approved:"Aprobado",returned:"Por corregir",pending:"Falta entregar",sent:"En revisión"};
const duration=(m:number)=>Math.floor(m/60)+" h"+(m%60?" "+m%60+" min":"");
const money=(n:number)=>"$"+n.toLocaleString("es-CO",{maximumFractionDigits:2});

export function AssignmentReview({rows,total,count,reload,dirty,individual,budget,travel=0}:{individual?:boolean;budget?:number;travel?:number;rows:Allocation[];total:number;count:number;reload:()=>Promise<void>;dirty:boolean}){
 const [busy,wait]=useState(false);
 const [preview,show]=useState<{url:string;title:string;pdf:boolean}>();
 React.useEffect(()=>()=>{if(preview)URL.revokeObjectURL(preview.url);},[preview]);
 const [error,say]=useState("");
 const [opened,see]=useState<string[]>([]);
 const people=new Set(rows.map(r=>r.person)).size;
 const minutes=rows.reduce((n,r)=>n+(r.mins||0),0);
 const closed=(r:Allocation)=>r.docs.length>0&&r.docs.every(d=>d.closed);
 const fees=rows.reduce((sum,r)=>sum+Math.round(Number(r.mins)*Number(r.rate)/60),0);
 const executed=rows.reduce((sum,r)=>sum+Number(r.executed||0),0);
 const done=rows.filter(closed).length;
 const ready=rows.every(r=>!!r.mins&&!!r.rate);
 async function act(r:Allocation,action:string,d?:Proof){
   if(busy)return;
   const guard=captureAccountGuard();
   wait(true);say("");
   try{
     const db=getSupabaseClient();
     if(!db)throw Error("Conecta SIGGY para revisar entregas.");
     if(action==="view"&&d?.path){
       const file=await db.storage.from("assignment-proofs").download(d.path);
       guard();
       if(file.error)throw Error("No se pudo descargar el soporte.");
       if(!["image/png","image/jpeg","application/pdf"].includes(file.data.type))throw Error("Formato no disponible para vista previa.");
       const url=URL.createObjectURL(file.data);
       show({url,title:r.worker_name+" · "+d.title,pdf:file.data.type==="application/pdf"});
       see(prev=>[...prev,d.path!]);return;
     }
     const note=action==="returned"?window.prompt("¿Qué debe corregir "+r.worker_name+"?")?.trim():null;
     if(action==="returned"&&!note)return;
     if(action==="close"&&!window.confirm("¿Aprobar la conclusión de "+r.worker_name+" en "+r.activity+" y dejarla en espera de facturación?"))return;
     const res=await db.rpc("review_assignment",{p_event:r.ev,p_worker:r.person,p_action:action,p_path:d?.path??null,p_note:note??null});
     guard();if(res.error)throw Error(res.error.message);
     await reload();
   }catch(e){say(e instanceof Error?e.message:"No se confirmó la revisión.");}finally{wait(false);}
 }
 return <section className="assignment-review">
   {!individual&&<div className="allocation-stats">
     <strong>{people} {count?"de "+count:""} personas · {!count?"Define el equipo":people===count?"Equipo completo":people<count?"Faltan "+(count-people):"Sobran "+(people-count)}</strong>
     <strong>{duration(minutes)} {total?"de "+duration(total):""} · {!total?"Sin total":minutes===total?"Horas completas":(minutes<total?"Faltan ":"Exceso de ")+duration(Math.abs(total-minutes))}</strong>
     <strong>{done} de {rows.length} asignaciones aprobadas</strong>
     <strong>{duration(executed)} reconocidas · {duration(Math.max(0,minutes-executed))} por ejecutar o reconocer</strong>
     <strong>Honorarios previstos · {money(fees)}</strong>
     {budget!=null&&<strong role="status">{budget<fees+travel?"Sobrecosto":"Saldo estimado"} · {money(budget-fees-travel)}<br/><small>Valor de orden menos honorarios y viáticos registrados</small></strong>}
   </div>}
   {!ready&&<p>Hay personas sin horas o tarifa publicadas. Revisa su asignación antes de cerrar.</p>}
   {dirty&&<p>Guarda los cambios de la ficha antes de revisar. El avance corresponde a los datos guardados.</p>}
   {rows.map(r=><details open={individual||undefined} key={r.ev+r.person}>
     <summary>{r.worker_name} · {r.activity} · {r.mins?duration(r.mins):"Horas pendientes"} · {r.rate?money(r.rate)+"/h":"Tarifa pendiente"} {r.mins&&r.rate?" · "+money(r.mins*r.rate/60):""} · {closed(r)?"En espera de facturación":r.docs.length?r.docs.filter(d=>d.status==="approved").length+"/"+r.docs.length+" documentos aprobados":"Sin lista obligatoria"}</summary>
     <small>Actividad {r.activityId.slice(0,8).toUpperCase()}</small>
     {r.docs.map(d=><div className="proof-row" key={d.title}>
       <span>{d.title} · {labels[d.status]} {d.note} {d.duplicate&&" · Verifica el archivo repetido"}</span>
       {d.path&&<button type="button" disabled={busy} onClick={()=>void act(r,"view",d)}>Ver archivo</button>}
       {d.status==="sent"&&<>
         <button type="button" disabled={busy||dirty||!opened.includes(d.path!)} onClick={()=>void act(r,"approved",d)}>Aprobar documento</button>
         <button type="button" disabled={busy||dirty} onClick={()=>void act(r,"returned",d)}>Pedir corrección</button>
       </>}
     </div>)}
     {r.docs.some(d=>d.status==="sent")&&<small>Abre el archivo y comprueba su contenido y legibilidad antes de aprobarlo.</small>}
     {!closed(r)&&r.docs.length>0&&<button type="button" className="action-btn-primary" disabled={busy||dirty||!r.mins||!r.rate||r.docs.some(d=>d.status!=="approved")} onClick={()=>void act(r,"close")}>Aprobar conclusión individual</button>}
   </details>)}
   {preview&&<div className="proof-preview"><strong>{preview.title}</strong>
     <a href={preview.url} download={preview.title+(preview.pdf?".pdf":"")}>Descargar</a>
     <button type="button" onClick={()=>show(undefined)}>Cerrar vista</button>
     {preview.pdf?<iframe title={preview.title} src={preview.url}/>:<img alt={preview.title} src={preview.url}/>}
   </div>}
   <div role="status">{error}</div>
 </section>;
}
