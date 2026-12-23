export function canLeaveLinePlan(){
  return window.dispatchEvent(new Event("siggy:leave-line-plan",{cancelable:true}));
}

export type Kind = "personal" | "transporte" | "hospedaje" | "material" | "otro";
export interface PlanRow {
  kind: Kind; label: string; quantity: number; cost: number; person: string;
  // An unsplit quotation may reserve the same time for several people.
  slots?: number;
  paid: number; recognized: number; returned: number; reference: string; settled: boolean;
}
export interface PlanSource {
  id: string; code: string; title: string; company: string; provider: string | null;
  budget: number; fees: number; travel: number; supplies: number; minutes: number | null; duration: number;
  coverage?: { transport: number | null; lodging: number | null } | null;
  revision: number; items: PlanRow[] | null;
  resources: Array<{kind:Kind; label:string; category:string; quantity:number; cost:number; minutes:number|null; rate:number|null}> | null;
}
export function resource(kind:Kind): PlanRow {
  return {kind,label:"",quantity:1,cost:0,person:"",paid:0,recognized:0,returned:0,settled:false,reference:""};
}
export function initialPlan(q:PlanSource):PlanRow[] {
  if(q.items) return q.items;
  const rows = (q.resources ?? []).map(r=>{
    const kind = r.kind==="otro" && /^(hospedaje|alojamiento)$/i.test((r.category ?? "").trim()) ? "hospedaje" : r.kind;
    const hours = kind==="personal" && r.minutes && r.rate ? r.quantity*r.minutes/60 : null;
    return {...resource(kind==="personal" && !hours ? "otro" : kind),label:r.label,
      quantity:hours ? hoursFromMinutes(r.quantity*r.minutes!) : r.quantity, cost:hours ? r.rate! : r.cost,
      ...(hours && r.quantity>1 ? {slots:r.quantity} : {})};
  });
  if(!rows.length) {
    if(q.fees) rows.push({...resource("otro"),label:"Honorarios por distribuir",cost:q.fees});
    if(q.travel) rows.push({...resource("transporte"),label:"Transporte",cost:q.travel});
    if(q.supplies) rows.push({...resource("material"),label:"Insumos por distribuir",cost:q.supplies});
  }
  return rows;
}
export const hoursFromMinutes=(minutes:number)=>Number((minutes/60).toFixed(4));
export const staffMinutes=(r:PlanRow)=>Math.round(r.quantity*60);
export const perPersonMinutes=(r:PlanRow)=>Math.round(staffMinutes(r)/(r.slots||1));
export const lineTotal=(r:PlanRow)=>r.kind==="personal"
  ? Math.round(perPersonMinutes(r)*r.cost/60)*(r.slots||1)
  : Math.round(r.quantity*r.cost*100)/100;

export function assignPerson(rows:PlanRow[],index:number,person:string,rate?:number){
  const row=rows[index];
  if(!row || row.kind!=="personal")return rows;
  const slots=row.slots||1;
  const assigned={...row,person,cost:row.cost||rate||0};
  if(slots===1||!person)return rows.map((r,i)=>i===index?assigned:r);
  if(row.paid||row.returned||row.settled||row.reference.trim())throw new Error("Revisa los pagos y soportes antes de dividir la partida.");
  const minutes=perPersonMinutes(row);
  const remaining={...row,slots:slots-1,quantity:hoursFromMinutes(minutes*(slots-1))};
  return [...rows.slice(0,index),{...assigned,quantity:hoursFromMinutes(minutes),slots:1},remaining,...rows.slice(index+1)];
}
export function planSummary(rows:PlanRow[]) {
  const sum=(get:(row:PlanRow)=>number)=>Math.round(rows.reduce((total,r)=>total+get(r),0)*100)/100;
  const planned=sum(lineTotal), paid=sum(r=>r.paid), returned=sum(r=>r.returned);
  const recognized=sum(r=>Math.min(r.recognized,r.paid));
  return {planned,paid,returned,recognized,net:sum(r=>r.paid-r.returned),pending:sum(r=>Math.min(r.paid,r.recognized)-r.returned),
    unreported:sum(r=>r.settled?0:r.paid),minutes:rows.reduce((n,r)=>n+(r.kind==="personal"?staffMinutes(r):0),0),
    exposure:sum(r=>Math.max(lineTotal(r),r.paid)-r.returned),
    transport:sum(r=>r.kind==="transporte"?r.paid:0),lodging:sum(r=>r.kind==="hospedaje"?r.paid:0)};
}
