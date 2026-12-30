import assert from "node:assert/strict";
import { build } from "esbuild";
import { createRequire } from "node:module";
const require = createRequire(new URL("../tmp/siggy-browser-test/package.json",import.meta.url));
const {chromium}=require("playwright-core");
const {outputFiles}=await build({
  stdin:{loader:"jsx",resolveDir:process.cwd(),contents:`
    import React from "react";
    import {createRoot} from "react-dom/client";
    import {setAccountScope} from "./src/lib/accountStorage";
    import {FieldCoordination} from "./src/components/FieldCoordination";
    setAccountScope("local","admin_operaciones");
    const visit={id:"event",title:"Visita de prueba",start_time:"2026-12-21T13:00:00Z",end_time:"2026-12-21T14:00:00Z"};
    window.calls=[];
    const budget={quote:"q",fees:90,travel:20000,minutes:65,other_fee_minutes:1200,other_minutes:12,other_travel:5000,
      current_fee_minutes:600,current_travel:0,current_minutes:6};
    window.rpc=async(name,{p_action,p_data})=>{
      window.calls.push([name,p_action,p_data]);
      if(p_action==="list")return {data:{...visit,budget,version:"version",guide:"Preparar materiales",team:[
        {worker:"first",primary:true,name:"Titular",revision:0,allowed:0},
        {worker:"second",name:"Apoyo",revision:1,minutes:6,hourly_rate:100,travel_estimate:0,reported:true,report_revision:3,spent:100,allowed:0}]}};
      if(p_data.worker==="second")return {error:{code:"P0001",message:"Plan desactualizado"}};
      return {data:{revision:1,budget:{...budget,current_fee_minutes:3000,current_minutes:30}}};
    };
    createRoot(document.getElementById("root")).render(<FieldCoordination facilitadores={[{user_id:"first",tarifa_hora:85},{user_id:"second",tarifa_hora:120}]} getFieldBudget={()=>({reviewed:true,rows:[{kind:"personal",quantity:1,unitCost:60,staff:{minutes:30,hourlyRate:120}},{kind:"transporte",quantity:1,unitCost:20000}]})} events={[visit,
      {...visit,id:"tech",technical_workspace_id:"workspace"},{...visit,id:"cancelled",status:"cancelled"}]} focusDate="2026-12-21"/>);
  `},bundle:true,write:false,outdir:"out",platform:"browser",
  plugins:[{name:"fixtures",setup(b){
    b.onResolve({filter:/\/(supabase|ludicaCalendarService)$/},({path})=>({path,namespace:"fake"}));
    b.onLoad({filter:/.*/,namespace:"fake"},()=>({contents:`
      export const getSupabaseClient=()=>({rpc:window.rpc}),formatCOPCurrency=String;
      export const bogotaTime=()=> "08:00",bogotaDate=()=> "2026-12-21";
    `}));
  }}]
});
const browser=await chromium.launch({channel:"chrome",headless:true});
try{
  const page=await browser.newPage();
  page.setDefaultTimeout(5000);
  await page.route("**/*",r=>r.abort());
  await page.setContent('<div id="root"></div>');
  for(const file of outputFiles){
    if(file.path.endsWith(".css"))await page.addStyleTag({content:file.text});
    else await page.addScriptTag({content:file.text});
  }
  await page.locator("summary").click();
  assert.equal(await page.locator("option").count(),2);
  await page.locator("select").selectOption("event");
  const forms=page.locator("form");
  assert.equal(await forms.first().locator("[name=hourly_rate]").inputValue(),"85");
  assert.equal(await forms.last().locator("[name=hourly_rate]").inputValue(),"100");
  assert.equal(await forms.first().locator("[name=travel_estimate]").inputValue(),"0");
  for (const row of [forms.last(),forms.first()]){
    await row.getByText("Revisar metodología",{exact:false}).click();
    await row.locator('[name=minutes]').fill("24");
    await row.locator('[name=hourly_rate]').fill("100");
    await row.locator('[name=travel_estimate]').fill("0");
  }
  await forms.first().getByText("Sin publicar · Honorarios y transporte 40").waitFor();
  const panel=page.locator(".field-budget");
  await panel.getByText("Exceso 10",{exact:true}).waitFor();
  await panel.getByText("Disponible 5 min").waitFor();
  await forms.first().locator('[name=travel_estimate]').fill("16000");
  await panel.getByText("Exceso 1000",{exact:true}).waitFor();
  let refused="";
  page.once("dialog",async d=>{refused=d.message();await d.dismiss();});
  await forms.first().locator('[type=submit]').click();
  assert.match(refused,/Transporte · Exceso/);
  assert.doesNotMatch(refused,/Honorarios · Exceso/);
  assert.equal(await page.evaluate(()=>window.calls.length),1);
  await forms.first().locator('[name=travel_estimate]').fill("0");
  await forms.first().locator('[type=submit]').click();
  await page.getByText("Plan publicado para Titular.").waitFor();
  assert.equal(await forms.last().locator("textarea").inputValue(),"Preparar materiales");
  assert.deepEqual(await page.evaluate(()=>window.calls.at(-1)),["field_plan","publish",{
    event:"event",worker:"first",version:"version",revision:0,report_revision:null,instructions:"Preparar materiales",minutes:24,hourly_rate:100,travel_estimate:0,
    budget:{quote:"q",fees:90,travel:20000,minutes:65,other_fee_minutes:1200,other_minutes:12,other_travel:5000,
      current_fee_minutes:600,current_travel:0,current_minutes:6},confirm_overrun:false
  }]);
  await forms.first().locator('[type=submit]').click();
  await page.getByText(/Este plan ya está publicado/).waitFor();
  assert.equal(await page.evaluate(()=>window.calls.length),2);
  let warning="";
  page.once("dialog",async d=>{warning=d.message();await d.dismiss();});
  await forms.last().locator('[type=submit]').click();
  assert.match(warning,/informe de Apoyo/);
  assert.match(warning,/Honorarios · Exceso/);
  assert.equal(await page.evaluate(()=>window.calls.length),2);
  page.once("dialog",d=>d.accept());
  await forms.last().locator('[type=submit]').click();
  await page.getByText("Plan desactualizado").waitFor();
  assert.equal(await page.evaluate(()=>window.calls.at(-1)[2].report_revision),3);
  assert.equal(await page.evaluate(()=>window.calls.at(-1)[2].confirm_overrun),true);
  assert.equal(await forms.last().locator("[name=minutes]").inputValue(),"24");
  await page.setViewportSize({width:360,height:780});
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=360),true);
  await page.evaluate(()=>{
    window.rpc=async()=>({data:{start_time:"2026-12-21T13:00:00Z",end_time:"2026-12-21T14:00:00Z",
      team:[{worker:"first",primary:true,name:"Titular",revision:0,allowed:0}],
      budget:{quote:"q",fees:60,travel:20000,minutes:30,other_minutes:0,other_travel:0,other_fee_minutes:0,
        current_fee_minutes:0,current_travel:0,current_minutes:0}}});
  });
  page.once("dialog",d=>d.accept());
  await page.getByRole("button",{name:"Actualizar",exact:true}).click();
  await page.getByText(/minutos de la cotización/).waitFor();
  assert.equal(await forms.first().locator("[name=minutes]").inputValue(),"30");
  assert.equal(await forms.first().locator("[name=hourly_rate]").inputValue(),"85");
  assert.equal(await forms.first().locator("[name=travel_estimate]").inputValue(),"20000");
  await page.evaluate(()=>{
    window.rpc=async()=>({data:{start_time:"2026-12-21T13:00:00Z",end_time:"2026-12-21T14:00:00Z",
      team:[{worker:"first",primary:true,name:"Titular",revision:0,allowed:0}],
      budget:{quote:"q",fees:60,travel:20000,minutes:30,other_minutes:0,other_travel:0,other_fee_minutes:0,
        plan_revision:1,has_travel:true,proposed:[{worker:"first",kind:"personal",task:"Coordinar grupos",quantity:.5,cost:110}],
        current_fee_minutes:0,current_travel:0,current_minutes:0}}});
  });
  page.once("dialog",d=>d.accept());
  await page.getByRole("button",{name:"Actualizar",exact:true}).click();
  await page.getByText(/tarea de Lúdica/).waitFor();
  assert.equal(await forms.first().locator("[name=instructions]").inputValue(),"Coordinar grupos");
  assert.equal(await forms.first().locator("[name=hourly_rate]").inputValue(),"110");
  assert.equal(await forms.first().locator("[name=travel_estimate]").inputValue(),"0");
  await page.evaluate(()=>{
    const previous=window.rpc;
    window.rpc=async()=>{
      const result=await previous();
      const budget=result.data.budget;
      Object.assign(budget,{event:"event",fees:165,travel:21001,minutes:90,
        visits:[{id:"event",worker:"first",capacity:60},{id:"next",worker:"first",capacity:120}]});
      budget.resource=21200;
      budget.reserves={fees:165,travel:21001,returned:20,other:100};
      budget.proposed[0].quantity=1.5;
      budget.proposed.push({worker:"first",kind:"transporte",quantity:1,cost:21001});
      return result;
    };
  });
  page.once("dialog",d=>d.accept());
  await page.getByRole("button",{name:"Actualizar",exact:true}).click();
  await page.getByText(/saldo repartido entre 2 visitas/).waitFor({timeout:6000});
  assert.equal(await forms.first().locator("[name=minutes]").inputValue(),"30");
  assert.equal(await forms.first().locator("[name=hourly_rate]").inputValue(),"110");
  assert.equal(await forms.first().locator("[name=travel_estimate]").inputValue(),"10501");
  const authorized=panel.locator(".field-balance").filter({hasText:"Recurso autorizado"});
  await authorized.getByText("Exceso 46",{exact:true}).waitFor();
  await forms.first().locator("[name=travel_estimate]").fill("21101");
  await authorized.getByText("Exceso 146",{exact:true}).waitFor();
  console.log("OK · Reparto en dos visitas, selección, publicación individual, borradores simultáneos, conflicto y ancho reducido.");
} finally {await browser.close();}
