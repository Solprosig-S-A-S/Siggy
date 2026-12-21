import type { ItemCuentaCobro } from "../types/enterprise";

export function billingHours(hours:number){
  return Number.isFinite(hours) ? hours.toLocaleString("es-CO",{maximumFractionDigits:4})+" h" : "—";
}

export function billingTime(item:ItemCuentaCobro){
  if(item.plan_revision!=null && Number.isFinite(item.horas)){
    return Math.round(item.horas*60)+" min asignados";
  }
  return billingHours(item.horas)+(item.technical_execution_id?" reconocidas":"");
}
