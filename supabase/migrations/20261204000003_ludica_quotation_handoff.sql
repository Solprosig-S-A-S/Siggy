BEGIN;

CREATE FUNCTION public.save_ludica_quotation_draft(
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

  INSERT INTO public.empresas(nit,nombre_razon_social,canal,municipio_predeterminado,contacto_email,gestor_sura_email)
  VALUES (p_company->>'nit',p_company->>'nombre_razon_social',(p_quote->>'canal')::public.canal_cliente,
    p_company->>'municipio_predeterminado',p_company->>'contacto_email',p_company->>'gestor_sura_email')
  ON CONFLICT (nit) DO UPDATE SET nombre_razon_social=EXCLUDED.nombre_razon_social,canal=EXCLUDED.canal,
    municipio_predeterminado=EXCLUDED.municipio_predeterminado,contacto_email=EXCLUDED.contacto_email,
    gestor_sura_email=EXCLUDED.gestor_sura_email
  RETURNING id INTO company_id;

  IF actor='ludica_vivencial' THEN
    p_quote := p_quote || '{"facilitador_asignado_id":null,"propuesta_economica_payload":{},"subtotal_honorarios":0,"subtotal_insumos":0,"costo_transporte":0,"subtotal_operativo":0,"margen_comercial_porcentaje":0,"valor_margen_comercial":0,"base_gravable":0,"valor_iva":0,"total_propuesta":0,"requires_financial_review":true}'::jsonb;
  END IF;
  saved_id := public.save_app_quotation(p_quote || jsonb_build_object('empresa_id',company_id));
  RETURN (SELECT jsonb_build_object('id',q.id,'actualizado_en',q.actualizado_en,
    'requires_financial_review',q.requires_financial_review) FROM public.cotizaciones q WHERE q.id=saved_id);
END;
$$;

REVOKE ALL ON FUNCTION public.save_ludica_quotation_draft(jsonb,jsonb,timestamptz) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.save_ludica_quotation_draft(jsonb,jsonb,timestamptz) TO authenticated;

COMMIT;
