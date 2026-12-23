const assert = require("node:assert/strict");
const fs = require("node:fs");
const {PGlite} = require("../tmp/technical-db-runtime/node_modules/@electric-sql/pglite");
(async()=>{
  const db=new PGlite();
  try {
    await db.exec(`
      CREATE ROLE anon; CREATE ROLE authenticated;
      CREATE SCHEMA auth;
      CREATE TABLE auth.users(id uuid PRIMARY KEY,email text,email_change text,email_confirmed_at timestamptz);
      CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT NULLIF(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
      CREATE TABLE public.app_user_access(user_id uuid PRIMARY KEY,role text,active boolean,display_name text);
      CREATE TABLE public.profiles(id uuid PRIMARY KEY,email text,full_name text,phone_number text,updated_at timestamptz);
      CREATE TABLE public.facilitadores(id uuid PRIMARY KEY,user_id uuid,activo boolean,creado_en timestamptz DEFAULT now(),email text,telefono text,municipio_base text,especialidad text,tarifa_hora numeric);
    `);
    const mobile=fs.readFileSync("supabase/migrations/20261030000007_shared_flutter_calendar.sql","utf8");
    await db.exec(mobile.slice(mobile.indexOf("CREATE OR REPLACE FUNCTION public.sync_approved_mobile_profile"),mobile.indexOf("-- Remove legacy permissive")));
    await db.exec(fs.readFileSync("supabase/migrations/20261223000002_personal_account.sql","utf8"));
    const me=crypto.randomUUID(),other=crypto.randomUUID();
    for(const id of [me,other]){
      await db.query("INSERT INTO auth.users VALUES($1,$2,null,now())",[id,id+"@example.test"]);
      await db.query("INSERT INTO public.app_user_access VALUES($1,'facilitador_externo',true,'Original')",[id]);
    }
    await db.query("INSERT INTO public.facilitadores(id,user_id,activo,email,telefono,municipio_base,especialidad,tarifa_hora) VALUES(gen_random_uuid(),$1,true,$2,'3121234567','Base','SST',100)",[me,me+"@example.test"]);
    const as=async id=>db.query("SELECT set_config('request.jwt.claim.sub',$1,false)",[id]);
    const profile=async (id,fields=null,v=null)=>(await db.query("SELECT public.my_account_profile($1,$2,$3) AS result",[id,fields&&JSON.stringify(fields),v&&JSON.stringify(v)])).rows[0].result;
    await as(me);
    await db.exec("SET ROLE authenticated");
    await assert.rejects(db.query("SELECT * FROM public.account_details"),/permission denied/);
    const before=await profile(me);
    assert.equal(before.fields.specialty,"SST");
    const fields={...before.fields,displayName:"Perfil de prueba",phone:"+57 312 123 4568",birthday:"2000-02-29",emergencyName:"Contacto",city:"Otra ciudad"};
    await assert.rejects(profile(me,{...fields,birthday:"2099-03-01"},before.version),/Fecha/);
    await assert.rejects(profile(me,{...fields,role:"gerencia_general"},before.version),/inválidos/);
    await assert.rejects(profile(me,{...fields,portrait:"data:text/html,test"},before.version),/Imagen/);
    const updated=await profile(me,fields,before.version);
    assert.deepEqual(updated.fields,fields);
    await assert.rejects(profile(me,fields,before.version),/cambió/);
    await assert.rejects(profile(other,fields,updated.version),/Sesión/);
    await as(other);
    assert.equal((await profile(other)).fields.birthday,"");
    await assert.rejects(profile(me),/Sesión/);
    await db.exec("RESET ROLE");
    await db.query("UPDATE auth.users SET email_change='pending@example.test' WHERE id=$1",[me]);
    assert.equal((await db.query("SELECT * FROM public.profiles WHERE id=$1",[me])).rows[0].email,me+"@example.test");
    await db.query("UPDATE auth.users SET email='new@example.test' WHERE id=$1",[me]);
    const f=(await db.query("SELECT * FROM public.facilitadores WHERE user_id=$1",[me])).rows[0];
    assert.equal(f.email,"new@example.test"); assert.equal(f.telefono,fields.phone);assert.equal(Number(f.tarifa_hora),100);
    const mobileRow=(await db.query("SELECT * FROM public.profiles WHERE id=$1",[me])).rows[0];
    assert.equal(mobileRow.email,f.email);assert.equal(mobileRow.full_name,fields.displayName);
    await as(me);
    assert.equal((await profile(me,{...fields,birthday:""},updated.version)).fields.birthday,"");
    await db.query("UPDATE public.app_user_access SET active=false WHERE user_id=$1",[me]);
    await assert.rejects(profile(me),/activa/);
    console.log("OK: perfil privado, edición, cumpleaños, concurrencia, permisos y sincronización del correo confirmado.");
  }finally{await db.close();}
})().catch(e=>{console.error(e.message);process.exitCode=1;});
