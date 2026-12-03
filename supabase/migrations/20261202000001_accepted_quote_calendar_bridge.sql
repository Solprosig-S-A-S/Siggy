BEGIN;

-- Acceptance creates an undated request. Dates and people are selected in the
-- technical workspace; only that assignment creates the person's calendar event.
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
    'activity_location',q.activity_location,'durationMinutes',COALESCE(round(q.duracion_horas*60),0),
    'arl',COALESCE(q.nombre_arl,''),'materials',COALESCE(q.propuesta_tecnica_payload->>'metodologia',
      q.propuesta_tecnica_payload->'ficha_metodologica'->>'metodologia_vivencial_detalle',''),
    'technicalPlanning',true,'estado_orden','PENDIENTE_AGENDAMIENTO','created_at',now());
  INSERT INTO public.activity_scheduling_requests(quote_code,payload,state)
    VALUES(q.codigo_consecutivo,card,'pending') ON CONFLICT(quote_code) DO NOTHING;
END;
$$;

CREATE OR REPLACE FUNCTION public.enqueue_quotation_on_acceptance() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
  PERFORM public.enqueue_accepted_quotation(NEW.quote_id);
  RETURN NEW;
END;
$$;
CREATE TRIGGER enqueue_quotation_on_acceptance AFTER INSERT ON public.quotation_acceptances
FOR EACH ROW EXECUTE FUNCTION public.enqueue_quotation_on_acceptance();

-- Derive the reference from the saved workspace, including older callers that
-- omit consecutivo_siggy in their event payload.
CREATE OR REPLACE FUNCTION public.link_technical_calendar_quotation() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE code text;
BEGIN
  IF NEW.technical_workspace_id IS NULL AND EXISTS(SELECT 1 FROM public.activity_scheduling_requests
    WHERE quote_code=NEW.consecutivo_siggy AND payload @> '{"technicalPlanning":true}'::jsonb) THEN
    RAISE EXCEPTION 'Asigna esta cotización aceptada desde Técnica para conservar el proyecto y el calendario de la persona.';
  END IF;
  IF NEW.technical_workspace_id IS NOT NULL THEN
    SELECT payload->'core'->>'quoteReference' INTO code FROM public.technical_workspaces
      WHERE id=NEW.technical_workspace_id;
    IF NULLIF(code,'') IS NOT NULL THEN NEW.consecutivo_siggy:=code; END IF;
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER link_technical_calendar_quotation BEFORE INSERT OR UPDATE ON public.calendar_events
FOR EACH ROW EXECUTE FUNCTION public.link_technical_calendar_quotation();

CREATE OR REPLACE FUNCTION public.consume_technical_calendar_request() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
  IF NEW.technical_workspace_id IS NOT NULL AND NEW.status::text<>'cancelled' THEN
    UPDATE public.activity_scheduling_requests SET state='scheduled',scheduled_event_id=NEW.id,updated_at=now()
      WHERE quote_code=NEW.consecutivo_siggy AND state='pending';
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER consume_technical_calendar_request AFTER INSERT OR UPDATE ON public.calendar_events
FOR EACH ROW EXECUTE FUNCTION public.consume_technical_calendar_request();

REVOKE ALL ON FUNCTION public.enqueue_accepted_quotation(uuid),public.enqueue_quotation_on_acceptance(),
  public.link_technical_calendar_quotation(),public.consume_technical_calendar_request() FROM PUBLIC,anon,authenticated;

-- Recover accepted quotes already in service without reopening scheduled requests.
DO $$ DECLARE item record; BEGIN
  FOR item IN SELECT id FROM public.cotizaciones q WHERE public.quotation_accepted(q.id) LOOP
    PERFORM public.enqueue_accepted_quotation(item.id);
  END LOOP;
END $$;
UPDATE public.activity_scheduling_requests r SET state='scheduled',scheduled_event_id=e.id,updated_at=now()
  FROM public.calendar_events e WHERE r.state='pending' AND e.status::text<>'cancelled'
    AND e.consecutivo_siggy=r.quote_code;
COMMIT;
