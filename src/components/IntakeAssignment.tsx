import {CostWarning,SlotHint} from "./AssignmentHints";
import {materialsOf} from "./ActivityMaterials";
import {fit,habits,learn,patternKey,type WindowEvent} from "../services/assignmentHints";
import {getActualLocalEvents} from "../services/ludicaCalendarService";
import {OrderFocus} from "./OrderFocus";
﻿import {WorkspaceIcon} from "./WorkspaceIcon";
import React,{useState} from "react";
import {AssignmentPay,assignmentPay,moneyCOP,type PayDraft} from "./AssignmentPay";
import {getSupabaseClient} from "../lib/supabase";
import {captureAccountGuard} from "../lib/accountStorage";
import type {TechnicalCommand,TechnicalDirectoryPerson,TechnicalWorkspace,TechnicalPlanningStep} from "../services/technicalWorkflowService";
import type {ArlReceipt} from "./ArlInbox";
import {CoordinateLocationPicker} from "./CoordinateLocationPicker";
import {receiptVisitFields,visitSlot,visitEnd} from "../services/visitSlot";
import type {MapLocation} from "../../supabase/functions/_shared/location";
import {IntakeActivities,orderSites,type PlanMap,type PreparedActivity} from "./IntakeActivities";


type HourEdit={text:string;lastValid?:number};

// The planning API serializes whole minutes as hours with four decimal places.
function shareMinutes(text:string,limit:number):number|null{
  const value=text.trim().replace(",",".");
  const clock=/^(\d{1,5}):([0-5]\d)$/.exec(value);
  if(clock){
    const minutes=Number(clock[1])*60+Number(clock[2]);
    return minutes>0&&minutes<=limit?minutes:null;
  }
  if(!/^(?:\d{1,5}(?:\.\d{1,4})?|\.\d{1,4})$/.test(value))return null;
  const hours=Number(value);
  const minutes=Math.round(hours*60);
  return minutes>0&&minutes<=limit&&Number((minutes/60).toFixed(4))===hours?minutes:null;
}

type Step=Extract<TechnicalCommand,{type:"order"|"planning_batch"}>;
export type LudicMapVisit={
  activity:PreparedActivity; person:TechnicalDirectoryPerson; minutes:number;
  rate:number; travel:number; start:string; end:string; location:MapLocation;
};
type Props={
  row:ArlReceipt;people:TechnicalDirectoryPerson[];busy:boolean;project?:TechnicalWorkspace;
  publishLudic?:(visits:LudicMapVisit[],pending:PreparedActivity[],revision:number)=>Promise<void>;
  submit?:(first:TechnicalCommand,steps:Step[])=>Promise<void>;
};

