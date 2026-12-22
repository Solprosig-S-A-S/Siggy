import { build } from "esbuild";
import { createRequire } from "node:module";
import assert from "node:assert/strict";
const {chromium}=createRequire(new URL("../tmp/siggy-browser-test/package.json",import.meta.url))("playwright-core");
const bundle=await build({
  stdin:{contents:'import "./tests/fixtures/work-center.jsx"; import "./src/styles/controls.css";',resolveDir:process.cwd()},bundle:true,write:false,outdir:"tmp/verification/scroll",
  format:"iife",target:"es2022",platform:"browser",loader:{".svg":"dataurl",".png":"dataurl",".woff2":"dataurl"},
  external:["/fonts/*","/assets/*"],logLevel:"error",
  define:{"import.meta.env":JSON.stringify({MODE:"qa"}),"process.env.NODE_ENV":'"production"'}
});
const browser=await chromium.launch({channel:"chrome",headless:true});
try {
  const page=await browser.newPage({viewport:{width:1366,height:768}});
  page.setDefaultTimeout(5000);
  const url="http://localhost/?modulo=cotizador";
  await page.route("**/*",r=>r.request().url()===url
    ?r.fulfill({contentType:"text/html",body:'<!doctype html><div id="root"></div>'}):r.abort());
  await page.goto(url);
  for (const f of bundle.outputFiles) if (f.path.endsWith(".css")) await page.addStyleTag({content:f.text});
  await page.addScriptTag({content:bundle.outputFiles.find(f=>f.path.endsWith(".js")).text});
  await page.evaluate(()=>window.shell());
  const panel=page.locator(".quote-document-panel");
  const viewport=panel.locator(".pdf-editor-viewport");
  const read=()=>viewport.evaluate(el=>({y:window.scrollY,inside:el.scrollTop,max:el.scrollHeight-el.clientHeight}));
  async function wheel(delta,expected) {
    await page.mouse.wheel(0,delta);
    await page.waitForFunction(({inside,y})=>{
      const view=document.querySelector(".quote-document-panel .pdf-editor-viewport");
      return Math.abs(view.scrollTop-inside)<=1 && Math.abs(window.scrollY-y)<=1;
    },expected,{timeout:1500}).catch(async()=>assert.fail(JSON.stringify({delta,expected,actual:await read()})));
  }
  for (const tab of [0,1]) {
    await panel.locator(".doc-variant-tab").nth(tab).click();
    await viewport.locator(".pdf-editor-paper").first().waitFor();
    await viewport.evaluate(el=>el.scrollIntoView({block:"center",behavior:"instant"}));
    await page.waitForTimeout(120);
    const box=await viewport.boundingBox();
    await page.mouse.move(box.x+box.width/2,box.y+box.height/2);
    const {y,max}=await read();
    assert.ok(y>200 && max>110);
    await viewport.evaluate(el=>el.scrollTop=40);
    await wheel(55,{inside:95,y});
    await wheel(-135,{inside:0,y:y-40});
    await wheel(-85,{inside:0,y:y-125});
    await viewport.evaluate(el=>el.scrollTop=el.scrollHeight-el.clientHeight-25);
    await wheel(90,{inside:max,y:y-60});
    await wheel(95,{inside:max,y:y+35});
    await wheel(-75,{inside:max-75,y:y+35});
    const expand=panel.getByRole("button",{name:"Ampliar editor"});
    await expand.click();
    await page.locator(".pdf-layout-editor.is-expanded").waitFor();
    await viewport.evaluate(el=>el.scrollTop=el.scrollHeight);
    await viewport.hover();
    const full=await read();
    await page.mouse.wheel(0,150);
    await page.waitForTimeout(150);
    assert.equal((await read()).y,full.y);
    await panel.getByRole("button",{name:"Cerrar vista amplia"}).click();
    console.log("OK: variante",tab+1,"giro continuo en ambos límites, cambio de dirección y vista ampliada.");
  }
} finally { await browser.close(); }
