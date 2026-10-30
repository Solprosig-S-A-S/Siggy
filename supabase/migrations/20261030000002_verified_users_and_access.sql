BEGIN;

-- Unknown PILA fields remain unknown; creating an account must not invent insurance or income.
ALTER TABLE public.validaciones_seguridad_social
  ALTER COLUMN operador_pila DROP DEFAULT, ALTER COLUMN operador_pila DROP NOT NULL,
  ALTER COLUMN eps_afiliada DROP DEFAULT, ALTER COLUMN eps_afiliada DROP NOT NULL,
  ALTER COLUMN arl_afiliada DROP DEFAULT, ALTER COLUMN arl_afiliada DROP NOT NULL,
  ALTER COLUMN afp_afiliada DROP DEFAULT, ALTER COLUMN afp_afiliada DROP NOT NULL,
  ALTER COLUMN ibc_reportado DROP DEFAULT, ALTER COLUMN ibc_reportado DROP NOT NULL;

CREATE TABLE IF NOT EXISTS public.app_user_access (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  role text NOT NULL CHECK (role IN ('gerencia_general','admin_operaciones','ludica_vivencial','tecnica_higiene','facilitador_externo')),
  active boolean NOT NULL DEFAULT false,
  display_name varchar(150) NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.app_user_access ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.app_user_access FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.app_user_access TO authenticated;
GRANT ALL ON public.app_user_access TO service_role;

-- The registry is authoritative. User-editable metadata and stale JWT role claims are never used.
CREATE OR REPLACE FUNCTION public.current_app_role() RETURNS text
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT a.role FROM public.app_user_access a WHERE a.user_id = auth.uid() AND a.active;
$$;
REVOKE ALL ON FUNCTION public.current_app_role() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.current_app_role() TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.get_current_user_role() RETURNS text
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT CASE public.current_app_role() WHEN 'ludica_vivencial' THEN 'LUDICA_VIVENCIAL'
    WHEN 'tecnica_higiene' THEN 'TECNICA_HIGIENE' ELSE COALESCE(public.current_app_role(), 'cliente_visor') END;
$$;
CREATE OR REPLACE FUNCTION public.is_gerencia() RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$ SELECT COALESCE(public.current_app_role() = 'gerencia_general', false); $$;
CREATE OR REPLACE FUNCTION public.is_admin_operaciones() RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$ SELECT COALESCE(public.current_app_role() IN ('gerencia_general','admin_operaciones'), false); $$;
CREATE OR REPLACE FUNCTION public.is_ludica_vivencial() RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$ SELECT COALESCE(public.current_app_role() IN ('gerencia_general','ludica_vivencial'), false); $$;
CREATE OR REPLACE FUNCTION public.is_tecnica_higiene() RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$ SELECT COALESCE(public.current_app_role() IN ('gerencia_general','tecnica_higiene'), false); $$;

CREATE POLICY access_read_own_or_direction ON public.app_user_access FOR SELECT TO authenticated USING (user_id = auth.uid() OR public.is_gerencia());

CREATE OR REPLACE FUNCTION public.get_my_app_access() RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT jsonb_build_object('role', a.role, 'active', a.active, 'display_name', a.display_name,
    'facilitator_id', (SELECT f.id FROM public.facilitadores f WHERE f.user_id = a.user_id AND f.activo ORDER BY f.creado_en LIMIT 1))
  FROM public.app_user_access a WHERE a.user_id = auth.uid();
$$;
REVOKE ALL ON FUNCTION public.get_my_app_access() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_my_app_access() TO authenticated;

CREATE OR REPLACE FUNCTION public.guard_app_access_changes() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  PERFORM pg_advisory_xact_lock(hashtext('siggy_access_administration'));
  IF OLD.role = 'gerencia_general' AND OLD.active THEN
    IF TG_OP = 'DELETE' THEN
      IF NOT EXISTS (SELECT 1 FROM public.app_user_access WHERE role = 'gerencia_general' AND active AND user_id <> OLD.user_id) THEN
        RAISE EXCEPTION 'Debe permanecer al menos una cuenta activa de Dirección.';
      END IF;
    ELSIF NOT NEW.active OR NEW.role <> 'gerencia_general' THEN
      IF NOT EXISTS (SELECT 1 FROM public.app_user_access WHERE role = 'gerencia_general' AND active AND user_id <> OLD.user_id) THEN
        RAISE EXCEPTION 'Debe permanecer al menos una cuenta activa de Dirección.';
      END IF;
    END IF;
  END IF;
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  NEW.updated_at := now(); RETURN NEW;
END;
$$;
CREATE TRIGGER guard_app_access_changes BEFORE UPDATE OR DELETE ON public.app_user_access FOR EACH ROW EXECUTE FUNCTION public.guard_app_access_changes();
CREATE UNIQUE INDEX IF NOT EXISTS facilitador_one_account ON public.facilitadores(user_id) WHERE user_id IS NOT NULL;

-- Existing authorized staff can be reviewed and enabled explicitly by the database owner.
-- No default administrator or email-based elevation is created by this migration.

CREATE OR REPLACE FUNCTION public.rpc_asignar_rol_custom_claim(p_target_email varchar, p_nuevo_rol public.rol_sistema) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, auth AS $$
DECLARE target_id uuid; normalized text := lower(p_nuevo_rol::text);
BEGIN
  IF NOT public.is_gerencia() THEN RAISE EXCEPTION 'Solo Dirección puede asignar perfiles.'; END IF;
  IF normalized NOT IN ('gerencia_general','admin_operaciones','ludica_vivencial','tecnica_higiene','facilitador_externo') THEN RAISE EXCEPTION 'Perfil no admitido.'; END IF;
  SELECT id INTO target_id FROM auth.users WHERE lower(email) = lower(trim(p_target_email));
  IF target_id IS NULL THEN RAISE EXCEPTION 'La cuenta no está registrada en Supabase Auth.'; END IF;
  IF target_id = auth.uid() THEN RAISE EXCEPTION 'No puedes cambiar tu propio perfil.'; END IF;
  INSERT INTO public.app_user_access(user_id, role, active) VALUES(target_id, normalized, true)
  ON CONFLICT(user_id) DO UPDATE SET role = normalized, updated_at = now();
  UPDATE auth.users SET raw_app_meta_data = COALESCE(raw_app_meta_data, '{}'::jsonb) || jsonb_build_object('role', normalized) WHERE id = target_id;
  RETURN jsonb_build_object('user_id',target_id,'role',normalized);
END;
$$;

-- Restrictive policies prevent legacy permissive policies from re-opening access.
DO $$ DECLARE t text; BEGIN
  FOREACH t IN ARRAY ARRAY['empresas','zonas_transporte','insumos_catalogo','kits_insumos_actividad','dinamicas_ludicas','servicios_tecnicos_no_ludicos','facilitadores','validaciones_seguridad_social','cotizaciones','ordenes_logistica_insumos','historial_dinamicas_empresa','ai_training_diffs','auditoria_sura_paquetes','calendar_events','client_companies','event_inventory','event_reschedule_logs','activity_scheduling_requests'] LOOP
    IF to_regclass('public.' || t) IS NOT NULL THEN
      EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);
      EXECUTE format('REVOKE ALL ON public.%I FROM anon', t);
      EXECUTE format('CREATE POLICY active_account_required ON public.%I AS RESTRICTIVE FOR ALL TO authenticated USING (public.current_app_role() IS NOT NULL) WITH CHECK (public.current_app_role() IS NOT NULL)', t);
    END IF;
  END LOOP;
