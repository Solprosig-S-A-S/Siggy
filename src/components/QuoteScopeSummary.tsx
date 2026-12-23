import React from "react";
import {formatPersonnelDuration,type QuoteBudget} from "../services/quoteBudget";
import {experiencePhases,type quoteScope} from "../services/quoteScope";
import type {StructuredProposalDraft} from "../types/proposal";
import "../styles/linePrices.css";

type Props={
  scope:ReturnType<typeof quoteScope>; plan:QuoteBudget|null; participants:number; minutes:number;
  confirmed:boolean; editable:boolean; showBudget:boolean;
  draft:StructuredProposalDraft; change:(patch:Partial<StructuredProposalDraft>)=>void;
  navigate:(id:string)=>void;
};
export function QuoteScopeSummary({scope,plan,participants,minutes,confirmed,editable,showBudget,draft,change,navigate}:Props){
  const experience=plan?.experience;
  const text=experience?[experience.description,...experience.steps.map((s,i)=>String(i+1)+". "+s)].join("\n"):"";
  const canInsert=experience&&experience.steps.length>0&&experience.steps.length<=minutes&&minutes>=30&&minutes<=2400;
  const last=draft.phases.at(-1)?.minuto_fin;
  const discontinuous=draft.phases.some((p,i)=>p.minuto_inicio!==(draft.phases[i-1]?.minuto_fin??0)||p.minuto_fin<=p.minuto_inicio);
  const staff=scope.resources.filter(r=>r.kind==="personal");
  const requested=plan?.requestedRows??[];
  const mismatch=requested.filter(r=>!plan?.rows.some(x=>x.kind===r.kind&&x.quantity===r.quantity&&x.description.trim()===r.description.trim()));
  const textScope=[draft.methodology,...draft.phases.map(p=>p.descripcion_vivencial)].join(" ");
  const numbers=(pattern:RegExp)=>[...textScope.matchAll(pattern)].map(m=>Number(m[1]));
  return <div className="proposal-scope">
    <strong>{experience?.title||"Datos del servicio"} · {confirmed?"Presupuesto confirmado":"Borrador"}</strong>
    <div className="scope-list">
      <span>Servicio <b>{minutes>0?formatPersonnelDuration(minutes):"Por definir"}</b></span>
      <span>Participantes <b>{participants||"Por definir"}</b></span>
      <span>Personal <b>{scope.staffCountPending||!scope.sumPeople?"Por definir":scope.sumPeople}</b></span>
      <span>Tiempo del equipo <b>{scope.teamMinutes?formatPersonnelDuration(scope.teamMinutes):"Por definir"}</b></span>
    </div>
    {last!=null&&last!==minutes&&<p role="alert">Revisa el cronograma. Sus actividades suman {last} minutos y el servicio dura {minutes}.</p>}
    {discontinuous&&<p role="alert">Hay un salto o solapamiento entre actividades. Revisa el cronograma.</p>}
    {staff.some(r=>(r.minutesPerPerson??0)>minutes)&&minutes>0&&<p role="alert">Hay jornadas más largas que el servicio. Verifica preparación, montaje y cierre.</p>}
    {!!mismatch.length&&<p role="alert">Cambió lo solicitado en Lúdica. Revisa {mismatch.map(r=>r.description).join(", ")}.</p>}
    {scope.sumPeople>0&&!scope.staffCountPending&&numbers(/\b(\d+)\s+(?:facilitadores|consultores)\b/gi).some(n=>n>scope.sumPeople)&&
      <p role="alert">El texto menciona más personal del que tiene el presupuesto.</p>}
    {participants>0&&numbers(/\b(\d+)\s+participantes\b/gi).some(n=>n>participants)&&<p role="alert">El texto menciona más participantes que el aforo registrado.</p>}
    {scope.omitted>0&&<p role="alert">Hay textos económicos en los recursos. Corrígelos antes de incluirlos en la propuesta.</p>}
    {scope.lines.length>0&&<details><summary>Personal y materiales previstos ({scope.lines.length})</summary>
      <ul>{scope.lines.map((line,i)=><li key={i}>{line}</li>)}</ul></details>}
    {experience&&<p>{experience.description}</p>}
    <div className="rate-actions">
      {editable&&experience&&<button type="button" className="action-btn-primary" disabled={!canInsert}
        onClick={()=>{
          if((draft.phases.length||draft.methodology.trim())&&!window.confirm("Se actualizarán el título y el cronograma con los pasos de la experiencia. Se conservará la metodología escrita. ¿Continuar?"))return;
          change({title:experience.title,methodology:draft.methodology.includes(text)?draft.methodology:[draft.methodology.trim(),text].filter(Boolean).join("\n\n"),
            phases:experiencePhases(experience.steps,minutes)});
        }}>Usar idea y distribuir los {minutes} min</button>}
      <button type="button" className="action-btn-outline" onClick={()=>navigate("datos-cotizacion")}>Tiempo y aforo</button>
      {showBudget&&<button type="button" className="action-btn-outline" onClick={()=>navigate("presupuesto-cotizacion")}>Revisar presupuesto</button>}
    </div>
  </div>;
}
