-- Only return counts. Opening a document still requires the existing per-order permissions.
create function public.order_progress(p_ids uuid[]) returns table(
  receipt uuid, people bigint, minutes bigint, unscheduled bigint, declined bigint,
  required bigint, approved bigint, corrections bigint, reviewing bigint, closed bigint, assignments bigint
) language sql stable security definer set search_path='' as $$
with receipts as materialized (
  select r.id,r.destination,r.order_id,r.project_id
  from public.arl_intake r
  where auth.uid() is not null and not r.needs_review and r.id=any(p_ids[1:250])
    and (public.current_app_role() in ('gerencia_general','admin_operaciones')
      or (public.current_app_role()='tecnica_higiene' and r.destination='technical')
      or (public.current_app_role()='ludica_vivencial' and r.destination='ludic'))
), members as (
  select r.id,e.id ev,u.worker,p.minutes::bigint mins
  from receipts r join public.ludic_order_details d on d.intake_id=r.id
  join public.calendar_events e on e.id=d.event_id and e.status<>'cancelled'
  cross join lateral (select distinct worker from unnest(array_append(e.co_workers,e.assigned_worker_id)) worker where worker is not null) u
  left join public.field_plans p on p.event_id=e.id and p.worker_id=u.worker and p.invalidated_at is null
  where r.destination='ludic'
  union all
  select r.id,e.id,(m->>'userId')::uuid,round((m->>'hours')::numeric*60)::bigint
  from receipts r join public.technical_workspaces w on w.id=r.project_id
  cross join lateral jsonb_array_elements(w.payload->'activities') a
  cross join lateral jsonb_array_elements(w.payload->'assignments') m
  left join public.calendar_events e on e.technical_workspace_id=w.id and e.technical_assignment_id::text=m->>'id'
  where r.destination='technical' and a->>'orderId'=r.order_id::text and m->>'activityId'=a->>'id'
    and m->>'status'='planned' and nullif(m->>'userId','') is not null and e.status is distinct from 'cancelled'
), active as materialized (
  select *,ev is not null and public.assignment_declined(ev,worker) rejected from members
), counts as (
  select id,count(distinct worker) filter(where not rejected) n,
    sum(mins) filter(where not rejected) mins,count(*) filter(where ev is null) later,
    count(*) filter(where rejected) rejected,count(*) filter(where not rejected) assigned
  from active group by id
), files as (
  select id,count(*) total,count(*) filter(where file->>'status'='approved') ok,
    count(*) filter(where file->>'status'='returned') fixes,count(*) filter(where file->>'status'='sent') waiting,
    count(*) filter(where file->>'closed'='true') done
  from active cross join lateral jsonb_array_elements(public.assignment_list(ev,worker)) file
  where ev is not null and not rejected group by id
)
select r.id,coalesce(c.n,0),coalesce(c.mins,0)::bigint,coalesce(c.later,0),coalesce(c.rejected,0),
  coalesce(f.total,0),coalesce(f.ok,0),coalesce(f.fixes,0),coalesce(f.waiting,0),coalesce(f.done,0),coalesce(c.assigned,0)
from receipts r left join counts c on c.id=r.id left join files f on f.id=r.id
$$;
revoke all on function public.order_progress(uuid[]) from public,anon;
grant execute on function public.order_progress(uuid[]) to authenticated;
