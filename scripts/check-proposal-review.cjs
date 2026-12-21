const assert=require("node:assert/strict");
const {readFileSync}=require("node:fs");
const {PGlite}=require("../tmp/technical-db-runtime/node_modules/@electric-sql/pglite");
(async()=>{
  const db=new PGlite();
  try{
    await db.exec(`
      create role anon;create role authenticated;
      create schema auth;
      create function auth.uid() returns uuid language sql stable as $$ select current_setting('test.uid')::uuid $$;
      create table app_user_access(user_id uuid primary key default gen_random_uuid(),role text,display_name text,active boolean);
      insert into app_user_access(role,display_name,active) values('ludica_vivencial','Equipo A',true),
        ('admin_operaciones','Equipo B',true),('facilitador_externo','Campo',true),('ludica_vivencial','Bloqueado',false);
      create function current_app_role() returns text language sql stable as $$ select role from app_user_access where user_id=auth.uid() and active $$;
      create function app_can_use_line(text) returns boolean language sql stable as $$ select current_app_role() in ('ludica_vivencial','admin_operaciones') $$;
      create table cotizaciones(id uuid default gen_random_uuid() primary key,codigo_consecutivo text,linea_operativa text,
        actualizado_en timestamptz default now(),creado_en timestamptz default now(),document_images jsonb default '[]',propuesta_tecnica_payload jsonb);
      insert into cotizaciones(codigo_consecutivo,linea_operativa,propuesta_tecnica_payload)
        select code,'LUDICA_VIVENCIAL','{"titulo":"Prueba","cronograma":[{"fase":"Prueba"}],"interno":"PRIVADO","document_layout":{"commercial":{"value":"PRIVADO"}}}'::jsonb
        from unnest(array['QA','OTRA']) code;
      insert into cotizaciones(codigo_consecutivo,linea_operativa) values('B','TECNICA_HIGIENE');
    `);
    await db.exec(readFileSync("supabase/migrations/20261221000004_proposal_review.sql","utf8"));
    const accounts=(await db.query("select * from app_user_access")).rows;
    const login=async i=>db.exec(`reset role;set test.uid='${accounts[i].user_id}';set role authenticated;`);
    const call=async(action,id=null,text=null,code="QA")=>(await db.query("select proposal_review($1,$2,$3,$4,$5) result",[code,action,id,text,"objective"])).rows[0].result;
    await login(0);
    await assert.rejects(db.query("select * from proposal_review_versions"));
    const versions=await call("snapshot");
    assert.equal(versions.length,1);
    assert.equal((await call("snapshot")).length,1);
    const id=versions[0].id;
    assert.doesNotMatch(JSON.stringify(await call("open",id)),/PRIVADO/);
    await assert.rejects(call("open",id,null,"OTRA"));
    await assert.rejects(call("list",null,null,"B"));
    await login(1);
    const note=(await call("comment",id,"Revisar objetivo"))[0].notes[0];
    assert.equal(note.author,"Equipo B");
    await assert.rejects(call("resolve",note.id,null,"OTRA"));
    await login(0);
    assert.equal((await call("resolve",note.id))[0].notes[0].resolved,true);
    await assert.rejects(call("resolve",note.id));
    await db.exec("reset role;update cotizaciones set actualizado_en=now() where codigo_consecutivo='QA'");
    await login(0);
    assert.equal((await call("snapshot")).length,2);
    for(const i of [2,3]){
      await login(i);
      await assert.rejects(call("list"));await assert.rejects(call("comment",id,"Prueba"));
    }
    await db.exec("reset role;set role anon");
    await assert.rejects(call("list"));
    console.log("OK · versiones compartidas, aislamiento, comentarios, resolución única, usuarios inactivos y perfiles restringidos.");
  }finally{await db.close();}
})().catch(error=>{console.error(error.message);process.exitCode=1;});
