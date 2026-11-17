-- Migration: 20261117000001_fix_rls_arl_and_rpc_guards.sql
-- Description:
-- 1. Adds nombre_arl to public.cotizaciones and persists it in save_app_quotation.
-- 2. Restores authenticated RLS policies on activity_scheduling_requests, event_reschedule_logs and profiles.
-- 3. Restores column-level financial privacy on public.cotizaciones and hardens facilitadores, logistica_ordenes_insumos and internal RPCs.
-- 4. Fixes purgar_soportes_cuentas_pagadas by removing the non-existent auditoria_movimientos insert, adding search_path and admin checks.

BEGIN;

-- 1. Multi-ARL column on cotizaciones
ALTER TABLE public.cotizaciones ADD COLUMN IF NOT EXISTS nombre_arl varchar(150);

CREATE OR REPLACE FUNCTION public.save_app_quotation(p_quote jsonb) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  incoming public.cotizaciones;
  existing_record public.cotizaciones;
  existing_line text;
  saved_id uuid;
  resolved_arl varchar(150);
BEGIN
  incoming := jsonb_populate_record(NULL::public.cotizaciones, p_quote);
  IF NOT public.app_can_use_line(incoming.linea_operativa::text) THEN
    RAISE EXCEPTION 'No puedes guardar propuestas de esta línea.';
  END IF;
  IF incoming.codigo_consecutivo IS NULL OR incoming.codigo_consecutivo !~ '^[A-Za-z0-9_-]{1,50}$' THEN
    RAISE EXCEPTION 'El código de propuesta no es válido.';
  END IF;

  resolved_arl := COALESCE(
    NULLIF(trim(p_quote->>'nombre_arl'), ''),
    CASE WHEN incoming.canal::text = 'ARL_SURA' THEN 'ARL SURA' ELSE NULL END
  );

  PERFORM pg_advisory_xact_lock(hashtextextended(incoming.codigo_consecutivo, 1));
  SELECT * INTO existing_record FROM public.cotizaciones WHERE codigo_consecutivo = incoming.codigo_consecutivo FOR UPDATE;
  existing_line := existing_record.linea_operativa::text;

  IF FOUND AND NOT public.app_can_use_line(existing_line) THEN
    RAISE EXCEPTION 'La propuesta pertenece a otra línea.';
  END IF;
  IF existing_line IS NOT NULL AND existing_line <> incoming.linea_operativa::text AND NOT public.is_admin_operaciones() THEN
    RAISE EXCEPTION 'Solo Operaciones o Dirección pueden trasladar una propuesta entre líneas.';
  END IF;
  IF existing_line IS NOT NULL AND NOT public.app_can_see_economics(existing_line) THEN
    IF incoming.canal IS DISTINCT FROM existing_record.canal THEN
      RAISE EXCEPTION 'Solo Operaciones o Dirección pueden cambiar el canal comercial de una propuesta guardada.';
    END IF;
    incoming.propuesta_economica_payload := existing_record.propuesta_economica_payload;
    incoming.subtotal_honorarios := existing_record.subtotal_honorarios;
    incoming.subtotal_insumos := existing_record.subtotal_insumos;
    incoming.costo_transporte := existing_record.costo_transporte;
    incoming.subtotal_operativo := existing_record.subtotal_operativo;
    incoming.margen_comercial_porcentaje := existing_record.margen_comercial_porcentaje;
    incoming.valor_margen_comercial := existing_record.valor_margen_comercial;
    incoming.base_gravable := existing_record.base_gravable;
    incoming.iva_porcentaje := existing_record.iva_porcentaje;
    incoming.valor_iva := existing_record.valor_iva;
    incoming.total_propuesta := existing_record.total_propuesta;
  END IF;

  INSERT INTO public.cotizaciones (
    codigo_consecutivo, empresa_id, facilitador_asignado_id, canal, nombre_arl,
    linea_operativa, tematica, espacio, aforo, duracion_horas, municipio_destino,
    activity_location, document_images, propuesta_tecnica_payload, propuesta_economica_payload,
    subtotal_honorarios, subtotal_insumos, costo_transporte, iva_porcentaje, total_propuesta,
    subtotal_operativo, margen_comercial_porcentaje, valor_margen_comercial, base_gravable,
    valor_iva, firewall_precios_verificado, hash_integridad_firewall, estado, creado_por,
    requires_financial_review
  )
  VALUES (
    incoming.codigo_consecutivo, incoming.empresa_id, incoming.facilitador_asignado_id, incoming.canal, resolved_arl,
    incoming.linea_operativa, incoming.tematica, incoming.espacio, incoming.aforo, incoming.duracion_horas, incoming.municipio_destino,
    incoming.activity_location, COALESCE(incoming.document_images, '[]'::jsonb), incoming.propuesta_tecnica_payload, incoming.propuesta_economica_payload,
    incoming.subtotal_honorarios, incoming.subtotal_insumos, incoming.costo_transporte, incoming.iva_porcentaje, incoming.total_propuesta,
    incoming.subtotal_operativo, incoming.margen_comercial_porcentaje, incoming.valor_margen_comercial, incoming.base_gravable,
    incoming.valor_iva, incoming.firewall_precios_verificado, incoming.hash_integridad_firewall, incoming.estado, auth.uid()::text,
    CASE WHEN public.app_can_see_economics(incoming.linea_operativa::text) THEN COALESCE(incoming.requires_financial_review, false) ELSE true END
  )
  ON CONFLICT (codigo_consecutivo) DO UPDATE SET
    empresa_id = EXCLUDED.empresa_id,
    facilitador_asignado_id = EXCLUDED.facilitador_asignado_id,
    canal = EXCLUDED.canal,
    nombre_arl = EXCLUDED.nombre_arl,
    linea_operativa = EXCLUDED.linea_operativa,
    tematica = EXCLUDED.tematica,
    espacio = EXCLUDED.espacio,
    aforo = EXCLUDED.aforo,
    duracion_horas = EXCLUDED.duracion_horas,
    municipio_destino = EXCLUDED.municipio_destino,
    activity_location = COALESCE(EXCLUDED.activity_location, cotizaciones.activity_location),
    document_images = EXCLUDED.document_images,
    propuesta_tecnica_payload = EXCLUDED.propuesta_tecnica_payload,
    propuesta_economica_payload = CASE WHEN public.app_can_see_economics(cotizaciones.linea_operativa::text) THEN EXCLUDED.propuesta_economica_payload ELSE cotizaciones.propuesta_economica_payload END,
    subtotal_honorarios = CASE WHEN public.app_can_see_economics(cotizaciones.linea_operativa::text) THEN EXCLUDED.subtotal_honorarios ELSE cotizaciones.subtotal_honorarios END,
    subtotal_insumos = CASE WHEN public.app_can_see_economics(cotizaciones.linea_operativa::text) THEN EXCLUDED.subtotal_insumos ELSE cotizaciones.subtotal_insumos END,
    costo_transporte = CASE WHEN public.app_can_see_economics(cotizaciones.linea_operativa::text) THEN EXCLUDED.costo_transporte ELSE cotizaciones.costo_transporte END,
    iva_porcentaje = CASE WHEN public.app_can_see_economics(cotizaciones.linea_operativa::text) THEN EXCLUDED.iva_porcentaje ELSE cotizaciones.iva_porcentaje END,
    total_propuesta = CASE WHEN public.app_can_see_economics(cotizaciones.linea_operativa::text) THEN EXCLUDED.total_propuesta ELSE cotizaciones.total_propuesta END,
    subtotal_operativo = CASE WHEN public.app_can_see_economics(cotizaciones.linea_operativa::text) THEN EXCLUDED.subtotal_operativo ELSE cotizaciones.subtotal_operativo END,
    margen_comercial_porcentaje = CASE WHEN public.app_can_see_economics(cotizaciones.linea_operativa::text) THEN EXCLUDED.margen_comercial_porcentaje ELSE cotizaciones.margen_comercial_porcentaje END,
    valor_margen_comercial = CASE WHEN public.app_can_see_economics(cotizaciones.linea_operativa::text) THEN EXCLUDED.valor_margen_comercial ELSE cotizaciones.valor_margen_comercial END,
    base_gravable = CASE WHEN public.app_can_see_economics(cotizaciones.linea_operativa::text) THEN EXCLUDED.base_gravable ELSE cotizaciones.base_gravable END,
    valor_iva = CASE WHEN public.app_can_see_economics(cotizaciones.linea_operativa::text) THEN EXCLUDED.valor_iva ELSE cotizaciones.valor_iva END,
    firewall_precios_verificado = EXCLUDED.firewall_precios_verificado,
    hash_integridad_firewall = EXCLUDED.hash_integridad_firewall,
    estado = EXCLUDED.estado,
    requires_financial_review = CASE
      WHEN public.app_can_see_economics(cotizaciones.linea_operativa::text) THEN EXCLUDED.requires_financial_review
      ELSE cotizaciones.requires_financial_review
        OR cotizaciones.canal IS DISTINCT FROM EXCLUDED.canal
        OR cotizaciones.nombre_arl IS DISTINCT FROM EXCLUDED.nombre_arl
        OR cotizaciones.empresa_id IS DISTINCT FROM EXCLUDED.empresa_id
        OR cotizaciones.aforo IS DISTINCT FROM EXCLUDED.aforo
        OR cotizaciones.duracion_horas IS DISTINCT FROM EXCLUDED.duracion_horas
        OR cotizaciones.municipio_destino IS DISTINCT FROM EXCLUDED.municipio_destino
        OR cotizaciones.tematica IS DISTINCT FROM EXCLUDED.tematica
        OR cotizaciones.propuesta_tecnica_payload IS DISTINCT FROM EXCLUDED.propuesta_tecnica_payload
    END
  RETURNING id INTO saved_id;
  RETURN saved_id;
