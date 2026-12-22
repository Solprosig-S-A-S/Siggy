import { build } from "esbuild";
import { createRequire } from "node:module";
import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
const require=createRequire(new URL("../tmp/siggy-browser-test/package.json",import.meta.url));
const {chromium}=require("playwright-core");
const bundle=await build({stdin:{resolveDir:process.cwd(),loader:"jsx",contents:`
  import React from "react";
  import {createRoot} from "react-dom/client";
  import {AppTutorial} from "./src/components/AppTutorial";
  import {APP_ROLES} from "./supabase/functions/_shared/accessControl";
  import {setAccountScope} from "./src/lib/accountStorage";
  import "./src/styles/main.css";
  import "./src/styles/polish.css";
  import "./src/styles/modules.css";
  import "./src/styles/site.css";
  import "./src/styles/controls.css";
  const root=createRoot(document.getElementById("root"));
  window.roles=APP_ROLES;
  window.show=(role)=>{
    setAccountScope("test",role);
    root.render(<div className="enterprise-shell module-workspace"><AppTutorial key={role} role={role}
      onNavigate={name=>window.opened=name} onOpenCenter={name=>window.opened=name}/></div>);
  };
`},bundle:true,write:false,outdir:"tmp/verification/tutorial",format:"iife",platform:"browser",
  loader:{".svg":"dataurl",".png":"dataurl",".woff2":"dataurl"},external:["/fonts/*","/assets/*"],logLevel:"error",
  define:{"import.meta.env":"{}","process.env.NODE_ENV":'"production"'}});
await mkdir("tmp/verification",{recursive:true});
const browser=await chromium.launch({channel:"chrome",headless:true});
try {
  const p=await browser.newPage({viewport:{width:1366,height:840}});
  p.setDefaultTimeout(5000);
  const errors=[];
  p.on("pageerror",e=>errors.push(e.message));
  await p.route("**/*",r=>r.request().url()==="http://localhost/test"?r.fulfill({contentType:"text/html",body:'<!doctype html><div id="root"></div>'}):r.abort());
  await p.goto("http://localhost/test");
  for(const output of bundle.outputFiles)if(output.path.endsWith(".css"))await p.addStyleTag({content:output.text});
  await p.addScriptTag({content:bundle.outputFiles.find(f=>f.path.endsWith(".js")).text});
  const button=name=>p.getByRole("button",{name,exact:true});
  const search=p.getByLabel("Buscar en el tutorial");
  const title=p.locator("#tutorial-chapter-title");
  for(const role of await p.evaluate(()=>window.roles)){
    await p.evaluate(r=>window.show(r),role);
    await title.getByText("Primer ingreso y navegación").waitFor();
    const count=await p.locator(".tutorial-index button").count();
    if(role==="gerencia_general")assert.equal(count,31);
    await button("Ayuda rápida").click();
    await p.locator(".tutorial-faq summary").first().click();
    await p.locator(".tutorial-faq details[open] p").waitFor();
    await button("Abrir asistente").click();
    assert.equal(await p.evaluate(()=>window.opened),"assistant");
    const guide=await p.locator(".tutorial-chapter").innerText();
    if(role==="facilitador_externo"){
      assert.match(guide,/automática ilimitada/);
      assert.doesNotMatch(guide,/cotizaciones esperan|consultas libres con IA/);
      assert.equal(await button("Cuadrícula técnica").count(),0);
      await p.getByLabel("Mostrar guías de mi perfil").uncheck();
      await search.fill("cuadricula tecnica");
      await title.getByText(/cuadrícula/).waitFor();
      assert.equal(await button("Abrir módulo").count(),0);
    } else {
      assert.match(guide,/5 consultas libres con IA/);
      await search.fill("transporte personal");
      await p.locator(".tutorial-index button").filter({hasText:"Transporte y costos"}).click();
      await button("Abrir módulo").click();
      assert.equal(await p.evaluate(()=>window.opened),"COTIZADOR_TRI_PANEL");
    }
    await search.fill("zzzzzzzz");
    await button("Limpiar búsqueda").click();
    await button("Mi centro, pendientes y reglas").click();
    await button("Abrir Mi centro").click();
    assert.equal(await p.evaluate(()=>window.opened),"list");
    console.log(role,count);
  }
  await p.evaluate(()=>window.show("gerencia_general"));
  await button("Cuadrícula técnica").click();
  await p.getByText("Ver captura de referencia").click();
  await p.locator(".tutorial-pictures img").scrollIntoViewIfNeeded();
  await p.waitForFunction(()=>document.querySelector(".tutorial-pictures img").naturalWidth>0);
  await button("Guía siguiente").click();
  assert.match(await title.innerText(),/automatizaciones/);
  await p.setViewportSize({width:375,height:812});
  await p.getByLabel("Elegir guía").selectOption("asistente");
  await button("Abrir asistente").waitFor();
  assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
  assert.deepEqual(errors,[]);
  console.log("OK: tutorial, filtros, accesos, tarjetas y vista móvil.");
} finally {await browser.close();}
