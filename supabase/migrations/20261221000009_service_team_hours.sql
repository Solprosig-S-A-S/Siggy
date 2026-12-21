BEGIN;

-- Reuse the same minute count for the commercial handoff and the field preview.
-- Legacy flat fees cannot establish a limit in hours.
CREATE FUNCTION public.service_team_minutes(matrix jsonb) RETURNS bigint
LANGUAGE sql IMMUTABLE STRICT SET search_path='' AS $$
  SELECT CASE WHEN count(*)>0 AND bool_and(
    coalesce(jsonb_typeof(item->'quantity')='number' AND item->>'quantity' ~ '^[1-9][0-9]{0,5}$'
      AND jsonb_typeof(item#>'{staff,minutes}')='number' AND item#>>'{staff,minutes}' ~ '^[1-9][0-9]{0,3}$',false))
    THEN sum(CASE WHEN item->>'quantity' ~ '^[1-9][0-9]{0,5}$' AND item#>>'{staff,minutes}' ~ '^[1-9][0-9]{0,3}$'
      THEN (item->>'quantity')::bigint*(item#>>'{staff,minutes}')::bigint END)::bigint END
  FROM jsonb_array_elements(CASE WHEN matrix->'reviewed'='true'::jsonb AND jsonb_typeof(matrix->'rows')='array'
    THEN matrix->'rows' ELSE '[]'::jsonb END) item
  WHERE item->>'kind'='personal'
$$;
REVOKE ALL ON FUNCTION public.service_team_minutes(jsonb) FROM PUBLIC,anon,authenticated;

CREATE FUNCTION public.check_service_team_hours() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE minutes bigint;
BEGIN
  IF NEW.quote_id IS NULL THEN RETURN NEW; END IF;
  SELECT public.service_team_minutes(q.propuesta_economica_payload->'matriz_presupuesto') INTO minutes
    FROM public.cotizaciones q WHERE q.id=NEW.quote_id AND q.requires_financial_review IS FALSE FOR SHARE;
  IF minutes IS NOT NULL AND NEW.hours>round(minutes::numeric/60,4) THEN
    RAISE EXCEPTION 'Las horas del pase superan las horas de personal de la matriz aprobada.';
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.check_service_team_hours() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER guard_service_team_hours BEFORE INSERT OR UPDATE OF quote_id,hours ON public.service_briefs
  FOR EACH ROW EXECUTE FUNCTION public.check_service_team_hours();
COMMIT;
