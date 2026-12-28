BEGIN;
SET LOCAL search_path TO public, pg_catalog;

-- Use the authorized operating resource, preserving the historical fallback.

CREATE OR REPLACE FUNCTION public.service_comparisons()
 RETURNS TABLE(quote_id uuid, movements jsonb, visits uuid[], visit_pending boolean, comparison jsonb)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
 SELECT base.*,jsonb_build_object('line',q.linea_operativa,'budget',coalesce(brief.resource,q.subtotal_operativo),
   'provider',CASE WHEN q.canal::text='ARL_SURA' THEN q.nombre_arl END,
   'coverage',CASE WHEN q.canal::text='ARL_SURA' AND trim(q.nombre_arl)=q.propuesta_economica_payload#>>'{matriz_presupuesto,coverage,provider}'
     THEN q.propuesta_economica_payload#>'{matriz_presupuesto,coverage}' END,
   'revision',v.revision,'items',(SELECT coalesce(jsonb_agg(r-'person'),'[]') FROM jsonb_array_elements(v.items) r),
   'excluded',coalesce(x.excluded,false))
 FROM public.service_settlements() base JOIN public.cotizaciones q ON q.id=base.quote_id
 LEFT JOIN public.service_briefs brief ON brief.quote_id=q.id
 LEFT JOIN LATERAL (SELECT * FROM public.line_plan_versions WHERE quote_id=q.id ORDER BY revision DESC LIMIT 1) v ON true
 LEFT JOIN public.learning_exclusions x ON x.quote_id=q.id
 WHERE public.current_app_role() IN ('gerencia_general','admin_operaciones')
$function$;

CREATE OR REPLACE FUNCTION public.save_line_plan(p_id uuid, p_revision integer, p_items jsonb)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE q public.cotizaciones; item jsonb; k text; last_rev integer;
BEGIN
 SELECT * INTO q FROM public.cotizaciones WHERE id=p_id FOR UPDATE;
 IF NOT FOUND OR NOT coalesce(public.app_can_use_line(CASE WHEN q.linea_operativa::text='MIXTA' THEN 'TECNICA_HIGIENE' ELSE q.linea_operativa::text END),false)
 OR NOT public.quotation_accepted(q.id) THEN RAISE EXCEPTION 'Se requiere una cotización aceptada de tu línea.'; END IF;
 SELECT coalesce(max(revision),0) INTO last_rev FROM public.line_plan_versions WHERE quote_id=p_id;
 IF last_rev IS DISTINCT FROM p_revision THEN RAISE EXCEPTION 'Hay otra versión guardada. Copia tus cambios antes de actualizar.'; END IF;
 IF jsonb_typeof(p_items) IS DISTINCT FROM 'array' OR octet_length(p_items::text)>1000000 THEN RAISE EXCEPTION 'Plan inválido o demasiado extenso.'; END IF;
 FOR item IN SELECT * FROM jsonb_array_elements(p_items) LOOP
  IF jsonb_typeof(item)<>'object' OR coalesce(item->>'kind','') NOT IN ('personal','transporte','hospedaje','otro','material')
   OR coalesce(length(trim(item->>'label')),0) NOT BETWEEN 1 AND 250 OR jsonb_typeof(item->'label')<>'string'
   OR jsonb_typeof(item->'reference') IS DISTINCT FROM 'string' OR length(item->>'reference')>240
   OR jsonb_typeof(item->'person') IS DISTINCT FROM 'string' OR jsonb_typeof(item->'settled') IS DISTINCT FROM 'boolean'
   THEN RAISE EXCEPTION 'Completa la descripción y revisa cada recurso.'; END IF;
  FOREACH k IN ARRAY ARRAY['quantity','cost','paid','recognized','returned'] LOOP
   IF jsonb_typeof(item->k) IS DISTINCT FROM 'number' OR (item->>k)::numeric NOT BETWEEN 0 AND 9999999999
    OR (item->>k)::numeric<>round((item->>k)::numeric,CASE WHEN k='quantity' THEN 4 ELSE 2 END)
   THEN RAISE EXCEPTION 'Revisa cantidades y valores.'; END IF;
  END LOOP;
  IF q.linea_operativa::text='LUDICA_VIVENCIAL' AND item->>'kind'='personal'
     AND ((item->>'cost')::numeric<>trunc((item->>'cost')::numeric) OR (item->>'cost')::numeric>1000000000)
  THEN RAISE EXCEPTION 'La tarifa de campo debe estar en pesos enteros hasta 1.000.000.000.'; END IF;
  IF (item->>'quantity')::numeric<=0 OR (item->>'quantity')::numeric*(item->>'cost')::numeric>9999999999
   OR (item->>'returned')::numeric>least((item->>'recognized')::numeric,(item->>'paid')::numeric)
   OR ((item->>'recognized')::numeric>0 AND (q.canal::text<>'ARL_SURA' OR item->>'kind' NOT IN ('transporte','hospedaje')))
   OR ((item->'settled'='true' OR (item->>'returned')::numeric>0) AND (trim(item->>'reference')='' OR (item->>'paid')::numeric<=0))
   THEN RAISE EXCEPTION 'Revisa cantidad, pago, devolución y soporte de legalización.'; END IF;
  IF item->>'person'<>'' AND NOT EXISTS(SELECT FROM public.facilitadores f WHERE f.id::text=item->>'person' AND f.activo) THEN RAISE EXCEPTION 'Selecciona un facilitador activo.'; END IF;
 END LOOP;
 INSERT INTO public.line_plan_versions VALUES(p_id,last_rev+1,p_items,auth.uid(),now());
 IF q.linea_operativa::text='LUDICA_VIVENCIAL' THEN
  UPDATE public.activity_scheduling_requests SET payload=payload||jsonb_build_object('plannedPeople',
    (SELECT coalesce(jsonb_agg(r->>'person' ORDER BY ord),'[]') FROM jsonb_array_elements(p_items) WITH ORDINALITY t(r,ord)
    WHERE r->>'kind'='personal' AND r->>'person'<>'')), updated_at=now()
  WHERE quote_code=q.codigo_consecutivo AND state='pending' AND payload->>'quoteId'=p_id::text AND payload->'technicalPlanning'='false';
 END IF;
 RETURN last_rev+1;
END $function$;

