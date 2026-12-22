import {
  technicalAllocationHours,
  technicalMonthlyBalance,
  technicalOrderControl,
  type TechnicalPeriod,
  type TechnicalWorkspace,
} from "../../supabase/functions/_shared/technicalWorkflow";
import type { ModuleField } from "../../supabase/functions/_shared/technicalModules";
import { gps009Months } from "./technicalOfficialFormats";

const format=(value:number)=>value.toLocaleString("es-CO",{maximumFractionDigits:8});

// All edits in a paste belong to one plan. Check the combined result, including
// hours retained by an order after a cancellation.
export function planHourIssues(data:TechnicalWorkspace, edits:Map<string,number>){
  const issues=new Map<string,string>();
  if(!edits.size)return issues;
  const activities=data.activities.map(a=>edits.has(a.id)?{...a,plannedHours:edits.get(a.id)!}:a);
  const assigned=new Map<string,number>();
  for(const a of data.assignments)assigned.set(a.activityId,(assigned.get(a.activityId)??0)+technicalAllocationHours(data,a));
  const children=new Map<string,number>();
  for(const a of activities){
    if(a.parentId){
      const retained=a.status==="cancelled"?(assigned.get(a.id)??0):a.plannedHours;
      children.set(a.parentId,(children.get(a.parentId)??0)+retained);
    }
  }
  for(const a of activities){
    if(edits.has(a.id)){
      if(!Number.isFinite(a.plannedHours)||a.plannedHours<0||a.plannedHours>1e12)
        issues.set(a.id,"Usa horas válidas, por ejemplo 1,5.");
      else if((assigned.get(a.id)??0)>a.plannedHours+0.0001)
        issues.set(a.id,"Ya hay "+format(assigned.get(a.id)!)+" h asignadas o reconocidas. Ajusta primero la asignación.");
    }
    const detail=children.get(a.id);
    if(detail!=null&&detail>a.plannedHours+0.0001){
      const reason="Las subactividades suman "+format(detail)+" h y el plan admite "+format(a.plannedHours)+" h.";
      for(const item of activities)if((item.id===a.id||item.parentId===a.id)&&edits.has(item.id)&&!issues.has(item.id))
        issues.set(item.id,reason);
    }
  }
  const next={...data,activities};
  for(const order of data.orders){
    if(order.authorizedHours==null)continue;
    const affected=activities.filter(a=>a.orderId===order.id&&edits.has(a.id));
    if(!affected.length)continue;
    const used=technicalOrderControl(next,order).planned;
    if(used>order.authorizedHours+0.0001)for(const a of affected)if(!issues.has(a.id))
      issues.set(a.id,"Orden "+order.reference+" · "+format(used)+" de "+format(order.authorizedHours)+" h. Reduce "+format(used-order.authorizedHours)+" h.");
  }
  return issues;
}

// Only interpret Colombian grouping on explicit new input. Stored numeric strings
// and values from formulas always keep their canonical decimal representation.
export function pastedAmount(raw:string, currency=false){
  const trimmed=raw.trim();
  const hadCurrency=/(?:^|\s)COP\b|\$/i.test(trimmed);
  const text=trimmed
    .replace(/^(?:COP\s*)?\$?\s*([+-]?)\s*(?:COP\s*)?\$?\s*/i,"$1")
    .replace(/\s*COP$/i,"")
    .trim();
  if(/^[+-]?[1-9]\d{0,2}(?:\.\d{3}){2,}(?:,\d{1,8})?$/.test(text))
    return text.replaceAll(".","").replace(",",".");
  if(/^[+-]?[1-9]\d{0,2}\.\d{3},\d{1,8}$/.test(text))
    return text.replaceAll(".","").replace(",",".");
  if((currency||hadCurrency)&&/^[+-]?[1-9]\d{0,2}\.\d{3}$/.test(text))
    return text.replaceAll(".","");
  if(/^[+-]?\d+(?:,\d{1,8})?$/.test(text))
    return text.replace(",",".");
  if(hadCurrency&&/^[+-]?\d+(?:\.\d{1,8})?$/.test(text))
    return text;
  return raw;
}

