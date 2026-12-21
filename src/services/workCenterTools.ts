import { appStorage,captureAccountGuard } from "../lib/accountStorage";
import { settlementRows } from "./serviceSettlement";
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

export async function exportService(quote:Item,rows:Item[],today:string){
  if(quote.area!=="quote"||!quote.fieldTotals)throw new Error("Falta la conciliación del servicio.");
  const guard=captureAccountGuard();
  const excel=await import("xlsx");
  guard();
  const book=excel.utils.book_new();
  type Cell=string|number|undefined|null;
  function sheet(name:string,headers:string[],values:Cell[][],widths:number[]){
    const page=excel.utils.aoa_to_sheet([headers,...values]);
    page["!cols"]=headers.map((_,i)=>({wch:widths[i]??22}));
    page["!autofilter"]={ref:page["!ref"]!};
    excel.utils.book_append_sheet(book,page,name);
  }
  const linked=rows.filter(r=>r.serviceIds?.includes(quote.id)).sort((a,b)=>a.day.localeCompare(b.day));
  const t=quote.fieldTotals;
  const delta=(value?:number,budget?:number)=>value==null||budget==null?null:Math.round((value-budget)*100)/100;
  sheet("Servicio",["Dato","Valor"],[
    ["Corte",today],["Referencia",quote.code],["Empresa",quote.subtitle],["Servicio",quote.title],
    ["Estado",quote.state],["Horas cotizadas",quote.hours],["Avisos",quote.issues.join(" · ")],
    ["Pagado en estos conceptos COP",t.paid],["Cobertura","Solo honorarios y transporte. Se excluyen otros viáticos."],
    ["Lectura","Las etapas no se suman. Un campo vacío indica que falta el dato."],
    ["Alcance","La conciliación incluye los controles disponibles. Visitas muestra la agenda consultada."],
  ],[34,94]);
  sheet("Conciliación",["Etapa","Honorarios COP","Transporte COP","Diferencia honorarios COP","Diferencia transporte COP"],[
    ["Presupuesto aceptado",t.budgetFees,t.budgetTravel],
    ["Previsto",t.planned,t.estimated,delta(t.planned,t.budgetFees),delta(t.estimated,t.budgetTravel)],
    ["Declarado",null,t.reported,null,delta(t.reported,t.budgetTravel)],
    ["Radicado",t.claimFees,t.claimTravel,delta(t.claimFees,t.budgetFees),delta(t.claimTravel,t.budgetTravel)],
  ],[26,22,22,30,30]);
  sheet("Visitas",["Fecha","Visita","Estado","Planes","Por leer","Informes","Honorarios previstos COP","Transporte previsto COP",
    "Transporte declarado COP","Honorarios radicados COP","Transporte radicado COP","Pagado COP","Avisos"],
    linked.filter(r=>r.area==="visit").map(r=>[r.day,r.title,r.state,r.control?.plans,r.control?.unread,r.control?.reports,
      r.fieldTotals?.planned,r.fieldTotals?.estimated,r.fieldTotals?.reported,r.fieldTotals?.claimFees,r.fieldTotals?.claimTravel,
      r.fieldTotals?.paid,r.issues.join(" · ")]),[15,48,20,12,12,12,28,28,28,28,28,20,70]);
  // A bill can cover multiple clients. Never copy its full amount or other items.
  sheet("Cuentas",["Fecha","Referencia","Estado"],linked.filter(r=>r.area==="bill"&&r.state!=="BORRADOR")
    .map(r=>[r.day,r.title,r.state]),[16,36,26]);
  const s=quote.settlement;
  if(s){
    sheet("Cierre",["Concepto","Valor"],[
      ["Estado",s.blockers.length?"Pendiente":"Conciliado"],["Cotización aceptada COP",quote.amount],
      ...settlementRows(s).map(([name,value])=>[name+" COP",value]),["Margen operativo (%)",s.margin],
      ...s.blockers.map(reason=>["Pendiente",reason]),
      ["Alcance","Valores registrados. La utilidad operativa excluye impuestos indirectos. La caja usa importes brutos."],
    ],[32,86]);
    sheet("Movimientos",["Origen","Tipo","Documento","Importe COP","Neto COP","Pagado o cobrado COP"],
      s.documents.map(d=>[d.origin,d.kind,d.reference,d.amount,d.net,d.paid]),[38,18,32,20,20,27]);
    sheet("Historial complementario",["Versión","Fecha","Documento","Movimiento","Abonos acumulados COP","Referencia o motivo"],
      s.history.map(m=>[m.revision,m.day,m.reference,m.cancelled?"Anulación":m.entry!==m.revision?"Abono":m.kind==="invoice"?"Factura":"Gasto",m.paid,m.detail]),
      [12,15,30,17,28,48]);
  }
  excel.writeFile(book,"SIGGY-servicio-"+today+".xlsx",{compression:true});
}
