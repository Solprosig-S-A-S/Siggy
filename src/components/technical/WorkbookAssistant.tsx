import React, { useState } from "react";
import { captureAccountGuard } from "../../lib/accountStorage";
import { technicalSimulation } from "../../lib/technicalSimulationMode";
import { type TechnicalCommand, type TechnicalWorkspace, technicalMovementWarning,
  technicalConsultantEconomics } from "../../services/technicalWorkflowService";
import { type TechnicalModule, moduleLimits, validateModules } from "../../../supabase/functions/_shared/technicalModules";
import { starterTable, emptyTables, insertionOrder, suggestedTable } from "../../services/sheetTools";
import { useSheetPreferences } from "./useSheetPreferences";
import { requestGeminiJson } from "../../services/geminiClient";
import { SheetDialog } from "../SheetDialog";
import { money } from "../ServiceClients";

type Template = {name:string; tables:TechnicalModule[]};
const presets = ["Proyecto fijo","Orden de servicio","Seguimiento semanal"] as const;
type Advice = "revisar"|"tarifa"|"semanal"|"repartir"|"proyecto"|"orden";
const actions:Advice[]=["revisar","tarifa","semanal","repartir","proyecto","orden"];
async function intent(text:string, local:boolean):Promise<Advice|TechnicalModule> {
  if(!text.trim())throw new Error("Describe lo que quieres revisar o preparar.");
  if(local) {
    if(/repart|distribu|asign/i.test(text))return "repartir";
    if(/duplic|pago|gasto|diferenc/i.test(text))return "revisar";
    if(/hora|tarifa|presupuesto/i.test(text))return "tarifa";
    if(/semana|seguimiento/i.test(text))return "semanal";
    if(/orden/i.test(text))return "orden";
    if(/proyecto/i.test(text))return "proyecto";
  } else {
    const answer=await requestGeminiJson(
      "Ayuda a planificar en una hoja técnica. Acciones: revisar para pagos o duplicados, tarifa para presupuesto y máximo por hora, repartir para distribución de horas, proyecto u orden para plantillas. Para crear tablas usa tabla con titulo y columnas en español. " +
      "Solo estructura sin registros ni datos personales. Usa tipos text, date, money, number, check y formula. Las fórmulas usan [Nombre de columna], + - * / %, SI, REDONDEAR, SUMA, MIN, MAX o PROMEDIO con argumentos separados por punto y coma. Evita división por cero. No inventes tarifas. Usa otra si ninguna corresponde.",
      [{text}],{type:"object",required:["accion"],properties:{
        accion:{type:"string",enum:[...actions,"tabla","otra"]},titulo:{type:"string"},
        columnas:{type:"array",items:{type:"object",required:["nombre","tipo"],properties:{
          nombre:{type:"string"},tipo:{type:"string"},formula:{type:"string"},
        }}},
      }});
    if(answer?.accion==="tabla") return suggestedTable(answer);
    if(answer && typeof answer==="object" && "accion" in answer && actions.includes(answer.accion as Advice)) return answer.accion as Advice;
  }
  throw new Error("Prueba con «tabla semanal», «revisar pagos», «tarifa máxima» o «distribuir horas». Para otros cálculos selecciona celdas.");
}

