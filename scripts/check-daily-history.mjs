import {build} from "esbuild";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
const require = createRequire(new URL("../tmp/siggy-browser-test/package.json", import.meta.url));
const { chromium } = require("playwright-core");
const bundle = await build({
  entryPoints:["tests/fixtures/daily-history.jsx"], write:false, bundle:true,
  format:"iife", platform:"browser", target:"es2022",
  define:{
    "import.meta.env":JSON.stringify({
      VITE_MAP_TILE_URL:"data:image/gif;base64,R0lGODlhAQABAAD/ACwAAAAAAQABAAACADs=", DEV:true, MODE:"development"
    }),
    "process.env.NODE_ENV":'"production"'
  },
  loader:{".css":"empty",".png":"dataurl",".svg":"dataurl",".woff2":"dataurl"}
});
const browser=await chromium.launch({channel:"chrome",headless:true});
const page=await browser.newPage({locale:"es-CO",viewport:{width:1440,height:930}});
const errors=[];
const button=(name, el=page)=>el.getByRole("button",{name,exact:typeof name==="string"});
page.on("pageerror",error=>{errors.push(error.message);console.error(error.message.slice(0,170));});
page.on("dialog",d=>d.accept());
page.setDefaultTimeout(40000);
await page.route("**/*",route=>route.request().url().startsWith("http://127.0.0.1:5213/fixture")?route.fulfill({contentType:"text/html",body:'<!doctype html><html><head><style>.coordinate-map{height:240px;position:relative;overflow:hidden}.leaflet-tile{position:absolute;}</style></head><body><div id="root"></div></body></html>'}):route.abort());
const init=async()=>{
 await page.goto("http://127.0.0.1:5213/fixture?modulo=cotizador");
 await page.addScriptTag({content:bundle.outputFiles[0].text});
  await page.waitForFunction(() => typeof window.mount === "function");
};
async function recover(name,filter) {
 await button("Historial de hoy · "+name).click();
 const dialog=page.locator("dialog.daily-dialog");
 const rows=dialog.locator("li");
 await button("Recuperar",filter?rows.filter({hasText:filter}).first():rows.first()).click();
 await dialog.waitFor({state:"hidden"});
}
try {
 await init();
 await page.evaluate(()=>window.mount("bill"));
 await page.getByRole("row").filter({hasText:"Visita"}).getByText(/125/).waitFor();
 await button(/Generar Cuenta desde/).click();
 const notes=page.getByPlaceholder(/Información relevante/);
 await notes.fill("Observación recuperable");
 const viaticos=page.locator('form input[type="number"]').last();
 await viaticos.fill("3570");
 await button("Cancelar").click();
 await notes.waitFor({state:"hidden"});
 const check=await page.evaluate(async()=>{
 const list=await hist.editorHistory("billing:p");
 const copies=await Promise.all(list.map(row=>hist.readEditorCopy("billing:p",row.id)));
 const id=list[0].id;
 account.setAccountScope("other","facilitador_externo");
 const others=await hist.editorHistory("billing:p");
 const denied=await hist.readEditorCopy("billing:p",id).then(()=>false,()=>true);
 account.setAccountScope("local-user","admin_operaciones");
 const wrongRole=await hist.editorHistory("billing:p");
 account.setAccountScope("local-user","facilitador_externo");
 return {copies,others,wrongRole,denied};
 });
 assert.equal(check.copies.filter(row=>row.notes==="Observación recuperable"&&row.travel===3570).length,1);
 assert.doesNotMatch(JSON.stringify(check.copies),/000091111111|BancoPruebaLocal|RADICADA/);
 assert.ok(!check.others.length && !check.wrongRole.length && check.denied);
 await init(); await page.evaluate(()=>window.mount("bill"));
 await recover("Cuentas de cobro");
 assert.equal(await notes.inputValue(),"Observación recuperable");
 assert.equal(await viaticos.inputValue(),"3570");
 await button("Cancelar").click();
 await notes.waitFor({state:"hidden"});
 await page.evaluate(()=>account.appStorage.setItem("siggy_v45_cuentas_cobro",JSON.stringify([{id:"already",facilitador_id:"p",estado:"PAGADA",items:[{evento_id:"local-event"}]}])));
 await button("Historial de hoy · Cuentas de cobro").click();
 const history=page.locator("dialog.daily-dialog");
 await button("Recuperar",history).first().click();
 await history.getByText(/No hay visitas completadas/).waitFor();
 await button("Cerrar",history).click();
 console.log("OK bloqueo de cobro previo");
 console.log("OK cobro, viáticos, recarga, aislamiento y exclusión de datos bancarios");
 await init();
 await page.evaluate(async () => {
   const period = hist.historyDay().slice(0,7);
   const sample = (id, status, month = period) => ({
     id,numero_consecutivo:id,facilitador_id:"p",facilitador_nombre:"Prueba",estado:status,
     periodo_mes_anio:month,total_liquidado:125,total_horas:1.25,items:[]
   });
   billing.getCuentasCobro = async (id) => {
     if (id === "p") return new Promise(resolve => {
       window.finishFirst = () => resolve([sample("PRIMERA","RADICADA")]);
     });
     if (id === "q") return [{...sample("SEGUNDA","RADICADA"),facilitador_id:id}];
     return [sample("EN-CURSO","EN_REVISION"),sample("AJUSTE","REQUIERE_DETALLES"),
       sample("PENDIENTE","BORRADOR"),sample("ANTIGUA","PAGADA","2020-01")];
   };
   billing.getNotificaciones = async () => [true,true,true,false].map((leida,n) => ({
     id:String(n),facilitador_id:"q",tipo:"INFO",titulo:"Aviso "+n,
     mensaje:"Estado de la cuenta",fecha:new Date().toISOString(),leida,
   }));
   billing.marcarLeida = async () => { throw new Error("Lectura sin confirmar"); };
   await mount("bill","p");
 });
 await page.waitForFunction(() => typeof window.finishFirst === "function");
 await page.evaluate(() => mount("bill","q"));
 const cell = (name) => page.getByText(name,{exact:true}).first();
 await cell("SEGUNDA").waitFor();
 await page.evaluate(async () => {
   window.finishFirst();
   await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
 });
 assert.equal(await cell("PRIMERA").count(),0);
 assert.ok(await cell("SEGUNDA").isVisible());
 await cell("Aviso 3").waitFor();
 await button("Entendido").click();
 await cell("Lectura sin confirmar").waitFor();
 assert.ok(await button("Entendido").isVisible());
 console.log("OK prioridad de avisos pendientes y error de confirmación");
 await page.evaluate(() => mount("ops"));
 await cell("Total radicado (2)").waitFor();
 assert.equal(await cell("ANTIGUA").count(),0);
 await button("Radicadas / En Revisión").click();
 assert.ok(await cell("EN-CURSO").isVisible());
 assert.equal(await cell("AJUSTE").count(),0);
 await button("Devueltas con Observaciones").click();
 assert.ok(await cell("AJUSTE").isVisible());
 await button("Todas").click();
 await page.getByLabel("Ver cuentas de todos los períodos").check();
 await cell("Total radicado (3)").waitFor();
 assert.ok(await cell("ANTIGUA").isVisible());
 await page.getByLabel("Período de la agenda y las cuentas").fill("2020-01");
 await cell("Total radicado (1)").waitFor();
 assert.equal(await cell("EN-CURSO").count(),0);
 console.log("OK cambio de ficha durante una consulta, períodos, indicadores y filtros");
 await init();
 await page.evaluate(async()=>{await window.mount("none");account.setAccountScope("local-user","admin_operaciones");await window.mount("batch");});
 const csv=page.locator("textarea").first();
 await csv.fill("fila que se recupera");
 await csv.fill("");
 await recover("Lotes de solicitudes");
 assert.equal(await csv.inputValue(),"fila que se recupera");
 console.log("OK lote");
 await page.evaluate(() => mount("technical-form"));
 const relatedCompany = page.getByLabel(/Empresa relacionada/);
 await relatedCompany.fill("Empresa temporal");
 await page.getByText(/Borrador del formulario conservado/).waitFor();
 await relatedCompany.fill("");
 await button("Cerrar y conservar borrador").click();
 await relatedCompany.waitFor({state:"hidden"});
 await page.evaluate(() => mount("technical-form"));
 await page.getByText(/Recuperando borrador del formulario/).waitFor({state:"hidden"});
 await page.locator(".technical-form-draft").getByText(/Los cambios sin guardar|Hay borradores anteriores/).waitFor();
 assert.equal(await button("Recuperar mi borrador").count(),0,"An undone edit cannot reappear as a pending draft");
 await recover("Formulario técnico","Empresa temporal");
 assert.equal(await relatedCompany.inputValue(),"Empresa temporal");
 console.log("OK formulario técnico, cambio deshecho y recuperación diaria");
 await page.evaluate(()=>window.mount("rag"));
 await button(/Gobernanza RAG/).click();
 await page.getByTitle("Eliminar de la memoria").click();
 await page.getByTitle("Eliminar de la memoria").waitFor({state:"hidden"});
 await recover("Memoria IA");
 assert.equal(await page.getByTitle("Eliminar de la memoria").count(),1);
 console.log("OK documento");
 await page.evaluate(()=>window.mount("map"));
 await button(/Entrada: Contexto de la Organización/).click();
 const objective=page.getByPlaceholder(/Escribe un objetivo/);
 await objective.fill("Objetivo recuperable");
 await button("+ Añadir objetivo").click();
 await button("Quitar").click();
 await button("Quitar").waitFor({state:"hidden"});
 await page.evaluate(() => {
   const key="siggy_process_objectives_v1";
   const other={id:"other",texto:"Objetivo de otra ventana",meta:"",cumplido:false};
   account.appStorage.setItem(key,JSON.stringify({CONTEXTO:[other]}));
   window.resumeStorage=account.appStorage.setItem;
   account.appStorage.setItem=()=>{throw new Error("No hay espacio");};
 });
 await button("Historial de hoy · Objetivos del proceso").click();
 await button("Recuperar",history).first().click();
 await history.getByText(/No se pudo guardar el objetivo/).waitFor();
 await page.evaluate(()=>{account.appStorage.setItem=window.resumeStorage;});
 await button("Recuperar",history).first().click();
 await history.waitFor({state:"hidden"});
 assert.ok(await cell("Objetivo recuperable").isVisible());
 assert.ok(await cell("Objetivo de otra ventana").isVisible());
 console.log("OK objetivos, falta de espacio y cambios de otra ventana");
 await page.evaluate(()=>window.mount("agenda"));
 await button(/Agendar actividad/).click();
 const field=page.locator('dialog input[maxlength="200"]').first();
 await field.fill("Visita de prueba");
 await button("Cerrar formulario",page.locator("dialog")).click();
 await recover("Agenda de actividades");
 assert.equal(await field.inputValue(),"Visita de prueba");
 await button("Cerrar formulario",page.locator("dialog")).click();
 await page.evaluate(async () => {
   const [row]=await hist.editorHistory("agenda");
   const copy=await hist.readEditorCopy("agenda",row.id);
   if (!copy.draftId) throw new Error("Falta el identificador del borrador");
   window.saveEvent({
     id:copy.draftId, title:copy.title, category:copy.category, status:"pending",
     start_time:copy.date+"T15:00:00Z",end_time:copy.date+"T16:00:00Z",
   });
 });
 await button("Historial de hoy · Agenda de actividades").click();
 await button("Recuperar",history).first().click();
 await history.getByText(/Este borrador ya se guardó/).waitFor();
 await button("Cerrar",history).click();
 console.log("OK agenda y bloqueo de duplicados");
 await page.evaluate(()=>window.mount("app"));
 const company=page.locator("#quote-company-name");
 await company.fill("Empresa de prueba aislada");await page.waitForTimeout(850);
 await button("Nueva cotización").first().click();
 await recover("Cotizaciones y propuestas","Empresa de prueba aislada");
 assert.equal(await company.inputValue(),"Empresa de prueba aislada");
 console.log("OK cotizador");
 await init();
 await page.evaluate(async () => {
   account.appStorage.removeItem("siggy_v45_cuentas_cobro");
   const prepare = billing.generarDesdeEventosCalendario.bind(billing);
   billing.generarDesdeEventosCalendario = async (...args) => {
     const result = await prepare(...args);
     await new Promise(resolve => { window.finishRestore = resolve; });
     return result;
   };
   await mount("bill");
 });
 await button("Historial de hoy · Cuentas de cobro").click();
 await button("Recuperar",history).first().click();
 await page.waitForFunction(() => typeof window.finishRestore === "function");
 const day=await page.evaluate(()=>hist.historyDay());
 await page.clock.install({time:new Date(day+"T23:59:56-05:00")});
 await page.evaluate(()=>window.dispatchEvent(new Event("pageshow")));
 await page.clock.fastForward(7000);
 await page.evaluate(() => window.finishRestore());
 await history.waitFor({state:"hidden"});
 await page.clock.fastForward(1500);
 await button(/Generar Cuenta desde/).waitFor();
 assert.equal(await notes.count(),0);
 assert.equal(await page.evaluate(async()=> (await hist.editorHistory("billing:p")).length),0);
 await page.evaluate(async()=>{await mount("none");account.setAccountScope("local-user","admin_operaciones");});
 assert.equal(await page.evaluate(async()=> (await hist.editorHistory("batch")).length),0);
 await page.evaluate(async()=>{await hist.purgeModuleHistory();});
 console.log("OK expiración");
 await page.evaluate(()=>{
   account.setAccountScope("local-user","facilitador_externo");
   account.appStorage.removeItem("siggy_v45_cuentas_cobro");
 });
 await page.addInitScript(()=>{Object.defineProperty(window,'indexedDB',{value:undefined,configurable:true})});
 await init();
 await page.evaluate(()=>window.mount("bill"));
 await button(/Generar Cuenta desde/).click();
 await notes.fill("No perder");
 await button("Cancelar").click();
 await page.getByText(/No se pudo proteger el cambio/).first().waitFor();
 assert.equal(await notes.inputValue(),"No perder");
 console.log("OK conserva borrador si el navegador bloquea el historial");
 assert.deepEqual(errors,[]);
} catch(error) {console.error((await page.locator("body").innerText()).slice(-520)); throw error;}
finally {await browser.close();}
