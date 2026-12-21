import React,{useEffect,useMemo,useState} from "react";
import {buildWork,localDay,emptySupplement,matchWatch,permittedTriggers,availableAreas,triggerArea,type WorkSource,type Supplement} from "../services/workCenter";
import {parseWork,readWork} from "../services/workCenterTools";
import {loadSupplement} from "../services/workCenterSources";

export default function HomeWorkSignals(props:WorkSource & {show:(target:"list"|"today"|"alerts"|"sales"|"messages"|"field")=>void}){
  const [now,tick]=useState(Date.now);
  const [cycle,refresh]=useState(0);
  const [more,setMore]=useState<Supplement>(emptySupplement);
  const [partial,limited]=useState(false);
  const {identity}=props;
  const today=localDay(now);
  const rules=useMemo(()=>{
    try{return parseWork(readWork(),availableAreas(identity.role),permittedTriggers(identity.role)).rules.filter(w=>w.enabled);}
    catch{return [];}
  },[identity.id,identity.role,cycle]);
  useEffect(()=>{
    let active=true;
    const timer=setInterval(()=>{
      tick(Date.now());
      if(!document.hidden&&(identity.role==="admin_operaciones"||identity.role==="gerencia_general"))refresh(n=>n+1);
    },120000);
    const update=()=>{tick(Date.now());refresh(v=>v+1);};
    window.addEventListener("focus",update);
    window.addEventListener("siggy_cuentas_cobro_updated",update);
    window.addEventListener("siggy_technical_updated",update);
    const requested=new Set(rules.map(w=>triggerArea[w.metric]));
    void loadSupplement(identity,()=>active,requested).then(({result,warnings})=>{
      if(active){setMore(result);limited(Boolean(warnings.length));}
    }).catch(()=>{if(active)limited(true);});
    return ()=>{
      active=false;clearInterval(timer);window.removeEventListener("focus",update);
      window.removeEventListener("siggy_cuentas_cobro_updated",update);
      window.removeEventListener("siggy_technical_updated",update);
    };
  },[identity.id,identity.role,rules,today]);
  const model=useMemo(()=>buildWork(props,more,today,now),
    [identity.id,identity.role,props.quotes,props.events,props.orders,props.people,props.audits,props.mail,more,now]);
  const next=model.rows.filter(r=>r.event&&r.day===today&&!r.finished).sort((a,b)=>Date.parse(a.event!.start_time)-Date.parse(b.event!.start_time));
  const urgent=model.rows.filter(r=>r.issues.includes("Retomar contacto"));
  const alerts=model.rows.filter(r=>rules.some(w=>matchWatch(w,r,today)));
  const messages=model.rows.filter(r=>r.area==="message"&&!r.finished);
  const field=model.rows.filter(r=>r.area!=="bill"&&r.issues.some(s=>s.startsWith("Campo ·")));
  if(!field.length&&!next.length&&!urgent.length&&!alerts.length&&!messages.length&&!rules.length&&!partial)return null;
  return <div className="home-work-queue" aria-label="Resumen del día" role="region">
    <header><h2>Mi día · {today}</h2><small>Agenda visible en hora de Cartagena{partial?" · Datos parciales":""}</small></header>
    <div className="home-work-queue-grid">
      {!!field.length&&<button type="button" onClick={()=>props.show("field")}><span>Visitas y presupuestos por revisar</span><strong>{field.length}</strong></button>}
      {!!next.length&&<button type="button" onClick={()=>props.show("today")}><span>Actividades de hoy sin cerrar</span><strong>{next.length}</strong></button>}
      {!!urgent.length&&<button type="button" onClick={()=>props.show("sales")}><span>Retomar contacto</span><strong>{urgent.length}</strong></button>}
      {!!messages.length&&<button type="button" onClick={()=>props.show("messages")}><span>Solicitudes de clientes</span><strong>{messages.length}</strong></button>}
      {!!rules.length&&<button type="button" onClick={()=>props.show("alerts")}><span>Avisos de mis reglas</span><strong>{partial&&!alerts.length?"Por verificar":alerts.length}</strong></button>}
    </div>
  </div>;
}
