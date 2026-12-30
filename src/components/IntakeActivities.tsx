import {ReuseActivity} from "./AssignmentHints";
import {patternKey} from "../services/assignmentHints";
import React,{useEffect,useState} from "react";
import type {ArlReceipt} from "./ArlInbox";
import {getSupabaseClient} from "../lib/supabase";
import {captureAccountGuard} from "../lib/accountStorage";
import {readSites} from "../services/orderParts";
import {localSites,siteRows} from "../services/arlAssistance";
import "./IntakeActivities.css";
import {useDeliveryDocuments} from "./SavedOptions";
import {ActivityMaterials,materialsOf,withMaterials} from "./ActivityMaterials";

const commonDocuments=["Lista de asistencia","Registro fotográfico","Acta de actividad","Informe técnico","Informe tipo A","Informe tipo B","Soporte de pago de seguridad social"];
const documentKey=(s:string)=>s.trim().replace(/\s+/g," ").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase();

export function orderSites(row:ArlReceipt){
  const fields=readSites(row.details);
  const fallback={instructions:row.instructions,sites:""};
  if(!fields.length)localSites(fallback);
  const text=fields.length?fields.map(s=>s.name.trim()+": "+s.hours+" h").join("\n"):fallback.sites;
  return siteRows(text,(row.minutes||0)/60);
}
export type PreparedActivity={id:string;title:string;description:string;minutes:number;requiredFiles?:string};
export function ActivityFiles({value,disabled,onChange}:{value:string;disabled?:boolean;onChange:(text:string)=>void}){
  const list=value?value.split("\n"):[];
  const [draft,write]=useState("");
  const [warning,warn]=useState("");
  const {saved,remember}=useDeliveryDocuments();
  const [query,search]=useState("");
  const choices=new Map([...commonDocuments,...saved].map(name=>[documentKey(name),name]));
  const selected=new Set(list.map(documentKey));
  const matches=[...choices].filter(([key])=>key.includes(documentKey(query)));
  function replace(next:string[]){
    const text=next.join("\n");
    if(text.length>4000){warn("La lista admite hasta 4.000 caracteres.");return false}
    warn("");onChange(text);return true;
  }
  const [recent,highlight]=useState("");
  function add(){
    const name=draft.trim().replace(/\s+/g," ");
    const key=documentKey(name);
    if(!name||disabled)return;
    if(name.length>200){warn("Usa hasta 200 caracteres para guardar el nombre.");return}
    const known=choices.get(key);
    if(selected.has(key)&&known){warn("Ya está seleccionado en esta actividad.");return}
    if(!selected.has(key)&&!replace([...list,known??name]))return;
    if(!known)remember(name);
    highlight(key);search("");write("");warn("");
  }
  return <details className="ia-files">
    <summary>Entregables de esta actividad ({list.filter(n=>n.trim()).length})</summary>
    <div className="ia-library" role="group" aria-label="Documentos frecuentes">
      <strong>Documentos frecuentes</strong>
      <div className="ia-add-doc">
        <input disabled={disabled} aria-label="Nuevo documento" placeholder="Nuevo documento" value={draft}
          onChange={e=>{write(e.target.value);warn("")}} onKeyDown={e=>{if(e.key==="Enter"&&!e.nativeEvent.isComposing){e.preventDefault();add()}}}/>
        <button type="button" disabled={disabled||!draft.trim()} onClick={add}>+ Añadir</button>
      </div>
      {warning?<small role="alert">{warning}</small>:<small>Cada facilitador de esta actividad entrega los documentos marcados. Los nuevos se guardan en Mis listas.</small>}
      {choices.size>8&&<input type="search" value={query} placeholder="Buscar documento" aria-label="Buscar documento" onChange={e=>search(e.target.value)}/>}
      <div key={recent}>{matches.sort(([a],[b])=>Number(b===recent)-Number(a===recent)).map(([key,name])=><label key={key}>
        <input type="checkbox" disabled={disabled} checked={selected.has(key)}
          onChange={e=>replace(e.target.checked?[...list,name]:list.filter(n=>documentKey(n)!==key))}/>
        <span>{name}</span>
      </label>)}
      {!matches.length&&<small>Sin coincidencias</small>}</div>
    </div>
    {!!list.length&&<strong>En esta actividad</strong>}
    <ol className="ia-docs">
      {list.map((name,i)=><li key={i}>
        <AutoText aria-label={"Documento "+(i+1)} disabled={disabled} value={name}
          onChange={e=>replace(list.map((n,j)=>j===i?e.target.value.replace(/[\r\n]+/g," "):n))}/>
        <button type="button" aria-label={"Quitar documento "+(i+1)} disabled={disabled}
          onClick={()=>replace(list.filter((_,j)=>j!==i))}>×</button>
        {name.trim()&&name.trim().length<=200&&!choices.has(documentKey(name))&&<button
          className="ia-remember-doc" type="button" disabled={disabled} onClick={()=>{
            remember(name.trim());highlight(documentKey(name));search("");warn("");
          }}>+ Guardar en frecuentes</button>}
      </li>)}
    </ol>
  </details>
}
const duration=(mins:number)=>[Math.floor(mins/60)+" h",mins%60?(mins%60)+" min":""].filter(Boolean).join(" ");
function AutoText(props:React.TextareaHTMLAttributes<HTMLTextAreaElement>){
  const ref=React.useRef<HTMLTextAreaElement>(null);
  React.useLayoutEffect(()=>{
    const el=ref.current;
    if(!el)return;
    const resize=()=>{el.style.height="auto";el.style.height=(el.scrollHeight+2)+"px"};
    resize();
    let width=el.clientWidth;
    const observer=new ResizeObserver(()=>{if(width!==el.clientWidth){width=el.clientWidth;resize()}});
    observer.observe(el.parentElement!);
    return ()=>observer.disconnect();
  },[props.value]);
  return <textarea {...props} ref={ref} rows={1}/>;
}

