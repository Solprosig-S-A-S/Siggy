import React,{useEffect,useMemo,useState} from "react";
import {getSupabaseClient} from "../lib/supabase";
import {captureAccountGuard} from "../lib/accountStorage";
import type {Item} from "../services/workCenter";
import "./PilotIntegrity.css";

type Finding={area:string;id:string;label:string;issue:string;priority:number};
type Audit={at:string;total:number;rows:Finding[];storage:{bytes:number;database:number;files:number;unknown:number}};
const mb=(n:number)=>(n/1048576).toLocaleString("es-CO",{maximumFractionDigits:1})+" MB";
const categories=["Todo","Revisar datos","Entregas","Gestión"];
const labels:Record<string,string>={visit:"Agenda",intake:"Orden",bill:"Cobro",project:"Proyecto",quote:"Cotización",request:"Solicitud"};

export function PilotIntegrity({rows,partial,see,order,refresh}:{rows:Item[];partial:boolean;see:(r:Item)=>void;order:(id:string)=>void;refresh:()=>void}){
  const [data,set]=useState<Audit>();
  const [failed,fail]=useState(false);
  const [tab,choose]=useState(0),[term,search]=useState(""),[limit,more]=useState(10);
  useEffect(()=>{
    const controller=new AbortController(),guard=captureAccountGuard();
    const timer=setTimeout(()=>controller.abort(),18000);
    let active=true;
    void (async()=>{
      const db=getSupabaseClient();
      if(!db)throw Error();
      const {data,error}=await db.rpc("pilot_integrity").abortSignal(controller.signal);
      guard();
      if(error||!Array.isArray(data?.rows)||!data.storage)throw Error();
      if(active)set(data as Audit);
    })().catch(()=>{if(active)fail(true)}).finally(()=>clearTimeout(timer));
    return ()=>{active=false;clearTimeout(timer);controller.abort()};
  },[]);
  const records=useMemo(()=>new Map(rows.map(r=>[r.area+":"+r.id,r])),[rows]);
  const items=useMemo(()=>{
    const result=new Map<string,Finding>();
    function add(f:Finding){result.set([f.area,f.id,f.issue].join("|"),f);}
    for(const f of data?.rows??[])add(f);
    for(const r of rows){
      if(!labels[r.area])continue;
      const problems=new Set([...r.issues,...(r.settlement?.blockers??[])]);
      for(const issue of problems)add({area:r.area,id:r.id,label:r.title,issue,
        priority:/duplicad|repetid|cruce|exced|descuadr|diferencia|inconsisten/i.test(issue)?1:/document|soporte|entrega/i.test(issue)?2:3});
    }
    return [...result.values()].sort((a,b)=>a.priority-b.priority||a.issue.localeCompare(b.issue,"es"));
  },[data,rows]);
  const visible=items.filter(f=>(!tab||f.priority===tab)&&[f.issue,f.label,labels[f.area]].join(" ").toLowerCase().includes(term.trim().toLowerCase()));
  return <section className="pilot-audit" aria-label="Diagnóstico operativo">
    <header><div><h3>Diagnóstico operativo</h3>
      <small>{data?"Consultado a las "+new Date(data.at).toLocaleTimeString("es-CO",{timeZone:"America/Bogota"}):failed?"No se pudo verificar el servidor.":"Consultando el servidor…"}</small></div>
      <button type="button" onClick={refresh}>Volver a revisar</button>
    </header>
    {(failed||partial)&&<p role="alert">Resultados parciales. Actualiza las fuentes antes de tomar decisiones.</p>}
    {data&&<p>Base de datos · {mb(data.storage.database)}　 Archivos · {data.storage.files} ({mb(data.storage.bytes)}) {data.storage.unknown>0&&" · Hay tamaños sin informar"}</p>}
    {data&&data.total>data.rows.length&&<p>Se muestran los primeros {data.rows.length} de {data.total} avisos del servidor.</p>}
    <div className="pilot-tools">{categories.map((label,i)=><button key={label} type="button" aria-pressed={tab===i}
      onClick={()=>{choose(i);more(10)}}>{label} · {i?items.filter(f=>f.priority===i).length:items.length}</button>)}
      <input type="search" aria-label="Buscar en el diagnóstico" placeholder="Empresa, orden o problema" value={term} onChange={e=>{search(e.target.value);more(10)}}/>
    </div>
    {visible.slice(0,limit).map(f=>{
      const record=records.get(f.area+":"+f.id);
      return <div className="pilot-line" data-level={f.priority} key={[f.area,f.id,f.issue].join("|")}>
        <div><small>{labels[f.area]} · {f.label||record?.title||f.id}</small><strong>{f.issue}</strong></div>
        {f.area==="intake"?<button type="button" onClick={()=>order(f.id)}>Ver orden</button>:record?<button type="button" onClick={()=>see(record)}>Revisar</button>:<small>Fuera de la selección cargada</small>}
      </div>;
    })}
    {!visible.length&&data&&!partial&&<p>Sin avisos en esta selección.</p>}
    {visible.length>limit&&<button type="button" onClick={()=>more(limit+20)}>Mostrar más ({visible.length-limit})</button>}
  </section>;
}
