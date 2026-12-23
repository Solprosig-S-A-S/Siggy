import type {PlanRow} from "./linePlanning";

export type VisitSlot={id:string;worker:string;capacity:number;start:string;finished:boolean;minutes:number|null;travel:number|null;rate:number|null};
// Integer apportionment with deterministic remainder. The ordering comes from
// the calendar or the coordinator's selection. No cumulative rounding drift.
export function portions(total:number,weights:number[]){
  const sum=weights.reduce((a,b)=>a+b,0);
  if(!Number.isSafeInteger(total)||total<0||!sum||weights.some(w=>w<0||!Number.isFinite(w)))return [];
  let used=0,acc=0;
  return weights.map(weight=>{
    acc+=weight;
    const next=Math.round(total*acc/sum),part=next-used;
    used=next;
    return part;
  });
}

export function divideVisits(slots:VisitSlot[],worker:string,event:string,minutes:number|null,travel:number|null){
  const team=slots.filter(s=>s.worker===worker);
  const open=team.filter(s=>s.minutes==null&&!s.finished&&s.capacity>0);
  const i=open.findIndex(s=>s.id===event);
  const spent=team.reduce((n,s)=>n+(s.minutes??0),0);
  const reserved=team.reduce((n,s)=>n+(s.travel??0),0);
  const capacity=open.reduce((n,s)=>n+s.capacity,0);
  const left=minutes===null?null:minutes-spent;
  const money=travel===null?null:travel-reserved;
  const warnings:string[]=[];
  if(team.some(s=>s.finished&&s.minutes==null))warnings.push("Hay una visita terminada sin plan vigente. Revisa el reparto.");
  if(left!=null&&left>capacity)warnings.push("Quedan "+(left-capacity)+" min sin espacio en agenda.");
  if(left!=null&&left<0)warnings.push("El tiempo publicado supera el plan individual.");
  if(money!=null&&money<0)warnings.push("El transporte publicado supera el plan individual.");
  const blocked=i<0||team.some(s=>s.finished&&s.minutes==null);
  return {warnings,open:open.length,spent,reserved,
    minutes:blocked||left==null||left<=0?null:portions(Math.min(left,capacity),open.map(s=>s.capacity))[i]??null,
    travel:blocked||money==null||money<0?null:portions(money,open.map(()=>1))[i]??null};
}

export type Material={key:string;label:string;quantity:number|null};
export type Stock={sku:string;name:string;unit:string;stock:number;minimum:number;reserved:number;requested:number;delivered:number};
export type Warehouse={items:Stock[];links:Record<string,{sku:string;label:string}>};
export const fold=(s:string)=>s.normalize("NFD").replace(/[\u0300-\u036f]/g,"").trim().toLowerCase().replace(/\s+/g," ");
export function stockNeeds(materials:Material[],source:Warehouse){
  const totals=new Map<string,{stock:Stock;quantity:number;unknown:boolean}>();
  const links=materials.map(m=>{
    const link=source.links[m.key];
    const matches=source.items.filter(s=>fold(s.name)===fold(m.label)||fold(s.sku)===fold(m.label));
    const stock=link&&link.label===m.label?source.items.find(s=>s.sku===link.sku):undefined;
    if(stock){
      const g=totals.get(stock.sku)??{stock,quantity:0,unknown:false};
      g.quantity+=m.quantity??0;
      g.unknown||=m.quantity==null;
      totals.set(stock.sku,g);
    }
    return {...m,stock,suggested:matches.length===1?matches[0]:undefined,previous:link?.sku};
  });
  const items=[...totals.values()].map(({stock:s,quantity,unknown})=>{
    const available=Math.max(0,s.stock-s.reserved);
    const gap=unknown?null:Math.max(0,quantity-s.delivered-available);
    return {...s,quantity:unknown?null:quantity,available,gap,
      toOrder:unknown?null:Math.max(0,Math.min(available,quantity-s.delivered)-s.requested),
      safety:s.stock-s.reserved-Math.max(s.requested,quantity-s.delivered)<s.minimum};
  });
  return {links,items,missing:links.filter(x=>!x.stock||x.quantity==null).length};
}

