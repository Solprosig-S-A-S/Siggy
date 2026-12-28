create table public.ludic_order_details (
  event_id uuid primary key references public.calendar_events(id) on delete cascade,
  source text not null check(source in ('arl','direct')),
  reference text not null default '' check(length(reference)<=100),
  budget bigint check(budget between 0 and 999999999999),
  transport bigint check(transport between 0 and 999999999999),
  deliverable text not null default '' check(length(deliverable)<=500),
  check(source<>'arl' or length(btrim(reference))>0)
);
alter table public.ludic_order_details enable row level security;
revoke all on public.ludic_order_details from public,anon,authenticated;
grant select,insert,update on public.ludic_order_details to authenticated;
create policy manage_ludic_order on public.ludic_order_details for all to authenticated
using (public.current_app_role() in ('gerencia_general','admin_operaciones','ludica_vivencial')
 and exists(select from public.calendar_events e where e.id=event_id and e.category in ('ludica_arl','pausa_activa') and e.technical_workspace_id is null))
with check (public.current_app_role() in ('gerencia_general','admin_operaciones','ludica_vivencial')
 and exists(select from public.calendar_events e where e.id=event_id and e.category in ('ludica_arl','pausa_activa') and e.technical_workspace_id is null and e.cotizacion_id is null and nullif(e.consecutivo_siggy,'') is null and (source<>'arl' or nullif(btrim(e.arl_name),'') is not null)));

create function public.check_ludic_order_edit() returns trigger language plpgsql security definer set search_path='' as $$
begin
  if tg_op='UPDATE' and old.event_id<>new.event_id then raise exception 'Conserva la visita de la orden.'; end if;
  perform 1 from public.calendar_events where id=new.event_id for update;
  if exists(select from public.paid_visit_items(new.event_id)) then raise exception 'La visita ya está pagada.'; end if;
  return new;
end $$;
revoke all on function public.check_ludic_order_edit() from public,anon,authenticated;
create trigger check_ludic_order_edit before insert or update on public.ludic_order_details
for each row execute function public.check_ludic_order_edit();

create function public.save_ludic_order(p_event jsonb,p_details jsonb,p_version timestamptz)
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
  insert into public.ludic_order_details(event_id,source,reference,budget,transport,deliverable)
  values(saved.id,d.source,d.reference,d.budget,d.transport,d.deliverable)
  on conflict(event_id) do update set source=excluded.source,reference=excluded.reference,budget=excluded.budget,
    transport=excluded.transport,deliverable=excluded.deliverable;
  return to_jsonb(saved)||jsonb_build_object('ludic_order_details',p_details);
end $$;
revoke all on function public.save_ludic_order(jsonb,jsonb,timestamptz) from public,anon;
grant execute on function public.save_ludic_order(jsonb,jsonb,timestamptz) to authenticated;
