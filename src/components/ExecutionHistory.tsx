import React,{useEffect,useState} from "react";
import {learningSummary,type Outcome} from "../services/operationalLinks";
import {lineKey,pilotData,problem} from "../services/pilotData";
import "../styles/operationalLinks.css";

const percent=(x:number)=>Math.round(x*100)+" %";
export type Evidence=ReturnType<typeof learningSummary>["signals"]&{costRatio?:number;validatedCosts?:number};
export function ExecutionHistory({technical,channel,topic,participants,minutes,code,operating,apply,useIdea}:{
 technical:boolean;channel:string;topic:string;participants:number;minutes:number;code:string;operating:number;
 apply?:(signals:Evidence|undefined)=>void;useIdea:(title:string)=>void;
}){
 const [outcomes,set]=useState<Outcome[]>(),[notice,say]=useState(""),[use,enable]=useState(true);
 const [omit,exclude]=useState<string[]>([]);
 const group=JSON.stringify([technical,channel,topic,participants,minutes,code]);
 const summary=learningSummary((outcomes??[]).filter(r=>!omit.includes(r.key)));
 const {signals,median,count,low,high,ranked}=summary;
 useEffect(()=>{
   set(undefined);say("");exclude([]);
   if(!topic.trim()||participants<=0||minutes<=0)return;
   let active=true;
   const timer=setTimeout(()=>void pilotData<Outcome[]>("service_learning",{
     p_line:lineKey(technical),p_channel:channel,p_topic:topic,p_size:participants,p_minutes:minutes,p_code:code
   }).then(rows=>{if(active)set(rows);}).catch(e=>{if(active)say(problem(e));}),500);
   return ()=>{active=false;clearTimeout(timer);};
 },[group]);
 useEffect(()=>{
   apply?.(use&&signals.completed?{...signals,...(median!=null?{costRatio:median,validatedCosts:count}:{})}:undefined);
 },[use,omit,outcomes]);
 if(notice)return <small role="status">Referencias de ejecución sin confirmar. {notice}</small>;
 if(!outcomes?.length)return null;
 return <details className="op-links">
   <summary>{signals.completed} servicios ejecutados comparables {ranked.length?"· Ver experiencias recomendadas":""}</summary>
   <p>Misma línea y canal, tema relacionado, aforo y duración entre la mitad y el doble. Últimos casos seleccionados por similitud.</p>
   <p>{signals.reports} informes de campo · {signals.improvements} con sugerencias de mejora · {signals.missingMaterials} con avisos de recursos.</p>
   {median!=null?<p>En {count} planes legalizados, la mediana de pagos fue el {percent(median)} del recurso operativo. Rango {percent(low)} a {percent(high!)}.
     {operating>0&&" Con tu recurso, el gasto de referencia sería $ "+Math.round(median*operating).toLocaleString("es-CO")+" COP antes de reintegros."}</p>
    :<p>Se requieren tres planes con pagos y soportes completos para estimar el gasto.</p>}
   {apply&&<label><input type="checkbox" checked={use} onChange={e=>enable(e.target.checked)}/> Usar indicadores agregados en las próximas sugerencias de IA</label>}
   {ranked.length>0&&<><h4>Experiencias con satisfacción desde 4 de 5</h4>
   {ranked.slice(0,3).map(s=><div className="op-links-row" key={s.key}>
      <b>{s.title} · {s.rating}/5</b><span>{s.size} participantes · {s.duration} min · {s.improve} avisos de mejora</span>
      <button type="button" className="action-btn-outline" onClick={()=>useIdea(s.title!)}>Usar como inspiración</button>
   </div>)}</>}
   <details><summary>Revisar y excluir casos de este cálculo</summary>
    {outcomes.map(r=><div key={r.key}><label><input type="checkbox" checked={!omit.includes(r.key)}
      onChange={e=>exclude(e.target.checked?omit.filter(id=>id!==r.key):[...omit,r.key])}/>
      {r.date} · {r.title||"Servicio"} · {r.duration} min · {r.size} personas · {r.rating==null?"Sin evaluación":r.rating+"/5"}
      {r.minutes!=null?" · Promedio por informe "+r.minutes+" min":""}
      {r.budget&&r.paid?" · Pagado "+percent(r.paid/r.budget):""}{r.complaints?" · Queja pendiente":""}</label></div>)}
   </details>
 </details>;
}
