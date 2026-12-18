-- Keep the original facilitator guard for eligibility, permissions and totals.
-- Apply the same per-person serialization to submissions on behalf of a worker.
-- AFTER runs on the actual outcome of an upsert, before the transaction commits.
CREATE FUNCTION public.check_billing_calendar_overlap() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  person uuid;
  worker uuid;
  aliases text[];
BEGIN
  IF auth.role()='service_role' OR NEW.estado IN ('BORRADOR','RECHAZADA') THEN RETURN NEW; END IF;
  IF TG_OP='UPDATE' AND OLD.estado NOT IN ('BORRADOR','RECHAZADA')
    AND (NEW.estado=OLD.estado OR NEW.estado NOT IN ('RADICADA','APROBADA','PAGADA'))
    AND ROW(NEW.facilitador_id,NEW.assigned_worker_id,NEW.detalles_actividades)
      IS NOT DISTINCT FROM ROW(OLD.facilitador_id,OLD.assigned_worker_id,OLD.detalles_actividades)
  THEN RETURN NEW; END IF;
  IF NEW.detalles_actividades='[]'::jsonb THEN RETURN NEW; END IF;

  SELECT f.id,f.user_id INTO person,worker FROM public.facilitadores f
    WHERE f.id::text=NEW.facilitador_id OR f.user_id::text=NEW.facilitador_id
    ORDER BY (f.id::text=NEW.facilitador_id) DESC LIMIT 1;
  IF worker IS NOT NULL AND NEW.assigned_worker_id IS NOT NULL AND worker<>NEW.assigned_worker_id THEN
    RAISE EXCEPTION 'La cuenta y la ficha del facilitador no coinciden.';
  END IF;
  worker:=coalesce(worker,NEW.assigned_worker_id);
  IF person IS NULL AND worker IS NOT NULL THEN
    SELECT f.id INTO person FROM public.facilitadores f WHERE f.user_id=worker;
  END IF;
  aliases:=ARRAY[NEW.facilitador_id,person::text,worker::text];
  PERFORM pg_advisory_xact_lock(hashtextextended(coalesce(worker::text,NEW.facilitador_id)||':calendar_claim',8));

  -- A legacy visit without execution ID occupies the entire event in either direction.
  -- Rows without any calendar link are outside this rule.
  IF EXISTS (
    WITH requested AS (
      SELECT ord, coalesce(nullif(item->>'event_id',''),item->>'evento_id') AS event_id,
        nullif(btrim(item->>'technical_execution_id'),'') AS execution_id
      FROM jsonb_array_elements(NEW.detalles_actividades) WITH ORDINALITY AS t(item,ord)
    ), occupied AS (
      SELECT ord,event_id,execution_id FROM requested
      UNION ALL
      SELECT 0,coalesce(nullif(item->>'event_id',''),item->>'evento_id'),
        nullif(btrim(item->>'technical_execution_id'),'')
      FROM public.cuentas_cobro_facilitadores c
        CROSS JOIN LATERAL jsonb_array_elements(c.detalles_actividades) item
      WHERE c.id<>NEW.id AND c.estado NOT IN ('BORRADOR','RECHAZADA')
        AND (c.assigned_worker_id=worker OR c.facilitador_id=ANY(aliases))
    )
    SELECT 1 FROM requested r JOIN occupied o ON r.event_id=o.event_id AND o.ord<r.ord
      WHERE r.event_id<>'' AND (r.execution_id IS NULL OR o.execution_id IS NULL OR r.execution_id=o.execution_id)
  ) THEN
    RAISE EXCEPTION 'La actividad o ejecución ya figura en esta cuenta o en otra cuenta presentada.';
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.check_billing_calendar_overlap() FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER check_billing_calendar_overlap AFTER INSERT OR UPDATE ON public.cuentas_cobro_facilitadores
  FOR EACH ROW EXECUTE FUNCTION public.check_billing_calendar_overlap();
