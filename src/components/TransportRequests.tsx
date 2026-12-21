import React,{useEffect,useState} from "react";
import {formatCOPCurrency as money,getSupabaseClient} from "../lib/supabase";
import {captureAccountGuard} from "../lib/accountStorage";
import {bogotaDate,bogotaTime} from "../services/ludicaCalendarService";

type Entry={id:string;duplicate_trip?:boolean;title:string;worker:string;destination:string;visit_start:string;amount:number;
  allowed:number;kind:"other"|"transport";mine:boolean;status:"pending"|"approved"|"rejected"|"cancelled";
  reason:string;decision?:string;invalidated_at?:string|null};
type Inbox={manager:boolean;reviewer:boolean;team:Array<{id:string;name:string;enabled:boolean}>;requests:Entry[]};
const labels={pending:"Pendiente",approved:"Aprobada",rejected:"Rechazada",cancelled:"Retirada"};

export function TransportRequests(){
  const [data,show]=useState<Inbox>();
  const [error,warn]=useState("");
  const [busy,wait]=useState(false);
  const [expanded,expand]=useState(false);
  const [notes,setNotes]=useState<Record<string,string>>({});
  const [history,toggle]=useState(false);
  async function run(action="list",payload:Record<string,unknown>={}){
    if(busy)return;
    const guard=captureAccountGuard();
    wait(true);warn("");
    try{
      const client=getSupabaseClient();
      if(!client)throw new Error("Conecta SIGGY para consultar las autorizaciones.");
      if(action!=="list"){
        const {error}=await client.rpc("field_travel",{p_action:action,p_data:payload});
        guard();
        if(error)throw new Error(error.code==="P0001"?error.message:"Actualiza para comprobar el estado de la solicitud.");
      }
      const {data,error}=await client.rpc("field_travel",{p_action:"list",p_data:{}});
      guard();
      if(error||!data)throw new Error("No se pudo consultar la bandeja de transporte. Comprueba la conexión y la activación del servicio.");
      show(data);
    }catch(e){show(undefined);warn((e as Error).message);}
    finally{wait(false);}
  }
  useEffect(()=>{if(expanded)void run();},[expanded]);
  const entries=data?.requests.filter(r=>history||r.status==="pending")??[];
  return <details className="premium-card" style={{padding:14}} onToggle={e=>expand(e.currentTarget.open)}>
    <summary style={{cursor:"pointer",fontWeight:700}}>Transporte y otros viáticos · Autorizaciones</summary>
    <p>El tope se aplica a una persona y una visita. Aprobar una solicitud reemplaza el tope anterior. El cobro usa el gasto declarado.</p>
    <button type="button" className="action-btn-outline" disabled={busy} onClick={()=>void run()}>{busy?"Consultando…":"Actualizar"}</button>
    {error&&<p role="alert">{error}</p>}
    {data?.manager&&<fieldset disabled={busy} style={{padding:12,marginBlock:12}}>
      <legend>Encargados de aprobar</legend>
      {data.team.map(p=><label key={p.id} style={{display:"block",paddingBlock:6}}>
        <input type="checkbox" checked={p.enabled} onChange={e=>{
          const enabled=e.target.checked;
          if(window.confirm((enabled?"¿Autorizar a ":"¿Retirar la autorización de ")+p.name+" para decidir solicitudes de transporte y otros viáticos?"))
            void run("designate",{user:p.id,enabled});
        }}/> {p.name}
      </label>)}
    </fieldset>}
    {data&&!data.reviewer&&<p>Tu cuenta no está designada para aprobar solicitudes.</p>}
    {data&&<label style={{display:"block",marginBlock:12}}><input type="checkbox" checked={history} onChange={()=>toggle(!history)}/> Mostrar también las solicitudes resueltas</label>}
    {data&&!entries.length&&<p>No hay solicitudes en esta vista.</p>}
    {entries.map(r=><article key={r.id} style={{borderTop:"1px solid var(--border)",paddingBlock:12}}>
      <strong>{r.worker} · {r.title} · {r.invalidated_at?"Sin vigencia por cambio de visita":labels[r.status]}</strong>
      <p>{bogotaDate(new Date(r.visit_start))} · {bogotaTime(r.visit_start)} · {r.destination}</p>
      <b>{r.kind==="other"?"Otros viáticos":"Transporte"} · Solicitado {money(r.amount)}</b>
      {r.status==="pending"&&<span> · Autorizado {money(r.allowed)} · Aumento {money(r.amount-r.allowed)}</span>}
      <p>{r.reason}</p>{r.decision&&<p>Decisión · {r.decision}</p>}
      {r.status==="pending"&&r.kind==="transport"&&data?.reviewer&&(
        r.duplicate_trip==null?<p role="status">No se pudo comprobar si hay trayectos repetidos.</p>:
        r.duplicate_trip?<p role="alert">Hay trayectos coincidentes en esta visita. Comprueba los informes y el reparto del gasto antes de autorizar.</p>:null)}
      {data?.reviewer&&r.status==="pending"&&!r.mine&&<div style={{display:"flex",gap:8,flexWrap:"wrap"}}>
        <input className="input-clean" style={{flex:"1 1 220px"}} placeholder="Motivo de la decisión" aria-label={"Motivo para "+r.worker} maxLength={600}
          value={notes[r.id]??""} onChange={e=>setNotes({...notes,[r.id]:e.target.value})}/>
        {(["reject","approve"] as const).map(action=>{
          const label=action==="reject"?"Rechazar":"Aprobar";
          return <button type="button" className={action==="approve"?"action-btn-primary":"action-btn-outline"}
            disabled={busy||(notes[r.id]?.trim().length??0)<3} key={action} onClick={()=>{
              if(window.confirm("¿"+label+" el total de "+money(r.amount)+" para "+r.worker+"?"))
                void run(action,{id:r.id,reason:notes[r.id].trim()});
            }}>{label}</button>;
        })}
      </div>}
    </article>)}
  </details>;
}
