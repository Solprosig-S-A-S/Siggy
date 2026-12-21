import assert from "node:assert/strict";
import {build} from "esbuild";
import {createRequire} from "node:module";
const require=createRequire(new URL("../tmp/siggy-browser-test/package.json",import.meta.url));
const {chromium}=require("playwright-core");
const {outputFiles}=await build({
  stdin:{loader:"jsx",resolveDir:process.cwd(),contents:`
    import React from "react";
    import {createRoot} from "react-dom/client";
    import {setAccountScope} from "./src/lib/accountStorage";
    import {ClientSheet} from "./src/components/ServiceClients";
    setAccountScope("local","admin_operaciones");
    const company={name:"Empresa de prueba",kind:"Empresa",nit:"123",id:"test",email:"company@example.test"};
    const rows=[{kind:"personal",quantity:2,staff:{minutes:91}},{kind:"personal",quantity:1,staff:{minutes:9}}];
    const quote={estado:"DESPACHADO",requires_financial_review:false,base_gravable:100000,valor_iva:0,
      subtotal_honorarios:70000,subtotal_insumos:0,costo_transporte:10000,
      propuesta_economica_payload:{matriz_presupuesto:{reviewed:true,rows}}};
    window.calls=[];
    window.rpc=(method,args)=>{
      if(method==="service_companies")return {range:async()=>({data:[company]})};
      if(method==="quotation_service_scope")return {data:{payer:"test",beneficiary:"test",revision:1,
        service_type:"Formación",description:"Caso local",kind:"project"}};
      if(method==="authorize_service_brief"){
        window.calls.push(args.p_input);return {data:args.p_input};
      }
      return {data:method==="service_type_options"?[]:null};
    };
    createRoot(document.getElementById("root")).render(<ClientSheet nit="123" code="Q" finance={true} quote={quote}/>);
  `},define:{"import.meta.env":"{}"},bundle:true,write:false,outdir:"out",platform:"browser",
  plugins:[{name:"mock",setup(b){
    b.onResolve({filter:/\/supabase$/},({path})=>({path,namespace:"fake"}));
    b.onLoad({filter:/.*/,namespace:"fake"},()=>({contents:"export const getSupabaseClient=()=>({rpc:window.rpc});"}));
  }}]
});
const browser=await chromium.launch({channel:"chrome",headless:true});
try{
  const page=await browser.newPage();
  page.setDefaultTimeout(8000);
  page.on("pageerror",e=>console.error(e.message));
  await page.route("**/*",r=>r.fulfill({contentType:"text/html",body:'<div id="root"></div>'}));
  await page.goto("https://siggy.test/");
  for(const file of outputFiles){
    if(file.path.endsWith(".css"))await page.addStyleTag({content:file.text});
    else await page.addScriptTag({content:file.text});
  }
  await page.getByText("Abrir directorio").click();
  const hours=page.getByLabel("Horas del equipo",{exact:true});
  assert.equal(await hours.inputValue(),"3.1833");
  await page.getByText(/191 min en total/).waitFor();
  await page.getByLabel(/Retención sobre la base/).fill("0");
  await page.getByLabel(/Recurso para Técnica/).fill("70000");
  await hours.fill("4");
  const submit=page.getByText("Confirmar pase comercial de esta versión");
  await submit.click();
  await page.getByText(/Las horas del pase superan/).waitFor();
  assert.equal(await page.evaluate(()=>window.calls.length),0);
  await page.getByText("Usar horas de la matriz").click();
  assert.equal(await hours.inputValue(),"3.1833");
  await hours.fill("3");
  let confirm="";
  page.once("dialog",d=>{confirm=d.message();return d.accept();});
  await submit.click();
  await page.getByText(/Pase comercial registrado/).waitFor();
  assert.match(confirm,/3 h del equipo de 3.1833/);
  assert.equal(await page.evaluate(()=>window.calls[0].hours),3);
  console.log("OK · Pase comercial de la web, minutos, exceso rechazado y autorización parcial.");
}finally{await browser.close();}
