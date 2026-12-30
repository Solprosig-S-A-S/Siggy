import {ProofDialog} from "./ProofDialog";
﻿import React,{useState} from "react";
import {getSupabaseClient} from "../lib/supabase";
import {captureAccountGuard} from "../lib/accountStorage";

type Proof={title:string;path:string|null;duplicate?:boolean;status:"approved"|"returned"|"pending"|"sent";note?:string;closed:boolean};
export type Allocation={ev:string;endsAt?:string;declined?:boolean;travelEstimate?:number|null;executed?:number;activityId:string;person:string;worker_name:string;activity:string;mins:number|null;rate:number|null;docs:Proof[]};
const labels={approved:"Aprobado",returned:"Por corregir",pending:"Falta entregar",sent:"En revisión"};
const duration=(m:number)=>Math.floor(m/60)+" h"+(m%60?" "+m%60+" min":"");
const money=(n:number)=>"$"+n.toLocaleString("es-CO",{maximumFractionDigits:2});

export function AssignmentReview({rows,total,count,reload,dirty,individual,budget,travel=0}:{individual?:boolean;budget?:number;travel?:number;rows:Allocation[];total:number;count:number;reload:()=>Promise<void>;dirty:boolean}){
 const [busy,wait]=useState(false);
 const [preview,show]=useState<{file:Blob;title:string;path:string;editable:boolean}>();
 const [error,say]=useState("");
 const [opened,see]=useState<string[]>([]);
 const [now,tick]=useState(Date.now);
 React.useEffect(()=>{
   const next=Math.min(...rows.map(r=>Date.parse(r.endsAt||"")).filter(t=>t>now));
   if(!Number.isFinite(next))return;
   const timer=window.setTimeout(()=>tick(Date.now()),Math.max(1,Math.min(2147483647,next-Date.now()+100)));
   return ()=>window.clearTimeout(timer);
 },[rows,now]);
 const waiting=(r:Allocation)=>Date.parse(r.endsAt||"")>now;
 const current=rows.filter(r=>!r.declined);
 const people=new Set(current.map(r=>r.person)).size;
 const minutes=current.reduce((n,r)=>n+(r.mins||0),0);
 const individualTravel=current.reduce((n,r)=>n+Number(r.travelEstimate??0),0);
 const expenses=Math.max(travel,individualTravel);
 const closed=(r:Allocation)=>r.docs.length>0&&r.docs.every(d=>d.closed);
 const fees=current.reduce((sum,r)=>sum+Math.round(Number(r.mins)*Number(r.rate)/60),0);
 const executed=current.reduce((sum,r)=>sum+Number(r.executed||0),0);
 const done=current.filter(closed).length;
 const ready=current.length>0&&current.length===rows.length&&current.every(r=>Number(r.mins)>0&&Number(r.rate)>0)
   &&(!count||people===count)&&(!total||minutes===total);
 async function act(r:Allocation,action:string,d?:Proof){
   if(busy)return;
   const guard=captureAccountGuard();
   wait(true);say("");
   try{
     const db=getSupabaseClient();
     if(!db)throw Error("Conecta SIGGY para revisar entregas.");
     if((action==="view"||action==="returned")&&d?.path){
       const file=await db.storage.from("assignment-proofs").download(d.path);
       guard();
       if(file.error)throw Error("No se pudo descargar el soporte.");
       if(!["image/png","image/jpeg","application/pdf"].includes(file.data.type))throw Error("Formato no disponible para vista previa.");
       show({file:file.data,title:r.worker_name+" · "+d.title,path:d.path,editable:d.status==="sent"&&!dirty});
       return;
     }
     if(action==="close"&&!window.confirm("¿Aprobar la conclusión de "+r.worker_name+" en "+r.activity+" y dejarla en espera de facturación?"))return;
     const res=await db.rpc("review_assignment",{p_event:r.ev,p_worker:r.person,p_action:action,p_path:d?.path??null,p_note:null});
     guard();if(res.error)throw Error(res.error.message);
     await reload();
   }catch(e){say(e instanceof Error?e.message:"No se confirmó la revisión.");}finally{wait(false);}
 }
 return <section className="assignment-review">
   {!individual&&<div className="allocation-stats">
     <strong>{people} {count?"de "+count:""} {(count||people)===1?"persona":"personas"} · {!count?"Define el equipo":people===count?"Equipo completo":people<count?"Faltan "+(count-people):"Sobran "+(people-count)}</strong>
     <strong>Horas-persona · {duration(minutes)} {total?"de "+duration(total):""} · {!total?"Sin total":minutes===total?"Horas completas":(minutes<total?"Faltan ":"Exceso de ")+duration(Math.abs(total-minutes))}</strong>
     <strong>{done} de {rows.length} asignaciones aprobadas</strong>
     <strong>{duration(executed)} reconocidas · {duration(Math.max(0,minutes-executed))} por ejecutar o reconocer</strong>
     <strong>{ready?"Honorarios previstos":"Honorarios parciales"} · {money(fees)}</strong>
     {budget!=null&&!ready&&<strong role="status">Saldo pendiente · Revisa equipo, horas y tarifas{fees+expenses>budget&&" · Exceso mínimo "+money(fees+expenses-budget)}</strong>}
     {budget!=null&&ready&&<strong role="status">{budget<fees+expenses?"Sobrecosto":"Saldo estimado"} · {money(budget-fees-expenses)}<br/><small>Incluye {money(expenses)} de viáticos y transporte</small></strong>}
   </div>}
   {current.length!==rows.length&&<p role="status">Hay asignaciones rechazadas. Reasigna esas horas antes de confirmar el saldo.</p>}
   {dirty&&<p>Guarda los cambios de la ficha antes de revisar. El avance corresponde a los datos guardados.</p>}
   {rows.map(r=>r.declined?<p key={r.ev+r.person}>{r.worker_name} · {r.activity} · Rechazada, pendiente de reasignación</p>:<details open={individual||undefined} key={r.ev+r.person}>
     <summary>{r.worker_name} · {r.activity} · {r.mins?duration(r.mins):"Horas pendientes"} · {r.rate?money(r.rate)+"/h":"Tarifa pendiente"} {r.mins&&r.rate?" · "+money(r.mins*r.rate/60):""} · {closed(r)?"En espera de facturación":r.docs.length?r.docs.filter(d=>d.status==="approved").length+"/"+r.docs.length+" documentos aprobados":"Sin lista obligatoria"}</summary>
     <small>Actividad {r.activityId.slice(0,8).toUpperCase()}</small>
     {r.docs.map(d=><div className="proof-row" key={d.title} data-status={d.status}>
       <input type="checkbox" disabled checked={d.status==="approved"} aria-label={"Aprobación de "+d.title}/>
       <span>{d.title} · {labels[d.status]} {d.note} {d.duplicate&&" · Verifica el archivo repetido"}</span>
       {d.path&&<button type="button" disabled={busy} onClick={()=>void act(r,"view",d)}>Ver archivo</button>}
       {d.status==="sent"&&<>
         <button type="button" disabled={busy||dirty||!opened.includes(d.path!)} onClick={()=>void act(r,"approved",d)}>Confirmar archivo</button>
         <button type="button" disabled={busy||dirty} onClick={()=>void act(r,"returned",d)}>Pedir corrección</button>
       </>}
     </div>)}
     {r.docs.some(d=>d.status==="sent")&&<small>Abre el archivo y comprueba su contenido y legibilidad antes de aprobarlo.</small>}
     {!closed(r)&&r.docs.length>0&&<button type="button" className="action-btn-primary" disabled={busy||dirty||waiting(r)||!Number(r.executed)||!r.mins||!r.rate||r.docs.some(d=>d.status!=="approved")} onClick={()=>void act(r,"close")}>{waiting(r)?"Disponible al terminar · "+new Date(r.endsAt!).toLocaleString("es-CO",{timeZone:"America/Bogota",dateStyle:"short",timeStyle:"short"}):!Number(r.executed)?"Falta confirmar las horas realizadas":"Aprobar conclusión individual"}</button>}
   </details>)}
   {preview&&<ProofDialog view={preview} close={()=>show(undefined)} seen={()=>see(prev=>prev.includes(preview.path)?prev:[...prev,preview.path])} reload={reload}/>}
   <div role="status">{error}</div>
 </section>;
}
