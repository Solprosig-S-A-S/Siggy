BEGIN;

CREATE FUNCTION public.quotation_scheduling_minutes(p_hours numeric,p_technical jsonb) RETURNS integer
LANGUAGE sql IMMUTABLE SET search_path = '' AS $$
  WITH duration AS (
    SELECT CASE WHEN p_technical->'flujo_presupuesto'='true'::jsonb
      AND jsonb_typeof(p_technical#>'{empresa_usuaria,duracion_total_horas}')='number'
      THEN (p_technical#>>'{empresa_usuaria,duracion_total_horas}')::numeric END AS exact_hours
  )
  SELECT COALESCE(round((CASE WHEN exact_hours > 0 AND abs(exact_hours-p_hours) <= 0.050000001
    THEN exact_hours ELSE p_hours END)*60)::integer,0)
  FROM duration
$$;

CREATE OR REPLACE FUNCTION public.enqueue_accepted_quotation(p_id uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE q public.cotizaciones; company text; card jsonb;
BEGIN
  SELECT * INTO q FROM public.cotizaciones WHERE id=p_id;
  IF NOT FOUND OR NOT public.quotation_accepted(p_id) THEN RETURN; END IF;
  IF EXISTS(SELECT 1 FROM public.calendar_events e LEFT JOIN public.technical_workspaces w ON w.id=e.technical_workspace_id
    WHERE e.status::text<>'cancelled' AND (e.consecutivo_siggy=q.codigo_consecutivo OR w.payload->'core'->>'quoteId'=q.id::text))
    THEN RETURN; END IF;
  SELECT nombre_razon_social INTO company FROM public.empresas WHERE id=q.empresa_id;
  card:=jsonb_build_object(
    'id','backlog-'||q.codigo_consecutivo,'quoteId',q.id,
    'consecutivo_siggy',q.codigo_consecutivo,
    'title',COALESCE(NULLIF(q.propuesta_tecnica_payload->>'titulo',''),
      NULLIF(q.propuesta_tecnica_payload->'ficha_metodologica'->>'titulo_intervencion',''),q.tematica,''),
    'company',COALESCE(company,''),'category','capacitacion',
    'address',COALESCE(q.activity_location->>'label',q.municipio_destino,''),
    'activity_location',q.activity_location,
    'durationMinutes',public.quotation_scheduling_minutes(q.duracion_horas,q.propuesta_tecnica_payload),
    'arl',COALESCE(q.nombre_arl,''),'materials',COALESCE(q.propuesta_tecnica_payload->>'metodologia',
      q.propuesta_tecnica_payload->'ficha_metodologica'->>'metodologia_vivencial_detalle',''),
    'technicalPlanning',true,'estado_orden','PENDIENTE_AGENDAMIENTO','created_at',now());
  INSERT INTO public.activity_scheduling_requests(quote_code,payload,state)
    VALUES(q.codigo_consecutivo,card,'pending') ON CONFLICT(quote_code) DO NOTHING;
END;
$$;

-- Repair only pending automatic requests that still carry the old rounded duration.
UPDATE public.activity_scheduling_requests r
SET payload=jsonb_set(r.payload,'{durationMinutes}',to_jsonb(public.quotation_scheduling_minutes(q.duracion_horas,q.propuesta_tecnica_payload))),
    updated_at=now()
FROM public.cotizaciones q
WHERE r.state='pending' AND r.quote_code=q.codigo_consecutivo
  AND r.payload->>'id'='backlog-'||q.codigo_consecutivo AND r.payload->>'quoteId'=q.id::text
  AND r.payload->'technicalPlanning'='true'::jsonb AND public.quotation_accepted(q.id)
  AND r.payload->'durationMinutes'=to_jsonb(COALESCE(round(q.duracion_horas*60),0))
  AND r.payload->'durationMinutes'<>to_jsonb(public.quotation_scheduling_minutes(q.duracion_horas,q.propuesta_tecnica_payload));

REVOKE ALL ON FUNCTION public.quotation_scheduling_minutes(numeric,jsonb),public.enqueue_accepted_quotation(uuid)
FROM PUBLIC,anon,authenticated;

COMMIT;