export type PlanMap={
  items:PreparedActivity[];
  editors:React.ReactNode[];
  files:React.ReactNode[];
  problems:boolean[];
  locked:boolean;
  blocked:boolean;
  addActivity:(afterId:string)=>void;
  persist:()=>Promise<number|undefined>;
};
type Props={row:ArlReceipt;renderMap?:(plan:PlanMap)=>React.ReactNode;disabled?:boolean;existing?:string[];onCreate?:(items:PreparedActivity[])=>void;remaining?:number|null};

export function IntakeActivities({row,disabled,existing,onCreate,remaining,renderMap}:Props){
  const [items,set]=useState<PreparedActivity[]>([]);
  const [revision,version]=useState<number>();
  const [message,say]=useState("");
  const [busy,wait]=useState(false);
  const [dirty,mark]=useState(false);
  const [undo,remember]=useState<PreparedActivity[]>();
  const [opened,expand]=useState<string[]>([]);
  const [failed,fail]=useState(false);
  const [times,time]=useState<Record<string,{h:string;m:string}>>({});
  const readTime=(item:PreparedActivity)=>times[item.id]??{h:String(Math.floor(item.minutes/60)),m:String(item.minutes%60)};
  const invalidTime=(item:PreparedActivity)=>{
    const {h,m}=readTime(item);
    return !item.minutes||!/^\d{0,5}$/.test(h)||!/^\d{0,2}$/.test(m)||+m>=60||item.minutes>600000;
  };
  const problems=items.map(i=>i.description.length>1000||!i.title.trim()||invalidTime(i)||i.title.length>180);
  const invalid=problems.some(Boolean);
  const [reload,refresh]=useState(0);
  const ludic=row.destination==="ludic";
  const linked=!!row.order_id;
  useEffect(()=>{
    let live=true;
    const guard=captureAccountGuard();
    version(undefined);say("");mark(false);set([]);time({});remember(undefined);expand([]);fail(false);
    void (async()=>{
      const db=getSupabaseClient();
      if(!db)throw Error("Conecta SIGGY para abrir el plan.");
      const {data,error}=await db.from(ludic?"ludic_intake_activities":"technical_intake_activities").select("items,revision").eq("intake_id",row.id).maybeSingle();
      guard();
      if(error)throw Error(error.message);
      if(live){set((ludic&&!data?.items?.length&&row.scheduled_minutes?[make("",row.minutes??0)]:data?.items)??(linked?[]:sites.length?sites.map(s=>make(s.name,Math.round(s.hours*60))):[make("",row.minutes??0)]));version(data?.revision||0);}
    })().catch(e=>{if(live){say(e.message);fail(true)}});
    return ()=>{live=false};
  },[row.id,reload,linked]);
  const total=items.reduce((t,a)=>t+a.minutes,0);
  const over=row.minutes!=null&&total>row.minutes;
  const change=(next:PreparedActivity[])=>{set(next);mark(true);say("");fail(false);remember(undefined)};
  const batch=(next:PreparedActivity[])=>{change(next);remember(items);time({})};
  const sites=orderSites(row);
  function make(site="",minutes=0){
    return {id:crypto.randomUUID(),title:[row.service,site].filter(Boolean).join(" · "),minutes,description:row.instructions||"",requiredFiles:""};
  }
  async function save(){
    const guard=captureAccountGuard();
    wait(true);say("");
    try{
      const db=getSupabaseClient();
      if(!db)throw Error("Conecta SIGGY antes de guardar.");
      const {data,error}=await db.rpc(ludic?"save_ludic_intake_activities":"save_technical_intake_activities",{...(ludic?{p_scheduled:row.scheduled_minutes??0}:{}),p_id:row.id,p_version:row.edit_version||0,p_revision:revision,p_items:items});
      guard();
      if(error||typeof data!=="number")throw Error(error?.message||"No se confirmó el guardado.");
      version(data);mark(false);remember(undefined);fail(false);say("Plan guardado");
      return data;
    }catch(e){fail(true);say(e instanceof Error?e.message:"No se pudo guardar el plan.")}
    finally{wait(false)}
  }
  const pending=linked?items.filter(a=>!existing?.includes(a.id)):items;
  if(linked&&!pending.length&&!message)return null;
  const locked=!!disabled||busy||revision===undefined;
  const suggested=revision===0&&!dirty&&!linked;
  const available=(row.minutes??0)-total;
  const same=items.filter(a=>a.description===row.instructions).length;
  function distribute(){
    if(!row.minutes||!items.length)return;
    const base=Math.floor(row.minutes/items.length),extra=row.minutes%items.length;
    batch(items.map((a,i)=>({...a,minutes:base+(i<extra?1:0)})));
  }
  function add(afterId?:string){
    const item={...make("",Math.max(0,available)),title:items.length?"":row.service};
    const at=afterId?items.findIndex(a=>a.id===afterId)+1:items.length;
    change([...items.slice(0,at),item,...items.slice(at)]);
    requestAnimationFrame(()=>{
      const input=document.getElementById("activity-name-"+item.id);
      const panel=input?.closest("details");
      if(panel)panel.open=true;
      input?.focus({preventScroll:true});
      input?.closest(".ia-person-row")?.scrollIntoView({block:"nearest",inline:"center"});
      if(!renderMap)input?.scrollIntoView({block:"nearest"});
    });
  }
  const files=pending.map(item=><React.Fragment key={item.id}>
    <ReuseActivity pattern={patternKey(ludic?"A":"B",row.issuer,item.title)} description={item.description}
      documents={item.requiredFiles??""} disabled={locked}
      apply={(description,requiredFiles)=>change(items.map(a=>a===item?{...a,description,requiredFiles}:a))}/>
    <ActivityMaterials value={item.description} disabled={locked}
      onChange={description=>change(items.map(a=>a===item?{...a,description}:a))}/>
    <ActivityFiles disabled={locked} value={item.requiredFiles??""}
      onChange={requiredFiles=>change(items.map(a=>a===item?{...a,requiredFiles}:a))}/>
  </React.Fragment>);
  const editors=pending.map((item,i)=>{
      const update=(patch:Partial<PreparedActivity>)=>change(items.map(a=>a===item?{...a,...patch}:a));
      const used=existing?.includes(item.id);
      const open=opened.includes(item.id)||item.description.length>1000;
      const slot=readTime(item);
      const {text,materials}=materialsOf(item.description);
      const original=materialsOf(row.instructions||"").text;
      const custom=text!==original;
      const number=i+1;
      return <div className="ia-row" key={item.id}>
        <span className="ia-index">{String(number).padStart(2,"0")}</span>
        {linked?<><strong>{item.title}</strong><span>{duration(item.minutes)}</span>
          <button type="button" disabled={locked||used||!onCreate||(remaining!=null&&item.minutes>Math.round(remaining*60))}
            onClick={()=>onCreate?.([item])}>Crear actividad</button></>:<>
          <label className="ia-name">Actividad y sede
            <AutoText onFocus={e=>{if(!e.target.value||e.target.value===row.service)e.target.select()}} id={"activity-name-"+item.id} aria-label={"Actividad "+number} disabled={locked} value={item.title} maxLength={180}
              placeholder="Nombre de la actividad" onChange={e=>update({title:e.target.value.replace(/[\r\n]+/g," ")})}/>
          </label>
          <div className="ia-time">
            {(["h","m"] as const).map(k=><label key={k}>{k==="h"?"Horas":"Minutos"}
              <input onFocus={e=>e.target.select()} inputMode="numeric" disabled={locked} aria-label={(k==="h"?"Horas":"Minutos")+" de actividad "+number}
                maxLength={k==="h"?5:2} value={slot[k]} placeholder="0" onChange={e=>{
                  if(!/^\d*$/.test(e.target.value))return;
                  const next={...slot,[k]:e.target.value};
                  time({...times,[item.id]:next});update({minutes:+next.h*60+(+next.m)});
                }}/>
            </label>)}
          </div>
          <div className="ia-tools">
            <button type="button" aria-expanded={open} onClick={()=>expand(open?opened.filter(id=>id!==item.id):[...opened,item.id])}>
              {open?"Cerrar":custom?"Editar descripción":"Descripción"} {open?"▴":"▾"}
            </button>
            <button className="ia-remove" aria-label={"Quitar actividad "+number} type="button" disabled={locked} onClick={()=>batch(items.filter(a=>a!==item))}>Quitar</button>
          </div>
          {!renderMap&&<div className="ia-note">{files[i]}</div>}
          {open&&<div className="ia-note">
            <label>Descripción de esta actividad
              <AutoText disabled={locked} value={text} maxLength={Math.max(0,1000-item.description.length+text.length)} placeholder="Instrucciones para esta actividad" onChange={e=>update({description:withMaterials(e.target.value,materials)})}/>
            </label>
            {custom&&original&&<button disabled={locked} type="button" onClick={()=>update({description:withMaterials(original,materials)})}>Usar indicaciones de la orden</button>}
          </div>}
          {renderMap&&items.length>1&&item.minutes===0&&available<=0&&row.minutes!=null&&
            <div className="ia-note ia-time-help">
              <small>Las horas de la orden ya están repartidas. Reduce otra actividad o reparte el tiempo entre las {items.length}.</small>
              <button type="button" disabled={locked||row.minutes<items.length} onClick={distribute}>Repartir horas entre las {items.length} actividades</button>
            </div>}
          {item.description.length>1000&&<span role="alert" className="ia-note">Acorta la descripción a 1.000 caracteres.</span>}
          {(!item.title.trim()||item.title.length>180||invalidTime(item))&&<span role="alert" className="ia-note">
            {!item.title.trim()?"Escribe un nombre.":item.title.length>180?"Acorta el nombre a 180 caracteres.":+slot.m>=60?"Usa entre 0 y 59 minutos.":"Indica una duración mayor que cero y hasta 10.000 horas."}
          </span>}
        </>}
      </div>
    });
  return <section aria-busy={busy} data-unsaved={dirty||undefined} className="intake-flow" aria-label="Actividades de la orden">
    <div className="ia-header">
      <div><strong>{linked?"Actividades preparadas":"Actividades"}</strong><span className="ia-count">{pending.length}</span>
      </div>
      {linked&&pending.length>1&&pending.length<=40&&<div><button className="action-btn-primary" type="button"
        disabled={locked||!onCreate||(remaining!=null&&pending.reduce((s,a)=>s+a.minutes,0)>Math.round(remaining*60))}
        onClick={()=>onCreate?.(pending)}>Crear las {pending.length} actividades</button></div>}

      {!linked&&<div className="ia-tools">
        {sites.length>1&&items.length<=1&&<button type="button" disabled={locked} onClick={()=>{
          const base=items[0];
          batch(sites.map(s=>{
            const item=make(s.name,Math.round(s.hours*60));
            return base?{...item,title:base.title+" · "+s.name,description:base.description,requiredFiles:base.requiredFiles??item.requiredFiles}:item;
          }));
        }}>Dividir en {sites.length} sedes</button>}
        {items.length>1&&row.minutes!=null&&<button type="button" disabled={locked||row.minutes<items.length} onClick={distribute}>Repartir entre actividades</button>}
        <button className="action-btn-primary" type="button" disabled={locked} onClick={()=>add()}>+ Crear actividad</button>
      </div>}
    </div>
    {renderMap&&suggested&&items.length>0&&<p className="ia-suggestion">Revisa las actividades sugeridas o crea las tuyas.</p>}
    {!linked&&<div className="ia-balance" data-over={over}>
      <strong>{duration(total)}{row.minutes!=null?" de "+duration(row.minutes):" preparadas"}</strong>
      {row.minutes!=null&&<><progress aria-label="Horas preparadas" max={row.minutes} value={total}/>
        <span role="status">{available===0?"Horas distribuidas entre actividades":over?"Exceso de "+duration(-available):duration(available)+" disponibles"}</span></>}
    </div>}
    {revision===undefined&&!message&&<p role="status">Cargando actividades…</p>}
    {!linked&&row.instructions&&same>0&&<details className="ia-common">
      <summary>Indicaciones de la orden · {same===items.length?"Comunes a todas":same+" sin personalizar"}</summary>
      <p>{row.instructions}</p>
    </details>}
    {!items.length&&!locked&&<p>Agrega la primera actividad{sites.length?" o crea una por cada sede con las horas de la orden":""}.</p>}
    {renderMap?renderMap({items,editors,files,problems,locked,addActivity:add,blocked:locked||invalid||over||!items.length,
      persist:async()=>dirty||suggested?save():revision
    }):<div className="ia-activity-list">{editors}</div>}
    {!linked&&<div className="ia-footer">
      <span role="status">{failed?message:busy?"Guardando…":suggested?"Plan sugerido · Sin guardar":dirty?"Cambios sin guardar":message||(items.length?"Plan guardado":"")}</span>
      <div className="ia-tools">
        {undo&&<button type="button" disabled={locked} onClick={()=>{change(undo);time({})}}>Deshacer</button>}
        {failed&&<button type="button" disabled={busy} onClick={()=>{if(!dirty||confirm("¿Descartar tus cambios y cargar la versión guardada?"))refresh(n=>n+1)}}>Recargar plan</button>}
        <button className={renderMap?"action-btn-outline":"action-btn-primary"} type="button" disabled={locked||(!dirty&&!suggested)||over||invalid} onClick={()=>void save()}>{items.length===1?"Guardar actividad":items.length?"Guardar actividades":"Guardar cambios"}</button>
      </div>
    </div>}
    {linked&&message&&<p role="alert">{message}</p>}
  </section>
}