export function rangeStatistics(points:{i:number;j:number}[],fields:ModuleField[],values?:Map<string,number|null>[]){
  if(!values)return "Revisa los datos para calcular la selección.";
  const amounts:number[]=[],quantities:number[]=[];
  let checks=0,marked=0;
  for(const {i,j} of points){
    const field=fields[j];
    const n=values[i]?.get(field.id);
    if(n==null)continue;
    if(field.kind==="check"){checks++;marked+=n;}
    else if(field.kind==="money"||field.currency)amounts.push(n);
    else quantities.push(n);
  }
  function stats(nums:number[],currency:boolean){
    if(!nums.length)return "";
    const sum=nums.reduce((s,v)=>s+v,0);
    const show=currency?(n:number)=>"$ "+n.toLocaleString("es-CO",{maximumFractionDigits:2}):format;
    const base=(currency?"COP":"Números")+" ("+nums.length+") · Suma "+show(sum);
    return nums.length>1?base+" · Promedio "+show(sum/nums.length):base;
  }
  return [stats(amounts,true),stats(quantities,false),checks?marked+" de "+checks+" casillas marcadas":""].filter(Boolean).join("  |  ")||"Sin valores numéricos";
}

export interface MonthlyControlRow {
  month:string;
  period?:TechnicalPeriod;
  authorized:number|null;
  draftAmount:number|null;
  reserve:number;
  fixedCosts:number;
  hours:number;
  fees:number;
  pendingRates:number;
  committedTotal:number|null;
  plannedBalance:number|null;
  additionalPaid:number;
  consultantPaid:number;
  operatingPaid:number;
  totalPaid:number;
  realBalance:number|null;
  hourlyCeiling:number|null;
}

export function monthlyControlBreakdown(data:TechnicalWorkspace):MonthlyControlRow[]{
  const activities=new Map(data.activities.map(a=>[a.id,a.month]));
  const allocations=new Map<string,{hours:number;cost:number;pendingRates:number}>();
  for(const a of data.assignments){
    const month=activities.get(a.activityId);
    if(!month)continue;
    const row=allocations.get(month)??{hours:0,cost:0,pendingRates:0};
    const h=technicalAllocationHours(data,a);
    row.hours+=h;
    row.cost+=h*(a.hourlyPay??0);
    if(h>0&&a.hourlyPay==null)row.pendingRates+=1;
    allocations.set(month,row);
  }
  const paidByMonth=new Map<string,{consultants:number;operating:number}>();
  for(const mov of data.finance){
    if(mov.status!=="paid")continue;
    if(mov.type!=="consultant_payment"&&mov.type!=="expense")continue;
    const bucket=paidByMonth.get(mov.month)??{consultants:0,operating:0};
    if(mov.type==="consultant_payment")bucket.consultants+=mov.amount;
    else bucket.operating+=mov.amount;
    paidByMonth.set(mov.month,bucket);
  }
  const periods=new Map(data.periods.map(p=>[p.month,p]));
  const ledger=new Map(technicalMonthlyBalance(data).map(row=>[row.month,row]));
  const months=new Set([
    ...gps009Months(data.core),
    ...periods.keys(),
    ...allocations.keys(),
    ...ledger.keys(),
  ]);
  return [...months].sort().map(month=>{
    const period=periods.get(month);
    const actual=ledger.get(month);
    const staff=allocations.get(month);
    const paid=paidByMonth.get(month)??{consultants:0,operating:0};
    const approved=Boolean(period?.approved&&period.authorizedAmount!=null);
    const authorized=approved?period!.authorizedAmount:null;
    const draftAmount=!approved&&period?.authorizedAmount!=null?period.authorizedAmount:null;
    const reserve=period?.reserveAmount??0;
    const fixedCosts=period?.fixedCosts??0;
    const hours=staff?.hours??0;
    const fees=staff?.cost??0;
    const pendingRates=staff?.pendingRates??0;
    const committedTotal=pendingRates>0?null:reserve+fixedCosts+fees;
    const plannedBalance=authorized==null||!period||committedTotal==null?null:authorized-committedTotal;
    const additionalPaid=actual?.additional??0;
    const totalPaid=actual?.expenses??0;
    const realBalance=authorized!=null&&actual?actual.balance:null;
    const hourlyCeiling=period?.approved&&period.hourlyCeiling!=null?period.hourlyCeiling:null;
    return {
      month,period,authorized,draftAmount,reserve,fixedCosts,hours,fees,pendingRates,
      committedTotal,plannedBalance,additionalPaid,
      consultantPaid:paid.consultants,operatingPaid:paid.operating,
      totalPaid,realBalance,hourlyCeiling,
    };
  });
}
