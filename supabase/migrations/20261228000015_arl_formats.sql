create table public.arl_formats (
  name text primary key check (length(name) between 2 and 150 and name=btrim(name) and lower(name) not in ('otra arl','directa')),
  base text not null check(base in ('SURA','Colmena','Seguros Bolívar','Otra ARL')),
  mode text not null check(mode in ('pdf','text','both','manual')),
  labels text not null default '' check(length(labels)<=3000),
  active boolean not null default true,
  revision integer not null default 1 check(revision>0),
  check (name not in ('SURA','Colmena','Seguros Bolívar') or base=name)
);
create unique index arl_formats_name on public.arl_formats(lower(regexp_replace(name,'[[:space:]]+',' ','g')));
insert into public.arl_formats(name,base,mode) values ('SURA','SURA','pdf'),('Colmena','Colmena','text'),('Seguros Bolívar','Seguros Bolívar','text');
alter table public.arl_formats enable row level security;
revoke all on public.arl_formats from public, anon, authenticated;
grant select,insert on public.arl_formats to authenticated;
grant update(base,mode,labels,active,revision) on public.arl_formats to authenticated;
create policy manage_arl_formats on public.arl_formats for all to authenticated
using (public.current_app_role() in ('gerencia_general','admin_operaciones','ludica_vivencial','tecnica_higiene'))
with check (public.current_app_role() in ('gerencia_general','admin_operaciones','ludica_vivencial','tecnica_higiene'));
