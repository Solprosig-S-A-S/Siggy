export function canLeaveLinePlan(){
  return window.dispatchEvent(new Event("siggy:leave-line-plan",{cancelable:true}));
}

export type Kind = "personal" | "transporte" | "hospedaje" | "material" | "otro";
export interface PlanRow {
  kind: Kind; label: string; quantity: number; cost: number; person: string;
  // An unsplit quotation may reserve the same time for several people.
  slots?: number;
  // A flat fee has a known total but no confirmed hourly rate.
  flatFee?: boolean;
  paid: number; recognized: number; returned: number; reference: string; settled: boolean;
}
export interface TeamCommitment {
  minutes:number;
  fees:number;
  travel?:number;
  missingRate?:boolean;
  approvedFixed?:number;
  reserve?:number;
}
export interface PlanSource {
  field?:TeamCommitment;
  id: string; code: string; title: string; company: string; provider: string | null;
  budget: number; fees: number; travel: number; supplies: number; minutes: number | null; duration: number;
  authorized?: boolean;
  total?:number; net?:number;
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
      ...(kind==="personal"&&!hours ? {flatFee:true} : {}),
      ...(hours && r.quantity>1 ? {slots:r.quantity} : {})};
  });
  if(!rows.length) {
    if(q.fees) rows.push({...resource("otro"),label:"Honorarios por distribuir",cost:q.fees,flatFee:true});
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
  if(row.person===person)return rows;
  if(row.paid||row.returned||row.settled||row.reference.trim())throw new Error("Revisa los pagos y soportes antes de cambiar de persona.");
  const assigned={...row,person,cost:person && rate && rate>0 ? rate : 0};
  if(slots===1||!person)return rows.map((r,i)=>i===index?assigned:r);

  const minutes=perPersonMinutes(row);
  const remaining={...row,slots:slots-1,quantity:hoursFromMinutes(minutes*(slots-1))};
  return [...rows.slice(0,index),{...assigned,quantity:hoursFromMinutes(minutes),slots:1},remaining,...rows.slice(index+1)];
}
export function isFlatFee(r:PlanRow) {
  return r.kind==="otro" && (r.flatFee===true || (r.flatFee==null && r.label==="Honorarios por distribuir"));
}
// Compare the whole service, independently of the month or order selected in the workbook.
export function planSummary(rows:PlanRow[],team?:TeamCommitment) {
  const sum=(get:(row:PlanRow)=>number)=>Math.round(rows.reduce((total,r)=>total+get(r),0)*100)/100;
  const planned=sum(lineTotal), paid=sum(r=>r.paid), returned=sum(r=>r.returned);
  const recognized=sum(r=>Math.min(r.recognized,r.paid));
  const gross=(r:PlanRow)=>Math.max(lineTotal(r),r.paid);
  const fees=sum(r=>r.kind==="personal"||isFlatFee(r)?gross(r):0);
  const travel=sum(r=>r.kind==="transporte"?gross(r):0);
  const other=sum(r=>r.kind!=="personal"&&r.kind!=="transporte"&&!isFlatFee(r)?gross(r):0);
  const minutesPlanned=rows.reduce((n,r)=>n+(r.kind==="personal"?staffMinutes(r):0),0);
  const reservedFees=Math.max(fees,team?.fees??0);
  const reservedTravel=Math.max(travel,team?.travel??0);
  const netCosts=Math.round(reservedTravel*100)+Math.round(other*100)-Math.round(returned*100);
  const exposure=(Math.round(reservedFees*100)+Math.max(netCosts,Math.round((team?.approvedFixed??0)*100))
    +Math.round((team?.reserve??0)*100))/100;
  return {planned,paid,returned,recognized,minutesPlanned,fees,travel,net:sum(r=>r.paid-r.returned),pending:sum(r=>Math.min(r.paid,r.recognized)-r.returned),
    unreported:sum(r=>r.settled?0:r.paid),minutes:Math.max(minutesPlanned,team?.minutes??0),exposure,
    transport:sum(r=>r.kind==="transporte"?r.paid:0),lodging:sum(r=>r.kind==="hospedaje"?r.paid:0)};
}
