BEGIN;

CREATE FUNCTION public.quotation_transport_details(p_rows jsonb,p_location jsonb) RETURNS jsonb
LANGUAGE sql IMMUTABLE SET search_path=public AS $$
  WITH entries AS (
    SELECT r,position FROM jsonb_array_elements(CASE WHEN jsonb_typeof(p_rows)='array' THEN p_rows ELSE '[]'::jsonb END)
      WITH ORDINALITY AS items(r,position)
  ), location AS (
    SELECT CASE WHEN jsonb_typeof(p_location->'latitude')='number' AND jsonb_typeof(p_location->'longitude')='number'
      THEN round((p_location->>'latitude')::numeric,7)::text||','||round((p_location->>'longitude')::numeric,7)::text END AS destination
  ), transport AS (
    SELECT r,position,COALESCE(
      r->'estimate'='false'::jsonb AND NOT (r ? 'transportProvisional')
        AND jsonb_typeof(r->'description')='string' AND length(btrim(r->>'description')) BETWEEN 1 AND 180
        AND jsonb_typeof(r->'quantity')='number' AND r->>'quantity' ~ '^([1-9][0-9]{0,4}|100000)$'
        AND jsonb_typeof(r->'unitCost')='number' AND r->>'unitCost' ~ '^[0-9]{1,10}$',false) valid
    FROM entries
    WHERE r->>'kind'='transporte'
  )
  SELECT jsonb_build_object(
    'valid',COALESCE(bool_and(valid),true),
    'destinationValid',NOT EXISTS (SELECT 1 FROM entries CROSS JOIN location WHERE r ? 'transportDestination'
      AND (r->>'kind' IS DISTINCT FROM 'transporte' OR destination IS NULL OR r->>'transportDestination' IS DISTINCT FROM destination)),
    'amount',COALESCE(sum(CASE WHEN valid THEN (r->>'quantity')::numeric*(r->>'unitCost')::numeric END),0),
    'items',COALESCE(jsonb_agg(CASE WHEN valid THEN jsonb_build_object(
      'description',r->>'description','quantity',(r->>'quantity')::integer,'unitCost',(r->>'unitCost')::numeric
    ) END ORDER BY position) FILTER (WHERE valid),'[]'::jsonb))
  FROM transport
$$;

CREATE FUNCTION public.validate_confirmed_quotation_transport() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE matrix jsonb; matrix_rows jsonb; details jsonb;
BEGIN
  IF NEW.requires_financial_review IS NOT FALSE OR
     COALESCE(NEW.propuesta_tecnica_payload @> '{"flujo_presupuesto":true}',false) IS NOT TRUE THEN RETURN NEW; END IF;
  matrix:=NEW.propuesta_economica_payload->'matriz_presupuesto';
  IF matrix IS NULL OR matrix='null'::jsonb THEN
    IF TG_OP='UPDATE' AND jsonb_typeof(OLD.propuesta_economica_payload->'matriz_presupuesto'->'rows')='array' THEN
      RAISE EXCEPTION 'El costo de transporte no coincide con las partidas confirmadas de la matriz.';
    END IF;
    -- Allow unchanged historical amounts for quotations saved before budget matrices.
    IF COALESCE(NEW.costo_transporte,0)=0 OR (TG_OP='UPDATE' AND OLD.requires_financial_review IS FALSE
      AND NEW.costo_transporte IS NOT DISTINCT FROM OLD.costo_transporte) THEN RETURN NEW; END IF;
  END IF;
  matrix_rows:=matrix->'rows';
  details:=public.quotation_transport_details(matrix_rows,NEW.activity_location);
  IF jsonb_typeof(matrix_rows) IS DISTINCT FROM 'array' OR (details->>'valid')::boolean IS NOT TRUE
    OR NEW.costo_transporte IS DISTINCT FROM (details->>'amount')::numeric THEN
    RAISE EXCEPTION 'El costo de transporte no coincide con las partidas confirmadas de la matriz.';
  END IF;
  IF (details->>'destinationValid')::boolean IS NOT TRUE THEN
    RAISE EXCEPTION 'Revisa las partidas de transporte después de cambiar el destino.';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER validate_confirmed_quotation_transport BEFORE INSERT OR UPDATE OF costo_transporte,propuesta_economica_payload,propuesta_tecnica_payload,requires_financial_review,activity_location
ON public.cotizaciones FOR EACH ROW EXECUTE FUNCTION public.validate_confirmed_quotation_transport();

REVOKE ALL ON FUNCTION public.validate_confirmed_quotation_transport(),public.quotation_transport_details(jsonb,jsonb)
FROM PUBLIC,anon,authenticated;

CREATE OR REPLACE FUNCTION public.open_quotation_logistics(p_quote uuid) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public AS $$
DECLARE result jsonb; matrix jsonb; matrix_rows jsonb; approved_transport numeric; activity_location jsonb; details jsonb; needs_review boolean;
BEGIN
  IF public.is_admin_operaciones() IS NOT TRUE OR NOT public.quotation_accepted(p_quote) THEN
    RAISE EXCEPTION 'La cotización todavía no está disponible para Logística.';
  END IF;

  SELECT q.propuesta_economica_payload->'matriz_presupuesto',q.costo_transporte,q.activity_location
    INTO matrix,approved_transport,activity_location
    FROM public.cotizaciones q WHERE q.id=p_quote;
  matrix_rows:=matrix->'rows';
  details:=public.quotation_transport_details(matrix_rows,activity_location);
  needs_review:=matrix IS NOT NULL AND matrix<>'null'::jsonb AND (jsonb_typeof(matrix_rows) IS DISTINCT FROM 'array'
    OR (details->>'valid')::boolean IS NOT TRUE OR (details->>'destinationValid')::boolean IS NOT TRUE
    OR approved_transport IS DISTINCT FROM (details->>'amount')::numeric);
  IF jsonb_typeof(matrix_rows) IS DISTINCT FROM 'array' THEN matrix_rows:='[]'::jsonb; END IF;

  SELECT to_jsonb(l) INTO result FROM public.quotation_logistics l WHERE l.quote_id=p_quote;
  IF result IS NULL THEN
    result:=jsonb_build_object('revision',0,'purchase_status','draft','preparation',jsonb_build_object(
      'materials',COALESCE((
        SELECT jsonb_agg(jsonb_build_object('id',r->>'id','name',r->>'description','needed',(r->>'quantity')::integer,
          'unitCost',(r->>'unitCost')::numeric,'stock',NULL))
        FROM jsonb_array_elements(matrix_rows) r
        WHERE r->>'kind'='material' AND r->>'quantity' ~ '^[0-9]{1,6}$' AND r->>'unitCost' ~ '^[0-9]{1,13}$'
      ),'[]'::jsonb)
    ));
  END IF;

  RETURN result || jsonb_build_object('approved_transport',jsonb_build_object(
    'amount',CASE WHEN needs_review THEN NULL ELSE approved_transport END,
    'items',CASE WHEN needs_review THEN '[]'::jsonb ELSE details->'items' END,
    'needsReview',needs_review
  ));
END;
$$;

COMMIT;
