BEGIN;

-- One private assignment per visit and worker. The calendar remains authoritative
-- for the team. A name in co_workers alone never creates an entitlement.
CREATE TABLE public.field_plans (
  event_id uuid REFERENCES public.calendar_events(id) ON DELETE CASCADE,
  worker_id uuid NOT NULL,
  revision integer NOT NULL DEFAULT 1,
  instructions text NOT NULL CHECK(length(instructions) BETWEEN 3 AND 6000),
  minutes integer NOT NULL CHECK(minutes BETWEEN 1 AND 1440),
  hourly_rate integer NOT NULL CHECK(hourly_rate BETWEEN 1 AND 1000000000),
  travel_estimate integer NOT NULL CHECK(travel_estimate BETWEEN 0 AND 1000000000),
  published_by uuid NOT NULL, published_at timestamptz NOT NULL DEFAULT now(),
  acknowledged_at timestamptz, invalidated_at timestamptz,
  PRIMARY KEY (event_id,worker_id)
);
ALTER TABLE public.field_plans ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.field_plans FROM PUBLIC,anon,authenticated;
CREATE INDEX field_plans_worker ON public.field_plans(worker_id,event_id);
ALTER TABLE public.transport_requests ADD COLUMN invalidated_at timestamptz;
ALTER TABLE public.field_visits ADD COLUMN invalidated_at timestamptz;

CREATE FUNCTION public.field_member(ev public.calendar_events, account uuid, person uuid, include_team boolean)
RETURNS boolean LANGUAGE sql IMMUTABLE AS $$
 SELECT coalesce((((ev).assigned_worker_id=account OR ((ev).assigned_worker_id IS NULL AND (ev).facilitador_id=person))
   AND ((ev).facilitador_id IS NULL OR (ev).facilitador_id=person))
   OR (include_team AND account=ANY((ev).co_workers)),false)
$$;
REVOKE ALL ON FUNCTION public.field_member(public.calendar_events,uuid,uuid,boolean) FROM PUBLIC,anon,authenticated;

CREATE FUNCTION public.field_support_ready(account uuid, visit_start timestamptz)
RETURNS boolean LANGUAGE sql STABLE SET search_path=public AS $$
 SELECT EXISTS(SELECT 1 FROM public.facilitadores f
   JOIN public.app_user_access a ON a.user_id=f.user_id AND a.active
   JOIN public.validaciones_seguridad_social s ON s.facilitador_id=f.id
   WHERE f.user_id=account AND f.activo
     AND s.periodo_mes_anio=to_char(visit_start AT TIME ZONE 'America/Bogota','YYYY-MM')
     AND s.verificado_por_operaciones AND NOT s.bloqueado_para_servicio
     AND coalesce(trim(s.soporte_pago_url),'')<>'')
$$;
REVOKE ALL ON FUNCTION public.field_support_ready(uuid,timestamptz) FROM PUBLIC,anon,authenticated;

CREATE FUNCTION public.field_notice(person uuid, heading text, message text)
RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path=public AS $$
 INSERT INTO public.notificaciones_facilitador(facilitador_id,user_id,tipo,titulo,mensaje)
 SELECT f.id::text,person,'INFO',heading,message FROM public.facilitadores f WHERE f.user_id=person AND f.activo LIMIT 1
$$;
REVOKE ALL ON FUNCTION public.field_notice(uuid,text,text) FROM PUBLIC,anon,authenticated;

