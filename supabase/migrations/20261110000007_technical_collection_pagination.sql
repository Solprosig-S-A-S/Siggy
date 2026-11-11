BEGIN;
CREATE INDEX IF NOT EXISTS technical_workspace_recent_page ON public.technical_workspaces(updated_at DESC,id DESC);
CREATE INDEX IF NOT EXISTS technical_observation_recent_page ON public.technical_observations(updated_at DESC,id DESC);

-- Parameterized search and stable timestamp/UUID cursors. No client-supplied
-- PostgREST filter expressions or commercial financial projection.
CREATE OR REPLACE FUNCTION public.query_technical_collection(
  p_actor uuid,p_collection text,p_search text DEFAULT '',p_status text DEFAULT '',p_kind text DEFAULT '',
  p_limit integer DEFAULT 25,p_after timestamptz DEFAULT NULL,p_after_id uuid DEFAULT NULL,p_id uuid DEFAULT NULL
) RETURNS TABLE(id uuid,revision bigint,payload jsonb,updated_at timestamptz)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public AS $$
DECLARE actor_role text;person uuid;needle text:=lower(trim(COALESCE(p_search,'')));
BEGIN
  SELECT a.role INTO actor_role FROM public.app_user_access a WHERE a.user_id=p_actor AND a.active;
  IF actor_role IS NULL OR actor_role NOT IN ('gerencia_general','admin_operaciones','tecnica_higiene','facilitador_externo') THEN RAISE EXCEPTION 'No tienes acceso activo.'; END IF;
  IF p_limit IS NULL OR p_limit<1 OR p_limit>50 OR length(needle)>160 OR (p_after IS NULL)<>(p_after_id IS NULL) THEN RAISE EXCEPTION 'Consulta o página inválida.'; END IF;
  IF p_collection='projects' THEN
    IF COALESCE(p_status,'') NOT IN ('','planning','active','closed') OR COALESCE(p_kind,'') NOT IN ('','project','single') THEN RAISE EXCEPTION 'Filtro de proyecto inválido.'; END IF;
    SELECT f.id INTO person FROM public.facilitadores f WHERE f.user_id=p_actor;
    RETURN QUERY SELECT w.id,w.revision,w.payload,w.updated_at FROM public.technical_workspaces w
      WHERE (actor_role<>'facilitador_externo' OR (person IS NOT NULL AND w.payload @> jsonb_build_object('assignments',jsonb_build_array(jsonb_build_object('facilitatorId',person)))))
      AND (p_id IS NULL OR w.id=p_id)
      AND (COALESCE(p_status,'')='' OR w.payload->>'state'=p_status)
      AND (COALESCE(p_kind,'')='' OR w.payload->'core'->>'kind'=p_kind)
      AND (needle='' OR position(needle IN lower(concat_ws(' ',w.payload->'core'->>'title',w.payload->'core'->>'company',w.payload->'core'->>'quoteReference',w.payload->'core'->>'arl',(SELECT string_agg(o->>'reference',' ') FROM jsonb_array_elements(w.payload->'orders') o))))>0)
      AND (p_after IS NULL OR (w.updated_at,w.id)<(p_after,p_after_id))
      ORDER BY w.updated_at DESC,w.id DESC LIMIT p_limit+1;
  ELSIF p_collection='observations' THEN
    IF COALESCE(p_status,'') NOT IN ('','open','in_progress','closed') OR COALESCE(p_kind,'') NOT IN ('','commitment','risk','observation') THEN RAISE EXCEPTION 'Filtro de seguimiento inválido.'; END IF;
    RETURN QUERY SELECT o.id,o.revision,o.payload||jsonb_build_object('authorId',o.author_id),o.updated_at FROM public.technical_observations o
      WHERE (actor_role<>'facilitador_externo' OR o.author_id=p_actor)
      AND (p_id IS NULL OR o.id=p_id)
      AND (COALESCE(p_status,'')='' OR o.payload->'issue'->>'status'=p_status)
      AND (COALESCE(p_kind,'')='' OR o.payload->'issue'->>'type'=p_kind)
      AND (needle='' OR position(needle IN lower(concat_ws(' ',o.payload->>'company',o.payload->'issue'->>'title',o.payload->'issue'->>'owner',o.payload->'issue'->>'description')))>0)
      AND (p_after IS NULL OR (o.updated_at,o.id)<(p_after,p_after_id))
      ORDER BY o.updated_at DESC,o.id DESC LIMIT p_limit+1;
  ELSIF p_collection='entries' THEN
    IF actor_role='facilitador_externo' THEN RAISE EXCEPTION 'La recepción corresponde a coordinación.'; END IF;
    RETURN QUERY SELECT q.id,0::bigint,jsonb_build_object('id',q.id,'codigo_consecutivo',q.codigo_consecutivo,'estado',q.estado,'linea_operativa',q.linea_operativa,'tematica',q.tematica,'nombre_arl',q.nombre_arl,'duracion_horas',q.duracion_horas,'activity_location',q.activity_location,'requires_financial_review',q.requires_financial_review,'propuesta_tecnica_payload',q.propuesta_tecnica_payload,'empresa_nombre',e.nombre_razon_social,'empresa_nit',e.nit,'contacto_email',e.contacto_email),q.creado_en
      FROM public.cotizaciones q LEFT JOIN public.empresas e ON e.id=q.empresa_id
      WHERE q.linea_operativa::text='TECNICA_HIGIENE' AND q.estado::text IN ('APROBADO_LIDER','DESPACHADO') AND NOT COALESCE(q.requires_financial_review,true)
      AND NOT EXISTS(SELECT 1 FROM public.technical_workspaces w WHERE w.payload->'core'->>'quoteId'=q.id::text)
      AND (p_id IS NULL OR q.id=p_id)
      AND (needle='' OR position(needle IN lower(concat_ws(' ',q.codigo_consecutivo,e.nombre_razon_social,q.tematica)))>0)
      AND (p_after IS NULL OR (q.creado_en,q.id)<(p_after,p_after_id))
      ORDER BY q.creado_en DESC,q.id DESC LIMIT p_limit+1;
  ELSE RAISE EXCEPTION 'Colección desconocida.';
  END IF;
END;
$$;
REVOKE ALL ON FUNCTION public.query_technical_collection(uuid,text,text,text,text,integer,timestamptz,uuid,uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.query_technical_collection(uuid,text,text,text,text,integer,timestamptz,uuid,uuid) TO service_role;
COMMIT;
