-- Recepción común. La coordinación de destino conserva su flujo habitual.
create table public.arl_intake (
  id uuid primary key default gen_random_uuid(),
  project_key uuid not null unique default gen_random_uuid(),
  destination text not null check(destination in ('ludic','technical')),
  issuer text not null check(length(btrim(issuer)) between 1 and 150),
  reference text not null check(length(btrim(reference)) between 1 and 100),
  company text not null check(length(btrim(company)) between 1 and 200),
  nit text not null default '' check(length(nit)<=30),
  service text not null check(length(btrim(service)) between 1 and 180),
  instructions text not null default '' check(length(instructions)<=1000),
  delivery text not null default '' check(length(delivery)<=500),
  address text not null default '' check(length(address)<=250),
  contact text not null default '' check(length(contact)<=180),
  starts date, ends date, at_time time,
  minutes integer check(minutes between 1 and 600000),
  budget bigint check(budget between 0 and 999999999999),
  transport bigint check(transport between 0 and 999999999999),
  received_by uuid not null default auth.uid(),
  received_at timestamptz not null default now(),
  event_id uuid unique references public.calendar_events(id) on delete set null,
  project_id uuid references public.technical_workspaces(id) on delete restrict,
  order_id uuid unique,
  check(ends is null or starts is null or ends>=starts),
  check(destination='technical' or (project_id is null and order_id is null and (minutes is null or minutes<1440))),
  check(destination='ludic' or event_id is null)
);
create unique index arl_intake_unique on public.arl_intake(lower(btrim(issuer)),lower(btrim(reference)));
create index arl_intake_project on public.arl_intake(project_id) where project_id is not null;
create index arl_intake_line on public.arl_intake(destination,received_at desc);
alter table public.arl_intake enable row level security;
revoke all on public.arl_intake from public,anon,authenticated;
grant select on public.arl_intake to authenticated;
grant insert(id,destination,issuer,reference,company,nit,service,instructions,delivery,address,contact,starts,ends,at_time,minutes,budget,transport)
on public.arl_intake to authenticated;
create policy receive_order on public.arl_intake for insert to authenticated with check(
 public.current_app_role() in ('gerencia_general','admin_operaciones','ludica_vivencial','tecnica_higiene')
 and received_by=auth.uid() and not exists(select from public.calendar_events where id=arl_intake.id)
);
create policy read_orders on public.arl_intake for select to authenticated using (
 public.current_app_role() in ('gerencia_general','admin_operaciones')
 or (public.current_app_role() in ('ludica_vivencial','tecnica_higiene') and
   (received_by=auth.uid() or destination=case public.current_app_role() when 'ludica_vivencial' then 'ludic' else 'technical' end))
);

-- El mismo identificador evita dos agendas o dos órdenes por doble clic.
create function public.attach_ludic_intake() returns trigger language plpgsql security definer set search_path='' as $$
declare r public.arl_intake; ev public.calendar_events;
begin
  select * into r from public.arl_intake where id=new.event_id for update;
  if not found then return new; end if;
  select * into ev from public.calendar_events where id=new.event_id;
  if r.destination<>'ludic' or new.source<>'arl' or new.reference<>r.reference
    or ev.arl_name is distinct from r.issuer or ev.company_name_snapshot is distinct from r.company then
    raise exception 'Conserva el destino, la ARL, la empresa y la referencia de la orden recibida.';
  end if;
  if r.event_id is null then
    update public.arl_intake set event_id=new.event_id where id=r.id;
  end if;
  return new;
end $$;
revoke all on function public.attach_ludic_intake() from public,anon,authenticated;
create trigger attach_ludic_intake after insert or update on public.ludic_order_details
for each row execute function public.attach_ludic_intake();

create function public.attach_technical_intake() returns trigger language plpgsql security definer set search_path='' as $$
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
revoke all on function public.attach_technical_intake() from public,anon,authenticated;
create trigger attach_technical_intake after insert or update of payload on public.technical_workspaces
for each row execute function public.attach_technical_intake();

