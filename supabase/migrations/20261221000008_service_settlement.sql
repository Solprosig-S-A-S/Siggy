BEGIN;

-- Supplemental invoices and expenses only. Each change retains the original
-- entry, the accumulated settlement, its author and the supporting reference.
CREATE TABLE public.service_movement_history (
  quote_id uuid NOT NULL REFERENCES public.cotizaciones(id) ON DELETE RESTRICT,
  revision integer NOT NULL CHECK (revision>0),
  entry integer NOT NULL CHECK (entry BETWEEN 1 AND revision),
  kind text NOT NULL CHECK (kind IN ('invoice','expense')),
  reference text NOT NULL CHECK (length(reference) BETWEEN 1 AND 100),
  amount numeric(16,2) NOT NULL CHECK (amount>0),
  net numeric(16,2) NOT NULL CHECK (net BETWEEN 0 AND amount),
  paid numeric(16,2) NOT NULL CHECK (paid BETWEEN 0 AND amount),
  cancelled boolean NOT NULL,
  day date NOT NULL,
  detail text NOT NULL CHECK (length(detail) BETWEEN 1 AND 180),
  author_id uuid NOT NULL,
  logged_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (quote_id,revision)
);
CREATE INDEX service_movement_latest ON public.service_movement_history(quote_id,entry,revision DESC);
ALTER TABLE public.service_movement_history ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.service_movement_history FROM PUBLIC,anon,authenticated;

CREATE FUNCTION public.service_settlements()
RETURNS TABLE(quote_id uuid, movements jsonb, visits uuid[], visit_pending boolean)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
  SELECT q.id,coalesce((
    SELECT jsonb_agg(to_jsonb(m)-'author_id'-'quote_id' ORDER BY m.revision DESC)
    FROM public.service_movement_history m WHERE m.quote_id=q.id
  ),'[]'::jsonb),coalesce(calendar.ids,'{}'::uuid[]),coalesce(calendar.pending,false)
  FROM public.cotizaciones q
  CROSS JOIN LATERAL (
    SELECT array_agg(e.id ORDER BY e.id) AS ids,bool_or(e.status::text<>'completed') AS pending
    FROM public.calendar_events e
    WHERE e.status::text NOT IN ('cancelled','canceled') AND
      (e.cotizacion_id=q.id OR (e.cotizacion_id IS NULL AND e.consecutivo_siggy=q.codigo_consecutivo
        AND nullif(btrim(q.codigo_consecutivo),'') IS NOT NULL
        AND NOT EXISTS(SELECT 1 FROM public.cotizaciones other WHERE other.id<>q.id AND other.codigo_consecutivo=q.codigo_consecutivo)))
  ) calendar
  WHERE auth.uid() IS NOT NULL AND public.current_app_role() IN ('admin_operaciones','gerencia_general')
    AND public.quotation_accepted(q.id)
  ORDER BY q.id
$$;

CREATE FUNCTION public.record_service_movement(p_quote uuid,p_version integer,p_change jsonb)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE
  m public.service_movement_history;
  v integer;
  operation text:=p_change->>'action';
  document text:=btrim(p_change->>'reference');
  day_value date:=(p_change->>'day')::date;
  value numeric:=(p_change->>'amount')::numeric;
  net_value numeric:=(p_change->>'net')::numeric;
BEGIN
  IF auth.uid() IS NULL OR coalesce(public.current_app_role()::text,'') NOT IN ('admin_operaciones','gerencia_general')
    THEN RAISE EXCEPTION 'Acceso denegado.'; END IF;
  PERFORM 1 FROM public.cotizaciones WHERE id=p_quote FOR UPDATE;
  IF NOT FOUND OR public.quotation_accepted(p_quote) IS NOT TRUE THEN
    RAISE EXCEPTION 'Se requiere una cotización aceptada y vigente.';
  END IF;
  SELECT coalesce(max(revision),0) INTO v FROM public.service_movement_history WHERE quote_id=p_quote;
  IF p_version IS DISTINCT FROM v THEN RAISE EXCEPTION 'El cierre cambió. Actualiza antes de repetir el registro.'; END IF;
  IF document IS NULL OR length(document) NOT BETWEEN 1 AND 180 OR day_value IS NULL
    OR NOT isfinite(day_value) OR day_value>(now() AT TIME ZONE 'America/Bogota')::date
    THEN RAISE EXCEPTION 'Revisa la referencia y la fecha del movimiento.'; END IF;
  IF operation IN ('invoice','expense','payment') AND
    (value IS NULL OR value<=0 OR value>=100000000000000 OR value<>round(value,2))
    THEN RAISE EXCEPTION 'Revisa el importe y sus decimales.'; END IF;
  IF operation IN ('invoice','expense') THEN
    IF length(document)>100 OR net_value IS NULL OR net_value<0 OR net_value>value OR net_value<>round(net_value,2)
      THEN RAISE EXCEPTION 'Revisa el valor neto y el documento.'; END IF;
    IF EXISTS(SELECT 1 FROM (
      SELECT DISTINCT ON (entry) * FROM public.service_movement_history
      WHERE quote_id=p_quote ORDER BY entry,revision DESC
    ) live WHERE NOT live.cancelled AND live.kind=operation AND lower(live.reference)=lower(document))
      THEN RAISE EXCEPTION 'La referencia ya se registró en este servicio.'; END IF;
    m.entry:=v+1; m.kind:=operation; m.reference:=document;
    m.amount:=value; m.net:=net_value; m.paid:=0; m.cancelled:=false;
  ELSIF operation IN ('payment','cancel') THEN
    SELECT * INTO m FROM public.service_movement_history
      WHERE quote_id=p_quote AND entry=(p_change->>'entry')::integer ORDER BY revision DESC LIMIT 1;
    IF NOT FOUND OR m.cancelled OR day_value<m.day THEN
      RAISE EXCEPTION 'Revisa el documento activo y la fecha de su último movimiento.';
    END IF;
    IF operation='cancel' THEN
      IF length(document)<5 THEN RAISE EXCEPTION 'Indica el motivo de anulación.'; END IF;
      m.cancelled:=true;
    ELSE
      IF m.paid+value>m.amount THEN RAISE EXCEPTION 'El abono supera el saldo pendiente.'; END IF;
      IF EXISTS(SELECT 1 FROM public.service_movement_history h WHERE h.quote_id=p_quote AND h.entry=m.entry
        AND h.revision<>h.entry AND lower(h.detail)=lower(document))
        THEN RAISE EXCEPTION 'Este comprobante de abono ya se registró.'; END IF;
      m.paid:=m.paid+value;
    END IF;
  ELSE RAISE EXCEPTION 'Movimiento no válido.';
  END IF;
  INSERT INTO public.service_movement_history
    (quote_id,revision,entry,kind,reference,amount,net,paid,cancelled,day,detail,author_id)
    VALUES(p_quote,v+1,m.entry,m.kind,m.reference,m.amount,m.net,m.paid,m.cancelled,day_value,document,auth.uid());
  RETURN v+1;
END $$;
REVOKE ALL ON FUNCTION public.service_settlements(),public.record_service_movement(uuid,integer,jsonb) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.service_settlements(),public.record_service_movement(uuid,integer,jsonb) TO authenticated;
COMMIT;
