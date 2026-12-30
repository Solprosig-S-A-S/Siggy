import {operationalBudget} from "./OrderCard";
import React,{useContext,useEffect,useState} from "react";
import {WorkspaceIcon as Icon} from "./WorkspaceIcon";
import {getSupabaseClient} from "../lib/supabase";
import {captureAccountGuard} from "../lib/accountStorage";
import {bogotaDate,bogotaTime} from "../services/ludicaCalendarService";
import {fold} from "../services/workCenter";
import type {Card} from "./OrderCard";
import {historyNames,state,type Entry} from "./CoordinationDesk";
import {useBusyTeam} from "./TeamAvailability";
import "../styles/order-workspace.css";
import {AssignmentPay,assignmentPay,type PayDraft} from "./AssignmentPay";

export const BoardData=React.createContext<Card|undefined>(undefined);
type Person={id:string;user?:string|null;name:string;skill?:string|null;rate?:number|null;ready:boolean};
type Member={editLabel?:string;key:string;user?:string|null;name:string;start?:string|null;end?:string|null;mins?:number|null;rate?:number|null;travel?:number|null;edit?:()=>void};
type Activity={id:string;title:string;detail:string;start?:string;end?:string;members:Member[];edit?:()=>void;add?:(id?:string)=>void;requiredFiles?:string;availableMinutes?:number;quick?:(id:string,rate:number|null,travel:number|null)=>Promise<boolean>;action?:string};
const day=(iso:string)=>bogotaDate(new Date(iso));
const addDays=(date:string,n:number)=>new Date(Date.parse(date+"T12:00Z")+n*86400000).toISOString().slice(0,10);
const monday=(date:string)=>addDays(date,-((new Date(date+"T12:00Z").getUTCDay()+6)%7));
const hours=(mins:number)=>Math.floor(mins/60)+" h"+(mins%60?" "+mins%60+" min":"");
const money=(v:number)=>"$"+Math.round(v).toLocaleString("es-CO");
const initials=(name:string)=>name.trim().split(/\s+/).slice(0,2).map(s=>s[0]).join("").toUpperCase();
function avatar(name:string){
 const tone=Array.from(name).reduce((n,c)=>n+c.charCodeAt(0),0)%5;
 return <i className={"ow-avatar tone-"+tone} aria-hidden="true">{initials(name)}</i>;
}
const shortDate=(iso:string)=>new Date(iso+"T12:00Z").toLocaleDateString("es-CO",{day:"numeric",month:"short",year:"numeric",timeZone:"America/Bogota"});
const proofs={approved:"Aprobado",returned:"Corregir",sent:"En revisión",pending:"Por subir"};
const dragType="application/x-siggy-worker";