export interface Outcome {
 key:string;title:string|null;size:number;duration:number;date:string;reports:number;improve:number;resources:number;
 worked:number;minutes:number|null;rating:number|null;complaints:number;paid:number|null;budget:number|null;
}
export function learningSummary(samples:Outcome[]){
  const ratios=samples.filter(s=>s.paid!=null&&s.paid>0&&s.budget!=null&&s.budget>0)
    .map(s=>s.paid!/s.budget!).sort((a,b)=>a-b);
  const mid=Math.floor(ratios.length/2);
  const median=ratios.length<3?null:(ratios[mid]+ratios[Math.floor((ratios.length-1)/2)])/2;
  const ranked=samples.filter(s=>s.title&&s.rating!=null&&s.rating>=4&&!s.complaints&&
    (s.reports===0||s.improve<s.reports))
    .sort((a,b)=>b.rating!-a.rating!||a.improve-b.improve||b.worked-a.worked);
  const sum=(key:"reports"|"improve"|"resources"|"worked")=>samples.reduce((n,s)=>n+s[key],0);
  const signals={completed:samples.length,reports:sum("reports"),improvements:sum("improve"),
    missingMaterials:sum("resources"),positiveFeedback:sum("worked"),rated:samples.filter(s=>s.rating!=null).length};
  return {signals,ranked,median,count:ratios.length,low:ratios[0],high:ratios.at(-1)};
}
export type Comparison={line:string;provider:string|null;coverage?:{transport?:number|null;lodging?:number|null}|null;
  budget:number|null;revision:number|null;items:PlanRow[];excluded:boolean};
export function recovery(rows:PlanRow[]){
  const byKind=(kind:PlanRow["kind"])=>{
    const items=rows.filter(r=>r.kind===kind);
    const sum=(get:(r:PlanRow)=>number)=>items.reduce((n,r)=>n+Math.round(get(r)*100),0)/100;
    return {paid:sum(r=>r.paid),recognized:sum(r=>r.recognized),returned:sum(r=>r.returned),
      pending:sum(r=>Math.max(0,Math.min(r.recognized,r.paid)-r.returned)),net:sum(r=>r.paid-r.returned)};
  };
  return {transport:byKind("transporte"),lodging:byKind("hospedaje")};
}

export function planAlerts(items:PlanRow[],limit:{fees:number;travel:number;duration:number;minutes:number|null}){
 const warnings:string[]=[];
 const personnel=items.filter(r=>r.kind==="personal");
 const people=new Map<string,number>();
 let fees=0;
 for(const row of personnel){
   const minutes=Math.round(row.quantity*60);
   const slots=row.slots||1;
   fees+=Math.round(Math.round(minutes/slots)*row.cost/60)*slots;
   if(row.person)people.set(row.person,(people.get(row.person)??0)+minutes);
 }
 if(fees>limit.fees)warnings.push("Los honorarios superan la partida de personal.");
 if(limit.minutes!=null&&!personnel.length&&limit.minutes>0)warnings.push("Hay horas cotizadas sin tareas de personal.");
 if(limit.duration>0&&[...people.values()].some(m=>m>limit.duration))warnings.push("Una persona supera la duración del servicio. Revisa si requiere varias visitas.");
 const trips=items.filter(r=>r.kind==="transporte");
 if(trips.reduce((a,r)=>a+r.cost*r.quantity,0)>limit.travel+.005)warnings.push("El transporte previsto supera la partida cotizada.");
 if(trips.some(r=>r.person&&!people.has(r.person)))warnings.push("Hay un transporte asignado a alguien sin tarea en el equipo.");
 if(trips.some(r=>!r.person&&r.cost>0))warnings.push("Hay viajes compartidos sin repartir. No se cargarán automáticamente a cada persona.");
 const seen=new Set<string>();
 for(const r of items){
   const key=fold(r.reference);
   if(r.paid&&key&&seen.has(key)){warnings.push("Revisa el soporte repetido. Puede corresponder a un gasto dividido.");break;}
   if(r.paid&&key)seen.add(key);
 }
 return warnings;
}
export function shareTravel(rows:PlanRow[],index:number){
 const trip=rows[index];
 const people=[...new Set(rows.filter(r=>r.kind==="personal"&&r.person).map(r=>r.person))];
 if(!trip||trip.kind!=="transporte"||trip.person||trip.paid||trip.recognized||trip.returned||trip.reference.trim()||trip.settled||!people.length)return rows;
 const total=Math.round(trip.quantity*trip.cost*100)/100;
 if(!Number.isSafeInteger(total)||total<people.length)return rows;
 const parts=portions(total,people.map(()=>1));
 return [...rows.slice(0,index),...people.map((person,i)=>({...trip,person,quantity:1,cost:parts[i]})),...rows.slice(index+1)];
}
