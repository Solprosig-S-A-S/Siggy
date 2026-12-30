const assert=require("node:assert/strict");
const esbuild=require("esbuild");
const moduleApi=require("node:module");
function load(name){
  const result=esbuild.buildSync({entryPoints:["src/services/"+name+".ts"],bundle:true,platform:"node",format:"cjs",write:false,
    define:{"import.meta.env":"{}"},external:["xlsx","@supabase/supabase-js"]});
  const m=new moduleApi(name);m.paths=moduleApi._nodeModulePaths(process.cwd());
  m._compile(result.outputFiles[0].text,name);return m.exports;
}
const {buildWork,emptySupplement,localDay,matchWatch,permittedTriggers}=load("workCenter");
const {teamAllocation}=load("serviceAmounts");
const crew=(quantity,minutes)=>({kind:"personal",quantity,staff:{minutes}});
assert.deepEqual(teamAllocation([crew(2,240)]),{minutes:480,positions:2,hours:8});
assert.deepEqual(teamAllocation([crew(2,91),crew(1,9),{kind:"material"}]),{minutes:191,positions:3,hours:3.1833});
assert.equal(teamAllocation([crew(1,30),{kind:"personal",quantity:1}]),null);
assert.equal(teamAllocation([{kind:"material"}]),null);
const {ruleFromAnswer,initial,startFilters,selectWork,parseWork}=load("workCenterTools");
const today="2026-12-19";
assert.equal(localDay("2026-12-19T04:59:59Z"),"2026-12-18");
assert.equal(localDay("2026-12-19T05:00:00Z"),today);
const q={id:"one",codigo_consecutivo:"A",empresa_nombre:"Prueba",empresa_nit:"1",linea_operativa:"TECNICA_HIGIENE",estado:"DESPACHADO",total_propuesta:100,costo_transporte:50,creado_en:"2026-11-01"};
const e={id:"one",title:"Prueba",status:"scheduled",category:"capacitacion",assigned_worker_id:"u",cotizacion_id:"one",start_time:"2026-12-19T12:00:00Z",end_time:"2026-12-19T13:00:00Z"};
const p={id:"a",user_id:"u",activo:true,linea_operativa:"TECNICA_HIGIENE",verificado_por_operaciones:true};
const b={id:"a",facilitador_id:"a",numero_consecutivo:"1",fecha_radicacion:today,items:[{evento_id:"one"}],estado:"RADICADA",total_liquidado:1};
const source={people:[p,{...p,id:"b",user_id:"v"},{...p,id:"x",user_id:"x",bloqueado_para_servicio:true}],
  quotes:[q,{...q,id:"two",codigo_consecutivo:"B",empresa_nit:"2",linea_operativa:"LUDICA_VIVENCIAL"}],
  events:[e,{...e,id:"two",assigned_worker_id:"v",cotizacion_id:null,start_time:"2026-12-19T13:10:00Z",end_time:"2026-12-19T14:10:00Z"},
    {...e,id:"z",assigned_worker_id:"v",status:"cancelled"},{...e,id:"three",assigned_worker_id:"w",co_workers:["u"],cotizacion_id:"other",consecutivo_siggy:"A"}],
  orders:[],audits:[],mail:[{consecutivo_cotizacion:"B",fecha_despacho:"2026-12-04",estado_aprobacion_cliente:"ENVIADO_ESPERANDO_FIRMA"}]};
const more={...emptySupplement,links:[{quote_id:"one",payer:"payer",beneficiary:"user"}],
  directory:[{id:"user",name:"Prueba",nit:"1"},{id:"payer",name:"Caja",nit:"3"}],contacts:[{code:"A",revision:1,stage:"En conversación",due:today}],
  bills:[b,{...b,id:"b"},{...b,id:"c",facilitador_id:"v"},{...b,id:"d",estado:"RECHAZADA"}],
  messages:[{id:"request",code:"A",subject:"Consulta",body:"Mensaje privado",created_at:today}]};
