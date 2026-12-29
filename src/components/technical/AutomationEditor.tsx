import React,{useEffect,useState} from "react";
import {comparisons,evaluateRules,namedInputs,ruleMetrics,ruleActions,validateRules,type Rule} from "../../../supabase/functions/_shared/technicalRules";
import { type TechnicalWorkspace,type TechnicalCommand } from "../../services/technicalWorkflowService";
import { historyDay } from "../../services/moduleHistory";
import { captureAccountGuard } from "../../lib/accountStorage";
import { requestGeminiJson } from "../../services/geminiClient";
import { technicalSimulation } from "../../lib/technicalSimulationMode";
import { SheetDialog } from "../SheetDialog";

const examples=["Avisar si el saldo mensual baja del 10%","Resaltar las actividades vencidas","Impedir el cierre si faltan documentos","Actualizar el indicador de horas aprobadas","Crear tarea si hay asignaciones sin tarifa"];
const metrics=Object.keys(ruleMetrics) as Rule["metric"][];
const actions=Object.keys(ruleActions) as Rule["action"][];
const blank=():Rule=>({id:crypto.randomUUID(),name:"",metric:"porcentaje",action:"alert",operator:"<",threshold:10,enabled:true});
const invalidInstruction="Indica una sola condición y una acción por regla, o elige la condición manualmente.";
function localThreshold(text:string, metric:Rule["metric"]){
  const amounts=text.match(/[+-]?\d+(?:[.,]\d+)*/g)??[];
  if(!amounts.length)return undefined;
  if(amounts.length!==1 || /\d\s*(mil|millones?|millon|k|m)\b|\d[eE][+-]?\d/.test(text))
    throw new Error("Escribe una sola cifra completa. Por ejemplo, $100.000 o 10,5 %.");
  const raw=amounts[0];
  const pesos=["saldo","previsto","egresos","reserva"].includes(metric) || /\$|\bcop\b|\bpesos\b/i.test(text);
  if(pesos && /^[+-]?\d{1,3}(?:\.\d{3})+(?:,\d{1,2})?$/.test(raw))
    return Number(raw.replace(/\./g,"").replace(",","."));
  if(!/^[+-]?\d+(?:[.,]\d+)?$/.test(raw) ||
    (pesos && /[.,]\d{3,}$/.test(raw)))
    throw new Error("Revisa la cifra. Usa punto para miles de pesos y coma para los decimales.");
  return Number(raw.replace(",","."));
}
export async function proposeRule(text:string,ask?:typeof requestGeminiJson):Promise<Rule>{
  const name=text.trim();
  if(!name || name.length>800)throw new Error("Describe la condición y el resultado que esperas.");
  let result:Rule;
  const variable=/@([a-z][a-z0-9_]{0,39})(?![\p{L}\p{N}_])/iu.exec(name)?.[1];
  if((name.match(/@/g)?.length??0)!==(variable?1:0))throw new Error("Usa una sola celda con nombre por regla. Por ejemplo, @HorasBase.");
  const s=name.replace(/@[a-z][a-z0-9_]*/ig,"").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g,"");
  const forecast=/\b(?:previst|proyectad|estimad|planificad)[oa]s?\b|proyeccion/.test(s)&&/saldo|presupuesto/.test(s);
  const percent=/%|por ciento/.test(s);
  if(forecast&&/caja|saldo real/.test(s))throw new Error("Elige un solo saldo, previsto o de caja.");
  if(ask){
    const answer=await ask("Interpreta una sola regla de supervisión de un proyecto SST. Devuelve una condición numérica y una acción de la lista. No registres operaciones. Si no se puede representar la solicitud, usa compatible=false. Para caja usa saldo o porcentaje. Para el saldo previsto tras reserva, gastos y honorarios usa previsto o porcentajePrevisto. No inventes cifras. Devuelve un título breve en español. Métricas "+JSON.stringify(ruleMetrics)+" Acciones "+JSON.stringify(ruleActions),
      [{text:name}],{type:"object",required:["compatible","name","metric","operator","threshold","action"],properties:{
        compatible:{type:"boolean"},name:{type:"string"},metric:{type:"string",enum:metrics},operator:{type:"string",enum:[...comparisons]},
        threshold:{type:"number"},action:{type:"string",enum:actions},
      }}) as Rule & {compatible:boolean};
    if(answer?.compatible!==true)throw new Error("No se puede expresar esta petición con los indicadores disponibles. Selecciona una condición manual.");
    const {operator,threshold,action}=answer;
    const metric=forecast&&!variable?(percent?"porcentajePrevisto":"previsto"):answer.metric;
    if(!forecast && /caja|saldo real/.test(s) && ["previsto","porcentajePrevisto"].includes(metric))throw new Error("Selecciona el indicador de caja.");
    if((metric==="celda")!==Boolean(variable))throw new Error("La propuesta no coincide con la celda solicitada. Revisa el indicador.");
    if(action!=="indicator" && /\d/.test(s) && (/\$|\bcop\b|\bpesos\b|%|por ciento/.test(s)||["saldo","previsto","egresos","reserva"].includes(metric))){
      const explicit=localThreshold(s,metric);
      if(explicit!==threshold || ((metric==="porcentaje" || metric==="porcentajePrevisto") && /\$|\bcop\b|\bpesos\b/.test(s)) ||
        (["saldo","previsto","egresos","reserva"].includes(metric) && /%|por ciento/.test(s)))
        throw new Error("La cifra o la unidad propuesta por la IA no coincide con la instrucción. Revisa el umbral manualmente.");
    }
    result={...blank(),name:answer.name,metric,operator,threshold,action};
  }else{
    const metric:Rule["metric"]|undefined=variable?"celda":forecast?(percent?"porcentajePrevisto":"previsto"):/atras|vencid|retras/.test(s)?"atraso":/document|soporte/.test(s)?"documentos":
      /sin tarifa|falta.*tarifa/.test(s)?"tarifas":/sin (asign|consultor)/.test(s)?"sinAsignar":
      /horas.*(aprobad|reconocid)/.test(s)?"reconocidas":/avance/.test(s)?"avance":/revision/.test(s)?"revision":
      /provisional/.test(s)?"ordenes":/egreso|pagad/.test(s)?"egresos":/reserva/.test(s)?"reserva":
      /saldo|presupuesto/.test(s)?(/%|por ciento/.test(s)?"porcentaje":"saldo"):undefined;
    const action=/imped|bloque|no cerrar/.test(s)?"block":/resalt|rojo|color/.test(s)?"mark":
      /indicador|actualiza/.test(s)?"indicator":/tarea/.test(s)?"task":"alert";
    if(!metric || (metric==="atraso" && /document|soporte|orden/.test(s)) ||
      /correo|enviar|pagar|distribuir|asignar automaticamente|\by (?:si|cuando|avisa|resalta|crea|bloquea)\b/.test(s))
      throw new Error(invalidInstruction);
    const amount=localThreshold(s,metric);
    const comparison:Rule["operator"]|undefined=
      /<=|≤|como maximo|menor o igual|a lo sumo|no mas de/.test(s)?"<=":
      />=|≥|como minimo|mayor o igual|al menos|no menos de/.test(s)?">=":
      /menos|menor|baja|debajo|inferior|</.test(s)?"<":
      /igual|=/.test(s)?"=":/mayor|mas de|super|encima|exced|>/.test(s)?">":undefined;
    if(action!=="indicator" && (amount===undefined && (comparison || ["celda","reconocidas","saldo","porcentaje","previsto","porcentajePrevisto","avance","reserva","egresos"].includes(metric)) ||
      amount!==undefined && !comparison))throw new Error(invalidInstruction);
    result={...blank(),name:name.slice(0,160),metric,action,threshold:amount??0,operator:comparison??">"};
  }
  if(variable){result.metric="celda";result.variable=variable.toUpperCase();}
  validateRules({version:1,items:[result]});
  return result;
}
type Props={data:TechnicalWorkspace; save:(cmd:TechnicalCommand)=>Promise<boolean>;locked:boolean;canBlock:boolean;close:()=>void};
export function AutomationEditor({data,save,locked,canBlock,close}:Props){
  const set=data.projectData?.automations;
  const [base]=useState(set?.version??0);
  const [items,update]=useState(set?.items??[]);
  const [draft,edit]=useState<Rule>(blank);
  const [text,write]=useState("");
  const [local,offline]=useState(technicalSimulation);
  const [busy,wait]=useState(false);
  const [error,warn]=useState("");
  const [unlisted,dirty]=useState(false);
  const stale=base!==(set?.version??0);
  const listChanged=JSON.stringify(items)!==JSON.stringify(set?.items??[]);
  const allowDismiss=()=>!(unlisted||listChanged||text.trim())||window.confirm("Hay cambios sin guardar en las automatizaciones. ¿Descartarlos y cerrar?");
  const inputs=namedInputs(data.projectData?.modules??[]);
  const patch=(p:Partial<Rule>)=>{edit({...draft,...p});dirty(true);warn("");};
  const today=historyDay();
  const hits=React.useMemo(()=>evaluateRules(data,today,[{...draft,enabled:true}]),[data,draft,today]);
  const propose=async()=>{
    const guard=captureAccountGuard();
    wait(true);warn("");
    try {
      const result=await proposeRule(text,local?undefined:requestGeminiJson);
      guard();
      edit({...result,id:draft.id,enabled:draft.enabled});
      dirty(true);
    }
    catch(e){warn((e as Error).message);}finally{wait(false);}
  };
  const add=()=>{
    try{
      const changes=items.some(i=>i.id===draft.id)?items.map(i=>i.id===draft.id?draft:i):[...items,draft];
      validateRules({version:base+1,items:changes});
      update(changes);edit(blank());write("");dirty(false);warn("");
    }catch(e){warn((e as Error).message);}
  };
  const commit=async()=>{
    wait(true);
    try{if(await save({type:"project_data",field:"automations",value:{version:base+1,items}}))close();}
    catch(e){warn((e as Error).message);}
    finally{wait(false);}
  };
  return <SheetDialog title="Automatizaciones con IA" wide onDismiss={close} allowDismiss={allowDismiss} busy={busy} showError>
    <div className="wb-tools">
      <p>Se aplican a este proyecto. Los avisos y las tareas desaparecen al resolverse su condición. Los indicadores se actualizan con los registros guardados.</p>
      <fieldset disabled={busy||locked||stale}>
        <div className="wb-row">{examples.map(s=><button key={s} type="button" onClick={()=>write(s)}>{s}</button>)}</div>
        <label>Instrucción de automatización<textarea value={text} onChange={e=>write(e.target.value)} maxLength={800}/></label>
        <div className="wb-row">
          <button type="button" className="sheet-primary" onClick={propose} disabled={!text.trim()}>{local?"Interpretar localmente":"Proponer con IA"}</button>
          {!technicalSimulation&&<label><input type="checkbox" checked={local} onChange={e=>offline(e.target.checked)}/> Usar reglas locales</label>}
          <small>{local?"Interpretación local sin Gemini.":"Solo se envía la instrucción. Evita datos personales."}</small>
        </div>
        <div className="wb-row">
          <label>Indicador<select value={draft.metric} onChange={e=>patch({metric:e.target.value as Rule["metric"],variable:e.target.value==="celda"?inputs[0]?.name:undefined})}>{metrics.map(k=><option key={k} value={k}>{ruleMetrics[k]}</option>)}</select></label>
          {draft.metric==="celda"&&<label>Celda del equipo<select value={draft.variable??""} onChange={e=>patch({variable:e.target.value})}>
            <option value="">Elige un nombre único</option>
            {inputs.map(input=><option key={input.m.id+input.name} value={input.name}>@{input.name} · {input.m.title}</option>)}
          </select></label>}
          {draft.action!=="indicator"&&<><label>Comparación<select value={draft.operator} onChange={e=>patch({operator:e.target.value as Rule["operator"]})}>{comparisons.map(v=><option key={v}>{v}</option>)}</select></label>
            <label>Umbral<input type="number" step="any" value={Number.isFinite(draft.threshold)?draft.threshold:""} onChange={e=>patch({threshold:e.target.valueAsNumber})}/></label></>}
          <label>Acción<select value={draft.action} onChange={e=>patch({action:e.target.value as Rule["action"]})}>{actions.map(k=><option key={k} value={k} disabled={k==="block"&&!canBlock}>{ruleActions[k]}</option>)}</select></label>
        </div>
        <label>Nombre del aviso o indicador<input maxLength={160} value={draft.name} onChange={e=>patch({name:e.target.value})}/></label>
        <div className="wb-review" role="status"><b>Vista previa · {hits.length} {hits.length===1?"coincidencia":"coincidencias"}</b>
          {hits.map((h,i)=><div key={i}>{h.label} · {h.value.toLocaleString("es-CO")} · {ruleActions[draft.action]}</div>)}
          {draft.action==="block"&&<small>Esta regla impedirá cerrar el proyecto mientras se cumpla. Solo la dirección del proyecto, Dirección u Operaciones pueden configurarla.</small>}
        </div>
        {draft.metric==="celda"&&inputs.filter(n=>n.name===draft.variable).length!==1&&<small>Asigna un nombre único a una celda numérica de un módulo del equipo y guarda el módulo antes de usarla aquí.</small>}
        <button type="button" disabled={!draft.name.trim()||(!canBlock&&draft.action==="block")||draft.metric==="celda"&&inputs.filter(n=>n.name===draft.variable).length!==1} onClick={add}>{items.some(r=>r.id===draft.id)?"Actualizar regla":"Añadir regla"}</button>
        {unlisted&&<button type="button" onClick={()=>{dirty(false);edit(blank());write("");warn("");}}>Descartar propuesta</button>}
        {items.map(r=><div className="wb-row wb-line" key={r.id}>
          <b>{r.name}</b><span>{r.enabled?"Activa":"Pausada"} · {ruleMetrics[r.metric]} {r.variable&&"@"+r.variable} {r.action==="indicator"?"":r.operator+" "+r.threshold.toLocaleString("es-CO",{maximumFractionDigits:8})} · {ruleActions[r.action]}</span>
          {r.action!=="block"||canBlock?<><button type="button" disabled={unlisted} onClick={()=>{edit(r);write("");warn("");dirty(true);}}>Editar</button>
            <button type="button" disabled={draft.id===r.id} onClick={()=>update(items.map(m=>m===r?{...r,enabled:!r.enabled}:m))}>{r.enabled?"Pausar":"Activar"}</button>
            <button type="button" disabled={draft.id===r.id} onClick={()=>{if(window.confirm("¿Quitar esta regla?"))update(items.filter(m=>m!==r));}}>Quitar</button></>:<small>Solo lectura</small>}
        </div>)}
        <button type="button" className="sheet-primary" onClick={commit} disabled={unlisted||!listChanged}>Guardar automatizaciones</button>
      </fieldset>
      {(stale||error)&&<p role="alert">{stale?"Cambió el proyecto. Vuelve a abrir las automatizaciones.":error}</p>}
    </div>
  </SheetDialog>;
}

