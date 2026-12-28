import {hasCoordinates} from "../../supabase/functions/_shared/location";
import { sections, availableAreas, type Area } from "./workAreas";
import type { AuthenticatedIdentity } from "./authService";
import type { Company } from "../components/ServiceClients";
import type { CotizacionGuardadaRecord, OrdenLogisticaRecord, FacilitadorConPila, CuentaCobroFacilitador, PaqueteAuditoriaSuraRecord } from "../types/enterprise";
import type { LudicaCalendarEvent } from "./ludicaCalendarService";
import type { BacklogOrderCard } from "./calendarBridgeService";
import type { BandejaCorreoOperacionesRecord } from "./supabaseRepository";
import type { TechnicalWorkspace } from "./technicalWorkflowService";
import { canAccessModule, canManageCalendarCategory, canSeeEconomics, canUseLine } from "../../supabase/functions/_shared/accessControl";
import { serviceVisitProgress } from "../lib/serviceProgress";
import {fieldIssues,fieldTotals,type FieldControl,type FieldTotals} from "./fieldReview";
import {technicalMonthlyBalance} from "../../supabase/functions/_shared/technicalWorkflow";
import {settleService,type LinkedBill,type Settlement,type SettlementSource} from "./serviceSettlement";

export type WorkSource = {
  identity: AuthenticatedIdentity; quotes:CotizacionGuardadaRecord[]; events:LudicaCalendarEvent[];
  orders:OrdenLogisticaRecord[]; people:FacilitadorConPila[]; mail:BandejaCorreoOperacionesRecord[];
  audits:PaqueteAuditoriaSuraRecord[];
};
export type Inquiry={id:string; code:string; recipient:string; subject:string; body:string; created_at:string; resolved_at:string|null};
export type Relationship={quote_id:string|null;workspace_id:string|null;payer:string;beneficiary:string};
export const stages=["Por contactar","En conversación","Esperando respuesta","Seguimiento cerrado"] as const;
export type Follow={code:string;revision:number;stage:typeof stages[number];due:string|null;note:string;logged_at:string};
export type Dispatch={quote_id:string;code:string;dispatched_at:string|null;accepted:boolean};
export type Supplement={
  directory:Company[]; bills:CuentaCobroFacilitador[]; backlog:BacklogOrderCard[];
  projects:TechnicalWorkspace[]; messages:Inquiry[]; links:Relationship[];contacts:Follow[];
  dispatch:Dispatch[];
  field?:FieldControl[];
  settlements?:SettlementSource[];partial?:boolean;
};
export const emptySupplement:Supplement={directory:[],bills:[],backlog:[],projects:[],messages:[],links:[],contacts:[],dispatch:[]};
export { sections, availableAreas, type Area };
export type Item={
  key:string; id:string; area:Area; title:string; subtitle:string; day:string; state:string;
  companies:string[]; code?:string; amount?:number; transport?:number; hours?:number; issues:string[];
  event?:LudicaCalendarEvent; message?:Inquiry; quoteId?:string; finished?:boolean; contact?:string;
  history?:Follow[];workers?:string[];
  serviceIds?:string[]; fieldTotals?:FieldTotals; control?:FieldControl;
  stock?:{name:string;qty:number}[]; balance?:number; received?:number;
  financialMonths?:FinancialMonth[];
  settlement?:Settlement;
};
type FinancialMonth={month:string; receivable:number; payable:number; result:number|null};

