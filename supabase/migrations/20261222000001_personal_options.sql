-- Personal vocabulary only. Business records and their permissions remain independent.
create table public.personal_options (
  owner_id uuid not null references auth.users(id) on delete cascade,
  profile text not null,
  catalog text not null check (catalog in (
    'topic','company-kind','service-type','expense-category','expense-concept',
    'budget-category','group','level','shift','stock-category','stock-unit',
    'equipment-model','inventory-location','insurer-format','agreement','resource','bank','equipment-name'
  )),
  label text not null check (char_length(label) between 1 and 200),
  primary key (owner_id, profile, catalog, label)
);
create unique index personal_options_folded on public.personal_options(owner_id, profile, catalog, lower(label));
alter table public.personal_options enable row level security;
revoke all on public.personal_options from public, anon, authenticated;

create function public.sync_personal_options(p_scope text, p_additions jsonb default '[]')
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := auth.uid();
  profile_name text := public.current_app_role()::text;
begin
  if actor is null or profile_name is null or p_scope is distinct from (actor::text || ':' || profile_name) then
    raise exception 'La cuenta o el perfil cambió.';
  end if;
  if jsonb_typeof(p_additions) is distinct from 'array' or pg_column_size(p_additions) > 262144 then
    raise exception 'Lote de opciones no válido.';
  end if;
  insert into public.personal_options(owner_id, profile, catalog, label)
    select actor, profile_name, item.catalog, btrim(regexp_replace(item.label, '[[:space:]]+', ' ', 'g'))
    from jsonb_to_recordset(p_additions) as item(catalog text, label text)
    on conflict do nothing;
  -- A write only acknowledges its batch. The full list is fetched once on sign-in.
  if jsonb_array_length(p_additions) > 0 then return '[]'::jsonb; end if;
  return (select coalesce(jsonb_agg(jsonb_build_object('catalog', catalog, 'label', label) order by catalog, label), '[]')
    from public.personal_options where owner_id = actor and profile = profile_name);
end $$;
revoke all on function public.sync_personal_options(text,jsonb) from public, anon;
grant execute on function public.sync_personal_options(text,jsonb) to authenticated;
