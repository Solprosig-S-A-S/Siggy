BEGIN;
-- Reviews are separate from quotation acceptance, commercial versions and dispatch.
CREATE TABLE public.proposal_review_versions(
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  quote_id uuid NOT NULL REFERENCES public.cotizaciones(id) ON DELETE CASCADE,
  source_updated timestamptz NOT NULL,
  author uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  document jsonb NOT NULL,
  UNIQUE(quote_id,source_updated)
);
CREATE TABLE public.proposal_review_notes(
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  version_id uuid NOT NULL REFERENCES public.proposal_review_versions(id) ON DELETE CASCADE,
  author uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  section text NOT NULL CHECK(length(section)<=120),
  body text NOT NULL CHECK(length(body) BETWEEN 1 AND 1600),
  resolved_by uuid, resolved_at timestamptz
);
CREATE INDEX proposal_review_notes_version ON public.proposal_review_notes(version_id,created_at);
ALTER TABLE public.proposal_review_versions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.proposal_review_notes ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.proposal_review_versions,public.proposal_review_notes FROM PUBLIC,anon,authenticated;

CREATE FUNCTION public.proposal_review(p_code text,p_action text,p_id uuid DEFAULT NULL,p_text text DEFAULT NULL,p_section text DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE
  actor uuid:=auth.uid();
  q public.cotizaciones%ROWTYPE;
  t jsonb; f jsonb; snapshot jsonb;
  result jsonb;
BEGIN
  IF actor IS NULL OR coalesce(public.current_app_role()::text,'') NOT IN ('admin_operaciones','gerencia_general','ludica_vivencial')
     OR public.app_can_use_line('LUDICA_VIVENCIAL') IS NOT TRUE THEN
    RAISE EXCEPTION 'No tienes acceso a la revisión de Línea A.';
  END IF;
  SELECT * INTO q FROM public.cotizaciones WHERE codigo_consecutivo=p_code AND linea_operativa::text='LUDICA_VIVENCIAL';
  IF NOT FOUND THEN RAISE EXCEPTION 'Guarda primero la propuesta de Línea A en SIGGY.'; END IF;
  IF p_action='snapshot' THEN
    t:=q.propuesta_tecnica_payload;
    f:=t->'ficha_metodologica';
    snapshot:=jsonb_build_object(
      'title',coalesce(t->>'titulo',f->>'titulo_intervencion',''),
      'objective',coalesce(t->>'objetivo',f->>'objetivo_general_pedagogico',''),
      'specificObjectives',coalesce(f->'objetivos_especificos','[]'),
      'methodology',coalesce(t->>'metodologia',f->>'metodologia_vivencial_detalle',''),
      'expectedImpact',coalesce(f->>'impacto_esperado_indicadores',''),
      'legalReference',coalesce(f->>'marco_normativo_sst',''),
      'requirements',coalesce(t->'requerimientos_empresa',f->'requerimientos_empresa','[]'),
      'phases',coalesce(t->'cronograma_minutos',t->'cronograma','[]'),
      'layout',jsonb_build_object('version',1,'technical',t#>'{document_layout,technical}','orientation',t#>'{document_layout,orientation}'),
      'images',coalesce(q.document_images,'[]'));
    IF nullif(btrim(snapshot->>'title'),'') IS NULL OR jsonb_typeof(snapshot->'phases') IS DISTINCT FROM 'array'
      OR jsonb_array_length(snapshot->'phases')=0 THEN RAISE EXCEPTION 'La propuesta guardada aún no tiene título y actividades.'; END IF;
    INSERT INTO public.proposal_review_versions(quote_id,author,source_updated,document)
      VALUES(q.id,actor,coalesce(q.actualizado_en,q.creado_en),snapshot) ON CONFLICT(quote_id,source_updated) DO NOTHING;
  ELSIF p_action='open' THEN
    SELECT v.document INTO STRICT result FROM public.proposal_review_versions v WHERE v.id=p_id AND v.quote_id=q.id;
    RETURN result;
  ELSIF p_action='comment' THEN
    INSERT INTO public.proposal_review_notes(version_id,author,section,body)
      SELECT v.id,actor,coalesce(nullif(btrim(p_section),''),'General'),btrim(p_text)
      FROM public.proposal_review_versions v WHERE v.quote_id=q.id AND v.id=p_id;
    IF NOT FOUND THEN RAISE EXCEPTION 'La versión ya no está disponible.'; END IF;
  ELSIF p_action='resolve' THEN
    UPDATE public.proposal_review_notes n SET resolved_by=actor,resolved_at=now()
      FROM public.proposal_review_versions v WHERE n.id=p_id AND v.id=n.version_id AND v.quote_id=q.id AND n.resolved_at IS NULL;
    IF NOT FOUND THEN RAISE EXCEPTION 'Comentario inexistente o ya resuelto. Actualiza la lista.'; END IF;
  ELSIF p_action IS DISTINCT FROM 'list' THEN RAISE EXCEPTION 'Acción de revisión desconocida.';
  END IF;
  SELECT coalesce(jsonb_agg(jsonb_build_object('id',v.id,'date',v.source_updated,'title',v.document->>'title',
    'author',coalesce(a.display_name,'Equipo'),'notes',(
      SELECT coalesce(jsonb_agg(jsonb_build_object('id',n.id,'section',n.section,'author',coalesce(b.display_name,'Equipo'),
      'text',n.body,'resolved',n.resolved_at IS NOT NULL) ORDER BY n.created_at),'[]'::jsonb)
      FROM public.proposal_review_notes n LEFT JOIN public.app_user_access b ON b.user_id=n.author WHERE n.version_id=v.id
    )) ORDER BY v.source_updated DESC),'[]'::jsonb) INTO result
  FROM public.proposal_review_versions v LEFT JOIN public.app_user_access a ON a.user_id=v.author WHERE v.quote_id=q.id;
  RETURN result;
END;
$$;
REVOKE ALL ON FUNCTION public.proposal_review(text,text,uuid,text,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.proposal_review(text,text,uuid,text,text) TO authenticated;
COMMIT;
