-- Conservar el original antes de cerrar la supervisión.
create function public.require_order_pdf() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  if old.needs_review and not new.needs_review and (old.details->>'original'='pdf' or new.details->>'original'='pdf') and
    not exists(select from storage.objects where bucket_id='siggy-order-originals' and name=old.id::text||'.pdf') then
    raise exception 'Falta guardar el PDF original. Quien recibió la orden debe volver a adjuntarlo antes de aprobar.';
  end if;
  return new;
end $$;
revoke all on function public.require_order_pdf() from public,anon,authenticated;
create trigger require_order_pdf before update of needs_review on public.arl_intake
for each row execute function public.require_order_pdf();

create or replace function public.refresh_ludic_sessions(receipt uuid) returns void
language plpgsql security definer set search_path='' as $$
declare r public.arl_intake; used integer; ids uuid[]; first_active uuid; total integer;
begin
  if receipt is null then return; end if;
  select * into strict r from public.arl_intake where id=receipt for update;
  if r.destination<>'ludic' or r.needs_review then raise exception 'La orden debe estar aprobada para Lúdica.'; end if;
  if exists(select from public.ludic_order_details d join public.calendar_events e on e.id=d.event_id
    where d.intake_id=receipt and (d.source is distinct from (case when r.details->>'origin'='direct' then 'direct' else 'arl' end) or d.reference<>r.reference
      or e.company_name_snapshot is distinct from r.company or e.arl_name is distinct from (case when r.details->>'origin'='direct' then null else r.issuer end)
      or e.technical_workspace_id is not null or e.cotizacion_id is not null or e.category not in ('ludica_arl','pausa_activa'))) then
    raise exception 'Conserva la empresa, el origen y la referencia de la orden original.';
  end if;
  if exists(select from public.ludic_order_details d join public.calendar_events e on e.id=d.event_id
    where d.intake_id=receipt and e.status<>'cancelled' and (
      (e.start_time at time zone 'America/Bogota')::date<r.starts or
      ((e.end_time-interval '1 microsecond') at time zone 'America/Bogota')::date>r.ends)) then
    raise exception 'La jornada queda fuera de la vigencia de la orden.';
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

create or replace function public.attach_technical_intake() returns trigger language plpgsql security definer set search_path='' as $$
declare r public.arl_intake; item jsonb;
begin
  if tg_op='INSERT' then
    select * into r from public.arl_intake where project_key=new.id for update;
    if found then
      if (case when r.nit<>'' then regexp_replace(r.nit,'[^0-9]','','g') is distinct from regexp_replace(new.payload#>>'{core,companyNit}','[^0-9]','','g')
        else lower(btrim(r.company)) is distinct from lower(btrim(new.payload#>>'{core,company}')) end) then raise exception 'Revisa la empresa usuaria de la orden.'; end if;
      if r.destination<>'technical' or r.project_id is not null then raise exception 'La orden ya está vinculada o corresponde a otra línea.'; end if;
      update public.arl_intake set project_id=new.id where id=r.id;
    end if;
  end if;
  if tg_op='UPDATE' and old.payload->'orders' is not distinct from new.payload->'orders' then return new; end if;
  for item in select value from jsonb_array_elements(new.payload->'orders') loop
    if coalesce(item->>'id','') !~* '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$' then continue; end if;
    select * into r from public.arl_intake where id=(item->>'id')::uuid for update;
    if not found then continue; end if;
    if r.destination<>'technical' or (r.project_id is not null and r.project_id<>new.id)
      or item->>'reference' is distinct from r.reference then
      raise exception 'Revisa la línea, el proyecto y el número de la orden recibida.';
    end if;
    if r.needs_review then raise exception 'La orden requiere supervisión antes de planificar.'; end if;
    if r.minutes is not null and (item->>'authorizedHours' is null or
      (item->>'authorizedHours')::numeric>round(r.minutes::numeric/60,2)) then
      raise exception 'Las horas técnicas exceden las autorizadas en la orden recibida.';
    end if;
    if (r.starts is not null and (item->>'startDate' is null or (item->>'startDate')::date<r.starts)) or
       (r.ends is not null and (item->>'endDate' is null or (item->>'endDate')::date>r.ends)) then
      raise exception 'Las fechas técnicas deben quedar dentro de la vigencia de la orden.';
    end if;
    if r.order_id is null then
      if (case when r.nit<>'' then regexp_replace(r.nit,'[^0-9]','','g') is distinct from regexp_replace(new.payload#>>'{core,companyNit}','[^0-9]','','g')
        else lower(btrim(r.company)) is distinct from lower(btrim(new.payload#>>'{core,company}')) end) then raise exception 'Revisa la empresa usuaria de la orden.'; end if;
      update public.arl_intake set project_id=new.id,order_id=r.id where id=r.id;
    end if;
  end loop;
  if exists(select from public.arl_intake i where i.project_id=new.id and i.order_id is not null and
    not exists(select from jsonb_array_elements(new.payload->'orders') x where x->>'id'=i.order_id::text)) then
    raise exception 'Conserva la orden recibida en el historial del proyecto.';
  end if;
  return new;
end $$;
