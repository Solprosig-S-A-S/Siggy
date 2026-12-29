import type { TechnicalWorkspace } from "./technicalWorkflow.ts";
import {calculateModule,isNumericField,type TechnicalModule} from "./technicalModules.ts";

import {monthlyAllocations,plannedBalanceFor} from "./technicalProjection.ts";

export const ruleMetrics = {
  previsto:"009 · Saldo previsto (COP)", porcentajePrevisto:"009 · Saldo previsto (%)",
  celda:"Celda numérica con nombre",
  saldo: "009 · Saldo mensual de caja (COP)", porcentaje: "009 · Saldo mensual de caja (%)",
  reserva: "009 · Reserva del mes (COP)", egresos: "009 · Egresos pagados (COP)",
  atraso: "003 · Días de atraso de cada actividad", sinAsignar: "011 · Actividades sin consultor",
  reconocidas: "004 · Horas aprobadas del proyecto", avance:"005 · Horas reconocidas sobre el plan vigente (%)",
  documentos: "001 · Asignaciones sin soporte aprobado", revision: "004 · Ejecuciones pendientes de revisión",
  tarifas: "009 · Asignaciones sin tarifa", ordenes:"003 · Órdenes provisionales",
};
export const ruleActions = { alert:"Avisar", mark:"Resaltar en la hoja", task:"Mostrar tarea pendiente", block:"Impedir el cierre", indicator:"Actualizar indicador" };
export const comparisons = ["<","<=","=",">=",">"] as const;
export type Rule = {id:string; name:string; metric:keyof typeof ruleMetrics; variable?:string; operator:typeof comparisons[number];
  threshold:number; action:keyof typeof ruleActions; enabled:boolean};
