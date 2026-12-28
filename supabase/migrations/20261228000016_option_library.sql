alter table public.personal_options drop constraint personal_options_catalog_check;
alter table public.personal_options add constraint personal_options_catalog_check check(catalog in ('topic','company-kind','service-type','service-modality','activity-ludic','activity-technical','specialty','municipality','supplier','expense-category','expense-concept','budget-category','group','level','shift','stock-category','stock-unit','equipment-model','inventory-location','insurer-format','agreement','resource','bank','equipment-name'));
create table public.option_library(
 scope text not null,
 catalog text not null check(catalog in ('topic','company-kind','service-type','service-modality','activity-ludic','activity-technical','specialty','municipality','supplier','expense-category','expense-concept','budget-category','group','level','shift','stock-category','stock-unit','equipment-model','inventory-location','insurer-format','agreement','resource','bank','equipment-name')),
 label text not null check(length(label) between 1 and 200 and label=btrim(label)),
 normalized text generated always as (lower(label)) stored,
 visible boolean not null,
 primary key(scope,catalog,normalized)
);
alter table public.option_library enable row level security;
revoke all on public.option_library from public,anon,authenticated;
grant select,insert on public.option_library to authenticated;
grant update(scope,catalog,label,visible) on public.option_library to authenticated;
create policy own_options on public.option_library for all to authenticated
using (scope=auth.uid()::text||':'||public.current_app_role())
with check(scope=auth.uid()::text||':'||public.current_app_role());
create policy team_options_read on public.option_library for select to authenticated
using (scope='team' and public.current_app_role() is not null);
create policy team_options_add on public.option_library for insert to authenticated
with check(scope='team' and public.current_app_role() in ('gerencia_general','admin_operaciones','tecnica_higiene','ludica_vivencial'));
create policy team_options_edit on public.option_library for update to authenticated
using(scope='team' and public.current_app_role() in ('gerencia_general','admin_operaciones','tecnica_higiene','ludica_vivencial'))
with check(scope='team' and public.current_app_role() in ('gerencia_general','admin_operaciones','tecnica_higiene','ludica_vivencial'));
create function public.fix_option_scope() returns trigger language plpgsql set search_path='' as $$
begin
 if (old.scope,old.catalog,lower(old.label)) is distinct from (new.scope,new.catalog,lower(new.label)) then raise exception 'Conserva el origen de la opción.';end if;
 return new;
end $$;
revoke all on function public.fix_option_scope() from public,anon,authenticated;
create trigger fix_option_scope before update on public.option_library for each row execute function public.fix_option_scope();
