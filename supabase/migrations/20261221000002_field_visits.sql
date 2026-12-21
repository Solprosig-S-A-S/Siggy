BEGIN;

-- A receipt belongs to the person who actually paid. A quote or a vehicle
-- shared by several workers does not create a claim for everyone.
CREATE TABLE public.field_visits (
  event_id uuid NOT NULL REFERENCES public.calendar_events(id) ON DELETE RESTRICT,
  worker_id uuid NOT NULL,
  revision integer NOT NULL CHECK(revision>0),
  request_id uuid NOT NULL,
  report jsonb NOT NULL,
  transport numeric(14,2) NOT NULL CHECK(transport>=0),
  recorded_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY(event_id,worker_id)
);
ALTER TABLE public.field_visits ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.field_visits FROM PUBLIC,anon,authenticated;
GRANT SELECT ON public.field_visits TO authenticated;
CREATE POLICY field_visits_read ON public.field_visits FOR SELECT TO authenticated
  USING (public.current_app_role() IN ('gerencia_general','admin_operaciones')
    OR (worker_id=auth.uid() AND public.current_app_role() IS NOT NULL));

CREATE FUNCTION public.save_field_visit(p_event uuid,p_version integer,p_request uuid,p_report jsonb)
RETURNS public.field_visits LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE
  uid uuid:=auth.uid(); person uuid; previous public.field_visits; saved public.field_visits;
  leg text; amount numeric:=0; file text;
BEGIN
  IF uid IS NULL OR public.current_app_role() IS NULL THEN RAISE EXCEPTION 'Acceso inactivo.'; END IF;
  SELECT f.id INTO person FROM public.facilitadores f WHERE f.user_id=uid AND f.activo;
  IF person IS NULL OR p_request IS NULL OR p_version IS NULL THEN RAISE EXCEPTION 'Revisa la ficha y la versión del registro.'; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended(uid::text||':calendar_claim',8));
  SELECT * INTO previous FROM public.field_visits WHERE event_id=p_event AND worker_id=uid;
  IF previous.request_id=p_request AND previous.report=p_report THEN RETURN previous; END IF;
  IF coalesce(previous.revision,0)<>p_version OR previous.request_id=p_request THEN
    RAISE EXCEPTION 'Otra sesión cambió el registro. Revisa la versión de SIGGY.';
  END IF;
  PERFORM 1 FROM public.calendar_events e WHERE e.id=p_event
    AND e.technical_workspace_id IS NULL AND e.status::text NOT IN ('cancelled','canceled')
    AND (e.assigned_worker_id=uid OR (e.assigned_worker_id IS NULL AND e.facilitador_id=person))
    AND (e.facilitador_id IS NULL OR e.facilitador_id=person)
    AND (e.start_time AT TIME ZONE 'America/Bogota')::date <= (now() AT TIME ZONE 'America/Bogota')::date
    FOR SHARE;
  IF NOT FOUND THEN RAISE EXCEPTION 'La visita debe estar vigente y asignada a tu cuenta.'; END IF;
  IF EXISTS(SELECT 1 FROM public.cuentas_cobro_facilitadores c,
      LATERAL jsonb_array_elements(c.detalles_actividades) d
      WHERE (c.assigned_worker_id=uid OR c.facilitador_id IN (person::text,uid::text))
        AND c.estado NOT IN ('BORRADOR','RECHAZADA','DEVUELTA','REQUIERE_DETALLES')
        AND coalesce(d->>'event_id',d->>'evento_id')=p_event::text)
  THEN RAISE EXCEPTION 'La visita ya está incluida en una cuenta presentada.'; END IF;
  IF p_report IS NULL OR jsonb_typeof(p_report)<>'object' OR length(p_report::text)>24000
     OR coalesce(p_report->>'payer','') NOT IN ('personal','company','shared','none')
     OR jsonb_typeof(coalesce(p_report->'files','[]'))<>'array'
     OR jsonb_typeof(coalesce(p_report->'attendance','[]'))<>'array'
     OR p_report - ARRAY['payer','outbound','return','origin','notes','arrival','attendance','files','incident','customer','inventory','journey'] <> '{}' THEN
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
      request_id=excluded.request_id,report=excluded.report,transport=excluded.transport,recorded_at=now()
    RETURNING * INTO saved;
  RETURN saved;
