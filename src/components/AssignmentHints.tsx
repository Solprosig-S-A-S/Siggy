import React from "react";
import {useBusyTeam} from "./TeamAvailability";
import {habits,suggestion,type WindowEvent} from "../services/assignmentHints";
import {materialsOf,withMaterials} from "./ActivityMaterials";
import type {MapLocation} from "../../supabase/functions/_shared/location";
import {visitEnd} from "../services/visitSlot";
import {moneyCOP} from "./AssignmentPay";
import "./AssignmentHints.css";

export function ReuseActivity({pattern,description,documents,apply,disabled,limit=1000}:{
  pattern:string;description:string;documents:string;disabled?:boolean;limit?:number;
  apply:(description:string,documents:string)=>void;
}){
  const previous=React.useMemo(()=>habits(pattern),[pattern]);
  const {text,materials}=materialsOf(description);
  const ref=(s:string)=>s.replace(/^\d+ × /,"").replace(/^.*\[SKU: (.*)\]$/,"$1").toLowerCase();
  const supplies=previous.materials.filter((m,i,all)=>!materials.some(v=>ref(v)===ref(m))&&all.findIndex(v=>ref(v)===ref(m))===i);
  const docs=previous.docs.filter(d=>!documents.split("\n").some(v=>v.trim().toLowerCase()===d.trim().toLowerCase()));
  if(!supplies.length&&!docs.length)return null;
  return <details className="assignment-hints"><summary>Usados en actividades similares</summary>
    {supplies.map(m=><button key={"m"+m} type="button" disabled={disabled||withMaterials(text,[...materials,m]).length>limit}
      onClick={()=>apply(withMaterials(text,[...materials,m]),documents)}>+ {m}</button>)}
    {supplies.length>1&&<button type="button" disabled={disabled||withMaterials(text,[...materials,...supplies]).length>limit}
      onClick={()=>apply(withMaterials(text,[...materials,...supplies]),documents)}>Añadir todos los materiales</button>}
    {docs.map(d=><button key={"d"+d} type="button" disabled={disabled||documents.length+d.length+1>4000}
      onClick={()=>apply(description,[documents,d].filter(Boolean).join("\n"))}>+ {d}</button>)}
  </details>;
}

export function SlotHint({day,time,minutes,workers,rows,location,apply,disabled}:{
  day:string;time:string;minutes:number;workers:string[];rows:WindowEvent[];location?:MapLocation|null;
  apply:(time:string,end:string)=>void;disabled?:boolean;
}){
  const finish=time?visitEnd(time,minutes):"";
  const current=useBusyTeam(day,time,finish);
  const taken=workers.some(w=>current?.includes(w));
  const remote:WindowEvent[] = taken ? [{assigned_worker_id:workers[0],status:"scheduled",
    start_time:day+"T"+time+":00-05:00",end_time:day+"T"+finish+":00-05:00"}] : [];
  const candidate=suggestion([...rows,...remote],workers,day,time,minutes,location);
  const busy=useBusyTeam(day,candidate?.time,candidate?.end);
  if(!candidate&&!taken&&!current)return null;
  return <div className="assignment-hints">
    {taken&&<small>Hay un cruce de horario en la agenda.</small>}
    {current&&!taken&&<small>Sin cruce en la agenda compartida.</small>}
    {candidate&&busy&&!workers.some(w=>busy.includes(w))&&<button type="button" disabled={disabled}
      onClick={()=>apply(candidate.time,candidate.end)}>Usar horario sugerido · {candidate.time} – {candidate.end}</button>}
  </div>;
}
export function CostWarning({total,budget,travel,allowance}:{total:number;budget?:number|null;travel:number;allowance?:number|null}){
  const extra=budget==null?0:total-budget,over=allowance==null?0:travel-allowance;
  if(!(extra>0||over>0))return null;
  return <div role="status" className="assignment-hints cost-warning">
    {extra>0&&<span>Honorarios y transporte superan el valor de la orden en {moneyCOP(extra)}.</span>}
    {over>0&&<span>El transporte supera lo previsto en {moneyCOP(over)}.</span>}
  </div>;
}
