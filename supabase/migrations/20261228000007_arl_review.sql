alter table public.arl_intake
  add column details jsonb not null default '{}' check(jsonb_typeof(details)='object' and octet_length(details::text)<=20000),
  add column reviewed_at timestamptz,
  add column reviewed_by uuid;
-- Los registros anteriores mantienen el flujo previo, sin atribuirles una revisión ficticia.
alter table public.arl_intake add column needs_review boolean not null default false;
alter table public.arl_intake alter column needs_review set default true;
alter table public.arl_intake add constraint review_before_work check(
  not needs_review or (project_id is null and event_id is null and order_id is null));
alter table public.arl_intake add constraint require_pact check(
  lower(btrim(issuer)) not in ('seguros bolívar','seguros bolivar') or length(btrim(coalesce(details->>'pact','')))>0
) not valid;
drop index public.arl_intake_unique;
create unique index arl_intake_unique on public.arl_intake(
  lower(btrim(issuer)), lower(btrim(reference)), (case when lower(btrim(issuer))='seguros bolívar' then lower(btrim(coalesce(details->>'pact',''))) else '' end)
);
grant insert(details) on public.arl_intake to authenticated;
grant update(destination,issuer,reference,company,nit,service,instructions,delivery,address,contact,starts,ends,at_time,minutes,budget,transport,details,needs_review)
on public.arl_intake to authenticated;
create policy supervise_order on public.arl_intake for update to authenticated using (
  needs_review and received_by<>auth.uid() and (
    public.current_app_role() in ('gerencia_general','admin_operaciones')
    or (public.current_app_role()='tecnica_higiene' and destination='technical')
    or (public.current_app_role()='ludica_vivencial' and destination='ludic'))
) with check (
  not needs_review and reviewed_by=auth.uid() and (
    public.current_app_role() in ('gerencia_general','admin_operaciones')
    or (public.current_app_role()='tecnica_higiene' and destination='technical')
    or (public.current_app_role()='ludica_vivencial' and destination='ludic'))
);
create function public.stamp_arl_review() returns trigger language plpgsql set search_path='' as $$
begin
  if old.needs_review and not new.needs_review then
    if auth.uid() is null or auth.uid()=old.received_by then raise exception 'La orden requiere revisión por otra persona.'; end if;
    new.reviewed_at:=now();
    new.reviewed_by:=auth.uid();
  end if;
  return new;
end $$;
revoke all on function public.stamp_arl_review() from public,anon,authenticated;
create trigger stamp_arl_review before update of needs_review on public.arl_intake for each row execute function public.stamp_arl_review();
