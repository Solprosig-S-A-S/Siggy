import type {CuentaCobroFacilitador} from "../types/enterprise";
import type {TechnicalWorkspace} from "./technicalWorkflowService";
import type {FieldControl} from "./fieldReview";
import type {Item} from "./workCenter";
import {technicalMovementOrderId} from "../../supabase/functions/_shared/technicalWorkflow";

export type Movement={
  revision:number;entry:number;kind:"invoice"|"expense";reference:string;day:string;detail:string;
  amount:number;net:number;paid:number;cancelled:boolean;
};
export type SettlementSource={comparison?:import("./operationalLinks").Comparison;quote_id:string;movements:Movement[];visits:string[];visit_pending:boolean};
export type Change={action:"invoice"|"expense"|"payment"|"cancel"; reference:string;day:string;amount?:number;net?:number;entry?:number};
export type LinkedBill={bill:CuentaCobroFacilitador;services:(string|undefined)[]};
type Inputs={
  quote:Item; source:SettlementSource; partial:boolean; visits:Item[]; projects:TechnicalWorkspace[];
  controls:FieldControl[]; bills:LinkedBill[]; pendingOrder:boolean; pendingSchedule:boolean;
  workerIds:ReadonlyMap<string,string>;
};

const valid=(n:unknown):n is number=>typeof n==="number" && n>=0 && Number.isSafeInteger(Math.round(n*100));
const cents=(n:number)=>Math.round(n*100);
const unit=(n:number)=>n/100;
const code=(s:string)=>s?.trim().toLowerCase()??"";
export type Settlement=ReturnType<typeof settleService>;