-- Keep historic decisions intact and never bring them back on a move to the old pin.
CREATE FUNCTION public.invalidate_field_route() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE recipient uuid;
BEGIN
 IF ROW(OLD.start_time,OLD.end_time,OLD.location_address,OLD.latitude,OLD.longitude,OLD.assigned_worker_id,
    OLD.facilitador_id,OLD.co_workers,OLD.technical_workspace_id,OLD.cotizacion_id,OLD.consecutivo_siggy,
    OLD.activity_location->>'latitude',OLD.activity_location->>'longitude')
    IS NOT DISTINCT FROM
    ROW(NEW.start_time,NEW.end_time,NEW.location_address,NEW.latitude,NEW.longitude,NEW.assigned_worker_id,
    NEW.facilitador_id,NEW.co_workers,NEW.technical_workspace_id,NEW.cotizacion_id,NEW.consecutivo_siggy,
    NEW.activity_location->>'latitude',NEW.activity_location->>'longitude')
    AND NEW.status::text NOT IN ('cancelled','canceled') THEN
   IF OLD.status IS DISTINCT FROM NEW.status AND NEW.status::text IN ('confirmed','on_site','in_progress','completed')
     AND EXISTS(SELECT 1 FROM public.field_plans p WHERE p.event_id=NEW.id AND p.invalidated_at IS NULL
       AND p.worker_id=ANY(NEW.co_workers) AND p.worker_id IS DISTINCT FROM NEW.assigned_worker_id
       AND NOT public.field_support_ready(p.worker_id,NEW.start_time))
     THEN RAISE EXCEPTION 'Revisa la habilitación y la PILA del personal de apoyo para el período de la visita.'; END IF;
   RETURN NEW;
 END IF;
 FOR recipient IN
   WITH expired AS (
     UPDATE public.transport_requests SET invalidated_at=clock_timestamp(),
       status=CASE WHEN status='pending' THEN 'cancelled' ELSE status END,
       decided_at=CASE WHEN status='pending' THEN clock_timestamp() ELSE decided_at END,
       decision=CASE WHEN status='pending' THEN 'La visita cambió. Solicita de nuevo si corresponde.' ELSE decision END
       WHERE event_id=NEW.id AND status IN ('pending','approved') AND invalidated_at IS NULL RETURNING worker_id
   ), withdrawn AS (
     UPDATE public.field_plans SET invalidated_at=clock_timestamp(),revision=revision+1,acknowledged_at=NULL
       WHERE event_id=NEW.id AND invalidated_at IS NULL RETURNING worker_id
   ), reports AS (
     UPDATE public.field_visits SET invalidated_at=clock_timestamp(), revision=revision+1
       WHERE event_id=NEW.id AND invalidated_at IS NULL RETURNING worker_id
   )
   SELECT worker_id FROM expired UNION SELECT worker_id FROM withdrawn UNION SELECT worker_id FROM reports
 LOOP
   PERFORM public.field_notice(recipient,'Cambio de visita','Revisa tu agenda. El plan, los gastos y las autorizaciones anteriores de esta visita requieren revisión.');
 END LOOP;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.invalidate_field_route() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER invalidate_field_route AFTER UPDATE ON public.calendar_events
  FOR EACH ROW EXECUTE FUNCTION public.invalidate_field_route();

-- Clear already stranded requests from previous versions.
UPDATE public.transport_requests r SET invalidated_at=now(),
  status=CASE WHEN r.status='pending' THEN 'cancelled' ELSE r.status END,
  decision=CASE WHEN r.status='pending' THEN 'Visita modificada. Revisa el recorrido.' ELSE decision END,
  decided_at=CASE WHEN r.status='pending' THEN now() ELSE decided_at END
 FROM public.calendar_events e WHERE e.id=r.event_id AND r.status IN ('pending','approved')
 AND (e.start_time IS DISTINCT FROM r.visit_start OR coalesce(e.location_address,'')<>r.destination
   OR e.status::text IN ('cancelled','canceled') OR NOT EXISTS (SELECT 1 FROM public.facilitadores f
     WHERE f.user_id=r.worker_id AND f.activo AND public.field_member(e,f.user_id,f.id,false)));

