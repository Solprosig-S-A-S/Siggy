import React from "react";
import { newStage, type Stage } from "../services/experienceDesign";
import "./ExperienceStages.css";

export function ExperienceStages({stages, duration, update}:{stages:Stage[];duration:number;update:(next:Stage[])=>void}) {
  const remaining=duration-stages.reduce((sum,row)=>sum+row.minutes,0);
  function move(i:number, j:number){
    const next=stages.slice();
    next.splice(j,0,...next.splice(i,1));
    update(next);
  }
  return <div className="experience-builder">
    <strong>Etapas y estaciones</strong>
    <small aria-live="polite">{!stages.length?"Opcional. Arma el cronograma para reutilizarlo al cotizar.":remaining===0?"Cronograma completo · "+duration+" min":(remaining>0?"Por repartir · ":"Sobran ")+Math.abs(remaining)+" min"}</small>
    {stages.map((row,i)=>{
      const set=(patch:Partial<Stage>)=>update(stages.map(r=>r.id===row.id?{...r,...patch}:r));
      return <fieldset key={row.id}>
        <legend>Paso {i+1}</legend>
        <div className="experience-row">
          <label>Etapa o estación<input required maxLength={100} value={row.name} onChange={e=>set({name:e.target.value})}/></label>
          <label>Minutos<input type="number" required min={1} max={duration} value={row.minutes||""} onChange={e=>set({minutes:Number(e.target.value)})}/></label>
        </div>
        <label>Objetivo<input required maxLength={500} value={row.goal} onChange={e=>set({goal:e.target.value})}/></label>
        <label>¿Qué hace el grupo?<textarea required rows={2} maxLength={2400} value={row.action} onChange={e=>set({action:e.target.value})}/></label>
        <label>Materiales opcionales<input maxLength={500} value={row.materials} onChange={e=>set({materials:e.target.value})}/></label>
        <div className="experience-actions">
          <button type="button" disabled={!i} onClick={()=>move(i,i-1)}>↑ Subir</button>
          <button type="button" disabled={i===stages.length-1} onClick={()=>move(i,i+1)}>↓ Bajar</button>
          <button type="button" onClick={()=>{if(!(row.name||row.action||row.goal||row.materials)||confirm("¿Quitar este paso del borrador?"))update(stages.filter(r=>r!==row));}}>Quitar</button>
        </div>
      </fieldset>;
    })}
    <div className="experience-actions">
      <button type="button" onClick={()=>update([...stages,newStage(Math.max(0,remaining))])}>+ Añadir paso</button>
      {stages.length>1&&stages.length<=duration&&<button type="button" onClick={()=>update(stages.map((s,i)=>({...s,minutes:Math.floor(duration/stages.length)+Number(i<duration%stages.length)})))}>Repartir tiempo por igual</button>}
    </div>
  </div>;
}
