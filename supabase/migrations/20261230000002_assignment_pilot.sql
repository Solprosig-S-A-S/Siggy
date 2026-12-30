-- Cerrar exige ejecución reconocida, además de tiempo, tarifa y entregas aprobadas.
do $$
declare src text;
begin
 src:=pg_get_functiondef('public.review_assignment(uuid,uuid,text,text,text)'::regprocedure);
 src:=replace(src,'   docs:=public.assignment_list(p_event,p_worker);',$sql$   if coalesce(public.executed_minutes(p_event,p_worker),0)<=0 then
     raise exception 'Registra la ejecución y confirma las horas realizadas antes de cerrar.';
   end if;
   docs:=public.assignment_list(p_event,p_worker);$sql$);
 if position('public.executed_minutes(p_event,p_worker)' in src)=0 then raise exception 'Versión de cierre incompatible';end if;
 execute src;
 src:=pg_get_functiondef('public.operation_card(text,uuid,jsonb,integer)'::regprocedure);
 src:=replace(src,$x$'executed',public.executed_minutes(z.ev,z.person)$x$,$sql$'executed',public.executed_minutes(z.ev,z.person),
 'travelEstimate',(select case when ce.technical_workspace_id is null then fp.travel_estimate
   else (select case when jsonb_typeof(a->'travelEstimate')='number' and (a->>'travelEstimate')::numeric between 0 and 1000000000000 then (a->>'travelEstimate')::numeric end
     from public.technical_workspaces w cross join lateral jsonb_array_elements(w.payload->'assignments') a
     where w.id=ce.technical_workspace_id and a->>'id'=ce.technical_assignment_id::text and a->>'userId'=z.person::text)
   end from public.calendar_events ce left join public.field_plans fp on fp.event_id=ce.id and fp.worker_id=z.person and fp.invalidated_at is null where ce.id=z.ev)$sql$);
 if position('''travelEstimate''' in src)=0 then raise exception 'Versión de ficha incompatible';end if;
 execute src;
end $$;

-- Una sola transacción. Cada RPC conserva los permisos y validaciones de la sesión.
create function public.schedule_ludic_team(p_event jsonb,p_details jsonb,p_quote text,p_team jsonb)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare saved jsonb; ev uuid; member jsonb; current_plan jsonb; params jsonb; result jsonb;
begin
 if auth.uid() is null or jsonb_typeof(p_team) is distinct from 'array' or jsonb_array_length(p_team)=0
    or jsonb_array_length(p_team)<>(select count(distinct v->>'worker') from jsonb_array_elements(p_team) v)
 then raise exception 'Revisa el equipo de la visita.';end if;
 if nullif(p_quote,'') is not null then
   saved:=public.schedule_calendar_request(p_event,p_quote);
 else
   saved:=public.save_ludic_order(p_event,p_details,null);
 end if;
 ev:=(saved->>'id')::uuid;
 if ev is null or ev is distinct from (p_event->>'id')::uuid then raise exception 'La visita ya cambió. Actualiza la agenda.';end if;
 for member in select value from jsonb_array_elements(p_team) order by value->>'worker' loop
   current_plan:=public.field_plan('list',jsonb_build_object('event',ev));
   params:=jsonb_build_object('event',ev,'worker',member->>'worker','revision',0,'report_revision',null,
     'version',current_plan->'version','instructions',member->>'instructions','minutes',member->'minutes',
     'hourly_rate',member->'hourly_rate','travel_estimate',member->'travel_estimate');
   if nullif(current_plan->'budget','null'::jsonb) is not null then params:=params||jsonb_build_object('budget',current_plan->'budget');end if;
   result:=public.field_plan('publish',params);
   if result->>'revision' is null then raise exception 'No se confirmó la publicación del plan individual.';end if;
 end loop;
 return saved;
end $$;
revoke all on function public.schedule_ludic_team(jsonb,jsonb,text,jsonb) from public,anon;
grant execute on function public.schedule_ludic_team(jsonb,jsonb,text,jsonb) to authenticated;
