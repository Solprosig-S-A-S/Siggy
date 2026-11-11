BEGIN;
-- Keep the existing function signature: quotations, private PDFs and writes all
-- use this gate. Technical coordination receives its operational resource through
-- technical_workspaces, not the full commercial sale/margin projection.
CREATE OR REPLACE FUNCTION public.app_can_see_economics(line text) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
  SELECT COALESCE(public.current_app_role() IN ('gerencia_general','admin_operaciones'),false);
$$;
REVOKE ALL ON FUNCTION public.app_can_see_economics(text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.app_can_see_economics(text) TO authenticated,service_role;
COMMIT;
