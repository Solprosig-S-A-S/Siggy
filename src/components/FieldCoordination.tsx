import type { FacilitadorConPila } from "../types/enterprise";
import type { QuoteBudget } from "../services/quoteBudget";
import React, { useRef, useState } from "react";
import { captureAccountGuard } from "../lib/accountStorage";
import { getSupabaseClient, formatCOPCurrency as money } from "../lib/supabase";
import { bogotaDate, bogotaTime, type LudicaCalendarEvent } from "../services/ludicaCalendarService";
import "../styles/field-coordination.css";

type Member = {
  worker:string; name:string; primary:boolean; revision:number; instructions:string|null;
  hourly_rate:number|null; minutes:number|null; travel_estimate:number|null;
  invalid:boolean; acknowledged:boolean; reported:boolean; report_revision?:number|null; pending:boolean;
  allowed:number; spent:number|null; incident?:string; inventory?:string;
  feedback?:Partial<Record<"worked"|"improve"|"resources"|"minutes",string>>;
};
import {divideVisits,type VisitSlot} from "../services/operationalLinks";
type Budget={
  event?:string;visits?:VisitSlot[];
  proposed?:Array<{worker:string;kind:"personal"|"transporte";task:string;quantity:number;cost:number}>;
  plan_revision?:number;
  resource?:number;
  reserves?:{fees:number;travel:number;returned:number;other:number};
  has_travel?:boolean;
  quote:string;fees:number;travel:number;minutes:number|null;
  other_fee_minutes:number;other_travel:number;other_minutes:number;
  current_fee_minutes:number;current_travel:number;current_minutes:number;
};
type Visit = {
  budget?:Budget|null;
  version:string|null; team:Member[]; start_time:string; end_time:string;
  guide?:string; description?:string; address?:string;
  history?:{count:number; minutes:number|null; resources:number; improve:number};
};
const questions = {worked:"Funcionó", improve:"Para mejorar", resources:"Recursos necesarios", minutes:"Tiempo real (min)"};
function status(p:Member){
  if(p.invalid) return "Requiere nueva publicación";
  if(!p.revision) return "Sin plan";
  return p.acknowledged ? "Lectura confirmada" : "Por leer";
}

function planValues(form:HTMLFormElement){
  const fields=new FormData(form);
  return {
    instructions:String(fields.get("instructions")).trim(), minutes:Number(fields.get("minutes")),
    hourly_rate:Number(fields.get("hourly_rate")), travel_estimate:Number(fields.get("travel_estimate")),
  };
}
function samePlan(p:Member,v:ReturnType<typeof planValues>){
  return p.revision>0 && !p.invalid && p.instructions===v.instructions && p.minutes===v.minutes &&
    p.hourly_rate===v.hourly_rate && p.travel_estimate===v.travel_estimate;
}