END;
$$;
REVOKE ALL ON FUNCTION public.save_app_quotation(jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.save_app_quotation(jsonb) TO authenticated;

-- 2. Restore authenticated RLS policies dropped by 20261107000001 + 20261109000001
DROP POLICY IF EXISTS scheduling_requests_authenticated_read ON public.activity_scheduling_requests;
CREATE POLICY scheduling_requests_authenticated_read ON public.activity_scheduling_requests
  FOR SELECT TO authenticated
  USING (public.current_app_role() IN ('gerencia_general', 'admin_operaciones', 'ludica_vivencial', 'tecnica_higiene'));

DROP POLICY IF EXISTS scheduling_requests_authenticated_write ON public.activity_scheduling_requests;
CREATE POLICY scheduling_requests_authenticated_write ON public.activity_scheduling_requests
  FOR ALL TO authenticated
  USING (public.app_can_schedule_category(payload->>'category'))
  WITH CHECK (public.app_can_schedule_category(payload->>'category'));

DROP POLICY IF EXISTS movement_logs_authenticated_read ON public.event_reschedule_logs;
CREATE POLICY movement_logs_authenticated_read ON public.event_reschedule_logs
  FOR SELECT TO authenticated
  USING (public.current_app_role() IN ('gerencia_general', 'admin_operaciones', 'ludica_vivencial', 'tecnica_higiene'));

DO $$ BEGIN
  IF to_regclass('public.profiles') IS NOT NULL THEN
    DROP POLICY IF EXISTS profiles_authenticated_read ON public.profiles;
    CREATE POLICY profiles_authenticated_read ON public.profiles
      FOR SELECT TO authenticated
      USING (public.current_app_role() IS NOT NULL);
  END IF;
END $$;

-- 3. Restore column-level privacy on public.cotizaciones and harden facilitadores, logistica_ordenes_insumos & internal RPCs
REVOKE ALL ON public.cotizaciones FROM PUBLIC, anon, authenticated;
DO $$ DECLARE columns text; BEGIN
  SELECT string_agg(quote_ident(attname), ',') INTO columns FROM pg_attribute
  WHERE attrelid = 'public.cotizaciones'::regclass AND attnum > 0 AND NOT attisdropped
    AND attname <> ALL(ARRAY[
      'propuesta_economica_payload', 'subtotal_honorarios', 'subtotal_insumos', 'costo_transporte',
      'subtotal_operativo', 'margen_comercial_porcentaje', 'valor_margen_comercial', 'base_gravable',
      'iva_porcentaje', 'valor_iva', 'total_propuesta', 'pdf_economico_url'
    ]);
  EXECUTE format('GRANT SELECT (%s) ON public.cotizaciones TO authenticated', columns);
END $$;
GRANT UPDATE (propuesta_tecnica_payload, estado, aprobado_por, fecha_aprobacion) ON public.cotizaciones TO authenticated;

DROP POLICY IF EXISTS facilitadores_auth_write ON public.facilitadores;
CREATE POLICY facilitadores_auth_write ON public.facilitadores
  FOR ALL TO authenticated, service_role
  USING (public.current_app_role() IN ('gerencia_general', 'admin_operaciones'))
  WITH CHECK (public.current_app_role() IN ('gerencia_general', 'admin_operaciones'));

DROP POLICY IF EXISTS "logistica_ordenes_insumos_read" ON public.logistica_ordenes_insumos;
DROP POLICY IF EXISTS "logistica_ordenes_insumos_write" ON public.logistica_ordenes_insumos;
DROP POLICY IF EXISTS logistica_ordenes_insumos_auth_read ON public.logistica_ordenes_insumos;
DROP POLICY IF EXISTS logistica_ordenes_insumos_auth_write ON public.logistica_ordenes_insumos;
CREATE POLICY logistica_ordenes_insumos_auth_read ON public.logistica_ordenes_insumos
  FOR SELECT TO authenticated
  USING (public.current_app_role() IN ('gerencia_general', 'admin_operaciones', 'ludica_vivencial', 'tecnica_higiene'));
CREATE POLICY logistica_ordenes_insumos_auth_write ON public.logistica_ordenes_insumos
  FOR ALL TO authenticated
  USING (public.current_app_role() IN ('gerencia_general', 'admin_operaciones', 'ludica_vivencial', 'tecnica_higiene'))
  WITH CHECK (public.current_app_role() IN ('gerencia_general', 'admin_operaciones', 'ludica_vivencial', 'tecnica_higiene'));

-- Guard rpc_dashboard_kpis_gerencia_general and revoke internal service_role functions from anon/authenticated
CREATE OR REPLACE FUNCTION public.rpc_dashboard_kpis_gerencia_general()
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_total_cotizaciones INTEGER;
  v_volumen_sura NUMERIC(14, 2);
  v_volumen_particular NUMERIC(14, 2);
  v_facilitadores_habilitados INTEGER;
  v_facilitadores_bloqueados INTEGER;
  v_diffs_entrenamiento INTEGER;
BEGIN
  IF NOT public.is_gerencia() THEN
    RAISE EXCEPTION 'Solo Dirección General puede consultar indicadores financieros consolidados.';
  END IF;
  SELECT COUNT(*) INTO v_total_cotizaciones FROM public.cotizaciones;
  SELECT COALESCE(SUM(total_propuesta), 0) INTO v_volumen_sura FROM public.cotizaciones WHERE canal = 'ARL_SURA';
  SELECT COALESCE(SUM(total_propuesta), 0) INTO v_volumen_particular FROM public.cotizaciones WHERE canal = 'PARTICULAR';
  SELECT COUNT(*) INTO v_facilitadores_habilitados FROM public.validaciones_seguridad_social WHERE verificado_por_operaciones = TRUE AND bloqueado_para_servicio = FALSE;
  SELECT COUNT(*) INTO v_facilitadores_bloqueados FROM public.validaciones_seguridad_social WHERE verificado_por_operaciones = FALSE OR bloqueado_para_servicio = TRUE;
  SELECT COUNT(*) INTO v_diffs_entrenamiento FROM public.ai_training_diffs;
  RETURN jsonb_build_object(
    'total_cotizaciones', v_total_cotizaciones,
    'facturacion_proyectada_sura_sin_iva', v_volumen_sura,
    'facturacion_proyectada_particular_con_iva', v_volumen_particular,
    'facilitadores_pila_habilitados', v_facilitadores_habilitados,
    'facilitadores_pila_bloqueados', v_facilitadores_bloqueados,
    'total_ai_training_diffs', v_diffs_entrenamiento,
    'spof_dependency_index', 0.0
  );
END;
$$;
REVOKE ALL ON FUNCTION public.rpc_dashboard_kpis_gerencia_general() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.rpc_dashboard_kpis_gerencia_general() TO authenticated, service_role;

DO $$ DECLARE f record; BEGIN
  FOR f IN
    SELECT p.oid::regprocedure AS signature
    FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public'
      AND p.proname IN (
        'find_access_auth_user',
        'submit_app_access_request',
        'internal_generate_quote_logistics',
        'match_dinamicas',
        'assert_stored_evidence'
      )
  LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon, authenticated', f.signature);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO service_role', f.signature);
  END LOOP;
