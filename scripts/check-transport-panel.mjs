import { build } from "esbuild";
import { createRequire } from "node:module";
import assert from "node:assert/strict";
const { chromium } = createRequire(new URL("../tmp/siggy-browser-test/package.json", import.meta.url))("playwright-core");
const app = await build({
  stdin: { resolveDir:process.cwd(), loader:"jsx", contents:`
    import React from "react";
    import {createRoot} from "react-dom/client";
    import "./src/styles/main.css";
    import "./src/styles/modules.css";
    import "./src/styles/site.css";
    import "./src/styles/controls.css";
    import "./src/components/QuoteBudgetPlanner.css";
    import {TransportEstimate} from "./src/components/TransportEstimate";
    import {setAccountScope} from "./src/lib/accountStorage";
    setAccountScope("transport-test");
    window.calls=[];
    window.client={
      functions:{invoke:async (name,{body})=>{
        window.calls.push(body);
        if(window.failed) return {error:true};
        return {data:{outbound:{distanceMeters:4000,durationSeconds:900},
          inbound:body.roundTrip && !window.partial ? {distanceMeters:9000,durationSeconds:1500} : undefined}};
      }},
      rpc:(name,args)=>({abortSignal:async()=>({data:{
        count:window.historyReady && args.p_provider==="inDrive" && args.p_origin_lat===10.413 ? 4 : 2,
        average:22000, rows:[]}})})
    };
    function Fixture(){
      const [to,setTo]=React.useState(null);
      const [rows,setRows]=React.useState([]);
      const [locked,setLocked]=React.useState(false);
      window.lock=setLocked;
      return <div className="enterprise-shell module-workspace" data-theme="light" data-module="COTIZADOR_TRI_PANEL">
        <section className="quote-location-panel"><header className="quote-budget-header"><h2>Ubicación y transporte</h2></header>
        <TransportEstimate destination={to} onDestinationChange={setTo} destinationLocked={locked}
          transportRows={rows} canAddRow onApply={item=>{
            window.result=item;
            setRows([{id:"row",label:item.description,origin:item.transportOrigin,quantity:item.quantity,unitCost:item.unitCost}]);
            return "row";
          }}/>
        </section>
      </div>;
    }
    createRoot(document.getElementById("root")).render(<Fixture/>);
  `},
  bundle:true,write:false,platform:"browser",outdir:"out",define:{"import.meta.env":"{}"},loader:{".png":"dataurl"},
  plugins:[{name:"isolated",setup(b){
    b.onResolve({filter:/\/supabase$/},({path})=>({path,namespace:"fake"}));
    b.onLoad({filter:/.*/,namespace:"fake"},()=>({contents:"export const getSupabaseClient=()=>window.client;"}));
  }}]
});
const browser=await chromium.launch({channel:"chrome",headless:true});
try{
  const page=await browser.newPage({viewport:{width:1150,height:870}});
  page.setDefaultTimeout(6500);
  const places={Manga:10.413, Centro:10.403, "Alto Bosque":10.39583, Mamonal:10.3591};
  await page.route("**/*",r=>{
    const url=new URL(r.request().url());
    if(url.hostname==="siggy.test")return r.fulfill({contentType:"text/html",body:'<div id="root"></div>'});
    if(url.hostname==="photon.komoot.io"){
      const name=url.searchParams.get("q");
      if (!name) return r.fulfill({json:{features:[]}});
      return r.fulfill({json:{features:[{geometry:{type:"Point",coordinates:[-75.526,places[name]]},properties:{name,city:"Cartagena"}}]}});
    }
    return r.fulfill({contentType:"image/svg+xml",body:'<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256"/>'});
  });
  await page.goto("https://siggy.test");
  for(const file of app.outputFiles)await (file.path.endsWith(".css")?page.addStyleTag({content:file.text}):page.addScriptTag({content:file.text}));
  const input=name=>page.getByRole("combobox",{name});
  const pick=async (label,value)=>{
    await input(label).fill(value);
    await page.getByRole("listbox").getByRole("option",{name:new RegExp(value)}).click();
  };
  const apply=page.getByRole("button",{name:/Añadir al presupuesto|Actualizar presupuesto/});
  const total=page.locator(".transport-total");
  const amount=async expected=>{
    await page.waitForFunction(expected=>document.querySelector(".transport-total strong")?.innerText.replace(/\D/g,"")===String(expected),expected);
  };
  assert.equal(await page.evaluate(()=>window.calls.length),0);
  await pick("Salida","Manga");
  await pick("Llegada","Centro");
  await amount(15000);
  assert.equal(await page.evaluate(()=>window.calls.length),1);
  await apply.click();
  await page.getByText("En el presupuesto").waitFor();
  await page.getByLabel("Incluir regreso").check();
  await amount(40000);
  await page.getByText("Ajustes e historial de precios").click();
  await page.getByLabel("Vehículos",{exact:true}).fill("2");
  await page.getByLabel("Días de traslado").fill("3");
  await page.getByLabel(/Cargos diarios/).fill("1000");
  await amount(246000);
  await apply.click();
  const result=await page.evaluate(()=>window.result);
  assert.equal(result.quantity,2);
  assert.equal(result.unitCost,123000);
  assert.equal(result.transportOrigin.label,"Manga, Cartagena");
  assert.equal(result.rowId,"row");
  await page.getByLabel("Vehículos",{exact:true}).fill("1");
  await page.getByLabel("Días de traslado").fill("1");
  await page.getByLabel(/Cargos diarios/).fill("0");
  await page.evaluate(()=>{window.partial=true;window.historyReady=true});
  await page.getByLabel("Incluir regreso").uncheck();
  await amount(22000);
  await page.getByLabel("Incluir regreso").check();
  await total.getByText(/Distancia aproximada/).waitFor();
  await total.getByText(/inDrive/).waitFor();
  await page.getByLabel("Incluir regreso").uncheck();
  await page.evaluate(()=>window.failed=true);
  await pick("Llegada","Manga");
  await total.getByText(/puntos distintos/).waitFor();
  assert.equal(await apply.count(),0);
  await pick("Salida","Alto Bosque");
  await amount(14000);
  await pick("Llegada","Mamonal");
  await amount(35000);
  await page.getByLabel("Incluir regreso").check();
  await amount(70000);
  await page.getByText("Ajustes e historial de precios").click();
  await page.evaluate(()=>window.lock(true));
  await page.waitForFunction(()=>document.querySelector('[data-point="destination"] input').disabled);
  await input("Salida").fill("otra dirección");
  assert.equal(await apply.count(),0);
  await input("Salida").press("Escape");
  await amount(70000);
  for(const width of [390,1150]){
    await page.setViewportSize({width,height:810});
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
  }
  await page.evaluate(()=>window.lock(false));
  await page.getByText("Quitar salida").click();
  await input("Llegada").focus();
  await page.getByText("Quitar llegada").click();
  await input("Salida").focus();
  const map=page.locator(".coordinate-map");
  await map.click({position:{x:420,y:105}});
  await page.locator('[data-point="destination"][data-active=true]').waitFor();
  await map.click({position:{x:570,y:156}});
  await total.getByText(/Distancia aproximada/).first().waitFor();
  assert.ok(await input("Salida").inputValue());
  assert.ok(await input("Llegada").inputValue());
  console.log("OK · Selección, cálculo automático, presupuesto, regreso, historial, ruta parcial, Alto Bosque–Mamonal y bloqueo de llegada.");
} finally { await browser.close(); }
