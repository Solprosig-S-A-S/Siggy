BEGIN;

ALTER TABLE public.cotizaciones ADD COLUMN requires_financial_review boolean NOT NULL DEFAULT false;

-- Keep the permission decision in the database as well as the UI and Edge functions.
CREATE OR REPLACE FUNCTION public.app_can_see_economics(line text) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
  SELECT COALESCE(public.current_app_role() IN ('gerencia_general','admin_operaciones')
    OR (public.current_app_role()='tecnica_higiene' AND line='TECNICA_HIGIENE'),false);
$$;
REVOKE ALL ON FUNCTION public.app_can_see_economics(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.app_can_see_economics(text) TO authenticated, service_role;

-- All browser reads of complete quotations use a role-filtered projection.
-- Direct REST access retains only non-financial columns, including technical PDFs.
REVOKE SELECT, INSERT, UPDATE ON public.cotizaciones FROM PUBLIC, anon, authenticated;
REVOKE SELECT (propuesta_economica_payload,subtotal_honorarios,subtotal_insumos,costo_transporte,subtotal_operativo,margen_comercial_porcentaje,valor_margen_comercial,base_gravable,iva_porcentaje,valor_iva,total_propuesta,pdf_economico_url) ON public.cotizaciones FROM PUBLIC,anon,authenticated;
DO $$ DECLARE columns text; BEGIN
  SELECT string_agg(quote_ident(attname),',') INTO columns FROM pg_attribute
    WHERE attrelid='public.cotizaciones'::regclass AND attnum>0 AND NOT attisdropped
    AND attname <> ALL(ARRAY['propuesta_economica_payload','subtotal_honorarios','subtotal_insumos','costo_transporte','subtotal_operativo','margen_comercial_porcentaje','valor_margen_comercial','base_gravable','iva_porcentaje','valor_iva','total_propuesta','pdf_economico_url']);
  EXECUTE format('GRANT SELECT (%s) ON public.cotizaciones TO authenticated', columns);
END $$;
GRANT UPDATE (propuesta_tecnica_payload,estado,aprobado_por,fecha_aprobacion) ON public.cotizaciones TO authenticated;
REVOKE ALL ON public.vw_auditoria_cumplimiento_sura FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.get_my_quotations() RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
  SELECT COALESCE(jsonb_agg((CASE WHEN public.app_can_see_economics(q.linea_operativa::text)
    THEN to_jsonb(q) ELSE to_jsonb(q)-ARRAY['propuesta_economica_payload','subtotal_honorarios','subtotal_insumos','costo_transporte','subtotal_operativo','margen_comercial_porcentaje','valor_margen_comercial','base_gravable','iva_porcentaje','valor_iva','total_propuesta','pdf_economico_url'] END)
    || jsonb_build_object('empresas',to_jsonb(e)) ORDER BY q.creado_en DESC),'[]'::jsonb)
  FROM public.cotizaciones q LEFT JOIN public.empresas e ON e.id=q.empresa_id
  WHERE public.app_can_use_line(q.linea_operativa::text);
$$;
REVOKE ALL ON FUNCTION public.get_my_quotations() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_my_quotations() TO authenticated;

-- Explicit writes do not require returning confidential columns to the browser.
CREATE OR REPLACE FUNCTION public.save_app_quotation(p_quote jsonb) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE incoming public.cotizaciones; existing_record public.cotizaciones; existing_line text; saved_id uuid;
BEGIN
  incoming := jsonb_populate_record(NULL::public.cotizaciones,p_quote);
  IF NOT public.app_can_use_line(incoming.linea_operativa::text) THEN RAISE EXCEPTION 'No puedes guardar propuestas de esta línea.'; END IF;
  IF incoming.codigo_consecutivo IS NULL OR incoming.codigo_consecutivo !~ '^[A-Za-z0-9_-]{1,50}$' THEN RAISE EXCEPTION 'El código de propuesta no es válido.'; END IF;
  -- Serialize inserts and updates of the same code before checking the existing line.
  PERFORM pg_advisory_xact_lock(hashtextextended(incoming.codigo_consecutivo,1));
  SELECT * INTO existing_record FROM public.cotizaciones WHERE codigo_consecutivo=incoming.codigo_consecutivo FOR UPDATE;
  existing_line := existing_record.linea_operativa::text;
  IF FOUND AND NOT public.app_can_use_line(existing_line) THEN RAISE EXCEPTION 'La propuesta pertenece a otra línea.'; END IF;
  IF existing_line IS NOT NULL AND existing_line<>incoming.linea_operativa::text AND NOT public.is_admin_operaciones() THEN RAISE EXCEPTION 'Solo Operaciones o Dirección pueden trasladar una propuesta entre líneas.'; END IF;
  IF existing_line IS NOT NULL AND NOT public.app_can_see_economics(existing_line) THEN
    IF incoming.canal IS DISTINCT FROM existing_record.canal THEN RAISE EXCEPTION 'Solo Operaciones o Dirección pueden cambiar el canal comercial de una propuesta guardada.'; END IF;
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
  INSERT INTO public.cotizaciones (codigo_consecutivo,empresa_id,facilitador_asignado_id,canal,linea_operativa,tematica,espacio,aforo,duracion_horas,municipio_destino,document_images,propuesta_tecnica_payload,propuesta_economica_payload,subtotal_honorarios,subtotal_insumos,costo_transporte,iva_porcentaje,total_propuesta,subtotal_operativo,margen_comercial_porcentaje,valor_margen_comercial,base_gravable,valor_iva,firewall_precios_verificado,hash_integridad_firewall,estado,creado_por,requires_financial_review)
    VALUES (incoming.codigo_consecutivo,incoming.empresa_id,incoming.facilitador_asignado_id,incoming.canal,incoming.linea_operativa,incoming.tematica,incoming.espacio,incoming.aforo,incoming.duracion_horas,incoming.municipio_destino,incoming.document_images,incoming.propuesta_tecnica_payload,incoming.propuesta_economica_payload,incoming.subtotal_honorarios,incoming.subtotal_insumos,incoming.costo_transporte,incoming.iva_porcentaje,incoming.total_propuesta,incoming.subtotal_operativo,incoming.margen_comercial_porcentaje,incoming.valor_margen_comercial,incoming.base_gravable,incoming.valor_iva,incoming.firewall_precios_verificado,incoming.hash_integridad_firewall,incoming.estado,auth.uid()::text,CASE WHEN public.app_can_see_economics(incoming.linea_operativa::text) THEN COALESCE(incoming.requires_financial_review,false) ELSE true END)
  ON CONFLICT(codigo_consecutivo) DO UPDATE SET
    empresa_id=EXCLUDED.empresa_id,
    facilitador_asignado_id=EXCLUDED.facilitador_asignado_id,
    canal=EXCLUDED.canal,
    linea_operativa=EXCLUDED.linea_operativa,
    tematica=EXCLUDED.tematica,
    espacio=EXCLUDED.espacio,
    aforo=EXCLUDED.aforo,
    duracion_horas=EXCLUDED.duracion_horas,
    municipio_destino=EXCLUDED.municipio_destino,
    document_images=EXCLUDED.document_images,
    propuesta_tecnica_payload=EXCLUDED.propuesta_tecnica_payload,
    propuesta_economica_payload=CASE WHEN public.app_can_see_economics(cotizaciones.linea_operativa::text) THEN EXCLUDED.propuesta_economica_payload ELSE cotizaciones.propuesta_economica_payload END,
    subtotal_honorarios=CASE WHEN public.app_can_see_economics(cotizaciones.linea_operativa::text) THEN EXCLUDED.subtotal_honorarios ELSE cotizaciones.subtotal_honorarios END,
    subtotal_insumos=CASE WHEN public.app_can_see_economics(cotizaciones.linea_operativa::text) THEN EXCLUDED.subtotal_insumos ELSE cotizaciones.subtotal_insumos END,
    costo_transporte=CASE WHEN public.app_can_see_economics(cotizaciones.linea_operativa::text) THEN EXCLUDED.costo_transporte ELSE cotizaciones.costo_transporte END,
    iva_porcentaje=CASE WHEN public.app_can_see_economics(cotizaciones.linea_operativa::text) THEN EXCLUDED.iva_porcentaje ELSE cotizaciones.iva_porcentaje END,
    total_propuesta=CASE WHEN public.app_can_see_economics(cotizaciones.linea_operativa::text) THEN EXCLUDED.total_propuesta ELSE cotizaciones.total_propuesta END,
    subtotal_operativo=CASE WHEN public.app_can_see_economics(cotizaciones.linea_operativa::text) THEN EXCLUDED.subtotal_operativo ELSE cotizaciones.subtotal_operativo END,
    margen_comercial_porcentaje=CASE WHEN public.app_can_see_economics(cotizaciones.linea_operativa::text) THEN EXCLUDED.margen_comercial_porcentaje ELSE cotizaciones.margen_comercial_porcentaje END,
    valor_margen_comercial=CASE WHEN public.app_can_see_economics(cotizaciones.linea_operativa::text) THEN EXCLUDED.valor_margen_comercial ELSE cotizaciones.valor_margen_comercial END,
    base_gravable=CASE WHEN public.app_can_see_economics(cotizaciones.linea_operativa::text) THEN EXCLUDED.base_gravable ELSE cotizaciones.base_gravable END,
    valor_iva=CASE WHEN public.app_can_see_economics(cotizaciones.linea_operativa::text) THEN EXCLUDED.valor_iva ELSE cotizaciones.valor_iva END,
    firewall_precios_verificado=EXCLUDED.firewall_precios_verificado,
    hash_integridad_firewall=EXCLUDED.hash_integridad_firewall,
    estado=EXCLUDED.estado,
    requires_financial_review=CASE WHEN public.app_can_see_economics(cotizaciones.linea_operativa::text) THEN EXCLUDED.requires_financial_review
      ELSE cotizaciones.requires_financial_review OR cotizaciones.canal IS DISTINCT FROM EXCLUDED.canal
        OR cotizaciones.empresa_id IS DISTINCT FROM EXCLUDED.empresa_id OR cotizaciones.aforo IS DISTINCT FROM EXCLUDED.aforo
        OR cotizaciones.duracion_horas IS DISTINCT FROM EXCLUDED.duracion_horas OR cotizaciones.municipio_destino IS DISTINCT FROM EXCLUDED.municipio_destino
        OR cotizaciones.tematica IS DISTINCT FROM EXCLUDED.tematica OR cotizaciones.propuesta_tecnica_payload IS DISTINCT FROM EXCLUDED.propuesta_tecnica_payload END
  RETURNING id INTO saved_id;
  RETURN saved_id;
END;
$$;
REVOKE ALL ON FUNCTION public.save_app_quotation(jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.save_app_quotation(jsonb) TO authenticated;

CREATE OR REPLACE FUNCTION public.guard_quotation_economic_review() RETURNS trigger
LANGUAGE plpgsql SET search_path=public AS $$
BEGIN
  IF public.current_app_role()='ludica_vivencial' THEN
    IF TG_OP='INSERT' THEN NEW.requires_financial_review:=true;
    ELSE NEW.requires_financial_review:=OLD.requires_financial_review
      OR ROW(NEW.empresa_id,NEW.aforo,NEW.duracion_horas,NEW.municipio_destino,NEW.tematica,NEW.propuesta_tecnica_payload,NEW.document_images)
        IS DISTINCT FROM ROW(OLD.empresa_id,OLD.aforo,OLD.duracion_horas,OLD.municipio_destino,OLD.tematica,OLD.propuesta_tecnica_payload,OLD.document_images);
    END IF;
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER guard_quotation_economic_review BEFORE INSERT OR UPDATE ON public.cotizaciones FOR EACH ROW EXECUTE FUNCTION public.guard_quotation_economic_review();

-- Other legacy tables and storage routes must not re-expose financial documents.
CREATE POLICY logistics_read_operations_only ON public.ordenes_logistica_insumos AS RESTRICTIVE FOR SELECT TO authenticated USING(public.is_admin_operaciones());
CREATE POLICY quotation_pdf_scope ON storage.objects AS RESTRICTIVE FOR ALL TO authenticated
  USING (bucket_id<>'propuestas-pdf' OR public.is_admin_operaciones() OR EXISTS(
    SELECT 1 FROM public.cotizaciones q WHERE q.codigo_consecutivo=split_part(name,'/',1)
      AND public.app_can_use_line(q.linea_operativa::text)
      AND (public.app_can_see_economics(q.linea_operativa::text) OR name=q.codigo_consecutivo||'/PROPUESTA_METODOLOGICA.pdf')))
  WITH CHECK (bucket_id<>'propuestas-pdf' OR public.is_admin_operaciones() OR EXISTS(
    SELECT 1 FROM public.cotizaciones q WHERE q.codigo_consecutivo=split_part(name,'/',1)
      AND public.app_can_use_line(q.linea_operativa::text)
      AND (public.app_can_see_economics(q.linea_operativa::text) OR name=q.codigo_consecutivo||'/PROPUESTA_METODOLOGICA.pdf')));

-- A queued write or direct REST call must meet the same PILA condition as the form.
CREATE OR REPLACE FUNCTION public.guard_calendar_facilitator_compliance() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE support_id uuid;
BEGIN
  IF TG_OP='UPDATE' THEN
    IF NEW.status IS NOT DISTINCT FROM OLD.status AND NEW.assigned_worker_id IS NOT DISTINCT FROM OLD.assigned_worker_id
      AND NEW.start_time IS NOT DISTINCT FROM OLD.start_time AND NEW.end_time IS NOT DISTINCT FROM OLD.end_time THEN RETURN NEW; END IF;
  END IF;
  IF NEW.status IN ('pending','cancelled') THEN RETURN NEW; END IF;
  IF NEW.assigned_worker_id IS NULL OR NOT EXISTS(SELECT 1 FROM public.facilitadores WHERE id=NEW.assigned_worker_id AND activo) THEN
    RAISE EXCEPTION 'Asigna un facilitador activo antes de confirmar la actividad.';
  END IF;
  SELECT id INTO support_id FROM public.validaciones_seguridad_social
    WHERE facilitador_id=NEW.assigned_worker_id AND periodo_mes_anio=to_char(now() AT TIME ZONE 'America/Bogota','YYYY-MM')
      AND verificado_por_operaciones AND NOT bloqueado_para_servicio AND COALESCE(trim(soporte_pago_url),'')<>'' FOR SHARE;
  IF support_id IS NULL THEN RAISE EXCEPTION 'El facilitador no tiene PILA vigente y verificada. Guarda la actividad como pendiente.'; END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER guard_calendar_facilitator_compliance BEFORE INSERT OR UPDATE ON public.calendar_events
  FOR EACH ROW EXECUTE FUNCTION public.guard_calendar_facilitator_compliance();

-- Evidence is stored as a durable storage:// reference, not an expiring signed URL.
CREATE OR REPLACE FUNCTION public.assert_stored_evidence(p_reference text,p_kind text,p_owner uuid DEFAULT NULL) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,storage AS $$
DECLARE parts text[]; object_mime text;
BEGIN
  parts := regexp_match(p_reference,'^storage://([^/]+)/(.+)$');
  IF parts IS NULL OR p_reference IS NULL OR parts[2] ~ '(^|/)(\.\.?|)(/|$)' OR parts[2] ~ '[[:cntrl:]]' THEN RAISE EXCEPTION 'La evidencia no tiene una referencia válida de almacenamiento.'; END IF;
  IF p_kind='report' THEN
    IF parts[1]<>'propuestas-pdf' THEN RAISE EXCEPTION 'El informe debe ser un PDF generado en la aplicación.'; END IF;
  ELSIF p_kind='photo' THEN
    IF parts[1] NOT IN ('auditoria-operaciones','dinamicas-galeria') THEN RAISE EXCEPTION 'La fotografía debe estar en el almacenamiento autorizado.'; END IF;
  ELSIF p_kind='attendance' THEN
    IF parts[1] NOT IN ('auditoria-operaciones','documentos-firmados') THEN RAISE EXCEPTION 'El acta debe estar en el almacenamiento autorizado.'; END IF;
  ELSE RAISE EXCEPTION 'Tipo de evidencia no válido.'; END IF;
  IF p_owner IS NOT NULL AND split_part(parts[2],'/',1)<>p_owner::text THEN RAISE EXCEPTION 'La evidencia pertenece a otra cuenta.'; END IF;
  SELECT metadata->>'mimetype' INTO object_mime FROM storage.objects WHERE bucket_id=parts[1] AND name=parts[2];
  IF NOT FOUND THEN RAISE EXCEPTION 'El archivo de evidencia no existe. Sube y sincroniza el archivo antes de continuar.'; END IF;
  IF p_kind='photo' AND COALESCE(object_mime,'') NOT IN ('image/jpeg','image/png','image/webp') THEN RAISE EXCEPTION 'El archivo de fotografía debe ser una imagen admitida.'; END IF;
  IF p_kind='report' AND object_mime IS DISTINCT FROM 'application/pdf' THEN RAISE EXCEPTION 'El informe debe estar almacenado como PDF.'; END IF;
  IF p_kind='attendance' AND COALESCE(object_mime,'') NOT IN ('application/pdf','image/jpeg','image/png','image/webp') THEN RAISE EXCEPTION 'El acta debe ser un PDF o una imagen admitida.'; END IF;
END;
$$;
REVOKE ALL ON FUNCTION public.assert_stored_evidence(text,text,uuid) FROM PUBLIC,anon,authenticated;

CREATE OR REPLACE FUNCTION public.rpc_registrar_evidencia_campo_facilitador(p_cotizacion_id uuid,p_facilitador_id uuid,p_acta_asistencia_url text,p_fotos_ejecucion_urls text[],p_observaciones_campo text DEFAULT NULL) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE pila_id uuid; package_id uuid; photo text; owner_id uuid; package_state text;
BEGIN
  IF NOT public.is_admin_operaciones() THEN
    IF public.current_app_role() IS DISTINCT FROM 'facilitador_externo' OR NOT EXISTS(SELECT 1 FROM public.facilitadores WHERE id=p_facilitador_id AND user_id=auth.uid() AND activo) THEN RAISE EXCEPTION 'Solo puedes registrar tus propias evidencias.'; END IF;
    owner_id := auth.uid();
  END IF;
  PERFORM 1 FROM public.cotizaciones WHERE id=p_cotizacion_id AND facilitador_asignado_id=p_facilitador_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'La actividad no está asignada a este facilitador.'; END IF;
  SELECT estado_radicacion_sura INTO package_state FROM public.auditoria_sura_paquetes WHERE cotizacion_id=p_cotizacion_id FOR UPDATE;
  IF package_state IN ('AUDITORIA_REGISTRADA','RADICADO_EXITOSO_ARL_SURA') AND NOT public.is_admin_operaciones() THEN RAISE EXCEPTION 'La auditoría ya fue cerrada. Solicita su revisión a Operaciones.'; END IF;
  IF COALESCE(cardinality(p_fotos_ejecucion_urls),0) NOT BETWEEN 1 AND 20 THEN RAISE EXCEPTION 'Adjunta entre 1 y 20 fotografías reales.'; END IF;
  IF COALESCE(length(p_observaciones_campo),0)>10000 THEN RAISE EXCEPTION 'Las observaciones superan el límite de 10.000 caracteres.'; END IF;
  PERFORM public.assert_stored_evidence(p_acta_asistencia_url,'attendance',owner_id);
  FOREACH photo IN ARRAY p_fotos_ejecucion_urls LOOP PERFORM public.assert_stored_evidence(photo,'photo',owner_id); END LOOP;
  SELECT id INTO pila_id FROM public.validaciones_seguridad_social WHERE facilitador_id=p_facilitador_id AND verificado_por_operaciones AND NOT bloqueado_para_servicio AND periodo_mes_anio=to_char(now() AT TIME ZONE 'America/Bogota','YYYY-MM') FOR SHARE;
  IF pila_id IS NULL THEN RAISE EXCEPTION 'Se requiere PILA vigente y verificada.'; END IF;
  INSERT INTO public.auditoria_sura_paquetes(cotizacion_id,facilitador_id,validacion_pila_id,acta_asistencia_firmada_url,fotos_ejecucion_urls,observaciones_facilitador_campo,estado_radicacion_sura)
    VALUES(p_cotizacion_id,p_facilitador_id,pila_id,p_acta_asistencia_url,p_fotos_ejecucion_urls,p_observaciones_campo,'EVIDENCIA_PENDIENTE_AUDITORIA')
    ON CONFLICT(cotizacion_id) DO UPDATE SET facilitador_id=excluded.facilitador_id,validacion_pila_id=excluded.validacion_pila_id,acta_asistencia_firmada_url=excluded.acta_asistencia_firmada_url,fotos_ejecucion_urls=excluded.fotos_ejecucion_urls,observaciones_facilitador_campo=excluded.observaciones_facilitador_campo,estado_radicacion_sura='EVIDENCIA_PENDIENTE_AUDITORIA' RETURNING id INTO package_id;
  RETURN jsonb_build_object('status','EVIDENCIA_CAMPO_REGISTRADA','paquete_auditoria_id',package_id);
END;
$$;
REVOKE ALL ON FUNCTION public.rpc_registrar_evidencia_campo_facilitador(uuid,uuid,text,text[],text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.rpc_registrar_evidencia_campo_facilitador(uuid,uuid,text,text[],text) TO authenticated;

CREATE OR REPLACE FUNCTION public.rpc_radicar_paquete_auditoria_sura(p_cotizacion_id uuid,p_acta_asistencia_url text,p_informe_pedagogico_url text,p_calificacion_satisfaccion numeric DEFAULT NULL,p_usuario_radicador varchar DEFAULT NULL,p_aprobacion_email_id varchar DEFAULT NULL) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE quote public.cotizaciones; evidence public.auditoria_sura_paquetes; pila_id uuid; reference text; photo text;
BEGIN
  IF NOT public.is_admin_operaciones() THEN RAISE EXCEPTION 'Solo Operaciones o Dirección pueden cerrar la auditoría.'; END IF;
  SELECT * INTO quote FROM public.cotizaciones WHERE id=p_cotizacion_id FOR UPDATE;
  IF NOT FOUND OR NOT quote.firewall_precios_verificado THEN RAISE EXCEPTION 'La propuesta no existe o requiere revisión del documento metodológico.'; END IF;
  SELECT * INTO evidence FROM public.auditoria_sura_paquetes WHERE cotizacion_id=p_cotizacion_id FOR UPDATE;
  IF NOT FOUND OR evidence.facilitador_id IS DISTINCT FROM quote.facilitador_asignado_id THEN RAISE EXCEPTION 'Faltan las evidencias sincronizadas del facilitador asignado.'; END IF;
  IF p_acta_asistencia_url IS DISTINCT FROM evidence.acta_asistencia_firmada_url THEN RAISE EXCEPTION 'El acta no coincide con la evidencia registrada. Vuelve a sincronizarla.'; END IF;
  IF p_informe_pedagogico_url IS DISTINCT FROM 'storage://propuestas-pdf/'||quote.codigo_consecutivo||'/PROPUESTA_METODOLOGICA.pdf' OR quote.pdf_tecnico_url IS NULL THEN RAISE EXCEPTION 'Genera el informe técnico de esta propuesta antes de continuar.'; END IF;
  PERFORM public.assert_stored_evidence(evidence.acta_asistencia_firmada_url,'attendance');
  IF COALESCE(cardinality(evidence.fotos_ejecucion_urls),0)=0 THEN RAISE EXCEPTION 'Faltan fotografías de la actividad.'; END IF;
  FOREACH photo IN ARRAY evidence.fotos_ejecucion_urls LOOP PERFORM public.assert_stored_evidence(photo,'photo'); END LOOP;
  PERFORM public.assert_stored_evidence(p_informe_pedagogico_url,'report');
  IF length(COALESCE(trim(p_aprobacion_email_id),'')) NOT BETWEEN 1 AND 150 OR p_aprobacion_email_id='MSG-SURA-VERIFICADO' THEN RAISE EXCEPTION 'Indica el comprobante real de aprobación del cliente.'; END IF;
  SELECT id INTO pila_id FROM public.validaciones_seguridad_social WHERE facilitador_id=quote.facilitador_asignado_id AND periodo_mes_anio=to_char(now() AT TIME ZONE 'America/Bogota','YYYY-MM') AND verificado_por_operaciones AND NOT bloqueado_para_servicio FOR SHARE;
  IF pila_id IS NULL THEN RAISE EXCEPTION 'Se requiere PILA vigente y verificada.'; END IF;
  reference := COALESCE(evidence.numero_radicado_sura,'AUD-'||to_char(now() AT TIME ZONE 'America/Bogota','YYYYMM')||'-'||upper(substr(md5(p_cotizacion_id::text),1,10)));
  UPDATE public.auditoria_sura_paquetes SET validacion_pila_id=pila_id,aprobacion_cliente_email_id=p_aprobacion_email_id,informe_pedagogico_url=p_informe_pedagogico_url,evaluacion_satisfaccion_puntaje=p_calificacion_satisfaccion,
    estado_radicacion_sura='AUDITORIA_REGISTRADA',numero_radicado_sura=reference,radicado_por=auth.uid()::text,fecha_radicacion=now() WHERE id=evidence.id;
  UPDATE public.cotizaciones SET estado='EJECUTADO_AUDITADO' WHERE id=quote.id;
  RETURN jsonb_build_object('status','AUDITORIA_REGISTRADA','numero_radicado_sura',reference,'paquete_auditoria_id',evidence.id,'external_submission',false);
END;
$$;
REVOKE ALL ON FUNCTION public.rpc_radicar_paquete_auditoria_sura(uuid,text,text,numeric,varchar,varchar) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.rpc_radicar_paquete_auditoria_sura(uuid,text,text,numeric,varchar,varchar) TO authenticated;

-- Durable approval leases allow recovery without sending duplicate invitations.
ALTER TABLE public.app_access_requests ADD COLUMN processing_started_at timestamptz, ADD COLUMN processing_token uuid;
CREATE OR REPLACE FUNCTION public.find_access_auth_user(p_email text) RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=auth,public AS $$
  SELECT jsonb_build_object('id',id,'email',email,'email_confirmed',email_confirmed_at IS NOT NULL)
    FROM auth.users WHERE lower(email)=lower(trim(p_email));
$$;
REVOKE ALL ON FUNCTION public.find_access_auth_user(text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.find_access_auth_user(text) TO service_role;

COMMIT;