const make=role=>buildWork({...source,identity:{role,id:"u",facilitatorId:"a"}},more,today,Date.parse("2026-12-19T12:10:00Z"));
const internal=make("gerencia_general");
{
  const sourceRow={quote_id:q.id,visits:["one"],movements:[
    {revision:4,entry:2,day:today,kind:"expense",reference:"G",amount:24,net:20,paid:24},
    {revision:3,entry:1,day:today,kind:"invoice",reference:"F",amount:240,net:200,paid:240},
    {revision:2,entry:2,day:today,kind:"expense",reference:"G",amount:24,net:20,paid:0},
    {revision:1,entry:1,day:today,kind:"invoice",reference:"F",amount:240,net:200,paid:0}
  ]};
  const paid={...b,estado:"PAGADA",total_viaticos:25.1,total_liquidado:100.1,total_horas:1,total_honorarios:75,items:[{evento_id:"one",horas:1,tarifa_hora:75,subtotal:75,transport_amount:20.1}]};
  const input={...source,events:[{...e,status:"completed"}],quotes:[{...q,total_propuesta:240}]};
  const extra={...more,bills:[paid],settlements:[sourceRow]};
  const closing=(overrides={},role="gerencia_general")=>buildWork({...input,identity:{role,id:"u"}},{...extra,...overrides},today)
    .rows.find(r=>r.key==="quote:one")?.settlement;
  const result=closing();
  assert.deepEqual(result.blockers,[]);
  assert.equal(result.profit,79.9);
  assert.equal(result.margin,39.95);
  assert.equal(result.paid,124.1);
  assert.equal(result.cash,115.9);
  assert.equal(result.other,5);
  assert.equal(result.travel,20.1);
  assert.equal(result.revision,4);
  for(const amount of [120,241]){
    const revised={...sourceRow,movements:sourceRow.movements.map(m=>m.revision===3?{...m,amount,net:100,paid:amount}:m)};
    const diff=closing({settlements:[revised]});
    assert.equal(diff.profit,null);
    assert.match(diff.blockers.join(" "),/facturado/i);
  }
  const wrong=closing({bills:[{...paid,facilitador_id:"b",assigned_worker_id:"v"}]});
  assert.equal(wrong.profit,null);
  assert.match(wrong.blockers.join(" "),/personal/);
  assert.equal(closing({bills:[{...paid,assigned_worker_id:"u"}]}).profit,result.profit);
  assert.equal(closing({bills:[{...paid,assigned_worker_id:"v"}]}).profit,null);
  assert.equal(closing({bills:[paid,{...paid,id:"extra",facilitador_id:"b"}]}).profit,null);
  assert.equal(closing({partial:true}).profit,null);
  assert.equal(closing({settlements:[{...sourceRow,visit_pending:true}]}).profit,null);
  assert.equal(closing({field:[{event_id:"one",quote_id:q.id,claims:2}]}).profit,null);
  assert.equal(closing({bills:[]}).profit,null);
  assert.equal(closing({bills:[paid,paid]}).profit,null);
  assert.equal(closing({},"tecnica_higiene"),undefined);
  assert.equal(closing({},"facilitador_externo"),undefined);
  const multi=closing({bills:[{...paid,items:[...paid.items,{evento_id:"other",subtotal:500}]}]});
  assert.equal(multi.profit,null);
  assert.equal(multi.fieldFees,75);
  assert.equal(multi.other,0);
  assert.match(multi.blockers.join(" "),/compartidos/);
  const invoice=sourceRow.movements[1];
  invoice.paid=80;
  assert.equal(closing().profit,null);
  assert.equal(closing().receivable,160);
  invoice.paid=240;
  sourceRow.movements[0].cancelled=true;
  assert.equal(closing().profit,99.9);
  const project={core:{id:"p1",quoteId:q.id,title:"Proyecto",endDate:today},state:"closed",orders:[],documents:[],
    periods:[],assignments:[{id:"a1",facilitatorId:"a",userId:"u",hourlyPay:50}],executions:[{id:"x",review:"approved",date:today,recognizedHours:2,assignmentId:"a1"}],
    finance:[{type:"consultant_payment",amount:100,month:"2026-12",status:"paid",assignmentId:"a1"}]};
  const techBill={...paid,id:"tech",total_viaticos:0,total_horas:2,total_honorarios:100,total_liquidado:100,items:[{horas:2,tarifa_hora:50,evento_id:"technical",technical_execution_id:"x",technical_workspace_id:"p1",subtotal:100}]};
  const mixed=closing({projects:[project],bills:[paid,techBill]});
  assert.equal(mixed.earned,100);
  assert.equal(mixed.profit,-0.1);
  assert.equal(mixed.paid,200.1);
  assert.equal(closing({projects:[project],bills:[paid,{...techBill,facilitador_id:"b"}]}).profit,null);
  assert.equal(closing({projects:[{...project,finance:[]}],bills:[paid,techBill]}).profit,-0.1);
  const expenses=["order1","order2"].map(orderId=>({type:"expense",reference:"G1",amount:5,netAmount:4,status:"paid",month:"2026-12",orderId}));
  const twoOrders=finance=>closing({projects:[{...project,finance:[...project.finance,...finance]}]});
  assert.equal(twoOrders(expenses).profit,-8.1);
  assert.equal(twoOrders([expenses[0],expenses[0]]).profit,null);
  project.finance.push({type:"client_invoice",reference:"f",amount:240,netAmount:200,status:"paid",month:"2026-12"});
  assert.equal(closing({projects:[project]}).profit,null);
}
{
  const {monthlyProjection}=load("workCenter");
  const month="2026-12";
  const project={core:{id:"technical",quoteId:q.id,title:"Caso técnico",endDate:today},
    periods:[],orders:[],documents:[],assignments:[{id:"a",hourlyPay:50}],
    executions:[{review:"approved",outcome:"done",date:today,recognizedHours:1.5,assignmentId:"a"}],
    finance:[
      {month,type:"client_invoice",status:"pending",amount:200,netAmount:180},
      {month,type:"expense",status:"pending",amount:35,netAmount:30},
      {month,type:"consultant_payment",status:"pending",amount:75},
      {month,type:"expense",status:"cancelled",amount:500},
      {month,type:"additional_resource",status:"pending",amount:555},
      {month:"2027-01",type:"client_invoice",status:"paid",amount:500},
    ]};
  const control={event_id:"one",quote_id:null,fees:100,spent:150};
  const build=role=>buildWork({...source,identity:{role,id:"u"},
    events:[{...e,cotizacion_id:null,technical_workspace_id:"technical"}]},
    {...more,projects:[project],field:[control,control]},today);
  const rows=build("gerencia_general").rows;
  const technical=rows.find(r=>r.area==="project");
  assert.deepEqual(technical.companies,["d:user","d:payer"]);
  const direct={...project,core:{...project.core,quoteId:null,companyNit:"1",company:"Prueba",servicePayerId:"payer"}};
  const directClients=links=>buildWork({...source,identity:{role:"gerencia_general",id:"u"}},
    {...more,projects:[direct],links},today).rows.find(r=>r.area==="project").companies;
  assert.deepEqual(directClients([]),["d:user","d:payer"]);
  assert.deepEqual(directClients([{workspace_id:"technical",beneficiary:"user",payer:"user"}]),["d:user"]);
  assert.equal(rows.find(r=>r.key==="quote:one").fieldTotals.reported,150);
  assert.deepEqual(monthlyProjection([technical],month),[
    {month,count:1,included:1,receivable:200,payable:110,difference:90,result:75},
    {month:"2027-01",count:1,included:0,receivable:0,payable:0,difference:0,result:null},
    {month:"2027-02",count:0,included:0,receivable:0,payable:0,difference:0,result:null},
  ]);
  project.assignments[0].hourlyPay=null;
  assert.equal(monthlyProjection(build("gerencia_general").rows,month)[0].result,null);
  const partial=monthlyProjection([technical,...build("gerencia_general").rows],month)[0];
  assert.deepEqual(partial,{month,count:2,included:1,receivable:400,payable:220,difference:180,result:75});
  assert.ok(build("facilitador_externo").rows.every(r=>!r.financialMonths&&!r.fieldTotals));
}
const row=key=>internal.rows.find(r=>r.key===key);
assert.equal(internal.clients.size,3);
assert.deepEqual(row("quote:one").companies,["d:user","d:payer"]);
assert.ok(row("quote:one").issues.includes("Retomar contacto"));
assert.ok(row("visit:one").issues.includes("Cruce de horario"));
assert.deepEqual(row("visit:three").companies,[]);
const control={event_id:"one",quote_id:"one",plans:2,unread:1,missing:0,withdrawn:0,fees:85,
  estimate:25,reports:2,spent:40,over_limit:1,duplicates:2,pending:1,claims:1,claimed_fees:50,claimed_transport:20,paid:null};
