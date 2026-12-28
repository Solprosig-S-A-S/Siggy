-- El visto bueno técnico reconoce horas, pero no cierra la visita de campo.
create or replace function public.require_visit_completion_for_payment()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare
  link record;
  visit public.calendar_events%rowtype;
begin
  if new.detalles_actividades is distinct from old.detalles_actividades then
    raise exception 'Conserva las actividades aprobadas al registrar el pago.';
  end if;
  for link in
    select distinct coalesce(nullif(item->>'event_id',''), nullif(item->>'evento_id','')) as id,
      coalesce(item->>'technical_execution_id',item->>'technical_assignment_id',item->>'technical_workspace_id') is not null as technical
    from jsonb_array_elements(new.detalles_actividades) item
    order by 1
  loop
    -- Las partidas manuales sin vínculo de agenda no representan visitas.
    if link.id is null and not link.technical then continue; end if;
    select * into visit from public.calendar_events where id=link.id::uuid for share;
    if not found or (link.technical and visit.technical_workspace_id is null) then
      raise exception 'Revisa la visita vinculada a la cuenta antes de pagar.';
    end if;
    if visit.status <> 'completed' then
      raise exception 'Pago bloqueado. Revisa la agenda y completa todas las visitas de esta cuenta antes de pagar.';
    end if;
  end loop;
  return new;
end;
$$;
revoke all on function public.require_visit_completion_for_payment() from public, anon, authenticated;
create trigger require_visit_completion_for_payment
before update on public.cuentas_cobro_facilitadores
for each row when (new.estado='PAGADA' and old.estado is distinct from new.estado)
execute function public.require_visit_completion_for_payment();
