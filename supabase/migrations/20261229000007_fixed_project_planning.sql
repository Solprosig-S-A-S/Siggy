BEGIN;
-- Un servicio comercial aprobado funciona como orden de origen de su línea.
create or replace function public.require_activity_origin() returns trigger
language plpgsql security definer set search_path=public,pg_temp as $$
declare a jsonb; prior jsonb; v jsonb; previous jsonb; old_data jsonb:='{}'; parent_id text; evt public.calendar_events; quote text; fixed_project boolean;
begin
 if tg_table_name='technical_workspaces' then
   if tg_op='UPDATE' then old_data:=old.payload;end if;
   fixed_project:=coalesce(new.payload#>>'{core,kind}'='project'
     and new.payload#>>'{core,origin}'='provisional'
     and new.payload#>>'{core,quoteId}' is null,false);
   if old_data->'activities' is not distinct from new.payload->'activities'
      and old_data->'assignments' is not distinct from new.payload->'assignments'
      and old_data->'orders' is not distinct from new.payload->'orders'
      and old_data#>>'{core,kind}' is not distinct from new.payload#>>'{core,kind}'
      and old_data#>>'{core,origin}' is not distinct from new.payload#>>'{core,origin}'
      and old_data#>>'{core,quoteId}' is not distinct from new.payload#>>'{core,quoteId}' then return new;end if;
   for a in select value from jsonb_array_elements(new.payload->'activities') loop
     select x into prior from jsonb_array_elements(old_data->'activities') x where x->>'id'=a->>'id';
     parent_id:=nullif(a->>'orderId','');
     quote:=nullif(new.payload#>>'{core,quoteId}','');
     if prior is not null and (prior->>'orderId' is distinct from parent_id or
        (parent_id is null and old_data#>>'{core,quoteId}' is distinct from quote)) then
       raise exception 'La actividad debe conservar su orden de origen.';
     end if;
     if parent_id is null then
       if prior is not null and quote is null and old_data#>>'{core,kind}'='project' and not fixed_project then
         raise exception 'Conserva la modalidad de las actividades del proyecto fijo.';
       end if;
       if prior is null and not (fixed_project and coalesce(new.payload->'orders'='[]'::jsonb,false))
         and not exists(select from public.cotizaciones q where q.id::text=quote and q.linea_operativa::text='TECNICA_HIGIENE' and public.quotation_accepted(q.id)) then
         raise exception 'Selecciona una orden de Técnica antes de crear la actividad.';
       end if;
     elsif not exists(select from jsonb_array_elements(new.payload->'orders') o where o->>'id'=parent_id and (prior is not null or o->>'status'='active')) then
       raise exception 'La actividad requiere una orden activa del mismo proyecto.';
     end if;
     if a->>'parentId' is not null and not exists(select from jsonb_array_elements(new.payload->'activities') p where p->>'id'=a->>'parentId' and (p->>'orderId') is not distinct from parent_id) then
       raise exception 'La subactividad debe pertenecer a la misma orden.';
     end if;
   end loop;
   for v in select value from jsonb_array_elements(new.payload->'assignments') loop
     select x into previous from jsonb_array_elements(old_data->'assignments') x where x->>'id'=v->>'id';
     if previous is not null and previous->>'activityId' is distinct from v->>'activityId' then
       raise exception 'La asignación debe conservar su actividad.';
     end if;
     if not exists(select from jsonb_array_elements(new.payload->'activities') x
       where x->>'id'=v->>'activityId' and (fixed_project or x->>'orderId' is not null or new.payload#>>'{core,quoteId}' is not null)) then
       raise exception 'La asignación necesita una actividad vinculada a una orden.';
     end if;
   end loop;
   return new;
 end if;
 if tg_table_name='ludic_order_details' then
   if tg_op='DELETE' then
     if old.intake_id is not null and exists(select from public.calendar_events where id=old.event_id) then
       raise exception 'No puedes separar la actividad de su orden.';
     end if;
     return old;
   end if;
   if tg_op='UPDATE' and new.event_id is distinct from old.event_id then raise exception 'Conserva la actividad original.';end if;
   return new;
 end if;
 select * into evt from public.calendar_events where id=new.id;
 if not found then return null;end if;
 if tg_op='UPDATE' then
   if old.cotizacion_id is distinct from new.cotizacion_id or old.technical_assignment_id is distinct from new.technical_assignment_id or old.technical_workspace_id is distinct from new.technical_workspace_id or old.technical_activity_id is distinct from new.technical_activity_id then
     raise exception 'La visita debe conservar su orden y su actividad.';
   end if;
   if old.category::text in ('ludica_arl','pausa_activa') and new.category::text not in ('ludica_arl','pausa_activa') then
     raise exception 'No puedes convertir una actividad de Lúdica en una tarea interna.';
   end if;
   if old.category is not distinct from new.category and old.consecutivo_siggy is not distinct from new.consecutivo_siggy then return null; end if;
 end if;
 if evt.technical_workspace_id is not null or evt.category::text in ('reunion_coordinacion','despacho','mision_despacho') then return null;end if;
 if evt.category::text in ('ludica_arl','pausa_activa') then
   if exists(select from public.arl_intake i join public.ludic_order_details d on i.id=d.intake_id
       where d.event_id=evt.id and i.destination='ludic' and not i.needs_review and evt.cotizacion_id is null) then return null; end if;
   if exists(select from public.cotizaciones q where q.id=evt.cotizacion_id and q.linea_operativa::text='LUDICA_VIVENCIAL' and public.quotation_accepted(q.id)) then return null;end if;
 end if;
 raise exception 'Crea la actividad desde una orden recibida o una cotización aprobada de la línea.';
end $$;
revoke all on function public.require_activity_origin() from public,anon,authenticated;
COMMIT;
