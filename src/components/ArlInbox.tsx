import {OrderEvidence,saveOriginal} from "./OrderEvidence";
import {OperationsPanel,type PanelActions} from "./OperationsPanel";
import {OrderCard} from "./OrderCard";
import {ArlRegister} from "./ArlRegister";
import {OrderFields,readOrderDraft,clearOrderDraft} from "./OrderFields";
import {colmenaQuantityIssue} from "../services/arlImport";
import {orderLabels} from "../services/arlFormats";
import React, { useEffect, useRef, useState } from "react";
import { captureAccountGuard } from "../lib/accountStorage";
import { getSupabaseClient } from "../lib/supabase";
import "../styles/arl-intake.css";

export type ArlReceipt = {
  reviewed_at?:string|null; needs_review:boolean; received_by:string; details:Record<string,string>;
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
  return r.needs_review?"En supervisión":r.event_id?(hasRemainingVisit(r)?"Agenda parcial":"Agendada"):r.order_id?"Orden registrada":r.project_id?"En planificación":"Por planificar";
}
export function arlNotes(row: ArlReceipt) {
  return [row.instructions, row.contact && "Contacto: " + row.contact, row.address && "Lugar: " + row.address,
    row.delivery && "Entregable: " + row.delivery].filter(Boolean).join("\n");
}
export function ArlSummary({ row }: { row: ArlReceipt }) {
  const labels=orderLabels(row.issuer,row.details?.formatSnapshot);
  const money = (value: number) => "$" + value.toLocaleString("es-CO");
  return <div className="arl-summary">
    <strong>{row.issuer} · {row.details?.origin==="direct"?"Orden directa ":row.details?.pact?"Secuencia ":""}{row.reference} · {row.company} {row.nit}</strong>
    <span>{[row.service, row.starts, row.details?.visitDate && "Visita "+row.details.visitDate, row.at_time?.slice(0,5), row.ends && "Hasta " + row.ends,
      row.minutes && +(row.minutes/60).toFixed(2) + " h",
      row.budget !== null && "Total " + money(row.budget),
      row.transport !== null && "Transporte " + money(row.transport)].filter(Boolean).join(" · ")}</span>
    {row.destination==="ludic"&&row.minutes!=null&&<strong>
      {+((row.scheduled_minutes||0)/60).toFixed(2)} h de agenda · {+((row.minutes-(row.scheduled_minutes||0))/60).toFixed(2)} h de agenda disponibles. Las horas-persona se suman por separado.
    </strong>}
    <dl className="arl-facts">
      {Object.entries({"Empresa cliente":row.details?.client||row.issuer,"Informe requerido":row.details?.report||"Pendiente",
        "Profesional solicitado":row.details?.suggested||row.details?.provider,"Contacto":row.contact,"Lugar":row.address,
        "Pacto":row.details?.pact,"Cronograma":row.details?.schedule,"Sedes y horas":row.details?.sites,
        "Anexo de riesgos":row.details?.riskNotes,"Entregables":row.delivery,"Indicaciones":row.instructions
      }).map(([label,value])=>value?<div key={label}><dt>{label}</dt><dd>{value}</dd></div>:null)}
    </dl>
    <OrderEvidence row={row}/>
    {!row.needs_review&&<OrderCard kind="arl" id={row.id} key={row.id}/>}
    {Object.keys(labels).some(k=>row.details?.[k]&&!["sites","riskNotes","pact","schedule"].includes(k))&&
      <details><summary>Más datos de {row.issuer}</summary><dl className="arl-facts">
        {Object.entries(labels).map(([k,l])=>row.details[k]&&!["sites","riskNotes","pact","schedule"].includes(k)?<div key={k}><dt>{l}</dt><dd>{row.details[k]}</dd></div>:null)}
      </dl></details>}
  </div>;
}

