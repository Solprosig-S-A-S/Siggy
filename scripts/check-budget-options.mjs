import {build} from "esbuild";
import {createRequire} from "node:module";
import assert from "node:assert/strict";

const {chromium} = createRequire(new URL("../tmp/siggy-browser-test/package.json",import.meta.url))("playwright-core");
const app = await build({
  stdin:{resolveDir:process.cwd(),loader:"jsx",contents:`
    import React from "react";
    import {createRoot} from "react-dom/client";
    import {setAccountScope} from "./src/lib/accountStorage";
    import {QuoteBudgetPlanner} from "./src/components/QuoteBudgetPlanner";
    import {SavedOptionsProvider,SavedInput,SavedSelect} from "./src/components/SavedOptions";
    import {newBudgetRow,repriceBudgetStaff} from "./src/services/quoteBudget";
    import {ModuleCellScope} from "./src/components/technical/ModuleCellMenu";
    import {ModuleTable} from "./src/components/technical/ModuleTable";
    import {gridDefaults} from "./src/components/technical/useSheetPreferences";
    import {validateModule} from "./supabase/functions/_shared/technicalModules";
    import "./src/styles/main.css";
    setAccountScope(location.pathname.slice(1),"admin_operaciones");
    function Fixture(){
      const [unit,setUnit]=React.useState("KIT");
      const [plan,update]=React.useState({reviewed:false,clientAmount:null,rows:[
        {...newBudgetRow("personal"),description:"Facilitador SST",level:"Experto",quantity:null,unitCost:60000},
        {...newBudgetRow(),description:"Insumo",unitCost:350000,estimate:true}
      ]});
      const [model,change]=React.useState(()=>({
        id:crypto.randomUUID(),title:"Prueba",description:"",version:1,restricted:false,
        fields:[{id:crypto.randomUUID(),name:"Área",kind:"select",summary:"none",
          choices:Array.from({length:110},(_,i)=>"Área de la empresa número "+i).join("|")}],
        rows:[{id:crypto.randomUUID(),cells:{}}]
      }));
      return <SavedOptionsProvider>
        <SavedSelect catalog="stock-unit" value={unit} onChange={setUnit} label="Unidad" options={[["KIT","Kit"]]} maxLength={50}/>
        <SavedInput catalog="topic" aria-label="Temática"/>
        <SavedInput catalog="topic" aria-label="En otro formulario"/>
        <QuoteBudgetPlanner plan={plan} onChange={p=>update(repriceBudgetStaff(p,1))} durationHours={1}
          categories={[]} historyCount={0} brief="" channel="ARL_SURA" />
        <ModuleCellScope><ModuleTable model={model} modules={[model]} change={m=>{validateModule(m);change(m);}} locked={false}
          project="test" prefs={{value:gridDefaults}} finance={true} /></ModuleCellScope>
      </SavedOptionsProvider>;
    }
    createRoot(document.getElementById("root")).render(<Fixture/>);
  `},bundle:true,write:false,platform:"browser",outdir:"out",define:{"import.meta.env":"{}"},
  plugins:[{name:"isolated",setup(b){
    b.onResolve({filter:/\/lib\/supabase$/},({path,importer})=>importer.endsWith("SavedOptions.tsx") ? {path,namespace:"fake"} : undefined);
    b.onLoad({filter:/.*/,namespace:"fake"},()=>({contents:`
      export const getSupabaseClient=()=>({rpc:(_,args)=>window.rpc(args)});
      export const supabase=null;
    `}));
  }}]
});
const browser=await chromium.launch({channel:"chrome",headless:true});
try {
  const page=await browser.newPage({viewport:{width:1360,height:920}});
  page.setDefaultTimeout(5000);
  const errors=[];
  page.on("pageerror",error=>{errors.push(error);console.error(error.message);});
  const remote=new Map();
  let offline=false;
  await page.exposeFunction("rpc",({p_scope,p_additions})=>{
    if(offline)return {error:true};
    remote.set(p_scope,[...remote.get(p_scope)||[],...p_additions]);
    return {data:p_additions.length ? [] : remote.get(p_scope)};
  });
  await page.route("**/*",r=>r.fulfill({contentType:"text/html",body:'<div id="root"></div>'}));
  async function open(id){
    await page.goto("https://siggy.test/"+id);
    for(const file of app.outputFiles)await (file.path.endsWith(".css")?page.addStyleTag({content:file.text}):page.addScriptTag({content:file.text}));
    await page.getByLabel("Temática",{exact:true}).waitFor();
  }
  const options=()=>page.getByLabel("En otro formulario").evaluate(e=>Array.from(e.list.options,o=>o.value));
  await open("one");
  const review=page.locator(".budget-review");
  assert.equal(await review.locator("section li").count(),2);
  assert.match(await review.innerText(),/413\.000/);
  await review.getByText("Completar",{exact:true}).click();
  assert.equal(await page.evaluate(()=>document.activeElement.getAttribute("data-budget-field")),"cantidad de personas");
  await page.keyboard.type("2");
  await review.getByText("Confirmar costo",{exact:true}).click();
  assert.match(await review.innerText(),/554\.600/);
  await review.getByText("Confirmar presupuesto").click();
  await review.getByText("Precio confirmado").waitFor();
  const area=page.getByLabel("Área · fila 1",{exact:true});
  await area.selectOption("|");
  await page.getByLabel("Nueva opción para Área").fill("Área nueva");
  await page.getByText("Añadir y usar").click();
  assert.equal(await area.inputValue(),"Área nueva");
  await page.getByLabel("Unidad",{exact:true}).selectOption("");
  await page.getByLabel("Nueva opción de Unidad").fill("Rollo");
  await page.keyboard.press("Enter");
  assert.equal(await page.getByLabel("Unidad",{exact:true}).inputValue(),"Rollo");
  offline=true;
  const topic=page.getByLabel("Temática",{exact:true});
  await topic.fill("  Tema   libre ");
  await topic.blur();
  assert.deepEqual(await options(),["Tema libre"]);
  await topic.fill("tema libre");
  await topic.blur();
  await open("one");
  assert.deepEqual(await options(),["Tema libre"]);
  offline=false;
  await page.getByText("Reintentar",{exact:true}).click();
  await page.locator(".saved-options-warning").waitFor({state:"hidden"});
  await open("two");
  assert.deepEqual(await options(),[]);
  await page.evaluate(()=>localStorage.clear());
  await open("one");
  await page.waitForFunction(()=>document.querySelector('[aria-label="En otro formulario"]').list.options.length===1);
  assert.deepEqual(await options(),["Tema libre"]);
  assert.equal(await page.locator('select[aria-label="Unidad"] option[value="Rollo"]').count(),1);
  assert.deepEqual(errors,[]);
  console.log("OK: presupuesto, foco, precio, confirmación, columna con más de 100 opciones, guardado y aislamiento con sincronización simulada.");
} finally { await browser.close(); }