export function OrderWorkspace({tasks,people,finance=true,total,due,revision}:{revision?:number;tasks:Activity[];people:Person[];finance?:boolean;total?:number|null;due?:string}){
 const card=useContext(BoardData),b=card?.body;
 const [view,show]=useState("Mapa"),[target,focus]=useState(""),[query,search]=useState("");
 const [rows,set]=useState<Entry[]>([]),[error,say]=useState(""),[refresh,reload]=useState(0);
 const [picker,openPicker]=useState(false),[worker,choose]=useState("");
 const pickerRef=React.useRef<HTMLSelectElement>(null);
 const searchRef=React.useRef<HTMLInputElement>(null);
 const assignable=tasks.filter(t=>t.add);
 function openAssignment(activity?:Activity,person?:Person){
   focus(activity?.id??(assignable.length===1?assignable[0].id:""));
   choose(person?.id??"");
   openPicker(true);
   requestAnimationFrame(()=>{
     pickerRef.current?.focus({preventScroll:true});
     pickerRef.current?.scrollIntoView({block:"center"});
   });
 }
 const [week,move]=useState(""),[over,hover]=useState("");
 const signature=JSON.stringify(tasks.map(t=>[t.id,t.start,t.members.map(m=>[m.key,m.user,m.start,m.mins])]));
 useEffect(()=>{
   let active=true;
   const db=getSupabaseClient();
   set([]);say("");
   if(!tasks.length)return;
   if(!db){say("Conecta SIGGY para consultar las respuestas.");return;}
   const ids=new Set(tasks.map(t=>t.id));
   const controller=new AbortController();
   void (async()=>{
     try{
       const guard=captureAccountGuard();
       const res=await db.rpc("coordination_for_activities",{p_activities:Array.from(ids)}).abortSignal(controller.signal);
       guard();
       if(res.error)throw res.error;
       if(active)set((res.data??[]).filter((r:Entry)=>ids.has(r.activityId)));
     }catch{if(active)say("No se pudieron actualizar las respuestas y entregas.")}
   })();
   return ()=>{active=false;controller.abort()};
 },[signature,card,refresh,revision]);
 const selected=tasks.find(t=>t.id===target&&t.add);
 const busy=useBusyTeam(selected?.start&&day(selected.start),selected?.start&&bogotaTime(selected.start),selected?.end&&bogotaTime(selected.end),selected?.id);
 const groups=tasks.map(t=>({...t,items:t.members.map(m=>{
   const match=(r:{activityId:string;person:string})=>!!m.user&&r.activityId===t.id&&r.person===m.user;
   const live=m.start?rows.find(r=>match(r)&&Date.parse(m.start!)===Date.parse(r.start)):undefined;
   const saved=m.start?card?.roster?.filter(match):undefined;
   const data=live??(saved?.length===1&&t.members.filter(v=>v.user===m.user).length===1?saved[0]:undefined);
   return {...m,travel:m.travel??data?.travelEstimate,live,declined:live?live.choice==="declined":data?.declined,docs:data?.docs??[],mins:m.mins??data?.mins,rate:m.rate??data?.rate};
 })}));
 const members=groups.flatMap(g=>g.items).filter(m=>!m.declined);
 const docs=members.flatMap(m=>m.docs);
 const assigned=members.reduce((n,m)=>n+(m.mins??0),0);
 const limit=total??Number(b?.totalMinutes??0);
 const complete=members.every(m=>Number(m.mins)>0);
 const fees=members.length&&members.length===groups.reduce((n,t)=>n+t.members.length,0)&&complete&&members.every(m=>Number(m.rate)>0)?members.reduce((n,m)=>n+Math.round(m.mins!*m.rate!/60),0):null;
 const budget=operationalBudget(card??undefined);
 const travel=Math.max(Number(b?.travel||0),members.reduce((n,m)=>n+Number(m.travel??0),0));
 const remaining=fees!=null&&budget!=null?budget-fees-travel:null;
 const deadline=String(b?.due||due||"");
 const distinct=people.filter(p=>fold(p.name+" "+(p.skill||"")).includes(fold(query)));
 const dates=tasks.flatMap(t=>t.start?[day(t.start)]:t.members.flatMap(m=>m.start?[day(m.start)]:[])).sort();
 const today=bogotaDate(),first=week||monday(dates.find(d=>d>=today)??dates.at(-1)??today);
 const metric=(icon:"history"|"users"|"proof",title:string,value:number,max:number,suffix=false)=><div><small><Icon name={icon}/>{title}</small><strong>{suffix?hours(value):value}{max>0&&<span> / {suffix?hours(max):max}</span>}</strong>
   {max>0&&<progress aria-label={title} max={max} value={value}/>} {value>max&&max>0&&<small>Supera lo previsto</small>}</div>;
 function unavailable(t:Activity,p:Person){
   return !p.ready?"Sin habilitar":t.members.some(m=>m.user===p.user)?"En el equipo":selected?.id===t.id&&p.user&&busy?.includes(p.user)?"Horario ocupado":"";
 }
 function assign(t:Activity,id:string){
   hover("");
   const p=people.find(p=>p.id===id);
   if(!p||!t.add)return;
   const issue=unavailable(t,p);
   if(issue){say(p.name+" · "+issue);return}
   say("");
   if(t.quick){openAssignment(t,p);return}
   focus(t.id);openPicker(false);choose("");t.add(id);
 }
 function person(m:typeof members[number]){
   const label=m.declined?"Reasignar":m.live?state(m.live):m.start?"Con horario":"Sin horario";
   return <details className="ow-person" key={m.key}>
     <summary>{avatar(m.name)}<span><b>{m.name}</b><small>{m.start?shortDate(day(m.start))+" · "+bogotaTime(m.start)+(m.end?" – "+bogotaTime(m.end):""):"Por programar"}</small></span>
       <span>{m.mins!=null?hours(m.mins):"Horas por definir"}{finance&&m.rate!=null&&<small>{money(m.rate)}/h</small>}{m.travel!=null&&<small>Transporte previsto {money(m.travel)}</small>}</span>
       <em className={m.declined||m.docs.some(d=>d.status==="returned")?"ow-alert":!m.start||m.docs.some(d=>d.status==="pending")?"ow-wait":""}>{label}</em></summary>
     <div>{m.docs.map((d,i)=><p key={i}>{d.title} · <b>{proofs[d.status]}</b>{d.note&&" · "+d.note}</p>)}
       {m.live?.reason&&<p>{m.live.reason}</p>}
       {m.docs.length>0&&m.docs.every(d=>d.closed)&&<p>Conclusión aprobada · revisar facturación</p>}
       {m.edit&&<button type="button" onClick={m.edit}>{m.editLabel||"Editar asignación"}</button>}
       {!!m.live?.history?.length&&<details><summary>Historial de la visita</summary><ol>{m.live.history.map((h,i)=><li key={i}>{day(h.date)} · {bogotaTime(h.date)} · {h.name} · {historyNames[h.action]??h.action} {h.reason}</li>)}</ol></details>}
     </div>
   </details>
 }
 const [pay,changePay]=useState<Record<string,PayDraft>>({});
 const candidate=people.find(p=>p.id===worker);
 const payKey=target+":"+worker;
 const cost=assignmentPay(pay[payKey],candidate?.rate);
 const issue=selected?.quick&&cost.invalid?"Revisa los importes.":selected&&candidate?unavailable(selected,candidate):"";
 const schedule=tasks.flatMap(t=>t.start?[{title:t.title,name:t.members.map(m=>m.name).join(", ")||"Sin asignar",start:t.start,end:t.end,edit:t.edit}]:t.members.flatMap(m=>m.start?[{title:t.title,name:m.name,start:m.start,end:m.end,edit:m.edit}]:[])).sort((a,b)=>Date.parse(a.start)-Date.parse(b.start));
 return <section className="ow" aria-label="Distribución de la orden">
   <div className="ow-stats">
    {metric("history","Horas-persona asignadas",assigned,limit,true)}
    {metric("users","Personas",new Set(members.map(m=>m.user||m.key)).size,Number(b?.teamSize))}
    {metric("proof","Doc. aprobados",docs.filter(d=>d.status==="approved").length,docs.length)}
    {finance&&<div><small><Icon name="analysis"/>Honorarios estimados</small><strong>{fees===null?"Por definir":money(fees)}</strong>{budget!=null&&<small>Presupuesto {money(budget)}</small>}</div>}
    {finance&&remaining!=null&&<div><small><Icon name="folder"/>Saldo estimado</small><strong className={remaining<0?"ow-alert":""}>{money(remaining)}</strong><small>Incluye {money(travel)} de viáticos y transporte</small></div>}
    {deadline&&<div><small><Icon name="calendar"/>Vencimiento</small><strong className={deadline<today?"ow-alert":""}>{shortDate(deadline)}</strong></div>}
   </div>
   {!error&&members.some(m=>m.live)&&!docs.length&&<p role="status">Sin archivos obligatorios. Define los entregables al crear o editar la actividad.</p>}
   {!complete&&<small>El total solo suma las horas individuales definidas.</small>}
   <div className="ow-bar ow-tools"><div role="group" aria-label="Vista de la orden">{["Mapa","Tabla","Calendario"].map(v=><button key={v} type="button" aria-pressed={view===v} onClick={()=>{show(v);focus("");openPicker(false)}}><Icon name={v==="Mapa"?"map":v==="Tabla"?"template":"calendar"}/>{v}</button>)}</div>
    {!!assignable.length&&<button type="button" className="ow-assign" aria-expanded={picker} onClick={()=>picker?openPicker(false):openAssignment()}><Icon name="users"/>{assignable.some(t=>t.quick)?"Asignar facilitador":"Asignar con formulario"}</button>}
    <button type="button" onClick={()=>reload(prev=>prev+1)} title="Actualizar respuestas" aria-label="Actualizar respuestas"><Icon name="refresh"/></button></div>
   {picker&&!!assignable.length&&<fieldset className="ow-picker">
    <legend><Icon name="page"/> Preparar asignación</legend>
    <label>Actividad de esta orden
     <select ref={pickerRef} value={selected?.id||""} onChange={e=>{focus(e.target.value);if(selected)choose("")}}>
      <option value="">Selecciona una actividad</option>
      {tasks.map((t,i)=><option key={t.id} value={t.id} disabled={!t.add}>{i+1} · {t.title} · {t.detail}{!t.add?" · Sin asignaciones nuevas":""}</option>)}
     </select>
    </label>
    <label>Persona
     <select value={candidate?.id||""} disabled={!selected} onChange={e=>choose(e.target.value)}>
      <option value="">Selecciona una persona</option>
      {people.map(p=>{
        const reason=selected?unavailable(selected,p):"";
        return <option key={p.id} value={p.id} disabled={!!reason}>{[p.name,p.skill,finance&&p.rate?money(p.rate)+"/h":"",reason].filter(Boolean).join(" · ")}</option>
      })}
     </select>
    </label>
    {selected?.quick&&candidate&&<AssignmentPay minutes={selected.availableMinutes??0} base={candidate.rate} value={pay[payKey]}
      name={candidate.name} onChange={v=>changePay({...pay,[payKey]:v})}/>}
    <div role="status">{issue||(!people.length?"Sin personas disponibles en esta línea.":selected?.quick?selected.action+" · Horario pendiente":"Revisa los datos en el siguiente formulario antes de guardar.")}</div>
    <div className="ow-bar">
      <button type="button" className="ow-assign" disabled={!selected||!candidate||!!issue} onClick={async()=>{
        if(!selected||!candidate||issue)return;
        if(!selected.quick){assign(selected,candidate.id);return}
        if(await selected.quick(candidate.id,cost.rate,cost.travel)){changePay({});openPicker(false);focus("");choose("")}
      }}>{selected?.quick?"Asignar":"Continuar"} <Icon name="right"/></button>
      {selected?.quick&&<button type="button" disabled={!candidate||!!issue} onClick={()=>selected.add?.(candidate?.id)}>Ajustar horas o agendar</button>}
      <button type="button" onClick={()=>{openPicker(false);focus("");choose("")}}>Cancelar</button>
    </div>
   </fieldset>}
   {error&&<p role="status">{error}</p>}
   {!tasks.length?<p>Crea la primera actividad para distribuir el trabajo.</p>:view==="Calendario"?<>
    <div className="ow-bar"><button type="button" aria-label="Semana anterior" onClick={()=>move(addDays(first,-7))}>‹</button>
     <button type="button" onClick={()=>move(monday(today))}>Hoy</button>
     <button type="button" aria-label="Semana siguiente" onClick={()=>move(addDays(first,7))}>›</button>
     <input type="date" aria-label="Ir a fecha" value={first} onChange={e=>move(e.target.value?monday(e.target.value):"")}/> Hora de Cartagena</div>
    <div className="ow-scroll"><div className="ow-week">{["Lun","Mar","Mié","Jue","Vie","Sáb","Dom"].map((label,i)=>{
     const d=addDays(first,i);
     return <div key={d} className={d===today?"ow-today":""}><b>{label} <span>{d.slice(-2)}</span></b>
       {schedule.filter(s=>day(s.start)===d).map((s,j)=><button type="button" key={j} disabled={!s.edit} onClick={s.edit}><b>{bogotaTime(s.start)}{s.end&&" – "+bogotaTime(s.end)}</b>{s.title}<small>{s.name}</small></button>)}</div>
    })}</div></div>
    {tasks.filter(t=>!t.start&&(!t.members.length||t.members.some(m=>!m.start))).map(t=><p key={t.id}>Por programar · {t.title} {t.add&&<button type="button" onClick={()=>openAssignment(t)}>Asignar persona</button>} {t.members.filter(m=>!m.start).map(m=><button type="button" key={m.key} disabled={!m.edit} onClick={m.edit}>{m.name}</button>)}</p>)}
   </>:view==="Tabla"?<div className="ow-scroll"><table><thead><tr>{["Actividad","Persona","Inicio","Horas",...(finance?["Tarifa/h","Estimado"]:[]),"Estado","Acción"].map(h=><th key={h}>{h}</th>)}</tr></thead>
     <tbody>{groups.flatMap(t=>(t.items.length?t.items:[undefined]).map((m,i)=>{
       const start=m?.start||t.start;
       return <tr key={t.id+"-"+i}>{i===0&&<td rowSpan={Math.max(1,t.items.length)} className="ow-group"><b>{t.title}</b>
        {t.edit&&<button type="button" onClick={t.edit}>Ver actividad</button>}
        {t.add&&<button type="button" onClick={()=>openAssignment(t)}>{m?"Añadir persona":"Asignar persona"}</button>}</td>}<td>{m?<div className="ow-name">{avatar(m.name)}{m.name}</div>:"Sin asignar"}</td><td>{start?<>{shortDate(day(start))}<small>{bogotaTime(start)}</small></>:"—"}</td><td>{m?.mins!=null?hours(m.mins):"—"}</td>
       {finance&&<><td>{m?.rate!=null?money(m.rate):"—"}</td><td>{!m?.declined&&m?.rate&&m.mins?money(m.rate*m.mins/60):"—"}</td></>}
       <td>{m?.live?state(m.live):m?.declined?"Reasignar":!m?"Sin asignar":start?"Con horario":"Sin horario"}</td>
       <td><div className="ow-bar">
         {m?.edit&&<button type="button" onClick={m.edit}>{m.editLabel||"Editar asignación"}</button>}
         {!m?.edit&&"—"}

       </div></td></tr>
     }))}</tbody></table></div>:<>
    <div className="ow-map">
     <div><b className="ow-root"><Icon name="folder"/>Actividades de la orden <span>{tasks.length}</span></b>
     {groups.map((t,i)=><article key={t.id} className={over===t.id||selected?.id===t.id?"ow-current":""}
       onDragOver={e=>{if(t.add&&e.dataTransfer.types.includes(dragType)){e.preventDefault();hover(t.id)}}}
       onDragLeave={e=>{if(!(e.relatedTarget instanceof Node)||!e.currentTarget.contains(e.relatedTarget))hover("")}}
       onDrop={e=>{if(t.add&&e.dataTransfer.types.includes(dragType)){e.preventDefault();assign(t,e.dataTransfer.getData(dragType))}}}>
        <div className="ow-heading"><span aria-label={"Actividad "+(i+1)}>{String(i+1).padStart(2,"0")}</span>
          <div><h4>{t.title}</h4><small>{t.detail}</small></div></div>
        {t.requiredFiles&&<details><summary>Requisitos de entrega</summary><ul>{t.requiredFiles.split("\n").filter(Boolean).map((title,i)=><li key={i}>{title}</li>)}</ul></details>}
        {t.items.map(person)}
        {!t.items.length&&<p className="ow-empty"><Icon name="users"/>Sin equipo asignado</p>}
        <div className="ow-bar">
        {t.add&&<button type="button" aria-pressed={selected?.id===t.id} onClick={()=>{
          openPicker(false);search("");
          if(selected?.id===t.id){focus("");return}
          focus(t.id);searchRef.current?.focus();searchRef.current?.scrollIntoView({block:"nearest"});
        }}><Icon name="person"/>Elegir persona</button>}
        {t.add&&<button type="button" onClick={()=>t.add?.()}>{t.quick?"Horario y pago":t.action||"Asignar"}</button>}
        {t.edit&&<button type="button" onClick={t.edit}>Ver actividad</button>}</div>
     </article>)}</div>
     {tasks.some(t=>t.add)&&<aside><h4><Icon name="users"/>Equipo de la línea</h4>
      <small>{selected?"Selecciona para asignar a «"+selected.title+"»":"Arrastra un nombre a la actividad o pulsa «Elegir persona»."}</small>
      <input ref={searchRef} type="search" aria-label="Buscar por nombre o especialidad" placeholder="Nombre o especialidad" value={query} onChange={e=>search(e.target.value)}/>
      <div>{distinct.map(p=>{
       const work=members.filter(m=>p.user&&m.user===p.user);
       const reason=selected?unavailable(selected,p):p.ready?"":"Sin habilitar";
       return <button type="button" key={p.id} draggable={p.ready} disabled={!p.ready} onDragStart={e=>{e.dataTransfer.setData(dragType,p.id);e.dataTransfer.effectAllowed="copy"}} onDragEnd={()=>hover("")}
        onClick={()=>{if(selected)assign(selected,p.id);else if(tasks.filter(t=>t.add).length===1)assign(tasks.find(t=>t.add)!,p.id);else openAssignment(undefined,p)}}>
        {avatar(p.name)}<span><b>{p.name}</b><small>{[p.skill,finance&&p.rate?money(p.rate)+"/h":""].filter(Boolean).join(" · ")}</small>
        {work.length>0&&<small>En la orden · {work.every(m=>m.mins!=null)?hours(work.reduce((n,m)=>n+Number(m.mins),0)):"Horas por definir"}</small>}
        <small>{reason||(selected&&busy?"Sin cruce en agenda":"")}</small></span></button>
      })}{!distinct.length&&<p>Sin coincidencias</p>}</div></aside>}
    </div></>}
 </section>
}
