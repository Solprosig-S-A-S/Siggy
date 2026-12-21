// Two-client round trip. Run once before the Flutter test and again with --verify-flutter.
import {build} from 'esbuild';
import {createRequire} from 'node:module';
import {mkdir} from 'node:fs/promises';
import assert from 'node:assert/strict';
const require=createRequire(new URL('../tmp/siggy-browser-test/package.json',import.meta.url));
const {chromium}=require('playwright-core');
const dir='tmp/verification/qr';
await mkdir(dir,{recursive:true});
const bundle=await build({stdin:{loader:'jsx',resolveDir:process.cwd(),contents:`
  import React from 'react';
  import {createRoot} from 'react-dom/client';
  import {setAccountScope} from './src/lib/accountStorage';
  import {InventoryLabel,InventoryReader,findInventoryCode} from './src/components/InventoryQr';
  setAccountScope('test','admin_operaciones');
  const items=[{sku:'KIT-1',qr:'ETIQUETA-01'},{sku:'KIT-10',qr:'ETIQUETA-010'}];
  const lookup=(code,list=items)=>findInventoryCode(list,code,i=>[i.sku,i.qr])?.sku;
  window.check=[lookup(' kit-1 '),lookup('ETIQUETA-01'),lookup('KIT'),lookup(''),lookup('kit-1',[...items,{sku:'OTRO',qr:'KIT-1'}])];
  createRoot(document.getElementById('root')).render(<>
    <InventoryLabel value={items[0].qr}/>
    <InventoryReader find={code=>{ window.result=lookup(code);return !!window.result; }}/>
  </>);
`},bundle:true,write:false,platform:'browser'});
const browser=await chromium.launch({channel:'chrome',headless:true});
try{
  const page=await browser.newPage();
  page.setDefaultTimeout(8000);
  await page.route('**/*',r=>r.abort());
  await page.setContent('<div id="root"></div>');
  await page.addScriptTag({content:bundle.outputFiles[0].text});
  await page.getByText('Etiqueta QR').click();
  assert.deepEqual(await page.evaluate(()=>window.check),['KIT-1','KIT-1',undefined,undefined,undefined]);
  const download=page.waitForEvent('download');
  await page.getByText('Descargar QR').click();
  await (await download).saveAs(dir+'/siggy.png');
  const inputs=['siggy'];
  if(process.argv.includes('--verify-flutter'))inputs.push('flutter');
  for(const origin of inputs){
    await page.evaluate(()=>window.result=null);
    await page.locator('input').setInputFiles(dir+'/'+origin+'.png');
    await page.waitForFunction(()=>window.result==='KIT-1');
    console.log('QR ' + origin + ' → SIGGY OK');
  }
}finally{await browser.close();}
