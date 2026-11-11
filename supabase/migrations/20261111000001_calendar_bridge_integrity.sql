BEGIN;

-- Both clients consume a quotation request through this transaction and receive
-- the canonical row, including identities and the database's updated_at token.
CREATE OR REPLACE FUNCTION public.schedule_calendar_request(p_event jsonb,p_quote_code text)
RETURNS jsonb LANGUAGE plpgsql SET search_path=public AS $$
DECLARE request_row public.activity_scheduling_requests;
  saved public.calendar_events; proposed public.calendar_events;
  ficha public.facilitadores;
  event_id uuid; key text; stored jsonb; expected jsonb;
BEGIN
  IF auth.uid() IS NULL OR public.current_app_role() IS NULL OR public.current_app_role() NOT IN
    ('gerencia_general','admin_operaciones','ludica_vivencial','tecnica_higiene') THEN
    RAISE EXCEPTION 'Tu cuenta no puede agendar solicitudes.';
  END IF;
  IF NULLIF(p_event->>'consecutivo_siggy','') IS DISTINCT FROM NULLIF(p_quote_code,'') THEN
    RAISE EXCEPTION 'Conserva la cotización de la solicitud.';
  END IF;
  IF COALESCE(p_event->>'technical_workspace_id',p_event->>'technical_activity_id',p_event->>'technical_assignment_id') IS NOT NULL THEN
    RAISE EXCEPTION 'Planifica las visitas técnicas desde su proyecto.';
  END IF;
  event_id := (p_event->>'id')::uuid;
  IF event_id IS NULL THEN RAISE EXCEPTION 'Falta el identificador estable de la actividad.'; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended(p_quote_code,1));
  PERFORM 1 FROM public.cotizaciones WHERE codigo_consecutivo=p_quote_code FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'La propuesta no existe o no está disponible para tu perfil.'; END IF;
  SELECT * INTO request_row FROM public.activity_scheduling_requests WHERE quote_code=p_quote_code FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'La solicitud no está disponible. Actualiza la bandeja compartida.'; END IF;
  IF request_row.state='scheduled' AND request_row.scheduled_event_id IS DISTINCT FROM event_id THEN
    RAISE EXCEPTION 'La solicitud ya fue agendada desde otro equipo. Actualiza la agenda.';
  END IF;
  SELECT * INTO saved FROM public.calendar_events WHERE id=event_id FOR UPDATE;
  IF FOUND THEN
    -- A retry acknowledges the same request; it never edits an existing row.
    -- Populate the typed record to compare UUIDs and timestamps canonically.
    proposed := jsonb_populate_record(NULL::public.calendar_events,p_event);
    -- Apply the same derived references as normalize_calendar_identity. Dart
    -- legitimately supplies null here before the first server confirmation.
    SELECT id INTO proposed.cotizacion_id FROM public.cotizaciones WHERE codigo_consecutivo=p_quote_code;
    IF proposed.facilitador_id IS NOT NULL THEN
      SELECT * INTO ficha FROM public.facilitadores WHERE id=proposed.facilitador_id;
    ELSIF proposed.assigned_worker_id IS NOT NULL THEN
      SELECT * INTO ficha FROM public.facilitadores WHERE user_id=proposed.assigned_worker_id;
    END IF;
    IF ficha.id IS NOT NULL THEN
      proposed.facilitador_id := ficha.id;
      proposed.assigned_worker_id := ficha.user_id;
    END IF;
    stored := to_jsonb(saved); expected := to_jsonb(proposed);
    IF saved.created_by IS DISTINCT FROM auth.uid() OR saved.consecutivo_siggy IS DISTINCT FROM p_quote_code THEN
      RAISE EXCEPTION 'La actividad ya existe con otro origen. Actualiza la agenda.';
    END IF;
    FOR key IN SELECT jsonb_object_keys(p_event) LOOP
      IF key=ANY(ARRAY['updated_at','created_at','created_by','updated_by','change_reason','assigned_worker_name','activity_location']) THEN CONTINUE; END IF;
      IF key='co_workers' THEN
        IF ARRAY(SELECT unnest(saved.co_workers) ORDER BY 1) IS DISTINCT FROM ARRAY(SELECT unnest(proposed.co_workers) ORDER BY 1) THEN
          RAISE EXCEPTION 'La actividad cambió después de agendarse. Actualiza antes de continuar.';
        END IF;
      ELSIF stored->key IS DISTINCT FROM expected->key THEN
        RAISE EXCEPTION 'La actividad cambió después de agendarse. Actualiza antes de continuar.';
      END IF;
    END LOOP;
  ELSE
    IF request_row.state<>'pending' THEN RAISE EXCEPTION 'La solicitud ya no está pendiente. Actualiza la agenda.'; END IF;
    INSERT INTO public.calendar_events(
      id,title,description,category,client_id,company_name_snapshot,location_name,arl_name,
      facilitador_id,assigned_worker_id,assigned_worker_name,co_workers,start_time,end_time,
      location_address,latitude,longitude,activity_location,location_notes,status,consecutivo_siggy,
      is_locked_by_admin,is_recurring,recurrence_rule,series_id,change_reason,updated_by,created_by
    ) VALUES (
      event_id,p_event->>'title',p_event->>'description',(p_event->>'category')::public.activity_category,
      NULLIF(p_event->>'client_id','')::uuid,p_event->>'company_name_snapshot',
      COALESCE(p_event->>'location_name',p_event->>'company_name_snapshot'),p_event->>'arl_name',
      NULLIF(p_event->>'facilitador_id','')::uuid,NULLIF(p_event->>'assigned_worker_id','')::uuid,p_event->>'assigned_worker_name',
      ARRAY(SELECT jsonb_array_elements_text(COALESCE(p_event->'co_workers','[]'::jsonb)))::uuid[],
      (p_event->>'start_time')::timestamptz,(p_event->>'end_time')::timestamptz,
      p_event->>'location_address',(p_event->>'latitude')::double precision,(p_event->>'longitude')::double precision,
      p_event->'activity_location',p_event->>'location_notes',COALESCE(p_event->>'status','pending')::public.event_status,p_quote_code,
      COALESCE((p_event->>'is_locked_by_admin')::boolean,true),COALESCE((p_event->>'is_recurring')::boolean,false),
      p_event->>'recurrence_rule',p_event->>'series_id',p_event->>'change_reason',auth.uid()::text,auth.uid()
    ) RETURNING * INTO saved;
  END IF;
  UPDATE public.activity_scheduling_requests SET state='scheduled',scheduled_event_id=saved.id,updated_at=clock_timestamp() WHERE id=request_row.id;
  RETURN to_jsonb(saved);
