import {build} from "esbuild";
import {createRequire} from "node:module";
import {execFileSync} from "node:child_process";
import {mkdir} from "node:fs/promises";
import assert from "node:assert/strict";

const require=createRequire(new URL('../tmp/siggy-browser-test/package.json',import.meta.url));
const {chromium}=require("playwright-core");
const dir="tmp/verification/studio";
await mkdir(dir,{recursive:true});
const result=await build({stdin:{resolveDir:process.cwd(),loader:"jsx",contents:`
  import React from 'react';
  import './src/styles/main.css';
  import './src/styles/polish.css';
  import './src/styles/modules.css';
  import './src/styles/calendar.css';
  import './src/styles/workflow-finish.css';
  import './src/styles/access-control.css';
  import {createRoot} from 'react-dom/client';
  import {setAccountScope} from './src/lib/accountStorage';
  import {DocumentLayoutEditor} from './src/components/DocumentLayoutEditor';
  import {ProposalEditor} from './src/components/ProposalEditor';
  import {parseProposalDocument} from './src/services/proposalDocumentService';
  setAccountScope('test','ludica_vivencial');
  import {normalizeDocumentLayout as parseProposalDocumentForLayout} from './supabase/functions/_shared/documentLayout.ts';
  const original={title:"Ensayo editorial",objective:"Analizar el caso",methodology:"Primera versión",
    specificObjectives:["Elegir una opción"],expectedImpact:"Reconocer alternativas",legalReference:"",requirements:[],
    phases:["Inicio","Cierre"].map((fase,i)=>({minuto_inicio:i*15,minuto_fin:i*15+15,fase,objetivo_momento:"Reflexionar",descripcion_vivencial:"Dialogar en parejas"})),
    layout:parseProposalDocumentForLayout(),images:[],presupuestoGastos:"DATO_PRIVADO"};
  function Fixture(){
    const [draft,save]=React.useState(original);
    window.longAgenda=()=>save({...original,phases:Array.from({length:13},(_,i)=>({...original.phases[0],fase:"Bloque "+(i+1),minuto_inicio:i*5,minuto_fin:i*5+5}))});
    window.documentData=()=>parseProposalDocument(draft);
    const onChange=p=>save(d=>({...d,...p}));
    return <><ProposalEditor draft={draft} onChange={onChange}/>
    <DocumentLayoutEditor draft={draft} onChange={onChange} variant="technical" input={{
      consecutivo:"QA",empresaNombre:"CLIENTE_PRIVADO",aforo:6,duracionHoras:0.5,espacio:"CERRADO",quoteFromBudget:true,
      dinamica:{titulo:draft.title,objetivo_pedagogico:draft.objective,requerimientos_empresa:draft.requirements},
      cronogramaEscalado:draft.phases,notasMetodologicas:draft.methodology,objetivosEspecificos:draft.specificObjectives,
      impactoEsperado:draft.expectedImpact,insumosIncluidos:[],facilitador:{}
    }} proposalTools={{blocked:false,readOnly:false,context:{line:"LUDICA",minutes:draft.phases.at(-1).minuto_fin,company:'CLIENTE_PRIVADO',topic:'Comunicación',code:'QA',participants:6,space:'Interior',resources:['2 × tarjetas']}}}/></>;
  }
  createRoot(document.getElementById('root')).render(<Fixture/>);
`},bundle:true,write:false,platform:"browser",outdir:dir,define:{"import.meta.env":"{}","process.env.NODE_ENV":'"production"'},
plugins:[{name:"local",setup(b){
  b.onResolve({filter:/\/geminiClient$/},()=>({path:"local",namespace:"local"}));
  b.onLoad({filter:/.*/,namespace:"local"},()=>({contents:`export async function requestGeminiJson(system,parts,schema){
    window.sent=system+JSON.stringify(parts);
    window.prompts=[...(window.prompts??[]),window.sent];
    if(schema.required.length===1&&schema.required[0]!=="texto")return {[schema.required[0]]:"Continuación "+schema.required[0]};
    if(schema.required.length>1)return Object.fromEntries(schema.required.map(k=>[k,"Alternativa "+k]));
    return {texto:"Desarrollo del caso. "+("Una pista diferente en cada turno. ".repeat(110))};
  }`}));
}}]});
const browser=await chromium.launch({channel:"chrome",headless:true});
try{
  const page=await browser.newPage({viewport:{width:1400,height:900}});
  page.setDefaultTimeout(15000);
  const errors=[];
  page.on("pageerror",err=>{errors.push(err.message);console.error(err.message)});
  let png;
  await page.route("**/*",r=>{
    const url=new URL(r.request().url());
    const headers={"Access-Control-Allow-Origin":"*"};
    if(url.hostname==="localhost")return r.fulfill({contentType:"text/html",body:'<div id="root"></div>'});
    if(url.hostname==="upload.wikimedia.org")return r.fulfill({headers,contentType:"image/png",body:png});
    if(url.hostname!=="commons.wikimedia.org")return r.abort();
    assert.ok(["señales filetype:bitmap","teamwork workshop filetype:bitmap"].includes(url.searchParams.get("gsrsearch")));
    const pages=["CC BY-SA 4.0","CC BY-NC 4.0"].map((value,i)=>({pageid:i+1,title:"File:Prueba.png",
      imageinfo:[{mime:"image/png",thumburl:"https://upload.wikimedia.org/wikipedia/commons/sample.png",
        extmetadata:{LicenseShortName:{value},Artist:{value:"<b>Autor de prueba</b>"}}}]}));
    return r.fulfill({headers,json:{query:{pages}}});
  });
  await page.goto("http://localhost/");
  png=Buffer.from(await page.evaluate(()=>document.createElement("canvas").toDataURL().split(",")[1]),"base64");
  for(const file of result.outputFiles)await (file.path.endsWith(".css")?page.addStyleTag({content:file.text}):page.addScriptTag({content:file.text}));
  const dialog=page.locator(".pdf-layout-editor");
  // The wheel stays inside the document until its first or last page.
  const viewport=dialog.locator(".pdf-editor-viewport");
  await viewport.locator(".pdf-editor-paper").first().waitFor();
  const padding=await page.addStyleTag({content:"#root{padding-block:100vh} .pdf-editor-viewport{max-height:460px}"});
  await viewport.evaluate(el=>el.scrollIntoView({block:"center",behavior:"instant"}));
  const initialY=await page.evaluate(()=>window.scrollY);
  assert.ok(initialY>0);
  const wheel=async delta=>{
    const box=await viewport.boundingBox();
    await page.mouse.move(box.x+box.width/2,box.y+box.height/2);
    await page.mouse.wheel(0,delta);
  };
  await viewport.evaluate(el=>{el.scrollTop=0;});
  await wheel(120);
  await page.waitForFunction(()=>document.querySelector(".pdf-editor-viewport").scrollTop>0);
  assert.equal(await page.evaluate(()=>window.scrollY),initialY);
  await viewport.evaluate(el=>{el.scrollTop=0;});
  await wheel(-120);
  await page.waitForFunction(y=>window.scrollY<y,initialY,{timeout:3000});
  await viewport.evaluate(el=>{el.scrollTop=el.scrollHeight;});
  const atBottom=await page.evaluate(()=>window.scrollY);
  await wheel(120);
  await page.waitForFunction(y=>window.scrollY>y,atBottom,{timeout:3000});
  await padding.evaluate(el=>el.remove());
  await viewport.evaluate(el=>{el.scrollTop=0;});
  console.log("OK: rueda dentro del documento y continuación en ambos extremos.");
  const btn=name=>dialog.getByRole("button",{name,exact:true});
  const click=name=>btn(name).click();
  for (const label of ["+ Texto","+ Imagen","+ Página","Importar","Revisar y exportar","Referencias","Revisión en equipo"]) {
    assert.ok(await btn(label).isVisible(),label);
  }
  await click("Ampliar editor");
  await click("Creatividad con IA");
  const selector=dialog.getByLabel("Seleccionar texto o imagen, incluso si está cubierto");
  await selector.selectOption("text:objective");
  await page.waitForFunction(()=>document.querySelector('[aria-label="Sección"]').value==="objective");
  await selector.selectOption("text:methodology");
  await page.waitForFunction(()=>document.querySelector('[aria-label="Sección"]').value==="methodology");
  const action=dialog.getByLabel("Acción de IA");
  await action.selectOption("alternatives");
  await click("Proponer con Gemini");
  await dialog.getByRole("radio").nth(1).check();
  await click("Aplicar selección (1)");
  assert.equal(await page.locator("#draft-methodology").inputValue(),"Alternativa contraste");
  await click("↶ Deshacer");
  await action.selectOption("proofread");
  await click("Proponer con Gemini");
  await click("Descartar");
  assert.match(await page.evaluate(()=>window.sent),/ortografía/);
  assert.doesNotMatch(await page.evaluate(()=>window.sent),/Laboratorio creativo/);
  await action.selectOption("write");
  const visual=dialog.getByRole("checkbox",{name:"Sugerir imagen de Wikimedia Commons"});
  await visual.check();
  await click("Diseñar experiencia completa");
  await dialog.getByRole("checkbox",{name:"Incluir referencia visual"}).waitFor();
  await click("Aplicar selección (8)");
  assert.equal(await page.evaluate(()=>window.documentData().images.length),1);
  await visual.uncheck();
  assert.deepEqual(await page.evaluate(()=>window.documentData().layout.technical.customTexts.map(t=>t.style.graphic)),["card","flow","card"]);
  assert.equal(await page.evaluate(()=>window.documentData().phases[1].minuto_fin),30);
  await click("↶ Deshacer");
  await selector.selectOption("text:methodology");
  assert.equal(await page.evaluate(()=>window.documentData().images.length),0);
  await click("Proponer con Gemini");
  await btn("Aplicar a esta sección").waitFor();
  assert.doesNotMatch(await page.evaluate(()=>window.sent),/DATO_PRIVADO|CLIENTE_PRIVADO/);
  assert.match(await page.evaluate(()=>window.sent),/Laboratorio creativo/);
  const method=page.locator("#draft-methodology");
  await method.fill("Cambio manual");
  assert.ok(await btn("Aplicar a esta sección").isDisabled());
  await method.fill("Primera versión");
  await click("Aplicar a esta sección");
  assert.match(await method.inputValue(),/pista diferente/);
  await click("↶ Deshacer");
  assert.equal(await method.inputValue(),"Primera versión");
  await click("↷ Rehacer");
  await dialog.getByLabel("Sección",{exact:true}).selectOption("all");
  await click("Proponer con Gemini");
  await dialog.getByRole("checkbox",{name:"Título",exact:true}).check();
  await dialog.getByRole("checkbox",{name:"1. Inicio"}).check();
  await dialog.getByRole("checkbox",{name:"2. Cierre"}).check();
  await click("Aplicar selección (3)");
  const edited=await page.evaluate(()=>window.documentData());
  assert.equal(edited.title,"Alternativa title");
  assert.match(edited.methodology,/pista diferente/);
  assert.deepEqual(edited.phases.map(p=>[p.descripcion_vivencial,p.minuto_fin]),[["Alternativa actividad_1",15],["Alternativa actividad_2",30]]);
  await click("↶ Deshacer");
  await click("Referencias");
  await click("Elegir e insertar por tema");
  await page.waitForFunction(()=>window.documentData().images.length===1);
  await click("↶ Deshacer");
  await dialog.getByRole("searchbox").fill("señales");
  await click("Buscar imágenes");
  await click("Incluir con crédito");
  await page.waitForFunction(()=>window.documentData().images.length===1);
  assert.equal(await page.evaluate(()=>window.documentData().images.length),1);
  await click("Páginas");
  const first=btn("Ir a hoja 1");
  await first.dragTo(btn("Ir a hoja 2"));
  assert.deepEqual(await page.evaluate(()=>window.documentData().layout.technical.pageOrder.slice(0,2)),[1,0]);
  await click("Orden natural");
  await click("Páginas");
  await click("Diseño y tablas");
  await click("Aplicar diseño automático");
  await click("Diseño y tablas");
  await click("Copiar hasta 15 actividades");
  await dialog.getByLabel("Fila 1, columna 1").fill("Etapas revisadas");
  await click("Insertar elemento");
  const tableId=await page.evaluate(()=>window.documentData().layout.technical.customTexts[0].id);
  assert.equal(await dialog.locator(".pdf-editor-overlap").count(),0);
  await selector.selectOption("text:custom:"+tableId);
  await click("Editar texto");
  await dialog.getByLabel("Fila 1, columna 2").fill("Duración");
  await click("Aplicar texto");
  assert.match(await page.evaluate(()=>window.documentData().layout.technical.customTexts[0].text),/Duración/);
  await click("Diseño y tablas");
  await dialog.getByLabel("Elemento visual").selectOption("flow");
  await click("Insertar elemento");
  await click("Revisar y exportar");
  await method.fill("COP $ 450.000");
  assert.ok(await btn("Descargar documento (.docx)").isDisabled());
  assert.ok(await btn("Descargar presentación (.pptx)").isDisabled());
  await method.fill(edited.methodology);
  await click("Siguiente");
  await click("Anterior");
  await selector.selectOption("text:title");
  await page.screenshot({path:dir+"/editor.png"});
  await click("Presentar");
  await page.keyboard.press("ArrowRight");
  const stage=dialog.locator(".ps-stage");
  assert.match(await stage.innerText(),/Objetivo general/);
  for(let i=0;i<10&&!await stage.locator(".ps-steps").count();i++)await page.keyboard.press("ArrowRight");
  assert.equal(await stage.locator(".ps-steps li").count(),2);
  await page.screenshot({path:dir+"/presentacion.png"});
  await page.keyboard.press("End");
  assert.match(await stage.innerText(),/Resultados esperados/);
  await page.keyboard.press("Escape");
  await dialog.locator("dialog").waitFor({state:"hidden"});
  const [file]=await Promise.all([page.waitForEvent("download"),click("Descargar documento (.docx)")]);
  await file.saveAs(dir+"/prueba.docx");
  const [ppt]=await Promise.all([page.waitForEvent("download"),click("Descargar presentación (.pptx)")]);
  await ppt.saveAs(dir+"/prueba.pptx");
  for(const ext of ["docx","pptx"]){
    await click("Importar");
    await dialog.getByLabel("Archivo DOCX o PPTX").setInputFiles(dir+"/prueba."+ext);
    await dialog.getByText("Crédito o procedencia").first().waitFor();
    assert.ok(await dialog.locator(".ps-cell-row").count()>=3);
    assert.equal(await dialog.locator(".proposal-tools img").count(),1);
    await click("Importar selección");
    assert.match(await page.evaluate(()=>window.documentData().layout.technical.customTexts[2].text),/Ensayo editorial/);
    assert.equal(await page.evaluate(()=>window.documentData().images.length),1);
    assert.ok(await page.evaluate(()=>window.documentData().layout.technical.customTexts.slice(2).some(t=>t.style.graphic==="table"&&t.text.includes("Etapas revisadas"))));
    await click("↶ Deshacer");
  }
  await selector.selectOption("text:title");
  await click("Editar texto");
  const content=dialog.locator(".pdf-editor-text-edit textarea");
  await content.evaluate(el=>el.setSelectionRange(0,6));
  await click("Subrayar selección");
  assert.equal(await page.evaluate(()=>window.documentData().layout.technical.blocks.title.emphasis.end),6);
  await content.evaluate(el=>el.setSelectionRange(7,16));
  await click("Negrita parcial");
  await click("Resaltar");
  await click("Colorear");
  assert.deepEqual(await page.evaluate(()=>window.documentData().layout.technical.blocks.title.marks.map(m=>m.kind)),["bold","highlight","color"]);
  await dialog.getByText("Buscar y reemplazar en este texto").click();
  await dialog.getByLabel("Buscar",{exact:true}).fill("Ensayo editorial");
  await dialog.getByLabel("Reemplazar por",{exact:true}).fill("Título cambiado en la hoja");
  await click("Reemplazar (1)");
  await click("Aplicar texto");
  assert.equal(await page.locator("#draft-title").inputValue(),"Título cambiado en la hoja");
  await click("↶ Deshacer");
  await click("Cerrar vista amplia");
  await page.getByRole("button",{name:"Bajar",exact:true}).first().click();
  await page.getByRole("button",{name:"Duplicar",exact:true}).first().click();
  assert.deepEqual(await page.evaluate(()=>window.documentData().phases.map(p=>p.fase)),["Cierre","Cierre","Inicio"]);
  await page.evaluate(()=>{window.prompts=[];window.longAgenda()});
  await click("Ampliar editor");
  await click("Creatividad con IA");
  await click("Diseñar experiencia completa");
  await click("Aplicar selección (19)");
  assert.deepEqual(await page.evaluate(()=>window.documentData().phases.map(p=>p.minuto_fin)),Array.from({length:13},(_,i)=>(i+1)*5));
  assert.equal(await page.evaluate(()=>window.documentData().phases[12].descripcion_vivencial),"Continuación actividad_13");
  assert.equal(await page.evaluate(()=>window.prompts.length),2);
  await click("↶ Deshacer");
  assert.equal(await page.evaluate(()=>window.documentData().phases[12].descripcion_vivencial),"Dialogar en parejas");
  await click("Importar");
  await dialog.getByLabel("Archivo DOCX o PPTX").setInputFiles(dir+"/prueba.docx");
  await click("Desmarcar textos y tablas");
  await dialog.getByRole("checkbox",{name:/Documento · imagen/}).first().check();
  await dialog.getByLabel("Crédito o procedencia").first().fill("Imagen de prueba local");
  await click("Importar selección");
  assert.match(await page.evaluate(()=>window.documentData().images[0].name),/Imagen de prueba local/);
  await click("↶ Deshacer");
  assert.equal(await page.evaluate(()=>window.documentData().images.length),0);
  execFileSync("python",["-c",`
from zipfile import ZipFile
from xml.etree import ElementTree as E
with ZipFile("tmp/verification/studio/prueba.pptx") as z:
 assert z.testzip() is None
 texts={p:"".join(E.fromstring(z.read(p)).itertext()) for p in z.namelist() if p.endswith(".xml")}
 slides="".join(t for p,t in texts.items() if p.startswith("ppt/slides/slide"))
 notes="".join(t for p,t in texts.items() if p.startswith("ppt/notesSlides/notesSlide"))
 assert "Ensayo editorial" in slides and "Autor de prueba" in slides and "Cierre" in slides
 assert "Etapas revisadas" in slides
 assert any(b'prst="chevron"' in z.read(p) for p in z.namelist() if p.startswith("ppt/slides/slide"))
 assert notes.count("pista diferente")==110 and "DATO_PRIVADO" not in slides+notes
 assert any(p.startswith("ppt/media/") for p in z.namelist())
with ZipFile("tmp/verification/studio/prueba.docx") as z:
 assert z.testzip() is None
 for part in z.namelist():
  if part.endswith(".xml"): E.fromstring(z.read(part))
 root=E.fromstring(z.read("word/document.xml"))
 body="".join(root.itertext())
 assert all(t in body for t in ["Ensayo editorial","Autor de prueba","CC BY-SA 4.0","curid=1","tarjetas","Cierre"])
 assert body.count("pista diferente")==110 and "DATO_PRIVADO" not in body
 assert len(root.findall(".//{*}tbl"))==2 and root.find(".//{*}drawing") is not None
 assert "Etapas revisadas" in body
`]);
  assert.deepEqual(errors,[]);
  console.log("OK — edición, cambios concurrentes, IA simulada, cronograma, Commons simulado y PPTX con notas, DOCX con imagen, créditos y tabla.");
}finally{await browser.close()}
