import type {CotizacionGuardadaRecord} from "../types/enterprise";

export type FieldControl = {
  event_id:string; quote_id:string|null; plans:number; unread:number; withdrawn:number; missing:number;
  fees:number|null; estimate:number|null; reports:number|null; spent:number|null; over_limit:number;
  duplicates:number; pending:number; claims:number|null; claimed_fees:number|null;
  claimed_transport:number|null; paid:number|null;
};
export type FieldTotals = {
  budgetFees?:number; budgetTravel?:number; planned?:number; estimated?:number; reported?:number;
  claimFees?:number; claimTravel?:number; paid?:number;
};

export function fieldIssues(row:FieldControl, started:boolean){
  const issues:string[]=[];
  if(row.withdrawn)issues.push("Campo · Revisar plan retirado");
  if(row.missing)issues.push("Campo · Apoyo sin plan vigente");
  if(row.unread)issues.push(started?"Campo · Visita iniciada sin confirmar lectura":"Campo · Lectura pendiente");
  if(row.duplicates)issues.push("Campo · Posible transporte repetido");
  if(row.over_limit)issues.push("Campo · Transporte sin cobertura suficiente");
  if(row.pending)issues.push("Campo · Viáticos por resolver");
  return issues;
}

// Never add a declared expense to its own claim, or charge the full bill to
// each quotation. These columns describe different stages of the same cost.
export function fieldTotals(rows:FieldControl[],quote?:CotizacionGuardadaRecord){
  function sum(key:"fees"|"estimate"|"spent"|"claimed_fees"|"claimed_transport"|"paid"){
    const values=rows.map(r=>r[key]).filter((v):v is number=>v!=null && Number.isFinite(v));
    return values.length?Math.round(values.reduce((a,b)=>a+b,0)*100)/100:undefined;
  }
  const totals:FieldTotals={
    budgetFees:Number.isFinite(quote?.subtotal_honorarios)?quote?.subtotal_honorarios:undefined,
    budgetTravel:Number.isFinite(quote?.costo_transporte)?quote?.costo_transporte:undefined,
    planned:sum("fees"),estimated:sum("estimate"),reported:sum("spent"),
    claimFees:sum("claimed_fees"),claimTravel:sum("claimed_transport"),paid:sum("paid"),
  };
  const issues:string[]=[];
  function compare(budget:number|undefined,amount:number|undefined,label:string){
    if(budget!=null && amount!=null && Math.round(amount*100)>Math.round(budget*100))
      issues.push("Campo · "+label+" por encima del presupuesto");
  }
  compare(totals.budgetFees,totals.planned,"Honorarios previstos");
  compare(totals.budgetFees,totals.claimFees,"Honorarios radicados");
  compare(totals.budgetTravel,totals.estimated,"Transporte previsto");
  compare(totals.budgetTravel,totals.reported,"Transporte declarado");
  compare(totals.budgetTravel,totals.claimTravel,"Transporte radicado");
  return {totals,issues};
}