function projectMonths(project:TechnicalWorkspace):FinancialMonth[]{
  const pending=new Map<string,{receivable:number;payable:number}>();
  const invoiced=new Set<string>();
  for(const f of project.finance){
    if(f.status==="cancelled")continue;
    if(f.type==="client_invoice")invoiced.add(f.month);
    if(f.status!=="pending"||f.type==="additional_resource")continue;
    const values=pending.get(f.month)??{receivable:0,payable:0};
    if(f.type==="client_invoice")values.receivable+=f.amount;
    else if(f.type==="expense"||f.type==="consultant_payment")values.payable+=f.amount;
    pending.set(f.month,values);
  }
  return technicalMonthlyBalance(project).map(({month,operatingResult})=>({
    month,receivable:pending.get(month)?.receivable??0,payable:pending.get(month)?.payable??0,
    result:invoiced.has(month)&&Number.isFinite(operatingResult)?operatingResult:null,
  }));
}
export function monthlyProjection(projects:Item[],from:string){
  const [year,month]=from.split("-").map(Number);
  return Array.from({length:Math.min(3,(9999-year)*12+13-month)},(_,i)=>{
    const key=new Date(Date.UTC(year,month-1+i,1)).toISOString().slice(0,7);
    const entries=projects.flatMap(p=>p.financialMonths?.filter(m=>m.month===key)??[]);
    const sum=(field:"receivable"|"payable"|"result")=>entries.reduce((n,r)=>n+Math.round((r[field]??0)*100),0)/100;
    const receivable=sum("receivable"),payable=sum("payable");
    const included=entries.filter(r=>r.result!=null).length;
    return {month:key,count:entries.length,included,receivable,payable,difference:Math.round((receivable-payable)*100)/100,
      result:included?sum("result"):null};
  });
}
export type Client={key:string; name:string; nit:string; directory?:Company};
export const fold=(s:string)=>s.normalize("NFD").replace(/\p{M}/gu,"").toLowerCase().trim();
export const nitKey=(s:string)=>s?.replace(/\D/g,"")||"";
export const localDay=(date:string|number=Date.now())=>{
  const t=typeof date==="number"?date:/^\d{4}-\d\d-\d\d$/.test(date)?Date.parse(date+"T12:00:00Z"):Date.parse(date);
  return Number.isFinite(t)?new Date(t-18000000).toISOString().slice(0,10):"";
};
export const daysBetween=(a:string,b:string)=>Math.round((Date.parse(b)-Date.parse(a))/86400000);
export const cop=(n?:number)=>n==null||!Number.isFinite(n)?"—":n.toLocaleString("es-CO",{style:"currency",currency:"COP",maximumFractionDigits:2});
const distinct=(list:string[])=>Array.from(new Set(list.filter(Boolean)));
const finite=(value:number)=>Number.isFinite(value)?value:undefined;
function eventWorkers(event:LudicaCalendarEvent,ids:Map<string,string>){
  return distinct([event.facilitador_id,event.assigned_worker_id,...event.co_workers??[]]
    .map(id=>id && (ids.get(id)||id) || ""));
}
export function buildWork(source:WorkSource, extra:Supplement, today:string, now=Date.now()){
  const {identity:{role,id,facilitatorId}}=source;
  const external=role==="facilitador_externo";
  const finance=canSeeEconomics(role,"");
  const tech=canAccessModule(role,"TECNICA_CONSULTORIA_SST");
  const clients=new Map<string,Client>();
  const nitIndex=new Map<string,string[]>();
  const directory=external?[]:extra.directory;
  for(const company of directory){
    const key="d:"+company.id, nit=nitKey(company.nit);
    clients.set(key,{key,name:company.name,nit:company.nit,directory:company});
    if(nit)nitIndex.set(nit,[...nitIndex.get(nit)??[],key]);
  }
  function client(name:string,raw:string,origin:string) {
    const nit=nitKey(raw), registered=nitIndex.get(nit);
    const key=registered?.length===1?registered[0]:nit && !registered?"n:"+nit:"unlinked:"+origin;
    if(!clients.has(key))clients.set(key,{key,name,nit:raw});
    return key;
  }
  const quotes=source.quotes.filter(q=>!external&&canUseLine(role,q.linea_operativa));
  const byId=new Map(quotes.map(q=>[q.id,q]));
  const byCode=new Map<string,typeof quotes[number]|null>();
  for(const q of quotes)if(q.codigo_consecutivo)byCode.set(q.codigo_consecutivo,byCode.has(q.codigo_consecutivo)?null:q);
  const links=new Map(extra.links.map(link=>[link.quote_id?"q:"+link.quote_id:"p:"+link.workspace_id,link]));
  const connections=(key:string,fallback:()=>string)=>{
    const link=links.get(key);
    if(!link)return [fallback()];
    const keys=distinct(["d:"+link.beneficiary,"d:"+link.payer].filter(k=>clients.has(k)));
    return keys.length?keys:[fallback()];
  };
  const quoteClients=new Map(quotes.map(q=>[q.id,connections("q:"+q.id,()=>client(q.empresa_nombre,q.empresa_nit,"q:"+q.id))]));
  const fromQuote=(q?:typeof quotes[number]|null)=>q?quoteClients.get(q.id)??[]:[];
  const field=finance?extra.field??[]:[];
  const controls=new Map(field.map(row=>[row.event_id,row]));
  const settlements=new Map((finance?extra.settlements??[]:[]).map(s=>[s.quote_id,s]));
  const serviceCosts=new Map<string,FieldControl[]>();
  const eventQuotes=new Map<string,string>();
  const projectQuotes=new Map<string,string>();
  const serviceProjects=new Map<string,TechnicalWorkspace[]>();
  for(const row of field){
    if(!row.quote_id||!byId.has(row.quote_id))continue;
    eventQuotes.set(row.event_id,row.quote_id);
  }
  const result:Item[]=[];
  const add=(v:Omit<Item,"key">)=>result.push({...v,key:v.area+":"+v.id});
  const people=source.people.filter(p=>external?p.id===facilitatorId||p.user_id===id:finance||canUseLine(role,p.linea_operativa)||p.linea_operativa==="MIXTA");
  const ids=new Map<string,string>();
  for(const person of people){ids.set(person.id,person.id);if(person.user_id)ids.set(person.user_id,person.id);}
  const workers=(event:LudicaCalendarEvent)=>eventWorkers(event,ids);
  const events=source.events.filter(e=>e.status!=="cancelled" && (external?
    e.assigned_worker_id===id || Boolean(facilitatorId&&e.facilitador_id===facilitatorId) || e.co_workers?.includes(id):
    canManageCalendarCategory(role,e.category)));
  const visits=new Map<string,LudicaCalendarEvent[]>(), eventClients=new Map<string,string[]>();
  const calendars=new Map<string,LudicaCalendarEvent[]>(), conflicts=new Map<string,string[]>();
  const flag=(e:LudicaCalendarEvent,msg:string)=>conflicts.set(e.id,distinct([...conflicts.get(e.id)??[],msg]));
  const projectClients=new Map<string,string[]>();
  if(tech)for(const p of extra.projects){
    const c=p.core;
    const projectQuote=c.quoteId?byId.get(c.quoteId):byCode.get(c.quoteReference||"");
    if(projectQuote){
      projectQuotes.set(c.id,projectQuote.id);
      const list=serviceProjects.get(projectQuote.id)??[];
      list.push(p);serviceProjects.set(projectQuote.id,list);
    }
    const linked=projectQuote?quoteClients.get(projectQuote.id):undefined;
    const projectKey="p:"+c.id;
    const keys=linked?.length?linked:connections(projectKey,()=>client(c.company,c.companyNit,projectKey));
    if(!linked?.length && !links.has(projectKey) && c.servicePayerId){
      const payer="d:"+c.servicePayerId;
      if(clients.has(payer) && !keys.includes(payer))keys.push(payer);
    }
    projectClients.set(c.id,keys);
    const finished=p.state==="closed";
    const issues:string[]=[];
    if(!finished){
      if(c.endDate && c.endDate<today)issues.push("Vigencia vencida");
      if(p.executions.some(x=>x.review==="pending"))issues.push("Revisión de ejecución");
      if(p.documents.some(d=>d.status!=="approved"&&d.dueDate&&d.dueDate<today))issues.push("Documento vencido");
      if(p.orders.some(o=>o.status==="provisional"))issues.push("Orden provisional");
    }
    const invoices=finance?p.finance.filter(f=>f.type==="client_invoice"&&f.status!=="cancelled"):[];
    const balance=invoices.filter(f=>f.status==="pending").reduce((n,f)=>n+f.amount,0);
    const received=invoices.filter(f=>f.status==="paid").reduce((n,f)=>n+f.amount,0);
    if(balance>0)issues.push("Factura por cobrar");
    add({area:"project",id:c.id,title:c.title,subtitle:c.company,code:c.quoteReference,day:c.endDate,serviceIds:projectQuote?[projectQuote.id]:[],
      state:finished?"Cerrado":p.state==="active"?"En ejecución":"Planeación",companies:keys,issues,finished,
      balance:finance?balance:undefined,received:finance?received:undefined,
      financialMonths:finance?projectMonths(p):undefined});
  }
  for(const e of events){
    const ref=e.cotizacion_id||controls.get(e.id)?.quote_id||projectQuotes.get(e.technical_workspace_id||"");
    const quote=ref?byId.get(ref):byCode.get(e.consecutivo_siggy||"");
    if(quote)eventQuotes.set(e.id,quote.id);
    if(quote)visits.set(quote.id,[...visits.get(quote.id)??[],e]);
    const keys=fromQuote(quote);
    eventClients.set(e.id,keys.length?keys:projectClients.get(e.technical_workspace_id||"")??[]);
    for(const person of workers(e))calendars.set(person,[...calendars.get(person)??[],e]);
  }
  // A technical visit may carry only the workspace id. Resolve that link before
  // summing costs and count a visit just once, even across two loaded pages.
  for(const [id,control] of controls){
    const service=eventQuotes.get(id);
    if(!service)continue;
    const list=serviceCosts.get(service)??[];
    list.push(control);
    serviceCosts.set(service,list);
  }
  for(const rows of calendars.values()){
    let last:LudicaCalendarEvent|undefined;
    for(const e of rows.sort((a,b)=>Date.parse(a.start_time)-Date.parse(b.start_time))){
      if(last && Date.parse(last.end_time)>Date.parse(e.start_time)){
        flag(e,"Cruce de horario");flag(last,"Cruce de horario");
        if(Date.parse(last.end_time)>Date.parse(e.end_time))continue;
      }
      if(last && Date.parse(last.end_time)===Date.parse(e.start_time)){
        const a=hasCoordinates(last)?last:last.activity_location;
        const b=hasCoordinates(e)?e:e.activity_location;
        if(hasCoordinates(a)&&hasCoordinates(b)&&(a.latitude!==b.latitude||a.longitude!==b.longitude)){
          flag(e,"Sin tiempo de traslado entre sedes");
          flag(last,"Sin tiempo de traslado entre sedes");
        }
      }
      last=e;
    }
  }
  for(const e of events){
    const finished=e.status==="completed";
    const issues=finished?[]:[...conflicts.get(e.id)??[]];
    if(!finished && Date.parse(e.end_time)<now)issues.push("Sin cerrar");
    if(!workers(e).length&&!finished)issues.push("Sin asignar");
    if(!finished&&!e.location_address?.trim())issues.push("Falta dirección");
    const control=controls.get(e.id);
    if(control)issues.push(...fieldIssues(control,Date.parse(e.start_time)<=now));
    const service=eventQuotes.get(e.id);
    const stock=(e.inventory_items||[]).map(i=>({name:i.item_name,qty:i.quantity_planned}));
    add({area:"visit",id:e.id,day:localDay(e.start_time),event:e,workers:workers(e),title:e.title,subtitle:[e.company_name_snapshot,e.assigned_worker_name,e.location_address].filter(Boolean).join(" · "),
      code:e.consecutivo_siggy,companies:eventClients.get(e.id)!,issues,stock,finished,
      serviceIds:service?[service]:[],control,fieldTotals:control?fieldTotals([control]).totals:undefined,
      state:finished?"Realizada":e.status==="confirmed"?"Confirmada":e.status==="on_site"?"En sitio":e.status==="in_progress"?"En curso":"Programada"});
  }
  const waiting=new Set<string>();
  if(!external)for(const r of extra.backlog){
    if(!canManageCalendarCategory(role,r.category)||r.estado_orden==="AGENDADA_EN_CALENDARIO")continue;
    const q=r.quoteId?byId.get(r.quoteId):byCode.get(r.consecutivo_siggy);
    if(q && visits.has(q.id))continue;
    if(q)waiting.add(q.id);
    add({area:"request",id:r.id,title:r.title,day:localDay(r.created_at),subtitle:r.company,code:r.consecutivo_siggy,
      companies:fromQuote(q),issues:["Por agendar"],state:"Por agendar",serviceIds:q?[q.id]:[],quoteId:r.technicalPlanning&&tech?q?.id:undefined});
  }
  const sent=new Map<string,BandejaCorreoOperacionesRecord>();
  for(const m of source.mail){
    const old=sent.get(m.consecutivo_cotizacion);
    if(!old||Date.parse(m.fecha_despacho)>Date.parse(old.fecha_despacho))sent.set(m.consecutivo_cotizacion,m);
  }
  const audited=new Set(source.audits.map(a=>a.consecutivo));
  const dispatched=new Map(extra.dispatch.map(r=>[r.quote_id,r]));
  const historyByCode=new Map<string,Follow[]>();
  for(const c of extra.contacts){
    if(!historyByCode.has(c.code))historyByCode.set(c.code,[]);
    historyByCode.get(c.code)!.push(c);
  }
  for(const q of quotes){
    const code=q.codigo_consecutivo, unique=byCode.get(code)===q;
    const mail=unique?sent.get(code):undefined;
    const confirmed=dispatched.get(q.id);
    const accepted=settlements.has(q.id)||(confirmed?.accepted??(q.canal==="PARTICULAR"&&mail?.estado_aprobacion_cliente==="APROBADO_POR_CLIENTE"));
    const dateSent=confirmed?.dispatched_at||mail?.fecha_despacho;
    const linked=visits.get(q.id)??[];
    const audit=q.estado==="EJECUTADO_AUDITADO" || (unique&&audited.has(code));
    const completed=serviceVisitProgress(linked,audit).executed;
    const state=audit?"Auditada":completed?"Ejecutada":linked.length?"Agendada":waiting.has(q.id)||accepted?"Por agendar":
      confirmed||mail||q.estado==="DESPACHADO"?"Enviada":q.estado==="APROBADO_LIDER"?"Aprobada":"Borrador";
    const issues:string[]=[];
    const history=unique?(historyByCode.get(code)??[]).sort((a,b)=>b.revision-a.revision):undefined;
    if(history?.[0]?.due&&history[0].due<=today)issues.push("Retomar contacto");
    if(q.requires_financial_review&&finance)issues.push("Revisión económica");
    if(state==="Aprobada")issues.push("Por enviar");
    if(state==="Por agendar"&&!waiting.has(q.id))issues.push("Por agendar");
    if(state==="Enviada"&&!dateSent)issues.push("Verificar despacho");
    const costs=serviceCosts.get(q.id);
    const review=costs||settlements.has(q.id)?fieldTotals(costs??[],(settlements.has(q.id)||confirmed?.accepted)&&!q.requires_financial_review?q:undefined):undefined;
    if(review)issues.push(...review.issues);
    add({area:"quote",id:q.id,title:q.tematica||code,code,subtitle:q.empresa_nombre,day:localDay(dateSent||q.actualizado_en||q.creado_en),
      serviceIds:[q.id],fieldTotals:review?.totals,
      companies:fromQuote(q),state,issues,history,finished:completed||audit,contact:q.contacto_email,hours:q.duracion_horas,
      amount:finance?finite(q.total_propuesta):undefined,transport:finance?finite(q.costo_transporte):undefined});
  }
  if(finance)for(const o of source.orders){
    const q=byCode.get(o.cotizacion_codigo);
    const finished=o.estado_logistica==="ENTREGADO_EN_PLANTA";
    add({area:"order",id:o.id,title:o.codigo_orden,code:o.cotizacion_codigo,subtitle:[o.empresa_destino,o.municipio_destino].join(" · "),
      companies:fromQuote(q),day:localDay(o.creado_en),state:o.estado_logistica.replaceAll("_"," "),finished,quoteId:q?.id,serviceIds:q?[q.id]:[],
      issues:finished?[]:["Despacho pendiente"],stock:(o.items_solicitados||[]).map(i=>({name:i.nombre,qty:i.cantidad})),transport:finite(o.costo_transporte_pactado)});
  }
  if(finance)for(const m of extra.messages){
    const q=byCode.get(m.code);
    add({area:"message",id:m.id,day:localDay(m.created_at),message:m,title:m.subject,code:m.code,serviceIds:q?[q.id]:[],subtitle:(q?.empresa_nombre||"")+" · "+m.recipient,
      companies:fromQuote(q),state:m.resolved_at?"Atendida":"Nueva",issues:m.resolved_at?[]:["Solicitud del cliente"],finished:!!m.resolved_at});
  }

  const bills=extra.bills.filter(b=>finance||(external&&((facilitatorId&&b.facilitador_id===facilitatorId)||b.facilitador_id===id||b.assigned_worker_id===id)));
  const billed=new Map<string,Set<string>>();
  const serviceBills=new Map<string,LinkedBill[]>();
  for(const b of bills){
    const services=new Set<string>();
    const lineServices:(string|undefined)[]=[];
    const companies:string[]=[],issues:string[]=[];
    if(["DEVUELTA","REQUIERE_DETALLES"].includes(b.estado))issues.push("Corregir cuenta");
    if(finance&&["EN_REVISION","RADICADA"].includes(b.estado))issues.push("Revisar cuenta");
    if(finance&&b.estado==="APROBADA")issues.push("Por pagar");
    for(const item of b.items??[]){
      const service=eventQuotes.get(item.evento_id??"")??(item.technical_workspace_id?
        projectQuotes.get(item.technical_workspace_id):!item.evento_id?byCode.get(item.consecutivo_siggy||"")?.id:undefined);
      lineServices.push(service);
      if(service)services.add(service);
      if(item.evento_id && controls.get(item.evento_id)?.duplicates && !["RECHAZADA","BORRADOR"].includes(b.estado)
        && !issues.includes("Campo · Posible transporte repetido"))issues.push("Campo · Posible transporte repetido");
      const keys=item.evento_id?eventClients.get(item.evento_id):item.technical_workspace_id?projectClients.get(item.technical_workspace_id):fromQuote(byCode.get(item.consecutivo_siggy||""));
      if(keys)companies.push(...keys);
      if(["RECHAZADA","BORRADOR"].includes(b.estado))continue;
      const visit=item.technical_execution_id?"execution:"+item.technical_execution_id:item.evento_id?"visit:"+item.evento_id:"";
      if(!visit)continue;
      const key=(ids.get(b.facilitador_id)||b.facilitador_id)+":"+visit;
      const bucket=billed.get(key)??new Set();
      if(bucket.has(b.id)&&!issues.includes("Posible duplicado"))issues.push("Posible duplicado");
      bucket.add(b.id);billed.set(key,bucket);
    }
    for(const id of services){
      const list=serviceBills.get(id)??[];
      list.push({bill:b,services:lineServices});serviceBills.set(id,list);
    }
    add({area:"bill",id:b.id,title:b.numero_consecutivo||b.consecutivo||"Cuenta",day:localDay(b.fecha_radicacion),issues,
      serviceIds:[...services],
      companies:distinct(companies),state:b.estado.replaceAll("_"," "),subtitle:b.facilitador_nombre+" · "+b.periodo_mes_anio,
      amount:finite(b.total_liquidado),hours:b.total_horas,finished:b.estado==="PAGADA"||b.estado==="RECHAZADA"});
  }
  if(settlements.size){
    const visitRows=new Map(result.filter(r=>r.area==="visit").map(r=>[r.id,r]));
    const pendingOrders=new Set(result.filter(r=>r.area==="order"&&!r.finished).map(r=>r.quoteId));
    for(const quote of result){
      if(quote.area!=="quote")continue;
      const id=quote.id, source=settlements.get(id);
      if(!source)continue;
      quote.settlement=settleService({quote,source,workerIds:ids,partial:!!extra.partial||!!byId.get(id)?.requires_financial_review,
        visits:(visits.get(id)??[]).map(v=>visitRows.get(v.id)!),projects:serviceProjects.get(id)??[],
        controls:serviceCosts.get(id)??[],bills:serviceBills.get(id)??[],
        pendingOrder:pendingOrders.has(id),pendingSchedule:waiting.has(id)});
      if(quote.settlement.blockers.length&&quote.finished)quote.issues.push("Cierre pendiente");
    }
  }
  const repeated=new Set([...billed.values()].filter(v=>v.size>1).flatMap(v=>[...v]));
  for(const row of result)if(row.area==="bill"&&repeated.has(row.id)&&!row.issues.includes("Posible duplicado"))row.issues.push("Posible duplicado");
  for(const p of people.filter(p=>p.activo!==false)){
    const booked=(calendars.get(p.id)||[]).filter(e=>localDay(e.start_time)===today);
    const issues=finance||external?p.bloqueado_para_servicio||!p.verificado_por_operaciones?["Revisar seguridad social"]:[]:[];
    add({area:"person",id:p.id,title:p.nombre_completo,subtitle:p.especialidad||"",companies:[],day:today,
      issues,state:booked.length+" hoy",hours:booked.reduce((total,e)=>total+(Date.parse(e.end_time)-Date.parse(e.start_time))/3600000,0)});
  }
  function candidates(e:LudicaCalendarEvent,buffer=0){
    if(external)return [];
    const line=["ludica_arl","pausa_activa"].includes(e.category)?"LUDICA_VIVENCIAL":"TECNICA_HIGIENE";
    return people.filter(p=>p.activo!==false && !workers(e).includes(p.id) && !p.bloqueado_para_servicio && p.verificado_por_operaciones &&
      (p.linea_operativa===line||p.linea_operativa==="MIXTA") && !(calendars.get(p.id)||[]).some(other=>
        Date.parse(other.start_time)<Date.parse(e.end_time)+buffer*60000 && Date.parse(e.start_time)-buffer*60000<Date.parse(other.end_time)));
  }
  return {rows:result,clients,candidates,finance,external};
}

