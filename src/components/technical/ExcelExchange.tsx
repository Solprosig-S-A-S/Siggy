import React, {useEffect,useMemo,useState} from "react";
import { convertSheets, pickSheet, exportBook, fold, type SourceSheet, type ExcelPick } from "../../services/technicalExcel";
import {insertionOrder} from "../../services/sheetTools";
import {validateModules} from "../../../supabase/functions/_shared/technicalModules";
import {technicalDistributionWarning, type TechnicalWorkspace, type TechnicalPlanningStep, type TechnicalCommand} from "../../services/technicalWorkflowService";
import {columnName} from "../../services/moduleCellFormula";
import {SheetDialog} from "../SheetDialog";
import {captureAccountGuard} from "../../lib/accountStorage";

const mapping={title:"Actividad",scheduledDate:"Fecha programada",dueDate:"Fecha de entrega",plannedHours:"Horas plan",processes:"Proceso",requirement:"Requisito",finding:"Hallazgo",action:"Acción",deliverables:"Entregables"};
type Key=keyof typeof mapping;
const keys=Object.keys(mapping) as Key[];
export function ExcelExchange({data,locked,finance,save,close,orderId,month,drafts}:{
  data:TechnicalWorkspace;locked:boolean;finance:boolean;save:(cmd:TechnicalCommand)=>Promise<boolean>;
  close:()=>void;orderId:string;month:string;drafts:boolean;
}) {
  const [sheets,load]=useState<SourceSheet[]>([]);
  const [picks,set]=useState<ExcelPick[]>([]);
  const [index,select]=useState(0);
  const [error,warn]=useState("");
  const [busy,wait]=useState(false);
  const [fileName,displayFile]=useState("");
  const [confirmed,confirm]=useState(false);
  const [plan,asPlan]=useState(false);
  const [links,map]=useState<Partial<Record<Key,string>>>({});
  const active=React.useRef<Worker>();
  useEffect(()=>()=>active.current?.terminate(),[]);
  function receive(file?:File) {
    if(!file)return;
    warn("");load([]);set([]);confirm(false);asPlan(false);map({});select(0);
    if(!/\.xls(x|b)?$/i.test(file.name)||file.size>12*1024*1024)return warn("Selecciona un .xlsx, .xls o .xlsb de hasta 12 MB.");
    const guard=captureAccountGuard();
    displayFile(file.name);
    const worker=new Worker(new URL("../../services/technicalExcel.worker.ts",import.meta.url),{type:"module"});
    active.current=worker;wait(true);
    const stop=()=>{clearTimeout(timer);worker.terminate();active.current=undefined;wait(false);};
    const fail=()=>{stop();warn("No se pudo procesar el Excel. Revisa el tamaño o divide el archivo.");};
    const timer=window.setTimeout(fail,30000);
    worker.onerror=fail;
    worker.onmessage=e=>{
      stop();
      try {
        guard();
        if(e.data.error)return warn(e.data.error);
        const books:SourceSheet[]=e.data.sheets;
        load(books);
        const first=books.find(s=>/cronograma|informe de avance|control de proyecto|gps-for-011|reporte de actividades/i.test(s.name))||books[0];
        set([pickSheet(first,finance)]);
      }catch{warn("La sesión cambió.");}
    };
    file.arrayBuffer().then(b=>worker.postMessage(b,[b])).catch(fail);
  }
  function download(){
    try {
      const url=URL.createObjectURL(new Blob([exportBook(data)],{type:"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"}));
      const a=document.createElement("a");a.href=url;a.download="SIGGY-"+data.core.id+".xlsx";a.click();
      setTimeout(()=>URL.revokeObjectURL(url),30000);
    } catch(e){warn((e as Error).message);}
  }
  const pick=picks[index];
  function update(next:ExcelPick[],i=index){set(next);select(i);warn("");confirm(false);map({});if(next.length!==1)asPlan(false);}
  const preview=useMemo(()=>{
    if(!picks.length)return;
    try{return {...convertSheets(picks),error:""};}
    catch(e){return {models:[],warnings:[],error:(e as Error).message};}
  },[picks]);
  const model=preview?.models[index];
  const byKey=(key:Key)=>links[key]??model?.fields.find(f=>fold(f.name).startsWith(fold(mapping[key])))?.id??"";
  async function apply(){
    if(!preview || !model || locked || busy)return;
    warn("");wait(true);
    try {
      let steps:TechnicalPlanningStep[];
      if(plan){
        const read=(i:number,k:Key)=>model.rows[i].cells[byKey(k)]?.trim()??"";
        const times=model.rows.map((_,i)=>Number(read(i,"plannedHours").replace(",",".")));
        if(times.length>40)throw new Error("Para el plan selecciona hasta 40 filas por lote.");
        const problem=technicalDistributionWarning(data,month,orderId,times.map(hours=>({activity:"",hours})));
        if(problem)throw new Error(problem);
        const seen=new Set(data.activities.filter(a=>a.status!=="cancelled").map(a=>[fold(a.title),a.scheduledDate,a.orderId||""].join("|")));
        steps=model.rows.map((row,i)=>{
          const title=read(i,"title"),day=read(i,"scheduledDate"),due=read(i,"dueDate")||day;
          const id=[fold(title),day,orderId].join("|");
          if(!title || !day.startsWith(month+"-") || !(due>=day) || seen.has(id) || keys.some(k=>row.formulas?.[byKey(k)]))
            throw new Error("Fila "+(pick.start+i+1)+" · Revisa el título, las fechas del mes, las fórmulas o una actividad repetida.");
          seen.add(id);
          return {type:"activity",item:{id:crypto.randomUUID(),title,scheduledDate:day,dueDate:due,
            description:title,orderId:orderId||null,plannedHours:times[i],status:"planned",hourType:"operational",
            month,requirement:read(i,"requirement"),action:read(i,"action"),processes:read(i,"processes"),
            deliverables:read(i,"deliverables"),finding:read(i,"finding"),billable:false,reason:""}};
        });
      }else{
        validateModules([...(data.projectData?.modules??[]),...preview.models]);
        steps=insertionOrder(preview.models).map(value=>({type:"project_data",field:"modules",value,id:value.id,expectedVersion:0}));
      }
      if(!window.confirm(plan?"¿Agregar "+steps.length+" actividades al plan sin asignar ni facturar?":"¿Añadir "+steps.length+" tablas nuevas sin sustituir las actuales?"))return;
      if(await save({type:"planning_batch",steps}))close();
    }catch(e){warn((e as Error).message);}finally{wait(false);}
  }
  return <SheetDialog title="Excel · Libro del proyecto" onDismiss={close} busy={busy} wide showError>
    <div className="wb-tools">
      <div className="wb-row"><button type="button" onClick={download}>Descargar libro .xlsx</button>
        <small>003, 011, 004, 005, 009 y módulos guardados visibles. Los borradores quedan fuera.</small></div>
      {drafts && <p role="alert">Hay módulos con cambios sin guardar. La descarga usa la última versión guardada.</p>}
      <label>Importar Excel<input type="file" accept=".xls,.xlsx,.xlsb" disabled={locked||busy} onClick={e=>{e.currentTarget.value="";}} onChange={e=>receive(e.target.files?.[0])}/></label>
      {pick&&<strong>{fileName} · {picks.length} hojas seleccionadas · {pick.end-pick.start+1} filas en vista previa</strong>}
      <small>Lectura local sin macros. Hasta 40 hojas por lote, 500 filas y 32 columnas por cuadro. Se leen las primeras 650 filas y 64 columnas de cada hoja visible.</small>
      {busy && <p role="status">Procesando…</p>}
      {!!sheets.length && <div className="wb-row">{sheets.map(s=>{
        const pos=picks.findIndex(p=>p.sheet===s);
        return <label key={s.name}><input type="checkbox" checked={pos>=0} onChange={()=>pos<0?update([...picks,pickSheet(s,finance)],picks.length):update(picks.filter(p=>p.sheet!==s),0)}/>{s.name}</label>;
      })}</div>}
      {pick && <>
        <div className="wb-row">
          <label>Revisar hoja<select value={index} onChange={e=>select(+e.target.value)}>{picks.map((p,i)=><option key={i} value={i}>{p.sheet.name}</option>)}</select></label>
          <label>Nombre del cuadro<input value={pick.title} maxLength={100} onChange={e=>update(picks.map(p=>p===pick?{...p,title:e.target.value}:p))}/></label>
          {(["header","start","end","first","last"] as const).map((key,i)=><label key={key}>{["Encabezados","Desde fila","Hasta fila","Columna inicial","Columna final"][i]}
            <input type="number" min="1" value={pick[key]+1} onChange={e=>update(picks.map(p=>p===pick?{...p,[key]:Number(e.target.value)-1}:p))}/></label>)}
        </div>
        {finance && !plan && <label><input type="checkbox" checked={pick.restricted} onChange={e=>update(picks.map(p=>p===pick?{...p,restricted:e.target.checked}:p))}/> Reservar este cuadro a Dirección y Operaciones</label>}
        {picks.some(p=>p.sheet.truncated) && <p role="alert">Hay contenido fuera del área de lectura. Solo se importará el rango indicado.</p>}
        {model && <><div className="wb-scroll"><table><thead><tr>{model.fields.map((f,i)=><th key={f.id}>{columnName(pick.first+i)} · {f.name}</th>)}</tr></thead>
          <tbody>{model.rows.map((r,i)=><tr key={r.id}>{model.fields.map((f,j)=><td key={f.id}>{pick.sheet.rows[pick.start+i][pick.first+j]?.v}{r.formulas?.[f.id]?" ƒx":""}</td>)}</tr>)}</tbody></table></div>
          {picks.length===1 && <label><input type="checkbox" checked={plan} onChange={e=>asPlan(e.target.checked)}/> Vincular columnas al plan 003 / 011 de {month} · {data.orders.find(o=>o.id===orderId)?.reference||"Proyecto"} · sin asignar ni facturar</label>}
          {plan && <div className="wb-row">{keys.map(k=><label key={k}>{mapping[k]}<select value={byKey(k)} onChange={e=>map({...links,[k]:e.target.value})}>
            <option value="">Sin vincular</option>{model.fields.map(f=><option key={f.id} value={f.id}>{f.name}</option>)}</select></label>)}</div>}
        </>}
        {!!preview?.warnings.length && <><div className="wb-scroll" role="alert">{preview.warnings.map((w,i)=><div key={i}>{w}</div>)}</div>
          <label><input type="checkbox" checked={confirmed} onChange={e=>confirm(e.target.checked)}/> Revisé los valores fijos y las celdas sin resultado</label></>}
        <button type="button" className="sheet-primary" disabled={busy||locked||!model||!!preview?.warnings.length&&!confirmed||picks.length>40} onClick={apply}>{plan?"Añadir actividades al plan":"Importar como cuadros nuevos"}</button>
      </>}
      {(error||preview?.error)&&<p role="alert">{error||preview?.error}</p>}
    </div>
  </SheetDialog>;
}
