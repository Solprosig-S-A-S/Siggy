// Isolated local regression check. Run from the repository root.
import {createRequire} from 'node:module';
const {PGlite}=createRequire(import.meta.url)('../tmp/technical-db-runtime/node_modules/@electric-sql/pglite');
import fs from 'node:fs';
const db=new PGlite();
const read=f=>fs.readFileSync("supabase/migrations/"+f+".sql","utf8");
try{
await db.exec(`create role anon;create role authenticated;create role service_role;
create schema auth;create table auth.users(id uuid primary key);
create function auth.uid() returns uuid language sql as $$select null::uuid$$;
create table public.calendar_events(id uuid primary key,technical_activity_id uuid);
create function public.assignment_manager(uuid) returns boolean language sql as $$select true$$;
create function public.coordination_board() returns jsonb language sql stable security definer set search_path='' as $$
 select coalesce(jsonb_agg(e.id),'[]'::jsonb) from public.calendar_events e where public.assignment_manager(e.id)
 and auth.uid() is not null $$;
create schema storage;create table storage.objects(metadata jsonb,bucket_id text);

create function public.current_app_role() returns text language sql as $$select null::text$$;
create table public.cotizaciones(id uuid primary key);`);
await db.exec(read("20261110000001_technical_project_workflow").split('ALTER TABLE public.technical_workspaces')[0]+'COMMIT;');
await db.exec(read("20261221000004_proposal_review").split("CREATE TABLE public.proposal_review_notes")[0]+'COMMIT;');
for(const file of ["20261218000001_technical_module_history","20261219000002_technical_cell_activity","20261229000002_storage_efficiency","20261229000003_technical_history_deltas"])await db.exec(read(file));
await db.exec(`do $$
declare u uuid:=gen_random_uuid(); w uuid:=gen_random_uuid();
begin
insert into auth.users values(u);
insert into public.technical_workspaces values(w,1,'{"schemaVersion":1}',u,now());
insert into public.technical_workflow_audit(workspace_id,actor_id,revision,actions,previous_payload,payload)
 values(w,u,1,'[]',null,'{"n":1}');
insert into public.technical_workflow_audit(workspace_id,actor_id,revision,actions,previous_payload,payload)
 values(w,u,2,'[]','{"n":1}','{"n":2}');
insert into public.technical_workflow_audit(workspace_id,actor_id,revision,actions,previous_payload,payload)
 values(w,u,3,'[]','{"n":8}','{"n":3}');
if (select count(*) from public.technical_workflow_audit where prior_revision=1 and previous_payload is null)<>1 or
 (select count(*) from public.technical_audit_complete where previous_payload in ('{"n":1}','{"n":8}'))<>2 then raise exception 'history';end if;
insert into public.cotizaciones values(w);
insert into public.proposal_review_versions(quote_id,author,source_updated,document) values(w,u,now(),'{}');
insert into public.proposal_review_versions(quote_id,author,source_updated,document) values(w,u,now()+interval '1 hour','{}');
insert into public.proposal_review_versions(quote_id,author,source_updated,document) values(w,u,now()+interval '2 hour','{"x":1}');
if (select count(*) from public.proposal_review_versions)<>2 then raise exception 'versions';end if;
begin perform public.siggy_storage_summary();raise exception 'access';exception when insufficient_privilege then null;end;
end $$;`);
await db.exec(`
create temp table original(revision bigint primary key,payload jsonb);
do $$
declare u uuid:=gen_random_uuid(); w uuid:=gen_random_uuid(); prior jsonb; doc jsonb; pad jsonb;
begin
 insert into auth.users values(u);
 insert into public.technical_workspaces values(w,1,'{"schemaVersion":1}',u,now());
 select jsonb_agg(jsonb_build_object('id',g,'text',md5(g::text))) into pad from generate_series(1,300) g;
 for i in 1..45 loop
   doc:=jsonb_build_object('catalog',pad,'projectData',jsonb_build_object('modules',
    jsonb_build_array(jsonb_build_object('rows',jsonb_build_array(jsonb_build_object('cells',
     jsonb_build_object('field.1',i,'other',case when i=14 then null else 'value' end)))))),
     'members',case when i=4 then '[1,2]'::jsonb else '[1]'::jsonb end);
   if i=11 then doc:=doc||'{"added":true}'::jsonb;end if;
   insert into original values(i,doc);
   insert into public.technical_workflow_audit(workspace_id,actor_id,revision,actions,previous_payload,payload)
     values(w,u,i,'[]',prior,doc);
   prior:=doc;
 end loop;
 if (select count(*) from public.technical_workflow_audit where workspace_id=w and base_revision is not null)<39 then raise exception 'no compression';end if;
 if exists(select 1 from public.technical_audit_complete a join original d using(revision)
   left join original p on p.revision=a.revision-1 where a.workspace_id=w and
   (a.payload::text is distinct from d.payload::text or a.previous_payload::text is distinct from p.payload::text))
 then raise exception 'round trip';end if;
 if exists(select 1 from public.technical_workflow_audit a join public.technical_workflow_audit b
   on b.workspace_id=a.workspace_id and b.revision=a.base_revision where b.base_revision is not null) then raise exception 'chained';end if;
end $$;`);
console.log((await db.query(`select (select sum(pg_column_size(payload)) from original) full_bytes,
 sum(pg_column_size(payload)+coalesce(pg_column_size(base_revision),0)) stored_bytes,
 count(base_revision) deltas from public.technical_workflow_audit where workspace_id=(select workspace_id from public.technical_workflow_audit where revision=45)`)).rows);
await db.exec(`create or replace function auth.uid() returns uuid language sql as $$select gen_random_uuid()$$;
do $$
declare a uuid:=gen_random_uuid(); b uuid:=gen_random_uuid();
begin
 insert into public.calendar_events values(a,null),(gen_random_uuid(),b),(gen_random_uuid(),b);
 if jsonb_array_length(public.coordination_board())<>3 or
 jsonb_array_length(public.coordination_for_activities(array[a]))<>1 or
 jsonb_array_length(public.coordination_for_activities(array[b]))<>2 or
 jsonb_array_length(public.coordination_for_activities(array[]::uuid[]))<>0 then raise exception 'scope';end if;
end $$;`);
console.log('OK compact + reconstruct + fallback + versions + permissions');
}catch(e){console.log(e.message,e.detail,e.where);process.exitCode=1}
await db.close()