const {PGlite}=require("../tmp/technical-db-runtime/node_modules/@electric-sql/pglite");
const fs=require("node:fs"),assert=require("node:assert/strict");
async function test(db){
  await db.exec(`
    create role anon; create role authenticated; create schema auth;
    create function auth.uid() returns uuid language sql as $$select gen_random_uuid()$$;
    create function current_app_role() returns text language sql as $$select 'admin_operaciones'::text$$;
    create table arl_intake(id uuid primary key,needs_review boolean default false,destination text,edit_version int default 1,scheduled_minutes int default 0,minutes int,order_id uuid,project_id uuid);
    create table calendar_events(id uuid primary key,status text,co_workers uuid[],assigned_worker_id uuid,technical_workspace_id uuid,technical_assignment_id uuid);
    create table ludic_order_details(event_id uuid,intake_id uuid);
    create table field_plans(event_id uuid,worker_id uuid,minutes int,invalidated_at timestamptz);
    create table technical_workspaces(id uuid,payload jsonb);
    create function assignment_declined(uuid,uuid) returns boolean language sql as $$select false$$;
    create function assignment_list(uuid,uuid) returns jsonb language sql as $$select '[{"status":"sent"},{"status":"approved"}]'::jsonb$$;
    create function schedule_ludic_team(e jsonb,d jsonb,q text,t jsonb) returns void language plpgsql set search_path=public as $$
    declare ev uuid:=gen_random_uuid(); w uuid:=(t#>>'{0,worker}')::uuid;
    begin
      if e->>'fail'='yes' then raise exception 'Conflicto de agenda';end if;
      insert into calendar_events values(ev,'scheduled','{}',w,null,null);
      insert into ludic_order_details values(ev,(d->>'intake_id')::uuid);
      insert into field_plans values(ev,w,(t#>>'{0,minutes}')::int,null);
    end $$;
  `);
  for(const name of ["08_ludic_map","09_order_progress"])
    await db.exec(fs.readFileSync("supabase/migrations/202612300000"+name+".sql","utf8"));
  const id=crypto.randomUUID(),activity=crypto.randomUUID();
  await db.query("insert into arl_intake(id,destination,minutes) values($1,'ludic',120)",[id]);
  const items=[{id:activity,title:"Taller",description:"",minutes:120,requiredFiles:"Acta"}];
  await db.query("select save_ludic_intake_activities($1,1,0,0,$2)",[id,JSON.stringify(items)]);
  const batch=[0,1].map(i=>({activity,details:{intake_id:id,required_files:"Acta"},team:[{worker:crypto.randomUUID(),minutes:60}],
    event:{title:"Taller",start_time:"2027-01-01T10:00Z",end_time:"2027-01-01T11:00Z",fail:i?"yes":"no"}}));
  const publish=()=>db.query("select publish_ludic_map($1,1,1,0,'[]',$2)",[id,JSON.stringify(batch)]);
  const status=async()=> (await db.query("select * from order_progress(array[$1::uuid])",[id])).rows[0];
  assert.equal((await status()).people,0);
  await assert.rejects(publish,/Conflicto de agenda/);
  assert.equal((await status()).people,0);
  batch[1].event.fail="no";
  await publish();
  const progress=await status();
  assert.equal(progress.people,2);
  assert.equal(progress.minutes,120);
  assert.equal(progress.reviewing,2);
  assert.equal(progress.approved,2);
  await assert.rejects(publish,/Actualiza/);
  await db.exec("update calendar_events set status='cancelled' where id=(select id from calendar_events limit 1)");
  assert.equal((await status()).minutes,60);
  console.log("OK borrador, reversión, equipo, documentos, duplicado y cancelación");
}
const db=new PGlite();
test(db).catch(e=>{console.error(e.message);process.exitCode=1}).finally(()=>db.close());
