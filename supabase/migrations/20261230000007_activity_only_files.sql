-- Keep inherited requirements only for activities already linked to the calendar.
-- Explicit activity overrides still take precedence, including an empty checklist.
create table public.legacy_activity_files (
  activity uuid not null,
  origin text not null,
  titles text[] not null,
  primary key(activity,origin)
);
alter table public.legacy_activity_files enable row level security;
revoke all on public.legacy_activity_files from public, anon, authenticated;
insert into public.legacy_activity_files(activity,origin,titles)
select distinct coalesce(e.technical_activity_id,e.id),c.k,public.assignment_checklist(c.k)
from public.calendar_events e
join public.order_cards c on c.k=public.assignment_key(e.id)
where nullif(btrim(c.body->>'requiredFiles'),'') is not null and c.k<>'defaults';

create or replace function public.activity_files(ev uuid) returns text[]
language sql stable security definer set search_path='' as $$
 with ctx as (select public.assignment_key(ev) k,e.technical_activity_id a,e.technical_workspace_id w
   from public.calendar_events e where e.id=ev)
 select coalesce((select r.titles from ctx join public.activity_requirements r on r.activity=coalesce(ctx.a,ev) and r.origin=ctx.k),
 array(select distinct btrim(t) from (
   select unnest(legacy.titles) t from ctx join public.legacy_activity_files legacy
     on legacy.activity=coalesce(ctx.a,ev) and legacy.origin=ctx.k
   union all
   select regexp_split_to_table(a.item->>'requiredFiles',E'\n') from ctx join public.technical_workspaces w on w.id=ctx.w
   cross join lateral jsonb_array_elements(w.payload->'activities') a(item)
   where a.item->>'id'=ctx.a::text
   union all
   select regexp_split_to_table(d.required_files,E'\n') from public.ludic_order_details d where d.event_id=ev
 ) files where btrim(t)<>'' order by 1))
$$;
revoke all on function public.activity_files(uuid) from public,anon,authenticated;
