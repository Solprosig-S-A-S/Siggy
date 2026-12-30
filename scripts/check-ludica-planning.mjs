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
    import {QuoteBudgetPlanner} from "./src/components/QuoteBudgetPlanner";
    import {QuoteScopeSummary} from "./src/components/QuoteScopeSummary";
    import {quoteScope} from "./src/services/quoteScope";
    import {LinePlanning} from "./src/components/LinePlanning";
    setAccountScope("pilot","ludica_vivencial");
    const people=["a","b"].map(id=>({id,user_id:id,nombre_completo:id,activo:true,verificado_por_operaciones:true,tarifa_hora:1}));
    window.rpc=async(name,args)=>{
      if(name==="my_line_prices")return {data:[{id:"p",label:"Test",kind:"personal",amount:20000,preferred:true,revision:1}]};
      if(name==="line_plan_list")return {data:[{id:"q",code:"pilot",title:"Taller",company:"Test",revision:2,
        field:args.p_line==="LUDICA_VIVENCIAL"?{minutes:182,fees:121334,travel:0}:undefined,
        budget:121334,fees:121334,travel:0,supplies:0,duration:91,minutes:182,
        resources:[{kind:"personal",label:"Facilitar",quantity:2,rate:40000,minutes:91,cost:60667}]}]};
      if(name==="save_line_plan"){window.saved=args;return {data:3};}
      throw Error(name);
    };
    const root=createRoot(document.getElementById("root"));
    function Quote(){
      const [plan,update]=React.useState(null);
      const [draft,change]=React.useState({methodology:"Texto previo",phases:[]});
      window.quote={plan,draft};
      return <><QuoteBudgetPlanner plan={plan} channel="PARTICULAR" durationHours={1.5} categories={[]} historyCount={0}
        brief="Prueba" readOnly={false} onChange={update} suggestOptions={async()=>[{
          title:"Idea de prueba",description:"Prueba",steps:["Aprender","Practicar"],assumptions:"",tradeoff:"",rows:[]
        }]}/>
        <QuoteScopeSummary confirmed={false} scope={quoteScope(plan,[],90)} plan={plan} participants={20} minutes={90}
          draft={draft} change={change} showBudget editable navigate={()=>{}}/></>;
    }
    window.openProject=()=>{setAccountScope("pilot","tecnica_higiene");root.render(<LinePlanning key="project" technical fixedQuote="q" people={people} projectTeam={{minutes:184,fees:123000}}/>)};
    window.openQuote=()=>{setAccountScope("pilot","admin_operaciones");root.render(<Quote/>)};
    root.render(<LinePlanning people={people} onAgenda={code=>window.agenda=code}/>);
  `},define:{"import.meta.env.MODE":'"qa"',"import.meta.env":'{}'},bundle:true,write:false,outdir:"out",platform:"browser",
  plugins:[{name:"fixtures",setup(b){
    b.onResolve({filter:/\/lib\/supabase$/},({path})=>({path,namespace:"fake"}));
    b.onLoad({filter:/.*/,namespace:"fake"},()=>({contents:"export const getSupabaseClient=()=>({rpc:window.rpc}),getRuntimeConfig=()=>({}),isLiveSupabaseConfigured=()=>false,hasCloudSession=async()=>false;"}));
  }}]
});
const browser=await chromium.launch({channel:"chrome",headless:true});
try{
  const page=await browser.newPage();
  page.setDefaultTimeout(5000);
  await page.route("**/*",r=>r.abort());
  await page.setContent('<div id="root"></div>');
  await page.evaluate(()=>{if(!crypto.randomUUID)crypto.randomUUID=()=>String(Math.random());});
  for(const f of outputFiles){
    if(f.path.endsWith(".css"))await page.addStyleTag({content:f.text});
    else await page.addScriptTag({content:f.text});
  }
  await page.getByText("Precios guardados · opcional").click();
  await page.getByText(/Por defecto Test/).waitFor();
  await page.getByText("Publicado en campo").waitFor();
  assert.match(await page.locator(".plan-summary").innerText(),/Disponible estimado\s*\$\s*0/);
  const team=page.locator(".plan-team-actions");
  const split=page.locator(".op-links").filter({hasText:"Repartir 3 h 2 min"});
  await split.locator("summary").click();
  await split.locator("select").selectOption("a");
  await split.locator("select").selectOption("b");
  await split.getByRole("button",{name:"Repartir por igual"}).click();
  await split.getByText("Aplicar al plan").click();
  assert.equal(await team.first().locator("select").inputValue(),"a");
  assert.equal(await team.count(),2);
  await team.last().locator("select").selectOption("b");
  assert.equal(await page.getByText("Abrir agenda").isDisabled(),true);
  await page.getByText("Guardar equipo y plan").click();
  await page.getByText(/Plan guardado/).waitFor();
  const saved=await page.evaluate(()=>window.saved);
  assert.equal(saved.p_revision,2);
  assert.deepEqual(saved.p_items.map(r=>[r.person,Math.round(r.quantity*60),r.cost]),[["a",91,1],["b",91,1]]);
  await page.getByText("Abrir agenda").click();
  assert.equal(await page.evaluate(()=>window.agenda),"pilot");
  await page.getByText("+ Facilitador",{exact:true}).click();
  assert.equal(await team.last().locator("input[type=number]").last().inputValue(),"20000");
  await team.last().locator("input[type=number]").first().fill("45");
  assert.equal(await page.getByLabel("Minutos fila 3").inputValue(),"45");
  assert.equal(await page.evaluate(()=>window.dispatchEvent(new Event("siggy:leave-line-plan",{cancelable:true}))),false);
  await page.evaluate(()=>window.openProject());
  await page.getByText("Asignaciones del proyecto").waitFor();
  assert.match(await page.locator(".plan-summary").innerText(),/Exceso previsto\s*\$\s*1[.]?666/);
  await page.getByText("Exceso de horas del equipo · 0 h 2 min").waitFor();
  assert.equal(await page.locator(".plan-team-actions").count(),0);
  await page.evaluate(()=>window.openQuote());
  await page.getByText(/Por defecto Test/).waitFor();
  await page.getByRole("button",{name:"Agregar facilitadores",exact:true}).click();
  assert.equal(await page.evaluate(()=>window.quote.plan.rows[0].unitCost),30000);
  await page.getByRole("button",{name:"Proponer presupuestos con IA"}).click();
  await page.getByText("Usar solo la idea y conservar mis partidas").click();
  assert.equal(await page.evaluate(()=>window.quote.plan.rows[0].unitCost),30000);
  page.once("dialog",d=>d.accept());
  await page.getByText("Usar idea y distribuir los 90 min").click();
  const draft=await page.evaluate(()=>window.quote.draft);
  assert.match(draft.methodology,/Texto previo/);
  assert.equal(draft.phases.at(-1).minuto_fin,90);
  console.log("OK · Tarifa guardada, propuesta sin sustitución de partidas y cronograma.");
  console.log("OK · Plazas, minutos, tarifas, guardado, aviso de edición y paso a la agenda.");
}finally{await browser.close();}