END $$;
REVOKE ALL ON FUNCTION public.save_field_visit(uuid,integer,uuid,jsonb) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.save_field_visit(uuid,integer,uuid,jsonb) TO authenticated;

-- Keep the reviewed technical work list and the existing access checks.
ALTER FUNCTION public.get_calendar_facilitator_work_items(text,uuid,text) RENAME TO work_items_before_field_visits;
REVOKE ALL ON FUNCTION public.work_items_before_field_visits(text,uuid,text) FROM PUBLIC,anon,authenticated;
CREATE FUNCTION public.get_calendar_facilitator_work_items(p_period text,p_facilitator uuid DEFAULT NULL,p_claim_id text DEFAULT NULL)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
  SELECT coalesce(jsonb_agg(CASE WHEN v.revision IS NULL THEN item ELSE
     item||jsonb_build_object('transport_amount',v.transport,'field_revision',v.revision,
       'transport_outbound',v.report->'outbound','transport_return',v.report->'return','transport_payer',v.report->'payer') END
     ORDER BY ord),'[]'::jsonb)
  FROM jsonb_array_elements(public.work_items_before_field_visits(p_period,p_facilitator,p_claim_id))
    WITH ORDINALITY AS work(item,ord)
  LEFT JOIN public.field_visits v ON v.event_id::text=item->>'event_id'
    AND item->>'technical_execution_id' IS NULL
    AND v.worker_id=CASE WHEN p_facilitator IS NULL THEN auth.uid()
      ELSE (SELECT f.user_id FROM public.facilitadores f WHERE f.id=p_facilitator) END
$$;
CREATE OR REPLACE FUNCTION public.get_my_calendar_work_items(p_period text) RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
  SELECT public.get_calendar_facilitator_work_items(p_period,NULL,NULL)
$$;
REVOKE ALL ON FUNCTION public.get_calendar_facilitator_work_items(text,uuid,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.get_calendar_facilitator_work_items(text,uuid,text) TO authenticated;

-- Validate the client's preview before the existing trigger canonicalizes its details.
CREATE FUNCTION public.check_field_claim() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE worker uuid; line jsonb; v public.field_visits; total numeric:=0;
BEGIN
  IF NEW.estado='BORRADOR' OR (TG_OP='UPDATE' AND OLD.estado NOT IN ('BORRADOR','DEVUELTA','REQUIERE_DETALLES')
    AND NEW.detalles_actividades IS NOT DISTINCT FROM OLD.detalles_actividades
    AND NEW.total_viaticos IS NOT DISTINCT FROM OLD.total_viaticos) THEN RETURN NEW; END IF;
  SELECT f.user_id INTO worker FROM public.facilitadores f
    WHERE f.id::text=NEW.facilitador_id OR f.user_id::text=NEW.facilitador_id
    ORDER BY (f.id::text=NEW.facilitador_id) DESC LIMIT 1;
  worker:=coalesce(worker,NEW.assigned_worker_id);
  IF worker IS NULL THEN RETURN NEW; END IF;
  IF auth.role()<>'service_role' AND worker IS DISTINCT FROM auth.uid()
    AND coalesce(public.current_app_role(),'') NOT IN ('admin_operaciones','gerencia_general')
  THEN RAISE EXCEPTION 'Solo puedes presentar tu propia cuenta de cobro.'; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended(worker::text||':calendar_claim',8));
  FOR line IN SELECT jsonb_array_elements(NEW.detalles_actividades) LOOP
    SELECT * INTO v FROM public.field_visits WHERE worker_id=worker
      AND event_id::text=coalesce(line->>'event_id',line->>'evento_id') AND line->>'technical_execution_id' IS NULL;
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
END $$;
REVOKE ALL ON FUNCTION public.check_field_claim() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER check_field_claim BEFORE INSERT OR UPDATE ON public.cuentas_cobro_facilitadores
  FOR EACH ROW EXECUTE FUNCTION public.check_field_claim();
COMMIT;
