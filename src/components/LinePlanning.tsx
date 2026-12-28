import {OrderCard} from "./OrderCard";
import React, {useEffect,useState} from "react";
import {captureAccountGuard} from "../lib/accountStorage";
import {getSupabaseClient} from "../lib/supabase";
import type {FacilitadorConPila} from "../types/enterprise";
import {planAlerts,shareTravel} from "../services/operationalLinks";
import {TeamSplit} from "./TeamSplit";
import {LinePrices,type LinePrice} from "./LinePrices";
import {assignPerson,isFlatFee,hoursFromMinutes,perPersonMinutes,initialPlan,resource,planSummary,lineTotal,type PlanSource,type PlanRow,type Kind,type TeamCommitment} from "../services/linePlanning";
import { ServiceVisits, type ServiceAgenda } from "./ServiceVisits";
import "../styles/pilot.css";

const Stock = React.lazy(()=>import("./StockComparison").then(m=>({default:m.StockComparison})));
function ServiceStock({code,disabled}:{code:string;disabled:boolean}){
  const [active,setActive]=useState(false);
  return <details className="plan-breakdown" onToggle={e=>setActive(e.currentTarget.open)}>
    <summary>Materiales de la cotización y existencias en bodega</summary>
    {active&&<React.Suspense fallback={<p role="status">Consultando materiales…</p>}>
      <Stock quote={code} disabled={disabled}/>
    </React.Suspense>}
  </details>;
}
const LudicServiceModules = React.lazy(() => import("./LudicServiceModules")
  .then(module => ({ default: module.LudicServiceModules })));

