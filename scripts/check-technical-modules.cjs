const assert = require("node:assert/strict");

module.exports = async function checkTechnicalModules({ load, data, apply, actor }) {
  const domain = load("supabase/functions/_shared/technicalWorkflow.ts");
  const { calculateModule, validateModule } = load("supabase/functions/_shared/technicalModules.ts");
  const { suggestModuleFormula } = load("src/services/moduleFormula.ts");
  const id = () => crypto.randomUUID();
  const coordinator = { id: id(), role: "tecnica_higiene", name: "Coordinación de prueba" };
  const col = (name, kind, extra = {}) => ({ id: id(), name, kind, summary: "none", ...extra });
  const hours = col("Horas","number", { summary:"avg" });
  const rate = col("Precio hora","money");
  const total = col("Subtotal","formula",{ formula:"=[Horas]*[Precio hora]", summary:"sum" });
  const tax = col("Impuesto","formula",{ formula:"REDONDEAR([Subtotal] * 19%; 2)", summary:"max" });
  const check = col("Aplica","check",{ summary:"count" });
  const net = col("Total","formula",{ formula:"SI([Aplica]=1; SUMA([Subtotal];[Impuesto]); [Subtotal])", summary:"sum" });
  const description = col("Descripción","text");
  const fields = [description,hours,rate,net,tax,total,check];
  const rows = [["2,5","5000","1"],["3","8000","0"],["","","0"]].map(([h,r,c]) => ({
    id:id(), cells:{[hours.id]:h,[rate.id]:r,[check.id]:c,[description.id]:"Dato reservado de prueba"},
  }));
  const value = {id:id(), title:"Costos de prueba", version:1, description:"Ejercicio", restricted:false, fields, rows};
  const history = load("src/services/moduleHistory.ts");
  assert.equal(history.historyDay(Date.parse("2026-12-19T04:59:59.999Z")),"2026-12-18");
  assert.equal(history.historyDay(Date.parse("2026-12-19T05:00:00Z")),"2026-12-19");
  const previousEntry = { moduleId:value.id,at:Date.now(),restricted:false };
  assert.equal(history.visibleHistory(previousEntry,[{...value,restricted:true}],false),false);
  assert.equal(history.visibleHistory({...previousEntry,at:Date.now()-86400000},[value],true),false);
  const lost = {...value,fields:fields.filter(f=>f.id!==rate.id),rows:[{...rows[0],cells:{[hours.id]:"12",[check.id]:"0"}}]};
  const recovered = history.recoverMissing(lost,value);
  assert.deepEqual(recovered.module.fields,fields);
  assert.equal(recovered.module.rows[0].cells[rate.id],"5000");
  assert.equal(recovered.module.rows[0].cells[hours.id],"12");
  assert.equal(recovered.module.rows[0].cells[check.id],"0");
  assert.equal(recovered.columns,1);
  assert.equal(recovered.rows,2);
  assert.throws(()=>history.recoverMissing({...value,restricted:true},value));
  assert.throws(()=>history.recoverMissing({...value,id:id()},value));
  validateModule(recovered.module);
  // The old caption can belong to a completely different field after a rename.
  const historic = {...value, fields:[hours,rate,total], rows:[{
    id:rows[0].id,cells:{[hours.id]:"2",[rate.id]:"5000"}
  }]};
  const otherHours = col("Horas","number");
  const renamed = {...historic,fields:[{...hours,name:"Horas aprobadas"},rate,otherHours],
    rows:[{id:rows[0].id,cells:{[hours.id]:"3",[rate.id]:"5000",[otherHours.id]:"9"}}]};
  const merged = history.recoverMissing(renamed,historic).module;
  validateModule(merged);
  assert.equal(calculateModule(merged.fields,merged.rows).values[0].get(total.id),15000,
    "Recovered formula must follow the original column ID, even after a name is reused");
  assert.equal(merged.fields.find(f => f.id === total.id).formula, "=[Horas aprobadas]*[Precio hora]");
  const swappedNames = history.recoverMissing({...historic,
    fields:[{...hours,name:rate.name},{...rate,name:hours.name}]},historic).module;
  assert.equal(swappedNames.fields.find(f => f.id === total.id).formula, "=[Precio hora]*[Horas]");
  assert.throws(() => history.recoverMissing(renamed,{...historic,
    fields:[hours,rate,{...total,formula:"[Horas aprobadas]"}]}),/identificar/,
    "A broken historic reference cannot accidentally bind to a new field");
  assert.throws(() => history.recoverMissing({...renamed,fields:[{...hours,kind:"text"},rate],rows:[]},historic),
    /tipo/, "Restoring a removed row must not reinterpret a cell under a new type");
  const { totals, values } = calculateModule(fields,rows);
  const { moduleCell, cellActions, applyCellAction } = load("src/services/moduleCells.ts");
  const cell = (i,f,model=value) => moduleCell(model, i, fields.indexOf(f), values);
  const originalHours = cell(0,hours), targetHours = cell(1,hours);
  const act = (key, reverse=false) => applyCellAction(originalHours, targetHours, key, reverse);
  assert.equal(act("add").result,"5.5");
  assert.equal(act("subtract").result,"0.5");
  assert.equal(act("subtract",true).result,"-0.5");
  assert.equal(act("divide").result,"1.2");
  assert.equal(act("percent").result,"0.075");
  assert.equal(act("multiply").result,"7.5");
  assert.equal(act("move").rows[0].cells[hours.id],"");
  assert.equal(act("swap").rows[0].cells[hours.id],"3");
  const swapped = applyCellAction(originalHours,cell(0,rate),"swap");
  assert.equal(swapped.rows[0].cells[hours.id],"5000");
  assert.equal(swapped.rows[0].cells[rate.id],"2,5");
  assert.equal(rows[0].cells[hours.id],"2,5");
  assert.equal(applyCellAction(cell(0,total),targetHours,"copy").result,"12500");
  assert.equal(applyCellAction(cell(0,description),cell(1,description),"join").result,"Dato reservado de prueba Dato reservado de prueba");
  assert.throws(() => applyCellAction(cell(1,check),targetHours,"divide"),/cero/);
  assert.throws(() => applyCellAction(cell(1,description),targetHours,"copy"),/número/);
  assert.deepEqual(cellActions(originalHours,originalHours),[]);
  assert.deepEqual(cellActions(cell(2,hours),targetHours),[]);
  assert.deepEqual(cellActions(originalHours,cell(1,total)),[]);
  const other = {...value,id:id()};
  assert.deepEqual(cellActions(cell(0,hours,{...other,restricted:true}),targetHours),[]);
  assert.throws(() => applyCellAction(cell(0,hours,other),targetHours,"move"),/disponible/);
  assert.equal(totals.get(hours.id),2.75);
  assert.equal(totals.get(total.id),36500);
  assert.equal(totals.get(tax.id),4560);
  assert.equal(totals.get(net.id),38875);
  assert.equal(totals.get(check.id),1);
  assert.equal(values[2].get(net.id), null);
  const single = f => calculateModule([{ ...total,formula:f }],[{id:id(),cells:{}}]).values[0].get(total.id);
  assert.equal(single("SI(2 > 0; ABS(-3) + 6 / 2 * (2 + 1); 1 / 0)"),12);
  assert.equal(single("PROMEDIO(MAX(4;1);MIN(5;8))"),4.5);
  assert.equal(single("REDONDEAR(10,075;2)"),10.08);
  assert.equal(single("REDONDEAR(-10.075;2)"),-10.08);
  assert.equal(single("REDONDEAR(10.074999;2)"),10.07);
  assert.equal(single("REDONDEAR(0.000000005;8)"),0.00000001);
  assert.equal(single("REDONDEAR(-12.5)"),-13);
  for (const raw of ["1.000000005","-1.000000005","0.000000015","0.123456785"]) {
    const model = {...value,fields:[hours,rate,{...total,formula:raw}],rows:[{id:id(),cells:{[hours.id]:"0"}}]};
    const results = calculateModule(model.fields,model.rows).values;
    const expected = single("REDONDEAR("+raw+";8)");
    for (const action of ["copy","add"]) {
      const next = applyCellAction(moduleCell(model,0,2,results),moduleCell(model,0,0,results),action);
      const persisted = JSON.parse(JSON.stringify(next.rows));
      assert.equal(calculateModule(model.fields,persisted).values[0].get(hours.id),expected,action+" "+raw);
    }
  }
  assert.throws(() => single("REDONDEAR(100;9)"), /decimales/);
  for (const f of ["1/0","[No existe]","[Subtotal]","alert(1)","window.location","3abc","2**10","(1+2","1;2","MAX()","1+".repeat(160)+"1"])
    assert.throws(() => single(f), "Unexpected expression accepted: "+f);
  const invalid = bad => assert.throws(() => validateModule({ ...value,...bad }));
  invalid({fields:[hours, { ...rate,name:" HORAS " }]});
  invalid({fields:[{...total,formula:"[Impuesto]" },tax]});
  invalid({rows:[{ id:id(), cells:{[total.id]:"1"} }]});
  invalid({rows:[{ id:id(), cells:{[rate.id]:"Infinity"} }]});
  const date = col("Fecha","date");
  invalid({fields:[date],rows:[{ id:id(), cells:{[date.id]:"2027-02-31"} }]});
  const list = col("Fase","select",{choices:"Inicial | Final"});
  invalid({fields:[list],rows:[{ id:id(), cells:{[list.id]:"Inexistente"} }]});
  validateModule({...value, fields:[date,list], rows:[{id:id(),cells:{[date.id]:"2028-02-29",[list.id]:"Inicial"}}]});
  invalid({rows:[...rows,rows[0]]});
  invalid({script:"campo inesperado"});
  const op = (model, version=0) => ({type:"project_data",field:"modules",id:model.id,expectedVersion:version,value:model});
  const { formulaPreview, displayFormula, suggestCellFormula, duplicateModuleRow, bindFormula, changeFormula } =
    load("src/services/moduleCellFormula.ts");
  const tools=load("src/services/sheetTools.ts");
  assert.deepEqual(tools.splitQuantity(100,3,2),[33.34,33.33,33.33]);
  assert.deepEqual(tools.splitQuantity(-1,3,2),[-0.34,-0.33,-0.33]);
  const protectedKey=tools.cellKey(rows[0],hours);
  const named={...value,annotations:{[protectedKey]:{protected:true,alias:"Base"}}};
  const snapshot=tools.emptyTables([named],true,true)[0];
  assert.equal(snapshot.rows[0].cells[snapshot.fields[1].id],"2,5");
  assert.equal(snapshot.annotations[tools.cellKey(snapshot.rows[0],snapshot.fields[1])].protected,true);
  assert.equal(tools.emptyTables([named],true)[0].annotations,undefined);
  const ruleApi=load("supabase/functions/_shared/technicalRules.ts");
  const {proposeRule}=load("src/components/technical/AutomationEditor.tsx");
  for(const [prompt,metric,op,threshold] of [
    ["Avisar si el saldo es menor que $100.000","saldo","<",100000],
    ["Avisar si @Costo supera $100.000","celda",">",100000],
    ["Avisar si el saldo es mayor o igual a $1.200.500,25","saldo",">=",1200500.25],
    ["Avisar si el saldo mensual baja del 10,5%","porcentaje","<",10.5],
    ["Avisar si @HorasBase es menor o igual a 7,5","celda","<=",7.5],
    ["Impedir el cierre si faltan documentos","documentos",">",0],
    ["Resaltar las actividades vencidas","atraso",">",0],
    ["Crear tarea si hay asignaciones sin tarifa","tarifas",">",0],
  ]){
    const rule=await proposeRule(prompt);
    assert.deepEqual([rule.metric,rule.operator,rule.threshold],[metric,op,threshold],prompt);
  }
  for(const prompt of ["Avisar si el saldo baja de 10 mil","Avisar si el saldo es menor que 1,000","Avisar si @Horas > @Meta","Avisar si el saldo es menor","Enviar correo si faltan documentos"])
    await assert.rejects(proposeRule(prompt));
  const proposal={compatible:true,name:"Saldo bajo",operator:"<",metric:"saldo",threshold:100000,action:"alert"};
  assert.equal((await proposeRule("Avisar si el saldo es menor que $100.000",async()=>proposal)).threshold,100000);
  await assert.rejects(proposeRule("Avisar si el saldo es menor que $100.000",async()=>({...proposal,threshold:100})),/cifra/);
  await assert.rejects(proposeRule("Avisar si el saldo es menor que 10%",async()=>({...proposal,threshold:10})),/unidad/);
  await assert.rejects(proposeRule("Avisar si hay documentos vencidos"),/condición/);
  await assert.rejects(proposeRule("Avisar si @Base < 2",async()=>proposal),/celda/);
  await assert.rejects(proposeRule("Avisar si el saldo es menor que 2",async()=>({...proposal,threshold:2,action:"execute"})),/automatización/);
  const measures={...data,periods:[{approved:true,authorizedAmount:100,month:"2026-12",reserveAmount:10,id:id()}],
    finance:[{type:"additional_resource",status:"paid",amount:50},{type:"expense",status:"paid",amount:60},
      {type:"consultant_payment",status:"paid",amount:75},{type:"expense",status:"cancelled",amount:20},
      {type:"expense",status:"pending",amount:15},{type:"client_invoice",status:"paid",amount:500}].map(f=>({...f,month:"2026-12"})),
    assignments:[{id:"a",status:"cancelled",hourlyPay:null},{id:"b",status:"cancelled",hourlyPay:null}],
    executions:[{assignmentId:"a",review:"approved",recognizedHours:0.1},{assignmentId:"a",review:"approved",recognizedHours:0.2},
      {assignmentId:"b",review:"pending",outcome:"cancelled"}].map(e=>({...e,date:"2026-12-01"}))};
  const metricValue=metric=>ruleApi.evaluateRules(measures,"2026-12-18",[{metric,enabled:true,action:"indicator"}])[0].value;
  assert.equal(metricValue("saldo"),domain.technicalMonthlyBalance(measures).find(m=>m.month==="2026-12").balance);
  assert.equal(metricValue("porcentaje"),10);
  assert.equal(metricValue("tarifas"),1);
  assert.equal(metricValue("revision"),1);
  assert.ok(ruleApi.matches(metricValue("reconocidas"),"=",0.3));
  const namedRule={id:id(),name:"Bajo mínimo",enabled:true,operator:"<",threshold:3,metric:"celda",variable:"BASE",action:"alert"};
  const namedData={...data,projectData:{modules:[named]}};
  assert.equal(ruleApi.evaluateRules(namedData,"2026-12-18",[namedRule])[0].value,2.5);
  assert.equal(ruleApi.evaluateRules(namedData,"2026-12-18",[{...namedRule,threshold:2}]).length,0);
  assert.equal(ruleApi.namedInputs([{...named,restricted:true}]).length,0);
  const {updateModules}=load("supabase/functions/_shared/technicalModules.ts");
  const retarget={...named,version:2,annotations:{[protectedKey]:{protected:true},[tools.cellKey(rows[1],hours)]:{alias:"Base"}}};
  assert.throws(()=>updateModules([named],op(retarget,1),false),/protegida/);
  const watched=apply(namedData,{type:"project_data",field:"automations",value:{version:1,items:[namedRule]}},actor);
  assert.throws(()=>apply(watched,op(retarget,1),actor),/celda de origen/);
  const sorted=apply(watched,op({...named,version:2,rows:[rows[1],rows[0],rows[2]]},1),actor);
  assert.equal(ruleApi.evaluateRules(sorted,"2026-12-18")[0].value,2.5);
  assert.throws(()=>updateModules([named],{id:value.id,expectedVersion:1,value:null},false),/protegida/);
  assert.throws(()=>updateModules([named],{id:value.id,expectedVersion:1,value:{...named,version:2,rows:act("move").rows}},false),/protegida/);
  assert.equal(formulaPreview([named],"B3","@Base * 2").value,5);
  assert.equal(formulaPreview([value],"B3","SUMA(B1:B2)").value,5.5);
  assert.equal(formulaPreview([value],"B3",'CONTAR.SI(B1:B2;">2")').value,2);
  assert.equal(formulaPreview([value],"B3",'SUMAR.SI(B1:B2;">2";C1:C2)').value,13000);
  assert.equal(formulaPreview([value],"B3","BUSCARX(B2;B1:B2;C1:C2)").value,8000);
  const anchor={...value,rows:formulaPreview([value],"C1","$B$1*B1").rows};
  const copied=tools.fillBlock(anchor,[],{start:{i:0,j:2},end:{i:1,j:2}},"fill");
  assert.equal(copied.values[1].get(rate.id),7.5);
  assert.equal(displayFormula(copied.rows[1].formulas[rate.id],[anchor]),"$B$1*B2");
  assert.equal(tools.fillBlock(value,[],{start:{i:0,j:1},end:{i:2,j:1}},"series").values[2].get(hours.id),4.5);
  const configured={type:"project_data",field:"automations",value:{version:1,items:[{
    id:id(),name:"Verificar antes de cerrar",enabled:true,operator:">=",threshold:0,metric:"reconocidas",action:"block",
  }]}};
  const withRules=apply(data,configured,actor);
  assert.ok(domain.technicalClosureBlockers(withRules).includes("Verificar antes de cerrar"));
  assert.ok(domain.technicalAlerts(withRules).some(a=>a.id.startsWith("automation-")));
  assert.throws(()=>apply(withRules,configured,actor),/cambiaron/);
  assert.throws(()=>apply(data,configured,coordinator),/bloqueos de cierre/);
  assert.throws(()=>apply(data,{...configured,value:{version:1,items:[{...configured.value.items[0],action:"execute"}]}},actor),/automatización/);
  assert.throws(()=>domain.projectTechnicalWorkspace(withRules,{...coordinator,role:"facilitador_externo"}),/No tienes asignaciones/);
  const paused=apply(withRules,{...configured,value:{version:2,items:[{...configured.value.items[0],enabled:false}]}},actor);
  assert.ok(!domain.technicalClosureBlockers(paused).includes("Verificar antes de cerrar"));
  assert.throws(()=>tools.checkLocks(value,{...value,rows:act("move").rows},[protectedKey]),/protegida/);
  tools.checkLocks(value,{...value,rows:[rows[1],rows[0],rows[2]]},[protectedKey]);
  const fillSource={...value,rows:formulaPreview([value],"C1","B1 * 200").rows};
  const extended=tools.fillBlock(fillSource,[],{start:{i:0,j:2},end:{i:1,j:2}},"fill");
  assert.equal(extended.values[1].get(rate.id),600);
  assert.equal(extended.rows[1].formulas[rate.id].refs[0].row,rows[1].id);
  assert.equal(value.rows[1].cells[rate.id],"8000");
  const spread=tools.fillBlock(value,[],{start:{i:0,j:2},end:{i:2,j:2}},"split",100);
  assert.equal(spread.rows[0].cells[rate.id],"33.34");
  assert.throws(()=>tools.fillBlock(value,[],{start:{i:0,j:1},end:{i:0,j:3}},"clear"),/compatibles/);
  const { validateModules } = load("supabase/functions/_shared/technicalModules.ts");
  const preview = formulaPreview([value],"B3","=B2 * C1 + B1");
  assert.equal(preview.value,15002.5);
  const linked = {...value,rows:preview.rows};
  validateModule(linked);
  assert.equal(displayFormula(preview.rows[2].formulas[hours.id],[{...linked,rows:[rows[1],rows[0],preview.rows[2]]}]),"=B1 * C2 + B2");
  assert.equal(displayFormula(preview.rows[2].formulas[hours.id],[{...linked,fields:[rate,hours,description,net,tax,total,check]}]),"=B2 * A1 + B1");
  assert.equal(calculateModule(fields,preview.rows).totals.get(hours.id),5002.666666666667);
  assert.throws(() => formulaPreview([value],"B3","F3 + B1"),/circular/i);
  assert.throws(() => formulaPreview([value],"B3","SI(1;B1;B3)"),/circular/i);
  assert.throws(() => formulaPreview([value],"B3","B1 / G2"),/cero/i);
  assert.throws(() => formulaPreview([value],"F3","B1 + B2"),/destino/);
  assert.throws(() => formulaPreview([value],"B3","A2 + 1"),/numérica/);
  assert.throws(() => formulaPreview([value],"B3","B1 + [0]"));
  assert.throws(() => formulaPreview([value],"B3","B1 + fetch()"));
  const withLocal = formulaPreview([value],"C1","B1 * B2").rows[0];
  const clone = duplicateModuleRow(withLocal);
  assert.equal(clone.formulas[rate.id].refs[0].row,clone.id);
  assert.equal(clone.formulas[rate.id].refs[1].row,rows[1].id);
  const cross = {...other,rows:formulaPreview([other,value],"B3","M1!B2 * C2").rows};
  const blank=tools.emptyTables([cross,value],false);
  assert.ok(!JSON.stringify(blank).includes("Dato reservado de prueba"));
  assert.ok(blank.every(t=>t.rows.every(r=>!Object.keys(r.cells).length)));
  assert.equal(blank[0].rows[2].formulas[blank[0].fields[1].id].refs[0].module,blank[1].id);
  assert.equal(tools.insertionOrder(blank)[0].id,blank[1].id);
  assert.throws(()=>tools.emptyTables([cross],true));
  assert.throws(()=>tools.emptyTables([{...value,restricted:true}],false));
  for(const type of ["project","single","weekly"])validateModule(tools.starterTable(type));
  const tableProposal={titulo:"Cálculo",columnas:[{nombre:"Horas",tipo:"number"},{nombre:"Doble",tipo:"formula",formula:"[Horas]*2"}],
    rows:[{cells:{x:"No importar"}}],restricted:true};
  const proposed=tools.suggestedTable(tableProposal);
  assert.ok(!proposed.restricted && proposed.rows.every(r=>!Object.keys(r.cells).length));
  assert.throws(()=>tools.suggestedTable({...tableProposal,columnas:[{nombre:"Error",tipo:"formula",formula:"[No existe]"}]}));
  const dependent = {...other,title:"Importes",rows:formulaPreview([other,value],"B3","100 / M1!B1").rows};
  const output = {...other,id:id(),title:"Consolidado"};
  const chain = {...output,rows:formulaPreview([output,cross,value],"B3","100 / M1!B3").rows};
  assert.throws(() => applyCellAction(cell(1,check),originalHours,"copy",false,[value,dependent]),/Importes.*cero/);
  assert.throws(() => formulaPreview([value,dependent],"B1","B2 - B2"),/Importes.*cero/);
  assert.throws(() => applyCellAction(cell(1,check),targetHours,"move",false,[chain,cross,value]),/Consolidado.*cero/);
  assert.equal(rows[0].cells[hours.id],"2,5");
  const exchanged = applyCellAction(originalHours,targetHours,"swap",false,[dependent,value]);
  assert.ok(tools.affectedResults(value,exchanged.rows,[dependent,value]).some(t=>t.includes("Importes · B3")));
  assert.throws(()=>tools.splitQuantity(3.005,2,2),/decimales/);
  const updated = JSON.parse(JSON.stringify([{...value,rows:exchanged.rows},dependent]));
  validateModules(updated);
  assert.equal(calculateModule(fields,dependent.rows,dependent,updated).values[2].get(hours.id),100/3);
  const savedLink = apply(apply(data,op(value),actor),op(cross),actor);
  const restored = JSON.parse(JSON.stringify(savedLink.projectData.modules));
  validateModules(restored);
  assert.equal(calculateModule(fields,cross.rows,cross,restored).values[2].get(hours.id),24000);
  const newInput = {...value,version:2,rows:rows.map((r,i)=>i===1 ? {...r,cells:{...r.cells,[hours.id]:"4"}} : r)};
  const refreshed = apply(savedLink,op(newInput,1),actor);
  assert.equal(calculateModule(fields,cross.rows,cross,refreshed.projectData.modules).values[2].get(hours.id),32000);
  assert.throws(() => apply(savedLink,{...op(value,1),value:null},actor),/módulo/);
  assert.throws(() => validateModules([cross,{...value,restricted:true}]),/acceso/);
  assert.throws(() => validateModules([cross,{...value,rows:[rows[0]]}]),/vinculada/);
  assert.throws(() => validateModules([cross,{...value,rows:changeFormula(value,1,1,bindFormula("M1!B3",[value,cross]))}]),/circular/i);
  const testAI = fn => suggestCellFormula("Suma B1 y C2",["B1","C2"],[value],"B3",fn);
  assert.equal(await testAI(),"B1 + C2");
  assert.equal(await testAI(async (_,parts) => {
    assert.doesNotMatch(JSON.stringify(parts),/Dato reservado|Precio hora|8000|5000|Descripción/);
    return {formula:"SUMA(B1; C2)"};
  }),"SUMA(B1; C2)");
  await assert.rejects(testAI(async () => ({formula:"B1 + B2"})),/elegiste/);
  await assert.rejects(testAI(async () => ({formula:"B1 + alert()"})));
  console.log("Cell formulas passed: stable IDs, shared validation, linked modules, roles, cycles and AI scope.");
  const original = apply(data, op(value), coordinator);
  const reloaded = JSON.parse(JSON.stringify(original));
  assert.deepEqual(reloaded.projectData.modules,[value]);
  assert.deepEqual(domain.technicalSummary(original),domain.technicalSummary(data));
  const changed = {...value,version:2,title:"Ajuste"};
  const saved = apply(reloaded,op(changed,1),actor);
  assert.throws(() => apply(saved,op(changed,1),actor),/otra sesión/);
  assert.throws(() => apply({...saved,state:"closed"},op(value),actor), /cerrado/);
  const restricted = {...value,id:id(),restricted:true};
  assert.throws(() => apply(saved,op(restricted),coordinator),/Dirección/);
  const both = apply(saved,op(restricted),actor);
  const projected = domain.projectTechnicalWorkspace(both,coordinator);
  assert.deepEqual(projected.projectData.modules,[changed]);
  assert.equal(domain.projectTechnicalWorkspace(both,actor).projectData.modules.length,2);
  const remove = { ...op(restricted,1),value:null };
  assert.throws(() => apply(both,remove,coordinator),/Dirección/);
  assert.deepEqual(apply(both,remove,actor).projectData.modules,[changed]);
  const worker = { role:"facilitador_externo",id:id(),facilitatorId:id(),name:"Prueba" };
  const assigned = {...both,assignments:[{id:id(),activityId:id(),facilitatorId:worker.facilitatorId}]};
  assert.equal(domain.projectTechnicalWorkspace(assigned,worker).projectData.modules,undefined);
  assert.throws(() => apply(assigned,op(value),worker),/coordinación/);
  const suggestion = await suggestModuleFormula("Multiplica Horas por Precio hora",fields,total.id);
  assert.equal(suggestion.local,true);
  assert.equal(suggestion.formula,"[Horas] * [Precio hora]");
  const local = async prompt => (await suggestModuleFormula(prompt,fields,total.id)).formula;
  assert.equal(await local("Precio hora + 19%"),"[Precio hora] * (1 + 19%)");
  assert.equal(await local("Precio hora menos 12,5%"),"[Precio hora] * (1 - 12,5%)");
  assert.equal(await local("El 19% de Precio hora"),"[Precio hora] * 19%");
  await assert.rejects(local("suma o resta 19% a Precio hora"));
  const generated = await suggestModuleFormula("Multiplica horas y precio hora",fields,total.id,async (_,parts) => {
    assert.doesNotMatch(JSON.stringify(parts),/Dato reservado|Descripción|Ejercicio|8000/);
    return { formula:"[Horas] * [Precio hora]" };
  });
  assert.equal(generated.local,false);
  await assert.rejects(suggestModuleFormula("Multiplica",fields,total.id,async () => ({formula:"[Impuesto]+1"})),/circular/);
  await assert.rejects(suggestModuleFormula("Multiplica",fields,total.id,async () => ({formula:"[Horas]+fetch()"})),/admitida/);
  console.log("Custom module tests passed: expressions, projections, revisions, isolated calculations and AI contract.");
};