-- A refusal belongs to its draft. Only editing the business content of an
-- unsent draft can retire it. Never reopen a dispatched link on a metadata update.
ALTER TABLE public.quotation_decisions ADD COLUMN retired_at timestamptz;
CREATE FUNCTION public.retire_draft_refusal() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 IF OLD.estado::text IN ('BORRADOR_IA','APROBADO_LIDER')
    AND NEW.estado::text IN ('BORRADOR_IA','APROBADO_LIDER')
    AND ROW(OLD.empresa_id,OLD.canal,OLD.linea_operativa,OLD.tematica,OLD.aforo,OLD.duracion_horas,
      OLD.activity_location,OLD.propuesta_tecnica_payload,OLD.propuesta_economica_payload,OLD.total_propuesta)
    IS DISTINCT FROM ROW(NEW.empresa_id,NEW.canal,NEW.linea_operativa,NEW.tematica,NEW.aforo,NEW.duracion_horas,
      NEW.activity_location,NEW.propuesta_tecnica_payload,NEW.propuesta_economica_payload,NEW.total_propuesta)
    AND NOT EXISTS (SELECT FROM public.quotation_acceptance_links WHERE quote_id=NEW.id)
 THEN
   UPDATE public.quotation_decisions SET retired_at=clock_timestamp() WHERE quote_id=NEW.id AND NOT approved AND manual_delivery;
 END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.retire_draft_refusal() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER retire_draft_refusal AFTER UPDATE ON public.cotizaciones
 FOR EACH ROW EXECUTE FUNCTION public.retire_draft_refusal();

-- A change of team alone affects only departing people.
CREATE OR REPLACE FUNCTION public.invalidate_field_route()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE recipient uuid; changed boolean; removed uuid[];
BEGIN
 changed:=ROW(OLD.start_time,OLD.end_time,OLD.location_address,OLD.latitude,OLD.longitude,OLD.technical_workspace_id,OLD.technical_assignment_id,OLD.cotizacion_id,OLD.consecutivo_siggy,OLD.activity_location->>'latitude',OLD.activity_location->>'longitude',OLD.title,OLD.description,OLD.activity_type,OLD.category,OLD.client_id,OLD.company_name_snapshot) IS DISTINCT FROM
          ROW(NEW.start_time,NEW.end_time,NEW.location_address,NEW.latitude,NEW.longitude,NEW.technical_workspace_id,NEW.technical_assignment_id,NEW.cotizacion_id,NEW.consecutivo_siggy,NEW.activity_location->>'latitude',NEW.activity_location->>'longitude',NEW.title,NEW.description,NEW.activity_type,NEW.category,NEW.client_id,NEW.company_name_snapshot) OR NEW.status::text IN ('cancelled','canceled');
 IF NOT changed THEN
   SELECT coalesce(array_agg(f.user_id),'{}'::uuid[]) INTO removed
   FROM public.facilitadores f
   WHERE f.user_id IS NOT NULL AND public.field_member(OLD::public.calendar_events,f.user_id,f.id,true)
     AND NOT public.field_member(NEW::public.calendar_events,f.user_id,f.id,true);
   IF OLD.status IS DISTINCT FROM NEW.status AND NEW.status::text IN ('confirmed','on_site','in_progress','completed')
     AND EXISTS(SELECT 1 FROM public.field_plans p WHERE p.event_id=NEW.id AND p.invalidated_at IS NULL
       AND p.worker_id=ANY(NEW.co_workers) AND p.worker_id IS DISTINCT FROM NEW.assigned_worker_id
       AND NOT public.field_support_ready(p.worker_id,NEW.start_time))
     THEN RAISE EXCEPTION 'Revisa la habilitación y la PILA del personal de apoyo para el período de la visita.'; END IF;
   IF cardinality(removed)=0 THEN RETURN NEW; END IF;
 END IF;
 UPDATE public.billing_reminders r SET state='unavailable',revision=r.revision+1
 WHERE r.event_id=NEW.id AND r.state='pending' AND (changed OR r.worker_id=ANY(removed));
 FOR recipient IN
   WITH expired AS (
     UPDATE public.transport_requests SET invalidated_at=clock_timestamp(),
       status=CASE WHEN status='pending' THEN 'cancelled' ELSE status END,
       decided_at=CASE WHEN status='pending' THEN clock_timestamp() ELSE decided_at END,
       decision=CASE WHEN status='pending' THEN 'La visita cambió. Solicita de nuevo si corresponde.' ELSE decision END
       WHERE event_id=NEW.id AND (changed OR worker_id=ANY(removed)) AND status IN ('pending','approved') AND invalidated_at IS NULL RETURNING worker_id
   ), withdrawn AS (
     UPDATE public.field_plans SET invalidated_at=clock_timestamp(),revision=revision+1,acknowledged_at=NULL
       WHERE event_id=NEW.id AND (changed OR worker_id=ANY(removed)) AND invalidated_at IS NULL RETURNING worker_id
   ), reports AS (
     UPDATE public.field_visits SET invalidated_at=clock_timestamp(), revision=revision+1
       WHERE event_id=NEW.id AND (changed OR worker_id=ANY(removed)) AND invalidated_at IS NULL RETURNING worker_id
   )
   SELECT worker_id FROM expired UNION SELECT worker_id FROM withdrawn UNION SELECT worker_id FROM reports
 LOOP
   PERFORM public.field_notice(recipient,'Cambio de visita','Revisa tu agenda. El plan, los gastos y las autorizaciones anteriores de esta visita requieren revisión.');
 END LOOP;
 RETURN NEW;
END $function$;

-- Technical visits use their own assigned consultant. No co-worker without a field plan.

