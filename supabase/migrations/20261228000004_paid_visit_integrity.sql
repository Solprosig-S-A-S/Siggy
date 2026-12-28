-- Una cuenta pagada conserva la visita y las ejecuciones que la sustentan.
create index if not exists paid_calendar_items on public.cuentas_cobro_facilitadores
using gin (detalles_actividades jsonb_path_ops) where estado='PAGADA';

create function public.paid_visit_items(p_event uuid)
returns table(item jsonb,paid_worker uuid) language sql volatile security definer set search_path='' as $$
  select d,coalesce(c.assigned_worker_id,(select f.user_id from public.facilitadores f where f.id::text=c.facilitador_id or f.user_id::text=c.facilitador_id limit 1)) from public.cuentas_cobro_facilitadores c
  cross join lateral jsonb_array_elements(c.detalles_actividades) d
  where c.estado='PAGADA'
    and (c.detalles_actividades @> jsonb_build_array(jsonb_build_object('event_id',p_event))
      or c.detalles_actividades @> jsonb_build_array(jsonb_build_object('evento_id',p_event)))
    and (d->>'event_id'=p_event::text or d->>'evento_id'=p_event::text)
$$;
revoke all on function public.paid_visit_items(uuid) from public,anon,authenticated;

create function public.keep_paid_calendar_visit()
returns trigger language plpgsql security definer set search_path='' as $$
begin
  if tg_op='UPDATE' and
    (to_jsonb(new)-array['updated_at','updated_by','change_reason']) =
    (to_jsonb(old)-array['updated_at','updated_by','change_reason']) then return new; end if;
  if exists(select from public.paid_visit_items(old.id)) then
    raise exception 'La visita ya tiene un pago registrado. Conserva el original y registra una corrección en la cuenta pagada.';
  end if;
  if tg_op='DELETE' then return old; end if;
  return new;
end $$;
revoke all on function public.keep_paid_calendar_visit() from public,anon,authenticated;
-- Antes de que la sincronización modifique el proyecto técnico.
create trigger aa_calendar_paid_visit before update or delete on public.calendar_events
for each row execute function public.keep_paid_calendar_visit();

create function public.keep_paid_technical_work()
returns trigger language plpgsql security definer set search_path='' as $$
declare
  link record;
  before_item jsonb;
  after_item jsonb;
begin
  if tg_op='UPDATE' and old.id=new.id and
    old.payload->'assignments' is not distinct from new.payload->'assignments' and
    old.payload->'executions' is not distinct from new.payload->'executions' and
    old.payload#>'{core,quoteReference}' is not distinct from new.payload#>'{core,quoteReference}'
  then return new; end if;
  for link in
    select e.technical_assignment_id::text assignment, d.item->>'technical_execution_id' execution
    from public.calendar_events e cross join lateral public.paid_visit_items(e.id) d
    where e.technical_workspace_id=old.id
  loop
    if tg_op='DELETE' or old.id<>new.id or
       old.payload#>'{core,quoteReference}' is distinct from new.payload#>'{core,quoteReference}' then
      raise exception 'Conserva el proyecto y la cotización de la visita pagada.';
    end if;
    select jsonb_agg(a) into before_item from jsonb_array_elements(old.payload->'assignments') a where a->>'id'=link.assignment;
    select jsonb_agg(a) into after_item from jsonb_array_elements(new.payload->'assignments') a where a->>'id'=link.assignment;
    if before_item is distinct from after_item then
      raise exception 'La asignación técnica ya está pagada. Crea otra asignación para el trabajo adicional.';
    end if;
    select jsonb_agg(x) into before_item from jsonb_array_elements(old.payload->'executions') x where x->>'id'=link.execution;
    select jsonb_agg(x) into after_item from jsonb_array_elements(new.payload->'executions') x where x->>'id'=link.execution;
    if before_item is distinct from after_item then
      raise exception 'Conserva las horas y la ejecución técnica ya pagadas.';
    end if;
  end loop;
  if tg_op='DELETE' then return old; end if;
  return new;
end $$;
revoke all on function public.keep_paid_technical_work() from public,anon,authenticated;
create trigger aa_paid_technical_work before update or delete on public.technical_workspaces
for each row execute function public.keep_paid_technical_work();

-- No se permite sustituir la cuenta o su detalle al cambiar de estado.
create function public.keep_payment_basis()
returns trigger language plpgsql security definer set search_path='' as $$
declare
  item jsonb;
  ev public.calendar_events;
  worker uuid;
