begin;
create table public.ludic_intake_activities(
  intake_id uuid primary key references public.arl_intake(id) on delete cascade,
  revision integer not null,
  items jsonb not null,
  updated_at timestamptz not null default now(),
  updated_by uuid not null
);
alter table public.ludic_intake_activities enable row level security;
revoke all on public.ludic_intake_activities from public,anon,authenticated;
grant select on public.ludic_intake_activities to authenticated;
create policy read_ludic_intake_activities on public.ludic_intake_activities for select to authenticated
using(public.current_app_role() in ('gerencia_general','admin_operaciones','ludica_vivencial')
  and exists(select from public.arl_intake r where r.id=intake_id and r.destination='ludic'));

create function public.save_ludic_intake_activities(p_id uuid,p_version int,p_revision int,p_scheduled int,p_items jsonb)
returns integer language plpgsql security definer set search_path='' as $$
declare
  r public.arl_intake;
  item jsonb;
  total int:=0;
  rev int;
begin
  if auth.uid() is null or coalesce(public.current_app_role(),'') not in ('gerencia_general','admin_operaciones','ludica_vivencial') then
    raise exception 'No tienes acceso a la planificación de Lúdica.';
  end if;
  select * into r from public.arl_intake where id=p_id and destination='ludic' for update;
  if not found or r.needs_review or r.scheduled_minutes is distinct from p_scheduled or r.edit_version is distinct from p_version then
    raise exception 'La orden cambió. Actualiza la bandeja y revisa el servicio vinculado.';
  end if;
  select revision into rev from public.ludic_intake_activities where intake_id=p_id;
  if coalesce(rev,0) is distinct from p_revision then raise exception 'Otra persona modificó el plan. Vuelve a abrirlo para ver los cambios.';end if;
  if jsonb_typeof(p_items) is distinct from 'array' or octet_length(p_items::text)>200000 then raise exception 'Revisa el tamaño del plan.';end if;
  for item in select value from jsonb_array_elements(p_items) loop
    if jsonb_typeof(item) is distinct from 'object' or item-array['id','title','minutes','description','requiredFiles']<>'{}'::jsonb
       or coalesce(item->>'id','') !~ '^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$'
       or jsonb_typeof(item->'title') is distinct from 'string' or length(btrim(item->>'title')) not between 1 and 180
       or jsonb_typeof(item->'description') is distinct from 'string' or length(item->>'description')>1000
       or (item?'requiredFiles' and (jsonb_typeof(item->'requiredFiles')<>'string' or length(item->>'requiredFiles')>4000))
       or jsonb_typeof(item->'minutes') is distinct from 'number' or item->>'minutes' !~ '^[1-9][0-9]{0,5}$'
    then raise exception 'Revisa los nombres y las horas de cada actividad.';end if;
    total:=total+(item->>'minutes')::int;
  end loop;
  if total>coalesce(r.minutes,600000)-p_scheduled then raise exception 'Las actividades superan las horas de la orden.';end if;
  if (select count(distinct x->>'id') from jsonb_array_elements(p_items) x)<>jsonb_array_length(p_items) then raise exception 'Actividad repetida.';end if;
  insert into public.ludic_intake_activities(intake_id,revision,items,updated_by)
  values(p_id,p_revision+1,p_items,auth.uid()) on conflict(intake_id) do update
    set revision=excluded.revision,items=excluded.items,updated_by=excluded.updated_by,updated_at=now();
  return p_revision+1;
end $$;
revoke all on function public.save_ludic_intake_activities(uuid,int,int,int,jsonb) from public,anon;
grant execute on function public.save_ludic_intake_activities(uuid,int,int,int,jsonb) to authenticated;


-- Hold the receipt lock until every individual visit and its field plan have been saved.
create function public.publish_ludic_map(p_id uuid,p_version int,p_revision int,p_scheduled int,p_pending jsonb,p_batch jsonb)
returns integer language plpgsql security invoker set search_path='' as $$
declare entry jsonb; rev int; plan jsonb;
begin
  if jsonb_typeof(p_batch) is distinct from 'array' or jsonb_array_length(p_batch) not between 1 and 100
    then raise exception 'Revisa las visitas de la orden.'; end if;
  select items into plan from public.ludic_intake_activities where intake_id=p_id and revision=p_revision;
  if plan is null then raise exception 'Actualiza el mapa de actividades.';end if;
  rev:=public.save_ludic_intake_activities(p_id,p_version,p_revision,p_scheduled,p_pending);
  if exists(
    select from (
      select item->>'id' id,(item->>'minutes')::int minutes from jsonb_array_elements(plan) item
      union all select item->>'id',-(item->>'minutes')::int from jsonb_array_elements(p_pending) item
      union all select item->>'activity',-(item#>>'{team,0,minutes}')::int from jsonb_array_elements(p_batch) item
    ) balance group by id having sum(minutes)<>0
  ) then raise exception 'Las horas no corresponden al plan guardado.';end if;
  for entry in select value from jsonb_array_elements(p_batch) loop
    if (entry#>>'{details,intake_id}')::uuid is distinct from p_id
      or jsonb_array_length(entry->'team') is distinct from 1
      or (entry#>>'{team,0,minutes}')::int is distinct from
        extract(epoch from ((entry#>>'{event,end_time}')::timestamptz-(entry#>>'{event,start_time}')::timestamptz))/60
      or not exists(select from jsonb_array_elements(plan) a where a->>'id'=entry->>'activity'
        and btrim(a->>'title')=entry#>>'{event,title}' and coalesce(a->>'requiredFiles','')=entry#>>'{details,required_files}')
      then raise exception 'Revisa el horario y los documentos de la actividad.'; end if;
    perform public.schedule_ludic_team(entry->'event',entry->'details',null,entry->'team');
  end loop;
  return rev;
end $$;
revoke all on function public.publish_ludic_map(uuid,int,int,int,jsonb,jsonb) from public,anon;
grant execute on function public.publish_ludic_map(uuid,int,int,int,jsonb,jsonb) to authenticated;
commit;
