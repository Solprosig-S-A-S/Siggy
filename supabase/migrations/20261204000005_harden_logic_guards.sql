BEGIN;

-- 1. Enforce financial review for all non-commercial profiles (both Línea A and Línea B)
CREATE OR REPLACE FUNCTION public.guard_quotation_economic_review() RETURNS trigger
LANGUAGE plpgsql SET search_path=public AS $$
BEGIN
  IF public.current_app_role() IS NOT NULL AND NOT public.app_can_see_economics(NEW.linea_operativa::text) THEN
    IF TG_OP='INSERT' THEN
      NEW.requires_financial_review:=true;
    ELSE
      NEW.requires_financial_review:=OLD.requires_financial_review
        OR ROW(NEW.empresa_id,NEW.canal,NEW.nombre_arl,NEW.aforo,NEW.duracion_horas,NEW.municipio_destino,NEW.tematica,NEW.propuesta_tecnica_payload,NEW.document_images)
          IS DISTINCT FROM ROW(OLD.empresa_id,OLD.canal,OLD.nombre_arl,OLD.aforo,OLD.duracion_horas,OLD.municipio_destino,OLD.tematica,OLD.propuesta_tecnica_payload,OLD.document_images);
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

-- 2. Prevent non-Operations/Dirección accounts from entering or reverting closed/dispatched quotation states
CREATE OR REPLACE FUNCTION public.guard_quote_state_permission() RETURNS trigger
LANGUAGE plpgsql SET search_path=public AS $$
BEGIN
  IF auth.role() <> 'service_role' AND NOT public.is_admin_operaciones() THEN
    IF TG_OP='INSERT' AND NEW.estado IN ('DESPACHADO','EJECUTADO_AUDITADO') THEN
      RAISE EXCEPTION 'Solo Operaciones o Dirección pueden confirmar despacho o auditoría.';
    END IF;
    IF TG_OP='UPDATE' AND (NEW.estado IN ('DESPACHADO','EJECUTADO_AUDITADO') OR OLD.estado IN ('DESPACHADO','EJECUTADO_AUDITADO'))
      AND NEW.estado IS DISTINCT FROM OLD.estado THEN
      RAISE EXCEPTION 'Solo Operaciones o Dirección pueden confirmar o modificar el estado de una cotización despachada o auditada.';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

-- 3. Prevent ludica_vivencial from overwriting existing company contacts/emails in save_ludica_quotation_draft
CREATE OR REPLACE FUNCTION public.save_ludica_quotation_draft(
  p_quote jsonb, p_company jsonb, p_expected_updated_at timestamptz
) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  actor text := public.current_app_role();
  code text := p_quote->>'codigo_consecutivo';
  target_line text := p_quote->>'linea_operativa';
  requested jsonb := p_quote->'propuesta_tecnica_payload'->'cantidades_ludica';
  previous public.cotizaciones;
  company_id uuid;
  saved_id uuid;
