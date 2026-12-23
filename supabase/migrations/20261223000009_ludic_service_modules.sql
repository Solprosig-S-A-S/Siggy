BEGIN;

CREATE TABLE public.ludic_service_modules (
  quote_id uuid PRIMARY KEY REFERENCES public.cotizaciones(id),
  revision integer NOT NULL CHECK (revision > 0),
  modules jsonb NOT NULL CHECK (jsonb_typeof(modules) = 'array'),
  updated_by uuid NOT NULL REFERENCES auth.users(id),
  updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.ludic_service_modules ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.ludic_service_modules FROM PUBLIC, anon, authenticated;

CREATE FUNCTION public.ludic_modules(p_quote uuid, p_revision integer DEFAULT NULL, p_modules jsonb DEFAULT NULL)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=''
AS $$
DECLARE
  saved public.ludic_service_modules;
  current_revision integer;
BEGIN
  IF auth.uid() IS NULL OR public.app_can_use_line('LUDICA_VIVENCIAL') IS NOT TRUE THEN
    RAISE EXCEPTION 'Acceso reservado a coordinación de Lúdica, Operaciones y Dirección.';
  END IF;
  IF p_revision IS NOT NULL THEN
    PERFORM 1 FROM public.cotizaciones WHERE id=p_quote AND linea_operativa::text='LUDICA_VIVENCIAL' FOR UPDATE;
  END IF;
  IF NOT EXISTS (
    SELECT FROM public.cotizaciones WHERE id=p_quote AND linea_operativa::text='LUDICA_VIVENCIAL'
      AND public.quotation_accepted(id)
  ) THEN
    RAISE EXCEPTION 'Se requiere una cotización aceptada de Lúdica.';
  END IF;
  SELECT * INTO saved FROM public.ludic_service_modules WHERE quote_id=p_quote;
  current_revision := coalesce(saved.revision, 0);
  IF p_revision IS NULL AND p_modules IS NULL THEN
    RETURN jsonb_build_object('revision', current_revision, 'modules', coalesce(saved.modules, '[]'::jsonb));
  END IF;
  IF p_revision IS DISTINCT FROM current_revision THEN
    RAISE EXCEPTION 'El libro cambió en otra sesión. Actualízalo antes de guardar.';
  END IF;
  IF jsonb_typeof(p_modules) IS DISTINCT FROM 'array' OR octet_length(p_modules::text)>2000000 THEN
    RAISE EXCEPTION 'El libro supera el tamaño admitido.';
  END IF;
  IF jsonb_array_length(p_modules)>60 OR EXISTS (
    SELECT FROM jsonb_array_elements(p_modules) AS m
    WHERE jsonb_typeof(m) IS DISTINCT FROM 'object'
      OR jsonb_typeof(m->'id') IS DISTINCT FROM 'string'
      OR jsonb_typeof(m->'title') IS DISTINCT FROM 'string'
      OR jsonb_typeof(m->'version') IS DISTINCT FROM 'number'
      OR jsonb_typeof(m->'fields') IS DISTINCT FROM 'array'
      OR jsonb_typeof(m->'rows') IS DISTINCT FROM 'array'
      OR m->'restricted' IS DISTINCT FROM 'false'::jsonb
  ) THEN
    RAISE EXCEPTION 'Revisa los módulos y sus permisos.';
  END IF;
  IF (SELECT count(DISTINCT m->>'id') FROM jsonb_array_elements(p_modules) AS m) <> jsonb_array_length(p_modules) THEN
    RAISE EXCEPTION 'Hay referencias de módulo duplicadas.';
  END IF;
  INSERT INTO public.ludic_service_modules(quote_id,revision,modules,updated_by)
  VALUES(p_quote,current_revision+1,p_modules,auth.uid())
  ON CONFLICT(quote_id) DO UPDATE SET revision=excluded.revision,modules=excluded.modules,
    updated_by=excluded.updated_by,updated_at=now();
  RETURN jsonb_build_object('revision', current_revision+1, 'modules', p_modules);
END;
$$;
REVOKE ALL ON FUNCTION public.ludic_modules(uuid,integer,jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.ludic_modules(uuid,integer,jsonb) TO authenticated;

CREATE OR REPLACE FUNCTION public.line_plan_list(p_line text) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
BEGIN
 IF p_line NOT IN ('LUDICA_VIVENCIAL','TECNICA_HIGIENE') OR NOT coalesce(public.app_can_use_line(p_line),false) THEN RAISE EXCEPTION 'Línea no autorizada.'; END IF;
 RETURN (SELECT coalesce(jsonb_agg(jsonb_build_object(
 'id',q.id,'code',q.codigo_consecutivo,'title',q.tematica,'company',e.nombre_razon_social,
 'budget',coalesce(b.resource,q.subtotal_operativo),'authorized',b.quote_id IS NOT NULL,'fees',q.subtotal_honorarios,'travel',q.costo_transporte,'supplies',q.subtotal_insumos,
 'minutes',coalesce(round(b.hours*60)::integer,public.service_team_minutes(m.matrix)),'duration',public.quotation_scheduling_minutes(q.duracion_horas,q.propuesta_tecnica_payload),
 'provider',CASE WHEN q.canal::text='ARL_SURA' THEN q.nombre_arl END,
 'coverage',CASE WHEN q.canal::text='ARL_SURA' AND trim(q.nombre_arl)=m.matrix#>>'{coverage,provider}' THEN
 jsonb_build_object('transport',m.matrix#>'{coverage,transport}','lodging',m.matrix#>'{coverage,lodging}') END,
 'resources',(SELECT jsonb_agg(jsonb_build_object('kind',r->>'kind','label',r->>'description','category',r->>'category',
 'quantity',r->'quantity','cost',r->'unitCost','rate',r#>'{staff,hourlyRate}','minutes',r#>'{staff,minutes}'))
 FROM jsonb_array_elements(CASE WHEN jsonb_typeof(m.matrix->'rows')='array' AND m.matrix->'reviewed'='true' THEN m.matrix->'rows' ELSE '[]'::jsonb END) r),
 'revision',coalesce(v.revision,0),'items',v.items) ORDER BY q.creado_en DESC),'[]')
 FROM public.cotizaciones q LEFT JOIN public.empresas e ON e.id=q.empresa_id
 LEFT JOIN public.service_briefs b ON b.quote_id=q.id
 CROSS JOIN LATERAL (SELECT q.propuesta_economica_payload->'matriz_presupuesto' matrix) m
 LEFT JOIN LATERAL (SELECT revision,items FROM public.line_plan_versions WHERE quote_id=q.id ORDER BY revision DESC LIMIT 1) v ON true
 WHERE (q.linea_operativa::text=p_line OR (p_line='TECNICA_HIGIENE' AND q.linea_operativa::text='MIXTA'))
 AND public.quotation_accepted(q.id));
END $$;

COMMIT;
