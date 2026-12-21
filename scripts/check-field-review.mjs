import assert from "node:assert/strict";
import {build} from "esbuild";
import {createRequire} from "node:module";
const require=createRequire(new URL("../tmp/siggy-browser-test/package.json",import.meta.url));
const {chromium}=require("playwright-core");
const {outputFiles}=await build({
  loader:{".png":"dataurl"},
  stdin:{loader:"jsx",resolveDir:process.cwd(),contents:`
    import React from "react";
    import {createRoot} from "react-dom/client";
    import {setAccountScope} from "./src/lib/accountStorage";
    import WorkCenter from "./src/components/WorkCenter";
    import {emptySupplement} from "./src/services/workCenter";
    setAccountScope("test","admin_operaciones");
    window.fixture={result:{...emptySupplement,dispatch:[{quote_id:"q",accepted:true}],
      settlements:[{quote_id:"q",visits:["e"],movements:[]}],
      projects:[{core:{id:"p",quoteId:"q",title:"Proyecto de prueba",endDate:"2026-12-21"},orders:[],documents:[],
        periods:[],executions:[],assignments:[],finance:[{type:"client_invoice",reference:"T1",status:"pending",amount:100,netAmount:90,month:"2026-12"}]}],
      field:[{event_id:"e",quote_id:"q",plans:2,unread:0,withdrawn:0,missing:0,fees:80000,
        estimate:20000,reports:2,spent:23000,duplicates:2,pending:1,over_limit:0,claims:1,
        claimed_fees:40000,claimed_transport:11500,paid:null}],
      bills:[{id:"b",facilitador_id:"user",numero_consecutivo:"Cuenta de prueba",estado:"RADICADA",
        total_liquidado:999999,fecha_radicacion:"2026-12-21",items:[{evento_id:"e"},{evento_id:"otro"}]}]},warnings:[]};
    const props={identity:{id:"test",role:"admin_operaciones"},people:[],orders:[],audits:[],mail:[],
      quotes:[{id:"q",tematica:"Servicio de prueba",empresa_nombre:"Prueba",empresa_nit:"1",
        linea_operativa:"LUDICA_VIVENCIAL",estado:"DESPACHADO",codigo_consecutivo:"A",subtotal_honorarios:80000,
        costo_transporte:20000,total_propuesta:140000,creado_en:"2026-12-20"}],
      events:[{id:"e",title:"Visita de prueba",status:"completed",category:"ludica_arl",
        cotizacion_id:"q",start_time:"2026-12-21T13:00:00Z",end_time:"2026-12-21T14:00:00Z"}]};
    createRoot(document.getElementById("root")).render(<WorkCenter {...props} start="field"
      onClose={()=>{}} open={r=>window.opened=r.key}/>);
  `},define:{"import.meta.env":"{}"},bundle:true,write:false,outdir:"out",platform:"browser",
  plugins:[{name:"fixture",setup(b){
    b.onResolve({filter:/\/workCenterSources$/},({path})=>({path,namespace:"mock"}));
    b.onLoad({filter:/.*/,namespace:"mock"},()=>({contents:`
      export const loadSupplement=async()=>window.fixture,logContact=()=>{},resolveMessage=()=>{};
      export async function recordMovement(id,revision,change){
        window.saved={id,revision,change};
        const s=window.fixture.result.settlements[0];
        if(revision!==s.movements.length)throw Error("Conflicto");
        const m=change.action==="payment"?{...s.movements[0],paid:change.amount}:{...change,entry:1,kind:change.action,paid:0};
        s.movements.unshift({...m,detail:change.reference,revision:revision+1});
        window.fixture=structuredClone(window.fixture);
      }
    `}));
  }}]
});
const browser=await chromium.launch({channel:"chrome",headless:true});
try{
  const page=await browser.newPage({viewport:{width:1280,height:800}});
  page.on("pageerror",e=>console.error(e.message));
  page.setDefaultTimeout(6000);
  await page.route("**/*",r=>r.fulfill({contentType:"text/html",body:'<div id="root"></div>'}));
  await page.goto("https://siggy.test/");
  for(const f of outputFiles){
    if(f.path.endsWith(".css"))await page.addStyleTag({content:f.text});
    else await page.addScriptTag({content:f.text});
  }
  await page.getByRole("button",{name:"Servicio de prueba",exact:true}).click();
  const detail=page.locator(".wc-detail");
  await detail.getByText("Conciliación del servicio").waitFor();
  assert.match(await detail.innerText(),/Transporte declarado por encima/);
  await detail.getByText(/Cierre del servicio · Pendiente/).waitFor();
  await detail.getByText(/Registrar factura, gasto/).click();
  await detail.getByLabel("Referencia del documento").fill("T1");
  await detail.getByLabel("Valor bruto COP").fill("120");
  await detail.getByLabel("Valor antes de impuestos COP").fill("100");
  await detail.getByText("Guardar movimiento").click();
  await detail.getByText(/La referencia ya está registrada/).waitFor();
  await detail.getByLabel("Referencia del documento").fill("F2");
  await detail.getByText("Guardar movimiento").click();
  await detail.getByText("Historial complementario (1)").waitFor();
  await detail.getByLabel("Movimiento",{exact:true}).selectOption("payment");
  await detail.getByLabel("Documento complementario").selectOption("1");
  await detail.getByText("Usar saldo completo").click();
  assert.equal(Number(await detail.getByLabel("Cobro recibido COP").inputValue()),120);
  await detail.getByLabel("Comprobante del abono").fill("P1");
  await detail.getByLabel("Cobro recibido COP").fill("40");
  await detail.getByText("Guardar movimiento").click();
  await detail.getByText("Historial complementario (2)").waitFor();
  assert.equal(await page.evaluate(()=>window.saved.revision),1);
  const [download]=await Promise.all([page.waitForEvent("download"),detail.getByText("Descargar informe del servicio").click()]);
  const excel=createRequire(import.meta.url)("xlsx");
  const book=excel.readFile(await download.path());
  assert.deepEqual(book.SheetNames,["Servicio","Conciliación","Visitas","Cuentas","Cierre","Movimientos","Historial complementario"]);
  assert.equal(book.Sheets.Cierre.B4.v,220);
  assert.equal(book.Sheets.Cierre.B5.v,40);
  assert.equal(book.Sheets.Cierre.B6.v,180);
  assert.equal(book.Sheets.Cierre.B18.v,220-140000);
  assert.equal(book.Sheets.Cierre.B19,undefined);
  assert.equal(book.Sheets["Conciliación"].E4.v,3000);
  assert.equal(book.Sheets.Visitas.J2.v,40000);
  assert.equal(book.Sheets.Cuentas.B2.v,"Cuenta de prueba");
  assert.ok(!JSON.stringify(book.Sheets).includes("999999"));
  await detail.getByText(/Agenda · Visita de prueba/).click();
  await detail.getByText("Conciliación de la visita").waitFor();
  assert.match(await detail.innerText(),/2 personas registraron/);
  await detail.getByText(/Cobros · Cuenta de prueba/).click();
  await detail.getByText("Abrir en Cobros").click();
  assert.equal(await page.evaluate(()=>window.opened),"bill:b");
  await page.getByRole("button",{name:"Informe",exact:true}).click();
  await page.getByLabel("Mes de corte").fill("2026-12");
  await page.getByLabel("Proyecto técnico").selectOption("p");
  const summary=page.locator("section.wc-card").filter({hasText:"Facturación técnica"});
  await summary.getByText("2027-02",{exact:true}).waitFor();
  assert.match(await summary.innerText(),/90/);
  await page.getByLabel("Estado del cierre").selectOption("pending");
  await page.locator(".wc-closings").getByRole("button",{name:/Servicio de prueba/}).click();
  await detail.getByText(/Cierre del servicio · Pendiente/).waitFor();
  console.log("OK · Propuesta → visita → cuenta y alertas de campo en Chrome.");
}finally{await browser.close();}