BEGIN
  IF auth.uid() IS NULL OR COALESCE(actor, '') NOT IN ('ludica_vivencial','admin_operaciones','gerencia_general')
    OR NOT COALESCE(public.app_can_use_line(target_line),false)
    OR (actor='ludica_vivencial' AND target_line IS DISTINCT FROM 'LUDICA_VIVENCIAL')
    OR p_quote->>'estado' IS DISTINCT FROM 'BORRADOR_IA' THEN
    RAISE EXCEPTION 'Tu cuenta no puede guardar este borrador de Línea A.';
  END IF;
  IF code IS NULL OR code !~ '^[A-Za-z0-9_-]{1,50}$' THEN
    RAISE EXCEPTION 'El código de propuesta no es válido.';
  END IF;
  IF jsonb_typeof(requested) IS DISTINCT FROM 'array' OR jsonb_array_length(requested)>100 THEN
    RAISE EXCEPTION 'Revisa las cantidades solicitadas de Línea A.';
  END IF;
  IF EXISTS (SELECT 1 FROM jsonb_array_elements(requested) item
    WHERE jsonb_typeof(item) IS DISTINCT FROM 'object'
    OR NOT (item ?& ARRAY['id','kind','description','quantity'])
    OR item - ARRAY['id','kind','description','quantity'] <> '{}'::jsonb
    OR COALESCE(item->>'id','') !~ '^alcance-[a-f0-9-]{36}$'
    OR COALESCE(item->>'kind','') NOT IN ('material','personal','transporte','otro')
    OR length(COALESCE(btrim(item->>'description'),'')) NOT BETWEEN 1 AND 180
    OR jsonb_typeof(item->'quantity') IS DISTINCT FROM 'number'
    OR COALESCE(item->>'quantity','') !~ '^([1-9][0-9]{0,4}|100000)$')
    OR jsonb_array_length(requested) <> (SELECT count(DISTINCT item->>'id') FROM jsonb_array_elements(requested) item) THEN
    RAISE EXCEPTION 'Revisa la descripción y la cantidad de cada recurso de Línea A.';
  END IF;

  PERFORM pg_advisory_xact_lock(hashtextextended(code, 1));
  SELECT * INTO previous FROM public.cotizaciones WHERE codigo_consecutivo = code FOR UPDATE;
  IF previous.actualizado_en IS DISTINCT FROM p_expected_updated_at
    OR (previous.id IS NOT NULL AND previous.estado::text <> 'BORRADOR_IA')
    OR (previous.id IS NULL AND target_line IS DISTINCT FROM 'LUDICA_VIVENCIAL')
    OR (previous.id IS NOT NULL AND previous.linea_operativa::text <> 'LUDICA_VIVENCIAL'
      AND NOT (previous.propuesta_tecnica_payload ? 'cantidades_ludica')) THEN
    RAISE EXCEPTION 'El borrador cambió en Supabase. Abre la versión actual antes de volver a guardar.' USING ERRCODE = '40001';
  END IF;
  IF actor <> 'ludica_vivencial' AND previous.propuesta_tecnica_payload ? 'cantidades_ludica'
    AND requested IS DISTINCT FROM previous.propuesta_tecnica_payload->'cantidades_ludica' THEN
    RAISE EXCEPTION 'Las cantidades de origen cambiaron. Abre el borrador actual antes de completar el presupuesto.' USING ERRCODE = '40001';
  END IF;
  IF previous.id IS NOT NULL AND previous.linea_operativa::text <> target_line
    AND (p_quote->'propuesta_economica_payload'->>'matriz_generada' IS NULL
      OR p_quote->'propuesta_economica_payload'->>'matriz_generada'
        IS NOT DISTINCT FROM previous.propuesta_economica_payload->>'matriz_generada') THEN
    p_quote := jsonb_set(p_quote, '{requires_financial_review}', 'true'::jsonb);
  END IF;

  IF actor = 'ludica_vivencial' THEN
    INSERT INTO public.empresas(nit,nombre_razon_social,canal,municipio_predeterminado,contacto_email,gestor_sura_email)
    VALUES (p_company->>'nit',p_company->>'nombre_razon_social',(p_quote->>'canal')::public.canal_cliente,
      p_company->>'municipio_predeterminado',p_company->>'contacto_email',p_company->>'gestor_sura_email')
    ON CONFLICT (nit) DO NOTHING;
    SELECT id INTO STRICT company_id FROM public.empresas WHERE nit = p_company->>'nit';
  ELSE
    INSERT INTO public.empresas(nit,nombre_razon_social,canal,municipio_predeterminado,contacto_email,gestor_sura_email)
    VALUES (p_company->>'nit',p_company->>'nombre_razon_social',(p_quote->>'canal')::public.canal_cliente,
      p_company->>'municipio_predeterminado',p_company->>'contacto_email',p_company->>'gestor_sura_email')
    ON CONFLICT (nit) DO UPDATE SET nombre_razon_social=EXCLUDED.nombre_razon_social,canal=EXCLUDED.canal,
      municipio_predeterminado=EXCLUDED.municipio_predeterminado,contacto_email=EXCLUDED.contacto_email,
      gestor_sura_email=EXCLUDED.gestor_sura_email
    RETURNING id INTO company_id;
  END IF;

  IF actor='ludica_vivencial' THEN
    p_quote := p_quote || '{"facilitador_asignado_id":null,"propuesta_economica_payload":{},"subtotal_honorarios":0,"subtotal_insumos":0,"costo_transporte":0,"subtotal_operativo":0,"margen_comercial_porcentaje":0,"valor_margen_comercial":0,"base_gravable":0,"valor_iva":0,"total_propuesta":0,"requires_financial_review":true}'::jsonb;
  END IF;
  saved_id := public.save_app_quotation(p_quote || jsonb_build_object('empresa_id',company_id));
  RETURN (SELECT jsonb_build_object('id',q.id,'actualizado_en',q.actualizado_en,
    'requires_financial_review',q.requires_financial_review) FROM public.cotizaciones q WHERE q.id=saved_id);