const fields = [
  ["issuer", "ARL", 150], ["reference", "Número de orden", 100],
  ["company", "Empresa usuaria", 200], ["service", "Servicio o actividad", 180],
  ["nit", "NIT de la usuaria", 30], ["contact", "Contacto y teléfono", 180],
  ["address", "Lugar o dirección", 250], ["delivery", "Entregable", 500],
] as const;
type Props = {
  onReceipts?: (rows:ArlReceipt[])=>void;
  management?:boolean;
  dashboard?:PanelActions;
  line?: ArlReceipt["destination"];
  onWork?: (row: ArlReceipt) => void;
  disabled?: boolean;
  revision?: string;
  central?:boolean;
  onEditing?:(editing:boolean)=>void;
  onSaving?:(saving:boolean)=>void;
};
export function ArlInbox({ line, onWork, disabled, revision, dashboard,central,onEditing,onSaving,management,onReceipts }: Props) {
  const [loadingRows,loading]=useState(true);
  const [rows, setRows] = useState<ArlReceipt[]>([]);
  const [manual,setManual]=useState(false);
  const [creating, setCreating] = useState(false);
  const [review,setReview]=useState<ArlReceipt>();
  const [user,setUser]=useState("");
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
          const {data,error} = await (line?table.eq("destination",line).eq("needs_review",false):table)
            .order("received_at",{ascending:false}).order("id").range(offset,offset+249);
          guard();
          if (error) throw new Error(error.message);
          next.push(...(data||[]));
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
      if(review&&!text("destination"))throw Error("Elige Lúdica o Técnica para enviar la orden. Mientras tanto sigue guardada en supervisión.");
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
        destination:text("destination")||"pending",
        details:{...review?.details,...(!review&&original.current?{original:"pdf"}:{}),origin:text("origin")==="direct"?"direct":"arl",formatSnapshot:text("formatSnapshot"),...Object.fromEntries(Object.keys(labels).map(k=>[k,text(k)])),visitDate:text("visitDate"),client:text("client")||text("issuer"),report:text("report"),suggested:text("suggested")},
        ...Object.fromEntries(fields.map(([key])=>[key,text(key)])),
        instructions:text("instructions"), starts:text("starts")||null,ends:text("ends")||null,
        at_time:text("time")||null,minutes,budget:number("budget"),transport:number("transport")
      };
      if(new TextEncoder().encode(JSON.stringify(payload.details)).length>19800)throw Error("Los datos adicionales son demasiado extensos. Resume las notas.");
      const {data:saved,error}=review ? await db.from("arl_intake").update({...payload,needs_review:false})
        .eq("id",review.id).eq("needs_review",true).select("*").single()
        : await db.from("arl_intake").insert({...payload,id:request.current}).select("*").single();
      guard();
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
      setMessage(saved.reference+" · "+(saved.company||"Empresa pendiente")+(review?" · Aprobada y enviada a "+(technical?"Técnica":"Lúdica")+".":" · Guardada en SIGGY. Pendiente de supervisión por otra persona.")+warning);
      panel.current?.scrollIntoView({block:"start"});
      refresh();
    } catch(e) { setMessage(e instanceof Error ? e.message : "No se confirmó el registro. Actualiza antes de reintentar."); }
    finally {setBusy(false);}
  }

  const pending=rows.filter(r=>hasRemainingVisit(r)&&!r.order_id&&(!line||line===r.destination));
  const visible=(history?rows:central?rows.filter(r=>r.needs_review):pending).filter(r=>[r.issuer,r.reference,r.service,r.details?.pact||"",r.details?.schedule,r.details?.client,r.details?.companyCode,r.details?.suggested,r.company,r.nit].join(" ").toLowerCase().includes(query.trim().toLowerCase()));
  return <details open={central||management||undefined} className={dashboard?"arl-inbox ops-inbox":"arl-inbox"} ref={panel} onToggle={()=>{if(panel.current?.open) refresh();}}>
    <summary hidden={!!dashboard}>{line?"Órdenes recibidas · "+(line==="technical"?"Técnica":"Lúdica")+" · "+pending.length+" por planificar":"Registro y supervisión · "+rows.filter(r=>r.needs_review).length+" por revisar"} <span>{management?"Registro por origen":"Consultar"}</span></summary>
    {!management&&<div className="arl-controls">
      {central&&!creating&&[false,true].map(direct=><button key={String(direct)} type="button" className={direct?"action-btn-outline":"action-btn-primary"} disabled={busy} onClick={()=>{
        setReview(undefined);setManual(direct);original.current=undefined;request.current=readOrderDraft(direct)?.id||crypto.randomUUID();setCreating(true);setMessage("");
      }}>{direct?"+ Orden directa":"+ Orden ARL"}</button>)}
      {creating&&<button type="button" className="action-btn-outline" disabled={busy} onClick={()=>{setCreating(false);setReview(undefined);setMessage("")}}>{review?"Cancelar revisión":"Volver a la bandeja"}</button>}
      <button type="button" aria-pressed={!history} onClick={()=>setHistory(false)}>{central?"Por revisar":"Pendientes"}</button>
      <button type="button" aria-pressed={history} onClick={()=>setHistory(true)}>{central?"Todas y enviadas":"Todas las recibidas"}</button>
      <input type="search" placeholder="Empresa, ARL, pacto o secuencia" aria-label="Buscar orden" value={query} onChange={e=>setQuery(e.target.value)}/>
      <button type="button" onClick={refresh}>Actualizar</button>
    </div>}
    {management&&creating&&<button type="button" disabled={busy} onClick={()=>{setReview(undefined);setCreating(false);setMessage("");}}>Volver al registro</button>}
    {creating && <form onSubmit={receive} onChange={()=>{if(!busy && message)setMessage("")}}>
      <fieldset disabled={busy}>
        <legend>{review?"Supervisión de orden":"Recepción de orden"}</legend>
        <OrderFields orders={rows} original={original} requestId={request.current} line={line} direct={manual} key={review?.id||"new"} row={review}/>
      </fieldset>
    </form>}
    {message && <p role="status">{message}</p>}
    {failure && <p role="alert">{failure}</p>}
    {dashboard&&!creating&&<OperationsPanel actions={dashboard} orders={rows} user={user} loading={loadingRows}
      review={r=>{setReview(r);setCreating(true);setMessage("");panel.current?.scrollIntoView({block:"start"});}}/>}
    {management&&!dashboard&&<div hidden={creating}><ArlRegister rows={rows} user={user} refresh={refresh} review={r=>{setReview(r);setCreating(true);setMessage("");panel.current?.scrollIntoView({block:"start"});}}/></div>}
    {!management&&!creating&&<>
    {!failure && !visible.length && <p>{query?"Sin coincidencias.":"No hay órdenes en esta vista."}</p>}
    <div className="arl-rows">
      {visible.map(r=><article key={r.id}>
        <div><small>{r.destination==="pending"?"Sin línea":r.destination==="ludic"?"Lúdica":"Técnica"} · {orderStage(r)} · Recibida el {new Date(r.received_at).toLocaleDateString("es-CO",{timeZone:"America/Bogota"})}</small>
        <ArlSummary row={r}/></div>
        {r.needs_review && (line?<span>Pendiente de revisión en Recepción de órdenes</span>:user===r.received_by ? <span>Espera revisión de otra persona</span> :
          <button type="button" disabled={creating||busy||!user} onClick={()=>{
            setReview(r);setCreating(true);setMessage("");panel.current?.scrollIntoView({block:"start"});
          }}>Supervisar</button>)}
        {!r.needs_review && onWork && r.destination===line && hasRemainingVisit(r) && !r.order_id &&
          <button type="button" className="action-btn-primary" disabled={disabled || !!failure} onClick={()=>onWork(r)}>
            {line==="ludic"?(r.event_id?"Añadir jornada":"Agendar"):r.project_id?"Continuar orden":"Planificar"}
          </button>}
      </article>)}
    </div>
    </>}
  </details>;
}