CREATE OR REPLACE FUNCTION public.field_travel_before_control(p_action text, p_data jsonb DEFAULT '{}'::jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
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
    AND (e.technical_workspace_id IS NULL OR
      (e.technical_assignment_id IS NOT NULL AND e.technical_activity_id IS NOT NULL
       AND (e.assigned_worker_id=target OR (e.assigned_worker_id IS NULL AND EXISTS(
         SELECT 1 FROM public.facilitadores f2 WHERE f2.id=e.facilitador_id AND f2.user_id=target AND f2.activo)))
       AND EXISTS(SELECT 1 FROM public.app_user_access a WHERE a.user_id=target AND a.active AND a.role='facilitador_externo')))
    AND e.status::text NOT IN ('cancelled','canceled')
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
END $function$;

CREATE OR REPLACE FUNCTION public.save_field_visit(p_event uuid, p_version integer, p_request uuid, p_report jsonb)
 RETURNS field_visits
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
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
    AND (e.technical_workspace_id IS NULL OR
      (e.technical_assignment_id IS NOT NULL AND e.technical_activity_id IS NOT NULL
       AND (e.assigned_worker_id=uid OR (e.assigned_worker_id IS NULL AND EXISTS(
         SELECT 1 FROM public.facilitadores f2 WHERE f2.id=e.facilitador_id AND f2.user_id=uid AND f2.activo)))
       AND EXISTS(SELECT 1 FROM public.app_user_access a WHERE a.user_id=uid AND a.active AND a.role='facilitador_externo')))
    AND e.status::text NOT IN ('cancelled','canceled')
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
END $function$;

-- Keep one travel allowance per visit across technical executions and periods.
CREATE FUNCTION public.visit_expense_claimed(p_worker uuid,p_event text,p_skip text)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT EXISTS(
 SELECT FROM public.cuentas_cobro_facilitadores c
 WHERE c.id IS DISTINCT FROM p_skip AND c.estado NOT IN ('BORRADOR','RECHAZADA')
 AND (c.assigned_worker_id=p_worker OR c.facilitador_id=p_worker::text OR EXISTS(
   SELECT FROM public.facilitadores f WHERE f.user_id=p_worker AND f.id::text=c.facilitador_id))
 AND EXISTS(SELECT FROM jsonb_array_elements(c.detalles_actividades) d
   WHERE coalesce(d->>'event_id',d->>'evento_id')=p_event))
$$;
REVOKE ALL ON FUNCTION public.visit_expense_claimed(uuid,text,text) FROM PUBLIC,anon,authenticated;

CREATE OR REPLACE FUNCTION public.billable_work_internal(p_period text,p_facilitator uuid DEFAULT NULL,p_claim_id text DEFAULT NULL)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 WITH actor AS (SELECT CASE WHEN p_facilitator IS NULL THEN auth.uid()
   ELSE (SELECT user_id FROM public.facilitadores WHERE id=p_facilitator AND activo) END AS worker),
 rows_for_claim AS (
   SELECT item,ord,worker,(item->>'event_id')::uuid event_id,
     row_number() OVER(PARTITION BY item->>'event_id' ORDER BY ord) AS seq
   FROM jsonb_array_elements(public.work_items_before_field_visits(p_period,p_facilitator,p_claim_id))
   WITH ORDINALITY AS work(item,ord) CROSS JOIN actor
 )
 SELECT coalesce(jsonb_agg(CASE WHEN s.seq>1 OR s.worker IS NULL OR
     (s.item->>'technical_execution_id' IS NOT NULL AND public.visit_expense_claimed(s.worker,s.event_id::text,p_claim_id))
   THEN s.item ELSE s.item||jsonb_build_object(
      'transport_ceiling',public.travel_limit(s.event_id,s.worker,'transport'),
      'other_ceiling',public.travel_limit(s.event_id,s.worker,'other'),
      'travel_pending',EXISTS(SELECT FROM public.transport_requests r WHERE r.event_id=s.event_id
        AND r.worker_id=s.worker AND r.status='pending'))
   ||CASE WHEN v.revision IS NULL THEN '{}'::jsonb ELSE jsonb_build_object(
      'transport_amount',v.transport,'field_revision',v.revision,'transport_outbound',v.report->'outbound',
      'transport_return',v.report->'return','transport_payer',v.report->'payer') END END ORDER BY s.ord),'[]'::jsonb)
 FROM rows_for_claim s LEFT JOIN public.field_visits v ON s.event_id=v.event_id AND s.worker=v.worker_id AND v.invalidated_at IS NULL
$$;

CREATE OR REPLACE FUNCTION public.check_field_claim()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE person_id uuid; worker uuid; line jsonb; v public.field_visits; total numeric:=0; expected jsonb; candidates jsonb;
BEGIN
  IF NEW.estado='BORRADOR' OR (TG_OP='UPDATE' AND OLD.estado NOT IN ('BORRADOR','DEVUELTA','REQUIERE_DETALLES')
    AND NEW.detalles_actividades IS NOT DISTINCT FROM OLD.detalles_actividades
    AND NEW.total_viaticos IS NOT DISTINCT FROM OLD.total_viaticos) THEN RETURN NEW; END IF;
  SELECT f.user_id,f.id INTO worker,person_id FROM public.facilitadores f
    WHERE f.id::text=NEW.facilitador_id OR f.user_id::text=NEW.facilitador_id
    ORDER BY (f.id::text=NEW.facilitador_id) DESC LIMIT 1;
  worker:=coalesce(worker,NEW.assigned_worker_id);
  IF worker IS NULL THEN RETURN NEW; END IF;
  IF person_id IS NULL THEN SELECT id INTO person_id FROM public.facilitadores WHERE user_id=worker AND activo LIMIT 1; END IF;
  IF auth.role()<>'service_role' AND worker IS DISTINCT FROM auth.uid()
    AND coalesce(public.current_app_role(),'') NOT IN ('admin_operaciones','gerencia_general')
  THEN RAISE EXCEPTION 'Solo puedes presentar tu propia cuenta de cobro.'; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended(worker::text||':calendar_claim',8));
  FOR line IN SELECT jsonb_array_elements(NEW.detalles_actividades) LOOP
    IF line->>'technical_execution_id' IS NOT NULL THEN
      IF candidates IS NULL THEN candidates:=public.get_calendar_facilitator_work_items(NEW.periodo_mes_anio,person_id,NEW.id); END IF;
      SELECT value INTO expected FROM jsonb_array_elements(candidates)
       WHERE value->>'event_id'=coalesce(line->>'event_id',line->>'evento_id')
        AND value->>'technical_execution_id'=line->>'technical_execution_id';
      IF expected IS NULL THEN RAISE EXCEPTION 'Actualiza las ejecuciones de la visita técnica.'; END IF;
    END IF;
    SELECT * INTO v FROM public.field_visits WHERE worker_id=worker AND invalidated_at IS NULL
      AND event_id::text=coalesce(line->>'event_id',line->>'evento_id')
      AND (line->>'technical_execution_id' IS NULL OR expected->>'field_revision' IS NOT NULL);
    IF (line->>'field_revision') IS DISTINCT FROM v.revision::text
       OR coalesce((line->>'transport_amount')::numeric,0)<>coalesce(v.transport,0)
       OR (v.revision IS NULL AND line ?| ARRAY['transport_outbound','transport_return','transport_payer'])
       OR (v.revision IS NOT NULL AND (line->'transport_outbound' IS DISTINCT FROM v.report->'outbound'
         OR line->'transport_return' IS DISTINCT FROM v.report->'return' OR line->>'transport_payer' IS DISTINCT FROM v.report->>'payer'))
    THEN RAISE EXCEPTION 'Cambió el registro de transporte. Actualiza la cuenta antes de radicar.'; END IF;
    total:=total+coalesce(v.transport,0);
  END LOOP;
  IF NEW.total_viaticos<total THEN RAISE EXCEPTION 'Falta incluir el transporte declarado en la cuenta.'; END IF;
  RETURN NEW;
