import {AssignmentReview,type Allocation} from "./AssignmentReview";
import {OrderFocus} from "./OrderFocus";
import {OrderEvidence,saveOriginal} from "./OrderEvidence";
import {OperationsPanel,type PanelActions} from "./OperationsPanel";
import {OrderCard} from "./OrderCard";
import {ArlRegister} from "./ArlRegister";
import {OrderFields,readOrderDraft,clearOrderDraft} from "./OrderFields";
import {contactAndNotes,readSites,splitContact} from "../services/orderParts";
import {IntakeActivities} from "./IntakeActivities";
import {colmenaQuantityIssue} from "../services/arlImport";
import {orderLabels} from "../services/arlFormats";
import React, { useEffect, useRef, useState } from "react";
import { captureAccountGuard } from "../lib/accountStorage";
import { getSupabaseClient } from "../lib/supabase";
import "../styles/arl-intake.css";

type Progress={receipt:string;people:number;minutes:number;unscheduled:number;declined:number;required:number;approved:number;corrections:number;reviewing:number;closed:number;assignments:number};
export type ArlReceipt = {
  progress?:Progress;
  edit_version?:number; reviewed_at?:string|null; needs_review:boolean; received_by:string; details:Record<string,string>;
  id: string;
  project_key: string;
  destination: "ludic" | "technical" | "pending";
  issuer: string;
  reference: string;
  company: string;
  nit: string;
  service: string;
  address: string;
  instructions: string;
  delivery: string;
  contact: string;
  starts: string | null;
  ends: string | null;
  at_time: string | null;
  minutes: number | null;
  budget: number | null;
  transport: number | null;
  received_at: string;
  project_id: string | null;
  order_id: string | null;
  event_id: string | null;
  scheduled_minutes?: number;
  visit_ids?: string[];
};
export function hasRemainingVisit(row:ArlReceipt){
  return !row.event_id || (row.minutes!=null && (row.scheduled_minutes??row.minutes)<row.minutes);
}
export function orderStage(r:ArlReceipt){
  const p=r.progress;
  if(!p)return r.order_id||r.event_id||r.visit_ids?.length?"Estado por verificar":"Sin asignar";
  if(!p.people)return "Sin asignar";
  if(p.declined||!p.minutes||(r.minutes!=null&&p.minutes<r.minutes))return "Asignación parcial";
  if(r.minutes!=null&&p.minutes>r.minutes)return "Revisar horas";
  return "Asignada";
}
export function arlNotes(row: ArlReceipt) {
  return [row.instructions, contactAndNotes(row), row.address && "Lugar: " + row.address].filter(Boolean).join("\n");
}
export function ArlSummary({ row, readOnly=false, embedded=false, showValue=true, hideIdentity=false }: { hideIdentity?:boolean;showValue?:boolean;row: ArlReceipt;readOnly?:boolean;embedded?:boolean }) {
  const contact=splitContact({...row.details,contact:row.contact});

  const sites=readSites(row.details||{});
  const labels=orderLabels(row.issuer,row.details?.formatSnapshot);
  const money = (value: number) => "$" + value.toLocaleString("es-CO");
  const date=(value:string)=>value.replace(/^(\d{4})-(\d{2})-(\d{2})$/, "$3/$2/$1");
  const info=row.details||{};
  const extra=Object.entries(labels).filter(([k])=>info[k]&&!["sites","email","riskNotes","pact","schedule"].includes(k));
  const people=[
    ["Empresa cliente",info.client||row.issuer],["NIT de la usuaria",row.nit],
    ["Profesional solicitado",info.suggested||info.provider],["Contacto",contact.contact],
    ["Teléfono",contact.phone],["Correo",contact.email],["Correo general",contact.orderEmail]
  ].filter(([,value])=>value);
  const metrics=[
    ["Inicio",row.starts&&date(row.starts)],["Visita",info.visitDate&&date(info.visitDate)],
    ["Hora",row.at_time?.slice(0,5)],["Vencimiento",!embedded&&row.ends&&date(row.ends)],
    ["Horas",hideIdentity&&!embedded&&row.minutes!=null&&Number((row.minutes/60).toFixed(2)).toLocaleString("es-CO")+" h"],
    ["Valor",showValue&&row.budget!=null&&money(row.budget)],
    ["Transporte",row.transport!=null&&money(row.transport)],
    ["Pacto",info.pact],["Cronograma",info.schedule]
  ].filter(([,value])=>value);
  return <div className="arl-summary">
    {!embedded&&!hideIdentity&&<OrderFocus source={row.issuer} company={row.company} service={row.service}
      reference={(info.origin==="direct"?"Orden directa":info.pact?"Secuencia":"Orden")+" "+row.reference}
      status={row.minutes==null?undefined:Number((row.minutes/60).toFixed(2)).toLocaleString("es-CO")+" h en la orden"}/>}
    <div className="arl-brief">
      <dl>{metrics.map(([label,value])=><div key={String(label)}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
    </div>
    {row.destination==="ludic"&&row.minutes!=null&&<div>
      Agenda · {+((row.scheduled_minutes||0)/60).toFixed(2)} h programadas · {+((row.minutes-(row.scheduled_minutes||0))/60).toFixed(2)} h disponibles
    </div>}
    {sites.length>0&&<div className="arl-breakdown">
      {sites.length>0&&<section><h4>Sedes y horas <b>{sites.length}</b></h4>
        <dl>{sites.map((site,i)=><div key={i}><dt>{site.name||"Sede pendiente"}</dt><dd>{site.hours?site.hours+" h":"Por definir"}</dd></div>)}</dl>
      </section>}
    </div>}
    <div className="arl-folds">
      {(people.length>0||row.address)&&<details><summary>Contacto y ubicación</summary>
        <dl className="arl-facts">{people.map(([label,value])=><div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
        {row.address&&<p><strong>Lugar</strong><br/>{row.address}</p>}
      </details>}
      {row.instructions&&<details><summary>Indicaciones de la orden</summary><p>{row.instructions}</p></details>}
      {info.riskNotes&&<details><summary>Anexo de riesgos</summary><p>{info.riskNotes}</p></details>}
      {extra.length>0&&<details><summary>{info.origin==="direct"||!row.issuer?"Datos adicionales de la orden":"Datos proporcionados por "+row.issuer}</summary><dl className="arl-facts arl-origin">
        {extra.map(([k,l])=>{
          const raw=info[k];
          const display=k==="rate"&&/^\d+$/.test(raw)?money(Number(raw)):k==="created"?date(raw):raw;
          return <div key={k} className={raw.length>100?"arl-long-note":undefined}><dt>{l}</dt><dd>{display}</dd></div>;
        })}
      </dl></details>}
      {info.sourceText&&<details><summary>Mensaje original recibido</summary><pre>{info.sourceText}</pre></details>}
    </div>
    <OrderEvidence row={row}/>
    {!readOnly&&!row.needs_review&&<OrderCard kind="arl" id={row.id} key={row.id}/>}
  </div>;
}

function ProgressBadge({row}:{row:ArlReceipt}){
  const p=row.progress;
  const status=orderStage(row);
  const tone=status==="Asignada"?"assigned":status==="Sin asignar"?"empty":status==="Estado por verificar"?"unknown":"partial";
  return <>
    <span className="order-badge" data-tone={tone}>{status}</span>
    {row.needs_review&&<span className="arl-waiting">En supervisión</span>}
    {!!p?.people&&<span>{p.people} {p.people===1?"persona":"personas"} · {+(p.minutes/60).toFixed(2)}{row.minutes!=null?" de "+ +(row.minutes/60).toFixed(2):""} h{p.unscheduled?" · "+p.unscheduled+" por agendar":""}</span>}
    {!!p?.declined&&<span className="order-badge" data-tone="empty">{p.declined} por reasignar</span>}
    {!!p?.required&&<span className="order-badge" data-tone={p.corrections?"empty":p.reviewing?"partial":p.closed===p.required?"assigned":"unknown"}>
      {p.corrections?"Por corregir":p.reviewing?"En revisión":p.closed===p.required?"Entregas cerradas":p.approved===p.required?"Por cerrar":"Por entregar"} · {p.approved}/{p.required} aprobados
    </span>}
  </>;
}

function ReviewFiles({id}:{id:string}){
  const [rows,setRows]=useState<Allocation[]>([]);
  const [error,fail]=useState("");
  const [busy,wait]=useState(false);
  async function load(){
    const guard=captureAccountGuard();
    wait(true);fail("");
    try{
      const db=getSupabaseClient();
      if(!db)throw Error("Conecta SIGGY para revisar los documentos.");
      const {data,error}=await db.rpc("operation_card",{p_kind:"arl",p_id:id});
      guard();
      if(error)throw Error(error.message);
      setRows(data.roster??[]);
    }catch(e){fail(e instanceof Error?e.message:"No se pudo consultar la entrega.")}
    finally{wait(false)}
  }
  return <details className="arl-ticket-detail" onToggle={e=>{if(e.target===e.currentTarget&&e.currentTarget.open)void load()}}>
    <summary>Revisar archivos por facilitador</summary>
    {busy&&<p role="status">Consultando entregas…</p>}
    {error&&<p role="alert">{error}</p>}
    {rows.length>0&&<AssignmentReview individual rows={rows} count={0} total={0} dirty={busy||!!error}
      reload={async()=>{await load();window.dispatchEvent(new Event("siggy-orders-updated"))}}/>}
  </details>;
}

function ReceiptDetails({row,showValue}:{row:ArlReceipt;showValue:boolean}){
  const [opened,setOpened]=useState(false);
  return <details className="arl-ticket-detail" onToggle={e=>{if(e.currentTarget.open)setOpened(true)}}>
    <summary>Ver detalles de la orden</summary>
    {opened&&<ArlSummary row={row} embedded showValue={showValue}/>}
  </details>;
}

const fields = [
  ["issuer", "ARL", 150], ["reference", "Número de orden", 100],
  ["company", "Empresa usuaria", 200], ["service", "Servicio o actividad", 180],
  ["nit", "NIT de la usuaria", 30], ["contact", "Nombre del contacto", 180],
  ["address", "Lugar o dirección", 250],
] as const;
export type InboxFilter={search:string;empty:boolean;revision:string};
export function QuoteTicket({code,company,title,hours,disabled,open,label}:{code:string;company:string;title:string;hours?:number|null;disabled:boolean;open:()=>void;label:string}){
  return <article className="arl-ticket" data-line="quote">
    <div className="arl-ticket-head">
      <div className="arl-ticket-copy">
        <div className="arl-tags"><b>Cotización</b><span>{code}</span></div>
        <h3>{company||title}</h3>{title&&company&&<p>{title}</p>}
      </div>
      {hours!=null&&hours>0&&<strong>{Number(hours.toFixed(2)).toLocaleString("es-CO")} h</strong>}
      <button type="button" className="action-btn-primary" disabled={disabled} onClick={open}>{label}</button>
    </div>
  </article>;
}
type Props = {
  expanded?:boolean;
  embeddedTab?:boolean;
  incoming?:(filter:InboxFilter)=>React.ReactNode;
  onTeam?:(id:string)=>void;
  onReceipts?: (rows:ArlReceipt[])=>void;
  management?:boolean;
  inspection?:{id:string};
  dashboard?:PanelActions;
  line?: ArlReceipt["destination"];
  onWork?: (row: ArlReceipt) => void;
  disabled?: boolean;
  revision?: string;
  central?:boolean;
  onEditing?:(editing:boolean)=>void;
  onSaving?:(saving:boolean)=>void;
};
export function ArlInbox({ incoming,expanded,embeddedTab,line, onWork, disabled, revision, dashboard,central,onEditing,onSaving,management,inspection,onTeam,onReceipts }: Props) {
  const [loadingRows,loading]=useState(true);
  const [rows, setRows] = useState<ArlReceipt[]>([]);
  const [activityPlan,openPlan]=useState("");
  const [manual,setManual]=useState(false);
  const [creating, setCreating] = useState(false);
  const [review,setReview]=useState<ArlReceipt>();
  const [user,setUser]=useState("");
  const editing=!!review && review.received_by===user;
  const [history, setHistory] = useState(false);
  const [query, setQuery] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [failure, setFailure] = useState("");
  const [reload, setReload] = useState(0);
  const original=useRef<File>();
  const request = useRef("");
  const panel = useRef<HTMLDetailsElement>(null);
  useEffect(()=>onEditing?.(creating),[creating,onEditing]);
  useEffect(()=>onSaving?.(busy),[busy,onSaving]);
  const refresh = () => setReload(n=>n+1);
  useEffect(()=>{
    const guard = captureAccountGuard();
    let active = true;
    async function load() {
      try {
        const db = getSupabaseClient();
        if (!db) throw new Error("Conecta SIGGY para consultar las órdenes.");
        const session=await db.auth.getSession(); guard(); if(active)setUser(session.data.session?.user.id||"");
        const next: ArlReceipt[] = [];
        for (let offset=0;active;offset+=250) {
          const table=db.from("arl_intake").select("*");
          const {data,error} = await (line?table.eq("destination",line):table)
            .order("received_at",{ascending:false}).order("id").range(offset,offset+249);
          guard();
          if (error) throw new Error(error.message);
          const page:ArlReceipt[]=data??[];
          const ids=page.filter(r=>!r.needs_review&&(r.order_id||r.event_id||r.visit_ids?.length)).map(r=>r.id);
          if(ids.length){
            const result=await db.rpc("order_progress",{p_ids:ids});
            guard();
            const progress=new Map<string,Progress>((result.data??[]).map((p:Progress)=>[p.receipt,p]));
            for(const r of page)r.progress=progress.get(r.id);
          }
          next.push(...page);
          if (!data || data.length<250) break;
        }
        if (active) {
          loading(false);setRows(next);setFailure("");
          onReceipts?.(next.filter(r=>r.destination===line&&!r.needs_review));
        }
      } catch(e) {
        if(active)loading(false);
        if(active) setFailure(e instanceof Error ? e.message : "No se pudo cargar la bandeja.");
      }
    }
    void load();
    const focus = () => { if (!document.hidden) refresh(); };
    const timer = window.setInterval(focus,60000);
    window.addEventListener("focus",focus);
    window.addEventListener("siggy-orders-updated",refresh);
    window.addEventListener("siggy_technical_updated",refresh);
    return ()=>{active=false;window.removeEventListener("siggy-orders-updated",refresh);window.clearInterval(timer);window.removeEventListener("focus",focus);window.removeEventListener("siggy_technical_updated",refresh);};
  },[revision,reload,line,onReceipts]);

  function allowPlanChange(){
    if(!panel.current?.querySelector(".intake-flow[data-unsaved]"))return true;
    setMessage("Guarda el plan de actividades antes de continuar.");
    panel.current.querySelector(".intake-flow")?.scrollIntoView({block:"center"});
    return false;
  }
  async function confirmAndWork(row:ArlReceipt){
    if(!line||!onWork||busy||!allowPlanChange()||!window.confirm("¿Confirmar los datos de la orden "+row.reference+" y continuar en "+(line==="technical"?"Técnica":"Lúdica")+"? La confirmación quedará a tu nombre."))return;
    const guard=captureAccountGuard();
    setBusy(true);setMessage("");
    try{
      const db=getSupabaseClient();
      if(!db)throw Error("Conecta SIGGY para confirmar la orden.");
      const {data,error}=await db.from("arl_intake").update({needs_review:false})
        .eq("id",row.id).eq("destination",line).eq("edit_version",row.edit_version??0).eq("needs_review",true).select("*").single();
      guard();
      if(error||!data)throw Error(error?.code==="PGRST116"?"La orden cambió. Actualiza la bandeja.":error?.message||"No se confirmó la orden.");
      setRows(prev=>prev.map(r=>r.id===row.id?data:r));
      window.dispatchEvent(new Event("siggy-orders-updated"));
      onWork(data);
    }catch(e){setMessage(e instanceof Error?e.message:"No se confirmó la orden.")}
    finally{setBusy(false)}
  }

  async function receive(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    if(event.currentTarget.querySelector("fieldset[disabled]"))return;
    const form = new FormData(event.currentTarget);
    if(!String(form.get("reference")||"").trim())form.set("reference",review?.reference||"PROV-"+request.current.slice(0,13).toUpperCase());
    const text = (key:string)=>String(form.get(key)||"").trim();
    const number = (key:string)=>text(key) ? Number(text(key)) : null;
    const technical = text("destination")==="technical";
    const minutes = number("hours") === null ? null : Math.round(Number(text("hours"))*60);
    setBusy(true); setMessage("");
    try {
      const guard = captureAccountGuard();
      const db = getSupabaseClient();
      if(!db) throw new Error("Conecta SIGGY para enviar la orden.");
      if(!["technical","ludic"].includes(text("destination")))throw Error("Elige Lúdica o Técnica antes de guardar.");
      if(text("nit") && !/^[0-9][0-9. -]*$/.test(text("nit"))) throw new Error("Revisa el NIT de la empresa usuaria.");
      if(text("ends") && text("starts") && text("ends")<text("starts"))
        throw new Error("La vigencia no puede finalizar antes del inicio.");
      if(text("visitDate") && ((text("starts") && text("visitDate")<text("starts")) || (text("ends") && text("visitDate")>text("ends"))))
        throw new Error("El día de visita debe estar dentro de la vigencia.");
      const labels=text("origin")==="direct"?{}:orderLabels(text("issuer"),text("formatSnapshot"));

      if("remaining" in labels){
        const issue=colmenaQuantityIssue({hours:text("hours"),requested:text("requested"),done:text("done"),remaining:text("remaining")});
        if(issue)throw Error(issue);
      }
      if(fields.some(([k,,limit])=>text(k).length>limit)||text("instructions").length>1000)
        throw Error("Resume los campos marcados antes de enviar.");
      if(minutes!==null && (minutes<1||minutes>600000))throw Error("Indica entre un minuto y 10.000 horas.");
      if(["budget","transport"].some(k=>(number(k)??0)>999999999999))throw Error("El valor máximo por importe es 999.999.999.999 COP.");
      if(!review&&original.current&&(original.current.size>15000000||await original.current.slice(0,5).text()!=="%PDF-"))throw Error("Elige un PDF válido de hasta 15 MB.");
      const payload={
        destination:text("destination"),
        details:{...review?.details,...(!review&&form.has("keepSource")?{sourceText:text("sourceText")}:{}),...(!review&&original.current?{original:"pdf"}:{}),origin:text("origin")==="direct"?"direct":"arl",formatSnapshot:text("formatSnapshot"),...Object.fromEntries(Object.keys(labels).map(k=>[k,text(k)])),phone:text("phone"),email:text("email"),orderEmail:text("orderEmail")||undefined,
          siteItems:JSON.parse(text("siteItems")||"[]"),
          visitDate:text("visitDate"),client:text("client")||text("issuer"),suggested:text("suggested")},
        ...Object.fromEntries(fields.map(([key])=>[key,text(key)])),
        delivery:review?.delivery||"",instructions:text("instructions"), starts:text("starts")||null,ends:text("ends")||null,
        at_time:text("time")||null,minutes,budget:number("budget"),transport:number("transport")
      };
      if(new TextEncoder().encode(JSON.stringify(payload.details)).length>19800)throw Error("Los datos adicionales son demasiado extensos. Revisa las notas o desmarca la copia del mensaje original.");
      const {data:saved,error}=review ? await db.from("arl_intake").update({...payload,needs_review:editing})
        .eq("id",review.id).eq("edit_version",review.edit_version??0).eq("needs_review",true).select("*").single()
        : await db.from("arl_intake").insert({...payload,id:request.current}).select("*").single();
      guard();
      if(review&&error?.code==="PGRST116")throw Error("La orden cambió o ya fue aprobada. Vuelve a la bandeja y actualiza antes de editar.");
      if(error) throw new Error(error.code==="23505" ? ("pact" in labels?"La orden ya está registrada. Revisa el pacto y la secuencia.":"La orden ya está registrada. Revisa el número de orden.") : error.message);
      if(!saved || saved.id!==(review?.id||request.current))throw Error("No se pudo confirmar la orden. Actualiza la bandeja.");
      let warning="";
      if(!review&&original.current){
        try{await saveOriginal(saved.id,original.current);}
        catch{warning=" PDF pendiente. Abre la orden, pulsa Descargar PDF original y vuelve a adjuntarlo.";}
        guard();
      }
      original.current=undefined;
      if(!review)clearOrderDraft(manual,request.current);
      setRows(prev=>[saved,...prev.filter(r=>r.id!==saved.id)]);
      window.dispatchEvent(new Event("siggy-orders-updated"));
      setReview(undefined);setCreating(false);setQuery("");setHistory(false);
      setMessage(saved.reference+" · "+(saved.company||"Empresa pendiente")+(review&&!editing?" · Aprobada y enviada a "+(technical?"Técnica":"Lúdica")+".":" · "+(technical?"Técnica":"Lúdica")+" · Abre la línea para confirmar y continuar.")+warning);
      panel.current?.scrollIntoView({block:"start"});
      refresh();
    } catch(e) { setMessage(e instanceof Error ? e.message : "No se confirmó el registro. Actualiza antes de reintentar."); }
    finally {setBusy(false);}
  }

  const pending=rows.filter(r=>(!line||line===r.destination)&&(
    (hasRemainingVisit(r)&&!r.order_id)||!!r.progress&&(orderStage(r)!=="Asignada"||r.progress.unscheduled>0||r.progress.closed<r.progress.required)
  ));
  const awaitingReview=pending.filter(r=>r.needs_review).length;
  const ready=pending.length-awaitingReview;
  useEffect(()=>{
    if(line&&awaitingReview&&panel.current)panel.current.open=true;
  },[line,awaitingReview]);
  const searchable=(s:string)=>s.normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase();
  const terms=searchable(query.trim()).split(/\s+/);
  const visible=(history?rows:central?rows.filter(r=>r.needs_review):pending).filter(r=>{
    const text=searchable([r.issuer,r.reference,r.service,...readSites(r.details||{}).map(s=>s.name),r.contact,r.details?.phone,r.details?.email,r.details?.sites,r.details?.pact||"",r.details?.schedule,r.details?.client,r.details?.companyCode,r.details?.suggested,r.company,r.nit].join(" "));
    return terms.every(term=>text.includes(term));
  });
  return <details open={embeddedTab||central||management||expanded||undefined} className={dashboard?"arl-inbox ops-inbox":incoming?"arl-inbox daily-orders":"arl-inbox"} ref={panel} onToggle={e=>{if(e.target===e.currentTarget&&panel.current?.open) refresh();}}>
    <summary hidden={embeddedTab||!!dashboard||!!central}>{incoming?"Órdenes recibidas":line?"Órdenes recibidas · "+(line==="technical"?"Técnica":"Lúdica")+" · "+awaitingReview+" en supervisión · "+ready+" pendientes":"Registro y supervisión · "+rows.filter(r=>r.needs_review).length+" por revisar"} {!incoming&&<span>{management?"Registro por origen":"Consultar"}</span>}</summary>
    {!management&&<div className="arl-controls">
      {central&&!creating&&[false,true].map(direct=><button key={String(direct)} type="button" className={direct?"action-btn-outline":"action-btn-primary"} disabled={busy} onClick={()=>{
        setReview(undefined);setManual(direct);original.current=undefined;request.current=readOrderDraft(direct)?.id||crypto.randomUUID();setCreating(true);setMessage("");
      }}>{direct?"+ Orden directa":"+ Orden ARL"}</button>)}
      {creating&&<button type="button" className="action-btn-outline" disabled={busy} onClick={()=>{setCreating(false);setReview(undefined);setMessage("")}}>{editing?"Cancelar edición":review?"Cancelar revisión":"Volver a la bandeja"}</button>}
      {!creating&&<><button type="button" aria-pressed={!history} onClick={()=>setHistory(false)}>{incoming?"Pendientes":central?"Por revisar ("+rows.filter(r=>r.needs_review).length+")":"Pendientes ("+pending.length+")"}</button>
      <button type="button" aria-pressed={history} onClick={()=>setHistory(true)}>{central?"Todas y enviadas":incoming?"Todas":"Todas las recibidas"}</button>
      <input type="search" placeholder={incoming?"Buscar por empresa, actividad o número":line?"Actividad, sede, empresa u orden":"Empresa, ARL, pacto o secuencia"} aria-label="Buscar orden" value={query} onChange={e=>setQuery(e.target.value)}/>
      <button type="button" onClick={refresh}>Actualizar</button></>}
    </div>}
    {management&&creating&&<button type="button" disabled={busy} onClick={()=>{setReview(undefined);setCreating(false);setMessage("");}}>Volver al registro</button>}
    {creating && <form onSubmit={receive} onChange={()=>{if(!busy && message)setMessage("")}}>
      <fieldset disabled={busy}>
        <legend>{editing?"Editar orden":review?"Supervisión de orden":"Recepción de orden"}</legend>
        <OrderFields editing={editing} orders={rows} original={original} requestId={request.current} line={line} direct={manual} key={review?.id||"new"} row={review}/>
      </fieldset>
    </form>}
    {message && <p role="status">{message}</p>}
    {failure && <p role="alert">{failure}</p>}
    {dashboard&&!creating&&<OperationsPanel actions={dashboard} orders={rows} user={user} loading={loadingRows}
      review={r=>{setReview(r);setCreating(true);setMessage("");panel.current?.scrollIntoView({block:"start"});}}/>}
    {management&&!dashboard&&<div hidden={creating}><ArlRegister inspection={inspection} rows={rows} user={user} refresh={refresh} review={r=>{setReview(r);setCreating(true);setMessage("");panel.current?.scrollIntoView({block:"start"});}}/></div>}
    {!management&&!creating&&<>
    {loadingRows&&!failure&&<p role="status">Consultando órdenes…</p>}
    {!incoming&&!loadingRows&&!failure && !visible.length && <p>{query?"Sin coincidencias.":"No hay órdenes en esta vista."}</p>}
    <div className="arl-rows arl-list">
      {visible.map(r=><article className="arl-ticket" key={r.id} data-line={r.destination}>
        <div className="arl-ticket-head">
          <div className="arl-ticket-copy">
            <div className="arl-tags">
              <b>{incoming?(r.details?.origin==="direct"?"Directa":r.issuer):r.destination==="pending"?"Falta elegir línea":r.destination==="ludic"?"Lúdica":"Técnica"}</b>
              <ProgressBadge row={r}/><span>{incoming?"":r.issuer+" · "}{r.reference}</span>
            </div>
            <h3>{r.company||"Empresa por completar"}</h3>
            <p>{r.service||"Actividad por definir"}</p>
          </div>
          <div className="arl-ticket-facts">
            <div><small>Vencimiento</small><strong>{r.ends?r.ends.split("-").reverse().join("/"):"Por definir"}</strong></div>
            <div><small>Horas</small><strong>{r.minutes==null?"—":Number((r.minutes/60).toFixed(2)).toLocaleString("es-CO")}</strong></div>
            {!line&&<div><small>Valor de la orden</small><strong>{r.budget==null?"Por definir":"$ "+r.budget.toLocaleString("es-CO")}</strong></div>}
          </div>
          <div className="arl-ticket-actions">
          {line==="ludic"&&onTeam&&!r.needs_review&&(r.event_id||r.visit_ids?.length)&&
            <button type="button" className="action-btn-outline" disabled={busy||disabled||!!failure} onClick={()=>onTeam(r.id)}>Ver equipo</button>}
          {line==="technical"&&r.order_id&&r.project_id&&onWork&&<button type="button" className="action-btn-primary" disabled={busy||disabled||!!failure} onClick={()=>{if(allowPlanChange())onWork(r)}}>Actividades y equipo</button>}
          {line==="technical"&&!incoming&&r.needs_review&&!r.order_id&&<button type="button" aria-expanded={activityPlan===r.id} className="action-btn-primary" onClick={()=>{if(allowPlanChange()){setMessage("");openPlan(activityPlan===r.id?"":r.id)}}}>{activityPlan===r.id?"Ocultar actividades":"Actividades de la orden"}</button>}
          {line&&onWork&&r.needs_review&&<button type="button" className={incoming?"action-btn-primary":"action-btn-outline"} disabled={disabled||busy||!user||!!failure} onClick={()=>void confirmAndWork(r)}>Confirmar y organizar</button>}
          {r.needs_review && <button type="button" className={line?"action-btn-outline":"action-btn-primary"} disabled={disabled||busy||!user||!!failure} onClick={()=>{
            if(!allowPlanChange())return;setReview(r);setCreating(true);setMessage("");panel.current?.scrollIntoView({block:"start"});
          }}>{r.destination==="pending"?"Asignar línea":user===r.received_by?"Editar orden":"Supervisar"}</button>}
        {!r.needs_review && onWork && r.destination===line && hasRemainingVisit(r) && !r.order_id &&
          <button type="button" className="action-btn-primary" disabled={disabled || !!failure} onClick={()=>{if(allowPlanChange()){setMessage("");onWork(r)}}}>
            Organizar actividades
          </button>}
          </div>
        </div>
        <div className="arl-ticket-foot">
          {!line&&<span>Recibida el {new Date(r.received_at).toLocaleDateString("es-CO",{timeZone:"America/Bogota"})}</span>}
          {!line&&r.needs_review&&<span>{r.destination==="pending"?"Asigna la línea para continuar.":"Confirma y continúa desde la línea de destino."}</span>}
        </div>
        {line==="technical"&&r.needs_review&&!r.order_id&&activityPlan===r.id&&<IntakeActivities row={r} disabled={busy||disabled}/>}
        {!!line&&!!r.progress?.required&&<ReviewFiles id={r.id}/>}
        <ReceiptDetails row={r} showValue={!!line}/>
      </article>)}
      {incoming?.({search:query.trim(),empty:!visible.length&&!loadingRows&&!failure,revision:String(reload)+"-"+String(revision)})}
    </div>
    </>}
  </details>;
}

