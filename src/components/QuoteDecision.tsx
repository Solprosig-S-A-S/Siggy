import React,{useEffect,useRef,useState} from "react";
import { getSupabaseClient } from "../lib/supabase";
import { captureAccountGuard } from "../lib/accountStorage";

type Summary={id:string;revision:string;scopeRevision:number;line:string;arl:boolean;total:number;vat:number;net:number;
  decision?:boolean;accepted:boolean;hours?:number;resource?:number};
const money=new Intl.NumberFormat("es-CO",{style:"currency",currency:"COP",maximumFractionDigits:2,minimumFractionDigits:0});

export function QuoteDecision({code,close,done}:{code:string;close:()=>void;done:(approved:boolean,id:string)=>void}){
  const dialog=useRef<HTMLDialogElement>(null);
  const [data,set]=useState<Summary>();
  const [busy,wait]=useState(false);
  const [error,say]=useState("");
  const [hours,time]=useState("");
  const [visitAt,setVisitAt]=useState("");
  const [retention,rate]=useState("");
  useEffect(()=>{
    const modal=dialog.current!;
    modal.showModal();
    const check=captureAccountGuard();
    let alive=true;
    void (async()=>{
      try{
        const res=await getSupabaseClient()?.rpc("quotation_acceptance_history",{p_code:code});
        check();
        if(!res?.data?.revision || res.error)throw new Error("No se pudo confirmar la versión guardada. Actualiza y vuelve a intentarlo.");
        if(alive)set(res.data);
      }catch(e){if(alive)say(e instanceof Error?e.message:"No se pudo abrir la cotización.");}
    })();
    return ()=>{alive=false;modal.close();};
  },[code]);
  async function decide(approved:boolean){
    if(!data||busy)return;
    const check=captureAccountGuard();
    wait(true);say("");
    try{
      const client=getSupabaseClient();
      if(!client)throw new Error("Conéctate para registrar la respuesta.");
      const result=await client.functions.invoke("quotation-logistics-mail",{body:{
        action:"decide",quoteId:data.id,revision:data.revision,scopeRevision:data.scopeRevision,
        approved,visitAt:approved && visitAt || undefined,arlConfirmed:approved && data.arl,hours:data.hours || Number(hours),retention:retention===""?null:Number(retention)
      }});
      check();
      if(result.error || !result.data?.saved || result.data.accepted!==approved || result.data.id!==data.id)
        throw new Error(result.data?.message||"No se pudo confirmar la decisión. Vuelve a abrir la versión antes de reintentar.");
      done(approved,data.id);
    }catch(e){say(e instanceof Error?e.message:"No se guardó la respuesta.");wait(false);}
  }
  const line=data?.line==="LUDICA_VIVENCIAL"?"Lúdica":"Técnica";
  return <dialog ref={dialog} className="quote-decision" aria-labelledby="quote-decision-heading"
    onCancel={e=>{e.preventDefault();if(!busy)close();}}>
    <strong>{code}{data && " · "+line}</strong>
    <h2 id="quote-decision-heading">{data?.accepted?"Cotización aprobada":data?.arl?"¿La empresa y la ARL aprobaron la cotización?":"¿Se aprobó la cotización?"}</h2>
    {error && <p role="alert">{error}</p>}
    {!data&&!error&&<p role="status">Consultando importes guardados…</p>}
    {data && <>
      <div className="plan-summary">
        <div>Total con IVA<strong>{money.format(data.total)}</strong></div>
        <div>IVA<strong>{money.format(data.vat)}</strong></div>
        <div>Total sin IVA<strong>{money.format(data.net)}</strong></div>
      </div>
      {data.decision===false && <p>Última respuesta registrada · No aprobada</p>}
      <p>{line} {data.resource!=null?"tiene autorizado":"recibirá para planificar"} <strong>{money.format(data.resource??data.net)}</strong>.
        {data.hours!=null && " Horas del equipo · "+data.hours}</p>
      {data.accepted && data.resource!=null ? <button className="action-btn-primary" type="button" onClick={()=>done(true,data.id)}>Abrir en {line}</button> :
        <form onSubmit={e=>{e.preventDefault();void decide(true);}}>
          <label>Primera visita acordada · hora de Cartagena (opcional)
            <input type="datetime-local" className="input-clean" value={visitAt} onChange={e=>setVisitAt(e.target.value)}/>
          </label>
          <small>{visitAt?"Aparecerá en la agenda de "+line+" para asignar el equipo.":"Si aún no hay cita, quedará por agendar."}</small>
          {!data.hours && <label>Horas del equipo para aprobar
            <input required className="input-clean" type="number" min="0.0001" step="0.0001" value={hours} onChange={e=>time(e.target.value)}/></label>}
          {data.resource==null && <label>Retención comercial (%) · opcional
            <input className="input-clean" type="number" min="0" max="100" step="0.001" value={retention} onChange={e=>rate(e.target.value)}/></label>}
          <p>La retención se registra aparte. Al confirmar se cierra esta versión y se envía a {line}. No se envía ningún correo.</p>
          <div className="plan-bar">
            {!data.accepted&&<button type="button" className="action-btn-outline" disabled={busy} onClick={()=>void decide(false)}>No fue aprobada</button>}
            <button className="action-btn-primary" disabled={busy} type="submit">
              {busy?"Guardando…":data.accepted?"Confirmar presupuesto":data.arl?"Sí, ambas aprobaron":"Sí, fue aprobada"}
            </button>
          </div>
        </form>}
    </>}
    <button type="button" className="action-btn-outline" disabled={busy} onClick={close}>{data?.accepted?"Cerrar":"Decidir después"}</button>
  </dialog>;
}