END $function$;

CREATE OR REPLACE FUNCTION public.enforce_travel_limit()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE worker uuid; line jsonb; event_ref uuid; amount numeric; transport numeric:=0; extra numeric:=0; seen uuid[]:='{}';
BEGIN
  IF NEW.estado IN ('BORRADOR','RECHAZADA') THEN RETURN NEW; END IF;
  IF TG_OP='UPDATE' AND OLD.estado NOT IN ('BORRADOR','RECHAZADA','DEVUELTA','REQUIERE_DETALLES')
     AND ROW(NEW.detalles_actividades,NEW.total_viaticos,NEW.facilitador_id,NEW.assigned_worker_id)
       IS NOT DISTINCT FROM ROW(OLD.detalles_actividades,OLD.total_viaticos,OLD.facilitador_id,OLD.assigned_worker_id)
     THEN RETURN NEW; END IF;
  SELECT f.user_id INTO worker FROM public.facilitadores f WHERE f.id::text=NEW.facilitador_id OR f.user_id::text=NEW.facilitador_id
    ORDER BY (f.id::text=NEW.facilitador_id) DESC LIMIT 1;
  worker:=coalesce(worker,NEW.assigned_worker_id);
  IF worker IS NULL AND NEW.total_viaticos<>0 THEN RAISE EXCEPTION 'Vincula la cuenta antes de cobrar viáticos.'; END IF;
  FOR line IN SELECT jsonb_array_elements(NEW.detalles_actividades) LOOP

    IF coalesce(line->>'event_id',line->>'evento_id','') !~* '^[a-f0-9-]{36}$' THEN CONTINUE; END IF;
    event_ref:=coalesce(line->>'event_id',line->>'evento_id')::uuid;
    IF event_ref=ANY(seen) OR public.visit_expense_claimed(worker,event_ref::text,NEW.id) THEN
      IF coalesce((line->>'transport_amount')::numeric,0)<>0 THEN RAISE EXCEPTION 'Ya hay transporte para esta visita.'; END IF;
      CONTINUE;
    END IF;
    seen:=array_append(seen,event_ref);
    IF EXISTS(SELECT 1 FROM public.transport_requests WHERE event_id=event_ref AND worker_id=worker AND status='pending') THEN
      RAISE EXCEPTION 'Hay una solicitud pendiente. Espera la decisión o retírala antes de radicar.';
    END IF;
    amount:=coalesce((line->>'transport_amount')::numeric,0);
    IF amount>public.travel_limit(event_ref,worker,'transport') THEN
      RAISE EXCEPTION 'El transporte supera el valor autorizado. Solicita aprobación al encargado.'; END IF;
    transport:=transport+amount;
    extra:=extra+public.travel_limit(event_ref,worker,'other');
  END LOOP;
  IF NEW.total_viaticos IS NULL OR NEW.total_viaticos<transport OR NEW.total_viaticos>transport+extra THEN
    RAISE EXCEPTION 'Los otros viáticos también requieren autorización independiente.'; END IF;
  RETURN NEW;
END $function$;

-- Round assigned field work to a whole peso per visit. Preserve historical claims.

