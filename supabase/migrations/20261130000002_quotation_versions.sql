BEGIN;

CREATE TABLE public.quotation_versions (
  quote_id uuid PRIMARY KEY REFERENCES public.cotizaciones(id),
  original_quote_id uuid NOT NULL REFERENCES public.cotizaciones(id),
  version_number integer NOT NULL CHECK (version_number > 0),
  UNIQUE (original_quote_id, version_number)
);
ALTER TABLE public.quotation_versions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.quotation_versions FROM PUBLIC, anon, authenticated;

CREATE FUNCTION public.quotation_version_history(p_code text)
RETURNS TABLE(code text, version_number integer, status text, created_at timestamptz)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public AS $$
DECLARE selected_quote public.cotizaciones%ROWTYPE; original_id uuid;
BEGIN
  IF public.is_admin_operaciones() IS NOT TRUE THEN RAISE EXCEPTION 'Solo Operaciones y Dirección pueden consultar estas versiones.'; END IF;
  SELECT * INTO selected_quote FROM public.cotizaciones q WHERE q.codigo_consecutivo=p_code;
  IF NOT FOUND OR NOT COALESCE(selected_quote.propuesta_tecnica_payload @> '{"flujo_presupuesto":true}',false) THEN RETURN; END IF;
  SELECT v.original_quote_id INTO original_id FROM public.quotation_versions v WHERE v.quote_id=selected_quote.id;
  IF original_id IS NULL THEN
    RETURN QUERY SELECT selected_quote.codigo_consecutivo::text,1,selected_quote.estado::text,selected_quote.creado_en;
    RETURN;
  END IF;
  RETURN QUERY SELECT q.codigo_consecutivo::text,v.version_number,q.estado::text,q.creado_en
    FROM public.quotation_versions v JOIN public.cotizaciones q ON q.id=v.quote_id
    WHERE v.original_quote_id=original_id ORDER BY v.version_number DESC;
END;
$$;

CREATE FUNCTION public.open_quotation_version(p_code text) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public AS $$
DECLARE result jsonb;
BEGIN
  IF public.is_admin_operaciones() IS NOT TRUE THEN RAISE EXCEPTION 'Solo Operaciones y Dirección pueden abrir estas versiones.'; END IF;
  SELECT to_jsonb(q) || jsonb_build_object(
    'empresa_nombre',COALESCE(q.propuesta_tecnica_payload->'empresa_usuaria'->>'razon_social',e.nombre_razon_social,''),
    'empresa_nit',COALESCE(q.propuesta_tecnica_payload->'empresa_usuaria'->>'nit',e.nit,''),
    'contacto_email',COALESCE(e.contacto_email,''),'gestor_sura_email',COALESCE(e.gestor_sura_email,''),
    'facilitador_id','','facilitador_nombre','','propuesta_economica_payload',COALESCE(q.propuesta_economica_payload,'{}'::jsonb)
  ) INTO result FROM public.cotizaciones q LEFT JOIN public.empresas e ON e.id=q.empresa_id
  WHERE q.codigo_consecutivo=p_code AND q.propuesta_tecnica_payload @> '{"flujo_presupuesto":true}';
  IF result IS NULL THEN RAISE EXCEPTION 'La versión solicitada no se encontró.'; END IF;
  RETURN result;
END;
$$;

CREATE FUNCTION public.create_quotation_version(p_code text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE selected_quote public.cotizaciones%ROWTYPE; latest public.cotizaciones%ROWTYPE;
  original_id uuid; last_id uuid; last_number integer; next_id uuid; next_code text; next_payload jsonb;
BEGIN
  IF public.is_admin_operaciones() IS NOT TRUE THEN RAISE EXCEPTION 'Solo Operaciones y Dirección pueden crear una versión.'; END IF;
  SELECT * INTO selected_quote FROM public.cotizaciones q WHERE q.codigo_consecutivo=p_code;
  IF NOT FOUND OR NOT COALESCE(selected_quote.propuesta_tecnica_payload @> '{"flujo_presupuesto":true}',false) THEN
    RAISE EXCEPTION 'Selecciona una cotización con matriz de presupuesto.';
  END IF;
  IF selected_quote.estado::text <> 'DESPACHADO' THEN RAISE EXCEPTION 'La versión de origen debe estar despachada.'; END IF;
  SELECT v.original_quote_id INTO original_id FROM public.quotation_versions v WHERE v.quote_id=selected_quote.id;
  original_id := COALESCE(original_id,selected_quote.id);
  PERFORM pg_advisory_xact_lock(hashtextextended(original_id::text,2));
  INSERT INTO public.quotation_versions(quote_id,original_quote_id,version_number) VALUES (original_id,original_id,1)
    ON CONFLICT (quote_id) DO NOTHING;
  SELECT v.version_number,v.quote_id INTO last_number,last_id
    FROM public.quotation_versions v
    WHERE v.original_quote_id=original_id ORDER BY v.version_number DESC LIMIT 1;
  SELECT * INTO STRICT latest FROM public.cotizaciones q WHERE q.id=last_id FOR UPDATE;
  IF latest.estado::text='BORRADOR_IA' THEN RETURN public.open_quotation_version(latest.codigo_consecutivo); END IF;
  IF latest.estado::text<>'DESPACHADO' THEN RAISE EXCEPTION 'La última versión de la propuesta está cerrada.'; END IF;
  next_code := 'COT-'||replace(gen_random_uuid()::text,'-','')||'-V'||(last_number+1)::text;
  next_payload := to_jsonb(latest) || jsonb_build_object(
    'codigo_consecutivo',next_code,'estado','BORRADOR_IA','requires_financial_review',true,
    'facilitador_asignado_id',NULL,'propuesta_economica_payload',
    jsonb_set(COALESCE(latest.propuesta_economica_payload,'{}'::jsonb)-'matriz_generada','{matriz_presupuesto,reviewed}','false'::jsonb,false)
  );
  next_id := public.save_app_quotation(next_payload);
  INSERT INTO public.quotation_versions(quote_id,original_quote_id,version_number) VALUES(next_id,original_id,last_number+1);
  RETURN public.open_quotation_version(next_code);
END;
$$;

REVOKE ALL ON FUNCTION public.quotation_version_history(text), public.open_quotation_version(text), public.create_quotation_version(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.quotation_version_history(text), public.open_quotation_version(text), public.create_quotation_version(text) TO authenticated;
COMMIT;
