BEGIN;
-- El responsable de la línea puede confirmar una orden propia para pasarla a planificación.
alter policy supervise_order on public.arl_intake using (
  needs_review and (
    public.current_app_role() in ('gerencia_general','admin_operaciones')
    or (public.current_app_role()='tecnica_higiene' and destination='technical')
    or (public.current_app_role()='ludica_vivencial' and destination='ludic'))
);
create or replace function public.stamp_arl_review() returns trigger language plpgsql set search_path='' as $$
begin
  if old.needs_review and not new.needs_review then
    if auth.uid() is null or not coalesce(
      public.current_app_role() in ('gerencia_general','admin_operaciones') or
      (public.current_app_role()='tecnica_higiene' and old.destination='technical' and new.destination='technical') or
      (public.current_app_role()='ludica_vivencial' and old.destination='ludic' and new.destination='ludic'),false)
    then raise exception 'La confirmación corresponde a la línea de destino.'; end if;
    new.reviewed_at:=now();
    new.reviewed_by:=auth.uid();
  end if;
  return new;
end $$;
create table public.technical_intake_activities(
  intake_id uuid primary key references public.arl_intake(id) on delete cascade,
  revision integer not null,
  items jsonb not null,
  updated_at timestamptz not null default now(),
  updated_by uuid not null
);
alter table public.technical_intake_activities enable row level security;
revoke all on public.technical_intake_activities from public,anon,authenticated;
grant select on public.technical_intake_activities to authenticated;
create policy read_technical_intake_activities on public.technical_intake_activities for select to authenticated
using(public.current_app_role() in ('gerencia_general','admin_operaciones','tecnica_higiene')
  and exists(select from public.arl_intake r where r.id=intake_id and r.destination='technical'));

create function public.save_technical_intake_activities(p_id uuid,p_version int,p_revision int,p_items jsonb)
returns integer language plpgsql security definer set search_path='' as $$
declare
  r public.arl_intake;
  item jsonb;
  total int:=0;
  rev int;
begin
  if auth.uid() is null or coalesce(public.current_app_role(),'') not in ('gerencia_general','admin_operaciones','tecnica_higiene') then
    raise exception 'No tienes acceso a la planificación técnica.';
  end if;
  select * into r from public.arl_intake where id=p_id and destination='technical' for update;
  if not found or r.order_id is not null or r.edit_version is distinct from p_version then
    raise exception 'La orden cambió. Actualiza la bandeja y revisa el servicio vinculado.';
  end if;
  select revision into rev from public.technical_intake_activities where intake_id=p_id;
  if coalesce(rev,0) is distinct from p_revision then raise exception 'Otra persona modificó el plan. Vuelve a abrirlo para ver los cambios.';end if;
  if jsonb_typeof(p_items) is distinct from 'array' or octet_length(p_items::text)>200000 then raise exception 'Revisa el tamaño del plan.';end if;
  for item in select value from jsonb_array_elements(p_items) loop
    if jsonb_typeof(item) is distinct from 'object' or item-array['id','title','minutes','description']<>'{}'::jsonb
       or coalesce(item->>'id','') !~ '^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$'
       or jsonb_typeof(item->'title') is distinct from 'string' or length(btrim(item->>'title')) not between 1 and 180
       or jsonb_typeof(item->'description') is distinct from 'string' or length(item->>'description')>1000
       or jsonb_typeof(item->'minutes') is distinct from 'number' or item->>'minutes' !~ '^[1-9][0-9]{0,5}$'
    then raise exception 'Revisa los nombres y las horas de cada actividad.';end if;
    total:=total+(item->>'minutes')::int;
  end loop;
  if total>coalesce(r.minutes,600000) then raise exception 'Las actividades superan las horas de la orden.';end if;
  if (select count(distinct x->>'id') from jsonb_array_elements(p_items) x)<>jsonb_array_length(p_items) then raise exception 'Actividad repetida.';end if;
  insert into public.technical_intake_activities(intake_id,revision,items,updated_by)
  values(p_id,p_revision+1,p_items,auth.uid()) on conflict(intake_id) do update
    set revision=excluded.revision,items=excluded.items,updated_by=excluded.updated_by,updated_at=now();
  return p_revision+1;
end $$;
revoke all on function public.save_technical_intake_activities(uuid,int,int,jsonb) from public,anon;
grant execute on function public.save_technical_intake_activities(uuid,int,int,jsonb) to authenticated;
COMMIT;
