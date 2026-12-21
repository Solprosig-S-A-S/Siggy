BEGIN;

-- Metadata for a currently visible cell. No audit payload or other user's
-- previous values leave the server.
CREATE FUNCTION public.technical_cell_activity(
  p_workspace uuid, p_actor uuid, p_module uuid, p_row uuid, p_field uuid
) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE
  finance boolean;
  result jsonb;
BEGIN
  SELECT role IN ('gerencia_general','admin_operaciones') INTO finance
    FROM public.app_user_access WHERE user_id=p_actor AND active
      AND role IN ('gerencia_general','admin_operaciones','tecnica_higiene');
  IF finance IS NULL THEN RAISE EXCEPTION 'Historial no disponible.' USING ERRCODE='42501'; END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.technical_workspaces w,
      LATERAL jsonb_array_elements(w.payload #> '{projectData,modules}') m
    WHERE w.id=p_workspace AND m->>'id'=p_module::text AND (finance OR m->'restricted'='false'::jsonb)
      AND EXISTS(SELECT 1 FROM jsonb_array_elements(m->'rows') r WHERE r->>'id'=p_row::text)
      AND EXISTS(SELECT 1 FROM jsonb_array_elements(m->'fields') f WHERE f->>'id'=p_field::text)
  ) THEN RETURN '[]'::jsonb; END IF;

  WITH changes AS (
    SELECT a.recorded_at, a.actor_id, a.revision,
      (SELECT h->>'actor' FROM jsonb_array_elements(a.payload->'history') WITH ORDINALITY AS events(h,n)
       WHERE h->>'actorId'=a.actor_id::text AND h->>'itemId'=p_module::text
       ORDER BY n DESC LIMIT 1) AS author
    FROM public.technical_workflow_audit a
    CROSS JOIN LATERAL jsonb_array_elements(a.payload #> '{projectData,modules}') m
    LEFT JOIN LATERAL jsonb_array_elements(a.previous_payload #> '{projectData,modules}') prev ON prev->>'id'=m->>'id'
    CROSS JOIN LATERAL jsonb_array_elements(m->'rows') r
    LEFT JOIN LATERAL jsonb_array_elements(prev->'rows') old ON old->>'id'=r->>'id'
    WHERE a.workspace_id=p_workspace AND a.recorded_at >=
      ((statement_timestamp() AT TIME ZONE 'America/Bogota')::date::timestamp AT TIME ZONE 'America/Bogota')
      AND a.recorded_at <= statement_timestamp()
      AND m->>'id'=p_module::text AND r->>'id'=p_row::text
      AND (finance OR (m->'restricted'='false'::jsonb AND (prev IS NULL OR prev->'restricted'='false'::jsonb)))
      AND (r->'cells'->(p_field::text) IS DISTINCT FROM old->'cells'->(p_field::text)
        OR r->'formulas'->(p_field::text) IS DISTINCT FROM old->'formulas'->(p_field::text)
        OR (SELECT f->'formula' FROM jsonb_array_elements(m->'fields') f WHERE f->>'id'=p_field::text)
           IS DISTINCT FROM (SELECT f->'formula' FROM jsonb_array_elements(prev->'fields') f WHERE f->>'id'=p_field::text))
    ORDER BY a.revision DESC LIMIT 100
  )
  SELECT coalesce(jsonb_agg(jsonb_build_object(
    'actor',CASE WHEN actor_id=p_actor THEN 'Tú' ELSE coalesce(author,'Miembro del equipo') END,
    'at',floor(extract(epoch FROM recorded_at)*1000)::bigint,
    'revision',revision
  ) ORDER BY revision DESC),'[]'::jsonb) INTO result FROM changes;
  RETURN result;
END $$;
REVOKE ALL ON FUNCTION public.technical_cell_activity(uuid,uuid,uuid,uuid,uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.technical_cell_activity(uuid,uuid,uuid,uuid,uuid) TO service_role;
COMMIT;
