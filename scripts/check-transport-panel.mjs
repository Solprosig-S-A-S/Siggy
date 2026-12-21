import { build } from "esbuild";
import { createRequire } from "node:module";
import assert from "node:assert/strict";
const { chromium } = createRequire(new URL("../tmp/siggy-browser-test/package.json", import.meta.url))("playwright-core");
const app = await build({
  stdin: { resolveDir:process.cwd(), loader:"jsx", contents:`
    import React from "react";
    import {createRoot} from "react-dom/client";
    import "./src/styles/main.css";
    import "./src/components/QuoteBudgetPlanner.css";
    import {TransportEstimate} from "./src/components/TransportEstimate";
    import {cartagenaTransportRates} from "./src/services/transportEstimate";
    import {setAccountScope} from "./src/lib/accountStorage";
    setAccountScope("transport-test");
    const from={latitude:10.413,longitude:-75.526,label:"A",municipality:"Cartagena",source:"map"};
    const to={...from,latitude:10.403,label:"B"};
    window.rates=cartagenaTransportRates;
    window.calls=[];
    window.result=null;
    window.invoke=async (name,{body})=>{
      window.calls.push(body);
      return window.failed ? {error:true} : {data:{outbound:{distanceMeters:4000,durationSeconds:900},
        inbound:body.roundTrip && !window.partial ? {distanceMeters:9000,durationSeconds:1500} : undefined}};
    };
    function Fixture(){
      const [mode,setMode]=React.useState("route");
      return <TransportEstimate mode={mode} setMode={setMode} destination={to} destinationLocked
        transportRows={[{id:"row",label:"Prueba",quantity:1,origin:from}]} canAddRow
        onApply={item=>window.result=item}/>;
    }
    createRoot(document.getElementById("root")).render(<Fixture/>);
  `},
  bundle:true,write:false,platform:"browser",outdir:"out",define:{"import.meta.env":"{}"},
  plugins:[{name:"isolated",setup(b){
    b.onResolve({filter:/\/(supabase|CoordinateLocationPicker)$/},({path})=>({path,namespace:"fake"}));
    b.onLoad({filter:/.*/,namespace:"fake"},({path})=>({contents:path.endsWith("supabase")?
      "export const getSupabaseClient=()=>({functions:{invoke:window.invoke}});":
      "export const CoordinateLocationPicker=()=>null;"}));
  }}]
});
const browser=await chromium.launch({channel:"chrome",headless:true});
try{
  const page=await browser.newPage({viewport:{width:1150,height:870}});
  page.setDefaultTimeout(6000);
  await page.route("**/*",r=>r.fulfill({contentType:"text/html",body:'<div id="root"></div>'}));
  await page.goto("https://siggy.test");
  for(const file of app.outputFiles)await (file.path.endsWith(".css")?page.addStyleTag({content:file.text}):page.addScriptTag({content:file.text}));
  const button=name=>page.getByRole("button",{name,exact:true});
  const apply=button("Reemplazar partida con el estimado");
  await button("Ida y regreso").click();
  assert.equal(await page.evaluate(()=>window.calls.length),0);
  await button("Calcular ruta por carretera").click();
  await button("Ajustar tarifas y ruta").waitFor();
  assert.equal(await page.getByLabel("Kilómetros por carretera").count(),0);
  await page.getByLabel("Vehículos",{exact:true}).fill("2");
  await page.getByLabel("Días de traslado").fill("3");
  await page.getByLabel(/Cargos diarios/).fill("1000");
  await apply.click();
  const {result,rates}=await page.evaluate(()=>({result:window.result,rates:window.rates}));
  assert.equal(result.quantity,2);
  assert.equal(result.unitCost,(rates.corto.perRide+rates.urbano.perRide+1000)*3);
  assert.equal(result.transportOrigin.label,"A");
  assert.equal(result.rowId,"row");
  await button("Solo ida").click();
  await apply.click();
  assert.equal(await page.evaluate(()=>window.result.unitCost),(rates.corto.perRide+1000)*3);
  await button("Ida y regreso").click();
  await page.evaluate(()=>window.partial=true);
  await button("Recalcular ruta").click();
  await page.getByText(/Consulta el regreso/).waitFor();
  assert.equal(await apply.isDisabled(),true);
  await page.evaluate(()=>window.failed=true);
  await button("Recalcular ruta").click();
  await button("Usar cuota diaria").waitFor();
  assert.equal(await apply.count(),0);
  assert.equal(await page.getByLabel("Kilómetros por carretera").count(),0);
  await button("Ingresar datos de Google Maps").click();
  assert.equal(await apply.isDisabled(),true);
  for(const group of ["Ida","Regreso"]){
    const leg=page.getByRole("group",{name:group,exact:true});
    await leg.getByLabel("Kilómetros por carretera").fill("4");
    await leg.getByLabel("Minutos de viaje").fill("10");
  }
  await apply.click();
  assert.equal(await page.evaluate(()=>window.result.unitCost),(2*rates.corto.perRide+1000)*3);
  await page.getByLabel("Kilómetros por carretera").first().fill("");
  await button("Usar cuota diaria").click();
  assert.equal(await button("Cuota diaria").getAttribute("aria-pressed"),"true");
  await apply.click();
  assert.equal(await page.evaluate(()=>window.result.unitCost),(2*rates.urbano.perRide+1000)*3);
  await button("Por ruta").click();
  await button("Solo ida").click();
  await button("Usar cuota diaria").click();
  await apply.click();
  assert.equal(await page.evaluate(()=>window.result.unitCost),(rates.urbano.perRide+1000)*3);
  console.log("OK · Ida, regreso, días, vehículos, cargos, ruta parcial, entrada manual y cuota diaria.");
} finally { await browser.close(); }