END $$;

CREATE OR REPLACE FUNCTION public.app_can_use_line(line text) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT COALESCE(public.current_app_role() IN ('gerencia_general','admin_operaciones')
    OR (public.current_app_role() = 'ludica_vivencial' AND line = 'LUDICA_VIVENCIAL')
    OR (public.current_app_role() = 'tecnica_higiene' AND line = 'TECNICA_HIGIENE'),false);
$$;
CREATE POLICY quotation_line_boundary ON public.cotizaciones AS RESTRICTIVE FOR ALL TO authenticated
  USING (public.app_can_use_line(linea_operativa::text)) WITH CHECK (public.app_can_use_line(linea_operativa::text));
-- Views must enforce the caller's policies instead of inheriting the owner's privileges.
ALTER VIEW public.vw_auditoria_cumplimiento_sura SET (security_invoker=true);
REVOKE ALL ON public.vw_auditoria_cumplimiento_sura FROM anon;

DROP POLICY IF EXISTS client_companies_all_access ON public.client_companies;
DROP POLICY IF EXISTS calendar_events_all_access ON public.calendar_events;
DROP POLICY IF EXISTS event_inventory_all_access ON public.event_inventory;
DROP POLICY IF EXISTS event_reschedule_logs_all_access ON public.event_reschedule_logs;
ALTER FUNCTION public.audit_ludica_calendar_change() SECURITY DEFINER;
CREATE POLICY companies_internal ON public.client_companies FOR ALL TO authenticated USING (public.current_app_role() IN ('gerencia_general','admin_operaciones','ludica_vivencial','tecnica_higiene')) WITH CHECK (public.current_app_role() IN ('gerencia_general','admin_operaciones','ludica_vivencial','tecnica_higiene'));
CREATE POLICY calendar_read_authorized ON public.calendar_events FOR SELECT TO authenticated USING (
  public.current_app_role() IN ('gerencia_general','admin_operaciones','ludica_vivencial','tecnica_higiene')
  OR EXISTS(SELECT 1 FROM public.facilitadores f WHERE f.id = assigned_worker_id AND f.user_id = auth.uid() AND f.activo));
