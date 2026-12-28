create or replace function public.my_visit_brief(p_event uuid) returns jsonb
language plpgsql stable security definer set search_path=public,pg_temp as $$
declare
 e public.calendar_events; u uuid:=auth.uid(); plan public.field_plans; assignment jsonb; activity jsonb; card jsonb; risk_note text; session_delivery text;
begin
 if u is null or public.current_app_role() is null then raise exception 'Cuenta inactiva'; end if;
 select * into e from public.calendar_events where id=p_event and status::text not in ('cancelled','canceled')
   and (assigned_worker_id=u or u=any(co_workers))
   and exists(select 1 from public.facilitadores where user_id=u and activo);
 if not found then raise exception 'La visita ya no está asignada a tu cuenta';end if;
 card:=public.operation_card('event',p_event);
 if e.technical_workspace_id is not null then
   select a,v into activity,assignment from public.technical_workspaces w
   cross join lateral jsonb_array_elements(w.payload->'activities') a
   cross join lateral jsonb_array_elements(w.payload->'assignments') v
   where w.id=e.technical_workspace_id and a->>'id'=e.technical_activity_id::text
     and v->>'activityId'=a->>'id' and v->>'id'=e.technical_assignment_id::text
     and v->>'userId'=u::text and v->>'status'<>'cancelled';
 end if;
 -- Send only approved field instructions, never the full intake or custom fields.
 if e.technical_workspace_id is not null then
   select nullif(btrim(i.details->>'riskNotes'),'') into risk_note
     from public.arl_intake i where i.project_id=e.technical_workspace_id
       and i.order_id::text=activity->>'orderId' and i.destination='technical' and not i.needs_review;
 else
   select nullif(btrim(i.details->>'riskNotes'),''), nullif(btrim(d.deliverable),'')
     into risk_note,session_delivery from public.ludic_order_details d
     left join public.arl_intake i on i.id=d.intake_id and not i.needs_review and i.destination='ludic'
     where d.event_id=e.id;
 end if;
 select * into plan from public.field_plans where worker_id=u and event_id=e.id and invalidated_at is null;
 return jsonb_build_object('activity',card->'activity','received',card->'received',
   'body',(card->'body')-array['admin','reserve','profit','vat','retention','travel','value','suggested'],
   'line',case when e.technical_workspace_id is not null then 'Técnica' when e.category::text in ('ludica_arl','pausa_activa') then 'Lúdica' else 'Agenda' end,
   'title',e.title,'start',to_char(e.start_time at time zone 'America/Bogota','DD/MM/YYYY HH24:MI'),
   'address',e.location_address,'task',nullif(concat_ws(E'\n',coalesce(nullif(plan.instructions,''),nullif(assignment->>'notes',''),activity->>'description'),
      'Riesgos de la orden · '||risk_note),''),
   'minutes',coalesce(plan.minutes,round((assignment->>'hours')::numeric*60)),
   'deliverables',coalesce(nullif(activity->>'deliverables',''),session_delivery),'activityDue',nullif(assignment->>'documentDueDate',''));
end $$;
revoke all on function public.my_visit_brief(uuid) from public,anon;
grant execute on function public.my_visit_brief(uuid) to authenticated;

