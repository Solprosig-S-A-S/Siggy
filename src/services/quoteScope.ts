import {scanPayloadForMonetaryLeakage} from "../../supabase/functions/_shared/proposalGuard";
import type {FaseCronograma} from "../types/enterprise";
import {normalizeProposalTimeline} from "./proposalStructure";
import {formatPersonnelDuration,type QuoteBudget,type BudgetRow,type RequestedQuoteRow} from "./quoteBudget";

// Explicit allow-list for proposal, AI and editable exports. Prices, staff names,
// travel origins and reimbursement references belong to the operational records.
export function quoteScope(plan:QuoteBudget|null,requests:RequestedQuoteRow[],minutes:number){
  const rows:Array<RequestedQuoteRow & Partial<BudgetRow>>=plan?.rows??requests;
  let omitted=0;
  const resources=rows.flatMap(r=>{
    if(r.kind!=="personal"&&r.kind!=="material")return [];
    const description=r.description.trim();
    if(!description)return [];
    const category=r.category??"";
    const group=r.group??"";
    const level=r.level??"";
    const shift=r.shift??"";
    if(!scanPayloadForMonetaryLeakage({description,category,group,level,shift}).passed){omitted++;return [];}
    const staff=r.kind==="personal"&&"staff" in r?r.staff:null;
    return [{kind:r.kind,description,category,quantity:r.quantity,group,level,shift,
      minutesPerPerson:r.kind!=="personal"?null:staff?staff.minutes:plan?null:minutes||null}];
  });
  const staff=resources.filter(r=>r.kind==="personal");
  const sumPeople=staff.reduce((sum,r)=>sum+(r.quantity??0),0);
  const complete=staff.every(r=>r.quantity!=null&&r.minutesPerPerson!=null);
  const teamMinutes=complete&&staff.length?staff.reduce((n,r)=>n+r.quantity!*r.minutesPerPerson!,0):null;
  const render=(r:typeof resources[number])=>[
    (r.quantity===null?"Cantidad pendiente":r.quantity+" ×")+" "+r.description,
    r.level!==r.description?r.level:"",r.group,r.shift,
    r.minutesPerPerson?formatPersonnelDuration(r.minutesPerPerson)+" por persona":""
  ].filter(Boolean).join(" · ");
  return {resources,omitted,sumPeople,teamMinutes,staffCountPending:staff.some(r=>r.quantity===null),
    lines:resources.map(render),team:staff.filter(r=>r.quantity!==null).map(render)};
}

// Preserve the authored activities. Normalize every boundary to a whole minute.
export function scaleQuotePhases(phases:FaseCronograma[],minutes:number){
  if(!phases.length)return [];
  const safe=phases.map(f=>({...f,minuto_inicio:0,minuto_fin:Math.max(1,Math.round(Number(f.minuto_fin)-Number(f.minuto_inicio))||1)}));
  return normalizeProposalTimeline(safe,Math.max(minutes,phases.length));
}

export function experiencePhases(steps:string[],minutes:number):FaseCronograma[]{
  return normalizeProposalTimeline(steps.map((step,i)=>({
    fase:"Actividad "+(i+1),objetivo_momento:"",descripcion_vivencial:step,minuto_inicio:i,minuto_fin:i+1,
  })),minutes);
}
