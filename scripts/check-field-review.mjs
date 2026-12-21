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
      field:[{event_id:"e",quote_id:"q",plans:2,unread:0,withdrawn:0,missing:0,fees:80000,
        estimate:20000,reports:2,spent:23000,duplicates:2,pending:1,over_limit:0,claims:1,
        claimed_fees:40000,claimed_transport:11500,paid:null}],
      bills:[{id:"b",facilitador_id:"user",numero_consecutivo:"Cuenta de prueba",estado:"RADICADA",
        total_liquidado:51500,fecha_radicacion:"2026-12-21",items:[{evento_id:"e"}]}]},warnings:[]};
    const props={identity:{id:"test",role:"admin_operaciones"},people:[],orders:[],audits:[],mail:[],
      quotes:[{id:"q",tematica:"Servicio de prueba",empresa_nombre:"Prueba",empresa_nit:"1",
        linea_operativa:"LUDICA_VIVENCIAL",estado:"DESPACHADO",codigo_consecutivo:"A",subtotal_honorarios:80000,
        costo_transporte:20000,creado_en:"2026-12-20"}],
      events:[{id:"e",title:"Visita de prueba",status:"completed",category:"ludica_arl",
        cotizacion_id:"q",start_time:"2026-12-21T13:00:00Z",end_time:"2026-12-21T14:00:00Z"}]};
    createRoot(document.getElementById("root")).render(<WorkCenter {...props} start="field"
      onClose={()=>{}} open={r=>window.opened=r.key}/>);
  `},define:{"import.meta.env":"{}"},bundle:true,write:false,outdir:"out",platform:"browser",
  plugins:[{name:"fixture",setup(b){
    b.onResolve({filter:/\/workCenterSources$/},({path})=>({path,namespace:"mock"}));
    b.onLoad({filter:/.*/,namespace:"mock"},()=>({contents:`
      export const loadSupplement=async()=>window.fixture,logContact=()=>{},resolveMessage=()=>{};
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
  await detail.getByText(/Agenda · Visita de prueba/).click();
  await detail.getByText("Conciliación de la visita").waitFor();
  assert.match(await detail.innerText(),/2 personas registraron/);
  await detail.getByText(/Cobros · Cuenta de prueba/).click();
  await detail.getByText("Abrir en Cobros").click();
  assert.equal(await page.evaluate(()=>window.opened),"bill:b");
  console.log("OK · Propuesta → visita → cuenta y alertas de campo en Chrome.");
}finally{await browser.close();}
