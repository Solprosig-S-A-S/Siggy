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
    import "./src/styles/main.css";
    import "./src/styles/polish.css";
    import "./src/styles/modules.css";
    import "./src/styles/calendar.css";
    import "./src/styles/workflow-finish.css";
    import "./src/styles/access-control.css";
    import "./src/styles/site.css";
    import "./src/styles/controls.css";
    import "./src/components/QuoteBudgetPlanner.css";
    import {ClientSheet} from "./src/components/ServiceClients";
    import {QuoteDecision} from "./src/components/QuoteDecision";
    setAccountScope("local","admin_operaciones");
    const company={name:"Empresa de prueba",kind:"Empresa",nit:"123",id:"test",email:"company@example.test"};
    const rows=[{kind:"personal",quantity:2,staff:{minutes:91}},{kind:"personal",quantity:1,staff:{minutes:9}}];
    const quote={estado:"DESPACHADO",requires_financial_review:false,base_gravable:100000,valor_iva:0,
      subtotal_honorarios:70000,subtotal_insumos:0,costo_transporte:10000,
      propuesta_economica_payload:{matriz_presupuesto:{reviewed:true,rows}}};
    window.calls=[];
    window.invoke=async (name,{body})=>{
      window.calls.push({name,...body});
      return {data:{saved:true,accepted:body.approved,id:body.quoteId}};
    };
    window.rpc=(method,args)=>{
      if(method==="service_companies")return {range:async()=>({data:[company]})};
      if(method==="quotation_service_scope")return {data:{payer:"test",beneficiary:"test",revision:1,
        service_type:"Formación",description:"Caso local",kind:"project"}};
      if(method==="quotation_acceptance_history")return {data:{id:"id-Q",line:"TECNICA_HIGIENE",revision:"v1",scopeRevision:1,
        arl:false,total:119000,vat:19000,net:100000,hours:Number((rows.reduce((n,r)=>n+r.staff.minutes*r.quantity,0)/60).toFixed(4))}};
      return {data:method==="service_type_options"?[]:null};
    };
    const root=createRoot(document.getElementById("root"));
    window.decide=()=>root.render(<QuoteDecision code="Q" close={()=>{}} done={(approved,id)=>{window.result={approved,id}}}/>);
    root.render(
      <div className="enterprise-shell module-workspace" data-module="COTIZADOR_TRI_PANEL" data-theme="light">
        <section className="module-heading" />
        <div className="quote-toolbar" />
        <div className="quote-budget-actions quote-version-history" />
        <ClientSheet nit="123" code="Q" finance={true} quote={quote}/>
        <section className="quote-location-panel"><h2>Ubicación y transporte</h2></section>
        <p className="quote-budget-gate" />
        <section className="quote-budget" />
        <div className="connection-settings"><div className="connection-status-panel" /></div>
        <div className="site-offline-banner" />
        <div className="operation-banner" />
      </div>
    );
  `},define:{"import.meta.env":"{}"},bundle:true,write:false,outdir:"out",platform:"browser",
  plugins:[{name:"mock",setup(b){
    b.onResolve({filter:/\/supabase$/},({path})=>({path,namespace:"fake"}));
    b.onLoad({filter:/.*/,namespace:"fake"},()=>({contents:"export const getSupabaseClient=()=>({rpc:window.rpc,functions:{invoke:window.invoke}});"}));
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
  const checkEdges = async () => {
    for (const width of [390, 820, 1366, 1896]) {
      await page.setViewportSize({width, height: 900});
      const bounds = await page.locator(".enterprise-shell > *").evaluateAll(nodes =>
        nodes.map(node => {
          const {left, right} = node.getBoundingClientRect();
          return {name: node.className, left, right};
        }));
      const gutter = width <= 768 ? 12 : width <= 900 ? 20 : 32;
      const edge = Math.max(gutter, (width - 1376) / 2);
      for (const {name, left, right} of bounds) {
        assert.ok(Math.abs(left - edge) < 1 && Math.abs(right - width + edge) < 1,
          name + " a " + width + " px quedó entre " + left + " y " + right);
      }
    }
  };
  await page.getByText("Abrir ficha").waitFor();
  await checkEdges();
  await page.getByText("Abrir ficha").click();
  await page.getByText(/recibe el total sin IVA/).waitFor();
  await checkEdges();
  assert.equal(await page.evaluate(()=>window.calls.length),0);
  await page.evaluate(()=>window.decide());
  const dialog=page.getByRole("dialog");
  await dialog.getByText(/Horas del equipo · 3.1833/).waitFor();
  assert.match(await dialog.innerText(),/Técnica/);
  assert.match((await dialog.innerText()).replace(/[^0-9]/g,""),/11900019000100000/);
  await dialog.getByLabel(/Retención comercial/).fill("101");
  await dialog.getByText("Sí, fue aprobada").click();
  assert.equal(await page.evaluate(()=>window.calls.length),0);
  await dialog.getByLabel(/Retención comercial/).fill("0");
  await dialog.getByText("Sí, fue aprobada").click();
  await page.waitForFunction(()=>window.result?.approved);
  assert.deepEqual(await page.evaluate(()=>window.calls),[{name:"quotation-logistics-mail",action:"decide",quoteId:"id-Q",revision:"v1",scopeRevision:1,approved:true,arlConfirmed:false,hours:3.1833,retention:0,visitAt:undefined}]);
  console.log("OK · Pase comercial de la versión guardada, IVA, 191 minutos y límite de retención.");
}finally{await browser.close();}
