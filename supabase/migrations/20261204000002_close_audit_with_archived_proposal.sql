BEGIN;

CREATE OR REPLACE FUNCTION public.rpc_radicar_paquete_auditoria_sura(
  p_cotizacion_id uuid, p_acta_asistencia_url text, p_informe_pedagogico_url text,
  p_calificacion_satisfaccion numeric DEFAULT NULL, p_usuario_radicador varchar DEFAULT NULL,
  p_aprobacion_email_id varchar DEFAULT NULL
) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE
  quote public.cotizaciones;
  evidence public.auditoria_sura_paquetes;
  pila_id uuid;
  reference text;
  approval text;
  report_path text;
  photo text;
BEGIN
  IF NOT public.is_admin_operaciones() THEN RAISE EXCEPTION 'Solo Operaciones o Dirección pueden cerrar la auditoría.'; END IF;
  SELECT * INTO quote FROM public.cotizaciones WHERE id=p_cotizacion_id FOR UPDATE;
  IF NOT FOUND OR NOT quote.firewall_precios_verificado THEN RAISE EXCEPTION 'La propuesta no existe o requiere revisión del documento metodológico.'; END IF;
  SELECT * INTO evidence FROM public.auditoria_sura_paquetes WHERE cotizacion_id=p_cotizacion_id FOR UPDATE;
  IF NOT FOUND OR evidence.facilitador_id IS DISTINCT FROM quote.facilitador_asignado_id THEN RAISE EXCEPTION 'Faltan las evidencias sincronizadas del facilitador asignado.'; END IF;
  IF p_acta_asistencia_url IS DISTINCT FROM evidence.acta_asistencia_firmada_url THEN RAISE EXCEPTION 'El acta no coincide con la evidencia registrada. Vuelve a sincronizarla.'; END IF;

  report_path:=substring(quote.pdf_tecnico_url FROM '^(?:storage://|https://[^/]+/storage/v1/object/(?:sign|public|authenticated)/)propuestas-pdf/([^?#]+)(?:[?#].*)?$');
  IF report_path IS NULL
    OR (report_path <> quote.codigo_consecutivo||'/PROPUESTA_METODOLOGICA.pdf'
      AND report_path !~ ('^'||quote.id::text||'/[0-9a-f]{64}/PROPUESTA_METODOLOGICA[.]pdf$'))
    OR p_informe_pedagogico_url IS DISTINCT FROM 'storage://propuestas-pdf/'||report_path THEN
    RAISE EXCEPTION 'Genera el informe técnico de esta propuesta antes de continuar.';
  END IF;
  PERFORM public.assert_stored_evidence(evidence.acta_asistencia_firmada_url,'attendance');
  IF COALESCE(cardinality(evidence.fotos_ejecucion_urls),0)=0 THEN RAISE EXCEPTION 'Faltan fotografías de la actividad.'; END IF;
  FOREACH photo IN ARRAY evidence.fotos_ejecucion_urls LOOP PERFORM public.assert_stored_evidence(photo,'photo'); END LOOP;
  PERFORM public.assert_stored_evidence(p_informe_pedagogico_url,'report');

  IF quote.propuesta_tecnica_payload @> '{"flujo_presupuesto":true}'::jsonb THEN
    IF NOT public.quotation_accepted(quote.id) THEN RAISE EXCEPTION 'La versión debe tener su aceptación registrada antes de cerrar la auditoría.'; END IF;
    approval:='SIGGY:'||quote.codigo_consecutivo;
  ELSE
    IF length(COALESCE(trim(p_aprobacion_email_id),'')) NOT BETWEEN 1 AND 150 OR p_aprobacion_email_id='MSG-SURA-VERIFICADO' THEN
      RAISE EXCEPTION 'Indica el comprobante real de aprobación del cliente.';
    END IF;
    approval:=trim(p_aprobacion_email_id);
  END IF;
  SELECT id INTO pila_id FROM public.validaciones_seguridad_social WHERE facilitador_id=quote.facilitador_asignado_id AND periodo_mes_anio=to_char(now() AT TIME ZONE 'America/Bogota','YYYY-MM') AND verificado_por_operaciones AND NOT bloqueado_para_servicio FOR SHARE;
  IF pila_id IS NULL THEN RAISE EXCEPTION 'Se requiere PILA vigente y verificada.'; END IF;
  reference := COALESCE(evidence.numero_radicado_sura,'AUD-'||to_char(now() AT TIME ZONE 'America/Bogota','YYYYMM')||'-'||upper(substr(md5(p_cotizacion_id::text),1,10)));
  UPDATE public.auditoria_sura_paquetes SET validacion_pila_id=pila_id,aprobacion_cliente_email_id=approval,informe_pedagogico_url=p_informe_pedagogico_url,evaluacion_satisfaccion_puntaje=p_calificacion_satisfaccion,
    estado_radicacion_sura='AUDITORIA_REGISTRADA',numero_radicado_sura=reference,radicado_por=auth.uid()::text,fecha_radicacion=now() WHERE id=evidence.id;
  UPDATE public.cotizaciones SET estado='EJECUTADO_AUDITADO' WHERE id=quote.id;
  RETURN jsonb_build_object('status','AUDITORIA_REGISTRADA','numero_radicado_sura',reference,'paquete_auditoria_id',evidence.id,'external_submission',false,'approval_reference',approval);
END;
$$;

COMMIT;