type Drafts=Record<string,ReturnType<typeof planValues>|undefined>;
const preciseMoney=(n:number)=>Number.isInteger(n)?money(n):n.toLocaleString("es-CO",{style:"currency",currency:"COP",maximumFractionDigits:2});
function forecast(b:Budget,team:Member[],drafts:Drafts){
  let weighted=b.other_fee_minutes+b.current_fee_minutes;
  let travel=b.other_travel+b.current_travel;
  let minutes=b.other_minutes+b.current_minutes;
  for(const person of team){
    const draft=drafts[person.worker];
    if(!draft)continue;
    const replace=person.revision>0&&!person.invalid;
    weighted+=60*(Math.round(draft.minutes*draft.hourly_rate/60)-(replace?Math.round(Number(person.minutes)*Number(person.hourly_rate)/60):0));
    travel+=Math.max(draft.travel_estimate,person.allowed??0)-(replace?Math.max(Number(person.travel_estimate),person.allowed??0):0);
    minutes+=draft.minutes-(replace?Number(person.minutes):0);
  }
  const reserve=b.reserves;
  // Match field_resource_used. Compare each category before subtracting refunds.
  const exposure=reserve ? (Math.max(Math.round(weighted*100/60),Math.round(reserve.fees*100))
    + Math.round(Math.max(travel,reserve.travel)*100)
    + Math.round(reserve.other*100)-Math.round(reserve.returned*100))/100 : null;
  return [
    ...(exposure!=null && b.resource!=null?[{name:"Recurso autorizado",used:exposure,limit:b.resource,format:preciseMoney}]:[]),
    {name:"Honorarios",used:weighted/60,limit:b.fees,format:preciseMoney},
    {name:"Transporte",used:travel,limit:b.travel,format:preciseMoney},
    ...(b.minutes==null?[]:[{name:"Tiempo del equipo",used:minutes,limit:b.minutes,format:(n:number)=>n+" min"}]),
  ];
}
function BudgetPreview({budget,team,drafts}:{budget:Budget;team:Member[];drafts:Drafts}){
  const rows=forecast(budget,team,drafts);
  return <section className="field-budget" aria-label="Presupuesto de campo">
    <h4>Presupuesto de campo · Todas las visitas de la cotización</h4>
    <div aria-live="polite">{rows.map(({name,used,limit,format})=>
      <div key={name} className="field-balance" data-over={used>limit}>
        <strong>{name}</strong>
        <span>{format(used)} de {format(limit)}</span>
        <meter aria-label={name} min={0} max={Math.max(limit,1)} value={Math.min(used,Math.max(limit,1))}/>
        <b>{used>limit?"Exceso ":"Disponible "}{format(Math.abs(limit-used))}</b>
      </div>)}</div>
    {budget.reserves && <p>Otros gastos reservados {preciseMoney(budget.reserves.other)} · Transporte devuelto {preciseMoney(budget.reserves.returned)}.
      Para personal y transporte se toma el mayor importe por concepto entre el plan de Lúdica y las visitas. Las horas vienen del pase comercial.</p>}
    <small>Incluye los planes de campo vigentes y las ediciones completas de esta visita. Cada botón publica solo el plan de esa persona. Los gastos de Técnica y los pagos se consultan en el cierre.</small>
  </section>;
}

interface FieldProps {
  onPublished?:()=>void;
  request?:{id:string;worker?:string};
  events: LudicaCalendarEvent[];
  focusDate: string;
  facilitadores?: readonly Pick<FacilitadorConPila, "user_id" | "tarifa_hora">[];
  getFieldBudget?: (quoteId: string) => QuoteBudget | null;
}

type Suggestion = {
  instructions?:string;
  minutes?: number;
  hourly_rate?: number;
  travel_estimate?: number;
  sources: string[];
};