export function IntakeAssignment({row,people,busy,project,submit,publishLudic}:Props){
  const ludic=row.destination==="ludic";
  const [calendar]=useState(()=>{try{return getActualLocalEvents()}catch{return []}});
  const [active,focus]=useState("");
  const mapId=React.useId();
  const canvas=React.useRef<HTMLDivElement>(null);
  const [scale,setScale]=useState(100);
  function zoom(value:number|"fit"){
    const box=canvas.current;
    const branches=box?.querySelector<HTMLElement>(".ia-limbs");
    if(!box||!branches)return;
    const padding=parseFloat(getComputedStyle(box).paddingLeft)*2;
    const fit=Math.floor(100*(box.clientWidth-padding-2)/(branches.offsetWidth+40));
    const next=Math.min(175,Math.max(25,value==="fit"?Math.min(100,fit):value));
    const anchor=box.querySelector<HTMLElement>(".ia-limb[data-target=true]")??branches;
    const center=()=>anchor.getBoundingClientRect().left+anchor.getBoundingClientRect().width/2;
    const before=center();
    setScale(next);
    requestAnimationFrame(()=>{
      if(box!==canvas.current)return;
      box.scrollLeft=value==="fit"?0:box.scrollLeft+center()-before;
    });
  }
  const [personQuery,filterPeople]=useState("");
  const [over,hover]=useState("");
  const [search,setSearch]=useState("");
  const [visits,schedule]=useState<Record<string,{date:string;time:string;place:MapLocation|null;copied?:boolean}>>({});
  const [partial,adjust]=useState<Record<string,HourEdit>>({});
  const submitting=React.useRef(false);
  const [pay,changePay]=useState<Record<string,PayDraft>>({});
  const [team,choose]=useState<Record<string,string[]>>({});
  const [error,report]=useState("");

  const [sending,wait]=useState(false);
  return <div className="ia-work">
    <IntakeActivities row={row} disabled={busy||sending} renderMap={renderMap}/>
  </div>;

  function renderMap({items,editors,files,problems,locked,blocked,addActivity,persist}:PlanMap){
  const ready=people.filter(p=>p.role==="consultant"&&p.active&&p.facilitatorId&&p.userId);
  const members=(a:PreparedActivity)=>{
    const ids=team[a.id]??[];
    const shares=ids.map(personId=>{
      const id=a.id+":"+personId;
      const edit=partial[id];
      const parsed=edit?shareMinutes(edit.text,a.minutes):null;
      // Keep the previous split while a field is incomplete or out of range.
      const fixed=parsed??(edit?.lastValid!=null&&edit.lastValid<=a.minutes?edit.lastValid:undefined);
      return {id,personId,activityId:a.id,fixed,invalidHours:!!edit&&parsed===null};
    });
    const remaining=Math.max(0,a.minutes-shares.reduce((sum,m)=>sum+(m.fixed??0),0));
    const count=shares.filter(m=>m.fixed===undefined).length;
    let auto=0;
    return shares.map(({fixed,...member})=>({...member,
      minutes:fixed??(Math.floor(remaining/count)+(auto++<remaining%count?1:0))
    }));
  };
  type Member=ReturnType<typeof members>[number];
  const selected=items.flatMap(members);


  const personFor=(m:Member)=>ready.find(p=>p.id===m.personId);
  const used=(a:PreparedActivity)=>members(a).reduce((sum,m)=>sum+m.minutes,0);
  const badPay=selected.some(a=>assignmentPay(pay[a.id],personFor(a)?.hourlyRate).invalid);
  const invalid=selected.some(m=>m.invalidHours||!personFor(m)||!Number.isFinite(m.minutes)||m.minutes<=0)||items.some(a=>used(a)>a.minutes);
  const start=row.starts||project?.core.startDate||(ludic?"0001-01-01":undefined);
  const end=row.ends||project?.core.endDate||(ludic?"9999-12-31":undefined);
  const visitFor=(a:Member)=>{
    const draft=visits[a.id];
    const slot=draft&&visitSlot(draft.date+"T"+draft.time);
    const endTime=slot&&visitEnd(slot.time,a.minutes);
    const place=visits[a.id]?.place;
    if(!slot||!endTime||!place||!start||!end||slot.date<start||slot.date>end)return;
    return {start:slot.date+"T"+slot.time+":00-05:00",end:slot.date+"T"+endTime+":00-05:00",location:place};
  };
  // Una visita por asignación. Los intervalos contiguos sí son compatibles.
  const conflicts=new Set<string>();
  const agenda=selected.flatMap(member=>{
    const visit=visitFor(member);
    return visit?[{...visit,member}]:[];
  }).sort((a,b)=>a.start.localeCompare(b.start));
  const lastByPerson=new Map<string,typeof agenda[number]>();
  for(const entry of agenda){
    const previous=lastByPerson.get(entry.member.personId);
    if(previous&&entry.start<previous.end){
      conflicts.add(previous.member.id);
      conflicts.add(entry.member.id);
    }
    if(!previous||entry.end>previous.end)lastByPerson.set(entry.member.personId,entry);
  }
  function shareVisit(source:Member,others:Member[]){
    if(locked||!visitFor(source))return;
    schedule(prev=>{
      const next={...prev};
      for(const other of others){
        if(other.activityId===source.activityId&&(!prev[other.id]||(ludic&&!prev[other.id].place))){
          next[other.id]={...prev[source.id],copied:true};
        }
      }
      return next;
    });
  }
  const incomplete=selected.some(a=>(ludic||visits[a.id])&&!visitFor(a));
  const missing=!start||!end||!row.service||!row.company||(!ludic&&!row.issuer)||(!ludic&&!row.minutes)||items.some(a=>!a.minutes);
  const unavailable=!!row.project_id&&(!project||project.core.id!==row.project_id||project.state==="closed");
  async function assign(){
    if(submitting.current||blocked||conflicts.size>0||incomplete||invalid||badPay||!items||!start||!end||!selected.length||busy||sending||missing||unavailable)return;
    const guard=captureAccountGuard();
    submitting.current=true;
    wait(true);report("");
    try{
      const db=getSupabaseClient();
      if(!db)throw Error("Conecta SIGGY para asignar.");
      const revision=await persist();
      guard();
      if(revision===undefined)return;
      if(ludic){
        if(!publishLudic)throw Error("Abre esta orden desde Lúdica.");
        const entries=agenda.map(({member,...visit})=>{
          const person=personFor(member)!;
          const cost=assignmentPay(pay[member.id],person.hourlyRate);
          if(!cost.rate||!Number.isInteger(cost.rate))throw Error("Revisa la tarifa por hora de "+person.name+".");
          return {...visit,activity:items.find(a=>a.id===member.activityId)!,person,
            minutes:member.minutes,rate:cost.rate,travel:cost.travel??0};
        });
        const pending=items.filter(a=>used(a)<a.minutes).map(a=>({...a,minutes:a.minutes-used(a)}));
        await publishLudic(entries,pending,revision);
      }else{
      if(!submit)throw Error("Abre esta orden desde Técnica.");
      const {data,error}=await db.from("arl_intake").select("edit_version,needs_review,order_id,project_id,technical_intake_activities(revision)").eq("id",row.id).single();
      guard();
      if(error)throw Error(error.message);
      const plan=Array.isArray(data.technical_intake_activities)?data.technical_intake_activities[0]:data.technical_intake_activities;
      if((plan?.revision??0)!==revision||data.edit_version!==row.edit_version||data.needs_review||data.order_id||data.project_id!==row.project_id)
        throw Error("La orden cambió. Actualiza la bandeja antes de asignar.");
      const first:TechnicalCommand={type:"create",core:{
        id:row.project_key,title:row.service,company:row.company,companyNit:row.nit||"",contactEmail:row.details.email||"",
        kind:"single",origin:row.details.origin==="direct"?"provisional":"arl",arl:row.details.origin==="direct"?"":row.issuer,
        quoteId:null,quoteReference:"",directorId:"",startDate:start,endDate:end,scope:row.instructions||row.service
      }};
      const order:Step={type:"order",item:{
        id:row.id,reference:row.reference,arl:row.issuer,contact:row.contact||"",serviceType:row.service,notes:row.instructions||"",
        startDate:start,endDate:end,authorizedHours:row.minutes==null?null:+(row.minutes/60).toFixed(4),
        authorizedHourlyValue:["Colmena","SURA"].includes(row.issuer)&&/^\d+$/.test(row.details.rate||"")?Number(row.details.rate):null,
        paymentCeiling:null,level:"",status:"active",reason:""
      }};
      const steps:TechnicalPlanningStep[]=[];
      for(const a of items){
        const visit=members(a).map(visitFor).find(Boolean);
        const hours=+(a.minutes/60).toFixed(4);
        steps.push({type:"activity",item:{id:a.id,orderId:row.id,parentId:null,title:a.title,description:a.description,
          requiredFiles:a.requiredFiles??"",deliverables:"",month:(visit?.start||start).slice(0,7),dueDate:end,plannedHours:hours,
          requirement:"",finding:"",action:"",hourType:"operational",billable:true,status:"planned",reason:""}});
        for(const member of members(a)){
        const visit=visitFor(member);
        const person=personFor(member);
        if(!person?.facilitatorId||!person.userId)throw Error("Elige una persona activa con cuenta vinculada.");
        const cost=assignmentPay(pay[member.id],person.hourlyRate);
        steps.push({type:"assignment",item:{id:crypto.randomUUID(),activityId:a.id,facilitatorId:person.facilitatorId,
          personName:person.name,userId:person.userId,hours:+(member.minutes/60).toFixed(4),hourlyPay:cost.rate,travelEstimate:cost.travel,
          start:visit?.start||"",end:visit?.end||"",location:visit?.location??null,notes:row.address||"",
          status:"planned",reason:"",documentDueDate:end}});
        }
      }
      const batches:Step[]=[];
      while(steps.length)batches.push({type:"planning_batch",steps:steps.splice(0,40)});
      await submit(project?order:first,project?batches:[order,...batches]);
      }
      try{
        guard();
        for(const a of items){
          const workers=members(a).map(m=>personFor(m)?.userId||"").filter(Boolean);
          if(workers.length)learn({id:row.id+":"+a.id,key:patternKey(ludic?"A":"B",row.issuer,a.title),
            workers,docs:(a.requiredFiles??"").split("\n"),materials:materialsOf(a.description).materials});
        }
      }catch{/* The assignment is already committed. */}
    }catch(e){report(e instanceof Error?e.message:"No se pudo asignar.")}
    finally{submitting.current=false;wait(false)}
  }
  const normalize=(value:string)=>value.normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase();
  const terms=normalize(search.trim()).split(/\s+/);
  const matches=items.filter(a=>terms.every(t=>normalize(a.title).includes(t)));
  const target=items.find(a=>a.id===active&&(matches.includes(a)||team[a.id]?.length||problems[items.indexOf(a)]))??matches[0];
  const planned:WindowEvent[]=agenda.map(v=>({assigned_worker_id:personFor(v.member)?.userId,
    status:"scheduled",start_time:v.start,end_time:v.end,activity_location:v.location}));
  const regular=target?habits(patternKey(ludic?"A":"B",row.issuer,target.title)).workers:[];
  const sample=target&&members(target).map(m=>visits[m.id]).find(Boolean);
  const intended=sample??receiptVisitFields(row);
  const calendarWithDrafts=[...calendar,...planned];
  const scores=new Map(ready.map(p=>[p.id,fit(calendarWithDrafts,p.userId!,p.specialty||"",target?.title||"",
    regular,intended.date,intended.time,target?Math.floor(target.minutes/((team[target.id]?.length||0)+1)):0,sample?.place)]));
  const available=ready.filter(p=>normalize([p.name,p.specialty].join(" ")).includes(normalize(personQuery.trim()))).sort((a,b)=>scores.get(b.id)!.score-scores.get(a.id)!.score);
  const assigned=selected.reduce((n,a)=>n+a.minutes,0);
  const fmt=(n:number)=>n%60?[Math.floor(n/60)||null,n>=60?"h":null,n%60,"min"].filter(Boolean).join(" "):n/60+" h";
  const scheduled=agenda.length;
  const overview=[...agenda.map(v=>v.member),...selected.filter(m=>!visitFor(m))];
  const fees=selected.map(m=>({...assignmentPay(pay[m.id],personFor(m)?.hourlyRate),minutes:m.minutes}));
  const estimate=fees.reduce((sum,m)=>sum+Math.round((m.rate??0)*m.minutes/60)+(m.travel??0),0);
  const vacant=items.filter(a=>!team[a.id]?.length);
  const pendingMinutes=(row.minutes??0)-assigned;
  const travel=selected.some(m=>assignmentPay(pay[m.id],personFor(m)?.hourlyRate).travel);
  const drag="application/x-siggy-person";
  function connect(id:string,person:string){
    hover("");
    if(locked||(person&&!ready.some(p=>p.id===person)))return;
    if(!person||team[id]?.includes(person))return;
    if(ludic)schedule(prev=>({...prev,[id+":"+person]:{...receiptVisitFields(row),place:null}}));
    focus(id);choose(prev=>({...prev,[id]:[...(prev[id]??[]),person]}));report("");
  }
  function remove(m:Member){
    choose({...team,[m.activityId]:team[m.activityId].filter(id=>id!==m.personId)});
    const times={...partial},dates={...visits},rates={...pay};
    delete times[m.id];delete dates[m.id];delete rates[m.id];
    adjust(times);schedule(dates);changePay(rates);report("");
  }
  const visible=items.filter((a,i)=>items.length<=3||matches.includes(a)||team[a.id]?.length||problems[i]);
  return <div className="intake-assign ia-map" data-assignment={selected.length||undefined} aria-busy={sending}>
    {!!selected.length&&<details className="ia-overview">
      <summary>Agenda prevista · {scheduled} de {selected.length} con horario
        {!invalid&&!badPay&&<b>{fees.some(m=>m.rate==null)?"Estimado parcial":"Total estimado"} · {moneyCOP(estimate)}</b>}
      </summary>
      <div>{overview.map(m=>{
        const visit=visitFor(m);
        const activity=items.find(a=>a.id===m.activityId)!;
        return <button type="button" key={m.id} data-conflict={conflicts.has(m.id)} onClick={()=>{
          const card=document.getElementById(mapId+m.id);
          card?.focus({preventScroll:true});
          card?.scrollIntoView({block:"center",inline:"center"});
        }}>
          <strong>{conflicts.has(m.id)?"Cruce · ":""}{visit?visits[m.id].date.split("-").reverse().join("/")+" · "+visits[m.id].time+" – "+visit.end.slice(11,16):visits[m.id]?"Completar visita":"Sin horario"}</strong>
          <span>{personFor(m)?.name} · {fmt(m.minutes)}</span>
          <span>{activity.title}</span>
        </button>
      })}</div>
    </details>}
    <div className="ia-network">
    <div className="ia-stage">
    <div className="ia-zoom" role="group" aria-label="Escala del mapa">
      <button type="button" aria-label="Alejar mapa" disabled={scale<=25} onClick={()=>zoom(scale-10)}>−</button>
      <button type="button" title="Restablecer al 100 %" aria-label={"Escala "+scale+" %. Restablecer al 100 %"} onClick={()=>zoom(100)}>{scale} %</button>
      <button type="button" aria-label="Acercar mapa" disabled={scale>=175} onClick={()=>zoom(scale+10)}>+</button>
      <button type="button" title="Ajustar al ancho disponible" onClick={()=>zoom("fit")}>Ajustar</button>
    </div>
    <div className="ia-canvas" ref={canvas}>
    {(items.length>3||search)&&<input type="search" placeholder="Buscar actividad o sede" aria-label="Buscar actividad o sede" value={search} onChange={e=>setSearch(e.target.value)}/>}
    {search.trim()&&<small role="status">{visible.length} de {items.length} actividades · Las seleccionadas siguen visibles</small>}
    <div className="ia-tree" style={{zoom:scale/100} as React.CSSProperties}>
      <OrderFocus className="ia-origin" source={row.issuer} reference={row.reference} company={row.company}
        service={row.service} status={selected.some(m=>m.invalidHours)?"Revisa las horas":(assigned?fmt(assigned)+" por confirmar":"Sin asignar")+(pendingMinutes>0?" · Faltan "+fmt(pendingMinutes):"")}>
        {!!row.transport&&<small>Transporte · {moneyCOP(row.transport)}</small>}
      </OrderFocus>
      <div className="ia-limbs">
    {visible.map((a,i)=>{
      const group=members(a);
      const unscheduled=group.filter(member=>!visits[member.id]||(ludic&&!visits[member.id].place));
      const offset=(visible.length-1)/2-i;
      const index=items.indexOf(a);
      return <div className="ia-limb" key={a.id} onFocus={()=>focus(a.id)}
      data-target={over?over===a.id:target===a}
      onDragOver={e=>{if(e.dataTransfer.types.includes(drag)){e.preventDefault();hover(a.id)}}}
      onDragLeave={e=>{if(!(e.relatedTarget instanceof Node)||!e.currentTarget.contains(e.relatedTarget))hover("")}}
      onDrop={e=>{if(e.dataTransfer.types.includes(drag)){e.preventDefault();connect(a.id,e.dataTransfer.getData(drag))}}}>
      <svg className="ia-curve" aria-hidden="true" viewBox="0 0 100 50" preserveAspectRatio="none"
        style={{left:(50+Math.min(offset,0)*100)+"%",width:offset?Math.abs(offset)*100+"%":4}}>
        <path vectorEffect="non-scaling-stroke" d={offset>0?"M100 0 C100 32 0 16 0 50":offset<0?"M0 0 C0 32 100 16 100 50":"M0 0 V50"}/>
      </svg>
      <div className="ia-person-row">
      <button type="button" className="ia-node" aria-pressed={target===a} onClick={()=>{setSearch("");focus(a.id)}}>
        <small>Actividad {index+1} <b>{fmt(a.minutes)}</b></small>
        <strong>{a.title.startsWith(row.service+" · ")?a.title.slice(row.service.length+3):a.title||"Nueva actividad"}</strong>
      </button>
      <details className="ia-edit" onToggle={e=>{if(e.currentTarget.open)focus(a.id)}}>
        <summary>{problems[index]?"Completar actividad":"Editar actividad"}</summary>
        {editors[index]}
      </details>
      {files[index]}
      <button type="button" className="ia-add-branch" disabled={locked}
        aria-label={"Crear otra actividad después de la actividad "+(index+1)} title="Crear otra actividad"
        onClick={()=>{setSearch("");addActivity(a.id)}}>
        <svg aria-hidden="true" width="20" height="20" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round"><path d="M4 10h12M10 4v12"/></svg>
      </button>
      </div>
      <div className="ia-recipient" data-filled={group.length>0}>
      {group.length>0&&<div className="ia-split-title"><WorkspaceIcon name="users"/>{group.length===1?"1 persona":group.length+" personas"}
        <strong>{group.some(m=>m.invalidHours)?"Revisar horas":a.minutes===used(a)?"Completo":a.minutes>used(a)?fmt(a.minutes-used(a))+" libres":"Exceso"}</strong></div>}
      <select aria-label={"Agregar facilitador a "+a.title} disabled={locked} value="" onFocus={()=>focus(a.id)} onChange={e=>connect(a.id,e.target.value)}>
        <option value="">+ Añadir facilitador</option>
        {ready.filter(p=>!team[a.id]?.includes(p.id)).map(p=><option key={p.id} value={p.id}>{p.name}{p.specialty?" · "+p.specialty:""}</option>)}
      </select>
      {!!group.length&&<div className="ia-split">
        <span>{fmt(used(a))} de {fmt(a.minutes)}</span>
        <button type="button" disabled={locked} onClick={()=>{
          const next={...partial};group.forEach(m=>delete next[m.id]);adjust(next);
        }}>Repartir por igual</button>
      </div>}
      {used(a)>a.minutes&&<small role="alert">Sobran {fmt(used(a)-a.minutes)}. Ajusta las horas.</small>}
      <div className="ia-people-grid">
      {group.map(m=>{
        const person=personFor(m);
        const cost=assignmentPay(pay[m.id],person?.hourlyRate);
        const visit=visitFor(m);
        return <div className="ia-member" key={m.id} id={mapId+m.id} tabIndex={-1}>
        <div className="ia-who"><span>{person?.name.charAt(0)}</span><strong>{person?.name||"Cuenta no disponible"}</strong>
          <button type="button" aria-label={"Quitar a "+person?.name} disabled={locked} onClick={()=>remove(m)}>×</button>
        </div>
        <label className="ia-share">Horas asignadas
          <input aria-label={"Horas de "+person?.name} type="text" inputMode="decimal" disabled={locked}
            aria-invalid={m.invalidHours||m.minutes<=0} aria-describedby={mapId+m.id+"-duration"}
            value={partial[m.id]?.text??+(m.minutes/60).toFixed(4)} onChange={e=>{
              const text=e.target.value;
              const minutes=shareMinutes(text,a.minutes);
              adjust(prev=>({...prev,[m.id]:{text,lastValid:minutes??prev[m.id]?.lastValid}}));
            }}/>
        </label>
        <small id={mapId+m.id+"-duration"} role={m.invalidHours||m.minutes<=0?"alert":undefined}>
          {m.invalidHours?"Usa minutos completos, hasta "+fmt(a.minutes)+". Ejemplo: 1,5 o 1:30.":m.minutes<=0?"Asigna horas o reparte por igual.":fmt(m.minutes)}
        </small>
        {person&&<details className="ia-fees">
        <summary><WorkspaceIcon name="cost"/>Pago y transporte
          <b>{cost.invalid?"Revisar pago":cost.rate==null?"Tarifa pendiente":moneyCOP(Math.round(cost.rate*m.minutes/60)+(cost.travel??0))}</b>
        </summary>
      {personFor(m)&&<AssignmentPay minutes={m.minutes} base={personFor(m)?.hourlyRate} value={pay[m.id]}
        place={visits[m.id]?.place} address={row.address} name={personFor(m)!.name} disabled={locked}
        onChange={v=>changePay({...pay,[m.id]:v})}/>}
      </details>}
      {personFor(m)&&<div className="ia-schedule">
        {!ludic&&<button type="button" disabled={locked} aria-expanded={!!visits[m.id]} onClick={()=>{
          const next={...visits};
          if(next[m.id])delete next[m.id];
          else next[m.id]={...receiptVisitFields(row),place:null};
          schedule(next);
        }}>{visits[m.id]?"Agendar después":"+ Añadir al calendario"}</button>}
        {visits[m.id]&&<details className="ia-visit-editor" open={!visits[m.id].copied||!visit}>
          <summary><WorkspaceIcon name="calendar"/>{visit?
            visits[m.id].date.split("-").reverse().join("/")+" · "+visits[m.id].time+" – "+visit.end.slice(11,16)
            :"Completar horario y lugar"}</summary>
          <label>Fecha de visita
            <input type="date" disabled={locked} min={start||undefined} max={end||undefined} value={visits[m.id].date}
              onChange={e=>schedule({...visits,[m.id]:{...visits[m.id],date:e.target.value}})}/>
          </label>
          {!visits[m.id].date&&row.starts&&row.ends&&start&&end&&start!==end&&<>
            <small>Vigencia del {start.split("-").reverse().join("/")} al {end.split("-").reverse().join("/")}.</small>
            {row.issuer!=="SURA"&&row.starts===start&&<button type="button" disabled={locked}
              onClick={()=>schedule({...visits,[m.id]:{...visits[m.id],date:start}})}>
              Usar inicio de vigencia
            </button>}
          </>}
          <label>Hora de inicio · Cartagena
            <input type="time" disabled={locked} value={visits[m.id].time}
              onChange={e=>schedule({...visits,[m.id]:{...visits[m.id],time:e.target.value}})}/>
          </label>
          {person?.userId&&<SlotHint day={visits[m.id].date} time={visits[m.id].time} minutes={m.minutes}
            workers={[person.userId]} rows={[...calendar,...planned.filter((_,i)=>agenda[i].member.id!==m.id)]}
            location={visits[m.id].place} disabled={locked}
            apply={time=>schedule({...visits,[m.id]:{...visits[m.id],time}})}/>}
          {row.address&&<small>{row.address}</small>}
          <CoordinateLocationPicker focusCartagena
            suggestedAddress={orderSites(row).find(site=>a.title===row.service+" · "+site.name)?.name||row.address}
            value={visits[m.id].place} disabled={locked}
            onChange={place=>schedule(prev=>({...prev,[m.id]:{...prev[m.id],place}}))}/>
          <small>{!visits[m.id].date?"Elige el día de la visita.":!visits[m.id].time?"Indica la hora de inicio.":
            !visitEnd(visits[m.id].time,m.minutes)?"Ajusta las horas para terminar el mismo día.":
            !visits[m.id].place?"Selecciona el punto en el mapa.":visitFor(m)?"Fin · "+visitFor(m)!.end.slice(11,16):"Elige una fecha dentro de la vigencia."}</small>
        </details>}
        {conflicts.has(m.id)&&<small role="alert">Esta persona ya tiene otra actividad de la orden en ese horario.</small>}
        {visit&&unscheduled.length>0&&<button className="ia-copy-visit" type="button" disabled={locked}
          onClick={()=>shareVisit(m,unscheduled)}>
          <WorkspaceIcon name="users"/>Usar inicio y lugar para {unscheduled.length===1?"la persona sin horario":unscheduled.length+" personas sin horario"}
        </button>}
      </div>}
      </div>})}
      </div>
      </div>
    </div>})}
      </div>
    </div>
    </div>
    </div>
    <aside className="ia-team">
      <strong><WorkspaceIcon name="users"/>Facilitadores<span>{ready.length}</span></strong>
      {target&&!!team[target.id]?.length&&!!vacant.length&&<button type="button" disabled={locked}
        onClick={()=>{
          for(const a of vacant)for(const id of team[target.id])connect(a.id,id);
        }}>
        Copiar equipo de actividad {items.indexOf(target)+1} a {vacant.length===1?"1 actividad sin equipo":vacant.length+" actividades sin equipo"}
      </button>}
      <small>Arrastra un nombre{target?" o pulsa para añadirlo a la actividad "+(items.indexOf(target)+1):""}.</small>
      <input type="search" aria-label="Buscar facilitador" placeholder="Nombre o especialidad" value={personQuery} onChange={e=>filterPeople(e.target.value)}/>
      <div>{available.map(p=><button type="button" className="ia-person" data-chosen={!!target&&team[target.id]?.includes(p.id)} key={p.id} draggable={!locked}
        disabled={!target||locked} onClick={()=>target&&connect(target.id,p.id)}
        onDragStart={e=>{e.dataTransfer.setData(drag,p.id);e.dataTransfer.effectAllowed="copy"}} onDragEnd={()=>hover("")}>
        <span aria-hidden="true">{p.name.trim().split(/\s+/).slice(0,2).map(n=>n.charAt(0)).join("")}</span><span>{p.name}<small>{[target&&team[target.id]?.includes(p.id)?"":scores.get(p.id)?.label,p.specialty,p.hourlyRate!=null?moneyCOP(p.hourlyRate)+"/h":""].filter(Boolean).join(" · ")}</small></span>
        {target&&team[target.id]?.includes(p.id)&&<b aria-label="En esta actividad">✓</b>}
      </button>)}</div>
      {ready.length>0&&!available.length&&<small>Sin coincidencias</small>}
    </aside>
    </div>
    {selected.length>0&&!invalid&&<div role="status" className="ia-result">
      <WorkspaceIcon name="calendar"/>{scheduled} para agendar · {selected.filter(m=>!visits[m.id]).length} sin horario
      {incomplete&&" · Completa las visitas abiertas"}
      {pendingMinutes>0&&" · "+fmt(pendingMinutes)+" pendientes"}
    </div>}
    {!!fees.length&&!badPay&&!invalid&&<CostWarning total={estimate} travel={fees.reduce((n,f)=>n+(f.travel??0),0)}
      budget={row.budget} allowance={row.transport}/>}
    {!!conflicts.size&&<span role="alert">Hay horarios que se cruzan. Revisa las asignaciones señaladas.</span>}
    {badPay&&<span role="alert">Revisa los valores en Pago y transporte.</span>}
    {invalid&&<span role="alert">Revisa las horas de cada persona y el total de la actividad.</span>}
    {!!travel&&<small>El transporte requiere autorización.</small>}
    {!ready.length&&<p role="status">No hay facilitadores habilitados para esta línea con cuenta vinculada.</p>}
    {missing&&<p role="alert">{ludic?"Revisa la empresa, la actividad y sus horas.":"Completa la vigencia, empresas, servicio y horas de la orden para asignar."}</p>}
    {unavailable&&!busy&&<p role="alert">Revisa que el servicio esté abierto y sincronizado.</p>}
    {error&&<p role="alert">{error}</p>}
    <button className="action-btn-primary ia-confirm" type="button" disabled={blocked||busy||sending||missing||unavailable||conflicts.size>0||incomplete||invalid||badPay||!selected.length} onClick={()=>void assign()}>
      {sending?"Asignando…":selected.some(a=>visitFor(a))?"Asignar y agendar":selected.length?"Confirmar asignación":"Asignar"}
    </button>
  </div>
  }
}