export function WorkbookAssistant({data,finance,locked,save,close,ceiling,available,remaining,month,distribute,create}:{
  create:()=>void;
  data:TechnicalWorkspace;finance:boolean;locked:boolean;save:(command:TechnicalCommand)=>Promise<boolean>;
  close:()=>void;ceiling:number|null;available:number|null;remaining:number|null;month:string;distribute:()=>void;
}) {
  const [section,show]=useState<"bank"|"advice"|"assistant">("bank");
  const [query,search]=useState("");
  const models=data.projectData?.modules ?? [];
  const library=useSheetPreferences<{items:Template[]}>("templates",{items:[]},{
    items:items=>Array.isArray(items) && items.every(item=>item && typeof item.name==="string" && Array.isArray(item.tables)),
  });
  const templates=library.value.items;
  const [name,rename]=useState("");
  const [pick,select]=useState<string[]>([]);
  const [preview,stage]=useState<TechnicalModule[]>([]);
  const [advice,recommend]=useState<Advice>();
  const [prompt,ask]=useState("");
  const [pending,wait]=useState(false);
  const [error,warn]=useState("");
  const [qty,hours]=useState("");
  const [local,offline]=useState(technicalSimulation);
  function prepare(tables:TechnicalModule[]) {
    try {
      const copy=emptyTables(tables,finance);
      validateModules([...models,...copy]);
      stage(insertionOrder(copy));warn("");recommend(undefined);
    }catch(e){warn((e as Error).message);}
  }
  function preset(index:number) {
    prepare([starterTable(index===0?"project":index===1?"single":"weekly")]);
  }
  function saveTemplate(){
    try {
      const tables=emptyTables(models.filter(m=>pick.includes(m.id)),finance);
      insertionOrder(tables);
      if(templates.some(t=>t.name===name.trim()))throw new Error("Usa otro nombre para la plantilla.");
      if(library.update({items:[...templates,{name:name.trim(),tables}]})) {rename("");select([]);warn("");}
    }catch(e){warn((e as Error).message+" Incluye también los módulos que alimentan las fórmulas.");}
  }
  async function apply() {
    if(pending || locked || !preview.length)return;
    wait(true);
    try {
      validateModules([...models,...preview]);
      if(!await save({type:"planning_batch",steps:preview.map(value=>({
        type:"project_data",field:"modules",id:value.id,expectedVersion:0,value,
      }))}))throw new Error("No se pudieron añadir las tablas. Revisa la versión del proyecto.");
      close();
    }catch(e){warn((e as Error).message);}finally{wait(false);}
  }
  async function propose() {
    const guard=captureAccountGuard();
    wait(true);warn("");stage([]);recommend(undefined);
    try {
      const action=await intent(prompt,local);
      guard();
      if(typeof action==="object")prepare([action]);
      else if(action==="semanal"||action==="orden"||action==="proyecto")preset(action==="semanal"?2:action==="orden"?1:0);
      else recommend(action);
    } catch(e){warn((e as Error).message);}finally{wait(false);}
  }
  const records=data.finance.filter(f=>f.status!=="cancelled");
  const alerts:string[]=[];
  if(advice==="revisar"){
    for(const [i,m] of records.entries()) {
      const issue=technicalMovementWarning(data,m);
      if(issue)alerts.push(m.reference+" · "+issue);
      if(records.slice(0,i).some(f=>f.type===m.type && (f.reference.trim().toLowerCase()===m.reference.trim().toLowerCase() ||
         (f.date===m.date && f.amount===m.amount && f.orderId===m.orderId && f.assignmentId===m.assignmentId))))
        alerts.push("Posible duplicado · "+m.reference+" · "+m.date+" · "+money(m.amount));
    }
    for (const c of technicalConsultantEconomics(data)) {
      if(c.paidAboveRecognized>=0.01)alerts.push(c.personName+" · Pagos por conciliar "+money(c.paidAboveRecognized));
      if(c.pendingRecognizedPay>=0.01)alerts.push(c.personName+" · Pendiente aprobado "+money(c.pendingRecognizedPay));
    }
  }
  const proposedHours=Number(qty);
  const validHours=proposedHours>0 && (remaining==null || proposedHours<=remaining+0.0001);
  const rate=validHours && available!=null ? Math.max(0,Math.min(Math.floor(available/proposedHours),ceiling??Infinity)) : null;
  return <SheetDialog title="Plantillas y asistente" wide busy={pending} onDismiss={close} showError>
    <div className="sheet-toolbox">
      <div className="pm-bar pm-bank-nav" role="group" aria-label="Herramientas de plantillas">
        {([["bank","Plantillas"],["advice","Revisar proyecto"],["assistant","Pedir al asistente"]] as const).map(([id,label])=>
          <button type="button" key={id} aria-pressed={section===id} disabled={pending} onClick={()=>{
            if(section===id)return;
            if(preview.length&&!confirm("¿Dejar la vista previa sin añadirla al proyecto?"))return;
            show(id);stage([]);recommend(undefined);warn("");
          }}>{label}</button>)}
      </div>
      {section==="assistant"&&<>
      <strong>¿Qué quieres preparar?</strong>
      <div className="pm-bar">
        <input aria-label="Instrucción para la hoja" maxLength={800} value={prompt} disabled={pending}
          onChange={e=>ask(e.target.value)} placeholder="Revisa pagos duplicados o crea una tabla semanal"/>
        {!technicalSimulation && <label><input type="checkbox" checked={local} onChange={e=>offline(e.target.checked)}/> Usar reglas locales</label>}
        <button type="button" disabled={pending} onClick={propose}>{local?"Proponer localmente":"Proponer con IA"}</button>
      </div>
      <small>{local?"Ayuda local sin conexión a Gemini.":"Se enviará a Gemini solo tu instrucción. Omite nombres y datos sensibles."} Los importes se calculan en la hoja.</small>
      </>}
      {section==="advice"&&<div className="pm-range-options">
        <button type="button" onClick={()=>{recommend("revisar");stage([]);}}>Revisar pagos y duplicados</button>
        <button type="button" onClick={()=>{recommend("tarifa");stage([]);}}>Calcular tarifa máxima</button>
        <button type="button" onClick={()=>{recommend("repartir");stage([]);}}>Distribuir horas</button>
      </div>}
      {advice==="revisar" && <div className="pm-impact"><strong>Revisión del proyecto · {records.length} movimientos vigentes</strong>
        {alerts.length?alerts.map((a,i)=><p key={i}>{a}</p>):<p>Sin coincidencias ni diferencias detectadas en los registros visibles.</p>}
        <small>Verifica los soportes antes de corregir un movimiento.</small></div>}
      {advice==="tarifa" && <div className="pm-impact">
        <label>Horas a contratar en {month}<input type="number" min="0" step="0.01" value={qty} onChange={e=>hours(e.target.value)}/></label>
        {rate!=null ? <strong>Máximo por hora {money(rate)} · Quedaría {money(available!-proposedHours*rate)}</strong> :
          available==null?"Falta presupuesto o tarifa.":"Usa horas positivas dentro del saldo del equipo."}
      </div>}
      {advice==="repartir" && <div className="pm-impact">
        <p>Elige consultores y sus tarifas en las filas. En «Repartir horas» revisa el costo antes de aplicar.</p>
        <button type="button" disabled={locked} onClick={distribute}>Preparar distribución de {month}</button>
      </div>}
      {section==="bank"&&!preview.length&&<>
        <div><strong>Elige una tabla para tu proyecto</strong>
          <p>Revisa las columnas y los cálculos antes de añadirla. Puedes cambiar su nombre.</p></div>
        <div className="pm-range-options pm-bank-cards">
          {presets.map((label,i)=><button type="button" key={label} onClick={()=>preset(i)}>
            <strong>{label}</strong><small>{["Actividades, responsables y costo por horas","Órdenes, fechas, tarifas y cumplimiento","Horas y costos de cada semana"][i]}</small>
          </button>)}
          <button type="button" disabled={locked} onClick={create}><strong>+ Tabla en blanco</strong><small>Define tus columnas y fórmulas</small></button>
        </div>
        <strong>Mis plantillas · {templates.length}</strong>
        {templates.length>3&&<input type="search" aria-label="Buscar plantillas" placeholder="Buscar por nombre" value={query} onChange={e=>search(e.target.value)}/>}
        {!templates.length&&<small>Guarda la estructura de tus módulos para reutilizarla en otros proyectos.</small>}
      <details><summary>Guardar como plantilla personal</summary>
        <p>Se guardan títulos, columnas, opciones y fórmulas de los módulos confirmados. Revisa que los nombres y fórmulas sean reutilizables. Se excluyen los valores, notas y descripciones del cliente.</p>
        <div className="pm-bar">
          {models.map(m=><label key={m.id}><input type="checkbox" checked={pick.includes(m.id)}
            onChange={e=>select(e.target.checked?[...pick,m.id]:pick.filter(id=>id!==m.id))}/>{m.title}</label>)}
          {!models.length && <small>Primero crea un módulo o añade una tabla de las plantillas disponibles.</small>}
        </div>
        <div className="pm-bar">
          <input aria-label="Nombre de plantilla" placeholder="Nombre de la plantilla" maxLength={60} value={name} onChange={e=>rename(e.target.value)}/>
          <button type="button" disabled={!pick.length || !name.trim()} onClick={saveTemplate}>Guardar plantilla</button>
        </div>
      </details>
      {templates.filter(t=>templates.length<=3||t.name.toLowerCase().includes(query.trim().toLowerCase())).map(t=><div key={t.name} className="pm-bar">
        <button type="button" onClick={()=>prepare(t.tables)}>Usar plantilla · {t.name}</button>
        <button type="button" aria-label={"Eliminar plantilla "+t.name} onClick={()=>{
          if(window.confirm("¿Eliminar esta plantilla personal?"))library.update({items:templates.filter(x=>x!==t)});
        }}>Eliminar</button>
      </div>)}
      </>}
      {preview.length>0 && <div className="pm-impact pm-template-preview">
        <button type="button" disabled={pending} onClick={()=>stage([])}>← Volver a elegir</button>
        <strong>Vista previa · Módulos auxiliares sin registros del cliente</strong>
        {preview.map(m=><div key={m.id}>
          <label>Nombre del módulo nuevo<input value={m.title} maxLength={100}
            onChange={e=>stage(preview.map(x=>x.id===m.id?{...x,title:e.target.value}:x))}/></label>
          <small>{m.restricted?"Dirección y Operaciones":"Equipo técnico"} · {m.rows.length} filas</small>
          <div className="pm-template-grid" tabIndex={0}>
            <table><thead><tr>{m.fields.map(f=><th key={f.id} scope="col">{f.name}</th>)}</tr></thead>
              <tbody><tr>{m.fields.map(f=><td key={f.id}>{f.formula ? "ƒx "+f.formula :
                ({number:"Número",money:"COP",text:"Texto",check:"Casilla",date:"Fecha",select:"Lista",formula:"Fórmula"})[f.kind]}</td>)}</tr></tbody>
            </table>
          </div>
          {m.fields.filter(f=>f.kind==="formula").map(f=><label key={f.id}>Fórmula propuesta de {f.name}
            <input value={f.formula||""} maxLength={500} onChange={e=>stage(preview.map(x=>x===m?{...x,fields:x.fields.map(c=>c===f?{...c,formula:e.target.value}:c)}:x))}/>
          </label>)}
          {finance && preview.length===1 && <label><input type="checkbox" checked={m.restricted}
            onChange={e=>stage([{...m,restricted:e.target.checked}])}/> Reservar para Dirección y Operaciones</label>}
        </div>)}
        <button type="button" disabled={locked || pending || models.length+preview.length>moduleLimits.modules} onClick={apply}>Añadir al proyecto</button>
      </div>}
      {(error || library.warning) && <p role="alert">{error || library.warning}</p>}
    </div>
  </SheetDialog>;
}
