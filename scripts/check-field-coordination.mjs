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
    window.rpc=async(name,{p_action,p_data})=>{
      window.calls.push([name,p_action,p_data]);
      if(p_action==="list")return {data:{...visit,version:"version",guide:"Preparar materiales",team:[
        {worker:"first",primary:true,name:"Titular",revision:0,allowed:0},
        {worker:"second",name:"Apoyo",revision:0,allowed:0}]}};
      if(p_data.worker==="second")return {error:{code:"P0001",message:"Plan desactualizado"}};
      return {data:{revision:1}};
    };
    createRoot(document.getElementById("root")).render(<FieldCoordination events={[visit,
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
  for (const row of [forms.last(),forms.first()]){
    await row.getByText("Revisar metodología",{exact:false}).click();
    await row.locator('[name=minutes]').fill("24");
    await row.locator('[name=hourly_rate]').fill("100");
    await row.locator('[name=travel_estimate]').fill("0");
  }
  await forms.first().locator('[type=submit]').click();
  await page.getByText("Plan publicado para Titular.").waitFor();
  assert.equal(await forms.last().locator("textarea").inputValue(),"Preparar materiales");
  assert.deepEqual(await page.evaluate(()=>window.calls.at(-1)),["field_plan","publish",{
    event:"event",worker:"first",version:"version",revision:0,instructions:"Preparar materiales",minutes:24,hourly_rate:100,travel_estimate:0
  }]);
  await forms.last().locator('[type=submit]').click();
  await page.getByText("Plan desactualizado").waitFor();
  assert.equal(await forms.last().locator("[name=minutes]").inputValue(),"24");
  await page.setViewportSize({width:360,height:780});
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=360),true);
  console.log("OK · Selección, publicación individual, borradores simultáneos, conflicto y ancho reducido.");
} finally {await browser.close();}