CREATE OR REPLACE FUNCTION public.app_can_schedule_category(category text) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
  SELECT COALESCE(public.current_app_role() IN ('gerencia_general','admin_operaciones')
    OR (public.current_app_role()='ludica_vivencial' AND category IN ('ludica_arl','pausa_activa'))
    OR (public.current_app_role()='tecnica_higiene' AND category='capacitacion'),false);
$$;
REVOKE ALL ON FUNCTION public.app_can_schedule_category(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.app_can_schedule_category(text) TO authenticated, service_role;
CREATE POLICY calendar_insert_own_line ON public.calendar_events FOR INSERT TO authenticated WITH CHECK (public.app_can_schedule_category(category::text));
CREATE POLICY calendar_update_own_line ON public.calendar_events FOR UPDATE TO authenticated USING (public.app_can_schedule_category(category::text)) WITH CHECK (public.app_can_schedule_category(category::text));
CREATE POLICY calendar_delete_own_line ON public.calendar_events FOR DELETE TO authenticated USING (public.app_can_schedule_category(category::text));
DROP POLICY scheduling_requests_read ON public.activity_scheduling_requests;
DROP POLICY scheduling_requests_manage ON public.activity_scheduling_requests;
CREATE POLICY scheduling_requests_read_internal ON public.activity_scheduling_requests FOR SELECT TO authenticated USING (public.current_app_role() IN ('gerencia_general','admin_operaciones','ludica_vivencial','tecnica_higiene'));
CREATE POLICY scheduling_requests_manage_own_line ON public.activity_scheduling_requests FOR ALL TO authenticated USING (public.app_can_schedule_category(payload->>'category')) WITH CHECK (public.app_can_schedule_category(payload->>'category'));
CREATE POLICY inventory_read_authorized ON public.event_inventory FOR SELECT TO authenticated USING (EXISTS(SELECT 1 FROM public.calendar_events e WHERE e.id = event_id));
CREATE POLICY inventory_manage_operations ON public.event_inventory FOR ALL TO authenticated USING (public.is_admin_operaciones()) WITH CHECK (public.is_admin_operaciones());
CREATE POLICY movement_read_internal ON public.event_reschedule_logs FOR SELECT TO authenticated USING (public.current_app_role() IN ('gerencia_general','admin_operaciones','ludica_vivencial','tecnica_higiene'));

-- Legacy ALL policies must not allow line leaders to change operational records directly.
CREATE POLICY logistics_read_scope ON public.ordenes_logistica_insumos AS RESTRICTIVE FOR SELECT TO authenticated USING (public.is_admin_operaciones() OR EXISTS(SELECT 1 FROM public.cotizaciones q WHERE q.id=cotizacion_id));
CREATE POLICY logistics_insert_operations ON public.ordenes_logistica_insumos AS RESTRICTIVE FOR INSERT TO authenticated WITH CHECK (public.is_admin_operaciones());
CREATE POLICY logistics_update_operations ON public.ordenes_logistica_insumos AS RESTRICTIVE FOR UPDATE TO authenticated USING (public.is_admin_operaciones()) WITH CHECK (public.is_admin_operaciones());
CREATE POLICY logistics_delete_operations ON public.ordenes_logistica_insumos AS RESTRICTIVE FOR DELETE TO authenticated USING (public.is_admin_operaciones());
CREATE POLICY training_quotation_scope ON public.ai_training_diffs AS RESTRICTIVE FOR ALL TO authenticated USING (public.is_gerencia() OR EXISTS(SELECT 1 FROM public.cotizaciones q WHERE q.id=cotizacion_id)) WITH CHECK (public.is_gerencia() OR EXISTS(SELECT 1 FROM public.cotizaciones q WHERE q.id=cotizacion_id));

-- Own agenda contains no financial columns, PDFs, contact emails or other facilitators' rows.
CREATE OR REPLACE FUNCTION public.get_my_facilitator_agenda() RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT COALESCE(jsonb_agg(jsonb_build_object('id', q.id, 'codigo_consecutivo',q.codigo_consecutivo,
    'empresa_nombre',e.nombre_razon_social,'tematica',q.tematica,'espacio',q.espacio,'aforo',q.aforo,
    'duracion_horas',q.duracion_horas,'municipio_destino',q.municipio_destino,'estado',q.estado,
    'facilitador_id',f.id,'facilitador_nombre',f.nombre_completo,'linea_operativa',q.linea_operativa)), '[]'::jsonb)
  FROM public.cotizaciones q JOIN public.facilitadores f ON f.id = q.facilitador_asignado_id
  JOIN public.empresas e ON e.id = q.empresa_id
  WHERE public.current_app_role() = 'facilitador_externo' AND f.user_id = auth.uid() AND f.activo;
$$;
REVOKE ALL ON FUNCTION public.get_my_facilitator_agenda() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_my_facilitator_agenda() TO authenticated;

CREATE OR REPLACE FUNCTION public.rpc_registrar_evidencia_campo_facilitador(p_cotizacion_id uuid,p_facilitador_id uuid,p_acta_asistencia_url text,p_fotos_ejecucion_urls text[],p_observaciones_campo text DEFAULT NULL) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE pila_id uuid; package_id uuid;
BEGIN
  IF NOT public.is_admin_operaciones() AND NOT (public.current_app_role() = 'facilitador_externo' AND EXISTS(SELECT 1 FROM public.facilitadores WHERE id=p_facilitador_id AND user_id=auth.uid() AND activo)) THEN RAISE EXCEPTION 'Solo puedes registrar tus propias evidencias.'; END IF;
  IF NOT EXISTS(SELECT 1 FROM public.cotizaciones WHERE id=p_cotizacion_id AND facilitador_asignado_id=p_facilitador_id) THEN RAISE EXCEPTION 'La actividad no está asignada a este facilitador.'; END IF;
  IF p_acta_asistencia_url NOT LIKE 'https://%' OR COALESCE(cardinality(p_fotos_ejecucion_urls),0)=0 THEN RAISE EXCEPTION 'Adjunta acta y fotografías reales antes de registrar evidencias.'; END IF;
  SELECT id INTO pila_id FROM public.validaciones_seguridad_social WHERE facilitador_id=p_facilitador_id AND verificado_por_operaciones AND NOT bloqueado_para_servicio AND periodo_mes_anio=to_char(now() AT TIME ZONE 'America/Bogota','YYYY-MM') LIMIT 1;
  IF pila_id IS NULL THEN RAISE EXCEPTION 'Se requiere PILA vigente y verificada.'; END IF;
  INSERT INTO public.auditoria_sura_paquetes(cotizacion_id,facilitador_id,validacion_pila_id,acta_asistencia_firmada_url,fotos_ejecucion_urls,observaciones_facilitador_campo,estado_radicacion_sura)
    VALUES(p_cotizacion_id,p_facilitador_id,pila_id,p_acta_asistencia_url,p_fotos_ejecucion_urls,p_observaciones_campo,'EVIDENCIA_PENDIENTE_AUDITORIA')
    ON CONFLICT(cotizacion_id) DO UPDATE SET acta_asistencia_firmada_url=excluded.acta_asistencia_firmada_url,fotos_ejecucion_urls=excluded.fotos_ejecucion_urls,observaciones_facilitador_campo=excluded.observaciones_facilitador_campo,estado_radicacion_sura='EVIDENCIA_PENDIENTE_AUDITORIA' RETURNING id INTO package_id;
  RETURN jsonb_build_object('status','EVIDENCIA_CAMPO_REGISTRADA','paquete_auditoria_id',package_id);
END;
$$;

-- Sensitive buckets require a valid account; facilitator uploads live below auth.uid().
UPDATE storage.buckets SET public=false WHERE id IN ('auditoria-operaciones','propuestas-pdf','documentos-firmados','dinamicas-galeria');
CREATE POLICY app_bucket_boundary ON storage.objects AS RESTRICTIVE FOR ALL TO public
  USING (bucket_id NOT IN ('auditoria-operaciones','propuestas-pdf','documentos-firmados','dinamicas-galeria') OR (
    public.current_app_role() IN ('gerencia_general','admin_operaciones','ludica_vivencial','tecnica_higiene') OR (public.current_app_role()='facilitador_externo' AND bucket_id IN ('auditoria-operaciones','dinamicas-galeria') AND (storage.foldername(name))[1]=auth.uid()::text)))
  WITH CHECK (bucket_id NOT IN ('auditoria-operaciones','propuestas-pdf','documentos-firmados','dinamicas-galeria') OR (
    public.current_app_role() IN ('gerencia_general','admin_operaciones','ludica_vivencial','tecnica_higiene') OR (public.current_app_role()='facilitador_externo' AND bucket_id IN ('auditoria-operaciones','dinamicas-galeria') AND (storage.foldername(name))[1]=auth.uid()::text)));
CREATE POLICY app_bucket_member_upload ON storage.objects FOR INSERT TO authenticated WITH CHECK (bucket_id IN ('auditoria-operaciones','dinamicas-galeria') AND public.current_app_role() IS NOT NULL AND (storage.foldername(name))[1]=auth.uid()::text);
CREATE POLICY app_bucket_member_read ON storage.objects FOR SELECT TO authenticated USING (bucket_id IN ('auditoria-operaciones','dinamicas-galeria') AND public.current_app_role() IS NOT NULL AND (storage.foldername(name))[1]=auth.uid()::text);
CREATE POLICY app_bucket_member_update ON storage.objects FOR UPDATE TO authenticated USING (bucket_id IN ('auditoria-operaciones','dinamicas-galeria') AND public.current_app_role() IS NOT NULL AND (storage.foldername(name))[1]=auth.uid()::text) WITH CHECK (bucket_id IN ('auditoria-operaciones','dinamicas-galeria') AND public.current_app_role() IS NOT NULL AND (storage.foldername(name))[1]=auth.uid()::text);

-- Definer RPCs are never callable with the public anon key alone.
DO $$ DECLARE f record; BEGIN
  FOR f IN SELECT p.oid::regprocedure AS signature FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='public' AND p.prosecdef AND (p.proname LIKE 'rpc_%' OR p.proname IN ('get_current_user_role','is_gerencia','is_admin_operaciones','is_ludica_vivencial','is_tecnica_higiene','obtener_propuesta_segura_empresa_usuaria','app_can_use_line')) LOOP
    EXECUTE format('REVOKE EXECUTE ON FUNCTION %s FROM PUBLIC, anon',f.signature);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO authenticated, service_role',f.signature);
  END LOOP;
END $$;

-- Legacy lookup RPCs bypass table RLS; only the verified server may use them.
DO $$ DECLARE f record; BEGIN
  FOR f IN SELECT p.oid::regprocedure AS signature FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='public' AND p.proname IN ('match_dinamicas','obtener_propuesta_segura_empresa_usuaria') LOOP
    EXECUTE format('REVOKE EXECUTE ON FUNCTION %s FROM PUBLIC, anon, authenticated',f.signature);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO service_role',f.signature);
  END LOOP;
END $$;

ALTER FUNCTION public.rpc_generar_orden_logistica_automatica(uuid,timestamptz) RENAME TO internal_generate_quote_logistics;
REVOKE ALL ON FUNCTION public.internal_generate_quote_logistics(uuid,timestamptz) FROM PUBLIC, anon, authenticated;
CREATE OR REPLACE FUNCTION public.rpc_generar_orden_logistica_automatica(p_cotizacion_id uuid,p_fecha_entrega_programada timestamptz DEFAULT now()+interval '24 hours') RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE quote_line text;
BEGIN
  SELECT linea_operativa::text INTO quote_line FROM public.cotizaciones WHERE id=p_cotizacion_id;
  IF quote_line IS NULL THEN RAISE EXCEPTION 'La propuesta no existe.'; END IF;
  IF auth.role() <> 'service_role' AND NOT public.app_can_use_line(quote_line) THEN RAISE EXCEPTION 'No tienes permiso para generar la logística de esta propuesta.'; END IF;
  RETURN public.internal_generate_quote_logistics(p_cotizacion_id,p_fecha_entrega_programada);
END;
$$;
REVOKE ALL ON FUNCTION public.rpc_generar_orden_logistica_automatica(uuid,timestamptz) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.rpc_generar_orden_logistica_automatica(uuid,timestamptz) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.guard_quote_state_permission() RETURNS trigger
LANGUAGE plpgsql SET search_path=public AS $$
BEGIN
  IF auth.role() <> 'service_role' AND NEW.estado IN ('DESPACHADO','EJECUTADO_AUDITADO') AND NOT public.is_admin_operaciones() THEN
    IF TG_OP='INSERT' THEN RAISE EXCEPTION 'Solo Operaciones o Dirección pueden confirmar despacho o auditoría.'; END IF;
    IF NEW.estado IS DISTINCT FROM OLD.estado THEN RAISE EXCEPTION 'Solo Operaciones o Dirección pueden confirmar despacho o auditoría.'; END IF;
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER guard_quote_state_permission BEFORE INSERT OR UPDATE OF estado ON public.cotizaciones FOR EACH ROW EXECUTE FUNCTION public.guard_quote_state_permission();

COMMIT;
