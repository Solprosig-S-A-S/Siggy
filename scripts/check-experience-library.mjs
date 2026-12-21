import assert from "node:assert/strict";
import { build } from "esbuild";
import { createRequire } from "node:module";
import { mkdir } from "node:fs/promises";

const bundle = await build({stdin:{resolveDir:process.cwd(),loader:"jsx",contents:`
  export * from "./src/data/experiences";
  export * from "./src/data/catalogSeed";
  export * from "./src/services/experienceLibrary";
  export * from "./src/services/workspaceDraftService";
`},write:false,format:"esm",bundle:true,define:{"import.meta.env.MODE":'"test"'}});
const code = bundle.outputFiles[0].text + "\n//# sourceURL=experience-tests.js";
const library = await import("data:text/javascript;base64," + Buffer.from(code).toString("base64"));
const { experiences, sourceActivities, selectedExperiences, experienceGuidance, suggestedTimeline, searchExperiences, BANCO_RAG_SEED, refreshCatalogReferences } = library;

assert.equal(sourceActivities.length,124);
assert.equal(new Set(experiences.map(row => row.id)).size,experiences.length);
assert.equal(BANCO_RAG_SEED.length,124);
for (const index of sourceActivities.keys()) {
  assert.ok(sourceActivities[index].length);
  assert.equal(BANCO_RAG_SEED[index].codigo_dinamica,library.formatSource(index+1));
  assert.doesNotMatch(JSON.stringify(BANCO_RAG_SEED[index]),/\$|\bCOP\b|@|\d{5}/);
}
for (const item of experiences) {
  assert.ok(sourceActivities.some(rows=>rows.includes(item)));
  assert.doesNotMatch(experienceGuidance("LUDICA",[item.id]), /\$|\bCOP\b|@|\d{5}|digest|commercial|SOL-LUD/);
}
const ids = ["torre","rompecocos","rcp","vr-vial"];
const prior = {empresa_nit:"000.000-1",codigo_consecutivo:"OTRA",linea_operativa:"LUDICA_VIVENCIAL",estado:"APROBADO_LIDER",
  propuesta_tecnica_payload:{solicitud_generacion:{experienceIds:["torre"]}}};
assert.deepEqual([...library.priorSelections([prior],"0000001","ACTUAL")],["torre"]);
for(const different of [{empresa_nit:"0000002"},{estado:"BORRADOR_IA"},{linea_operativa:"TECNICA_HIGIENE"},{codigo_consecutivo:"ACTUAL"}]){
  assert.equal(library.priorSelections([{...prior,...different}],"0000001","ACTUAL").size,0);
}
assert.deepEqual(sourceActivities[45].map(row=>row.id),ids);
assert.equal(searchExperiences("reanimacion","", "")[0].id,"rcp");
assert.deepEqual(selectedExperiences(["torre","torre","$4000",null]).map(r=>r.id),["torre"]);
assert.equal(experienceGuidance("NO_LUDICA",ids),"");
assert.equal(experienceGuidance("MIXTA",ids),"");
const automatic = experienceGuidance("LUDICA", [], "Extintores y emergencias", "DATO_PRIVADO");
assert.match(automatic, /rompecabezas/);
assert.match(automatic, /consecuencias visibles/);
assert.doesNotMatch(automatic, /DATO_PRIVADO|Rompecocos|SOL-LUD|\.pdf|\$|@/i);
assert.notEqual(automatic, experienceGuidance("LUDICA", [], "Alimentación saludable"));
assert.match(experienceGuidance("LUDICA", [], "Tema desconocido"), /estrategias/);
assert.match(experienceGuidance("LUDICA", [], "Tema desconocido","una actividad para los que"), /"ejemplos":\[\]/);
const combinedExample = experienceGuidance("LUDICA", [], "Bingo vial");
assert.match(combinedExample,/cartón/);
assert.match(combinedExample,/señales en contexto/);
assert.equal(experienceGuidance("NO_LUDICA", [], "Extintores"), "");
const prompt=experienceGuidance("LUDICA",["rcp","rompecocos","texto inyectado"]);
assert.ok(prompt.indexOf("Reanimación")<prompt.indexOf("Rompecocos"));
assert.doesNotMatch(prompt,/inyectado/);
for (const minutes of [6,7,17,73,120]) {
  const timeline = suggestedTimeline(sourceActivities[45],minutes);
  assert.equal(timeline.length,6);
  assert.equal(timeline.at(-1).minuto_fin,minutes);
  timeline.forEach((phase,i)=>{
    assert.equal(phase.minuto_inicio,timeline[i-1]?.minuto_fin ?? 0);
    assert.ok(phase.minuto_fin>phase.minuto_inicio);
  });
}
assert.deepEqual(suggestedTimeline(sourceActivities[45],5),[]);
const old = {...BANCO_RAG_SEED[45],descripcion_metodologica:"$100",fases_cronograma:[{fase:"Encuadre Pedagógico y Sensibilización"},{descripcion_vivencial:"$100"}]};
const custom = {...old, codigo_dinamica:"PERSONAL"};
assert.deepEqual(refreshCatalogReferences([old,custom]).map(r=>r.descripcion_metodologica),[BANCO_RAG_SEED[45].descripcion_metodologica,"$100"]);
const generationOptions={experienceIds:ids,sourceMode:"catalogo_existente",strictness:"strict_params",baseDinamicaId:"existing",instructions:"Prueba"};
const draft={version:1,parameters:{canal:"PARTICULAR",empresaNombre:"",empresaNit:"",contactoEmail:"",gestorSuraEmail:"",tipoActividad:"LUDICA",tematicaSst:"",aforoPersonas:20,espacio:"MIXTO",municipioZona:"",costoTransporteCustom:null,duracionHoras:2,requiereInsumos:false,selectedFacilitadorId:"",consecutivoActual:"",generationOptions},
proposal:{aiSynthesizedDinamicaId:null,aiSynthesizedTitle:null,aiSynthesizedObjective:null,aiSynthesizedTimeline:null,proposalImages:[],proposalSpecificObjectives:[],proposalImpact:"",proposalLegalReference:null,proposalRequirements:null,customMethodologicalNotes:""}};
Object.assign(draft.parameters,{activityLocation:null,quoteBudget:null,requestedQuoteRows:[]});
draft.proposal.documentLayout={};
assert.deepEqual(library.restoreWorkspaceDraft(draft,draft).parameters.generationOptions,generationOptions);
console.log(experiences.length+" actividades y 124 conjuntos verificados.");
if (!process.argv.includes("--browser")) process.exit(0);