END;
$$;

-- 4. Add global and per-domain rate limits to public access requests so header rotation cannot flood the queue
CREATE OR REPLACE FUNCTION public.submit_app_access_request(p_email text,p_name text,p_role text,p_reason text,p_client_key text) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE
  attempts int;
  domain_attempts int;
  global_attempts int;
  normalized_email text := lower(trim(COALESCE(p_email,'')));
  domain_key text;
BEGIN
  IF length(normalized_email)>150 OR normalized_email !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$'
    OR length(trim(COALESCE(p_name,''))) NOT BETWEEN 1 AND 150
    OR length(trim(COALESCE(p_reason,''))) NOT BETWEEN 1 AND 1000
    OR p_role NOT IN ('admin_operaciones','ludica_vivencial','tecnica_higiene','facilitador_externo')
    OR length(COALESCE(p_client_key,''))<>64 THEN
    RAISE EXCEPTION 'Solicitud no válida.';
  END IF;

  INSERT INTO public.app_access_request_limits AS limits(key,window_start,attempts) VALUES(p_client_key,now(),1)
    ON CONFLICT(key) DO UPDATE SET window_start=CASE WHEN limits.window_start<now()-interval '1 hour' THEN now() ELSE limits.window_start END,
      attempts=CASE WHEN limits.window_start<now()-interval '1 hour' THEN 1 ELSE limits.attempts+1 END RETURNING limits.attempts INTO attempts;
  IF attempts>5 THEN RAISE EXCEPTION 'Demasiadas solicitudes. Intenta más tarde.'; END IF;

  domain_key := 'domain:' || split_part(normalized_email,'@',2);
  INSERT INTO public.app_access_request_limits AS limits(key,window_start,attempts) VALUES(domain_key,now(),1)
    ON CONFLICT(key) DO UPDATE SET window_start=CASE WHEN limits.window_start<now()-interval '1 hour' THEN now() ELSE limits.window_start END,
      attempts=CASE WHEN limits.window_start<now()-interval '1 hour' THEN 1 ELSE limits.attempts+1 END RETURNING limits.attempts INTO domain_attempts;
  IF domain_attempts>10 THEN RAISE EXCEPTION 'Demasiadas solicitudes. Intenta más tarde.'; END IF;

  INSERT INTO public.app_access_request_limits AS limits(key,window_start,attempts) VALUES('global:access_requests',now(),1)
    ON CONFLICT(key) DO UPDATE SET window_start=CASE WHEN limits.window_start<now()-interval '1 hour' THEN now() ELSE limits.window_start END,
      attempts=CASE WHEN limits.window_start<now()-interval '1 hour' THEN 1 ELSE limits.attempts+1 END RETURNING limits.attempts INTO global_attempts;
  IF global_attempts>30 THEN RAISE EXCEPTION 'Demasiadas solicitudes. Intenta más tarde.'; END IF;

  INSERT INTO public.app_access_requests(email,display_name,requested_role,reason)
    VALUES(normalized_email,trim(p_name),p_role,trim(p_reason)) ON CONFLICT(email) DO NOTHING;
END;
$$;

-- 5. Validate both start_time and end_time (and ordering) in guard_technical_calendar_move
CREATE OR REPLACE FUNCTION public.guard_technical_calendar_move() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  data jsonb;
  visit jsonb;
  activity jsonb;
  contractor_order jsonb;
  start_day text;
  end_day text;
