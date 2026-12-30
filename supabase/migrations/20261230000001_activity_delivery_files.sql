-- Archivos por actividad, compartidos por el equipo. Las pruebas siguen siendo individuales.
do $$
declare src text;
begin
 select pg_get_functiondef('public.save_technical_intake_activities(uuid,integer,integer,jsonb)'::regprocedure) into src;
 src:=replace(src,$x$array['id','title','minutes','description']$x$,$x$array['id','title','minutes','description','requiredFiles']$x$);
 src:=replace(src,$x$or length(item->>'description')>1000$x$,$x$or length(item->>'description')>1000
       or (item?'requiredFiles' and (jsonb_typeof(item->'requiredFiles')<>'string' or length(item->>'requiredFiles')>4000))$x$);
 if position('item?''requiredFiles''' in src)=0 or position('''description'',''requiredFiles'']' in src)=0 then raise exception 'Versión de actividades incompatible';end if;
 execute src;
end $$;

alter table public.ludic_order_details add column required_files text not null default '' check(length(required_files)<=4000);
do $$
declare src text;
begin
 select pg_get_functiondef('public.save_ludic_order(jsonb,jsonb,timestamp with time zone)'::regprocedure) into src;
 src:=replace(src,'transport,deliverable,intake_id)','transport,deliverable,intake_id,required_files)');
 src:=replace(src,'d.transport,d.deliverable,d.intake_id)',$x$d.transport,d.deliverable,d.intake_id,coalesce(d.required_files,''))$x$);
 src:=replace(src,'deliverable=excluded.deliverable;',$x$deliverable=excluded.deliverable,
    required_files=case when p_details?'required_files' then excluded.required_files else ludic_order_details.required_files end;$x$);
 if position('d.required_files' in src)=0 or position('excluded.required_files' in src)=0 or position('intake_id,required_files)' in src)=0 then raise exception 'Actualiza la función de agenda';end if;
 execute src;
end $$;

create function public.guard_ludic_delivery_files() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if new.required_files is not distinct from old.required_files then return new; end if;
 perform pg_advisory_xact_lock(hashtextextended(new.event_id::text,1));
 if exists(select from public.assignment_proofs where event_id=new.event_id)
    or exists(select from public.activity_requirements where activity=new.event_id)
    or exists(select from public.assignment_team(public.assignment_key(new.event_id)) z where z.ev=new.event_id and public.visit_expense_claimed(z.person,z.ev::text,null))
 then raise exception 'Hay entregas, cobros o una lista personalizada en Seguimiento. Conserva los requisitos de la actividad.';end if;
 return new;
end $$;
revoke all on function public.guard_ludic_delivery_files() from public,anon,authenticated;
create trigger guard_ludic_delivery_files before update of required_files on public.ludic_order_details for each row execute function public.guard_ludic_delivery_files();

create or replace function public.activity_files(ev uuid) returns text[]
language sql stable security definer set search_path='' as $$
 with ctx as (select public.assignment_key(ev) k,e.technical_activity_id a,e.technical_workspace_id w
   from public.calendar_events e where e.id=ev)
 select coalesce((select r.titles from ctx join public.activity_requirements r on r.activity=coalesce(ctx.a,ev) and r.origin=ctx.k),
 array(select distinct btrim(t) from (
   select unnest(public.assignment_checklist(ctx.k)) t from ctx
   union all
   select regexp_split_to_table(a.item->>'requiredFiles',E'\n') from ctx join public.technical_workspaces w on w.id=ctx.w
   cross join lateral jsonb_array_elements(w.payload->'activities') a(item)
   where a.item->>'id'=ctx.a::text
   union all
   select regexp_split_to_table(d.required_files,E'\n') from public.ludic_order_details d where d.event_id=ev
 ) files where btrim(t)<>'' order by 1))
$$;
revoke all on function public.activity_files(uuid) from public,anon,authenticated;

create function public.guard_activity_delivery_files() returns trigger language plpgsql security definer set search_path='' as $$
declare x record;
begin
 if tg_op='UPDATE' and old.payload->'activities' is not distinct from new.payload->'activities' then return new; end if;
 for x in
   select coalesce(a.item->>'id',b.item->>'id')::uuid id,a.item->'requiredFiles' files
   from jsonb_array_elements(new.payload->'activities') a(item)
   full join jsonb_array_elements(case when tg_op='UPDATE' then old.payload->'activities' else '[]'::jsonb end) b(item)
     on a.item->>'id'=b.item->>'id'
   where coalesce(a.item->>'requiredFiles','')<>coalesce(b.item->>'requiredFiles','') order by 1
 loop
   if x.files is not null and (jsonb_typeof(x.files)<>'string' or length(x.files#>>'{}')>4000) then
      raise exception 'Usa hasta 4000 caracteres para los archivos de la actividad.';
   end if;
   perform pg_advisory_xact_lock(hashtextextended(x.id::text,1));
   if exists(select from public.calendar_events e where e.technical_workspace_id=new.id and e.technical_activity_id=x.id
    and (exists(select from public.assignment_proofs p where p.event_id=e.id)
     or exists(select from public.activity_requirements r where r.activity=x.id)
     or exists(select from public.assignment_team(public.assignment_key(e.id)) z where z.ev=e.id and public.visit_expense_claimed(z.person,z.ev::text,null))))
   then raise exception 'Hay entregas, cobros o una lista personalizada en Seguimiento. Conserva los requisitos de la actividad.';end if;
 end loop;
 return new;
end $$;
revoke all on function public.guard_activity_delivery_files() from public,anon,authenticated;
create trigger guard_activity_delivery_files before insert or update of payload on public.technical_workspaces
for each row execute function public.guard_activity_delivery_files();