const require=createRequire(new URL('../tmp/siggy-browser-test/package.json',import.meta.url));
const {chromium}=require("playwright-core");
const result=await build({stdin:{resolveDir:process.cwd(),loader:"jsx",contents:`
  import React from "react";
  import {createRoot} from "react-dom/client";
  import "./src/styles/main.css";
  import "./src/styles/polish.css";
  import "./src/styles/modules.css";
  import "./src/styles/workflow-finish.css";
  import {ExperienceLibrary} from "./src/components/ExperienceLibrary";
  function Test() {
    const [ids,set] = React.useState([]);
    return <div className="panel-body"><ExperienceLibrary ids={ids} minutes={73} participants={18} disabled={false}
      topic="Emergencias" onSelect={set}
      onInsert={(text,phases)=>window.patch={text,phases}} /></div>;
  }
  createRoot(document.getElementById("root")).render(<Test/>);
`},bundle:true,write:false,outdir:"out",loader:{".png":"empty",".jpg":"empty",".woff2":"empty"}});
const browser=await chromium.launch({channel:"chrome",headless:true});
try {
  const page=await browser.newPage({viewport:{width:1320,height:900}});
  const errors=[];
  page.on("pageerror",err=>errors.push(err.message));
  page.setDefaultTimeout(7000);
  await page.route("**/*",route=>route.request().url().startsWith("http://localhost/") ?
    route.fulfill({contentType:"text/html",body:'<!doctype html><div id="root"></div>'}):route.abort());
  for (const width of [1320,620]) {
    await page.setViewportSize({width,height:900});
    await page.goto("http://localhost/");
    for(const file of result.outputFiles) await (file.path.endsWith(".css") ? page.addStyleTag({content:file.text}):page.addScriptTag({content:file.text}));
    const click=name=>page.getByRole("button",{name}).first().click();
    await click(/Biblioteca de experiencias/);
    await page.getByLabel("Buscar actividad").fill("rompecocos");
    await click(/Agregar conjunto/);
    await click(/Subir Rompecocos/);
    await click(/Quitar Reanimación/);
    assert.equal(await page.locator(".el-step").count(),3);
    assert.equal(await page.locator('input[type="file"], a[href^="blob:"]').count(),0);
    assert.doesNotMatch(await page.locator("dialog").innerText(),/PDF|pág\.|SOL-LUD|inversión histórica/i);
    await mkdir("tmp/verification",{recursive:true});
    await page.screenshot({path:"tmp/verification/library-"+width+".png"});
    await page.keyboard.press("Escape");
    await click(/Biblioteca de experiencias/);
    assert.equal(await page.locator(".el-step").count(),3);
    await page.getByRole("checkbox").check();
    page.once("dialog",dialog=>dialog.accept());
    await click(/Añadir al borrador/);
    const patch=await page.evaluate(()=>window.patch);
    assert.match(patch.text,/^Rompecocos/);
    assert.doesNotMatch(patch.text,/Reanimación/);
    assert.equal(patch.phases.at(-1).minuto_fin,73);
  }
  assert.deepEqual(errors,[]);
  console.log("Flujo de biblioteca en Chrome verificado.");
} finally { await browser.close(); }
