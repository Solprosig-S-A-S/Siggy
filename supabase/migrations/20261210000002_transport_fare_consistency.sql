BEGIN;

CREATE FUNCTION public.get_transport_fare_history(
  p_provider text, p_origin_lat numeric, p_origin_lng numeric,
  p_destination_lat numeric, p_destination_lng numeric, p_page integer DEFAULT 0
) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path = '' AS $$
DECLARE
  tolerance numeric := least(0.002, greatest(
    abs(p_origin_lat - p_destination_lat), abs(p_origin_lng - p_destination_lng)
  ) / 3);
  result jsonb;
BEGIN
  IF COALESCE(public.current_app_role(), '') NOT IN ('admin_operaciones', 'gerencia_general') THEN
    RAISE EXCEPTION 'No tienes acceso al historial de transporte.' USING ERRCODE = '42501';
  END IF;
  IF NOT COALESCE(p_provider IN ('UberX', 'inDrive', 'DiDi Express')
     AND p_origin_lat BETWEEN -90 AND 90 AND p_origin_lng BETWEEN -180 AND 180
     AND p_destination_lat BETWEEN -90 AND 90 AND p_destination_lng BETWEEN -180 AND 180
     AND tolerance > 0 AND p_page >= 0, false) THEN
    RAISE EXCEPTION 'Ruta de transporte inválida.' USING ERRCODE = '22023';
  END IF;

  WITH comparable AS MATERIALIZED (
    SELECT id, amount_cop, included, observed_at
    FROM public.transport_fare_observations
    WHERE provider = p_provider AND observed_at >= now() - interval '90 days'
      AND origin_lat BETWEEN p_origin_lat - tolerance AND p_origin_lat + tolerance
      AND origin_lng BETWEEN p_origin_lng - tolerance AND p_origin_lng + tolerance
      AND destination_lat BETWEEN p_destination_lat - tolerance AND p_destination_lat + tolerance
      AND destination_lng BETWEEN p_destination_lng - tolerance AND p_destination_lng + tolerance
  ), totals AS (
    SELECT count(*) AS total, count(*) FILTER (WHERE included) AS samples,
           round(avg(amount_cop) FILTER (WHERE included))::bigint AS average
    FROM comparable
  ), page AS (
    SELECT * FROM comparable ORDER BY observed_at DESC, id
    LIMIT 50 OFFSET p_page::bigint * 50
  )
  SELECT jsonb_build_object(
    'count', totals.samples, 'average', totals.average, 'total', totals.total,
    'hasMore', totals.total > (p_page::bigint + 1) * 50,
    'rows', COALESCE((SELECT jsonb_agg(page ORDER BY page.observed_at DESC, page.id) FROM page), '[]'::jsonb)
  ) INTO result FROM totals;
  RETURN result;
END;
$$;

CREATE FUNCTION public.record_transport_fare(
  p_provider text, p_origin_lat numeric, p_origin_lng numeric,
  p_destination_lat numeric, p_destination_lng numeric, p_amount_cop bigint, p_included boolean
) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  actor uuid := auth.uid();
  captured_at timestamptz := statement_timestamp();
  local_day timestamp := date_trunc('day', captured_at AT TIME ZONE 'America/Bogota');
  first_lat numeric := round(p_origin_lat, 7);
  first_lng numeric := round(p_origin_lng, 7);
  last_lat numeric := round(p_destination_lat, 7);
  last_lng numeric := round(p_destination_lng, 7);
BEGIN
  IF actor IS NULL OR COALESCE(public.current_app_role(), '') NOT IN ('admin_operaciones', 'gerencia_general') THEN
    RAISE EXCEPTION 'No tienes acceso al historial de transporte.' USING ERRCODE = '42501';
  END IF;
  IF NOT COALESCE(p_provider IN ('UberX', 'inDrive', 'DiDi Express')
     AND p_origin_lat BETWEEN -90 AND 90 AND p_origin_lng BETWEEN -180 AND 180
     AND p_destination_lat BETWEEN -90 AND 90 AND p_destination_lng BETWEEN -180 AND 180
     AND (first_lat, first_lng) <> (last_lat, last_lng)
     AND p_amount_cop BETWEEN 1 AND 9999999999 AND p_included IS NOT NULL, false) THEN
    RAISE EXCEPTION 'Precio o ruta de transporte inválidos.' USING ERRCODE = '22023';
  END IF;

  -- Serialize retries for the same observation, even across tabs and browser sessions.
  PERFORM pg_advisory_xact_lock(hashtextextended(concat_ws(':', 'transport-fare', actor,
    p_provider, first_lat, first_lng, last_lat, last_lng, p_amount_cop, local_day), 0));
  IF EXISTS (
    SELECT 1 FROM public.transport_fare_observations
    WHERE recorded_by = actor AND provider = p_provider AND amount_cop = p_amount_cop
      AND origin_lat = first_lat AND origin_lng = first_lng
      AND destination_lat = last_lat AND destination_lng = last_lng
      AND observed_at >= local_day AT TIME ZONE 'America/Bogota'
      AND observed_at < (local_day + interval '1 day') AT TIME ZONE 'America/Bogota'
  ) THEN RETURN false; END IF;

  INSERT INTO public.transport_fare_observations (id, provider, origin_lat, origin_lng,
    destination_lat, destination_lng, amount_cop, included, observed_at, recorded_by)
  VALUES (gen_random_uuid(), p_provider, first_lat, first_lng, last_lat, last_lng,
    p_amount_cop, p_included, captured_at, actor);
  RETURN true;
END;
$$;

REVOKE INSERT (id, provider, origin_lat, origin_lng, destination_lat, destination_lng, amount_cop, included)
  ON public.transport_fare_observations FROM authenticated;
DROP POLICY transport_fares_record ON public.transport_fare_observations;
REVOKE ALL ON FUNCTION public.get_transport_fare_history(text,numeric,numeric,numeric,numeric,integer) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.record_transport_fare(text,numeric,numeric,numeric,numeric,bigint,boolean) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_transport_fare_history(text,numeric,numeric,numeric,numeric,integer) TO authenticated;
GRANT EXECUTE ON FUNCTION public.record_transport_fare(text,numeric,numeric,numeric,numeric,bigint,boolean) TO authenticated;

COMMIT;
