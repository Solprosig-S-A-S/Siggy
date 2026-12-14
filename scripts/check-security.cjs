const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { transformSync } = require('esbuild');
function load(file) {
  const m = { exports: {} };
  const localRequire = (spec) => spec.startsWith('.') ? load(path.resolve(path.dirname(file), spec)) : require(spec);
  new Function('module', 'exports', 'require', transformSync(fs.readFileSync(file, 'utf8'), { loader: 'ts', format: 'cjs' }).code)(m, m.exports, localRequire);
  return m.exports;
}
(async () => {
  global.Deno = { env: { get: () => 'https://siggy.example' } };
  const cors = load('supabase/functions/_shared/cors.ts');
  for (const origin of ['https://evil.example', 'null', 'https://siggy.example.evil.example']) {
    assert.equal(cors.handleCorsPreflight(new Request('https://api.example', { headers: { Origin: origin } })).status, 403);
  }
  assert.equal(cors.handleCorsPreflight(new Request('https://api.example', { headers: { Origin: 'https://siggy.example' } })), null);
  assert.equal(cors.handleCorsPreflight(new Request('https://api.example')), null);
  assert.equal(cors.jsonResponse({}).headers.get('cache-control'), 'no-store');
  global.Deno.env.get = () => '';
  assert.equal(cors.handleCorsPreflight(new Request('https://api.example', { headers: { Origin: 'https://siggy.example' } })).status, 403);
  const { readRequestText } = load('supabase/functions/_shared/requestBody.ts');
  assert.equal(await readRequestText(new Request('https://api.example', { method: 'POST', body: 'á' }), 2), 'á');
  await assert.rejects(readRequestText(new Request('https://api.example', { method: 'POST', body: 'á' }), 1));
  await assert.rejects(readRequestText(new Request('https://api.example', { method: 'POST', headers: { 'content-length': '999' }, body: 'a' }), 2));
  let cancelled = false;
  const stream = new ReadableStream({ start(c) { c.enqueue(new Uint8Array(9)); }, cancel() { cancelled = true; } });
  await assert.rejects(readRequestText(new Request('https://api.example', { method: 'POST', body: stream, duplex: 'half' }), 8));
  assert.equal(cancelled, true);
  const vm = require('node:vm');
  let fetchFile;
  const open = {};
  const objectRequest = {};
  const tx = { objectStore: () => ({ get: () => objectRequest }) };
  vm.runInNewContext(fs.readFileSync('public/local-files-sw.js','utf8'), {
    URL, Response,
    self: { location: { origin: 'https://siggy.example' }, addEventListener: (name, fn) => { if(name==='fetch') fetchFile=fn; } },
    indexedDB: { open: () => open },
  });
  let pendingResponse;
  fetchFile({ request: { url: 'https://siggy.example/_siggy/files/account/id' }, respondWith: p => { pendingResponse=p; } });
  open.result = { transaction: () => tx };
  open.onsuccess();
  objectRequest.result = { file: new Blob(['<script>alert(1)</script>'], { type: 'text/html' }) };
  objectRequest.onsuccess();
  const attachment = await pendingResponse;
  assert.equal(attachment.headers.get('content-disposition'),'attachment');
  assert.match(attachment.headers.get('content-security-policy'),/^sandbox;/);

  // Technical attachment storage scope fence (prevents cross-bucket/cross-project signing)
  const techReview = load('supabase/functions/_shared/technicalClientReview.ts');
  const wsA = '00000000-0000-4000-8000-0000000000aa';
  const wsB = '00000000-0000-4000-8000-0000000000bb';
  const uid = '00000000-0000-4000-8000-0000000000cc';
  assert.deepEqual(
    techReview.parseTechnicalAttachmentStorageRef(`storage://auditoria-operaciones/${uid}/technical/${wsA}/informe.pdf`, wsA),
    { bucket: 'auditoria-operaciones', path: `${uid}/technical/${wsA}/informe.pdf` },
  );
  for (const badRef of [
    `storage://propuestas-pdf/${wsA}/${'a'.repeat(64)}/PROPUESTA_ECONOMICA.pdf`,
    `storage://documentos-firmados/${uid}/cuentas_cobro/CC-1/cuenta.pdf`,
    `storage://auditoria-operaciones/${uid}/technical/${wsB}/informe.pdf`,
    `storage://auditoria-operaciones/${uid}/technical/${wsA}/../${wsB}/informe.pdf`,
    `storage://auditoria-operaciones/not-a-uuid/technical/${wsA}/informe.pdf`,
  ]) {
    assert.throws(() => techReview.parseTechnicalAttachmentStorageRef(badRef, wsA));
  }

  // Quotation PDF path guard (supports both versioned and legacy archived paths)
  const quoteTokens = load('supabase/functions/_shared/quotationAcceptanceToken.ts');
  assert.equal(
    quoteTokens.quotationPdfPath(`storage://propuestas-pdf/${wsA}/${'b'.repeat(64)}/PROPUESTA_METODOLOGICA.pdf`, 'https://example.supabase.co', wsA, 'technical', 'COT-1'),
    `${wsA}/${'b'.repeat(64)}/PROPUESTA_METODOLOGICA.pdf`,
  );
  assert.equal(
    quoteTokens.quotationPdfPath('storage://propuestas-pdf/COT-1/PROPUESTA_METODOLOGICA.pdf', 'https://example.supabase.co', wsA, 'technical', 'COT-1'),
    'COT-1/PROPUESTA_METODOLOGICA.pdf',
  );
  assert.throws(() => quoteTokens.quotationPdfPath('storage://propuestas-pdf/COT-2/PROPUESTA_METODOLOGICA.pdf', 'https://example.supabase.co', wsA, 'technical', 'COT-1'));
  console.log('Security HTTP checks passed');

  const { spawnSync } = require('node:child_process');
  const deploymentEnv = { ...process.env, VITE_SUPABASE_URL: 'https://example.supabase.co' };
  for (const candidate of ['sb_secret_do_not_publish', `header.${Buffer.from(JSON.stringify({role:'service_role'})).toString('base64url')}.signature`]) {
    const result = spawnSync(process.execPath, ['scripts/deploy-cloudflare.mjs','--check'], {
      encoding: 'utf8', env: { ...deploymentEnv, VITE_SUPABASE_ANON_KEY: candidate },
    });
    assert.equal(result.status,1);
    assert.match(result.stderr,/Nunca publiques/);
    assert.equal((result.stdout + result.stderr).includes(candidate),false);
  }
  const validConfig = spawnSync(process.execPath,['scripts/deploy-cloudflare.mjs','--check'], {
    encoding:'utf8', env:{ ...deploymentEnv, VITE_SUPABASE_ANON_KEY: 'sb_publishable_security_test' },
  });
  assert.equal(validConfig.status,0,validConfig.stderr);
  console.log('Deployment guard passed: private keys rejected without disclosure');

  const { PGlite } = require('../tmp/technical-db-runtime/node_modules/@electric-sql/pglite');
  const db = new PGlite();
  const worker = '00000000-0000-4000-8000-000000000001', other = '00000000-0000-4000-8000-000000000002';
  try {
    await db.exec(`
      CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
      CREATE SCHEMA auth; CREATE SCHEMA storage;
      CREATE TABLE auth.users(id uuid PRIMARY KEY);
      INSERT INTO auth.users VALUES ('${worker}'),('${other}');
      CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT NULLIF(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
      GRANT USAGE ON SCHEMA auth,storage TO authenticated,anon;
      CREATE TABLE app_user_access(user_id uuid PRIMARY KEY, role text, active boolean);
      INSERT INTO app_user_access VALUES ('${worker}','facilitador_externo',true);
      CREATE FUNCTION current_app_role() RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$ SELECT role FROM app_user_access WHERE user_id=auth.uid() AND active $$;
      CREATE FUNCTION is_admin_operaciones() RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT COALESCE(current_app_role() IN ('gerencia_general','admin_operaciones'),false) $$;
      CREATE FUNCTION app_can_schedule_category(text) RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT COALESCE(current_app_role() IN ('gerencia_general','admin_operaciones'),false) $$;
      CREATE TABLE facilitadores(id uuid PRIMARY KEY,user_id uuid);
      CREATE TABLE calendar_events(id uuid PRIMARY KEY,category text,assigned_worker_id uuid,facilitador_id uuid,co_workers uuid[]);
      INSERT INTO calendar_events VALUES ('${worker}','capacitacion','${worker}',NULL,'{}'),('${other}','capacitacion','${other}',NULL,'{}');
      CREATE TABLE inventario_tecnologico(id integer PRIMARY KEY); INSERT INTO inventario_tecnologico VALUES (1);
      CREATE TABLE custodia_dispositivos(id integer,assigned_worker_id uuid,facilitador_id text);
      CREATE TABLE insumos_catalogo(id integer PRIMARY KEY); INSERT INTO insumos_catalogo VALUES (1);
      CREATE TABLE pedidos_bodega_actividad(id integer,facilitador_id uuid);
      CREATE TABLE event_inventory(event_id uuid);
      INSERT INTO event_inventory VALUES ('${worker}'),('${other}');
      CREATE TABLE storage.objects(name text); INSERT INTO storage.objects VALUES ('private');
      ALTER TABLE storage.objects ENABLE ROW LEVEL SECURITY;
      CREATE POLICY legacy ON storage.objects FOR ALL TO authenticated USING(true) WITH CHECK(true);
      GRANT ALL ON storage.objects TO authenticated;
    `);
    // Deliberately broad old grants: the real migration must still deny access.
    for (const table of ['facilitadores','calendar_events','inventario_tecnologico','custodia_dispositivos','insumos_catalogo','pedidos_bodega_actividad','event_inventory']) {
      await db.exec(`ALTER TABLE ${table} ENABLE ROW LEVEL SECURITY; CREATE POLICY legacy ON ${table} FOR ALL TO authenticated USING(true) WITH CHECK(true); GRANT ALL ON ${table} TO authenticated,anon;`);
    }
    await db.exec(fs.readFileSync('supabase/migrations/20261125000001_security_access_fences.sql','utf8'));
    const rows = async sql => (await db.query(sql)).rows;
    await db.exec(`SET ROLE authenticated; SELECT set_config('request.jwt.claim.sub','${worker}',false);`);
    assert.equal((await rows('SELECT * FROM calendar_events')).length,1);
    assert.equal((await rows('SELECT * FROM event_inventory')).length,1);
    assert.equal((await rows('UPDATE insumos_catalogo SET id=2 RETURNING *')).length,0);
    await assert.rejects(db.exec('INSERT INTO inventario_tecnologico VALUES (2)'), /row-level security/);
    await db.exec(`RESET ROLE; UPDATE app_user_access SET active=false; SET ROLE authenticated;`);
    assert.equal((await rows('SELECT * FROM inventario_tecnologico')).length,0);
    assert.equal((await rows('SELECT * FROM storage.objects')).length,0);
    await db.exec(`SELECT set_config('request.jwt.claim.sub','${other}',false);`);
    assert.equal((await rows('SELECT * FROM calendar_events')).length,0);
    await db.exec(`RESET ROLE; UPDATE app_user_access SET active=true,role='admin_operaciones'; SET ROLE authenticated; SELECT set_config('request.jwt.claim.sub','${worker}',false);`);
    assert.equal((await rows('UPDATE insumos_catalogo SET id=2 RETURNING *')).length,1);
    await assert.rejects(db.exec(`SELECT consume_security_request('${worker}','gemini-gateway',10)`), /permission denied/);
    await db.exec('RESET ROLE; SET ROLE anon;');
    await assert.rejects(db.exec('SELECT * FROM inventario_tecnologico'), /permission denied/);
    await db.exec('RESET ROLE;');
    for (let i=0;i<10;i++) assert.equal((await rows(`SELECT consume_security_request('${worker}','gemini-gateway',10) AS ok`))[0].ok,true);
    assert.equal((await rows(`SELECT consume_security_request('${worker}','gemini-gateway',10) AS ok`))[0].ok,false);

    // Regression tests for 20261204000005_harden_logic_guards.sql
    await db.exec(`
      CREATE TYPE public.canal_cliente AS ENUM ('ARL_SURA','PARTICULAR');
      CREATE FUNCTION auth.role() RETURNS text LANGUAGE sql STABLE AS $$ SELECT current_user::text $$;
      CREATE FUNCTION app_can_see_economics(text) RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT COALESCE(current_app_role() IN ('gerencia_general','admin_operaciones'),false) $$;
      CREATE FUNCTION app_can_use_line(text) RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT COALESCE(current_app_role() IN ('gerencia_general','admin_operaciones','ludica_vivencial','tecnica_higiene'),false) $$;
      CREATE TABLE public.empresas(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), nit text UNIQUE, nombre_razon_social text, canal public.canal_cliente, municipio_predeterminado text, contacto_email text, gestor_sura_email text);
      CREATE TABLE public.cotizaciones(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), codigo_consecutivo text UNIQUE, empresa_id uuid, canal public.canal_cliente, nombre_arl text, linea_operativa text, aforo int, duracion_horas numeric, municipio_destino text, tematica text, propuesta_tecnica_payload jsonb, propuesta_economica_payload jsonb, document_images jsonb, estado text, requires_financial_review boolean DEFAULT false, actualizado_en timestamptz DEFAULT now());
      CREATE TABLE public.app_access_requests(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), email varchar(150) NOT NULL UNIQUE, display_name varchar(150) NOT NULL, requested_role text NOT NULL, reason varchar(1000) NOT NULL, state text NOT NULL DEFAULT 'pending');
      CREATE TABLE public.app_access_request_limits(key text PRIMARY KEY, window_start timestamptz NOT NULL, attempts int NOT NULL DEFAULT 1);
      CREATE TABLE public.technical_workspaces(id uuid PRIMARY KEY, payload jsonb);
      CREATE FUNCTION public.save_app_quotation(jsonb) RETURNS uuid LANGUAGE sql AS $$ SELECT gen_random_uuid() $$;
      GRANT SELECT, UPDATE ON public.cotizaciones TO authenticated;
    `);
    await db.exec(fs.readFileSync('supabase/migrations/20261204000005_harden_logic_guards.sql','utf8'));
    await db.exec(`
      CREATE TRIGGER t_econ BEFORE INSERT OR UPDATE ON public.cotizaciones FOR EACH ROW EXECUTE FUNCTION public.guard_quotation_economic_review();
      CREATE TRIGGER t_state BEFORE INSERT OR UPDATE OF estado ON public.cotizaciones FOR EACH ROW EXECUTE FUNCTION public.guard_quote_state_permission();
      INSERT INTO public.cotizaciones(id,codigo_consecutivo,canal,linea_operativa,tematica,estado,requires_financial_review)
        VALUES ('${worker}','COT-TECH-1','PARTICULAR','TECNICA_HIGIENE','Higiene','BORRADOR_IA',false),
               ('${other}','COT-TECH-2','PARTICULAR','TECNICA_HIGIENE','Higiene','DESPACHADO',false);
      UPDATE app_user_access SET role='tecnica_higiene',active=true WHERE user_id='${worker}';
    `);
    await db.exec(`SET ROLE authenticated; SELECT set_config('request.jwt.claim.sub','${worker}',false);`);
    const edited = await rows(`UPDATE public.cotizaciones SET tematica='Higiene Modificada' WHERE id='${worker}' RETURNING requires_financial_review`);
    assert.equal(edited[0].requires_financial_review, true);
    await assert.rejects(db.exec(`UPDATE public.cotizaciones SET estado='APROBADO_LIDER' WHERE id='${other}'`), /despachada o auditada/);
    await db.exec('RESET ROLE;');
    // Rotating client keys still hit per-domain limit (10/hr)
    for (let i=0;i<10;i++) {
      const key = i.toString(16).padStart(64, '0');
      await db.exec(`SELECT public.submit_app_access_request('user${i}@flood.example','Test','ludica_vivencial','Motivo','${key}')`);
    }
    await assert.rejects(
      db.exec(`SELECT public.submit_app_access_request('user10@flood.example','Test','ludica_vivencial','Motivo','${'f'.repeat(64)}')`),
      /Demasiadas solicitudes/,
    );
    console.log('Security PostgreSQL checks passed: scope, disabled/unapproved users, mutations, anonymous access, rate limits and logic guards');
  } finally { await db.close(); }
  await require('./check-facilitator-material-db.cjs')(PGlite);
})().catch(error => { console.error(error); process.exitCode=1; });
