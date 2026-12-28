import React from "react";
import {ArlSummary,hasRemainingVisit,type ArlReceipt} from "./ArlInbox";
import {OrderBoard,type OperatorOrder} from "./OrderBoard";
import {OrderCard} from "./OrderCard";
import type {BacklogOrderCard} from "../services/calendarBridgeService";
import {bogotaDate,bogotaTime,type LudicaCalendarEvent as Event} from "../services/ludicaCalendarService";
import type {FacilitadorConPila} from "../types/enterprise";

export function LudicOrders({preferred,receipts,events,requests,people,schedule,edit,start,repeat,busy,plan,field}:{
 preferred?:string;receipts:ArlReceipt[]; events:Event[]; requests:BacklogOrderCard[];people:FacilitadorConPila[];
 field?:(id:string)=>void; schedule:(r:ArlReceipt)=>void;edit:(e:Event)=>void;
 start:(r:BacklogOrderCard)=>void;repeat:(e:Event)=>void;busy:boolean;plan?:(code:string,id?:string)=>void;
}){
 const active=events.filter(e=>e.status!=="cancelled").sort((a,b)=>Date.parse(a.start_time)-Date.parse(b.start_time));
 const activity=(e:Event)=>{
   const names=[e.assigned_worker_name,...(e.co_workers??[]).map(id=>people.find(f=>f.user_id===id)?.nombre_completo||"Apoyo")].filter(Boolean);
   return <div key={e.id} className="operator-item">
     <strong>{e.title} · ACT-{e.id.slice(0,8).toUpperCase()}</strong>
     <span>{bogotaDate(new Date(e.start_time))} · {bogotaTime(e.start_time)} – {bogotaTime(e.end_time)}</span>
     <div className="operator-actions"><span>{names.join(", ")||"Pendiente de asignar"}</span>
       <button type="button" disabled={busy} className="action-btn-outline" onClick={()=>edit(e)}>
         {e.status==="completed"?"Ver actividad":names.length?"Editar actividad y equipo":"Asignar facilitadores"}
       </button>
       {field&&names.length>0&&<button type="button" className="action-btn-outline" disabled={busy} onClick={()=>field(e.id)}>Horas y tarifas por persona</button>}
     </div>
   </div>;
 };
 const orders:OperatorOrder[]=receipts.map(r=>{
   const visits=active.filter(e=>e.ludic_order_details?.intake_id===r.id||r.visit_ids?.includes(e.id)||e.id===r.event_id);
   return {id:r.id,origin:r.details?.origin==="direct"?"Directa":r.issuer,company:r.company,title:r.service,reference:r.reference,
     summary:r.service+" · "+visits.length+" actividades",
     render:()=> <>
       <OrderCard kind="arl" id={r.id}/>
       <details><summary>Datos recibidos y documentos</summary><ArlSummary row={r}/></details>
       <div className="operator-actions">
         {hasRemainingVisit(r)?<button type="button" disabled={busy} className="action-btn-primary" onClick={()=>schedule(r)}>+ Crear actividad</button>:<span>Sin jornadas pendientes</span>}
         {r.minutes!=null&&<span>{+((r.scheduled_minutes??0)/60).toFixed(2)} de {+(r.minutes/60).toFixed(2)} h programadas</span>}
       </div>
       {visits.map(activity)}
     </>};
 });
 const quotes=new Set([...requests.map(q=>q.consecutivo_siggy),...active.map(e=>e.consecutivo_siggy).filter((v):v is string=>!!v)]);
 for(const code of quotes){
   const q=requests.find(r=>r.consecutivo_siggy===code);
   const visits=active.filter(e=>e.consecutivo_siggy===code);
   const first=visits[0];
   const id=q?.quoteId||first?.cotizacion_id||undefined;
   orders.push({id:"quote-"+code,origin:"Cotización",reference:code,company:q?.company||first?.company_name_snapshot||"",
     title:q?.title||first?.title||"",summary:visits.length+" actividades vinculadas",
     render:()=> <>
       {id&&<OrderCard kind="quote" id={id}/>}
       <div className="operator-actions">
         <button type="button" className="action-btn-primary" disabled={busy} onClick={()=>q?start(q):repeat(first)}>+ Crear actividad</button>
         {plan&&<button type="button" className="action-btn-outline" onClick={()=>plan(code,id)}>Presupuesto y horas</button>}
       </div>
       {visits.map(activity)}
     </>});
 }
 for(const e of active.filter(e=>!e.consecutivo_siggy&&!e.ludic_order_details?.intake_id&&!receipts.some(r=>r.visit_ids?.includes(e.id)||r.event_id===e.id))){
   orders.push({id:e.id,origin:"Agenda",reference:e.ludic_order_details?.reference||"Actividad directa",company:e.company_name_snapshot,title:e.title,
    summary:"Actividad registrada sin orden agrupada",render:()=> <><OrderCard kind="event" id={e.id}/>{activity(e)}</>});
 }
 return <OrderBoard preferred={preferred} key={preferred} orders={orders} loading={busy} actions={<span>Órdenes recibidas · Lúdica</span>}/>;
}