CREATE FUNCTION public.field_visit_matches(p_event uuid,payload jsonb) RETURNS boolean
LANGUAGE sql STABLE SET search_path=public AS $$
  SELECT EXISTS(SELECT 1 FROM public.calendar_events e WHERE e.id=p_event
      AND e.start_time=(payload#>>'{visit,start}')::timestamptz
      AND e.end_time=(payload#>>'{visit,end}')::timestamptz
      AND coalesce(e.location_address,'')=payload#>>'{visit,address}'
      AND coalesce(e.latitude::double precision,(e.activity_location->>'latitude')::double precision)
        IS NOT DISTINCT FROM (payload#>>'{visit,lat}')::double precision
      AND coalesce(e.longitude::double precision,(e.activity_location->>'longitude')::double precision)
        IS NOT DISTINCT FROM (payload#>>'{visit,lng}')::double precision)
$$;
REVOKE ALL ON FUNCTION public.field_visit_matches(uuid,jsonb) FROM PUBLIC,anon,authenticated;

CREATE FUNCTION public.field_plan(p_action text,p_data jsonb DEFAULT '{}') RETURNS jsonb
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

CREATE OR REPLACE FUNCTION public.travel_limit(p_event uuid,p_worker uuid,p_kind text)
RETURNS numeric LANGUAGE sql SECURITY DEFINER STABLE SET search_path=public AS $$
  SELECT coalesce((SELECT r.amount FROM public.transport_requests r JOIN public.calendar_events e ON e.id=r.event_id
    WHERE r.event_id=p_event AND r.worker_id=p_worker AND r.kind=p_kind AND r.status='approved' AND r.invalidated_at IS NULL
      AND e.start_time=r.visit_start AND coalesce(e.location_address,'')=r.destination
      AND e.status::text NOT IN ('cancelled','canceled')
    ORDER BY r.decided_at DESC,r.id LIMIT 1),0)
$$;
REVOKE ALL ON FUNCTION public.travel_limit(uuid,uuid,text) FROM PUBLIC,anon,authenticated;

CREATE OR REPLACE FUNCTION public.field_travel(p_action text,p_data jsonb DEFAULT '{}')
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE uid uuid:=auth.uid(); actor text:=public.current_app_role(); reviewer boolean; target uuid;
  ev public.calendar_events; req public.transport_requests; note text:=btrim(coalesce(p_data->>'reason',''));
  category text:=coalesce(p_data->>'kind','transport'); value numeric; result jsonb;
BEGIN
  IF uid IS NULL OR actor IS NULL THEN RAISE EXCEPTION 'Inicia sesión con una cuenta activa.'; END IF;
  SELECT actor IN ('gerencia_general','admin_operaciones') AND EXISTS(
    SELECT 1 FROM public.transport_reviewers WHERE user_id=uid AND enabled) INTO reviewer;
  IF p_action='designate' THEN
    IF actor<>'gerencia_general' THEN RAISE EXCEPTION 'Solo Gerencia puede designar encargados.'; END IF;
    target:=(p_data->>'user')::uuid;
    IF NOT EXISTS(SELECT 1 FROM public.app_user_access a WHERE a.user_id=target
      AND (p_data->>'enabled'='false' OR (a.active AND a.role IN ('admin_operaciones','gerencia_general'))))
    THEN RAISE EXCEPTION 'Selecciona una cuenta activa de Operaciones o Gerencia.'; END IF;
    INSERT INTO public.transport_reviewers VALUES(target,(p_data->>'enabled')::boolean,uid,now())
      ON CONFLICT(user_id) DO UPDATE SET enabled=excluded.enabled,changed_by=uid,changed_at=now();
    RETURN jsonb_build_object('updated',true);
  END IF;
  IF p_action='list' THEN
    SELECT jsonb_build_object('manager',actor='gerencia_general','reviewer',reviewer,
      'team',CASE WHEN actor='gerencia_general' THEN coalesce((SELECT jsonb_agg(jsonb_build_object(
         'id',a.user_id,'name',coalesce(nullif(a.display_name,''),a.user_id::text),'enabled',coalesce(r.enabled,false)))
         FROM public.app_user_access a LEFT JOIN public.transport_reviewers r ON a.user_id=r.user_id
         WHERE (a.active AND a.role IN ('gerencia_general','admin_operaciones')) OR r.enabled),'[]') ELSE '[]' END,
      'requests',coalesce((SELECT jsonb_agg(to_jsonb(q) ORDER BY (q.status='pending') DESC,q.submitted_at DESC)
        FROM (SELECT r.*,e.title,f.nombre_completo AS worker,
          public.travel_limit(r.event_id,r.worker_id,r.kind) AS allowed,
          r.worker_id=uid AS mine
          FROM public.transport_requests r JOIN public.calendar_events e ON e.id=r.event_id
          LEFT JOIN public.facilitadores f ON f.user_id=r.worker_id
          WHERE (r.worker_id=uid OR reviewer OR actor='gerencia_general')
            AND (p_data->>'event' IS NULL OR r.event_id=(p_data->>'event')::uuid)
          ORDER BY (r.status='pending') DESC,r.submitted_at DESC LIMIT 500) q),'[]')) INTO result;
    RETURN result;
  END IF;
  IF p_action IN ('approve','reject','cancel') THEN
    PERFORM 1 FROM public.calendar_events WHERE id=(SELECT event_id FROM public.transport_requests WHERE id=(p_data->>'id')::uuid) FOR SHARE;
    SELECT * INTO req FROM public.transport_requests WHERE id=(p_data->>'id')::uuid FOR UPDATE;
    IF NOT FOUND OR req.status<>'pending' THEN RAISE EXCEPTION 'La solicitud ya cambió. Actualiza la lista.'; END IF;
    IF p_action='cancel' THEN
      IF req.worker_id<>uid THEN RAISE EXCEPTION 'Solo puedes retirar tu solicitud.'; END IF;
      UPDATE public.transport_requests SET status='cancelled',decided_by=uid,decided_at=clock_timestamp() WHERE id=req.id;
      RETURN jsonb_build_object('status','cancelled');
    END IF;
    IF NOT reviewer OR uid IN (req.worker_id,req.requested_by) THEN RAISE EXCEPTION 'Se requiere otro encargado designado.'; END IF;
    target:=req.worker_id;
  ELSIF p_action='request' THEN
    target:=uid;
  ELSE RAISE EXCEPTION 'Acción no reconocida.'; END IF;
  IF length(note) NOT BETWEEN 3 AND 600 THEN RAISE EXCEPTION 'Indica el motivo en 3 a 600 caracteres.'; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended(target::text||':calendar_claim',8));
  SELECT * INTO ev FROM public.calendar_events e WHERE e.id=coalesce(req.event_id,(p_data->>'event')::uuid)
    AND e.technical_workspace_id IS NULL AND e.status::text NOT IN ('cancelled','canceled')
    AND EXISTS(SELECT 1 FROM public.facilitadores f WHERE f.activo AND f.user_id=target
      AND public.field_member(e,target,f.id,(EXISTS (SELECT 1 FROM public.field_plans p WHERE p.event_id=e.id AND p.worker_id=target AND p.invalidated_at IS NULL)))) FOR SHARE;
  IF NOT FOUND OR (req.id IS NOT NULL AND (req.visit_start<>ev.start_time OR req.destination<>coalesce(ev.location_address,'')))
    THEN RAISE EXCEPTION 'Revisa la asignación, la fecha y el destino de la visita.'; END IF;
  IF EXISTS(SELECT 1 FROM public.cuentas_cobro_facilitadores c,LATERAL jsonb_array_elements(c.detalles_actividades) d
     WHERE (c.assigned_worker_id=target OR c.facilitador_id=target::text OR EXISTS(
       SELECT 1 FROM public.facilitadores f WHERE f.user_id=target AND f.id::text=c.facilitador_id))
     AND c.estado NOT IN ('BORRADOR','RECHAZADA','DEVUELTA','REQUIERE_DETALLES')
     AND coalesce(d->>'event_id',d->>'evento_id')=ev.id::text) THEN RAISE EXCEPTION 'La visita ya está en una cuenta presentada.'; END IF;
  IF p_action='request' THEN
    IF p_data ? 'visit' AND NOT public.field_visit_matches(ev.id,p_data)
      THEN RAISE EXCEPTION 'Cambió la ruta o el horario. Actualiza la visita antes de solicitar.'; END IF;
    IF coalesce(p_data->>'amount','')!~'^[0-9]{1,11}([.][0-9]{1,2})?$' OR category NOT IN ('transport','other')
    THEN RAISE EXCEPTION 'Revisa el importe solicitado.'; END IF;
    value:=(p_data->>'amount')::numeric;
    IF value<=public.travel_limit(ev.id,target,category) THEN RAISE EXCEPTION 'El monto debe superar el tope actual.'; END IF;
    IF EXISTS(SELECT 1 FROM public.transport_requests WHERE event_id=ev.id AND worker_id=target AND kind=category AND status='pending')
    THEN RAISE EXCEPTION 'Ya hay una solicitud pendiente. Retírala antes de reemplazarla.'; END IF;
    IF p_data ? 'increase' AND (p_data->>'increase')::numeric IS DISTINCT FROM value-public.travel_limit(ev.id,target,category)
      THEN RAISE EXCEPTION 'Cambió el tope. Actualiza antes de solicitar el aumento.'; END IF;
    INSERT INTO public.transport_requests(event_id,worker_id,requested_by,visit_start,destination,kind,amount,reason)
      VALUES(ev.id,target,uid,ev.start_time,coalesce(ev.location_address,''),category,value,note) RETURNING * INTO req;
    PERFORM public.field_notice(a.user_id,'Solicitud de viáticos pendiente','Revisa la bandeja de transporte en Cuentas de cobro.')
    FROM public.transport_reviewers r JOIN public.app_user_access a ON r.user_id=a.user_id AND a.active
      WHERE r.enabled AND a.role IN ('gerencia_general','admin_operaciones') AND r.user_id<>uid;
  ELSE
    PERFORM 1 FROM public.transport_reviewers WHERE user_id=uid AND enabled FOR SHARE;
    IF NOT FOUND THEN RAISE EXCEPTION 'Encargo inactivo.'; END IF;
    UPDATE public.transport_requests SET status=CASE WHEN p_action='approve' THEN 'approved' ELSE 'rejected' END,
      decided_by=uid,decision=note,decided_at=clock_timestamp() WHERE id=req.id RETURNING * INTO req;
    INSERT INTO public.notificaciones_facilitador(facilitador_id,user_id,tipo,titulo,mensaje)
    SELECT f.id::text,target,'INFO',
      CASE WHEN req.kind='transport' THEN 'Transporte' ELSE 'Otros viáticos' END ||
      CASE WHEN req.status='approved' THEN ' · Solicitud aprobada' ELSE ' · Solicitud rechazada' END,
      'Abre Campo y cobros y consulta Solicitudes de transporte para ver el motivo y el valor vigente.'
    FROM public.facilitadores f WHERE f.user_id=target AND f.activo LIMIT 1;
  END IF;
  RETURN to_jsonb(req);
END $$;
REVOKE ALL ON FUNCTION public.field_travel(text,jsonb) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.field_travel(text,jsonb) TO authenticated;

CREATE OR REPLACE FUNCTION public.save_field_visit(p_event uuid,p_version integer,p_request uuid,p_report jsonb)
RETURNS public.field_visits LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE
  uid uuid:=auth.uid(); person uuid; previous public.field_visits; saved public.field_visits;
  leg text; amount numeric:=0; file text;
BEGIN
  IF uid IS NULL OR public.current_app_role() IS NULL THEN RAISE EXCEPTION 'Acceso inactivo.'; END IF;
  SELECT f.id INTO person FROM public.facilitadores f WHERE f.user_id=uid AND f.activo;
  IF person IS NULL OR p_request IS NULL OR p_version IS NULL THEN RAISE EXCEPTION 'Revisa la ficha y la versión del registro.'; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended(uid::text||':calendar_claim',8));
  PERFORM 1 FROM public.calendar_events WHERE id=p_event FOR SHARE;
  SELECT * INTO previous FROM public.field_visits WHERE event_id=p_event AND worker_id=uid;
  IF previous.request_id=p_request AND previous.report=p_report AND previous.invalidated_at IS NULL THEN RETURN previous; END IF;
  IF coalesce(previous.revision,0)<>p_version OR previous.request_id=p_request THEN
    RAISE EXCEPTION 'Otra sesión cambió el registro. Revisa la versión de SIGGY.';
  END IF;
  PERFORM 1 FROM public.calendar_events e WHERE e.id=p_event
    AND e.technical_workspace_id IS NULL AND e.status::text NOT IN ('cancelled','canceled')
    AND public.field_member(e,uid,person,EXISTS(SELECT 1 FROM public.field_plans p WHERE p.event_id=e.id AND p.worker_id=uid AND p.invalidated_at IS NULL))
    AND (e.start_time AT TIME ZONE 'America/Bogota')::date <= (now() AT TIME ZONE 'America/Bogota')::date
    FOR SHARE;
  IF NOT FOUND THEN RAISE EXCEPTION 'La visita debe estar vigente y asignada a tu cuenta.'; END IF;
  IF p_report ? 'visit' AND NOT public.field_visit_matches(p_event,p_report)
    THEN RAISE EXCEPTION 'Cambió la ruta o el horario. Actualiza la visita antes de enviar.'; END IF;
  IF EXISTS(SELECT 1 FROM public.cuentas_cobro_facilitadores c,
      LATERAL jsonb_array_elements(c.detalles_actividades) d
      WHERE (c.assigned_worker_id=uid OR c.facilitador_id IN (person::text,uid::text))
        AND c.estado NOT IN ('BORRADOR','RECHAZADA','DEVUELTA','REQUIERE_DETALLES')
        AND coalesce(d->>'event_id',d->>'evento_id')=p_event::text)
  THEN RAISE EXCEPTION 'La visita ya está incluida en una cuenta presentada.'; END IF;
  IF EXISTS (SELECT 1 FROM public.field_plans p WHERE p.event_id=p_event AND p.worker_id=uid AND
      (p.invalidated_at IS NOT NULL OR p.revision::text IS DISTINCT FROM p_report->>'planRevision'))
    THEN RAISE EXCEPTION 'Cambió el plan de la visita. Revisa tus indicaciones antes de enviar.'; END IF;
  IF p_report ? 'feedback' AND (jsonb_typeof(p_report->'feedback') IS DISTINCT FROM 'object' OR
    (p_report->'feedback') - ARRAY['worked','improve','resources','minutes'] <> '{}' OR length((p_report->'feedback')::text)>3200
    OR EXISTS (SELECT 1 FROM jsonb_each(p_report->'feedback') WHERE jsonb_typeof(value)<>'string')
    OR (p_report->'feedback' ? 'minutes' AND (coalesce(p_report#>>'{feedback,minutes}','')!~'^[0-9]{1,4}$'
        OR (p_report#>>'{feedback,minutes}')::int NOT BETWEEN 1 AND 1440)))
    THEN RAISE EXCEPTION 'Revisa la evaluación de la actividad.'; END IF;
  IF p_report IS NULL OR jsonb_typeof(p_report)<>'object' OR length(p_report::text)>24000
     OR coalesce(p_report->>'payer','') NOT IN ('personal','company','shared','none')
     OR jsonb_typeof(coalesce(p_report->'files','[]'))<>'array'
     OR jsonb_typeof(coalesce(p_report->'attendance','[]'))<>'array'
     OR p_report - ARRAY['payer','outbound','return','origin','notes','arrival','attendance','files','incident','customer','inventory','journey','planRevision','feedback','visit'] <> '{}' THEN
    RAISE EXCEPTION 'Registro de campo inválido.';
  END IF;
  FOREACH leg IN ARRAY ARRAY['outbound','return'] LOOP
    IF coalesce(p_report->>leg,'') !~ '^[0-9]{1,11}([.][0-9]{1,2})?$' OR jsonb_typeof(p_report->leg)<>'number' THEN
      RAISE EXCEPTION 'Revisa el valor de cada trayecto.';
    END IF;
    amount:=amount+(p_report->>leg)::numeric;
  END LOOP;
  IF (p_report->>'payer' IN ('company','none') AND amount<>0) OR
     (p_report->>'payer' IN ('personal','shared') AND amount=0) THEN
    RAISE EXCEPTION 'Solo registra el valor pagado por ti.';
  END IF;
  FOR file IN SELECT jsonb_array_elements_text(p_report->'files') LOOP
    IF file IS NULL OR file !~ ('^'||uid::text||'/campo/'||p_event::text||'/[a-z]+-[a-f0-9-]{36}[.](jpg|png)$')
    THEN RAISE EXCEPTION 'El soporte no corresponde a la visita.'; END IF;
  END LOOP;
  INSERT INTO public.field_visits(event_id,worker_id,revision,request_id,report,transport)
    VALUES (p_event,uid,p_version+1,p_request,p_report,amount)
    ON CONFLICT(event_id,worker_id) DO UPDATE SET revision=excluded.revision,
      request_id=excluded.request_id,report=excluded.report,transport=excluded.transport,recorded_at=now(),invalidated_at=NULL
    RETURNING * INTO saved;
  RETURN saved;
END $$;
REVOKE ALL ON FUNCTION public.save_field_visit(uuid,integer,uuid,jsonb) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.save_field_visit(uuid,integer,uuid,jsonb) TO authenticated;

-- Add explicitly published support shifts before field costs and ceilings are applied.
ALTER FUNCTION public.work_items_before_field_visits(text,uuid,text) RENAME TO work_items_before_individual_plans;
REVOKE ALL ON FUNCTION public.work_items_before_individual_plans(text,uuid,text) FROM PUBLIC,anon,authenticated;
CREATE FUNCTION public.work_items_before_field_visits(p_period text,p_facilitator uuid,p_claim_id text)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public AS $$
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
 WHERE p.invalidated_at IS NULL AND NOT EXISTS(SELECT 1 FROM public.field_visits v
    WHERE v.event_id::text=item->>'event_id' AND v.worker_id=worker AND v.invalidated_at IS NOT NULL);
 RETURN result;
END $$;
REVOKE ALL ON FUNCTION public.work_items_before_field_visits(text,uuid,text) FROM PUBLIC,anon,authenticated;

-- Check before canonicalization, even for accounts prepared by operations.
CREATE FUNCTION public.check_plan_claim() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE worker uuid; person uuid; entry jsonb; plan public.field_plans; ev public.calendar_events;
BEGIN
 IF NEW.estado IN ('BORRADOR','RECHAZADA') OR (TG_OP='UPDATE' AND OLD.estado NOT IN ('BORRADOR','RECHAZADA','DEVUELTA','REQUIERE_DETALLES')
   AND ROW(NEW.detalles_actividades,NEW.facilitador_id,NEW.assigned_worker_id)
   IS NOT DISTINCT FROM ROW(OLD.detalles_actividades,OLD.facilitador_id,OLD.assigned_worker_id)) THEN RETURN NEW; END IF;
 SELECT f.user_id,f.id INTO worker,person FROM public.facilitadores f WHERE f.id::text=NEW.facilitador_id OR f.user_id::text=NEW.facilitador_id
   ORDER BY (f.id::text=NEW.facilitador_id) DESC LIMIT 1;
 worker:=coalesce(worker,NEW.assigned_worker_id);
 IF worker IS NULL THEN RETURN NEW; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(worker::text||':calendar_claim',8));
 FOR entry IN SELECT jsonb_array_elements(NEW.detalles_actividades) LOOP
   SELECT * INTO ev FROM public.calendar_events WHERE id::text=coalesce(entry->>'event_id',entry->>'evento_id') FOR SHARE;
   IF NOT FOUND OR ev.technical_workspace_id IS NOT NULL THEN CONTINUE; END IF;
   IF EXISTS(SELECT 1 FROM public.field_visits v WHERE v.event_id=ev.id AND v.worker_id=worker AND v.invalidated_at IS NOT NULL)
     THEN RAISE EXCEPTION 'Revisa y confirma otra vez el registro de campo de la visita modificada.'; END IF;
   SELECT * INTO plan FROM public.field_plans WHERE event_id=ev.id AND worker_id=worker;
   IF NOT FOUND THEN
     IF worker=ANY(ev.co_workers) AND NOT public.field_member(ev,worker,person,false)
       THEN RAISE EXCEPTION 'El acompañante requiere un plan individual.'; END IF;
     CONTINUE;
   END IF;
   IF plan.invalidated_at IS NOT NULL OR ev.status IS DISTINCT FROM 'completed' OR NOT public.field_member(ev,worker,person,true)
     OR entry->>'technical_execution_id' IS NOT NULL OR (entry->>'tarifa_hora')::numeric IS DISTINCT FROM plan.hourly_rate
     OR abs(coalesce((entry->>'horas')::numeric,(entry->>'duracion_horas')::numeric,0)*60-plan.minutes)>0.001
     OR abs(coalesce((entry->>'subtotal')::numeric,-1)-plan.minutes*plan.hourly_rate::numeric/60)>0.01
     OR to_char(ev.start_time AT TIME ZONE 'America/Bogota','YYYY-MM') IS DISTINCT FROM NEW.periodo_mes_anio
     OR (ev.start_time AT TIME ZONE 'America/Bogota')::date>(now() AT TIME ZONE 'America/Bogota')::date
     THEN RAISE EXCEPTION 'Actualiza los minutos, la visita y la tarifa del plan individual.'; END IF;
 END LOOP;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.check_plan_claim() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER check_plan_claim BEFORE INSERT OR UPDATE ON public.cuentas_cobro_facilitadores
 FOR EACH ROW EXECUTE FUNCTION public.check_plan_claim();

COMMIT;
