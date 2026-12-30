BEGIN;
-- Las órdenes antiguas sin destino se corrigen al guardar, sin adivinar la línea.
alter table public.arl_intake
  add column edit_version integer not null default 0,
  add constraint arl_destination_required check (destination is not null and destination in ('technical','ludic')) not valid;

create policy edit_own_pending_order on public.arl_intake for update to authenticated
using (needs_review and received_by=auth.uid() and
  public.current_app_role() in ('gerencia_general','admin_operaciones','ludica_vivencial','tecnica_higiene'))
with check (needs_review and received_by=auth.uid() and reviewed_by is null and reviewed_at is null and
  public.current_app_role() in ('gerencia_general','admin_operaciones','ludica_vivencial','tecnica_higiene'));

create function public.guard_arl_intake_edit() returns trigger
language plpgsql set search_path='' as $$
begin
  if new.destination is null or new.destination not in ('technical','ludic') then
    raise exception 'Elige Lúdica o Técnica antes de guardar la orden.';
  end if;
  if tg_op='UPDATE' and old.needs_review then
    if old.details->'original' is distinct from new.details->'original'
       or old.details->'sourceText' is distinct from new.details->'sourceText' then
      raise exception 'Conserva el original recibido al editar la orden.';
    end if;
    new.edit_version:=old.edit_version+1;
  end if;
  return new;
end $$;
revoke all on function public.guard_arl_intake_edit() from public,anon,authenticated;
create trigger guard_arl_intake_edit before insert or update on public.arl_intake
 for each row execute function public.guard_arl_intake_edit();
COMMIT;