END $$;

-- 4. Fix purgar_soportes_cuentas_pagadas (no non-existent auditoria_movimientos, require admin/gerencia, purge PAGADA only)
CREATE OR REPLACE FUNCTION public.purgar_soportes_cuentas_pagadas(
  p_retencion_dias integer DEFAULT 90,
  p_simulacion boolean DEFAULT false
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_afectados integer := 0;
  v_cuentas_str text[];
  v_espacio_liberado_mb numeric;
  v_dias integer := GREATEST(30, COALESCE(p_retencion_dias, 90));
BEGIN
  IF auth.role() <> 'service_role' AND NOT public.is_admin_operaciones() THEN
    RAISE EXCEPTION 'Solo Operaciones o Dirección pueden ejecutar la purga de soportes.';
  END IF;

  SELECT array_agg(id)
  INTO v_cuentas_str
  FROM public.cuentas_cobro_facilitadores
  WHERE estado = 'PAGADA'
    AND archivos_purgados = false
    AND COALESCE(fecha_revision, creado_en) < (NOW() - (v_dias || ' days')::interval);

  v_afectados := COALESCE(array_length(v_cuentas_str, 1), 0);
  v_espacio_liberado_mb := ROUND(v_afectados * 12.5, 2);

  IF NOT p_simulacion AND v_afectados > 0 THEN
    UPDATE public.cuentas_cobro_facilitadores
    SET soporte_cuenta_cobro_url = CASE
          WHEN soporte_cuenta_cobro_url LIKE 'data:application/pdf;base64,%' THEN soporte_cuenta_cobro_url
          ELSE NULL
        END,
        soporte_pila_url = NULL,
        archivos_adjuntos = '[]'::jsonb,
        archivos_purgados = true,
        fecha_purga = NOW(),
        observaciones_facilitador = COALESCE(observaciones_facilitador, '') ||
          ' [Soportes físicos purgados automáticamente tras ' || v_dias || ' días de retención contable.]'
    WHERE id = ANY(v_cuentas_str);
  END IF;

  RETURN jsonb_build_object(
    'status', 'success',
    'simulacion', p_simulacion,
    'dias_retencion', v_dias,
    'cuentas_afectadas', v_afectados,
    'espacio_liberado_estimado_mb', v_espacio_liberado_mb,
    'fecha_ejecucion', NOW()
  );
END;
$$;
REVOKE ALL ON FUNCTION public.purgar_soportes_cuentas_pagadas(integer, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.purgar_soportes_cuentas_pagadas(integer, boolean) TO authenticated, service_role;

-- 5. Sync arl_name and consecutivo_siggy from technical workspaces into calendar_events
CREATE OR REPLACE FUNCTION public.commit_technical_workspace(
  p_id uuid, p_expected_revision bigint, p_actor uuid, p_payload jsonb, p_actions jsonb, p_events jsonb
) RETURNS bigint LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  current_revision bigint;
  new_revision bigint;
  actor_role text;
  item jsonb;
  event_id uuid;
  previous public.calendar_events%ROWTYPE;
  old_payload jsonb;
  doc jsonb;
  file jsonb;
  file_parts text[];
  target_status public.event_status;
BEGIN
  SELECT role INTO actor_role FROM public.app_user_access WHERE user_id = p_actor AND active;
  IF actor_role IS NULL OR actor_role NOT IN ('gerencia_general', 'admin_operaciones', 'tecnica_higiene', 'facilitador_externo') THEN
    RAISE EXCEPTION 'La cuenta ya no tiene acceso activo.';
  END IF;
  IF (p_payload->'core'->>'id')::uuid IS DISTINCT FROM p_id OR p_payload->>'schemaVersion' <> '1' OR octet_length(p_payload::text) > 2500000 THEN
    RAISE EXCEPTION 'Proyecto inválido.';
  END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended(p_id::text, 0));
  SELECT revision, payload INTO current_revision, old_payload FROM public.technical_workspaces WHERE id = p_id FOR UPDATE;
  IF COALESCE(current_revision, 0) <> p_expected_revision THEN
    RAISE EXCEPTION 'CONFLICT: el proyecto cambió en otro dispositivo; recarga y concilia los cambios.';
  END IF;
  FOR doc IN SELECT value FROM jsonb_array_elements(p_payload->'documents') LOOP
    IF EXISTS (SELECT 1 FROM jsonb_array_elements(COALESCE(old_payload->'documents', '[]'::jsonb)) old_doc WHERE old_doc = doc) THEN
      CONTINUE;
    END IF;
    FOR file IN SELECT value FROM jsonb_array_elements(doc->'attachments') LOOP
      file_parts := regexp_match(file->>'url', '^storage://(auditoria-operaciones|documentos-firmados)/(.+)$');
      IF file_parts IS NULL OR split_part(file_parts[2], '/', 2) <> 'technical' OR split_part(file_parts[2], '/', 3) <> p_id::text THEN
        RAISE EXCEPTION 'El archivo no pertenece al expediente técnico del proyecto.';
      END IF;
      IF NOT EXISTS (SELECT 1 FROM storage.objects WHERE bucket_id = file_parts[1] AND name = file_parts[2]) THEN
        RAISE EXCEPTION 'Falta subir o sincronizar un archivo del documento.';
      END IF;
    END LOOP;
  END LOOP;
  new_revision := COALESCE(current_revision, 0) + 1;
  PERFORM set_config('siggy.technical_commit', 'on', true);
  INSERT INTO public.technical_workspaces(id, revision, payload, updated_by)
    VALUES (p_id, new_revision, p_payload, p_actor)
    ON CONFLICT (id) DO UPDATE SET revision = excluded.revision, payload = excluded.payload, updated_by = excluded.updated_by, updated_at = now();
  FOR item IN SELECT value FROM jsonb_array_elements(p_events) LOOP
    event_id := (item->>'id')::uuid;
    SELECT * INTO previous FROM public.calendar_events WHERE id = event_id FOR UPDATE;
    IF FOUND AND previous.technical_workspace_id IS DISTINCT FROM p_id THEN
      RAISE EXCEPTION 'La asignación coincide con otro evento.';
    END IF;
    target_status := CASE WHEN item->>'status' = 'cancelled' THEN 'cancelled'::public.event_status ELSE COALESCE(previous.status, 'pending'::public.event_status) END;
    IF previous.id IS NOT NULL AND ROW(
      previous.start_time, previous.end_time, previous.facilitador_id, previous.status,
      previous.activity_location, previous.title, previous.assigned_worker_id, previous.description,
      previous.category, previous.company_name_snapshot, previous.location_address, previous.cancellation_reason,
      previous.arl_name, previous.consecutivo_siggy
    ) IS NOT DISTINCT FROM ROW(
      (item->>'start_time')::timestamptz, (item->>'end_time')::timestamptz, (item->>'facilitador_id')::uuid, target_status,
      item->'activity_location', item->>'title', NULLIF(item->>'assigned_worker_id', '')::uuid, item->>'description',
      (item->>'category')::public.activity_category, item->>'company', item->>'address',
      CASE WHEN target_status = 'cancelled' THEN item->>'reason' ELSE previous.cancellation_reason END,
      NULLIF(item->>'arl_name', ''), NULLIF(item->>'consecutivo_siggy', '')
    ) THEN
      CONTINUE;
    END IF;
    IF item->>'status' <> 'cancelled'
      AND (previous.id IS NULL OR ROW(previous.start_time, previous.end_time, previous.facilitador_id) IS DISTINCT FROM ROW((item->>'start_time')::timestamptz, (item->>'end_time')::timestamptz, (item->>'facilitador_id')::uuid))
      AND (item->>'start_time')::timestamptz < date_trunc('day', now() AT TIME ZONE 'America/Bogota') AT TIME ZONE 'America/Bogota'
    THEN
      RAISE EXCEPTION 'No se puede crear o reprogramar una asignación en una fecha pasada.';
    END IF;
    INSERT INTO public.calendar_events(
      id, title, description, category, company_name_snapshot, location_name, location_address,
      activity_location, latitude, longitude, start_time, end_time, facilitador_id, assigned_worker_id,
      assigned_worker_name, status, is_locked_by_admin, technical_workspace_id, technical_activity_id,
      technical_assignment_id, arl_name, consecutivo_siggy, cancellation_reason, change_reason,
      created_by, updated_by, updated_at
    ) VALUES (
      event_id, item->>'title', item->>'description', (item->>'category')::public.activity_category,
      item->>'company', item->>'company', item->>'address', item->'activity_location',
      (item->'activity_location'->>'latitude')::numeric, (item->'activity_location'->>'longitude')::numeric,
      (item->>'start_time')::timestamptz, (item->>'end_time')::timestamptz,
      (item->>'facilitador_id')::uuid, NULLIF(item->>'assigned_worker_id', '')::uuid,
      item->>'person_name', target_status, true, p_id, (item->>'activity_id')::uuid, event_id,
      NULLIF(item->>'arl_name', ''), NULLIF(item->>'consecutivo_siggy', ''),
      CASE WHEN target_status = 'cancelled' THEN item->>'reason' ELSE previous.cancellation_reason END,
      item->>'reason', p_actor, p_actor::text, now()
    )
    ON CONFLICT (id) DO UPDATE SET
      title = excluded.title,
      description = excluded.description,
      category = excluded.category,
      company_name_snapshot = excluded.company_name_snapshot,
      location_name = excluded.location_name,
      location_address = excluded.location_address,
      activity_location = excluded.activity_location,
      latitude = excluded.latitude,
      longitude = excluded.longitude,
      start_time = excluded.start_time,
      end_time = excluded.end_time,
      facilitador_id = excluded.facilitador_id,
      assigned_worker_id = excluded.assigned_worker_id,
      assigned_worker_name = excluded.assigned_worker_name,
      status = excluded.status,
      arl_name = COALESCE(excluded.arl_name, calendar_events.arl_name),
      consecutivo_siggy = COALESCE(excluded.consecutivo_siggy, calendar_events.consecutivo_siggy),
      cancellation_reason = excluded.cancellation_reason,
      change_reason = excluded.change_reason,
      updated_by = excluded.updated_by,
      updated_at = now();
  END LOOP;
  INSERT INTO public.technical_workflow_audit(workspace_id, revision, actor_id, actions, previous_payload, payload)
    VALUES (p_id, new_revision, p_actor, p_actions, old_payload, p_payload);
  RETURN new_revision;
END;
$$;
REVOKE ALL ON FUNCTION public.commit_technical_workspace(uuid, bigint, uuid, jsonb, jsonb, jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.commit_technical_workspace(uuid, bigint, uuid, jsonb, jsonb, jsonb) TO service_role;

COMMIT;
