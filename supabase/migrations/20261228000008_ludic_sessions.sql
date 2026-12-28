-- Una orden revisada puede cubrir varias jornadas de Lúdica.
alter table public.arl_intake drop constraint arl_intake_check1,
  add constraint ludic_destination check(destination='technical' or (project_id is null and order_id is null)),
  add column scheduled_minutes integer not null default 0,
  add column visit_ids uuid[] not null default '{}';
alter table public.ludic_order_details add column intake_id uuid references public.arl_intake(id);
create index ludic_order_by_intake on public.ludic_order_details(intake_id);
drop trigger attach_ludic_intake on public.ludic_order_details;
-- Reutilizar el vínculo ya guardado sin alterar gastos ni registros de visitas pagadas.
update public.ludic_order_details d set intake_id=r.id from public.arl_intake r where r.event_id=d.event_id;

create function public.refresh_ludic_sessions(receipt uuid) returns void
language plpgsql security definer set search_path='' as $$
declare r public.arl_intake; used integer; ids uuid[]; first_active uuid; total integer;
begin
  if receipt is null then return; end if;
  select * into strict r from public.arl_intake where id=receipt for update;
  if r.destination<>'ludic' or r.needs_review then raise exception 'La orden debe estar aprobada para Lúdica.'; end if;
  if exists(select from public.ludic_order_details d join public.calendar_events e on e.id=d.event_id
    where d.intake_id=receipt and (d.source<>'arl' or d.reference<>r.reference
      or e.company_name_snapshot is distinct from r.company or e.arl_name is distinct from r.issuer
      or e.technical_workspace_id is not null or e.cotizacion_id is not null or e.category not in ('ludica_arl','pausa_activa'))) then
    raise exception 'Conserva la empresa, la ARL y la referencia de la orden original.';
  end if;
  select coalesce(array_agg(e.id order by e.start_time,e.id),'{}'),
    (array_agg(e.id order by e.start_time,e.id) filter(where e.status<>'cancelled'))[1],
    count(*) filter(where e.status<>'cancelled'),
    coalesce(sum(ceil(extract(epoch from (e.end_time-e.start_time))/60)) filter(where e.status<>'cancelled'),0)
    into ids,first_active,total,used
    from public.ludic_order_details d join public.calendar_events e on e.id=d.event_id where d.intake_id=receipt;
  if used>r.minutes or (r.minutes is null and total>1) then
    raise exception 'Las jornadas superan las horas autorizadas de la orden. Actualiza y revisa el saldo.';
  end if;
  update public.arl_intake set visit_ids=ids,event_id=first_active,scheduled_minutes=used where id=receipt;
end $$;
revoke all on function public.refresh_ludic_sessions(uuid) from public,anon,authenticated;
select public.refresh_ludic_sessions(id) from public.arl_intake where event_id is not null;

create or replace function public.attach_ludic_intake() returns trigger language plpgsql security definer set search_path='' as $$
begin
  if tg_op='UPDATE' and old.intake_id is distinct from new.intake_id then
    raise exception 'No se puede trasladar una visita a otra orden.';
  end if;
  if tg_op='DELETE' then perform public.refresh_ludic_sessions(old.intake_id); return old; end if;
  perform public.refresh_ludic_sessions(new.intake_id);
  return new;
end $$;
create trigger attach_ludic_intake after insert or update or delete on public.ludic_order_details
for each row execute function public.attach_ludic_intake();

create function public.sync_ludic_session() returns trigger language plpgsql security definer set search_path='' as $$
begin
  perform public.refresh_ludic_sessions(d.intake_id) from public.ludic_order_details d
    where d.event_id=new.id and d.intake_id is not null;
  return new;
end $$;
revoke all on function public.sync_ludic_session() from public,anon,authenticated;
create trigger sync_ludic_session after update of start_time,end_time,status,company_name_snapshot,arl_name,category,technical_workspace_id,cotizacion_id
on public.calendar_events for each row execute function public.sync_ludic_session();

create function public.bind_ludic_session() returns trigger language plpgsql security definer set search_path='' as $$
begin
  if exists(select from public.arl_intake where id=new.event_id) then new.intake_id:=new.event_id; end if;
  return new;
end $$;
revoke all on function public.bind_ludic_session() from public,anon,authenticated;
create trigger bind_ludic_session before insert on public.ludic_order_details for each row execute function public.bind_ludic_session();

create or replace function public.save_ludic_order(p_event jsonb,p_details jsonb,p_version timestamptz)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare
  e public.calendar_events:=jsonb_populate_record(null::public.calendar_events,p_event);
  d public.ludic_order_details:=jsonb_populate_record(null::public.ludic_order_details,p_details);
  saved public.calendar_events;
begin
  if coalesce(public.current_app_role(),'') not in ('gerencia_general','admin_operaciones','ludica_vivencial')
     or e.category not in ('ludica_arl','pausa_activa') or e.cotizacion_id is not null or nullif(e.consecutivo_siggy,'') is not null
     or e.technical_workspace_id is not null then raise exception 'Revisa la línea y el origen de la actividad.'; end if;
  if p_version is null then
    insert into public.calendar_events(id,title,description,category,activity_type,company_name_snapshot,location_name,assigned_worker_id,
      facilitador_id,assigned_worker_name,co_workers,start_time,end_time,location_address,activity_location,latitude,longitude,status,
      arl_name,created_by,is_locked_by_admin,change_reason,updated_by)
    values(e.id,e.title,e.description,e.category,e.activity_type,e.company_name_snapshot,e.location_name,e.assigned_worker_id,
      e.facilitador_id,e.assigned_worker_name,coalesce(e.co_workers,'{}'),e.start_time,e.end_time,e.location_address,e.activity_location,e.latitude,e.longitude,e.status,
      e.arl_name,auth.uid(),true,e.change_reason,e.updated_by) returning * into saved;
  else
    update public.calendar_events set title=e.title,description=e.description,category=e.category,activity_type=e.activity_type,
      company_name_snapshot=e.company_name_snapshot,location_name=e.location_name,assigned_worker_id=e.assigned_worker_id,
      facilitador_id=e.facilitador_id,assigned_worker_name=e.assigned_worker_name,co_workers=coalesce(e.co_workers,'{}'),
      start_time=e.start_time,end_time=e.end_time,location_address=e.location_address,activity_location=e.activity_location,
      latitude=e.latitude,longitude=e.longitude,status=e.status,arl_name=e.arl_name,change_reason=e.change_reason,
      cancellation_reason=e.cancellation_reason,updated_by=e.updated_by,updated_at=clock_timestamp()
    where id=e.id and updated_at=p_version and technical_workspace_id is null and cotizacion_id is null
      and nullif(consecutivo_siggy,'') is null and category in ('ludica_arl','pausa_activa') returning * into saved;
    if not found then raise exception 'La actividad cambió. Actualiza la agenda antes de guardar.'; end if;
  end if;
  insert into public.ludic_order_details(event_id,source,reference,budget,transport,deliverable,intake_id)
  values(saved.id,d.source,d.reference,d.budget,d.transport,d.deliverable,d.intake_id)
  on conflict(event_id) do update set source=excluded.source,reference=excluded.reference,budget=excluded.budget,
    transport=excluded.transport,deliverable=excluded.deliverable;
  return to_jsonb(saved)||jsonb_build_object('ludic_order_details',p_details);
end $$;
revoke all on function public.save_ludic_order(jsonb,jsonb,timestamptz) from public,anon;
grant execute on function public.save_ludic_order(jsonb,jsonb,timestamptz) to authenticated;
