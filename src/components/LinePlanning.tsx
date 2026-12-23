import React, {useEffect,useState} from "react";
import {captureAccountGuard} from "../lib/accountStorage";
import {getSupabaseClient} from "../lib/supabase";
import type {FacilitadorConPila} from "../types/enterprise";
import {planAlerts,shareTravel} from "../services/operationalLinks";
import {TeamSplit} from "./TeamSplit";
import {LinePrices,type LinePrice} from "./LinePrices";
import {assignPerson,hoursFromMinutes,perPersonMinutes,initialPlan,resource,planSummary,lineTotal,type PlanSource,type PlanRow,type Kind} from "../services/linePlanning";
import "../styles/pilot.css";

const money = new Intl.NumberFormat("es-CO",{style:"currency",currency:"COP",minimumFractionDigits:0,maximumFractionDigits:2}).format;
const kinds:Record<Kind,string>={personal:"Personal por hora",transporte:"Transporte",hospedaje:"Hospedaje",material:"Insumo",otro:"Otro concepto"};
const hours=(minutes:number)=>Math.floor(minutes/60)+" h "+minutes%60+" min";
export function LinePlanning({technical=false,people,onAgenda}:{technical?:boolean;people:FacilitadorConPila[];onAgenda?:(code:string)=>void}) {
  const [sources,setSources]=useState<PlanSource[]>([]);
  const [id,select]=useState("");
  const [rows,setRows]=useState<PlanRow[]>([]);
  const [dirty,mark]=useState(false);
  const [busy,wait]=useState(false);
  const [notice,say]=useState("");
  const q=sources.find(s=>s.id===id);
  const summary=planSummary(rows);
  const [preferred,setPreferred]=useState<LinePrice>();
  const activePeople=people.filter(p=>p.activo!==false&&(!p.linea_operativa||p.linea_operativa==="MIXTA"||
    p.linea_operativa===(technical?"TECNICA_HIGIENE":"LUDICA_VIVENCIAL")));
  const team=rows.map((row,index)=>({row,index})).filter(({row})=>row.kind==="personal");
  const pendingSlots=team.reduce((n,{row})=>n+(row.person?0:(row.slots||1)),0);
  const assignedCount=new Set(team.map(({row})=>row.person).filter(Boolean)).size;
  function setPerson(index:number,id:string){
    const f=activePeople.find(p=>p.id===id);
    try{update(assignPerson(rows,index,id,f?.tarifa_hora||preferred?.amount));}
    catch(e){say(e instanceof Error?e.message:"No se pudo asignar.");}
  }
  function addStaff(price?:LinePrice){
    const minutes=q?.duration||0;
    update([...rows,{...resource("personal"),label:price?.label||"Facilitación",quantity:hoursFromMinutes(minutes),cost:price?.amount??preferred?.amount??0}]);
  }
  function open(s:PlanSource|undefined){
    select(s?.id??"");setRows(s?initialPlan(s):[]);mark(false);say("");
  }
  const discard=()=>!dirty||window.confirm("¿Descartar los cambios sin guardar?");
  async function refresh(){
    if(!discard())return;
    wait(true);
    try{
      const client=getSupabaseClient();
      if(!client)throw new Error();
      const guard=captureAccountGuard();
      const {data,error}=await client.rpc("line_plan_list",{p_line:technical?"TECNICA_HIGIENE":"LUDICA_VIVENCIAL"});
      guard();
      if(error)throw error;
      const list:PlanSource[]=data??[];
      setSources(list);open(list.find(s=>s.id===id)??list[0]);
    }catch{say("No se pudo consultar la planificación. Comprueba la conexión e inténtalo de nuevo.");}
    finally{wait(false);}
  }
  useEffect(()=>{void refresh();},[technical]);
  useEffect(()=>{
    if(!dirty)return;
    const warn=(e:BeforeUnloadEvent)=>{e.preventDefault();e.returnValue=true;};
    const leave=(event:Event)=>{
      if(busy){say("Espera a que termine el guardado.");event.preventDefault();}
      else if(!discard())event.preventDefault();
    };
    window.addEventListener("beforeunload",warn);
    window.addEventListener("siggy:leave-line-plan",leave);
    return ()=>{
      window.removeEventListener("beforeunload",warn);
      window.removeEventListener("siggy:leave-line-plan",leave);
    };
  },[dirty,busy]);
  function update(next:PlanRow[]){setRows(next);mark(true);say("");}
  async function save(){
    if(!q||busy)return;
    if(rows.some(r=>r.kind==="personal"&&perPersonMinutes(r)<1)){say("Revisa los minutos del equipo.");return;}
    wait(true);
    try{
      const client=getSupabaseClient();
      if(!client)throw new Error("No hay conexión.");
      const guard=captureAccountGuard();
      const {data,error}=await client.rpc("save_line_plan",{p_id:q.id,p_revision:q.revision,p_items:rows});
      guard();
      if(error){say(error.message);return;}
      setSources(sources.map(s=>s.id===id?{...s,items:rows,revision:data}:s));mark(false);say("Plan guardado · versión "+data);
    }catch{say("No se confirmó el guardado. Conserva los cambios y vuelve a intentar.");}
    finally{wait(false);}
  }
  return <section className="line-plan">
    <div className="plan-bar"><h3>Recursos y gastos · {technical?"Técnica":"Lúdica"}</h3>
      <select className="input-clean" disabled={busy||!sources.length} aria-label="Cotización aceptada" value={id} onChange={e=>{if(discard())open(sources.find(s=>s.id===e.target.value));}}>
        {sources.map(s=><option key={s.id} value={s.id}>{s.code} · {s.company} · {s.title}</option>)}</select>
      <button type="button" className="action-btn-outline" disabled={busy} onClick={refresh}>Actualizar</button></div>
    {!q&&!notice&&<p>{busy?"Consultando…":"Aquí aparecerán las cotizaciones aceptadas de esta línea."}</p>}
    <LinePrices company={q?.company} agreement={q?.provider||""} technical={technical} onDefault={setPreferred} disabled={busy} canAdd={!!q}
      onAdd={p=>p.kind==="personal"?addStaff(p):update([...rows,{...resource(p.kind),label:p.label,cost:p.amount}])}/>
    {q&&<>
      <div className="plan-summary">{Object.entries({
        "Recurso de la cotización":money(q.budget),"Planificado":money(summary.planned),
        "Disponible":money(q.budget-summary.exposure),"Horas de equipo":hours(summary.minutes)+(q.minutes!=null?" / "+hours(q.minutes):" · sin límite cotizado"),
        "Pagado":money(summary.paid),"Devuelto por ARL":money(summary.returned),"Gasto neto":money(summary.net),"Por recuperar":money(summary.pending)
      }).map(([label,value])=><div key={label}>{label}<strong>{value}</strong></div>)}</div>
      <p>Duración del servicio {q.duration?hours(q.duration):"por definir"} · Personal {money(q.fees)} · Transporte {money(q.travel)} · Insumos y otros {money(q.supplies)}</p>
      {q.provider&&<p>{q.provider} · Cobertura prevista de transporte {q.coverage?.transport!=null?money(q.coverage.transport):"sin informar"} · Hospedaje {q.coverage?.lodging!=null?money(q.coverage.lodging):"sin informar"}</p>}
      <p>Pagos de transporte {money(summary.transport)} · Hospedaje {money(summary.lodging)} · Sin legalizar {money(summary.unreported)}</p>
      {Math.max(summary.planned,summary.exposure)>q.budget&&<p role="alert">Superas el recurso operativo. Revisa los gastos o solicita una nueva versión de la cotización.</p>}
      {technical&&<p>Este cuadro registra gastos y devoluciones. Para repartir horas y asignar consultores, abre el proyecto y entra en Actividades y cronograma. El presupuesto autorizado se controla en el 009.</p>}
      {!technical&&<section className="plan-team">
        <div className="plan-bar"><h3>Facilitadores · {assignedCount} asignados{pendingSlots?" · "+pendingSlots+" pendientes":""}</h3>
          <button type="button" className="action-btn-outline" disabled={busy} onClick={()=>addStaff()}>+ Facilitador</button></div>
        {planAlerts(rows,q).map(text=><p key={text} role="alert">{text}</p>)}
        {rows.map((r,i)=>r.kind==="transporte"&&!r.person&&assignedCount>0&&shareTravel(rows,i)!==rows&&
          <button type="button" className="action-btn-outline" key={i} disabled={busy} onClick={()=>{
            const next=shareTravel(rows,i);
            if(confirm("¿Dividir "+money(lineTotal(r))+" entre "+assignedCount+" personas? Revisa cada parte antes de guardar."))update(next);
          }}>Repartir {r.label||"transporte"} · {money(lineTotal(r))}</button>)}
        {team.some(({row})=>!row.cost)&&<p role="alert">Hay tarifas por definir. El costo previsto del equipo está incompleto.</p>}
        {pendingSlots>0&&<p>Elige a cada persona. Las plazas restantes se conservan con sus horas y tarifa.</p>}
        {team.filter(({row:r})=>!r.person&&!r.paid&&!r.returned&&!r.settled&&!r.reference.trim()&&perPersonMinutes(r)>0).map(({row:r,index})=>
          <TeamSplit key={q.id+"-"+index+"-"+r.label+"-"+r.quantity+"-"+r.cost} people={activePeople.map(p=>({id:p.id,name:p.nombre_completo,rate:p.tarifa_hora}))}
            minutes={perPersonMinutes(r)*(r.slots||1)} task={r.label} defaultRate={r.cost||preferred?.amount}
            budget={q.budget-summary.exposure+lineTotal(r)} busy={busy} apply={async shares=>{
              const changed=[...rows];
              changed.splice(index,1,...shares.map(s=>({...r,person:s.id,slots:1,quantity:hoursFromMinutes(s.minutes),cost:s.rate!,label:s.task})));
              update(changed);return true;
            }}/>)}
        {team.map(({row,index})=>{
          const f=activePeople.find(p=>p.id===row.person);
          const patch=(change:Partial<PlanRow>)=>update(rows.map((r,i)=>i===index?{...r,...change}:r));
          return <div className="plan-team-actions" key={index}>
            <label>{(row.slots||1)>1?row.slots+" plazas · elegir una":"Facilitador"}
              <select className="input-clean" value={row.person} disabled={busy} onChange={e=>setPerson(index,e.target.value)}>
                <option value="">Sin asignar</option>{activePeople.map(p=><option key={p.id} value={p.id}>{p.nombre_completo}</option>)}
              </select>
            </label>
            <label>Tarea<input className="input-clean" maxLength={250} value={row.label} disabled={busy} onChange={e=>patch({label:e.target.value})}/></label>
            <label>Minutos por persona<input type="number" className="input-clean" min={1} step={1} disabled={busy}
              value={perPersonMinutes(row)||""} onChange={e=>patch({quantity:hoursFromMinutes(Math.max(0,Math.round(Number(e.target.value)))*(row.slots||1))})}/></label>
            <label>Tarifa por hora (COP)<input type="number" className="input-clean" min={0} step="0.01" disabled={busy}
              value={row.cost||""} onChange={e=>patch({cost:Number(e.target.value)})}/></label>
            <strong>{hours(perPersonMinutes(row))} c/u · {money(lineTotal(row))}</strong>
            {f&&(!f.user_id||!f.verificado_por_operaciones||f.bloqueado_para_servicio)&&<small>Revisa cuenta y PILA antes de agendar.</small>}
          </div>;
        })}
        {team.length>0&&<div className="plan-bar"><small>La agenda propone como principal a la primera persona habilitada y al resto como apoyo.</small>
          <button className="action-btn-primary" type="submit" form="save-ludic-plan" disabled={busy}>Guardar equipo y plan</button></div>}
      </section>}
      {q.minutes!=null&&summary.minutes>q.minutes&&<p role="alert">Exceso de horas del equipo · {hours(summary.minutes-q.minutes)}</p>}
      <p>El disponible reserva el mayor valor entre lo previsto y lo pagado por fila. Solo se suma lo devuelto. Este plan no modifica la cotización ni genera pagos. Confirma las asignaciones en {technical?"el proyecto técnico":"la agenda"}.</p>
      <form id={technical?"save-technical-plan":"save-ludic-plan"} onSubmit={e=>{e.preventDefault();void save();}}><fieldset disabled={busy}>
        <div className="plan-table"><table><thead><tr>{["Recurso y tarea","Responsable","Minutos o unidades","Valor por hora o unidad","Previsto","Pagado",...(q.provider?["Reconocido ARL","Devuelto"]:[]),"Soporte o referencia","Legalizado",""].map(t=><th key={t}>{t}</th>)}</tr></thead>
        <tbody>{rows.map((row,i)=>{
          const patch=(fields:Partial<PlanRow>)=>update(rows.map((r,j)=>i===j?{...r,...fields}:r));
          const travel=row.kind==="transporte"||row.kind==="hospedaje";
          const num=(k:"quantity"|"cost"|"paid"|"recognized"|"returned",title:string)=>
            <input type="number" aria-label={title+" fila "+(i+1)} required={k==="quantity"} min={k==="quantity"?0.0001:0}
              step={k==="quantity"?0.0001:0.01} max={k==="returned"?Math.min(row.paid,row.recognized):9999999999}
              value={row[k]||""} placeholder="0" onChange={e=>patch({[k]:Number(e.target.value)})}/>;
          return <tr key={i}><td><select aria-label={"Tipo "+(i+1)} value={row.kind} onChange={e=>{
            const kind=e.target.value as Kind;
            if((row.returned||row.recognized)&&!["transporte","hospedaje"].includes(kind)&&!confirm("¿Quitar los datos de ARL de esta fila?"))return;
            patch({kind,slots:undefined,...(technical&&kind==="personal"?{person:""}:{}),...(!["transporte","hospedaje"].includes(kind)?{recognized:0,returned:0}:{})});}}>
            {Object.entries(kinds).map(([k,name])=><option key={k} value={k}>{name}</option>)}</select>
            <input aria-label={"Tarea "+(i+1)} required maxLength={250} placeholder="Descripción" value={row.label} onChange={e=>patch({label:e.target.value})}/></td>
            <td>{technical&&row.kind==="personal"?<span>{people.find(p=>p.id===row.person)?.nombre_completo??"Ver PDT"}</span>:<select aria-label={"Responsable "+(i+1)} value={row.person} onChange={e=>{
              const person=e.target.value;
              if(row.kind==="personal")setPerson(i,person);else patch({person});}}>
              <option value="">Sin asignar</option>{activePeople.map(p=><option key={p.id} value={p.id}>{p.nombre_completo}</option>)}</select>}</td>
            <td>{row.kind==="personal"?(row.slots||1)>1?<span>{row.slots} × {hours(perPersonMinutes(row))}</span>:<><input type="number" aria-label={"Minutos fila "+(i+1)} min={1} step={1} required
              value={perPersonMinutes(row)||""} onChange={e=>patch({quantity:hoursFromMinutes(Math.max(0,Math.round(Number(e.target.value))))})}/> min · {hours(perPersonMinutes(row))}</>:<>{num("quantity","Cantidad")}{row.kind==="hospedaje"?" noches":""}</>}</td>
            <td>{num("cost","Valor unitario")}</td><td>{money(lineTotal(row))}</td><td>{num("paid","Pagado")}</td>
            {q.provider&&<><td>{travel?num("recognized","Reconocido"):"—"}</td><td>{travel?num("returned","Devuelto"):"—"}</td></>}
            <td><input aria-label={"Soporte "+(i+1)} value={row.reference} maxLength={240} required={row.settled||row.returned>0} onChange={e=>patch({reference:e.target.value})}/></td>
            <td><input type="checkbox" aria-label={"Legalizado "+(i+1)} checked={row.settled} onChange={e=>patch({settled:e.target.checked})}/></td>
            <td><button type="button" className="action-btn-outline" onClick={()=>{if(confirm("¿Retirar esta fila del plan?"))update(rows.filter((_,j)=>i!==j));}}>Quitar</button></td></tr>;
        })}</tbody></table></div>
        <div className="plan-bar">{Object.entries(kinds).map(([key,label])=><button type="button" className="action-btn-outline" key={key} onClick={()=>key==="personal"?addStaff():update([...rows,resource(key as Kind)])}>+ {label}</button>)}
        <button type="submit" className="action-btn-primary">{busy?"Guardando…":"Guardar plan"}</button>
        {onAgenda&&<button type="button" className="action-btn-outline" disabled={dirty} onClick={()=>onAgenda(q.code)}>Abrir agenda</button>}</div>
      </fieldset></form>
      {dirty&&<strong>Cambios pendientes de guardar</strong>}
    </>}
    <p role="status">{notice}</p>
  </section>;
}
