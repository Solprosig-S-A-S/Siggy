BEGIN;

-- A daily projection only. Never prune or grant clients access to the audit trail.
CREATE OR REPLACE FUNCTION public.technical_module_history(
  p_workspace uuid, p_actor uuid, p_revision bigint DEFAULT NULL, p_module uuid DEFAULT NULL
) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE
  finance boolean;
  today date := (statement_timestamp() AT TIME ZONE 'America/Bogota')::date;
  result jsonb;
BEGIN
  SELECT role IN ('gerencia_general','admin_operaciones') INTO finance
  FROM public.app_user_access WHERE user_id=p_actor AND active
    AND role IN ('gerencia_general','admin_operaciones','tecnica_higiene');
  IF finance IS NULL OR (p_revision IS NULL) <> (p_module IS NULL) THEN
    RAISE EXCEPTION 'Historial no disponible.' USING ERRCODE='42501';
  END IF;
  WITH versions AS (
    SELECT a.revision, a.recorded_at, prior.item AS before_item, next_version.item AS after_item
    FROM public.technical_workflow_audit a
    JOIN public.technical_workspaces w ON w.id=a.workspace_id
    CROSS JOIN LATERAL jsonb_array_elements(a.previous_payload #> '{projectData,modules}') AS prior(item)
    LEFT JOIN LATERAL jsonb_array_elements(a.payload #> '{projectData,modules}') AS next_version(item)
      ON next_version.item->>'id'=prior.item->>'id'
    WHERE a.workspace_id=p_workspace AND a.actor_id=p_actor
      AND a.recorded_at >= (today::timestamp AT TIME ZONE 'America/Bogota')
      AND a.recorded_at <= statement_timestamp()
      AND (p_revision IS NULL OR (a.revision=p_revision AND prior.item->>'id'=p_module::text))
      AND prior.item IS DISTINCT FROM next_version.item
      AND (finance OR (prior.item->'restricted'='false'::jsonb
        AND (next_version.item IS NULL OR next_version.item->'restricted'='false'::jsonb)
        AND NOT EXISTS (
          SELECT 1 FROM jsonb_array_elements(w.payload #> '{projectData,modules}') cur
          WHERE cur->>'id'=prior.item->>'id' AND cur->'restricted' IS DISTINCT FROM 'false'::jsonb
        )))
  )
  SELECT coalesce(jsonb_agg(jsonb_build_object(
    'id', revision::text || '/' || (before_item->>'id'),
    'moduleId', before_item->>'id', 'title', before_item->>'title',
    'at', floor(extract(epoch FROM recorded_at)*1000)::bigint,
    'rows', jsonb_array_length(before_item->'rows'), 'columns', jsonb_array_length(before_item->'fields'),
    'restricted', before_item->'restricted'='true'::jsonb OR coalesce(after_item->'restricted'='true'::jsonb,false),
    'reason', CASE WHEN after_item IS NULL THEN 'Módulo eliminado' ELSE 'Antes de guardar cambios' END,
    'source','cloud'
  ) || CASE WHEN p_revision IS NULL THEN '{}'::jsonb ELSE jsonb_build_object('module',before_item) END
  ORDER BY recorded_at DESC,revision DESC),'[]'::jsonb) INTO result FROM versions;
  RETURN result;
END $$;

REVOKE ALL ON FUNCTION public.technical_module_history(uuid,uuid,bigint,uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.technical_module_history(uuid,uuid,bigint,uuid) TO service_role;
COMMIT;