const money = new Intl.NumberFormat("es-CO",{style:"currency",currency:"COP",minimumFractionDigits:0,maximumFractionDigits:2}).format;
const kinds:Record<Kind,string>={personal:"Personal por hora",transporte:"Transporte",hospedaje:"Hospedaje",material:"Insumo",otro:"Otro concepto"};
const hours=(minutes:number)=>Math.floor(minutes/60)+" h "+minutes%60+" min";
export function LinePlanning({ technical = false, people, onAgenda, initialCode, initialId, onSelected, agenda, fixedQuote, onOpenQuote, projectTeam }: {
  technical?: boolean;
  people: FacilitadorConPila[];
  onAgenda?: (code: string) => void;
  initialCode?: string;
  initialId?: string;
  onSelected?: (selection?: {code:string; id:string}) => void;
  agenda?: ServiceAgenda;
  fixedQuote?: string;
  projectTeam?: TeamCommitment;
  onOpenQuote?: (code: string) => void;
}) {
  const target = React.useRef({id:initialId,code:initialCode});
  const [sources,setSources]=useState<PlanSource[]>([]);
  const [id,select]=useState("");
  const [modulesOpen, setModulesOpen] = useState(false);
  const [rows,setRows]=useState<PlanRow[]>([]);
  const [dirty,mark]=useState(false);
  const [busy,wait]=useState(false);
  const [notice,say]=useState("");
  const q=sources.find(s=>s.id===id);
  const commitment=technical?projectTeam:q?.field;
  const summary=planSummary(rows,commitment);
  const rateMissing=commitment?.missingRate||rows.some(r=>r.kind==="personal"&&(!(r.cost>0)||!(perPersonMinutes(r)>0)));
  const available=q?Math.round((q.budget-summary.exposure)*100)/100:0;
  const [preferred,setPreferred]=useState<LinePrice>();
  const activePeople=people.filter(p=>p.activo!==false&&(!p.linea_operativa||p.linea_operativa==="MIXTA"||
    p.linea_operativa===(technical?"TECNICA_HIGIENE":"LUDICA_VIVENCIAL")));
  const team=rows.map((row,index)=>({row,index})).filter(({row})=>row.kind==="personal");
  const pendingSlots=team.reduce((n,{row})=>n+(row.person?0:(row.slots||1)),0);
  const assignedCount=new Set(team.map(({row})=>row.person).filter(Boolean)).size;
  function setPerson(index:number,id:string){
    const f=activePeople.find(p=>p.id===id);
    try{update(assignPerson(rows,index,id,f?.tarifa_hora??undefined));}
    catch(e){say(e instanceof Error?e.message:"No se pudo asignar.");}
  }
  function addStaff(price?:LinePrice){
    const minutes=q?.duration||0;
    update([...rows,{...resource("personal"),label:price?.label||"Facilitación",quantity:hoursFromMinutes(minutes),cost:price?.amount??preferred?.amount??0}]);
  }
  function open(s:PlanSource|undefined){
    target.current={id:s?.id,code:s?.code};
    onSelected?.(s?{id:s.id,code:s.code}:undefined);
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
      const all: PlanSource[] = data ?? [];
      const list = fixedQuote ? all.filter(source => source.id === fixedQuote) : all;
      setSources(list);
      const requested=target.current;
      const byCode=requested.code?list.filter(row=>row.code===requested.code):[];
      const match=fixedQuote?list[0]:requested.id?list.find(row=>row.id===requested.id)
        :requested.code?(byCode.length===1?byCode[0]:undefined):list[0];
      if(!match && (requested.code||requested.id||fixedQuote)){
        select("");setRows([]);mark(false);
        say(byCode.length>1?"Hay varios servicios con ese consecutivo. Selecciona el registro correcto.":
          "El servicio solicitado aún no está disponible. Verifica la aceptación de la cotización y actualiza.");
        return;
      }
      open(match);
    }catch{say("No se pudo consultar la planificación. Comprueba la conexión e inténtalo de nuevo.");}
    finally{wait(false);}
  }
  useEffect(()=>{void refresh();},[technical, fixedQuote]);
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
    if(!technical && rows.some(r=>r.kind==="personal"&&(!Number.isSafeInteger(r.cost)||r.cost>1e9))){
      say("Usa tarifas por hora en pesos enteros hasta $1.000.000.000 para publicar en campo.");return;
    }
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
      agenda?.refresh();
    }catch{say("No se confirmó el guardado. Conserva los cambios y vuelve a intentar.");}
    finally{wait(false);}
  }
  return <section className="line-plan">
    <div className="plan-bar"><h3>{technical ? "Gastos y reembolsos de la cotización" : "Presupuesto y equipo · Lúdica"}</h3>
      {!fixedQuote && <select className="input-clean" disabled={busy||!sources.length} aria-label="Cotización aceptada" value={id} onChange={e=>{if(discard())open(sources.find(s=>s.id===e.target.value));}}>
        <option value="">Selecciona un servicio</option>
        {sources.map(s=><option key={s.id} value={s.id}>{s.code} · {s.company} · {s.title}</option>)}</select>}
      {q && onOpenQuote && <button type="button" className="action-btn-outline" disabled={busy}
        onClick={() => { if (discard()) onOpenQuote(q.code); }}>Ver cotización</button>}
      <button type="button" className="action-btn-outline" disabled={busy} onClick={()=>{void refresh();agenda?.refresh();}}>Actualizar</button></div>
    {!q&&!notice&&<p>{busy?"Consultando…":fixedQuote || initialCode && !sources.some(source => source.code === initialCode)
      ? "El servicio aún no figura entre las cotizaciones aceptadas de esta línea."
      : sources.length ? "Elige un servicio para abrir su presupuesto y equipo."
      : technical ? "Recibe en Técnica la cotización aceptada y abre su proyecto para distribuir las horas." : "Crea la actividad en el cotizador y elige Lúdica. Al aceptarse la cotización, aparecerá aquí para asignar el equipo y el horario."}</p>}
    <details className="plan-breakdown">
      <summary>Precios guardados · opcional</summary>
      <LinePrices company={q?.company} agreement={q?.provider||""} technical={technical} onDefault={setPreferred} disabled={busy} canAdd={!!q}
      onAdd={p=>p.kind==="personal"?addStaff(p):update([...rows,{...resource(p.kind),label:p.label,cost:p.amount}])}/>
    </details>
    {q&&<>
      {!q.authorized && <p role="status">Presupuesto provisional. Comercial debe finalizar la cotización y confirmar la aprobación para habilitar el presupuesto sin IVA.</p>}
      <div className="plan-summary">{Object.entries({
        ...(q.total!=null && q.net!=null ? {"Total con IVA":money(q.total),[q.authorized && q.net===q.budget?"Presupuesto · total sin IVA":"Total sin IVA"]:money(q.net)}:{}),
        ...(q.authorized && q.net===q.budget?{}:{[q.authorized ? "Presupuesto autorizado" : "Recurso estimado"]:money(q.budget)}),
        "Gasto previsto neto":money(summary.exposure),
        [available<0?"Exceso previsto":"Disponible estimado"]:rateMissing&&available>=0?"Faltan horas o tarifas":money(Math.abs(available)),
        "Tiempo del equipo":hours(summary.minutes)+(q.minutes!=null?" / "+hours(q.minutes):"")
      }).map(([label,value])=><div key={label}><span>{label}</span><strong>{value}</strong></div>)}</div>
      <OrderCard kind="quote" id={q.id} key={"card"+q.id}/>
      {agenda && <ServiceVisits key={q.id} source={q} sources={sources} agenda={agenda} dirty={dirty} busy={busy}/>}
      {commitment && <p><strong>{technical?"Asignaciones del proyecto":"Publicado en campo"}</strong> · {hours(commitment.minutes)} · Honorarios {money(commitment.fees)}
        {commitment.travel!=null?" · Transporte "+money(commitment.travel):""}</p>}
      {rateMissing&&<p role="alert">Hay horas o tarifas por definir. El costo previsto del equipo está incompleto.</p>}
      {available<0&&<p role="alert">El gasto previsto supera el recurso en {money(-available)}. Revisa las partidas antes de asignar más trabajo.</p>}
      {q.minutes!=null&&summary.minutes>q.minutes&&<p role="alert">Exceso de horas del equipo · {hours(summary.minutes-q.minutes)}</p>}
      {technical&&<p>Este cálculo compara el plan de gastos con los honorarios de todo el proyecto. El control mensual 009 conserva sus saldos por mes. Asigna consultores en Actividades y cronograma.</p>}
      <details className="plan-breakdown">
        <summary>Desglose de la cotización, pagos y reembolsos{summary.unreported>0?" · Sin legalizar "+money(summary.unreported):""}</summary>
        <p>Duración del servicio {q.duration?hours(q.duration):"por definir"} · Personal {money(q.fees)} · Transporte {money(q.travel)} · Insumos y otros {money(q.supplies)}</p>
        <p>Plan de gastos {money(summary.planned)} · Tiempo en el plan {hours(summary.minutesPlanned)} · Pagado {money(summary.paid)} · Gasto neto {money(summary.net)}</p>
        <p>Pagos de transporte {money(summary.transport)} · Hospedaje {money(summary.lodging)}</p>
        {q.provider&&<><p>{q.provider} · Cobertura prevista de transporte {q.coverage?.transport!=null?money(q.coverage.transport):"sin informar"} · Hospedaje {q.coverage?.lodging!=null?money(q.coverage.lodging):"sin informar"}</p>
          <p>Devuelto por ARL {money(summary.returned)} · Por recuperar {money(summary.pending)}</p></>}
        {technical&&commitment&&<p>Meses aprobados · Gastos fijos {money(commitment.approvedFixed??0)} · Reserva {money(commitment.reserve??0)}. Se toma el mayor entre gastos fijos y gastos netos sin personal, y se suma la reserva.</p>}
        <p>Se reserva el mayor importe entre lo previsto y lo pagado por fila. En personal{!technical?" y transporte":""} se compara el total de cada concepto con lo {technical?"asignado en el proyecto":"publicado en las visitas"} y se toma el mayor. Solo se descuenta el dinero devuelto.</p>
      </details>
      {q.code && <ServiceStock key={q.id} code={q.code} disabled={busy}/>}
      {!technical&&<section className="plan-team">
        <div className="plan-bar"><h3>Facilitadores · {assignedCount} asignados{pendingSlots?" · "+pendingSlots+" pendientes":""}</h3>
          <button type="button" className="action-btn-outline" disabled={busy} onClick={()=>addStaff()}>+ Facilitador</button></div>
        {planAlerts(rows,q).map(text=><p key={text} role="alert">{text}</p>)}
        {rows.map((r,i)=>r.kind==="transporte"&&!r.person&&assignedCount>0&&shareTravel(rows,i)!==rows&&
          <button type="button" className="action-btn-outline" key={i} disabled={busy} onClick={()=>{
            const next=shareTravel(rows,i);
            if(confirm("¿Dividir "+money(lineTotal(r))+" entre "+assignedCount+" personas? Revisa cada parte antes de guardar."))update(next);
          }}>Repartir {r.label||"transporte"} · {money(lineTotal(r))}</button>)}
        {pendingSlots>0&&<p>Elige a cada persona. Las plazas restantes se conservan con sus horas y tarifa.</p>}
        {team.filter(({row:r})=>!r.person&&!r.paid&&!r.returned&&!r.settled&&!r.reference.trim()&&perPersonMinutes(r)>0).map(({row:r,index})=>
          <TeamSplit key={q.id+"-"+index+"-"+r.label+"-"+r.quantity+"-"+r.cost} people={activePeople.map(p=>({id:p.id,name:[p.nombre_completo,p.especialidad].filter(Boolean).join(" · "),rate:p.tarifa_hora}))}
            minutes={perPersonMinutes(r)*(r.slots||1)} task={r.label}
            budget={q.budget-planSummary(rows.filter((_,j)=>j!==index),commitment && {...commitment,fees:0}).exposure} busy={busy} apply={async shares=>{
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
            <label>Tarifa por hora (COP)<input type="number" className="input-clean" min={0} step="1" max={1e9} disabled={busy}
              value={row.cost||""} onChange={e=>patch({cost:Number(e.target.value)})}/></label>
            {f&&<small>{f.tarifa_hora>0?"Ficha · "+money(f.tarifa_hora)+"/h":"Sin tarifa en la ficha"}{row.cost!==f.tarifa_hora&&f.tarifa_hora>0&&<button type="button" disabled={busy||!!row.paid||row.settled} onClick={()=>patch({cost:f.tarifa_hora})}>Usar tarifa de la ficha</button>}</small>}
            <strong>{hours(perPersonMinutes(row))} c/u · {money(lineTotal(row))}</strong>
            {f&&(!f.user_id||!f.verificado_por_operaciones||f.bloqueado_para_servicio)&&<small>Revisa cuenta y seguridad social antes de agendar.</small>}
          </div>;
        })}
        {team.length>0&&<div className="plan-bar"><small>La agenda propone como principal a la primera persona habilitada y al resto como apoyo.</small>
          <button className="action-btn-primary" type="submit" form="save-ludic-plan" disabled={busy}>Guardar equipo y plan</button></div>}
      </section>}
      <p>Guardar el plan conserva la cotización y los pagos actuales. Confirma las asignaciones en {technical?"el proyecto técnico":"la agenda"}.</p>
      <form id={technical?"save-technical-plan":"save-ludic-plan"} onSubmit={e=>{e.preventDefault();void save();}}><fieldset disabled={busy}>
        <div className="plan-table"><table><thead><tr>{["Recurso y tarea","Responsable","Minutos o unidades","Valor por hora o unidad","Previsto","Pagado",...(q.provider?["Reconocido ARL","Devuelto"]:[]),"Soporte o referencia","Legalizado",""].map(t=><th key={t}>{t}</th>)}</tr></thead>
        <tbody>{rows.map((row,i)=>{
          const patch=(fields:Partial<PlanRow>)=>update(rows.map((r,j)=>i===j?{...r,...fields}:r));
          const travel=row.kind==="transporte"||row.kind==="hospedaje";
          const num=(k:"quantity"|"cost"|"paid"|"recognized"|"returned",title:string)=>
            <input type="number" aria-label={title+" fila "+(i+1)} required={k==="quantity"} min={k==="quantity"?0.0001:0}
              step={k==="quantity"?0.0001:k==="cost"&&!technical&&row.kind==="personal"?1:0.01} max={k==="returned"?Math.min(row.paid,row.recognized):9999999999}
              value={row[k]||""} placeholder="0" onChange={e=>patch({[k]:Number(e.target.value)})}/>;
          return <tr key={i}><td><select aria-label={"Tipo "+(i+1)} value={isFlatFee(row)?"flatFee":row.kind} onChange={e=>{
            const flatFee=e.target.value==="flatFee";
            const kind=flatFee?"otro":e.target.value as Kind;
            if((row.returned||row.recognized)&&!["transporte","hospedaje"].includes(kind)&&!confirm("¿Quitar los datos de ARL de esta fila?"))return;
            patch({kind,slots:undefined,flatFee:kind==="otro"?flatFee:undefined,...(kind==="personal"?{person:"",cost:0}:technical&&flatFee?{person:""}:{}),...(!["transporte","hospedaje"].includes(kind)?{recognized:0,returned:0}:{})});}}>
            {Object.entries(kinds).map(([k,name])=><option key={k} value={k}>{name}</option>)}<option value="flatFee">Honorarios por valor fijo</option></select>
            <input aria-label={"Tarea "+(i+1)} required maxLength={250} placeholder="Descripción" value={row.label} onChange={e=>patch({label:e.target.value})}/></td>
            <td>{technical&&(row.kind==="personal"||isFlatFee(row))?<span>{people.find(p=>p.id===row.person)?.nombre_completo??"Ver PDT"}</span>:<select aria-label={"Responsable "+(i+1)} value={row.person} onChange={e=>{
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
        {onAgenda&&<button type="button" className="action-btn-outline" disabled={dirty||busy} onClick={()=>onAgenda(q.code)}>Abrir agenda</button>}</div>
      </fieldset></form>
      {dirty&&<strong>Cambios pendientes de guardar</strong>}
      {!technical && <details onToggle={event => { if (event.currentTarget.open) setModulesOpen(true); }}>
        <summary>Tablas y cálculos del servicio</summary>
        {modulesOpen && <React.Suspense fallback={<p role="status">Abriendo módulos…</p>}>
          <LudicServiceModules key={q.id} quoteId={q.id} sources={sources}/>
        </React.Suspense>}
      </details>}
    </>}
    <p role="status">{notice}</p>
  </section>;
}
