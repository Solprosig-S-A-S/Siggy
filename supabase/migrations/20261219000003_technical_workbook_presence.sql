BEGIN;

CREATE TABLE public.technical_workbook_presence (
  actor uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  workspace uuid NOT NULL REFERENCES public.technical_workspaces(id) ON DELETE CASCADE,
  module_id uuid NOT NULL, row_id uuid NOT NULL, field_id uuid NOT NULL,
  seen_at timestamptz NOT NULL DEFAULT statement_timestamp()
);
ALTER TABLE public.technical_workbook_presence ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.technical_workbook_presence FROM PUBLIC,anon,authenticated;
CREATE FUNCTION public.technical_active_cells(
  p_actor uuid, p_workspace uuid, p_module uuid, p_row uuid, p_field uuid
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog, public AS $$
DECLARE
  finance boolean;
  tables jsonb;
BEGIN
  SELECT role IN ('gerencia_general','admin_operaciones') INTO finance
    FROM public.app_user_access WHERE active AND user_id=p_actor AND role IN ('gerencia_general','admin_operaciones','tecnica_higiene');
  IF finance IS NULL THEN RAISE EXCEPTION 'Presencia no disponible' USING ERRCODE='42501'; END IF;
  SELECT coalesce(jsonb_agg(m),'[]'::jsonb) INTO tables
    FROM public.technical_workspaces w CROSS JOIN LATERAL jsonb_array_elements(w.payload #> '{projectData,modules}') m
    WHERE w.id=p_workspace AND (finance OR m->'restricted'='false'::jsonb);
  DELETE FROM public.technical_workbook_presence WHERE seen_at<statement_timestamp()-interval '20 seconds';
  IF EXISTS (SELECT FROM jsonb_array_elements(tables) m
    WHERE m->>'id'=p_module::text
      AND EXISTS (SELECT FROM jsonb_array_elements(m->'rows') r WHERE r->>'id'=p_row::text)
      AND EXISTS (SELECT FROM jsonb_array_elements(m->'fields') f WHERE f->>'id'=p_field::text))
  THEN
    INSERT INTO public.technical_workbook_presence(actor,workspace,module_id,row_id,field_id)
    VALUES (p_actor,p_workspace,p_module,p_row,p_field)
    ON CONFLICT(actor) DO UPDATE SET workspace=p_workspace,module_id=p_module,row_id=p_row,field_id=p_field,seen_at=statement_timestamp();
  END IF;
  RETURN (SELECT coalesce(jsonb_agg(jsonb_build_object('name',coalesce(a.display_name,'Equipo'),'module',c.module_id,
    'row',c.row_id,'field',c.field_id)),'[]'::jsonb)
    FROM public.technical_workbook_presence c JOIN public.app_user_access a ON c.actor=a.user_id AND a.active
    WHERE c.actor<>p_actor AND c.workspace=p_workspace AND a.role IN ('gerencia_general','admin_operaciones','tecnica_higiene')
      AND EXISTS(SELECT FROM jsonb_array_elements(tables) m WHERE m->>'id'=c.module_id::text
        AND (m->'restricted'='false'::jsonb OR a.role IN ('gerencia_general','admin_operaciones'))));
END $$;
REVOKE ALL ON FUNCTION public.technical_active_cells(uuid,uuid,uuid,uuid,uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.technical_active_cells(uuid,uuid,uuid,uuid,uuid) TO service_role;
COMMIT;