export function settleService({quote,source,partial,visits,projects,controls,bills,pendingOrder,pendingSchedule,workerIds}:Inputs){
  const blockers=new Set<string>();
  const stages=new Map<string,string[]>();
  let stage="Cotización y agenda";
  const flag=(reason:string)=>{
    if(blockers.has(reason))return;
    blockers.add(reason);
    const entries=stages.get(stage)??[];
    entries.push(reason);
    stages.set(stage,entries);
  };
  if(partial)flag("Actualiza las fuentes pendientes.");
  if(!valid(quote.amount))flag("Falta el valor de la cotización.");
  const current=new Map<number,Movement>();
  for(const m of source.movements)if((current.get(m.entry)?.revision??0)<m.revision)current.set(m.entry,m);
  const active=[...current.values()].filter(m=>!m.cancelled);
  const visitIds=new Set(visits.map(v=>v.id));
  if(source.visits.some(id=>!visitIds.has(id))||controls.some(c=>!visitIds.has(c.event_id)))
    flag("Faltan visitas en la agenda consultada.");
  if(source.visit_pending||pendingSchedule||(!visits.length&&!projects.length)||visits.some(v=>!v.finished))
    flag("Completa la programación y las visitas.");
  if(pendingOrder)flag("Revisa los despachos pendientes.");
  stage="Equipo, informes y transporte";
  const missingReports=visits.filter(v=>v.finished&&!v.event?.technical_workspace_id&&v.control?.reports!=null&&
    v.control.reports<Math.max(v.workers?.length??0,v.control.plans));
  if(missingReports.length)flag("Faltan informes de campo en "+missingReports.map(v=>v.title).join(", ")+".");
  if(controls.some(c=>c.pending||c.over_limit||c.missing||c.withdrawn||c.duplicates))
    flag("Revisa los planes, viáticos o viajes compartidos en Campo.");

  // All monetary subtotals in cents. Cash uses gross amounts. Operating result
  // uses net invoices and expenses plus earned compensation, regardless of payment.
  let invoiced=0,collected=0,netSales=0,expenses=0,expensePaid=0,netExpenses=0;
  let fieldFees=0,travel=0,other=0,fieldPaid=0,earned=0,consultantPaid=0;
  let hasNet=true;
  const references=new Map<string,Set<string>>();
  const documents:{origin:string;kind:string;reference:string;amount:number;net?:number;paid:number}[]=[];
  function record(origin:string,invoice:boolean,reference:string,amount:number,net:number|null|undefined,paid:number,scope=""){
    const key=(invoice?"i:":"e:")+code(reference);
    // Supplemental documents do not identify an order. Check those across the whole service.
    const seen=references.get(key)??new Set<string>();
    if(seen.has(scope)||seen.has("")||(!scope&&seen.size)||!code(reference)){
      flag("Comprueba las referencias repetidas o vacías entre los movimientos.");
      hasNet=false;
    }
    seen.add(scope);references.set(key,seen);
    if(!valid(amount)||!valid(paid)||paid>amount){flag("Hay movimientos con importes inválidos.");hasNet=false;return;}
    if(!valid(net)||net>amount){flag("Completa los valores netos de las facturas y gastos.");hasNet=false;}
    documents.push({origin,kind:invoice?"Factura":"Gasto",reference,amount,net:net??undefined,paid});
    if(invoice){invoiced+=cents(amount);collected+=cents(paid);netSales+=valid(net)?cents(net):0;}
    else{expenses+=cents(amount);expensePaid+=cents(paid);netExpenses+=valid(net)?cents(net):0;}
  }
  stage="Documentos y gastos";
  for(const m of active)record("Complementario",m.kind==="invoice",m.reference,m.amount,m.net,m.paid);

  const executionAmounts=new Map<string,{assignment:string;amount:number;worker:string|undefined}>();
  const assignments=new Map<string,{earned:number;paid:number;claimed:number}>();
  function account(key:string){
    if(!assignments.has(key))assignments.set(key,{earned:0,paid:0,claimed:0});
    return assignments.get(key)!;
  }
  stage="Ejecuciones y pagos de Técnica";
  for(const p of projects){
    if(p.state!=="closed")flag("Termina el cierre del proyecto en Técnica.");
    const assignedPeople=new Map(p.assignments.map(a=>[a.id,a]));
    for(const f of p.finance){
      if(f.status==="cancelled"||f.type==="additional_resource")continue;
      if(f.type==="consultant_payment"){
        if(f.status!=="paid")flag("Hay pagos a consultores pendientes en Técnica.");
        else if(valid(f.amount))account(p.core.id+":"+ (f.assignmentId??"")).paid+=cents(f.amount);
        else flag("Revisa el importe del pago a consultor.");
      }else{
        const orderId=technicalMovementOrderId(p,f);
        const order=orderId&&p.orders.find(o=>o.id===orderId);
        record(order?p.core.title+" · "+order.reference:p.core.title,f.type==="client_invoice",f.reference,f.amount,
          f.netAmount,f.status==="paid"?f.amount:0,JSON.stringify([p.core.id,orderId]));
      }
    }
    for(const e of p.executions){
      if(e.outcome==="cancelled")continue;
      if(e.review!=="approved"){flag("Hay ejecuciones técnicas pendientes de revisión.");continue;}
      const person=assignedPeople.get(e.assignmentId);
      const rate=person?.hourlyPay;
      if(!valid(e.recognizedHours)||!valid(rate)){flag("Faltan horas reconocidas o tarifas técnicas.");continue;}
      const amount=cents(e.recognizedHours*rate);
      const assignment=p.core.id+":"+e.assignmentId;
      account(assignment).earned+=amount;
      const identity=person?.facilitatorId||person?.userId||undefined;
      executionAmounts.set(p.core.id+":"+e.id,{assignment,amount,worker:identity&&(workerIds.get(identity)||identity)});
      earned+=amount;
    }
  }
  stage="Cuentas de cobro y pagos";
  const chargedTrips=new Set<string>();
  const coverage=new Map<string,Set<string>>();
  const billed=new Set<string>();
  const billIds=new Map<string,Set<string>>();
  for(const {bill,services} of bills){
    if(["RECHAZADA","BORRADOR"].includes(bill.estado))continue;
    const ref=bill.numero_consecutivo||"sin consecutivo";
    const hours=bill.items.reduce((sum,item)=>sum+item.horas,0);
    const fees=bill.items.reduce((sum,item)=>sum+item.subtotal,0);
    if(!bill.items.length || bill.items.some(item=>!valid(item.horas)||!valid(item.tarifa_hora)||!valid(item.subtotal)||!item.horas||!item.tarifa_hora) ||
       !valid(bill.total_horas)||!valid(bill.total_honorarios)||!valid(bill.total_liquidado)||!valid(bill.total_viaticos)||
       Math.abs(hours-bill.total_horas)>0.0001||cents(fees)!==cents(bill.total_honorarios)||
       cents(bill.total_honorarios)+cents(bill.total_viaticos)!==cents(bill.total_liquidado))
      flag("Revisa horas, tarifas y totales de la cuenta "+ref+".");
    for(const [i,line] of bill.items.entries()){
      if(services[i]!==quote.id||!line.evento_id)continue;
      const transport=line.transport_amount??0;
      if(line.transport_outbound!=null||line.transport_return!=null){
        if(!valid(line.transport_outbound)||!valid(line.transport_return)||!valid(transport)||
           cents(line.transport_outbound)+cents(line.transport_return)!==cents(transport))
          flag("La ida y el regreso no coinciden con el transporte de la cuenta "+ref+".");
      }
      if(transport>0){
        const worker=workerIds.get(bill.facilitador_id)||bill.assigned_worker_id||bill.facilitador_id;
        const trip=worker+":"+line.evento_id;
        if(chargedTrips.has(trip))flag("Posible transporte duplicado en la cuenta "+ref+". Revisa los cobros de esa visita.");
        chargedTrips.add(trip);
      }
      const ids=billIds.get(line.evento_id)??new Set<string>();
      ids.add(bill.id);billIds.set(line.evento_id,ids);
    }
    if(!["APROBADA","PAGADA"].includes(bill.estado)){flag("Hay cuentas pendientes de revisión o corrección.");continue;}
    const paid=bill.estado==="PAGADA";
    if(!paid)flag("Hay cuentas aprobadas por pagar.");
    let trips=0;
    for(const [i,line] of bill.items.entries()){
      const transport=line.transport_amount??0;
      if(!valid(transport)){flag("Revisa el transporte de la cuenta.");continue;}
      trips+=cents(transport);
      if(services[i]!==quote.id)continue;
      if(!valid(line.subtotal)){flag("Revisa los honorarios de la cuenta.");continue;}
      const profile=workerIds.get(bill.facilitador_id);
      const assigned=bill.assigned_worker_id&&(workerIds.get(bill.assigned_worker_id)||bill.assigned_worker_id);
      if(profile&&assigned&&profile!==assigned)flag("El personal de la cuenta no coincide con el titular.");
      const worker=profile||assigned||bill.facilitador_id;
      const key=line.technical_execution_id?"execution:"+line.technical_execution_id:worker+":"+line.evento_id;
      if(billed.has(key)){flag("Revisa posibles cobros repetidos.");continue;}
      billed.add(key);
      const fee=cents(line.subtotal);
      if(line.technical_execution_id||line.technical_workspace_id){
        const execution=executionAmounts.get(line.technical_workspace_id+":"+line.technical_execution_id);
        if(!execution||execution.amount!==fee||!execution.worker||execution.worker!==worker)
          flag("Concilia el consultor y los honorarios de la cuenta técnica con la ejecución reconocida.");
        else if(paid)account(execution.assignment).claimed+=fee;
      }else{
        fieldFees+=fee;
        if(paid)fieldPaid+=fee;
        if(!line.evento_id||!visitIds.has(line.evento_id))flag("Revisa la visita asociada a la cuenta de campo.");
        else{
          const people=coverage.get(line.evento_id)??new Set<string>();
          people.add(worker);coverage.set(line.evento_id,people);
        }
      }
      travel+=cents(transport);
      if(paid)fieldPaid+=cents(transport);
    }
    if(!valid(bill.total_viaticos)||cents(bill.total_viaticos)<trips){flag("Revisa los viáticos de la cuenta.");continue;}
    const extra=cents(bill.total_viaticos)-trips;
    if(extra && services.some(id=>id!==quote.id))flag("Hay otros viáticos compartidos sin distribuir por servicio.");
    else{other+=extra;if(paid)fieldPaid+=extra;}
  }
  if(controls.some(c=>(c.claims??0)>(billIds.get(c.event_id)?.size??0)))
    flag("Actualiza las cuentas de cobro vinculadas a la visita.");
  for(const a of assignments.values()){
    // Technical payments and paid claims can be two records of the same work.
    if(a.paid&&a.claimed&&a.paid!==a.claimed)flag("Concilia los pagos técnicos y las cuentas por asignación.");
    const paid=a.paid||a.claimed;
    if(paid!==a.earned)flag("Los pagos a consultores difieren de los honorarios reconocidos.");
    consultantPaid+=paid;
  }
  for(const v of visits){
    if(v.event?.technical_workspace_id){
      if(!projects.some(p=>p.core.id===v.event?.technical_workspace_id))flag("Falta el proyecto técnico de una visita.");
    }else if(v.finished){
      const expected=v.workers??[];
      const paidWorkers=coverage.get(v.id)??new Set<string>();
      if(!expected.length||paidWorkers.size!==expected.length||expected.some(id=>!paidWorkers.has(id))||
        paidWorkers.size<Math.max(v.control?.plans??0,v.control?.reports??0))
        flag("Concilia las cuentas aprobadas con el personal asignado a cada visita.");
    }
  }
  stage="Facturación, legalización y cierre";
  if(!invoiced)flag("Registra la factura del cliente.");
  else if(valid(quote.amount)&&invoiced!==cents(quote.amount))
    flag("El total facturado difiere de la cotización aceptada. Revisa las facturas y la versión comercial.");
  if(invoiced>collected)flag("Hay facturas pendientes de cobro.");
  if(expenses>expensePaid)flag("Hay gastos pendientes de pago.");
  if(!hasNet||!invoiced||netSales<=0)flag("Se requiere facturación neta confirmada.");
  const paid=expensePaid+fieldPaid+consultantPaid;
  const costs=netExpenses+earned+fieldFees+travel+other;
  // Plan payments may describe the same disbursements as invoices and claims.
  // Do not count them twice or publish a profit while recorded cash is missing.
  const linePayments = source.comparison?.items ?? [];
  if (linePayments.some(item => item.paid > 0 && !item.settled))
    flag("Legaliza los pagos registrados en el plan de la línea.");
  if (linePayments.reduce((sum,item)=>sum+cents(item.paid),0)>paid)
    flag("Hay pagos del plan sin conciliar. Vincula los gastos faltantes o revisa sus importes.");
  const profit=blockers.size?null:unit(netSales-costs);
  return {
    checks:Array.from(stages,([title,issues])=>({title,issues})),
    comparison:source.comparison,
    revision:source.movements.reduce((n,v)=>Math.max(n,v.revision),0),
    history:source.movements,active,documents,blockers:[...blockers],profit,
    margin:profit==null?null:Math.round((netSales-costs)/netSales*10000)/100,
    invoiced:unit(invoiced),variance:valid(quote.amount)?unit(invoiced-cents(quote.amount)):null,
    collected:unit(collected),receivable:unit(invoiced-collected),
    netSales:hasNet?unit(netSales):null,netExpenses:hasNet?unit(netExpenses):null,
    expenses:unit(expenses),expensePaid:unit(expensePaid),fieldFees:unit(fieldFees),earned:unit(earned),
    travel:unit(travel),other:unit(other),paid:unit(paid),cash:unit(collected-paid),
    costs:hasNet?unit(costs):null,
  };
}

export function settlementRows(s:Settlement):[string,number|null][]{
  return [
    ["Facturado bruto",s.invoiced],["Cobrado",s.collected],["Por cobrar",s.receivable],
    ["Gastos brutos",s.expenses],["Pagado en gastos",s.expensePaid],["Total pagado",s.paid],
    ["Caja registrada",s.cash],["Facturación neta",s.netSales],["Gastos netos",s.netExpenses],
    ["Honorarios de campo",s.fieldFees],["Honorarios técnicos",s.earned],["Transporte",s.travel],
    ["Otros viáticos",s.other],["Costo operativo",s.costs],["Facturado menos cotizado",s.variance],
    ["Utilidad operativa",s.profit],
  ];
}
