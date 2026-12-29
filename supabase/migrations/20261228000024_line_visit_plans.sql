-- Keep the existing budget, locking, notification and assignment lifecycle checks.
create function public.can_plan_visit(p_event uuid) returns boolean
language sql stable security definer set search_path='' as $$
 select exists (
   select 1 from public.calendar_events e
   where e.id=p_event and e.technical_workspace_id is null
     and e.status::text not in ('cancelled','canceled')
     and case public.current_app_role()::text
       when 'gerencia_general' then true
       when 'admin_operaciones' then true
       when 'ludica_vivencial' then e.category::text in ('ludica_arl','pausa_activa')
       when 'tecnica_higiene' then e.category::text in ('capacitacion','inspeccion','auditoria','reunion_coordinacion','despacho')
       else false end
 )
$$;
revoke all on function public.can_plan_visit(uuid) from public,anon,authenticated;

do $migration$
declare patch record; src text;
begin
 for patch in select * from (values
 ('public.field_plan(text,jsonb)',
  $old$coalesce(public.current_app_role()::text,'') NOT IN ('admin_operaciones','gerencia_general')$old$,
  $new$NOT public.can_plan_visit((p_data->>'event')::uuid)$new$),
 ('public.field_plan_before_budget(text,jsonb)',
  $old$manager:=actor IN ('admin_operaciones','gerencia_general');$old$,
  $new$manager:=case when p_action in ('list','publish') then public.can_plan_visit((p_data->>'event')::uuid) else false end;$new$),
 ('public.review_assignment(uuid,uuid,text,text,text)',
  $old$start_time>statement_timestamp()) then raise exception 'La actividad aún no ha comenzado.'$old$,
  $new$(end_time is null or end_time>statement_timestamp())) then raise exception 'Espera hasta la hora de finalización de la actividad.'$new$),
 ('public.operation_card(text,uuid,jsonb,integer)',
  $old$'activityId',coalesce((select ce.technical_activity_id$old$,
  $new$'endsAt',(select ce.end_time from public.calendar_events ce where ce.id=z.ev),'activityId',coalesce((select ce.technical_activity_id$new$),
 ('public.coordination_board()',
  $old$'activityId',coalesce(v.technical_activity_id,v.id)$old$,
  $new$'endsAt',v.end_time,'activityId',coalesce(v.technical_activity_id,v.id)$new$)
 ) as changes(fn,needle,replacement)
 loop
   src:=pg_get_functiondef(patch.fn::regprocedure);
   if strpos(src,patch.needle)=0 then raise exception 'Revisar definición de %',patch.fn;end if;
   src:=replace(src,patch.needle,patch.replacement);
   if patch.fn like 'public.field_plan%' then
     src:=replace(src,'Solo Operaciones y Gerencia pueden coordinar.','No puedes coordinar esta visita con tu perfil.');
   end if;
   execute src;
 end loop;
end
$migration$;