export function RuleBar({data,go,open}:{data:TechnicalWorkspace;go:(id:string,month?:string)=>void;open:()=>void}){
  const [today,date]=useState(historyDay());
  useEffect(()=>{const timer=setInterval(()=>date(historyDay()),30000);return ()=>clearInterval(timer);},[]);
  const hits=React.useMemo(()=>evaluateRules(data,today),[data,today]);
  const targets:Record<string,string>={plan:"pdt",assignments:"activities",execution:"activities",documents:"followup",reports:"followup"};
  const marked=hits.filter(h=>h.rule.action==="mark").map(h=>targets[h.section]||h.section);
  const row=React.useRef<HTMLDivElement>(null);
  useEffect(()=>{
    const tiles=row.current?.closest(".service-book")?.querySelectorAll<HTMLElement>(".client-sheet-panel[id]");
    const active=Array.from(tiles||[]).filter(t=>marked.some(k=>t.id.endsWith(k)));
    active.forEach(t=>t.dataset.flagged="true");
    return ()=>active.forEach(t=>delete t.dataset.flagged);
  },[marked.join(),data]);
  if(!data.projectData?.automations?.items.some(r=>r.enabled))return null;
  return <div ref={row} className="wb-alerts">
    <button type="button" onClick={open}>{hits.length?"Coincidencias · "+hits.length:"Sin alertas de reglas"}</button>
    {hits.map(h=><button key={h.rule.id+h.id} type="button" data-effect={h.rule.action} onClick={()=>go(targets[h.section]||h.section,h.section==="budget"?h.label:undefined)}>
      {ruleActions[h.rule.action]} · {h.rule.name} {h.label} · {h.value.toLocaleString("es-CO")}
    </button>)}
  </div>;
}