function suggestPlan(visit: Visit, plan: QuoteBudget | null, facilitadores: FieldProps["facilitadores"]) {
  const result: Record<string, Suggestion> = {};
  const duration = (Date.parse(visit.end_time) - Date.parse(visit.start_time)) / 60000;
  const limit = visit.budget;
  const rows = plan?.reviewed ? plan.rows : [];
  const staff = rows.filter(row => row.kind === "personal");
  const travel = rows.filter(row => row.kind === "transporte");
  const singleVisit = limit && (!limit.visits||!limit.visits.some(s=>s.id!==limit.event)) && limit.other_minutes === 0 && limit.other_fee_minutes === 0 && limit.other_travel === 0;
  const match = singleVisit && staff.length && staff.every(row => row.staff?.minutes && row.staff.hourlyRate && row.quantity && !row.estimate)
    && staff.reduce((n, row) => n + row.quantity!, 0) === visit.team.length
    && staff.reduce((n, row) => n + row.quantity! * row.staff!.minutes!, 0) === limit.minutes
    && staff.reduce((n, row) => n + row.quantity! * row.unitCost!, 0) === limit.fees;
  const standard = match ? staff[0].staff : null;
  const minutes = standard?.minutes && staff.every(row => row.staff?.minutes === standard.minutes) ? standard.minutes : null;
  for (const member of visit.team) {
    if (member.revision || member.invalid) continue;
    const values: Suggestion = { sources: [] };
    const profiles = facilitadores?.filter(f => f.user_id === member.worker);
    const personal = profiles?.length === 1 ? profiles[0].tarifa_hora : null;
    const selected = limit&&(singleVisit||limit.visits?.length) ? limit.proposed?.filter(r=>r.worker===member.worker)??[] : [];
    const assigned=selected.filter(r=>r.kind==="personal");
    const trips=selected.filter(r=>r.kind==="transporte");
    if(limit?.plan_revision&&!assigned.length)values.sources.push("esta persona no tiene tarea asignada en el plan de Lúdica");
    if(assigned.length&&!member.instructions){
      const tasks=assigned.map(r=>r.task.trim()).filter(Boolean).join("\n");
      if(tasks.length>=3&&tasks.length<=6000){values.instructions=tasks;values.sources.push("tarea de Lúdica");}
    }
    const plannedMinutes=assigned.length?assigned.reduce((n,r)=>n+Math.round(r.quantity*60),0):null;
    const plannedTravel=trips.length?trips.reduce((n,r)=>n+r.cost*r.quantity,0):null;
    const spread=limit?.visits?.length&&limit.event?divideVisits(limit.visits,member.worker,limit.event,plannedMinutes,plannedTravel):null;
    if(spread&&assigned.length){
      values.sources.push(...spread.warnings);
      if(!singleVisit)values.sources.push("saldo repartido entre "+spread.open+" visitas · "+spread.spent+" min ya publicados");
    }
    const time=assigned.length?(spread?spread.minutes:plannedMinutes):minutes??(member.primary&&!limit?.minutes?duration:null);
    if (member.minutes == null && time && Number.isInteger(time) && time > 0 && time <= Math.min(1440, duration)) {
      values.minutes = time;
      values.sources.push(assigned.length ? "tiempo de Lúdica" : minutes ? "minutos de la cotización" : "duración de la visita");
    }
    const hourly = assigned.length ? (assigned.every(r=>r.cost===assigned[0].cost)?assigned[0].cost:null)
      : personal && personal > 0 ? personal : null;
    if(!hourly)values.sources.push("revisa la tarifa individual");
    if (member.hourly_rate == null && hourly && Number.isSafeInteger(hourly) && hourly > 0 && hourly <= 1e9) {
      values.hourly_rate = hourly;
      values.sources.push(assigned.length ? "tarifa de Lúdica" : "tarifa de la ficha");
    }
    const allocated=(spread?spread.travel:plannedTravel)??-1;
    if(member.travel_estimate==null&&trips.length&&Number.isSafeInteger(allocated)&&allocated>=0&&allocated<=1e9){
      values.travel_estimate=allocated;values.sources.push("transporte asignado en Lúdica");
    }else if (member.travel_estimate == null && limit && !trips.length && ((!limit.has_travel && limit.travel === 0) ||
      (singleVisit && !limit.plan_revision && visit.team.length === 1 && travel.length === 1 && !travel[0].estimate &&
       travel[0].quantity === 1 && travel[0].unitCost === limit.travel && limit.travel > 0 && limit.travel <= 1e9))) {
      values.travel_estimate = limit.travel;
      values.sources.push("transporte de la cotización");
    }
    if (values.sources.length) result[member.worker] = values;
  }
  return result;
}

