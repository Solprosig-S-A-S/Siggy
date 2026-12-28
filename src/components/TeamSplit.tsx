import React,{useState} from "react";
import {portions} from "../services/operationalLinks";
import {formatPersonnelDuration as duration} from "../services/quoteBudget";
import "../styles/operationalLinks.css";

type Person={id:string;name:string;rate?:number|null};
export type Share={id:string;minutes:number;rate:number|null;task:string};
const money=(value:number)=>value.toLocaleString("es-CO",{style:"currency",currency:"COP",maximumFractionDigits:2});
export function TeamSplit({people,minutes,task,budget,ceiling,technical=false,busy,apply}:{
 people:Person[];minutes:number;task:string;budget:number|null;ceiling?:number|null;
 technical?:boolean;busy:boolean;apply:(rows:Share[])=>Promise<boolean>;
}){
 const [rows,set]=useState<Share[]>([]);
 const [error,warn]=useState("");
 const [saving,wait]=useState(false);
 const count=rows.length,used=rows.reduce((n,r)=>n+r.minutes,0);
 const price=(r:Share)=>technical?r.minutes*(r.rate??0)/60:Math.round(r.minutes*(r.rate??0)/60);
 const cost=rows.reduce((n,r)=>n+price(r),0);
 const missing=rows.some(r=>r.rate==null||!Number.isSafeInteger(r.rate)||r.rate<=0);
 const above=rows.some(r=>ceiling!=null&&r.rate!=null&&r.rate>ceiling);
 const exceeds=budget!=null&&cost>budget+.001;
 const invalid=rows.some(r=>!people.some(p=>p.id===r.id)||!Number.isSafeInteger(r.minutes)||r.minutes<1||!r.task.trim());
 function split(next:Share[]){
   const parts=portions(minutes,next.map(()=>1));
   set(next.map((r,i)=>({...r,minutes:parts[i]??0})));warn("");
 }
 function patch(i:number,p:Partial<Share>){set(rows.map((r,j)=>i===j?{...r,...p}:r));warn("");}
 return <details className="op-links">
   <summary>Repartir {duration(minutes)} entre {technical?"consultores":"facilitadores"}{!technical&&task?" · "+task:""}</summary>
   <p>Al elegir a cada persona se carga su tarifa por hora. Indica cuánto tiempo trabajará. Para dividir el total automáticamente, pulsa «Repartir por igual».</p>
   <fieldset disabled={busy||saving}>
    <label>Añadir al reparto<select className="input-clean" value="" onChange={e=>{
     const p=people.find(p=>p.id===e.target.value);
     if(p)set([...rows,{id:p.id,minutes:0,rate:p.rate && p.rate>0?p.rate:null,task}]);
    }}><option value="">Selecciona una persona</option>{people.filter(p=>!rows.some(r=>r.id===p.id)).map(p=><option key={p.id} value={p.id}>{p.name} · {p.rate?money(p.rate)+"/h":"Sin tarifa"}</option>)}</select></label>
    {rows.map((r,i)=><div className="op-links-row" key={r.id}>
      <strong>{people.find(p=>p.id===r.id)?.name??"Revisar persona"}</strong>
      <label>Tarea<input value={r.task} maxLength={250} onChange={e=>patch(i,{task:e.target.value})}/></label>
      <label>Horas y minutos<span style={{display:"flex",gap:4}}><input aria-label="Horas" type="number" min={0} value={Math.floor(r.minutes/60)||""} placeholder="h" onChange={e=>patch(i,{minutes:60*Number(e.target.value)+r.minutes%60})}/>
      <input aria-label="Minutos" type="number" min={0} max={59} value={r.minutes%60||""} placeholder="min" onChange={e=>patch(i,{minutes:60*Math.floor(r.minutes/60)+Math.min(59,Number(e.target.value))})}/></span></label>
      <label>COP por hora<input min={1} type="number" value={r.rate??""} onChange={e=>patch(i,{rate:Number(e.target.value)||null})}/></label>
      <span>{r.rate?money(price(r)):"Sin tarifa"}</span>
      <button type="button" className="action-btn-outline" onClick={()=>set(rows.filter(x=>x!==r))}>Quitar</button>
    </div>)}
    {count>0&&<>
      <p>{duration(used)} de {duration(minutes)} asignadas · {missing?"Revisa las tarifas en pesos enteros":money(cost)} {budget!=null&&!missing?" · Saldo "+money(budget-cost):""}</p>
      {above&&<p role="alert">Revisa el tope de {money(ceiling!)} por hora.</p>}
      {exceeds&&<p role="alert">La asignación supera el recurso disponible.</p>}
      {used!==minutes&&<p role="alert">{used>minutes?"Sobran":"Faltan"} {Math.abs(minutes-used)} min por distribuir.</p>}
      <button type="button" className="action-btn-outline" onClick={()=>split(rows)}>Repartir por igual</button>
      <button type="button" className="action-btn-primary" disabled={invalid||missing||above||used!==minutes||exceeds||technical&&count>40}
       onClick={async()=>{wait(true);warn("");try{
        if(await apply(rows))set([]);else warn("Revisa el aviso de la línea antes de volver a guardar.");
       }catch(e){warn(e instanceof Error?e.message:"No se confirmó el reparto.");}finally{wait(false);}}}>
        {technical?"Guardar asignaciones del PDT":"Aplicar al plan"}</button>
      {technical&&count>40&&<p>La operación admite 40 asignaciones juntas.</p>}
    </>}
   </fieldset>
   {error&&<p role="alert">{error}</p>}
 </details>;
}
