BEGIN;

CREATE OR REPLACE FUNCTION public.field_plan(p_action text,p_data jsonb DEFAULT '{}') RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE uid uuid:=auth.uid(); actor text:=public.current_app_role(); manager boolean;
 target uuid; person uuid; ev public.calendar_events; plan public.field_plans; result jsonb; body text;
BEGIN
 IF uid IS NULL OR actor IS NULL THEN RAISE EXCEPTION 'Acceso inactivo.'; END IF;
 manager:=actor IN ('admin_operaciones','gerencia_general');
 IF p_action='mine' THEN
   SELECT coalesce(jsonb_agg(jsonb_build_object('event',e.id,'revision',p.revision,'instructions',p.instructions,
     'minutes',p.minutes,'hourly_rate',p.hourly_rate,'travel_estimate',p.travel_estimate,
     'acknowledged',p.acknowledged_at IS NOT NULL,'start_time',e.start_time,'end_time',e.end_time,
     'latitude',coalesce(e.latitude::double precision,(e.activity_location->>'latitude')::double precision),
     'longitude',coalesce(e.longitude::double precision,(e.activity_location->>'longitude')::double precision),'destination',e.location_address)), '[]') INTO result
   FROM public.field_plans p JOIN public.calendar_events e ON e.id=p.event_id
   JOIN public.facilitadores f ON f.user_id=uid AND f.activo
   WHERE p.worker_id=uid AND p.invalidated_at IS NULL AND public.field_member(e,uid,f.id,true)
     AND e.technical_workspace_id IS NULL AND e.status::text NOT IN ('cancelled','canceled')
     AND e.id IN (SELECT value::uuid FROM jsonb_array_elements_text(p_data->'events') LIMIT 200);
   RETURN result;
 END IF;
 IF p_action NOT IN ('list','publish','ack') OR p_action IS NULL OR (p_action<>'ack' AND NOT manager)
   THEN RAISE EXCEPTION 'Solo Operaciones y Gerencia pueden coordinar.'; END IF;
 SELECT * INTO ev FROM public.calendar_events WHERE id=(p_data->>'event')::uuid AND technical_workspace_id IS NULL
   AND status::text NOT IN ('cancelled','canceled') FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Actualiza la visita en la agenda.'; END IF;
 IF p_action='list' THEN
   SELECT coalesce(jsonb_agg(jsonb_build_object('worker',f.user_id,'name',f.nombre_completo,
     'primary',public.field_member(ev,f.user_id,f.id,false),'revision',coalesce(p.revision,0),
     'instructions',p.instructions,'minutes',p.minutes,'hourly_rate',p.hourly_rate,'travel_estimate',p.travel_estimate,
     'acknowledged',p.acknowledged_at IS NOT NULL,'invalid',p.invalidated_at IS NOT NULL,
     'allowed',public.travel_limit(ev.id,f.user_id,'transport'),
     'pending',EXISTS(SELECT 1 FROM public.transport_requests r WHERE r.event_id=ev.id AND r.worker_id=f.user_id AND r.status='pending'),
     'report_revision',CASE WHEN v.invalidated_at IS NULL THEN v.revision END,
     'reported',v.recorded_at IS NOT NULL AND v.invalidated_at IS NULL,'spent',CASE WHEN v.invalidated_at IS NULL THEN v.transport END,
     'feedback',CASE WHEN v.invalidated_at IS NULL THEN v.report->'feedback' END,
     'incident',CASE WHEN v.invalidated_at IS NULL THEN v.report->>'incident' END,
     'inventory',CASE WHEN v.invalidated_at IS NULL THEN v.report->>'inventory' END)
     ORDER BY f.nombre_completo),'[]') INTO result
   FROM public.facilitadores f JOIN public.app_user_access a ON a.user_id=f.user_id AND a.active
   LEFT JOIN public.field_plans p ON p.event_id=ev.id AND p.worker_id=f.user_id
   LEFT JOIN public.field_visits v ON v.event_id=ev.id AND v.worker_id=f.user_id
   WHERE f.activo AND public.field_member(ev,f.user_id,f.id,true);
   RETURN jsonb_build_object('team',result,'version',ev.updated_at,'description',ev.description,
     'history',(SELECT jsonb_build_object('count',count(*),'minutes',round(avg(minutes)),
        'resources',count(*) FILTER(WHERE resources),'improve',count(*) FILTER(WHERE improve))
       FROM (SELECT CASE WHEN v.report#>>'{feedback,minutes}' ~ '^[0-9]{1,4}$'
                    THEN (v.report#>>'{feedback,minutes}')::int END AS minutes,
             nullif(btrim(v.report#>>'{feedback,resources}'),'') IS NOT NULL AS resources,
             nullif(btrim(v.report#>>'{feedback,improve}'),'') IS NOT NULL AS improve
          FROM public.field_visits v JOIN public.calendar_events past ON past.id=v.event_id
          WHERE v.invalidated_at IS NULL AND past.status='completed' AND past.technical_workspace_id IS NULL
            AND past.id<>ev.id AND past.start_time<ev.start_time AND past.category=ev.category
            AND lower(btrim(past.title))=lower(btrim(ev.title)) AND nullif(btrim(ev.title),'') IS NOT NULL
            AND jsonb_typeof(v.report->'feedback')='object' AND v.report->'feedback'<>'{}'::jsonb
          ORDER BY past.start_time DESC,v.recorded_at DESC,v.worker_id LIMIT 20) sample),
     'guide',(SELECT left(concat_ws(E'\n',q.propuesta_tecnica_payload->>'objetivo',
        q.propuesta_tecnica_payload->>'metodologia',
        q.propuesta_tecnica_payload#>>'{ficha_metodologica,metodologia_vivencial_detalle}',
        (SELECT string_agg(concat_ws(' · ',step->>'fase',step->>'descripcion_vivencial'),E'\n' ORDER BY idx)
         FROM jsonb_array_elements(CASE WHEN jsonb_typeof(q.propuesta_tecnica_payload->'cronograma_minutos')='array'
           THEN q.propuesta_tecnica_payload->'cronograma_minutos' ELSE '[]' END) WITH ORDINALITY AS steps(step,idx))),6000)
       FROM public.cotizaciones q WHERE q.id=ev.cotizacion_id AND public.quotation_accepted(q.id)
         AND NOT coalesce(q.requires_financial_review,false)),
     'start_time',ev.start_time,'end_time',ev.end_time,'address',ev.location_address);
 END IF;
 target:=CASE WHEN p_action='ack' THEN uid ELSE (p_data->>'worker')::uuid END;
 SELECT f.id INTO person FROM public.facilitadores f JOIN public.app_user_access a ON a.user_id=f.user_id AND a.active
   WHERE f.user_id=target AND f.activo AND public.field_member(ev,target,f.id,true);
 IF person IS NULL THEN RAISE EXCEPTION 'La persona no está asignada a esta visita.'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(target::text||':calendar_claim',8));
 SELECT * INTO plan FROM public.field_plans WHERE event_id=ev.id AND worker_id=target FOR UPDATE;
 IF coalesce(plan.revision,0) IS DISTINCT FROM (p_data->>'revision')::int THEN RAISE EXCEPTION 'Plan desactualizado. Vuelve a consultar.'; END IF;
 IF p_action='ack' THEN
   IF plan.revision IS NULL OR plan.invalidated_at IS NOT NULL THEN RAISE EXCEPTION 'El plan ya no está vigente.'; END IF;
   UPDATE public.field_plans SET acknowledged_at=coalesce(acknowledged_at,clock_timestamp()) WHERE event_id=ev.id AND worker_id=uid;
   RETURN jsonb_build_object('acknowledged',true);
 END IF;
 IF uid=target THEN RAISE EXCEPTION 'Otra persona debe publicar tus condiciones.'; END IF;
 IF NOT public.field_member(ev,target,person,false) AND ev.status::text NOT IN ('pending','scheduled')
    AND NOT public.field_support_ready(target,ev.start_time)
   THEN RAISE EXCEPTION 'Falta PILA del período de la visita para el personal de apoyo.'; END IF;
 IF NOT (p_data ? 'version') OR (p_data->>'version')::timestamptz IS DISTINCT FROM ev.updated_at THEN
   RAISE EXCEPTION 'La agenda cambió. Actualiza antes de publicar.'; END IF;
 IF EXISTS(SELECT 1 FROM public.cuentas_cobro_facilitadores c,LATERAL jsonb_array_elements(c.detalles_actividades) d
   WHERE (c.assigned_worker_id=target OR c.facilitador_id IN (person::text,target::text))
     AND c.estado NOT IN ('BORRADOR','RECHAZADA') AND coalesce(d->>'event_id',d->>'evento_id')=ev.id::text)
 THEN RAISE EXCEPTION 'La visita ya figura en una cuenta presentada.'; END IF;
 body:=btrim(p_data->>'instructions');
 IF body IS NULL OR length(body) NOT BETWEEN 3 AND 6000 OR body ~* '([$€£@]|\m(COP|USD|IVA|tarifa|honorarios|precio|margen)\M)'
   THEN RAISE EXCEPTION 'Escribe indicaciones operativas sin información comercial.'; END IF;
 IF (p_data->>'minutes')::int * 60::bigint > extract(epoch FROM ev.end_time-ev.start_time)
 THEN RAISE EXCEPTION 'Los minutos superan la visita.'; END IF;
 -- Both the report writer and this function hold the worker's calendar_claim lock.
 IF plan.revision IS NOT NULL AND plan.invalidated_at IS NULL
    AND ROW(plan.instructions,plan.minutes,plan.hourly_rate,plan.travel_estimate)
      IS NOT DISTINCT FROM ROW(body,(p_data->>'minutes')::int,(p_data->>'hourly_rate')::int,(p_data->>'travel_estimate')::int)
 THEN RAISE EXCEPTION 'El plan ya está publicado con esos datos. Actualiza para revisar el informe y la lectura.'; END IF;
 IF (p_data->>'report_revision')::integer IS DISTINCT FROM (
   SELECT v.revision FROM public.field_visits v
   WHERE v.event_id=ev.id AND v.worker_id=target AND v.invalidated_at IS NULL
 ) THEN RAISE EXCEPTION 'El informe cambió. Actualiza y revísalo antes de publicar el plan.'; END IF;
 INSERT INTO public.field_plans(event_id,worker_id,minutes,hourly_rate,travel_estimate,instructions,published_by)
 VALUES(ev.id,target,(p_data->>'minutes')::int,(p_data->>'hourly_rate')::int,(p_data->>'travel_estimate')::int,body,uid)
 ON CONFLICT(event_id,worker_id) DO UPDATE SET revision=field_plans.revision+1,minutes=excluded.minutes,
 hourly_rate=excluded.hourly_rate,travel_estimate=excluded.travel_estimate,instructions=excluded.instructions,
 published_by=uid,published_at=clock_timestamp(),acknowledged_at=NULL,invalidated_at=NULL RETURNING * INTO plan;
 UPDATE public.field_visits SET invalidated_at=clock_timestamp(),revision=revision+1
   WHERE event_id=ev.id AND worker_id=target AND invalidated_at IS NULL;
 PERFORM public.field_notice(target,'Plan de visita disponible','Abre Campo y cobros para revisar las indicaciones y confirmar la lectura.');
 RETURN jsonb_build_object('revision',plan.revision);
END $$;
REVOKE ALL ON FUNCTION public.field_plan(text,jsonb) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.field_plan(text,jsonb) TO authenticated;

-- Existing apps omit plan_revision and still have to pass check_plan_claim.
-- This check runs before the server enriches submitted lines with current values.
CREATE FUNCTION public.guard_field_claim_revision() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE worker uuid; line jsonb; ref text;
BEGIN
  IF NEW.estado IN ('BORRADOR','RECHAZADA') OR
     (TG_OP='UPDATE' AND OLD.estado NOT IN ('BORRADOR','RECHAZADA','DEVUELTA','REQUIERE_DETALLES')
       AND ROW(NEW.detalles_actividades,NEW.total_viaticos,NEW.facilitador_id,NEW.assigned_worker_id)
         IS NOT DISTINCT FROM ROW(OLD.detalles_actividades,OLD.total_viaticos,OLD.facilitador_id,OLD.assigned_worker_id))
    THEN RETURN NEW; END IF;
  IF NEW.total_viaticos IS DISTINCT FROM round(NEW.total_viaticos,2)
    OR NEW.total_viaticos::text IN ('NaN','Infinity','-Infinity')
    THEN RAISE EXCEPTION 'Los viáticos deben tener como máximo dos decimales.'; END IF;
  SELECT f.user_id INTO worker FROM public.facilitadores f
    WHERE f.id::text=NEW.facilitador_id OR f.user_id::text=NEW.facilitador_id
    ORDER BY (f.id::text=NEW.facilitador_id) DESC LIMIT 1;
  worker:=coalesce(worker,NEW.assigned_worker_id);
  IF worker IS NULL THEN RETURN NEW; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended(worker::text||':calendar_claim',8));
  FOR line IN SELECT jsonb_array_elements(NEW.detalles_actividades) LOOP
    ref:=coalesce(line->>'event_id',line->>'evento_id');
    IF line->>'event_id' IS NOT NULL AND line->>'evento_id' IS NOT NULL
      AND line->>'event_id'<>line->>'evento_id' THEN RAISE EXCEPTION 'Las referencias de la visita no coinciden.'; END IF;
    IF line ? 'plan_revision' AND NOT EXISTS(SELECT 1 FROM public.field_plans p
      WHERE p.worker_id=worker AND p.event_id::text=ref AND p.invalidated_at IS NULL
        AND p.revision::text=line->>'plan_revision')
    THEN RAISE EXCEPTION 'El plan de campo cambió. Vuelve a preparar la cuenta antes de radicar.'; END IF;
  END LOOP;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.guard_field_claim_revision() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER check_field_claim_revision BEFORE INSERT OR UPDATE ON public.cuentas_cobro_facilitadores
  FOR EACH ROW EXECUTE FUNCTION public.guard_field_claim_revision();
COMMIT;
