BEGIN;
CREATE TABLE public.deleted_quotation_drafts (
  code text PRIMARY KEY,
  line text NOT NULL
);
ALTER TABLE public.deleted_quotation_drafts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.deleted_quotation_drafts FROM PUBLIC, anon, authenticated;

CREATE FUNCTION public.delete_quotation_draft(p_code text) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE draft public.cotizaciones;
BEGIN
  IF auth.uid() IS NULL OR public.current_app_role() IS NULL OR p_code IS NULL OR length(p_code) NOT BETWEEN 1 AND 50 THEN
    RAISE EXCEPTION 'No se puede eliminar esa cotización.';
  END IF;
  SELECT * INTO draft FROM public.cotizaciones WHERE codigo_consecutivo=p_code;
  IF FOUND THEN
    PERFORM pg_advisory_xact_lock(hashtextextended(public.quotation_family(draft.id)::text,2));
  END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended(p_code,1));
  SELECT * INTO draft FROM public.cotizaciones WHERE codigo_consecutivo=p_code FOR UPDATE;
  IF NOT FOUND THEN RETURN false; END IF;
  IF public.app_can_use_line(draft.linea_operativa::text) IS NOT TRUE THEN
    RAISE EXCEPTION 'Tu cuenta no puede eliminar cotizaciones de esta línea.';
  END IF;
  IF draft.estado::text IS DISTINCT FROM 'BORRADOR_IA' OR
    EXISTS(SELECT 1 FROM public.quotation_acceptance_links WHERE quote_id=draft.id) OR
    EXISTS(SELECT 1 FROM public.calendar_events WHERE cotizacion_id=draft.id) OR
    EXISTS(SELECT 1 FROM public.quotation_versions WHERE original_quote_id=draft.id AND quote_id<>draft.id) THEN
    RAISE EXCEPTION 'Solo se pueden eliminar borradores sin despacho ni agenda vinculada.';
  END IF;

  INSERT INTO public.deleted_quotation_drafts(code,line) VALUES(p_code,draft.linea_operativa::text);
  DELETE FROM public.quotation_versions WHERE quote_id=draft.id;
  DELETE FROM public.cotizaciones WHERE id=draft.id;
  RETURN true;
END;
$$;

CREATE FUNCTION public.prevent_deleted_quotation_restore() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
  PERFORM pg_advisory_xact_lock(hashtextextended(NEW.codigo_consecutivo,1));
  IF EXISTS(SELECT 1 FROM public.deleted_quotation_drafts WHERE code=NEW.codigo_consecutivo) THEN
    RAISE EXCEPTION 'Este borrador fue eliminado.';
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER prevent_deleted_quotation_restore BEFORE INSERT ON public.cotizaciones
FOR EACH ROW EXECUTE FUNCTION public.prevent_deleted_quotation_restore();

CREATE FUNCTION public.find_deleted_quotation_drafts(p_codes text[]) RETURNS text[]
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
  SELECT COALESCE(array_agg(code),'{}'::text[]) FROM public.deleted_quotation_drafts
  WHERE auth.uid() IS NOT NULL AND code=ANY(p_codes) AND public.app_can_use_line(line)
$$;

REVOKE ALL ON FUNCTION public.delete_quotation_draft(text),public.find_deleted_quotation_drafts(text[]),
  public.prevent_deleted_quotation_restore() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.delete_quotation_draft(text),public.find_deleted_quotation_drafts(text[]) TO authenticated;
COMMIT;
