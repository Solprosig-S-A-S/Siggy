import type {ProposalGenerationOptions} from "../types/proposal";
import type {BudgetExperience} from "./quoteBudget";
import type {quoteScope} from "./quoteScope";

// Only select fields that can help design the activity. Never serialize a quote,
// document layout, customer record or a budget row into a methodology request.
type Context = {
  company:string; nit:string; topic:string; participants:number; minutes:number; space:string;
  line:string; options:ProposalGenerationOptions; base?:string; experience?:BudgetExperience;
  resources?:ReturnType<typeof quoteScope>["resources"]; resourcesConfirmed?:boolean; teamMinutes?:number|null;
};

export function activityBrief(input:Context,references:string){
  const {topic,participants,minutes,space,line,experience,resources,resourcesConfirmed,teamMinutes}=input;
  const {sourceMode,strictness,instructions,approach}=input.options;
  const draft=sourceMode==="mejorar_actual"?input.options.currentDraft:undefined;
  const currentDraft=draft&&{
    title:draft.title,objective:draft.objective,specificObjectives:draft.specificObjectives,
    methodology:draft.methodology,expectedImpact:draft.expectedImpact,legalReference:draft.legalReference,
    requirements:draft.requirements,phases:draft.phases?.map(({fase,minuto_inicio,minuto_fin,objetivo_momento,descripcion_vivencial})=>
      ({fase,minuto_inicio,minuto_fin,objetivo_momento,descripcion_vivencial})),
  };
  const brief={
    topic,participants,minutes,space,line,options:{sourceMode,strictness,instructions,approach,currentDraft},
    experience:experience&&{title:experience.title,description:experience.description,steps:experience.steps},
    base:sourceMode==="catalogo_existente"?input.base:undefined,referencias:references||undefined,
    resources:resources?.filter(r=>r.kind==="personal"||r.kind==="material")
      .map(({kind,description,category,quantity,group,shift,level,minutesPerPerson})=>
        ({kind,description,category,quantity,group,shift,level,minutesPerPerson})),
    resourcesConfirmed,teamMinutes,
  };
  return cleanAiText(brief,[input.company,input.nit]);
}

export function cleanAiText<T>(brief:T,identifiers:string[]=[]):T {
  const known=identifiers.map(v=>v.trim()).filter(v=>v.length>=5);
  // Free text can contain copied contact details. This is a supplementary filter.
  return JSON.parse(JSON.stringify(brief,(_,v)=>{
    if(typeof v!=="string")return v;
    let text=v.replace(/\b[^\s@]+@[^\s@]+\.[^\s@]+/gu,"[correo]")
      .replace(/(?:\+?57[ .-]?)?\b3\d{2}[ .-]?\d{3}[ .-]?\d{4}\b/g,"[teléfono]");
    for(const literal of known)text=text.replaceAll(literal,"[cliente]");
    return text;
  })) as T;
}
