BEGIN;
-- Invalidated travel reports cannot erase hours already recognized by the technical project.
-- The expense projection joins only current reports.
CREATE OR REPLACE FUNCTION public.work_items_before_field_visits(p_period text, p_facilitator uuid, p_claim_id text)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE base jsonb; person uuid; worker uuid; result jsonb;
BEGIN
 base:=public.work_items_before_individual_plans(p_period,p_facilitator,p_claim_id);
 SELECT f.id,f.user_id INTO person,worker FROM public.facilitadores f WHERE f.activo
   AND ((p_facilitator IS NULL AND f.user_id=auth.uid()) OR f.id=p_facilitator);
 IF worker IS NULL THEN RETURN base; END IF;
 WITH candidates AS (
   SELECT item FROM jsonb_array_elements(base) item
   UNION ALL
   SELECT jsonb_build_object('event_id',e.id,'evento_id',e.id,'titulo',e.title,'actividad_titulo',e.title,
     'categoria',e.category,'empresa',e.company_name_snapshot,'ubicacion',e.location_address,'consecutivo_siggy',e.consecutivo_siggy,
     'fecha',to_char(e.start_time AT TIME ZONE 'America/Bogota','YYYY-MM-DD'),
     'hora_inicio',to_char(e.start_time AT TIME ZONE 'America/Bogota','HH24:MI'),
     'hora_fin',to_char(e.end_time AT TIME ZONE 'America/Bogota','HH24:MI'),'eligible',true)
   FROM public.field_plans p JOIN public.calendar_events e ON e.id=p.event_id
   WHERE p.worker_id=worker AND p.invalidated_at IS NULL AND worker=ANY(e.co_workers)
     AND e.assigned_worker_id IS DISTINCT FROM worker AND e.facilitador_id IS DISTINCT FROM person
     AND e.technical_workspace_id IS NULL AND e.status='completed'
     AND to_char(e.start_time AT TIME ZONE 'America/Bogota','YYYY-MM')=p_period
     AND (e.start_time AT TIME ZONE 'America/Bogota')::date<=(now() AT TIME ZONE 'America/Bogota')::date
     AND NOT EXISTS (SELECT 1 FROM public.cuentas_cobro_facilitadores c,LATERAL jsonb_array_elements(c.detalles_actividades) d
       WHERE (c.assigned_worker_id=worker OR c.facilitador_id IN (person::text,worker::text))
         AND c.id IS DISTINCT FROM p_claim_id AND c.estado NOT IN ('BORRADOR','RECHAZADA')
         AND coalesce(d->>'event_id',d->>'evento_id')=e.id::text)
 )
 SELECT coalesce(jsonb_agg(CASE WHEN p.revision IS NULL THEN item ELSE item||jsonb_build_object(
   'horas',p.minutes/60.0,'duracion_horas',p.minutes/60.0,'tarifa_hora',p.hourly_rate,
   'hours_source','field_plan','rate_source','field_plan','plan_revision',p.revision) END
   ORDER BY item->>'fecha',item->>'hora_inicio',item->>'event_id',item->>'technical_execution_id'),'[]')
 INTO result FROM candidates LEFT JOIN public.field_plans p ON p.event_id::text=item->>'event_id'
   AND p.worker_id=worker AND item->>'technical_execution_id' IS NULL
 WHERE p.invalidated_at IS NULL AND (item->>'technical_execution_id' IS NOT NULL OR NOT EXISTS(SELECT 1 FROM public.field_visits v
    WHERE v.event_id::text=item->>'event_id' AND v.worker_id=worker AND v.invalidated_at IS NOT NULL));
 RETURN result;
END $function$;
COMMIT;
