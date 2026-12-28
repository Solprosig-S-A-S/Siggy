-- Las órdenes directas conservan la supervisión y el límite compartido de horas.
alter table public.arl_intake add constraint direct_ludic_origin check (
  details->>'origin' is distinct from 'direct' or (destination='ludic' and minutes is not null)
);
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