CREATE OR REPLACE FUNCTION public.guard_facilitator_calendar_claim()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE fee numeric; actor_role text;person uuid;item jsonb;candidate jsonb;available jsonb;canonical_items jsonb:='[]'::jsonb;event_id text;unit_key text;hours numeric;rate numeric;expected_hours numeric;honorarios numeric:=0;total_hours numeric:=0;seen text[]:='{}';
BEGIN
  actor_role:=public.current_app_role();
  IF auth.role()='service_role' THEN RETURN CASE WHEN TG_OP='DELETE' THEN OLD ELSE NEW END; END IF;
  IF actor_role IS NULL THEN RAISE EXCEPTION 'No tienes acceso activo.'; END IF;
  IF TG_OP='DELETE' THEN
    IF OLD.estado<>'BORRADOR' THEN RAISE EXCEPTION 'Conserva el historial de la cuenta presentada; borrarla permitiría volver a cobrar el mismo trabajo.'; END IF;
    IF actor_role IN ('gerencia_general','admin_operaciones') OR OLD.assigned_worker_id=auth.uid() OR EXISTS(SELECT 1 FROM public.facilitadores f WHERE f.user_id=auth.uid() AND OLD.facilitador_id IN (f.id::text,auth.uid()::text)) THEN RETURN OLD; END IF;
    RAISE EXCEPTION 'Solo puedes retirar tus propios borradores.';
  END IF;
  IF TG_OP='UPDATE' AND OLD.estado='PAGADA' AND ROW(NEW.estado,NEW.id,NEW.numero_consecutivo,NEW.facilitador_id,NEW.assigned_worker_id,NEW.periodo_mes_anio,NEW.total_horas,NEW.total_honorarios,NEW.total_viaticos,NEW.total_liquidado,NEW.detalles_actividades) IS DISTINCT FROM ROW(OLD.estado,OLD.id,OLD.numero_consecutivo,OLD.facilitador_id,OLD.assigned_worker_id,OLD.periodo_mes_anio,OLD.total_horas,OLD.total_honorarios,OLD.total_viaticos,OLD.total_liquidado,OLD.detalles_actividades) THEN RAISE EXCEPTION 'La cuenta pagada conserva su estado, trabajo y valores; registra una corrección contable separada.'; END IF;
  IF NEW.estado='PAGADA' AND (TG_OP='INSERT' OR OLD.estado NOT IN ('APROBADA','PAGADA')) THEN RAISE EXCEPTION 'Aprueba la cuenta antes de registrar su pago.'; END IF;
  IF actor_role IN ('gerencia_general','admin_operaciones') THEN RETURN NEW; END IF;
  SELECT f.id INTO person FROM public.facilitadores f WHERE f.user_id=auth.uid() AND f.activo;
  IF person IS NULL THEN RAISE EXCEPTION 'La ficha del facilitador no está activa.'; END IF;
  IF NEW.assigned_worker_id IS DISTINCT FROM auth.uid() OR NEW.facilitador_id NOT IN (person::text,auth.uid()::text) THEN RAISE EXCEPTION 'Solo puedes presentar tu propia cuenta de cobro.'; END IF;
  IF NEW.estado NOT IN ('BORRADOR','RADICADA') THEN RAISE EXCEPTION 'La revisión y el pago corresponden a Operaciones.'; END IF;
  IF TG_OP='UPDATE' AND OLD.estado NOT IN ('BORRADOR','DEVUELTA','REQUIERE_DETALLES') THEN RAISE EXCEPTION 'La cuenta ya fue presentada; conserva su revisión.'; END IF;
  NEW.facilitador_id:=person::text;
  NEW.revisado_por:=NULL;NEW.revisado_por_id:=NULL;NEW.fecha_revision:=NULL;
  PERFORM pg_advisory_xact_lock(hashtextextended(auth.uid()::text||':calendar_claim',8));
  available:=public.get_calendar_facilitator_work_items(NEW.periodo_mes_anio,person,NEW.id);
  FOR item IN SELECT value FROM jsonb_array_elements(COALESCE(NEW.detalles_actividades,'[]'::jsonb)) LOOP
    event_id:=COALESCE(item->>'event_id',item->>'evento_id');
    unit_key:=event_id||':'||COALESCE(item->>'technical_execution_id','');
    IF event_id IS NULL OR unit_key=ANY(seen) THEN RAISE EXCEPTION 'Cada actividad debe tener una referencia única del calendario.'; END IF;
    seen:=array_append(seen,unit_key);
    SELECT value INTO candidate FROM jsonb_array_elements(available) WHERE value->>'event_id'=event_id AND COALESCE(value->>'technical_execution_id','')=COALESCE(item->>'technical_execution_id','');
    IF candidate IS NULL OR candidate->>'eligible'<>'true' THEN RAISE EXCEPTION 'La actividad no tiene trabajo propio reconocido o una visita completada disponible.'; END IF;
    hours:=COALESCE(NULLIF(item->>'horas','')::numeric,NULLIF(item->>'duracion_horas','')::numeric);rate:=NULLIF(item->>'tarifa_hora','')::numeric;
    expected_hours:=(candidate->>'horas')::numeric;
    IF hours IS NULL OR rate IS NULL OR hours<=0 OR rate<0 OR rate>1000000000 OR abs(hours-expected_hours)>0.0001 THEN RAISE EXCEPTION 'Revisa horas y tarifa contra la actividad del calendario.'; END IF;
    IF candidate->>'rate_source'='technical_assignment' AND abs(rate-(candidate->>'tarifa_hora')::numeric)>0.0001 THEN RAISE EXCEPTION 'Conserva la tarifa pactada de la asignación técnica.'; END IF;
    fee:=hours*rate;
    IF candidate->>'rate_source'='field_plan' THEN
      IF rate IS DISTINCT FROM (candidate->>'tarifa_hora')::numeric THEN RAISE EXCEPTION 'Conserva la tarifa del plan.'; END IF;
      hours:=expected_hours;
      fee:=round(round(hours*60)*rate/60);
    END IF;
    IF abs(COALESCE(NULLIF(item->>'subtotal','')::numeric,-1)-fee)>0.01 THEN RAISE EXCEPTION 'El subtotal no corresponde a las horas y tarifa declaradas.'; END IF;
    IF EXISTS(SELECT 1 FROM public.cuentas_cobro_facilitadores c WHERE c.id<>NEW.id AND (c.assigned_worker_id=auth.uid() OR c.facilitador_id IN (person::text,auth.uid()::text)) AND c.estado NOT IN ('BORRADOR','RECHAZADA') AND EXISTS(SELECT 1 FROM jsonb_array_elements(c.detalles_actividades) d WHERE COALESCE(d->>'event_id',d->>'evento_id')=event_id AND (COALESCE(d->>'technical_execution_id','')='' OR d->>'technical_execution_id'=COALESCE(item->>'technical_execution_id','')))) THEN RAISE EXCEPTION 'La actividad ya figura en otra cuenta presentada, incluso si pertenece a otro período.'; END IF;
    total_hours:=total_hours+hours;honorarios:=honorarios+fee;
    canonical_items:=canonical_items||jsonb_build_array(item||candidate||jsonb_build_object('tarifa_hora',rate,'subtotal',fee));
  END LOOP;
  IF NEW.estado='RADICADA' AND cardinality(seen)=0 THEN RAISE EXCEPTION 'Selecciona actividades propias antes de radicar.'; END IF;
  IF NEW.total_viaticos<0 OR abs(NEW.total_horas-total_hours)>0.0001 OR abs(NEW.total_honorarios-honorarios)>0.01 OR abs(NEW.total_liquidado-(honorarios+NEW.total_viaticos))>0.01 THEN RAISE EXCEPTION 'Revisa los totales de la cuenta de cobro.'; END IF;
  NEW.detalles_actividades:=canonical_items;
  RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION public.check_plan_claim()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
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
     OR abs(coalesce((entry->>'subtotal')::numeric,-1)-round(plan.minutes*plan.hourly_rate::numeric/60))>0.01
     OR to_char(ev.start_time AT TIME ZONE 'America/Bogota','YYYY-MM') IS DISTINCT FROM NEW.periodo_mes_anio
     OR (ev.start_time AT TIME ZONE 'America/Bogota')::date>(now() AT TIME ZONE 'America/Bogota')::date
     THEN RAISE EXCEPTION 'Actualiza los minutos, la visita y la tarifa del plan individual.'; END IF;
 END LOOP;
 RETURN NEW;
END $function$;