export function FieldCoordination({onPublished,request,events,focusDate,facilitadores,getFieldBudget}:FieldProps){
  const [suggestions, suggest] = useState<Record<string,Suggestion>>({});
  const [id,select] = useState("");
  const [visit,show] = useState<Visit>();
  const [busy,wait] = useState(false);
  const [message,notify] = useState("");
  const [error,warn] = useState("");
  const dirty = useRef(new Set<string>());
  const running = useRef(false);
  const [previews,preview]=useState<Drafts>({});
  function change(p:Member,form:HTMLFormElement){
    const values=planValues(form);
    const changed=!samePlan(p,values);
    if(changed)dirty.current.add(p.worker);
    else dirty.current.delete(p.worker);
    const valid=!form.querySelector("input:invalid");
    preview(prev=>({...prev,[p.worker]:changed && valid ? values : undefined}));
  }
  const options = events.filter(e=>!e.technical_workspace_id && e.status!=="cancelled")
    .sort((a,b)=>a.start_time.localeCompare(b.start_time));
  const current = options.find(e=>e.id===id);
  const team = visit?.team ?? [];
  const active = team.filter(p=>p.revision && !p.invalid);
  const estimate = active.reduce((sum,p)=>sum+Number(p.travel_estimate),0);
  const fees = active.reduce((sum,p)=>sum+Math.round(Number(p.minutes)*Number(p.hourly_rate)/60),0);

  async function run(event:string,person?:Member,form?:HTMLFormElement){
    if(running.current) return;
    if(!person){
      if(dirty.current.size && !window.confirm("Hay planes sin publicar. ¿Descartar esas ediciones?")) return;
      dirty.current.clear();
      preview({});
      select(event);
      show(undefined);
    }
    warn(""); notify("");
    if(!event) return;
    running.current=true;
    wait(true);
    const guard=captureAccountGuard();
    try{
      const client=getSupabaseClient();
      if(!client) throw new Error("Conecta SIGGY para coordinar la visita.");
      if(person && form && visit){
        const values=planValues(form);
        if(samePlan(person,values)){
          dirty.current.delete(person.worker);
          notify("Este plan ya está publicado. Se conservan la lectura y el informe.");
          return;
        }
        const excess=visit.budget?forecast(visit.budget,team,{[person.worker]:values}).filter(r=>r.used>r.limit):[];
        const warnings=excess.map(r=>r.name+" · Exceso de "+r.format(r.used-r.limit)+".");
        if(person.reported)warnings.push("El cambio dejará sin vigencia el informe de "+person.name+". Deberá revisar el nuevo plan y enviar otro informe.");
        if(excess.length)warnings.push("Publicar no aumenta el presupuesto ni autoriza viáticos.");
        if(warnings.length&&!window.confirm(warnings.join("\n")+"\n¿Publicar el plan de "+person.name+"?"))return;
        const {data,error}=await client.rpc("field_plan",{p_action:"publish",p_data:{
          ...(visit.budget?{budget:visit.budget,confirm_overrun:excess.length>0}:{}),
          event,worker:person.worker,revision:person.revision,report_revision:person.report_revision??null,version:visit.version,...values,
        }});
        guard();
        if(error || !data?.revision) throw new Error(error?.code==="P0001"?error.message:"No se confirmó la publicación. Actualiza para comprobarla.");
        dirty.current.delete(person.worker);
        preview(prev=>({...prev,[person.worker]:undefined}));
        notify("Plan publicado para "+person.name+".");
        onPublished?.();
        show({...visit,budget:data.budget,team:team.map(p=>p===person ? {...p,revision:data.revision,invalid:false,
          acknowledged:false,reported:false,report_revision:null,spent:null,incident:undefined,inventory:undefined,feedback:undefined,...values}:p)});
      }else{
        const {data,error}=await client.rpc("field_plan",{p_action:"list",p_data:{event}});
        guard();
        if(error || !Array.isArray(data?.team)) throw new Error(error?.code==="P0001"?error.message:"No se pudo consultar el plan. Comprueba la conexión y la activación del servicio.");
        const plan = data.budget?.quote ? getFieldBudget?.(data.budget.quote) ?? null : null;
        const defaults = suggestPlan(data, plan, facilitadores);
        const proposed: Drafts = {};
        for (const member of data.team as Member[]) {
          const draft = defaults[member.worker];
          if (!draft) continue;
          const minutes = member.minutes ?? draft.minutes;
          const hourly_rate = member.hourly_rate ?? draft.hourly_rate;
          const travel_estimate = member.travel_estimate ?? draft.travel_estimate;
          if (minutes && hourly_rate && travel_estimate != null) {
            proposed[member.worker] = { minutes, hourly_rate, travel_estimate, instructions: member.instructions ?? draft.instructions ?? "" };
          }
        }
        suggest(defaults);
        preview(proposed);
        show(data);
      }
    }catch(e){warn(e instanceof Error?e.message:"Actualiza la agenda.");}
    finally{running.current=false;wait(false);}
  }

  const panel=useRef<HTMLDetailsElement>(null);
  React.useEffect(()=>{
    if(!request || !panel.current)return;
    panel.current.open=true;
    panel.current.scrollIntoView({block:"start"});
    if(request.id!==id||!visit)void run(request.id);
  },[request]);
  const requestedWorker=request?.id===id?request.worker:undefined;
  React.useEffect(()=>{
    if(!requestedWorker||!visit||!panel.current)return;
    const target=Array.from(panel.current.querySelectorAll<HTMLFormElement>("form[data-worker]"))
      .find(form=>form.dataset.worker===requestedWorker);
    if(target){
      target.focus({preventScroll:true});
      target.scrollIntoView({block:"center"});
    }
  },[request,requestedWorker,!!visit]);
  return <details ref={panel} className="premium-card field-coordination">
    <summary>Planes de campo y seguimiento por persona</summary>
    <div className="field-selector">
      <label>Visita en agenda
        <select className="input-clean" value={id} disabled={busy} onChange={e=>void run(e.target.value)}>
          <option value="">Elige una visita</option>
          {options.map(e=>{
            const date=bogotaDate(new Date(e.start_time));
            return <option key={e.id} value={e.id}>{date===focusDate?"● ":""}{date} · {bogotaTime(e.start_time)} · {e.title} · {e.company_name_snapshot}</option>;
          })}
        </select>
      </label>
      <button type="button" className="action-btn-outline" disabled={!current||busy} onClick={()=>void run(id)}>Actualizar</button>
    </div>
    <div role="status">{busy?"Consultando SIGGY…":message}</div>
    {error && <p role="alert">{error}</p>}
    {id && !current && <p role="alert">Esta visita ya no está en la agenda disponible.</p>}
    {visit && current && <>
      <p>{bogotaTime(visit.start_time)} – {bogotaTime(visit.end_time)} · {visit.address}</p>
      {visit.budget?.visits?.some(s=>s.id!==visit.budget?.event)&&<p>Se distribuyen los minutos pendientes según la duración de cada visita y el transporte individual por partes iguales. Revisa los importes antes de publicar.</p>}
      {visit.history && visit.history.count>0 && <aside className="field-summary">
        <b>{visit.history.count} evaluaciones previas con el mismo título y categoría</b>
        {visit.history.minutes!=null && <span>Tiempo medio informado · {visit.history.minutes} min</span>}
        <span>Faltaron recursos en {visit.history.resources}</span>
        <span>Sugerencias de mejora en {visit.history.improve}</span>
      </aside>}
      {!team.length ? <p>Asigna una persona con cuenta activa en la agenda para publicar instrucciones.</p> : <>
        <div className="field-summary">
          <b>{active.length} de {team.length} con plan</b>
          <span>{active.filter(p=>!p.acknowledged).length} por leer</span>
          <span>{team.filter(p=>p.pending).length} con solicitud pendiente</span>
          <span>{team.filter(p=>p.reported).length} con informe</span>
          <span>Honorarios {money(fees)}</span><span>Traslados previstos {money(estimate)}</span>
        </div>
        <p>Publica solo las instrucciones de cada persona. El transporte previsto es una referencia. El encargado autoriza el tope en Cuentas de cobro.</p>
        {visit.budget?<BudgetPreview budget={visit.budget} team={team} drafts={previews}/>:
          <p>Sin presupuesto aceptado disponible para comparar los planes de esta visita.</p>}
        <div className="field-grid">
          {requestedWorker&&!team.some(p=>p.worker===requestedWorker)&&<p role="status">La persona ya no figura en esta visita. Actualiza el equipo antes de editar.</p>}
          {team.map(p=><form data-worker={p.worker} tabIndex={-1} aria-label={"Plan de "+p.name}
            style={p.worker===requestedWorker?{outline:"2px solid #13877f",outlineOffset:2}:undefined} key={id+p.worker+p.revision} onChange={e=>change(p,e.currentTarget)}
            onSubmit={e=>{e.preventDefault();void run(id,p,e.currentTarget);}}>
            <h4>{p.name} · {p.primary?"Responsable":"Apoyo"}</h4>
            <strong>{status(p)}</strong>
            <label>Tarea e indicaciones
              <textarea name="instructions" className="input-clean" required minLength={3} maxLength={6000} rows={5}
                defaultValue={p.instructions??suggestions[p.worker]?.instructions??""} disabled={busy}/>
            </label>
            {(visit.guide||visit.description) && <button type="button" className="action-btn-outline" disabled={busy}
              onClick={e=>{
                const box=e.currentTarget.form?.elements.namedItem("instructions") as HTMLTextAreaElement;
                if(box.value && !window.confirm("¿Reemplazar estas indicaciones con el texto de referencia?"))return;
                box.value=(visit.guide||visit.description||"").slice(0,6000);
                change(p,box.form!);box.focus();
              }}>{visit.guide?"Revisar metodología de la propuesta aceptada":"Usar descripción de agenda"}</button>}
            {!p.revision && suggestions[p.worker] && <small>
              Datos sugeridos · {suggestions[p.worker].sources.join(", ")}. Revisa antes de publicar.
            </small>}
            <div className="field-amounts">
              <label>Minutos<input name="minutes" required type="number" min={1} max={Math.min(1440,Math.floor((Date.parse(visit.end_time)-Date.parse(visit.start_time))/60000))} defaultValue={p.minutes ?? suggestions[p.worker]?.minutes ?? ""} disabled={busy}/></label>
              <label>COP por hora<input name="hourly_rate" required type="number" min={1} max={1e9} defaultValue={p.hourly_rate ?? suggestions[p.worker]?.hourly_rate ?? ""} disabled={busy}/></label>
              <label>Transporte estimado (COP)<input name="travel_estimate" required type="number" min={0} max={1e9} defaultValue={p.travel_estimate ?? suggestions[p.worker]?.travel_estimate ?? 0} disabled={busy}/></label>
            </div>
            <small>El transporte requiere autorización del encargado.</small>
            {previews[p.worker]&&<output>Sin publicar · Honorarios y transporte {preciseMoney(Math.round(previews[p.worker]!.minutes*previews[p.worker]!.hourly_rate/60)+previews[p.worker]!.travel_estimate)}</output>}
            <button type="submit" className="action-btn-primary" disabled={busy}>Publicar plan individual</button>
            <p>Tope {preciseMoney(p.allowed)} · {p.spent==null?"Sin informe":"Declarado "+preciseMoney(p.spent)}{p.pending?" · En revisión":""}</p>
            {p.incident && <p>Novedad · {p.incident}</p>}
            {p.inventory && <p>Materiales · {p.inventory}</p>}
            {Object.entries(questions).map(([key,label])=>{
              const value=p.feedback?.[key as keyof typeof questions];
              return value && <p key={key}><b>{label}</b> · {String(value)}</p>;
            })}
          </form>)}
        </div>
      </>}
    </>}
  </details>;
}
