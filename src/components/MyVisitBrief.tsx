import React,{useEffect,useState} from "react";
import {captureAccountGuard} from "../lib/accountStorage";
import {getSupabaseClient} from "../lib/supabase";

type Brief={
  line:string;activity:string;task?:string;minutes?:number;activityDue?:string;deliverables?:string;
  body:{number:string;client:string;company:string;description:string;report:string;documents:string;due:string};
};
export function MyVisitBrief({id,focused}:{id:string;focused:boolean}){
  const [open,toggle]=useState(focused);
  const [data,set]=useState<Brief>();
  const [failed,fail]=useState(false);
  const [reload,retry]=useState(0);
  useEffect(()=>{if(focused)toggle(true)},[focused]);
  useEffect(()=>{
    if(!open)return;
    let active=true;
    const guard=captureAccountGuard();
    fail(false);set(undefined);
    void (async()=>{
      try{
        const response=await getSupabaseClient()?.rpc("my_visit_brief",{p_event:id});
        guard();
        if(!response?.data||response.error)throw Error();
        if(active)set(response.data);
      }catch{if(active)fail(true)}
    })();
    return ()=>{active=false};
  },[open,id,reload]);
  const b=data?.body;
  return <details open={open} onToggle={e=>toggle(e.currentTarget.open)}>
    <summary style={{cursor:"pointer",fontWeight:700}}>Mi tarea, horas y documentos</summary>
    {failed?<div role="alert">No se pudo confirmar la asignación. Verifica tu conexión o consulta a coordinación.
      <button type="button" onClick={()=>retry(n=>n+1)}>Reintentar</button></div>
    :data&&b?<div style={{whiteSpace:"pre-line",overflowWrap:"anywhere"}}>
      <p>{data.line} · Orden {b.number} · {data.activity}</p>
      <p>Cliente · {b.client||"Por confirmar"} · Usuaria · {b.company||"Por confirmar"}</p>
      <strong>{data.minutes==null?"Horas personales pendientes de publicar":Math.floor(data.minutes/60)+" h "+data.minutes%60+" min asignados a mí"}</strong>
      {b.description&&<p>{b.description}</p>}
      {data.task&&<p>Mi tarea · {data.task}</p>}
      <p>Informe · {b.report||"Por confirmar"}</p>
      <p>Documentos · {[...new Set([data.deliverables,b.documents].filter(Boolean))].join("\n")||"Por confirmar"}</p>
      {data.activityDue&&<p>Entrega de actividad · {data.activityDue}</p>}
      {b.due&&<p>Vencimiento documental de la orden · {b.due}</p>}
      <small>Comprueba que las páginas estén completas, derechas y legibles.</small>
    </div>:open&&<p role="status">Consultando la asignación…</p>}
  </details>;
}