CREATE OR REPLACE FUNCTION public.field_plan_budget_before_line(ev calendar_events, lock_quote boolean)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE qid uuid; limits jsonb; committed jsonb;
BEGIN
  qid:=ev.cotizacion_id;
  IF qid IS NULL AND nullif(btrim(ev.consecutivo_siggy),'') IS NOT NULL THEN
    SELECT (array_agg(id))[1] INTO qid FROM public.cotizaciones
      WHERE codigo_consecutivo=ev.consecutivo_siggy HAVING count(*)=1;
  END IF;
  IF qid IS NULL THEN RETURN NULL; END IF;
  IF lock_quote THEN
    PERFORM pg_advisory_xact_lock(hashtextextended(qid::text||':field_budget',9));
  END IF;
  SELECT jsonb_build_object('quote',q.id,'fees',q.subtotal_honorarios,'travel',q.costo_transporte,
    'minutes',public.service_team_minutes(q.propuesta_economica_payload->'matriz_presupuesto'))
  INTO limits FROM public.cotizaciones q
    WHERE q.id=qid AND public.quotation_accepted(q.id) AND q.subtotal_honorarios>=0 AND q.costo_transporte>=0;
  IF limits IS NULL THEN RETURN NULL; END IF;
  SELECT jsonb_build_object(
    'other_fee_minutes',coalesce(sum(round(p.minutes::numeric*p.hourly_rate/60)*60) FILTER (WHERE e.id<>ev.id),0),
    'other_travel',coalesce(sum(greatest(p.travel_estimate,public.travel_limit(e.id,p.worker_id,'transport'))) FILTER (WHERE e.id<>ev.id),0),
    'other_minutes',coalesce(sum(p.minutes) FILTER (WHERE e.id<>ev.id),0),
    'current_fee_minutes',coalesce(sum(round(p.minutes::numeric*p.hourly_rate/60)*60) FILTER (WHERE e.id=ev.id),0),
    'current_travel',coalesce(sum(greatest(p.travel_estimate,public.travel_limit(e.id,p.worker_id,'transport'))) FILTER (WHERE e.id=ev.id),0),
    'current_minutes',coalesce(sum(p.minutes) FILTER (WHERE e.id=ev.id),0))
  INTO committed
  FROM public.calendar_events e JOIN public.field_plans p ON p.event_id=e.id AND p.invalidated_at IS NULL
  JOIN public.facilitadores f ON f.user_id=p.worker_id AND f.activo
  JOIN public.app_user_access a ON a.user_id=f.user_id AND a.active
  JOIN public.cotizaciones q ON q.id=qid
  WHERE e.technical_workspace_id IS NULL AND e.status::text NOT IN ('cancelled','canceled')
    AND public.field_member(e,p.worker_id,f.id,true)
    AND (e.cotizacion_id=qid OR (e.cotizacion_id IS NULL AND nullif(btrim(q.codigo_consecutivo),'') IS NOT NULL
      AND e.consecutivo_siggy=q.codigo_consecutivo
      AND NOT EXISTS(SELECT 1 FROM public.cotizaciones other WHERE other.codigo_consecutivo=q.codigo_consecutivo AND other.id<>qid)));
  RETURN limits||committed;
END $function$;

CREATE OR REPLACE FUNCTION public.line_plan_list_before_totals(p_line text)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE plans jsonb;
BEGIN
  plans:=public.line_plan_list_before_field(p_line);
  IF p_line IS DISTINCT FROM 'LUDICA_VIVENCIAL' OR plans='[]'::jsonb THEN RETURN plans; END IF;
  RETURN (
    WITH scoped AS (
      SELECT item,ord,(item->>'id')::uuid AS id FROM jsonb_array_elements(plans) WITH ORDINALITY t(item,ord)
    ), commitments AS (
      SELECT s.id, jsonb_build_object('minutes',sum(p.minutes),
        'fees',sum(round(p.minutes::numeric*p.hourly_rate/60)),'travel',sum(greatest(p.travel_estimate,public.travel_limit(e.id,p.worker_id,'transport')))) AS amounts
      FROM public.field_plans p JOIN public.calendar_events e ON e.id=p.event_id
      JOIN public.facilitadores f ON f.user_id=p.worker_id AND f.activo
      JOIN public.app_user_access a ON a.user_id=f.user_id AND a.active
      JOIN scoped s ON e.cotizacion_id=s.id OR (e.cotizacion_id IS NULL
        AND e.consecutivo_siggy=s.item->>'code' AND nullif(trim(e.consecutivo_siggy),'') IS NOT NULL
        AND NOT EXISTS(SELECT FROM public.cotizaciones q WHERE q.codigo_consecutivo=e.consecutivo_siggy AND q.id<>s.id))
      WHERE p.invalidated_at IS NULL AND e.technical_workspace_id IS NULL
        AND e.status::text NOT IN ('cancelled','canceled') AND public.field_member(e,p.worker_id,f.id,true)
      GROUP BY s.id
    )
    SELECT jsonb_agg(CASE WHEN c.id IS NULL THEN s.item ELSE s.item||jsonb_build_object('field',c.amounts) END ORDER BY s.ord)
    FROM scoped s LEFT JOIN commitments c ON c.id=s.id
  );
END $function$;

