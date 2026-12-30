const {PGlite}=require('../tmp/technical-db-runtime/node_modules/@electric-sql/pglite');
const fs=require('node:fs');
const assert=require('node:assert/strict');
(async()=>{
  const db=new PGlite();
  try {
    await db.exec(`create role anon; create role authenticated;
      create function public.current_app_role() returns text language sql as $$select current_setting('test.role')$$;
      create table public.calendar_events(status text);
      insert into public.calendar_events values ('scheduled');
      set test.role='facilitador_externo';`);
    const migration=fs.readFileSync('supabase/migrations/20261230000005_pilot_integrity.sql','utf8');
    await db.exec(migration.split('-- Management projection')[0]);
    const change=status=>db.query('update calendar_events set status=$1',[status]);
    for(const status of ['completed','on_site',null])await assert.rejects(change(status),/Actualiza la visita/);
    for(const status of ['confirmed','in_progress','in_progress','on_site','completed'])await change(status);
    await assert.rejects(change('scheduled'),/Actualiza la visita/);
    await db.exec("set test.role='gerencia_general'");
    await change('pending');
    await db.exec("set test.role='facilitador_externo'");
    await change('in_progress');
    console.log('OK progreso de visita y restricciones por perfil');
  } finally {await db.close();}
})().catch(e=>{console.error(e.message);process.exitCode=1});