begin
  if old.estado in ('APROBADA','PAGADA') and new.estado in ('APROBADA','PAGADA') and
    row(new.banco_nombre,new.numero_cuenta,new.tipo_cuenta,new.titular_cuenta,new.documento_titular)
    is distinct from row(old.banco_nombre,old.numero_cuenta,old.tipo_cuenta,old.titular_cuenta,old.documento_titular) then
    raise exception 'No cambies los datos bancarios de una cuenta aprobada o pagada.';
  end if;
  if old.estado='APROBADA' and new.estado in ('APROBADA','PAGADA') then
    if row(new.id,new.numero_consecutivo,new.facilitador_id,new.assigned_worker_id,new.periodo_mes_anio,
           new.total_horas,new.total_honorarios,new.total_viaticos,new.total_liquidado,new.detalles_actividades)
       is distinct from row(old.id,old.numero_consecutivo,old.facilitador_id,old.assigned_worker_id,old.periodo_mes_anio,
           old.total_horas,old.total_honorarios,old.total_viaticos,old.total_liquidado,old.detalles_actividades) then
      raise exception 'No cambies el titular, los valores ni las visitas al registrar el pago.';
    end if;
    if new.estado<>'PAGADA' then return new; end if;
    worker:=new.assigned_worker_id;
    for item in select value from jsonb_array_elements(new.detalles_actividades) order by coalesce(value->>'event_id',value->>'evento_id')
    loop
      if nullif(item->>'event_id','') is not null and nullif(item->>'evento_id','') is not null
        and item->>'event_id'<>item->>'evento_id' then
        raise exception 'La cuenta contiene dos referencias distintas para la misma visita.';
      end if;
      if coalesce(nullif(item->>'event_id',''),nullif(item->>'evento_id','')) is not null
        and coalesce(nullif(item->>'event_id',''),nullif(item->>'evento_id',''))::uuid::text
          <>coalesce(nullif(item->>'event_id',''),nullif(item->>'evento_id','')) then
        raise exception 'Revisa el formato de la referencia de la visita.';
      end if;
      select * into ev from public.calendar_events where id=coalesce(nullif(item->>'event_id',''),nullif(item->>'evento_id',''))::uuid for share;
      if not found then continue; end if;
      if worker is not null and not (coalesce(ev.assigned_worker_id=worker,false)
        or coalesce(worker=any(ev.co_workers),false)
        or exists(select from public.field_plans where event_id=ev.id and worker_id=worker and invalidated_at is null)
        or exists(select from public.facilitadores where id=ev.facilitador_id and user_id=worker and ev.assigned_worker_id is null))
      then raise exception 'La persona asignada cambió. Revisa la cuenta antes de pagar.'; end if;
      perform 1 from public.field_plans where event_id=ev.id and worker_id=worker for share;
      perform 1 from public.field_visits where event_id=ev.id and worker_id=worker for share;
      perform 1 from public.transport_requests where event_id=ev.id and worker_id=worker for share;
      if ev.technical_workspace_id is not null then
        perform 1 from public.technical_workspaces where id=ev.technical_workspace_id for share;
        if not found then raise exception 'Revisa el proyecto técnico antes de pagar.'; end if;
      end if;
    end loop;
  end if;
  return new;
end $$;
revoke all on function public.keep_payment_basis() from public,anon,authenticated;
create trigger keep_payment_basis before update on public.cuentas_cobro_facilitadores
for each row execute function public.keep_payment_basis();

create function public.keep_paid_field_data()
returns trigger language plpgsql security definer set search_path='' as $$
begin
  if tg_op='UPDATE' and (to_jsonb(new)-'acknowledged_at')=(to_jsonb(old)-'acknowledged_at') then return new; end if;
  if tg_op<>'INSERT' and exists(select from public.paid_visit_items(old.event_id) where paid_worker=old.worker_id) then
    raise exception 'Conserva el plan, informe y transporte de la persona que ya recibió el pago.';
  end if;
  if tg_op<>'DELETE' and exists(select from public.paid_visit_items(new.event_id) where paid_worker=new.worker_id) then
    raise exception 'La visita ya fue pagada a esta persona. Registra una corrección en la cuenta.';
  end if;
  if tg_op='DELETE' then return old; end if;
  return new;
end $$;
revoke all on function public.keep_paid_field_data() from public,anon,authenticated;
create trigger keep_paid_plan before insert or update or delete on public.field_plans for each row execute function public.keep_paid_field_data();
create trigger keep_paid_report before insert or update or delete on public.field_visits for each row execute function public.keep_paid_field_data();
create trigger keep_paid_transport before insert or update or delete on public.transport_requests for each row execute function public.keep_paid_field_data();

-- Correcciones de solo adición. No cambian el pago ni sustituyen soportes.
create table public.paid_claim_corrections (
  id uuid primary key,
  claim_id text not null references public.cuentas_cobro_facilitadores(id),
  actor uuid not null,
  author text not null,
  reason text not null check (length(btrim(reason)) between 5 and 1500),
  created_at timestamptz not null default now()
);
create index paid_claim_corrections_history on public.paid_claim_corrections(claim_id,created_at);
alter table public.paid_claim_corrections enable row level security;
revoke all on public.paid_claim_corrections from public,anon,authenticated;

create function public.paid_claim_history(p_claim text,p_request uuid default null,p_reason text default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  uid uuid:=auth.uid();
  label text;
begin
  if uid is null or coalesce(public.current_app_role(),'') not in ('admin_operaciones','gerencia_general') then
    raise exception 'Solo Operaciones y Dirección pueden revisar correcciones de pago.';
  end if;
  perform 1 from public.cuentas_cobro_facilitadores where id=p_claim and estado='PAGADA' for share;
  if not found then raise exception 'Selecciona una cuenta pagada.'; end if;
  if p_request is not null or p_reason is not null then
    p_reason:=btrim(p_reason,E' \t\n\r');
    if p_request is null or coalesce(length(p_reason),0) not between 5 and 1500 then
      raise exception 'Explica el motivo de la corrección entre 5 y 1500 caracteres.';
    end if;
    select coalesce(nullif(btrim(display_name),''),uid::text) into label from public.app_user_access where user_id=uid and active;
    insert into public.paid_claim_corrections(id,claim_id,actor,author,reason)
    values(p_request,p_claim,uid,label,p_reason) on conflict(id) do nothing;
    if not found and not exists(select from public.paid_claim_corrections where id=p_request and claim_id=p_claim and actor=uid and reason=p_reason) then
      raise exception 'La solicitud ya se registró con otros datos. Actualiza el historial.';
    end if;
  end if;
  return (select coalesce(jsonb_agg(jsonb_build_object('id',id,'author',author,'reason',reason,'date',created_at)
    order by created_at desc,id),'[]'::jsonb) from public.paid_claim_corrections where claim_id=p_claim);
end $$;
revoke all on function public.paid_claim_history(text,uuid,text) from public,anon;
grant execute on function public.paid_claim_history(text,uuid,text) to authenticated;

