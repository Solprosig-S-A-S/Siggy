import {OrderFocus} from "./OrderFocus";
﻿import {CoordinationDesk} from "./CoordinationDesk";
import React,{useState} from "react";
import {type ArlReceipt,ArlSummary,orderStage,hasRemainingVisit} from "./ArlInbox";
import {type Item,type WorkSource,fold,sections} from "../services/workCenter";
import {canUseLine} from "../../supabase/functions/_shared/accessControl";
import {openOrderReception} from "./OrderReception";
import {isLudicCategory} from "../services/lineAgenda";
import {bogotaTime} from "../services/ludicaCalendarService";

export type PanelActions={
  rows:Item[];source:WorkSource;today:string;
  see:(row:Item)=>void;go:(row:ArlReceipt)=>void;close:()=>void;
};
type Queue="review"|"plan"|"today"|"issues"|"bills"|"all";
export function OperationsPanel({actions,orders,review,user,loading}:{
  actions:PanelActions;orders:ArlReceipt[];review:(r:ArlReceipt)=>void;user:string;loading:boolean;
}){
  const {source,rows,today}=actions;
  const role=source.identity.role;
  const both=canUseLine(role,"LUDICA")&&canUseLine(role,"TECNICA_HIGIENE");
  const [line,pick]=useState(both?"":role==="tecnica_higiene"?"technical":"ludic");
  const [queue,show]=useState<Queue>("all");
  const [query,search]=useState("");
  const [selected,select]=useState("");
  const [limit,more]=useState(30);
  const queryText=fold(query.trim());
  const matches=(...parts:unknown[])=>fold(parts.join(" ")).includes(queryText);
  const byQuote=new Map(source.quotes.map(q=>[q.id,q.linea_operativa==="LUDICA_VIVENCIAL"?"ludic":"technical"]));
  const visits=new Map(source.events.map(e=>[e.id,!e.technical_workspace_id&&isLudicCategory(e.category)?"ludic":"technical"]));
  const items=rows.filter(r=>{
    if(!matches(r.title,r.subtitle,r.code,r.state,...r.issues))return false;
    if(!line)return true;
    const branch=r.event?visits.get(r.id):r.area==="project"?"technical":r.area==="quote"?byQuote.get(r.id):
      r.area==="request"?source.quotes.find(q=>q.codigo_consecutivo===r.code)?.linea_operativa==="LUDICA_VIVENCIAL"?"ludic":r.quoteId?"technical":undefined:undefined;
    return branch===line || (!branch&&r.serviceIds?.some(id=>byQuote.get(id)===line));
  });
  const receipts=orders.filter(r=>(!line||r.destination===line)&&matches(r.company,r.issuer,r.reference,r.details.client,r.details.pact,r.details.schedule,r.service,r.nit));
  const due=(r:ArlReceipt)=>!!r.ends && r.ends<today&&!r.event_id&&!r.order_id;
  const sources=receipts.map(r=>({
    key:"arl-"+r.id,priority:r.needs_review?0:due(r)?1:2,
    queues:(r.needs_review?["review"]:!r.order_id&&hasRemainingVisit(r)?["plan"]:[]).concat(due(r)?["issues"]:[]),
    title:r.company||"Empresa pendiente",caption:[r.reference,r.issuer,r.service].join(" · "),day:r.ends||"",
    state:orderStage(r),branch:r.destination==="pending"?"Sin línea":r.destination==="technical"?"Técnica":"Lúdica",
    alert:due(r)?"Vigencia vencida":r.ends===today&&!r.event_id&&!r.order_id?"Vence hoy":"",
    receipt:r,item:undefined
  }));
  const linked=items.filter(r=>!r.finished||r.area==="visit"&&r.day===today).map(r=>({
    key:r.key,priority:r.issues.length?3:r.day===today?4:5,
    queues:[...(r.issues.length?["issues"]:[]),...(r.area==="request"?["plan"]:[]),...(r.area==="bill"?["bills"]:[]),...(r.area==="visit"&&r.day===today?["today"]:[])],
    title:r.title,caption:[r.code,r.subtitle].filter(Boolean).join(" · "),day:r.day,
    state:r.state,branch:sections[r.area],alert:r.issues.join(" · "),receipt:undefined,item:r
  })).filter(r=>r.queues.length);
  const all=[...sources,...linked].sort((a,b)=>a.priority-b.priority||(a.day||"9999").localeCompare(b.day||"9999"));
  const cards:[Queue,string][]=[["all","Bandeja"],["review","Por supervisar"],["plan","Por planificar"],["today","Agenda de hoy"],["issues","Alertas"]];
  if(both&&!line)cards.push(["bills","Cobros abiertos"]);
  const visible=all.filter(r=>queue==="all"||r.queues.includes(queue));
  function reset(){select("");more(30)}
  return <section className="ops-panel">
    <header><div><h2>Panel operativo</h2><small>Órdenes recibidas, cotizaciones por agendar y asuntos pendientes · {today}</small></div>
      <button type="button" className="wc-main" onClick={()=>{actions.close();openOrderReception()}}>+ Recibir orden</button></header>
    <div className="ops-tools">
      {both?<select aria-label="Filtrar por línea" value={line} onChange={e=>{pick(e.target.value);show("all");reset()}}>
        <option value="">Ambas líneas</option><option value="ludic">Lúdica</option><option value="technical">Técnica</option>
      </select>:<b>{line==="technical"?"Técnica":"Lúdica"}</b>}
      <input type="search" value={query} aria-label="Buscar en el panel" placeholder="Empresa, orden, pacto, actividad o persona" onChange={e=>{search(e.target.value);reset()}}/>
      {query&&<button onClick={()=>{search("");reset()}}>Limpiar</button>}
    </div>
    <CoordinationDesk line={line} today={today}/>
    <div className="ops-cards">{cards.map(([key,title])=><button key={key} type="button" aria-pressed={queue===key} onClick={()=>{show(key);reset()}}>
      <b>{loading?"…":key==="all"?all.length:all.filter(r=>r.queues.includes(key)).length}</b>{title}
    </button>)}</div>
    {loading?<p role="status">Actualizando el panel…</p>:!visible.length?<p>Sin registros para esta selección.</p>:null}
    {visible.slice(0,limit).map(r=>{
      const receipt=r.receipt;
      return <article key={r.key}>
        <div className="ops-row">
          <div><b>{r.branch}</b><small>{r.item?.event?bogotaTime(r.item.event.start_time)+" · ":""}{r.day?(receipt?"Hasta ":"")+r.day:""}</small></div>
          <div><strong>{r.title}</strong><small>{r.caption}</small></div>
          <div><span>{r.state}</span>{r.alert&&<small className="ops-alert">{r.alert}</small>}</div>
          {receipt?<button type="button" aria-expanded={selected===r.key} onClick={()=>select(selected===r.key?"":r.key)}>{selected===r.key?"Cerrar":"Ver orden"}</button>:
            <button type="button" onClick={()=>actions.see(r.item!)}>Ver pendiente</button>}
        </div>
        {receipt&&selected===r.key&&<div className="ops-detail">
          <OrderFocus source={receipt.issuer} reference={receipt.reference} company={receipt.company} service={receipt.service}
            status={[receipt.minutes!=null?Number((receipt.minutes/60).toFixed(2))+" h":"",r.state].filter(Boolean).join(" · ")}/>
          {receipt.needs_review?(
            <button type="button" disabled={!user} className="wc-main" onClick={()=>review(receipt)}>{receipt.destination==="pending"?"Asignar línea":user===receipt.received_by?"Editar orden":"Supervisar orden"}</button>):
            <button type="button" className="wc-main" onClick={()=>actions.go(receipt)}>Abrir en {r.branch}</button>}
          <details><summary>Ver orden completa</summary><ArlSummary row={receipt} readOnly hideIdentity/></details>
        </div>}
      </article>
    })}
    {visible.length>limit&&<button onClick={()=>more(limit+30)}>Mostrar más</button>}
  </section>;
}
