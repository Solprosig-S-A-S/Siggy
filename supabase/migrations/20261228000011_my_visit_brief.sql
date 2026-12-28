create or replace function public.order_arrival() returns trigger language plpgsql security definer set search_path=public,pg_temp as $$
begin
 if tg_table_name='technical_workspaces' then
   insert into public.order_arrivals(k) select 'technical:'||new.id||':'||(o->>'id') from jsonb_array_elements(new.payload->'orders') o where o->>'id' is not null on conflict do nothing;
 else
   if tg_op='INSERT' then insert into public.order_arrivals(k) values ('event:'||new.id) on conflict do nothing;end if;
   if new.status::text is distinct from 'cancelled' then
     insert into public.notificaciones_facilitador(id,facilitador_id,user_id,tipo,titulo,mensaje,leida,creado_en)
     select 'assignment:'||new.id::text||':'||gen_random_uuid()::text,f.id::text,f.user_id,'INFO','Nueva actividad asignada',
       left(new.title,150)||' · '||to_char(new.start_time at time zone 'America/Bogota','DD/MM/YYYY HH24:MI')||' · Revisa tu agenda y los documentos solicitados.',false,now()
     from public.facilitadores f where f.activo and f.user_id=any(array_append(coalesce(new.co_workers,'{}'),new.assigned_worker_id))
       and (tg_op='INSERT' or old.status::text='cancelled' or not coalesce(f.user_id=any(array_append(coalesce(old.co_workers,'{}'),old.assigned_worker_id)),false));
   end if;
 end if;
 return new;
end $$;

create function public.my_visit_brief(p_event uuid) returns jsonb
language plpgsql stable security definer set search_path=public,pg_temp as $$
declare
 e public.calendar_events; u uuid:=auth.uid(); plan public.field_plans; assignment jsonb; activity jsonb; card jsonb;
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
 select * into plan from public.field_plans where worker_id=u and event_id=e.id and invalidated_at is null;
 return jsonb_build_object('activity',card->'activity','received',card->'received',
   'body',(card->'body')-array['admin','reserve','profit','vat','retention','travel','value','suggested'],
   'line',case when e.technical_workspace_id is not null then 'Técnica' when e.category::text in ('ludica_arl','pausa_activa') then 'Lúdica' else 'Agenda' end,
   'title',e.title,'start',to_char(e.start_time at time zone 'America/Bogota','DD/MM/YYYY HH24:MI'),
   'address',e.location_address,'task',coalesce(nullif(plan.instructions,''),nullif(assignment->>'notes',''),activity->>'description'),
   'minutes',coalesce(plan.minutes,round((assignment->>'hours')::numeric*60)),
   'deliverables',activity->>'deliverables','activityDue',nullif(assignment->>'documentDueDate',''));
end $$;
revoke all on function public.my_visit_brief(uuid) from public,anon;
grant execute on function public.my_visit_brief(uuid) to authenticated;
