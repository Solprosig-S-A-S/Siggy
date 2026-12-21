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