CREATE OR REPLACE FUNCTION public.field_control()
 RETURNS TABLE(event_id uuid, quote_id uuid, plans bigint, unread bigint, withdrawn bigint, missing bigint, fees numeric, estimate numeric, reports bigint, spent numeric, over_limit bigint, duplicates bigint, pending bigint, claims bigint, claimed_fees numeric, claimed_transport numeric, paid numeric)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
 IF auth.uid() IS NULL OR coalesce(public.current_app_role()::text,'') NOT IN ('gerencia_general','admin_operaciones')
   THEN RAISE EXCEPTION 'Solo Operaciones y Gerencia pueden conciliar visitas.'; END IF;
 RETURN QUERY
 WITH assignments AS (
   SELECT p.event_id,count(*) FILTER(WHERE p.invalidated_at IS NULL) AS plans,
     count(*) FILTER(WHERE p.invalidated_at IS NULL AND p.acknowledged_at IS NULL) AS unread,
     count(*) FILTER(WHERE p.invalidated_at IS NOT NULL) AS withdrawn,
     sum(round(p.minutes*p.hourly_rate::numeric/60)) FILTER(WHERE p.invalidated_at IS NULL) AS fees,
     sum(p.travel_estimate::numeric) FILTER(WHERE p.invalidated_at IS NULL) AS estimate
   FROM public.field_plans p JOIN public.calendar_events e ON e.id=p.event_id
   JOIN public.facilitadores f ON f.user_id=p.worker_id AND f.activo
   WHERE public.field_member(e,p.worker_id,f.id,true) GROUP BY p.event_id
 ), rides AS (
   SELECT v.event_id,v.worker_id,v.transport,
     nullif(lower(regexp_replace(btrim(v.report->>'origin'),'[[:space:]]+',' ','g')),'') AS origin,
     (v.report->>'outbound')::numeric AS outbound,(v.report->>'return')::numeric AS inbound
   FROM public.field_visits v WHERE v.invalidated_at IS NULL
 ), compared AS (
   SELECT r.*,count(*) OVER (PARTITION BY r.event_id,r.origin,r.outbound,r.inbound) AS matches
   FROM rides r
 ), expenses AS (
   SELECT r.event_id,count(*) AS reports,sum(r.transport) AS spent,
     count(*) FILTER(WHERE r.transport>0 AND r.transport>public.travel_limit(r.event_id,r.worker_id,'transport')) AS over_limit,
     count(*) FILTER(WHERE r.origin IS NOT NULL AND r.transport>0 AND r.matches>1) AS duplicates
   FROM compared r GROUP BY r.event_id
 ), requests AS (
   SELECT t.event_id,count(*) AS pending FROM public.transport_requests t
   WHERE t.status='pending' AND t.invalidated_at IS NULL GROUP BY t.event_id
 ), lines AS (
   SELECT c.id,c.estado,coalesce(nullif(d->>'event_id',''),d->>'evento_id') AS visit,
     CASE WHEN jsonb_typeof(d->'subtotal')='number' THEN (d->>'subtotal')::numeric END AS fee,
     CASE WHEN jsonb_typeof(d->'transport_amount')='number' THEN (d->>'transport_amount')::numeric END AS travel
   FROM public.cuentas_cobro_facilitadores c CROSS JOIN LATERAL jsonb_array_elements(c.detalles_actividades) d
   WHERE c.estado IN ('RADICADA','EN_REVISION','APROBADA','PAGADA')
 ), billed AS (
   SELECT l.visit,count(DISTINCT l.id) AS claims,sum(l.fee) AS fees,sum(l.travel) AS travel,
     sum(coalesce(l.fee,0)+coalesce(l.travel,0)) FILTER(WHERE l.estado='PAGADA') AS paid
   FROM lines l GROUP BY l.visit
 ), codes AS (
   SELECT q.codigo_consecutivo,(array_agg(q.id))[1] AS id FROM public.cotizaciones q
   WHERE nullif(btrim(q.codigo_consecutivo),'') IS NOT NULL GROUP BY q.codigo_consecutivo HAVING count(*)=1
 )
 SELECT e.id,coalesce(e.cotizacion_id,k.id),coalesce(a.plans,0),coalesce(a.unread,0),coalesce(a.withdrawn,0),
   CASE WHEN e.technical_workspace_id IS NULL THEN
     (SELECT count(*) FROM unnest(e.co_workers) AS team(worker)
       WHERE team.worker IS DISTINCT FROM e.assigned_worker_id AND NOT EXISTS(
         SELECT 1 FROM public.field_plans fp WHERE fp.event_id=e.id AND fp.worker_id=team.worker AND fp.invalidated_at IS NULL))
     ELSE 0::bigint END,
   a.fees,a.estimate,x.reports,x.spent,coalesce(x.over_limit,0),coalesce(x.duplicates,0),
   coalesce(t.pending,0),b.claims,b.fees,b.travel,b.paid
 FROM public.calendar_events e
 LEFT JOIN codes k ON e.cotizacion_id IS NULL AND k.codigo_consecutivo=e.consecutivo_siggy
 LEFT JOIN assignments a ON a.event_id=e.id
 LEFT JOIN expenses x ON x.event_id=e.id
 LEFT JOIN requests t ON t.event_id=e.id
 LEFT JOIN billed b ON b.visit=e.id::text
 WHERE (e.status::text NOT IN ('cancelled','canceled') AND
    (a.event_id IS NOT NULL OR x.event_id IS NOT NULL OR t.event_id IS NOT NULL OR
     (e.technical_workspace_id IS NULL AND cardinality(e.co_workers)>0))) OR b.claims>0
 ORDER BY e.id;
END $function$;

CREATE OR REPLACE FUNCTION public.check_quote_decision()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
BEGIN
  IF EXISTS(SELECT FROM public.quotation_decisions WHERE quote_id=NEW.quote_id AND NOT approved AND retired_at IS NULL) THEN
    RAISE EXCEPTION 'Esta versión figura como no aprobada. Revisa la decisión en el cotizador.';
  END IF;
  RETURN NEW;
END $function$;

CREATE OR REPLACE FUNCTION public.quotation_acceptance_history(p_code text)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE q public.cotizaciones; d public.quotation_decisions; s public.service_scopes; b public.service_briefs;
BEGIN
  IF public.is_admin_operaciones() IS NOT TRUE THEN RAISE EXCEPTION 'Acceso denegado.'; END IF;
  SELECT * INTO STRICT q FROM public.cotizaciones WHERE codigo_consecutivo=p_code;
  SELECT * INTO d FROM public.quotation_decisions WHERE quote_id=q.id AND retired_at IS NULL;
  SELECT * INTO s FROM public.service_scopes WHERE quote_id=q.id;
  SELECT * INTO b FROM public.service_briefs WHERE quote_id=q.id;
  RETURN jsonb_build_object('accepted',public.quotation_accepted(q.id),'available',q.estado::text='DESPACHADO'
    AND d.approved IS DISTINCT FROM false AND NOT COALESCE(q.requires_financial_review,true) AND public.quotation_available_for_acceptance(q.id),
    'id',q.id,'revision',q.actualizado_en,'scopeRevision',coalesce(s.revision,0),'line',q.linea_operativa,
    'decision',d.approved,'manual',coalesce(d.manual_delivery AND d.approved,false),'resource',b.resource,
    'hours',coalesce(b.hours,round(public.service_team_minutes(q.propuesta_economica_payload->'matriz_presupuesto')::numeric/60,4)),
    'total',q.total_propuesta,'vat',q.valor_iva,'net',q.total_propuesta-q.valor_iva,'arl',q.canal::text='ARL_SURA',
    'responses',COALESCE((SELECT jsonb_agg(to_jsonb(a) ORDER BY a.accepted_at) FROM public.quotation_acceptances a WHERE a.quote_id=q.id),'[]'::jsonb));
