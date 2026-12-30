import {OrderWorkspace} from "./OrderWorkspace";
﻿import React from "react";
import {ArlSummary,hasRemainingVisit,type ArlReceipt} from "./ArlInbox";
import {OrderBoard,type OperatorOrder} from "./OrderBoard";
import {OrderCard} from "./OrderCard";
import type {BacklogOrderCard} from "../services/calendarBridgeService";
import {bogotaDate,bogotaTime,type LudicaCalendarEvent as Event} from "../services/ludicaCalendarService";
import type {FacilitadorConPila} from "../types/enterprise";

export function LudicOrders({preferred,receipts,events,requests,people,schedule,edit,start,repeat,busy,plan,field,revision}:{
 preferred?:string;receipts:ArlReceipt[]; events:Event[]; requests:BacklogOrderCard[];people:FacilitadorConPila[];
 revision?:number;field?:(id:string,worker:string)=>void; schedule:(r:ArlReceipt)=>void;edit:(e:Event,personId?:string)=>void;
 start:(r:BacklogOrderCard)=>void;repeat:(e:Event)=>void;busy:boolean;plan?:(code:string,id?:string)=>void;
}){
 const active=events.filter(e=>e.status!=="cancelled").sort((a,b)=>Date.parse(a.start_time)-Date.parse(b.start_time));
 const activity=(visits:Event[])=><OrderWorkspace revision={revision} finance={!!field}
   people={people.filter(p=>p.activo!==false&&p.linea_operativa!=="TECNICA_HIGIENE").map(p=>({
     id:p.id,user:p.user_id,name:p.nombre_completo,skill:p.especialidad,rate:p.tarifa_hora,
     ready:!!p.user_id&&!!p.verificado_por_operaciones&&!p.bloqueado_para_servicio
   }))}
   tasks={visits.map(e=>({
    id:e.id,title:e.title,start:e.start_time,end:e.end_time,
    detail:"ACT-"+e.id.slice(0,8).toUpperCase()+" · "+bogotaDate(new Date(e.start_time))+" · "+bogotaTime(e.start_time)+" – "+bogotaTime(e.end_time),
    edit:busy?undefined:()=>edit(e),
    add:busy||e.status==="completed"?undefined:id=>edit(e,id),action:"Editar equipo",
    members:[...new Set([e.assigned_worker_id,...(e.co_workers??[])])].filter((id):id is string=>!!id).map(id=>({
      key:id,user:id,start:e.start_time,end:e.end_time,
      name:people.find(p=>p.user_id===id)?.nombre_completo||(e.assigned_worker_id===id&&e.assigned_worker_name)||"Apoyo",
      edit:busy?undefined:field?()=>field(e.id,id):()=>edit(e),editLabel:field?"Horas y tarifa":"Editar visita"
    }))
   }))}/>;
 const orders:OperatorOrder[]=receipts.map(r=>{
   const visits=active.filter(e=>e.ludic_order_details?.intake_id===r.id||r.visit_ids?.includes(e.id)||e.id===r.event_id);
   return {id:r.id,origin:r.details?.origin==="direct"?"Directa":r.issuer,company:r.company,title:r.service,reference:r.reference,
     summary:[visits.length===1?"1 actividad":visits.length+" actividades",
       r.minutes!=null?+((r.scheduled_minutes??0)/60).toFixed(2)+" de "+ +(r.minutes/60).toFixed(2)+" h programadas":""].filter(Boolean).join(" · "),
     render:()=> <>
       <OrderCard kind="arl" id={r.id}/>
       <details><summary>Datos de la orden</summary><ArlSummary row={r} readOnly hideIdentity/></details>
       <div className="operator-actions">
         {hasRemainingVisit(r)?<button type="button" disabled={busy} className="action-btn-primary" onClick={()=>schedule(r)}>+ Crear actividad</button>:<span>Sin jornadas pendientes</span>}

       </div>
       {activity(visits)}
     </>};
 });
 const quotes=new Set([...requests.map(q=>q.consecutivo_siggy),...active.map(e=>e.consecutivo_siggy).filter((v):v is string=>!!v)]);
 for(const code of quotes){
   const q=requests.find(r=>r.consecutivo_siggy===code);
   const visits=active.filter(e=>e.consecutivo_siggy===code);
   const first=visits[0];
   const id=q?.quoteId||first?.cotizacion_id||undefined;
   orders.push({id:"quote-"+code,origin:"Cotización",reference:code,company:q?.company||first?.company_name_snapshot||"",
     title:q?.title||first?.title||"",summary:visits.length===1?"1 actividad vinculada":visits.length+" actividades vinculadas",
     render:()=> <>
       {id&&<OrderCard kind="quote" id={id}/>}
       <div className="operator-actions">
         <button type="button" className="action-btn-primary" disabled={busy} onClick={()=>q?start(q):repeat(first)}>+ Crear actividad</button>
         {plan&&<button type="button" className="action-btn-outline" onClick={()=>plan(code,id)}>Presupuesto y horas</button>}
       </div>
       {activity(visits)}
     </>});
 }
 for(const e of active.filter(e=>!e.consecutivo_siggy&&!e.ludic_order_details?.intake_id&&!receipts.some(r=>r.visit_ids?.includes(e.id)||r.event_id===e.id))){
   orders.push({id:e.id,origin:"Agenda",reference:e.ludic_order_details?.reference||"Actividad directa",company:e.company_name_snapshot,title:e.title,
    summary:"Actividad registrada sin orden agrupada",render:()=> <><OrderCard kind="event" id={e.id}/>{activity([e])}</>});
 }
 return <OrderBoard preferred={preferred} key={preferred} orders={orders} loading={busy} actions={null}/>;
}
