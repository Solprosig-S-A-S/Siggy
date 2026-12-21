import { appStorage,captureAccountGuard } from "../lib/accountStorage";
import { requestGeminiJson } from "./geminiClient";
import { sections,triggers,validWatch,fold,localDay,matchWatch, type Area,type Item,type Trigger,type Watch } from "./workCenter";

export type Filters={area:Area|"all"; client:string; state:string; query:string; from:string; to:string; mode:"all"|"issues"|"stars"|"rules"|"recent"};
export const startFilters:Filters={area:"all",client:"",state:"",query:"",from:"",to:"",mode:"all"};
export type Settings={stars:string[];recent:string[];compact:boolean;rules:Watch[];views:{name:string;filters:Filters}[];buffer:number;order:Area[]};
export const initial:Settings={stars:[],recent:[],compact:false,rules:[],views:[],buffer:0,order:[]};
const key="work-center-v1";
export const readWork=()=>appStorage.getItem(key);
export function parseWork(raw:string|null,areas:Area[],allowed:Trigger[]):Settings{
  if(!raw)return initial;
  const parsed=JSON.parse(raw) as Settings;
  if(!parsed || ![parsed.stars,parsed.recent,parsed.order].every(a=>Array.isArray(a)&&a.every(s=>typeof s==="string"))||
    typeof parsed.compact!=="boolean" || !Number.isInteger(parsed.buffer)||parsed.buffer<0||parsed.buffer>240||
    !Array.isArray(parsed.rules)||parsed.rules.length>40||!parsed.rules.every(w=>validWatch(w,allowed))||
    !Array.isArray(parsed.views)||!parsed.views.every(v=>typeof v.name==="string"&&v.filters&&
      Object.keys(startFilters).every(k=>typeof v.filters[k as keyof Filters]==="string")&&
      (v.filters.area==="all"||areas.includes(v.filters.area))))throw new Error("Preferencias dañadas");
  return {...parsed,order:[...new Set(parsed.order.filter(k=>areas.includes(k)))]};
}
export function saveWork(base:string|null,value:Settings){
  if(readWork()!==base)throw new Error("Los ajustes cambiaron en otra ventana. Vuelve a abrir el centro para actualizarlos.");
  const next=JSON.stringify(value);
  appStorage.setItem(key,next);
  return next;
}
export function selectWork(rows:Item[],filters:Filters,settings:Settings,today:string){
  const words=fold(filters.query).split(/\s+/);
  return rows.filter(r=>{
    if(filters.area!=="all"&&r.area!==filters.area || filters.client&&!r.companies.includes(filters.client)||
       filters.state&&filters.state!==r.state ||filters.from&&r.day<filters.from ||filters.to&&(!r.day||r.day>filters.to))return false;
    if(filters.mode==="issues"&&!r.issues.length ||filters.mode==="stars"&&!settings.stars.includes(r.key)||
       filters.mode==="recent"&&!settings.recent.includes(r.key)||
       filters.mode==="rules"&&!settings.rules.some(w=>matchWatch(w,r,today)))return false;
    const text=fold([r.title,r.subtitle,r.code,r.state,r.day,r.contact,r.message?.body,...r.issues,...r.stock?.map(s=>s.name)??[]].join(" "));
    return words.every(w=>text.includes(w));
  });
}
export const dayOffset=(today:string,n:number)=>localDay(Date.parse(today+"T12:00:00Z")+n*86400000);
export const hasAmount=(k:Trigger)=>["follow","due","visit","pending","bill","charge"].includes(k);
export function ruleFromAnswer(a:unknown,allowed:Trigger[],text:string):Watch{
  const input=a as Partial<Watch> & {compatible?:boolean};
  if(input?.compatible!==true)throw new Error("Esta petición excede las reglas disponibles. Configura una condición y revisa su vista previa.");
  const {name,amount,effect,metric}=input;
  const rule={name,amount,effect,metric,id:crypto.randomUUID(),enabled:true} as Watch;
  if(!validWatch(rule,allowed))throw new Error("El resultado requiere revisión manual.");
  if(hasAmount(rule.metric)){
    const numbers=text.match(/\d+(?:\.\d{3})*/g);
    if(numbers?.length!==1||Number(numbers[0].replaceAll(".",""))!==rule.amount || /-\s*\d/.test(text))
      throw new Error("Comprueba la cifra. Escribe el número de días o el importe completo en pesos.");
  }
  return rule;
}
export async function askWatch(text:string,allowed:Trigger[]){
  const guard=captureAccountGuard();
  const reply=await requestGeminiJson(
    "Convierte la petición en una regla personal de seguimiento. Solo se puede avisar (alert) o destacar (star) al consultar el centro. Una condición. Para follow, bill, pending son días transcurridos como mínimo. Para due y visit son días restantes como máximo. Para charge es saldo mayor al importe en pesos. Para el resto usa amount 0. No inventes umbrales. Para acciones o condiciones no admitidas devuelve compatible=false. Nombre corto en español. "+JSON.stringify(allowed.map(k=>[k,triggers[k]])),
    [{text}],{type:"object",required:["compatible","name","metric","amount","effect"],properties:{
      compatible:{type:"boolean"},name:{type:"string"},metric:{type:"string",enum:allowed},amount:{type:"integer"},effect:{type:"string",enum:["alert","star"]}}});
  guard();
  return ruleFromAnswer(reply,allowed,text);
}

export async function exportSelection(rows:Item[],withMoney:boolean,today:string){
  const guard=captureAccountGuard();
  const excel=await import("xlsx");
  guard();
  const header=["Área","Fecha","Referencia","Asunto","Detalle","Estado","Avisos","Horas",...(withMoney?["Monto completo COP","Transporte COP","Por cobrar COP","Cobrado COP"]:[])];
  const body=rows.map(r=>[sections[r.area],r.day,r.code??"",r.title,r.subtitle,r.state,r.issues.join(" · "),r.hours??null,
    ...(withMoney?[r.amount??null,r.transport??null,r.balance??null,r.received??null]:[])]);
  const sheet=excel.utils.aoa_to_sheet([header,...body]);
  sheet["!cols"]=header.map((_,i)=>({wch:[18,14,24,45,50,24,42,12][i]||22}));
  sheet["!autofilter"]={ref:sheet["!ref"]!};
  const book=excel.utils.book_new();
  excel.utils.book_append_sheet(book,sheet,"Selección");
  excel.writeFile(book,"SIGGY-"+today+".xlsx",{compression:true});
}