END $function$;

CREATE OR REPLACE FUNCTION public.decide_quote(p_id uuid, p_revision timestamp with time zone, p_actor uuid, p_approved boolean, p_hours numeric, p_retention numeric, p_scope_revision integer)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE q public.cotizaciones; s public.service_scopes; b public.service_briefs; d public.quotation_decisions;
  net numeric; minutes bigint; manual boolean; result jsonb;
BEGIN
  IF p_approved IS NULL OR NOT EXISTS(SELECT FROM public.app_user_access WHERE user_id=p_actor AND active
       AND role IN ('gerencia_general','admin_operaciones')) THEN RAISE EXCEPTION 'Acceso denegado.'; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended(public.quotation_family(p_id)::text,2));
  SELECT * INTO STRICT q FROM public.cotizaciones WHERE id=p_id FOR UPDATE;
  SELECT * INTO d FROM public.quotation_decisions WHERE quote_id=q.id;
  IF d.approved IS TRUE AND p_approved THEN RETURN jsonb_build_object('accepted',true,'id',q.id); END IF;
  IF q.actualizado_en IS DISTINCT FROM p_revision OR q.estado::text NOT IN ('BORRADOR_IA','APROBADO_LIDER','DESPACHADO')
    OR q.requires_financial_review IS NOT FALSE OR q.propuesta_tecnica_payload->'flujo_presupuesto' IS DISTINCT FROM 'true'::jsonb
    OR NOT public.quotation_available_for_acceptance(q.id) THEN
    RAISE EXCEPTION 'La versión cambió o está cerrada. Vuelve a abrirla antes de decidir.';
  END IF;
  manual:=q.estado::text<>'DESPACHADO';
  IF manual AND EXISTS(SELECT FROM public.quotation_acceptance_links WHERE quote_id=q.id) THEN
    RAISE EXCEPTION 'Hay un envío en curso. Termínalo antes de registrar la respuesta.';
  END IF;
  IF NOT p_approved AND (public.quotation_accepted(q.id) OR d.approved IS TRUE) THEN
    RAISE EXCEPTION 'La cotización ya fue aceptada. No se puede rechazar.';
  END IF;
  INSERT INTO public.quotation_decisions(quote_id,approved,actor,quote_revision,manual_delivery)
    VALUES(q.id,p_approved,p_actor,q.actualizado_en,manual)
    ON CONFLICT(quote_id) DO UPDATE SET retired_at=NULL,approved=excluded.approved,actor=excluded.actor,
      quote_revision=excluded.quote_revision,manual_delivery=excluded.manual_delivery,decided_at=now();
  IF NOT p_approved THEN RETURN jsonb_build_object('accepted',false,'id',q.id); END IF;
  net:=round(q.total_propuesta-q.valor_iva,2);
  IF net IS NULL OR net<=0 OR net<>q.base_gravable OR q.empresa_id IS NULL THEN
    RAISE EXCEPTION 'Revisa la empresa y los totales de la cotización.';
  END IF;
  SELECT * INTO s FROM public.service_scopes WHERE quote_id=q.id;
  IF coalesce(s.revision,0) IS DISTINCT FROM p_scope_revision OR (s.beneficiary IS NOT NULL AND s.beneficiary<>q.empresa_id)
    THEN RAISE EXCEPTION 'El alcance o la empresa cambió. Actualiza la ficha.'; END IF;
  SELECT * INTO b FROM public.service_briefs WHERE quote_id=q.id;
  IF b.id IS NOT NULL AND b.resource<>net THEN
    RAISE EXCEPTION 'La versión tiene un presupuesto anterior autorizado por otro monto. Abre una nueva versión para usar el total sin IVA.';
  END IF;
  IF b.id IS NULL THEN
    minutes:=public.service_team_minutes(q.propuesta_economica_payload->'matriz_presupuesto');
    IF minutes IS NOT NULL THEN p_hours:=round(minutes::numeric/60,4); END IF;
    IF p_hours IS NULL OR p_hours<=0 OR p_hours<>round(p_hours,4) THEN RAISE EXCEPTION 'Confirma las horas del equipo.'; END IF;
    INSERT INTO public.service_briefs(quote_id,payer,beneficiary,kind,modality,service_type,description,
      base,vat,withholding_pct,resource,hours,approved_by,full_net_handoff)
    VALUES(q.id,coalesce(s.payer,q.empresa_id),q.empresa_id,coalesce(s.kind,'single'),s.modality,
      coalesce(s.service_type,left(q.tematica,160)),coalesce(s.description,q.tematica),
      net,q.valor_iva,p_retention,net,p_hours,p_actor,true);
  END IF;
  -- Use the existing closed-version lifecycle. Do not fabricate mail receipts or PDF links.
  IF manual THEN
    UPDATE public.cotizaciones SET estado='DESPACHADO' WHERE id=q.id
      RETURNING * INTO q;
    IF q.total_propuesta-q.valor_iva<>net THEN RAISE EXCEPTION 'Cambió el importe. Revisa la versión.'; END IF;
  END IF;
  IF NOT public.quotation_accepted(q.id) THEN
    PERFORM public.save_quotation_acceptance(q.id,'empresa','interno',p_actor,'Aprobación de la empresa confirmada manualmente en el cotizador');
    IF q.canal::text='ARL_SURA' THEN
      PERFORM public.save_quotation_acceptance(q.id,'arl','interno',p_actor,'Aprobación de la ARL confirmada manualmente en el cotizador');
    END IF;
  END IF;
  IF NOT public.quotation_accepted(q.id) THEN RAISE EXCEPTION 'No se pudo confirmar la aceptación.'; END IF;
  PERFORM public.enqueue_accepted_quotation(q.id);
  RETURN jsonb_build_object('id',q.id,'accepted',true,'total',q.total_propuesta,'net',net);
END $function$;

COMMIT;