export type RuleSet = {version:number; items:Rule[]};
export function validateRules(set:RuleSet) {
  const ids=new Set<string>();
  if(!set || Object.keys(set).some(k=>!["version","items"].includes(k)) ||
    !Number.isSafeInteger(set.version) || set.version<1 || !Array.isArray(set.items) || set.items.length>40)
    throw new Error("Revisa la versión y el límite de 40 automatizaciones.");
  for(const r of set.items) {
    if(!r || typeof r.id!=="string" || !/^[0-9a-f-]{36}$/i.test(r.id) || ids.has(r.id) ||
       typeof r.name!=="string" || !r.name.trim() || r.name.length>160 || typeof r.enabled!=="boolean" ||
       !Number.isFinite(r.threshold) || Math.abs(r.threshold)>Number.MAX_SAFE_INTEGER ||
       typeof r.metric!=="string" || !Object.hasOwn(ruleMetrics,r.metric) || !comparisons.includes(r.operator) ||
       typeof r.action!=="string" || !Object.hasOwn(ruleActions,r.action) ||
       (r.metric==="celda"?typeof r.variable!=="string"||!/^[a-z][a-z0-9_]{0,39}$/i.test(r.variable):r.variable!==undefined) ||
       Object.keys(r).some(k=>!["id","name","metric","variable","operator","threshold","action","enabled"].includes(k)))
      throw new Error("Revisa el nombre, la condición y la acción de la automatización.");
    ids.add(r.id);
  }
}
export function namedInputs(tables:TechnicalModule[]){
  return tables.filter(m=>!m.restricted).flatMap(m=>Object.entries(m.annotations??{}).flatMap(([key,meta])=>{
    const [row,id]=key.split("/");
    const field=m.fields.find(f=>f.id===id);
    const i=m.rows.findIndex(r=>r.id===row);
    return meta.alias&&field&&isNumericField(field)&&i>=0?[{m,i,id,name:meta.alias.toUpperCase()}]:[];
  }));
}
export function matches(n:number,op:Rule["operator"],v:number) {
  // Absorb the floating-point noise of sums such as 0.1 + 0.2 without masking cents.
  const tolerance=Math.min(1e-8,Number.EPSILON*4*Math.max(1,Math.abs(n),Math.abs(v)));
  const delta=Math.abs(n-v)<=tolerance?0:n-v;
  return op==="<"?delta<0:op==="<="?delta<=0:op==="="?delta===0:op===">="?delta>=0:delta>0;
}
export function missingRates(data:TechnicalWorkspace) {
  const retained=new Set(data.executions.filter(e=>e.review==="approved" && (e.recognizedHours??0)>0).map(e=>e.assignmentId));
  return data.assignments.filter(a=>a.hourlyPay==null && (a.status!=="cancelled"||retained.has(a.id))).length;
}
export function evaluateRules(data:TechnicalWorkspace, today:string, rules=data.projectData?.automations?.items ?? []) {
  if (!rules.length) return [];
  const metrics=new Map<Rule["metric"],{value:number;label:string;section:string;id:string}[]>();
  function add(key:Rule["metric"],value:number,section:string,label="",id="") {
    if(!metrics.has(key))metrics.set(key,[]);
    metrics.get(key)!.push({value,label,section,id});
  }
  const allocations=monthlyAllocations(data);
  for (const p of data.periods) {
    if (!p.approved || p.authorizedAmount==null) continue;
    let income=p.authorizedAmount,paid=0;
    for (const f of data.finance) if(f.month===p.month && f.status==="paid") {
      if(f.type==="additional_resource")income+=f.amount;
      if(f.type==="expense" || f.type==="consultant_payment")paid+=f.amount;
    }
    const staff=allocations.get(p.month);
    const forecast=plannedBalanceFor(p.authorizedAmount,p.reserveAmount,p.fixedCosts,staff?.cost??0,staff?.pendingRates??0);
    if(forecast!=null){
      add("previsto",forecast,"budget",p.month,p.id);
      if(p.authorizedAmount>0)add("porcentajePrevisto",forecast*100/p.authorizedAmount,"budget",p.month,p.id);
    }
    add("saldo",income-paid,"budget",p.month,p.id);
    if(income>0)add("porcentaje",(income-paid)*100/income,"budget",p.month,p.id);
    add("egresos",paid,"budget",p.month,p.id);
    add("reserva",p.reserveAmount,"budget",p.month,p.id);
  }
  const live=data.assignments.filter(a=>a.status!=="cancelled");
  const assigned=new Set(live.map(a=>a.activityId));
  const parents=new Set(data.activities.map(a=>a.parentId));
  const recognized=new Map<string,number>();
  const byId=new Map(data.assignments.map(a=>[a.id,a.activityId]));
  let done=0,plan=0,unassigned=0;
  for(const e of data.executions) if(e.review==="approved" && e.outcome!=="cancelled"){
    const id=byId.get(e.assignmentId);
    if(id)recognized.set(id,(recognized.get(id)??0)+(e.recognizedHours??0));
    done+=e.recognizedHours??0;
  }
  for (const a of data.activities) {
    if(a.status==="cancelled") continue;
    if(!a.parentId)plan+=a.plannedHours;
    if(parents.has(a.id) || a.status!=="planned")continue;
    if(!assigned.has(a.id))unassigned++;
    if(a.plannedHours>0 && matches(recognized.get(a.id)??0,">=",a.plannedHours))continue;
    const due=a.dueDate || a.scheduledDate;
    if(due && due<today)add("atraso",(Date.parse(today)-Date.parse(due))/86400000,"plan",a.title,a.id);
  }
  add("sinAsignar",unassigned,"assignments");
  add("reconocidas",done,"execution");
  if(plan>0)add("avance",done*100/plan,"reports");
  add("revision",data.executions.filter(e=>e.review==="pending").length,"execution");
  add("tarifas",missingRates(data),"assignments");
  add("ordenes",data.orders.filter(o=>o.status==="provisional").length,"orders");
  add("documentos",live.filter(a=>a.requiredDocumentType && !data.documents.some(d=>d.status==="approved" &&
    d.type===a.requiredDocumentType && (d.assignmentId===a.id || d.type==="weekly_report" && d.coveredAssignmentIds?.includes(a.id)))).length,"documents");
  if(rules.some(r=>r.enabled&&r.metric==="celda")){
    const tables=data.projectData?.modules??[];
    const named=namedInputs(tables);
    const results=new Map<string,ReturnType<typeof calculateModule>["values"]>();
    const counts=new Map<string,number>();
    for(const {name} of named)counts.set(name,(counts.get(name)??0)+1);
    for(const {m,i,id,name} of named){
      if(counts.get(name)!==1 || !rules.some(r=>r.enabled && r.variable?.toUpperCase()===name))continue;
      if(!results.has(m.id))results.set(m.id,calculateModule(m.fields,m.rows,m,tables).values);
      const n=results.get(m.id)![i].get(id);
      if(n!=null)add("celda",n,"module-"+m.id,"@"+name,name);
    }
  }
  return rules.filter(r=>r.enabled).flatMap(rule=>(metrics.get(rule.metric)??[]).filter(v=>rule.metric!=="celda"||rule.variable?.toUpperCase()===v.id).filter(v=>
    rule.action==="indicator" || matches(v.value,rule.operator,rule.threshold)).map(v=>({...v,rule})));
}
