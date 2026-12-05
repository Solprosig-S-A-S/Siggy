// Execute the real edge handler against isolated Supabase and Dropbox stubs.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const Module = require('node:module');
const esbuild = require('esbuild');
const { webcrypto } = require('node:crypto');
global.crypto ||= webcrypto;
const env = { DROPBOX_BACKUP_WORKER_KEY:'w'.repeat(32), BILLING_DROPBOX_APP_KEY:'key',
  BILLING_DROPBOX_APP_SECRET:'secret', BILLING_DROPBOX_REFRESH_TOKEN:'refresh',
  DROPBOX_BACKUP_FOLDER:'/siggy', SUPABASE_URL:'https://example.invalid', SUPABASE_SERVICE_ROLE_KEY:'private' };
let handler, finishes = [], uploads = [], failUpload = false;
const job = { bucket_id:'private', object_name:'owner/informe.pdf', source_updated_at:'2026-01-01T00:00:00Z', lease_id:'lease' };
global.Deno = { env:{ get:key => env[key] }, serve:fn => { handler = fn; } };
global.fetch = async (url, options) => {
  if (url.includes('oauth2/token')) return new Response(JSON.stringify({access_token:'temporary'}), {status:200});
  if (url.includes('/files/upload')) {
    uploads.push(JSON.parse(options.headers['Dropbox-API-Arg']).path);
    return new Response('', {status:failUpload ? 503 : 200});
  }
  throw new Error('Unexpected network request');
};
const client = {
  rpc: async (name, params) => name === 'claim_dropbox_storage_backup'
    ? { data:job, error:null }
    : (finishes.push(params), { data:true, error:null }),
  storage:{ from:() => ({ download:async () => ({ data:new Blob(['document']),error:null }) }) },
};
const filename = require('path').resolve('supabase/functions/dropbox-storage-backup/index.ts');
const mod = new Module(filename);
mod.filename = filename;
mod.paths = Module._nodeModulePaths(process.cwd());
const originalRequire = mod.require.bind(mod);
mod.require = name => name.startsWith('https://esm.sh/') ? {createClient:() => client}
  : name.endsWith('/_shared/cors.ts') ? {jsonResponse:(value,status=200) => new Response(JSON.stringify(value),{status})}
  : originalRequire(name);
mod._compile(esbuild.transformSync(fs.readFileSync(filename,'utf8'), {loader:'ts',format:'cjs'}).code, filename);
(async () => {
  let response = await handler(new Request('https://local.invalid', {method:'POST',headers:{authorization:'Bearer wrong'}}));
  assert.equal(response.status,403);
  response = await handler(new Request('https://local.invalid', {method:'POST',headers:{authorization:`Bearer ${env.DROPBOX_BACKUP_WORKER_KEY}`}}));
  assert.equal((await response.json()).status,'archived');
  assert.equal(finishes[0].p_ok,true);
  assert.match(uploads[0],/^\/siggy\/private\/[a-f0-9]{64}-informe\.pdf$/);
  job.source_updated_at = '2026-01-02T00:00:00Z';
  failUpload = true;
  response = await handler(new Request('https://local.invalid', {method:'POST',headers:{authorization:`Bearer ${env.DROPBOX_BACKUP_WORKER_KEY}`}}));
  assert.equal((await response.json()).status,'queued');
  assert.equal(finishes[1].p_ok,false);
  assert.notEqual(uploads[0],uploads[1], 'A stale version must not overwrite a newer copy');
  console.log('Dropbox worker passed: authentication, copy, versioned paths and retry. Network mocked.');
})().catch(error => { console.error(error); process.exitCode=1; });