BEGIN
  IF OLD.technical_workspace_id IS NULL
    OR ROW(NEW.start_time,NEW.end_time) IS NOT DISTINCT FROM ROW(OLD.start_time,OLD.end_time)
    OR (auth.role()='service_role' AND current_setting('siggy.technical_commit',true)='on') THEN
    RETURN NEW;
  END IF;
  IF NEW.status='cancelled' THEN
    RAISE EXCEPTION 'Cancela la visita con el horario que ya tiene registrado.';
  END IF;
  IF NEW.start_time IS NULL OR NEW.end_time IS NULL OR NEW.end_time <= NEW.start_time THEN
    RAISE EXCEPTION 'La hora de finalización debe ser posterior a la hora de inicio.';
  END IF;
  SELECT payload INTO data FROM public.technical_workspaces WHERE id=OLD.technical_workspace_id FOR UPDATE;
  IF EXISTS(SELECT 1 FROM jsonb_array_elements(COALESCE(data->'executions','[]'::jsonb)) e
    WHERE e->>'assignmentId'=OLD.technical_assignment_id::text AND e->>'review'='approved') THEN
    RAISE EXCEPTION 'La visita ya tiene trabajo reconocido. Conserva su horario y crea otra asignación para el trabajo adicional.';
  END IF;
  IF EXISTS(SELECT 1 FROM jsonb_array_elements(COALESCE(data->'documents','[]'::jsonb)) d
    WHERE d->>'type'='weekly_report' AND d->>'status' IN ('submitted','approved')
      AND (d->>'assignmentId'=OLD.technical_assignment_id::text
        OR COALESCE(d->'coveredAssignmentIds','[]'::jsonb) ? OLD.technical_assignment_id::text)) THEN
    RAISE EXCEPTION 'La visita ya está incluida en un reporte semanal presentado. Conserva sus datos y crea otra asignación para reprogramar.';
  END IF;
  SELECT value INTO visit FROM jsonb_array_elements(data->'assignments')
    WHERE value->>'id'=OLD.technical_assignment_id::text;
  SELECT value INTO activity FROM jsonb_array_elements(data->'activities') WHERE value->>'id'=visit->>'activityId';
  SELECT value INTO contractor_order FROM jsonb_array_elements(data->'orders') WHERE value->>'id'=activity->>'orderId';
  start_day := to_char(NEW.start_time AT TIME ZONE 'America/Bogota','YYYY-MM-DD');
  end_day := to_char(NEW.end_time AT TIME ZONE 'America/Bogota','YYYY-MM-DD');
  IF contractor_order IS NOT NULL AND (
    start_day < contractor_order->>'startDate'
    OR start_day > contractor_order->>'endDate'
    OR end_day < contractor_order->>'startDate'
    OR end_day > contractor_order->>'endDate'
  ) THEN
    RAISE EXCEPTION 'La fecha de la visita debe quedar dentro de la vigencia de la orden de servicio.';
  END IF;
  RETURN NEW;
END;
$$;

-- 6. Prevent facilitador_externo (Web or Flutter) from un-cancelling a cancelled visit or reverting a completed visit
CREATE OR REPLACE FUNCTION public.guard_mobile_worker_changes() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
  IF public.current_app_role()='facilitador_externo' THEN
    IF TG_OP<>'UPDATE' OR NOT(COALESCE(OLD.assigned_worker_id=auth.uid(),false) OR COALESCE(auth.uid()=ANY(OLD.co_workers),false)) THEN
      RAISE EXCEPTION 'Solo puedes informar el estado de actividades asignadas.';
    END IF;
    IF OLD.status::text='cancelled' THEN
      RAISE EXCEPTION 'La actividad fue cancelada por coordinación y no admite cambios de estado.';
    END IF;
    IF OLD.status::text='completed' AND NEW.status::text<>'completed' THEN
      RAISE EXCEPTION 'La actividad ya fue marcada como completada.';
    END IF;
    IF (to_jsonb(NEW)-ARRAY['status','updated_at','updated_by']) IS DISTINCT FROM (to_jsonb(OLD)-ARRAY['status','updated_at','updated_by']) OR NEW.status::text='cancelled' THEN
      RAISE EXCEPTION 'Coordinación administra fechas, lugares y asignaciones; el facilitador reporta ejecución.';
    END IF;
  ELSIF public.current_app_role()='ludica_vivencial' AND NEW.category::text NOT IN ('ludica_arl','pausa_activa') THEN
    RAISE EXCEPTION 'La actividad pertenece a otra línea de servicio.';
  ELSIF public.current_app_role()='tecnica_higiene' AND NEW.category::text NOT IN ('capacitacion','inspeccion','auditoria','reunion_coordinacion','despacho') THEN
    RAISE EXCEPTION 'La actividad pertenece a otra línea de servicio.';
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.guard_quotation_economic_review(),
  public.guard_quote_state_permission(),
  public.guard_technical_calendar_move(),
  public.guard_mobile_worker_changes(),
  public.submit_app_access_request(text,text,text,text,text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.submit_app_access_request(text,text,text,text,text) TO service_role;
REVOKE ALL ON FUNCTION public.save_ludica_quotation_draft(jsonb,jsonb,timestamptz) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.save_ludica_quotation_draft(jsonb,jsonb,timestamptz) TO authenticated;

COMMIT;
