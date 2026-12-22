import type { CotizacionGuardadaRecord, DinamicaRagItem, FaseCronograma } from "../types/enterprise";
import type { StructuredProposalDraft } from "../types/proposal";

export type Stage = { id:string; name:string; minutes:number; goal:string; action:string; materials:string };
export const newStage = (minutes:number):Stage => ({
  id:crypto.randomUUID(), name:"", minutes, goal:"", action:"", materials:""
});

export function buildStages(stages:Stage[], duration:number):FaseCronograma[] {
  let cursor=0;
  const phases=stages.map(({name,minutes,goal,action,materials},i)=>{
    if(!name.trim() || !goal.trim() || !action.trim() || !Number.isInteger(minutes) || minutes<1)
      throw Error("Completa el nombre, los minutos, el objetivo y la actividad del paso "+(i+1)+".");
    const start=cursor;
    cursor+=minutes;
    return {fase:name.trim(),minuto_inicio:start,minuto_fin:cursor,objetivo_momento:goal.trim(),
      descripcion_vivencial:action.trim()+(materials.trim()?"\nMateriales · "+materials.trim():"")};
  });
  if(stages.length && cursor!==duration) throw Error("Las etapas suman "+cursor+" min. Deben sumar "+duration+" min.");
  return phases;
}

export function experienceBrief(row:DinamicaRagItem){
  if(!row.fases_cronograma?.length)return row.descripcion_metodologica;
  const phases=row.fases_cronograma.map(p=>[p.fase,p.minuto_fin-p.minuto_inicio+" min",p.objetivo_momento,p.descripcion_vivencial].join(" · "));
  return row.descripcion_metodologica+"\nEtapas de referencia para adaptar a la duración y los recursos confirmados\n"+phases.join("\n").slice(0,6500);
}

export function reviewCandidate(q:CotizacionGuardadaRecord) {
  if(q.linea_operativa!=="LUDICA_VIVENCIAL" || !["APROBADO_LIDER","DESPACHADO","EJECUTADO_AUDITADO"].includes(q.estado)) return;
  const p=q.propuesta_tecnica_payload, f=p?.ficha_metodologica as Record<string,unknown>|undefined;
  const clean=(value:unknown)=>{
    if(typeof value!=="string")return "";
    let text=value;
    for(const id of [q.empresa_nombre,q.empresa_nit,q.contacto_email,q.facilitador_nombre,q.gestor_sura_email]){
      if(id && id.trim().length>=3)text=text.replaceAll(new RegExp(id.trim().replace(/[.*+?^${}()|[\]\\]/g,"\\$&"),"gi"),"…");
    }
    return text.replace(/\S+@\S+/g,"…").trim();
  };
  const timeline=p?.cronograma_minutos??p?.cronograma;
  const stages:Stage[]=[];
  if(Array.isArray(timeline))for(const step of timeline){
    if(!step || typeof step!=="object")continue;
    const minutes=step.minuto_fin-step.minuto_inicio;
    stages.push({...newStage(Number.isInteger(minutes)&&minutes>0?minutes:0),name:clean(step.fase),
      goal:clean(step.objetivo_momento),action:clean(step.descripcion_vivencial)});
  }
  return {title:clean(f?.titulo_intervencion??p?.titulo),objective:clean(f?.objetivo_general_pedagogico??p?.objetivo),
    method:clean(f?.metodologia_vivencial_detalle??p?.metodologia),topic:clean(q.tematica),stages};
}

const words=(s:string)=>s.toLowerCase().normalize("NFD").replace(/\p{M}/gu,"").match(/[a-z0-9]+/g)??[];
function phrases(text:string){
  const w=words(text);
  return new Set(w.slice(4).map((_,i)=>w.slice(i,i+5).join(" ")));
}
export function editorialReview(d:StructuredProposalDraft, catalog:DinamicaRagItem[], line:string, minutes:number){
  const hints:string[]=[];
  const draft=phrases(d.methodology);
  let best=0, match="";
  if(draft.size)for(const row of catalog){
    if(line!=="MIXTA" && row.linea!==(line==="NO_LUDICA"?"TECNICA_HIGIENE":"LUDICA_VIVENCIAL"))continue;
    const method=row.descripcion_metodologica||"";
    if(method.trim()===d.methodology.trim()){best=draft.size;match=row.titulo;break;}
    if(draft.size<12)continue;
    const source=phrases(method);
    let hits=0;
    for(const fragment of draft)if(source.has(fragment))hits++;
    if(hits>best){best=hits;match=row.titulo;}
  }
  if(best/draft.size>=0.45) hints.push("Hay frases muy similares a «"+match+"». Revisa los ejemplos y adáptalos al grupo.");
  const descriptions=d.phases.map(p=>words(p.descripcion_vivencial).join(" ")).filter(Boolean);
  if(new Set(descriptions).size<descriptions.length)hints.push("Hay pasos con la misma descripción. Diferencia la tarea de cada etapa.");
  if(d.phases.some((p,i)=>p.minuto_inicio!==(i?d.phases[i-1].minuto_fin:0)||p.minuto_fin<=p.minuto_inicio)
      ||d.phases.at(-1)?.minuto_fin!==minutes)hints.push("Ajusta los tiempos para cubrir "+minutes+" minutos sin huecos ni cruces.");
  if(!d.objective.trim()||!d.methodology.trim()||!d.expectedImpact.trim())hints.push("Completa el objetivo, la metodología y el resultado esperado.");
  if(d.materialesSugeridosIA?.some(m=>!m.cantidad_sugerida))hints.push("Hay materiales sugeridos sin cantidad. Verifica los recursos en Presupuesto.");
  return hints;
}
