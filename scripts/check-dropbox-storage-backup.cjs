// Isolated PostgreSQL queue checks. No Dropbox or production database is contacted.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { PGlite } = require('../tmp/technical-db-runtime/node_modules/@electric-sql/pglite');

(async () => {
  const db = new PGlite();
  try {
    await db.exec(`CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
      CREATE SCHEMA storage;
      CREATE FUNCTION public.current_app_role() RETURNS text LANGUAGE sql AS $$ SELECT current_setting('test.role',true) $$;
      CREATE TABLE storage.objects(bucket_id text,name text,updated_at timestamptz,PRIMARY KEY(bucket_id,name));`);
    await db.exec(fs.readFileSync('supabase/migrations/20261203000001_dropbox_storage_backup.sql', 'utf8'));
    await db.exec("INSERT INTO storage.objects VALUES ('private','user/file.pdf','2026-01-01T00:00:00Z')");
    const scalar = async sql => Object.values((await db.query(sql)).rows[0])[0];
    assert.equal(await scalar('SELECT public.reconcile_dropbox_storage_backup()'), 1);
    assert.equal(await scalar('SELECT public.reconcile_dropbox_storage_backup()'), 0);
    let job = await scalar('SELECT public.claim_dropbox_storage_backup()');
    assert.equal(job.bucket_id, 'private');
    assert.equal(await scalar('SELECT public.claim_dropbox_storage_backup()'), null);
    await db.exec("UPDATE storage.objects SET updated_at='2026-01-02T00:00:00Z'");
    assert.equal(await scalar('SELECT public.reconcile_dropbox_storage_backup()'), 1);
    const stale = await db.query('SELECT public.finish_dropbox_storage_backup($1,$2,$3,true,NULL) AS ok', [job.bucket_id,job.object_name,job.lease_id]);
    assert.equal(stale.rows[0].ok, false);
    job = await scalar('SELECT public.claim_dropbox_storage_backup()');
    const failed = await db.query('SELECT public.finish_dropbox_storage_backup($1,$2,$3,false,$4) AS ok', [job.bucket_id,job.object_name,job.lease_id,'unavailable']);
    assert.equal(failed.rows[0].ok, true);
    assert.equal(await scalar('SELECT public.claim_dropbox_storage_backup()'), null);
    await db.exec("UPDATE public.dropbox_storage_backup_jobs SET ready_at=now()-interval '1 second'");
    job = await scalar('SELECT public.claim_dropbox_storage_backup()');
    const saved = await db.query('SELECT public.finish_dropbox_storage_backup($1,$2,$3,true,NULL) AS ok', [job.bucket_id,job.object_name,job.lease_id]);
    assert.equal(saved.rows[0].ok, true);
    assert.equal(await scalar("SELECT state FROM public.dropbox_storage_backup_jobs"), 'archived');
    assert.equal(await scalar("SELECT has_function_privilege('authenticated','public.claim_dropbox_storage_backup()','EXECUTE')"), false);
    await assert.rejects(db.query('SELECT public.dropbox_storage_backup_status()'), /Acceso denegado/);
    await db.exec("SELECT set_config('test.role','admin_operaciones',false)");
    assert.equal((await scalar('SELECT public.dropbox_storage_backup_status()')).archived, 1);
    await db.exec("DELETE FROM storage.objects WHERE bucket_id='private'");
    await scalar('SELECT public.reconcile_dropbox_storage_backup()');
    assert.equal(await scalar('SELECT count(*)::int FROM public.dropbox_storage_backup_jobs'), 0);
    console.log('Dropbox storage queue passed: existing objects, revisions, stale lease, retry, confirmation and access. No remote services exercised.');
  } finally { await db.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