const tracking={...more,field:[control,{...control,event_id:"not-in-range",fees:25,spent:11,estimate:25,claimed_fees:15,claimed_transport:11}],
  dispatch:[{quote_id:"one",accepted:true}]};
const review=(role,extra=tracking)=>buildWork({...source,identity:{role,id:"u",facilitatorId:"a"},
  quotes:[{...q,subtotal_honorarios:100},source.quotes[1]]},extra,today,Date.parse("2026-12-19T12:10:00Z")).rows;
const managed=review("admin_operaciones");
const record=key=>managed.find(r=>r.key===key);
assert.deepEqual(record("quote:one").fieldTotals,{budgetFees:100,budgetTravel:50,planned:110,estimated:50,
  reported:51,claimFees:65,claimTravel:31,paid:undefined});
assert.equal(record("quote:one").issues.filter(s=>s.includes("presupuesto")).length,2);
assert.ok(record("visit:one").issues.includes("Campo · Posible transporte repetido"));
assert.ok(record("bill:a").issues.includes("Campo · Posible transporte repetido"));
assert.deepEqual(record("bill:a").serviceIds,["one"]);
assert.deepEqual(record("visit:three").serviceIds,[]);
assert.deepEqual(record("visit:one").serviceIds,["one"]);
assert.equal(record("quote:two").fieldTotals,undefined);
assert.equal(review("admin_operaciones",{...tracking,dispatch:[]}).find(r=>r.key==="quote:one").fieldTotals.budgetTravel,undefined);
for(const role of ["tecnica_higiene","ludica_vivencial","facilitador_externo"]){
  assert.ok(review(role).every(r=>!r.control&&!r.fieldTotals&&!r.issues.some(i=>i.startsWith("Campo ·"))));
}
assert.equal(row("visit:z"),undefined);
assert.deepEqual(internal.candidates(e).map(r=>r.id),["b"]);
assert.deepEqual(internal.candidates(e,15),[]);
assert.deepEqual(internal.rows.filter(r=>r.issues.includes("Posible duplicado")).map(r=>r.id),["a","b"]);
const watch={id:"follow",name:"15 días",metric:"follow",enabled:true,effect:"alert",amount:15};
assert.equal(matchWatch(watch,row("quote:two"),today),true);
const accepted=buildWork({...source,identity:{role:"gerencia_general",id:"one"}},{...more,dispatch:[{quote_id:"two",accepted:true,dispatched_at:"2026-12-04"}]},today);
assert.equal(matchWatch(watch,accepted.rows.find(r=>r.key==="quote:two"),today),false);
assert.equal(matchWatch({...watch,amount:16},row("quote:two"),today),false);
assert.equal(selectWork(internal.rows,{...startFilters,mode:"rules"},{...initial,rules:[watch]},today).length,1);
const tech=make("tecnica_higiene");
assert.ok(tech.rows.every(r=>r.amount===undefined&&r.transport===undefined&&!r.message&&r.area!=="bill"));
assert.ok(!tech.rows.find(r=>r.key==="quote:two"));
const worker=make("facilitador_externo");
assert.equal(worker.clients.size,0);
assert.deepEqual(worker.rows.map(r=>r.key).sort(),["bill:a","bill:b","bill:d","person:a","visit:one","visit:three"]);
const allowed=permittedTriggers("facilitador_externo");
assert.throws(()=>ruleFromAnswer({...watch,compatible:true},allowed,"15 días"));
assert.throws(()=>parseWork(JSON.stringify({...initial,rules:[watch]}),["visit"],allowed));
assert.throws(()=>ruleFromAnswer({...watch,compatible:true},["follow"],"7 días"));
assert.throws(()=>ruleFromAnswer({...watch,effect:"transfer",compatible:true},["follow"],"15 días"));
console.log("OK: perfiles, NIT, pagador y usuaria, días locales, seguimiento, reemplazos, cruces, duplicados y umbrales de IA.");