export const triggers={
  follow:"Días desde el envío pendiente de respuesta",due:"Días hasta vencer el proyecto",bill:"Días desde la radicación sin revisar",
  pending:"Días de despacho pendiente",visit:"Días hasta una actividad",conflict:"Cruces de agenda",duplicate:"Posibles cobros repetidos",
  unassigned:"Actividades sin asignar",charge:"Facturas por cobrar en COP",docs:"Documentos vencidos",pila:"Seguridad social por revisar",message:"Solicitud del cliente sin atender",
};
export type Trigger=keyof typeof triggers;
export const triggerArea:Record<Trigger,Area>={follow:"quote",due:"project",bill:"bill",pending:"order",visit:"visit",conflict:"visit",duplicate:"bill",unassigned:"visit",charge:"project",docs:"project",pila:"person",message:"message"};
export type Watch={id:string;name:string;metric:Trigger;amount:number;effect:"alert"|"star";enabled:boolean};
export function permittedTriggers(role:AuthenticatedIdentity["role"]){
  return (Object.keys(triggers) as Trigger[]).filter(k=>availableAreas(role).includes(triggerArea[k])&&
    (!["charge","bill"].includes(k)||canSeeEconomics(role,"")) && (k!=="pila"||role==="facilitador_externo"||canSeeEconomics(role,"")));
}
export function validWatch(w:Watch,allowed:Trigger[]){
  return !!w && typeof w.name==="string" && w.name.trim().length>0 && w.name.length<=100 && typeof w.id==="string" &&
    allowed.includes(w.metric) && Number.isSafeInteger(w.amount) && w.amount>=0 && (w.metric==="charge"||w.amount<=3650) &&
    ["alert","star"].includes(w.effect) && typeof w.enabled==="boolean";
}
export function matchWatch(w:Watch,row:Item,today:string){
  if(!w.enabled||row.area!==triggerArea[w.metric])return false;
  const age=daysBetween(row.day,today);
  switch(w.metric){
    case "follow":return row.state==="Enviada"&&row.history?.[0]?.stage!=="Seguimiento cerrado"&&!row.issues.includes("Verificar despacho")&&age>=w.amount;
    case "bill":return row.issues.includes("Revisar cuenta")&&age>=w.amount;
    case "due":return !row.finished&&-age<=w.amount;
    case "visit":return !row.finished&&age<=0&&-age<=w.amount;
    case "pending":return !row.finished&&age>=w.amount;
    case "charge":return (row.balance??0)>w.amount;
    case "conflict":return row.issues.includes("Cruce de horario");
    case "unassigned":return row.issues.includes("Sin asignar");
    case "duplicate":return row.issues.includes("Posible duplicado");
    case "pila":return row.issues.includes("Revisar seguridad social");
    case "docs":return row.issues.includes("Documento vencido");
    case "message":return !row.finished;
  }
}
