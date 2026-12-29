import React,{useState} from "react";
import {getSupabaseClient} from "../lib/supabase";
import {captureAccountGuard} from "../lib/accountStorage";
import {AssignmentReview,type Allocation} from "./AssignmentReview";
import {OrderCard} from "./OrderCard";
import {fold} from "../services/workCenter";

export type Entry=Allocation&{line:string;company:string;issuer:string;number:string;orderKey:string;start:string;due:string;choice:string;reason:string;finished:boolean;files:string[];history?:{name:string;action:string;date:string;reason?:string}[]};
export const historyNames:Record<string,string>={assigned:"Asignación o cambio de horario",removed:"Retiro del equipo",accepted:"Aceptó",declined:"Rechazó"};
export function state(r:Entry){
 if(!r.person)return "Sin asignar";
 if(r.choice==="declined")return "Reasignar";
 if(r.docs.some(d=>d.status==="sent"))return "Revisar documentos";
 if(r.docs.some(d=>d.status==="returned"))return "En corrección";
 if(r.docs.some(d=>d.status==="pending"))return "Faltan archivos";
 if(r.docs.length)return r.docs.every(d=>d.closed)?"Conclusión aprobada":Date.parse(r.endsAt||"")>Date.now()?"En espera de finalización":"Aprobar conclusión";
 return r.finished?"Visita terminada":r.choice==="accepted"?"Aceptada":"Sin respuesta";
}
const date=(s:string)=>new Date(s).toLocaleString("es-CO",{timeZone:"America/Bogota",dateStyle:"short",timeStyle:"short"});
export function CoordinationDesk({line,today}:{line:string;today:string}){
 const [rows,set]=useState<Entry[]>([]);
 const [query,search]=useState(""),[status,filter]=useState(""),[until,due]=useState(""),[issuer,arl]=useState("");
 const [busy,wait]=useState(false),[error,say]=useState(""),[selected,pick]=useState("");
 async function load(row?:Entry,reset=false){
   if(busy)return;
   const guard=captureAccountGuard(),db=getSupabaseClient();
   if(!db){say("Conecta SIGGY para actualizar.");return;}
   wait(true);say("");
   try{
     if(row){
       const names=reset?null:window.prompt("Documentos para todas las personas de esta actividad. Separa los nombres con punto y coma.",row.files.join("; "));
       if(!reset&&names==null)return;
       const saved=await db.rpc("set_activity_files",{p_event:row.ev,p_names:names?.split(";").map(t=>t.trim()).join("\n")??null,p_previous:row.files});
       guard();if(saved.error)throw Error(saved.error.message);
     }
     const res=await db.rpc("coordination_board");
     guard();if(res.error)throw Error(res.error.message);
     set(res.data||[]);
   }catch(e){say(e instanceof Error?e.message:"No se pudo consultar la agenda.");}
   finally{wait(false);}
 }
 const group=rows.filter(r=>!line||r.line===line);
 const found=group.filter(r=>(!issuer||r.issuer===issuer)&&(!until||(r.due&&r.due<=until))&&(!status||state(r)===status)&&
 fold([r.company,r.issuer,r.number,r.worker_name,r.activity].join(" ")).includes(fold(query.trim())));
 const active=found.find(r=>r.ev+r.person===selected);
 return <details className="order-card coord-desk" onToggle={e=>{if(e.target===e.currentTarget&&e.currentTarget.open)void load();}}>
  <summary>Coordinación y entregas · Revisar equipo, documentos y vencimientos</summary>
  <div className="ops-tools">
   <input type="search" aria-label="Buscar asignación" placeholder="Empresa, facilitador, actividad u orden" value={query} onChange={e=>search(e.target.value)}/>
   <select aria-label="ARL" value={issuer} onChange={e=>arl(e.target.value)}><option value="">Todos los orígenes</option>{[...new Set(group.map(r=>r.issuer))].filter(Boolean).map(t=><option key={t}>{t}</option>)}</select>
   <select aria-label="Estado de entrega" value={status} onChange={e=>filter(e.target.value)}><option value="">Todos los estados</option>{[...new Set([...group.map(state),"Revisar documentos","Reasignar","Sin asignar"])].map(t=><option key={t}>{t}</option>)}</select>
   <label>Vence hasta <input type="date" value={until} onChange={e=>due(e.target.value)}/></label>
   <button disabled={busy} type="button" onClick={()=>void load()}>Actualizar</button>
   <button type="button" onClick={()=>{arl("");due("");filter("");search("");}}>Limpiar</button>
  </div>
  <div role="status">{busy?"Actualizando…":error||found.length+" resultados"}</div>
  <div className="coord-list">{found.map(r=><button type="button" key={r.ev+r.person} aria-pressed={active===r} onClick={()=>pick(r.ev+r.person)}>
    <span><b>{r.company||"Empresa pendiente"}</b> · {r.number}<br/>{r.activity} · {date(r.start)}</span>
    <span>{r.worker_name||"Sin asignar"}<br/>{r.choice==="declined"?r.reason:r.choice==="accepted"?"Aceptó":""}</span>
    <span>{state(r)}<br/>{r.due&&<strong>{r.due<today&&!r.docs.every(d=>d.closed)?"Vencida":"Plazo"} · {r.due}</strong>}</span>
  </button>)}</div>
  {active&&<section key={selected}>
   <h3>{active.activity} · {active.worker_name||"Sin asignar"}</h3>
   <p>Documentos de esta actividad · {active.files.join(", ")||"Sin lista"}</p>
   <button type="button" disabled={busy} onClick={()=>void load(active)}>Editar requisitos de la actividad</button>
   <button type="button" disabled={busy} onClick={()=>void load(active,true)}>Restaurar los de la orden</button>
   {active.person&&active.choice!=="declined"&&<AssignmentReview individual rows={[active]} count={1} total={Number(active.mins)} dirty={busy} reload={()=>load()}/>}
   <details><summary>Historial del equipo</summary>{active.history?.map((h,i)=><p key={i}>{date(h.date)} · {h.name} · {historyNames[h.action]} {h.reason}</p>)??"Sin cambios registrados"}</details>
   <OrderCard kind="event" id={active.ev}/>
  </section>}
 </details>;
}