END;
$$;
REVOKE ALL ON FUNCTION public.schedule_calendar_request(jsonb,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.schedule_calendar_request(jsonb,text) TO authenticated;

-- Keep older clients on the same rules; remove the previous upsert/other-ID shortcut.
CREATE OR REPLACE FUNCTION public.schedule_ludica_activity(p_event jsonb,p_quote_code text)
RETURNS uuid LANGUAGE sql SET search_path=public AS $$
  SELECT (public.schedule_calendar_request(p_event,p_quote_code)->>'id')::uuid;
$$;
REVOKE ALL ON FUNCTION public.schedule_ludica_activity(jsonb,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.schedule_ludica_activity(jsonb,text) TO authenticated;

-- A stale quotation form can still use the older upsert endpoint. It must not
-- put a request back in pending after another device has scheduled it.
CREATE OR REPLACE FUNCTION public.guard_scheduling_request_link() RETURNS trigger
LANGUAGE plpgsql SET search_path=public AS $$
BEGIN
  IF TG_OP='UPDATE' AND OLD.state='scheduled' AND
    (NEW.state IS DISTINCT FROM OLD.state OR NEW.scheduled_event_id IS DISTINCT FROM OLD.scheduled_event_id) THEN
    RAISE EXCEPTION 'La solicitud ya fue agendada desde otro equipo. Actualiza la agenda.';
  END IF;
  IF NEW.state='scheduled' AND (NEW.scheduled_event_id IS NULL OR NOT EXISTS(
    SELECT 1 FROM public.calendar_events WHERE id=NEW.scheduled_event_id AND consecutivo_siggy=NEW.quote_code
  )) THEN RAISE EXCEPTION 'La solicitud debe conservar una actividad confirmada de su cotización.'; END IF;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS guard_scheduling_request_link ON public.activity_scheduling_requests;
CREATE TRIGGER guard_scheduling_request_link BEFORE INSERT OR UPDATE ON public.activity_scheduling_requests
FOR EACH ROW EXECUTE FUNCTION public.guard_scheduling_request_link();

DO $$ BEGIN
  IF EXISTS(SELECT 1 FROM pg_publication WHERE pubname='supabase_realtime') THEN
    IF NOT EXISTS(SELECT 1 FROM pg_publication_tables WHERE pubname='supabase_realtime' AND schemaname='public' AND tablename='activity_scheduling_requests') THEN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.activity_scheduling_requests;
    END IF;
  END IF;
END $$;
COMMIT;
