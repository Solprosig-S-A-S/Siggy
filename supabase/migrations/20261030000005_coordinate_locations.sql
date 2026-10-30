BEGIN;

ALTER TABLE public.cotizaciones ADD COLUMN activity_location jsonb;
ALTER TABLE public.calendar_events ADD COLUMN activity_location jsonb;
GRANT SELECT (activity_location) ON public.cotizaciones TO authenticated;

CREATE OR REPLACE FUNCTION public.normalize_activity_location(point jsonb) RETURNS jsonb
LANGUAGE plpgsql IMMUTABLE SET search_path=public AS $$
DECLARE lat double precision; lon double precision; label text; municipality text; source text;
BEGIN
  IF point IS NULL OR point='null'::jsonb THEN RETURN NULL; END IF;
  IF jsonb_typeof(point)<>'object' OR jsonb_typeof(point->'latitude') IS DISTINCT FROM 'number' OR jsonb_typeof(point->'longitude') IS DISTINCT FROM 'number' THEN RAISE EXCEPTION 'Selecciona un punto válido en el mapa.'; END IF;
  lat:=round((point->>'latitude')::numeric,7)::double precision; lon:=round((point->>'longitude')::numeric,7)::double precision;
  IF lat NOT BETWEEN -90 AND 90 OR lon NOT BETWEEN -180 AND 180 THEN RAISE EXCEPTION 'Las coordenadas están fuera del rango permitido.'; END IF;
  IF (point ? 'label' AND jsonb_typeof(point->'label')<>'string') OR (point ? 'municipality' AND jsonb_typeof(point->'municipality')<>'string') THEN RAISE EXCEPTION 'El nombre y municipio de la ubicación deben ser texto.'; END IF;
  label:=trim(COALESCE(point->>'label','')); municipality:=trim(COALESCE(point->>'municipality','')); source:=COALESCE(point->>'source','map');
  IF length(label)>255 OR length(municipality)>100 OR source NOT IN ('map','search','device') THEN RAISE EXCEPTION 'La información del lugar no es válida.'; END IF;
  RETURN jsonb_build_object('latitude',lat,'longitude',lon,'label',label,'municipality',municipality,'source',source);
END;
$$;
REVOKE ALL ON FUNCTION public.normalize_activity_location(jsonb) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.normalize_activity_location(jsonb) TO authenticated,service_role;

CREATE OR REPLACE FUNCTION public.hydrate_quotation_location() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE point jsonb; scheduled_point jsonb;
BEGIN
  point:=public.normalize_activity_location(CASE WHEN NEW.propuesta_tecnica_payload ? 'ubicacion_actividad' THEN NEW.propuesta_tecnica_payload->'ubicacion_actividad' ELSE NEW.activity_location END);
  IF TG_OP='UPDATE' AND point IS DISTINCT FROM OLD.activity_location THEN
    SELECT activity_location INTO scheduled_point FROM public.calendar_events WHERE consecutivo_siggy=OLD.codigo_consecutivo AND status<>'cancelled' ORDER BY start_time LIMIT 1;
    IF FOUND AND point IS DISTINCT FROM scheduled_point THEN RAISE EXCEPTION 'La propuesta ya tiene una actividad agendada. Modifica su ubicación desde el calendario.'; END IF;
    NEW.requires_financial_review:=true;
  END IF;
  NEW.activity_location:=point;
  NEW.propuesta_tecnica_payload:=jsonb_set(NEW.propuesta_tecnica_payload,'{ubicacion_actividad}',COALESCE(point,'null'::jsonb),true);
  RETURN NEW;
END;
$$;
CREATE TRIGGER hydrate_quotation_location BEFORE INSERT OR UPDATE ON public.cotizaciones FOR EACH ROW EXECUTE FUNCTION public.hydrate_quotation_location();

CREATE OR REPLACE FUNCTION public.refresh_pending_request_location() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
  IF NEW.activity_location IS DISTINCT FROM OLD.activity_location THEN
    UPDATE public.activity_scheduling_requests SET payload=payload||jsonb_build_object('activity_location',NEW.activity_location,'address',COALESCE(NULLIF(NEW.activity_location->>'label',''),NEW.municipio_destino)),updated_at=now()
      WHERE quote_code=NEW.codigo_consecutivo AND state='pending';
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER refresh_pending_request_location AFTER UPDATE OF activity_location,propuesta_tecnica_payload ON public.cotizaciones FOR EACH ROW EXECUTE FUNCTION public.refresh_pending_request_location();

CREATE OR REPLACE FUNCTION public.guard_calendar_coordinates() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE point jsonb; quote_line text;
BEGIN
  IF NEW.consecutivo_siggy IS NOT NULL THEN
    PERFORM pg_advisory_xact_lock(hashtextextended(NEW.consecutivo_siggy,1));
    SELECT linea_operativa::text INTO quote_line FROM public.cotizaciones WHERE codigo_consecutivo=NEW.consecutivo_siggy;
    IF quote_line IS NULL THEN RAISE EXCEPTION 'La cotización relacionada no existe.'; END IF;
    IF auth.role() IS DISTINCT FROM 'service_role' AND NOT public.app_can_use_line(quote_line) THEN RAISE EXCEPTION 'La actividad pertenece a otra línea de servicio.'; END IF;
    IF NEW.status<>'cancelled' AND EXISTS(SELECT 1 FROM public.calendar_events WHERE consecutivo_siggy=NEW.consecutivo_siggy AND id<>NEW.id AND status<>'cancelled') THEN RAISE EXCEPTION 'Esta propuesta ya tiene una actividad agendada. Modifica la actividad existente.'; END IF;
  END IF;
  IF NEW.latitude IS NULL OR NEW.longitude IS NULL THEN
    IF TG_OP='INSERT' AND NEW.status='cancelled' AND NEW.latitude IS NULL AND NEW.longitude IS NULL THEN NEW.activity_location:=NULL; RETURN NEW; END IF;
    IF TG_OP='UPDATE' AND NEW.status='cancelled' AND NEW.latitude IS NULL AND NEW.longitude IS NULL THEN NEW.activity_location:=NULL; RETURN NEW; END IF;
    RAISE EXCEPTION 'Elige la ubicación de la actividad en el mapa antes de guardar.';
  END IF;
  point:=public.normalize_activity_location(COALESCE(NULLIF(NEW.activity_location,'null'::jsonb),'{}'::jsonb)||jsonb_build_object('latitude',NEW.latitude,'longitude',NEW.longitude,'label',NEW.location_address));
  NEW.activity_location:=point;
  NEW.latitude:=(point->>'latitude')::double precision; NEW.longitude:=(point->>'longitude')::double precision;
  RETURN NEW;
END;
$$;
CREATE TRIGGER guard_calendar_coordinates BEFORE INSERT OR UPDATE ON public.calendar_events FOR EACH ROW EXECUTE FUNCTION public.guard_calendar_coordinates();

CREATE OR REPLACE FUNCTION public.sync_calendar_location_to_quotation() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
  IF NEW.consecutivo_siggy IS NOT NULL AND NEW.status<>'cancelled' AND NEW.activity_location IS NOT NULL THEN
    UPDATE public.cotizaciones SET activity_location=NEW.activity_location,
      propuesta_tecnica_payload=jsonb_set(propuesta_tecnica_payload,'{ubicacion_actividad}',NEW.activity_location,true),
      municipio_destino=COALESCE(NEW.activity_location->>'municipality',''),requires_financial_review=true,actualizado_en=now()
      WHERE codigo_consecutivo=NEW.consecutivo_siggy AND activity_location IS DISTINCT FROM NEW.activity_location;
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER sync_calendar_location_to_quotation AFTER INSERT OR UPDATE OF activity_location,latitude,longitude,location_address ON public.calendar_events FOR EACH ROW EXECUTE FUNCTION public.sync_calendar_location_to_quotation();

-- Lock the quotation before its request, matching quote edits and pending-location refreshes.
CREATE OR REPLACE FUNCTION public.schedule_ludica_activity(p_event jsonb,p_quote_code text) RETURNS uuid
LANGUAGE plpgsql SET search_path=public AS $$
DECLARE event_id uuid; request_id uuid;
BEGIN
  IF public.current_app_role() NOT IN ('gerencia_general','admin_operaciones','ludica_vivencial','tecnica_higiene') OR public.current_app_role() IS NULL THEN RAISE EXCEPTION 'No tienes permisos para programar actividades.'; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended(p_quote_code,1));
  PERFORM 1 FROM public.cotizaciones WHERE codigo_consecutivo=p_quote_code FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'La propuesta no existe o no está disponible para tu perfil.'; END IF;
  SELECT id INTO request_id FROM public.activity_scheduling_requests WHERE quote_code=p_quote_code AND state='pending' FOR UPDATE;
  IF request_id IS NULL THEN RAISE EXCEPTION 'La solicitud ya fue agendada o no está disponible. Actualiza la bandeja.'; END IF;
  IF p_event->>'consecutivo_siggy' IS DISTINCT FROM p_quote_code THEN RAISE EXCEPTION 'La actividad debe conservar la cotización de su solicitud.'; END IF;
  INSERT INTO public.calendar_events (id,title,description,category,company_name_snapshot,assigned_worker_id,assigned_worker_name,start_time,end_time,location_address,latitude,longitude,activity_location,status,consecutivo_siggy,is_locked_by_admin,change_reason,updated_by)
    VALUES ((p_event->>'id')::uuid,p_event->>'title',p_event->>'description',(p_event->>'category')::public.activity_category,p_event->>'company_name_snapshot',NULLIF(p_event->>'assigned_worker_id','')::uuid,p_event->>'assigned_worker_name',
      (p_event->>'start_time')::timestamptz,(p_event->>'end_time')::timestamptz,p_event->>'location_address',(p_event->>'latitude')::double precision,(p_event->>'longitude')::double precision,p_event->'activity_location',
      (p_event->>'status')::public.event_status,p_quote_code,true,p_event->>'change_reason',COALESCE(auth.jwt()->>'email',auth.uid()::text)) RETURNING id INTO event_id;
  UPDATE public.activity_scheduling_requests SET state='scheduled',scheduled_event_id=event_id,updated_at=now() WHERE id=request_id;
  RETURN event_id;
END;
$$;
REVOKE ALL ON FUNCTION public.schedule_ludica_activity(jsonb,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.schedule_ludica_activity(jsonb,text) TO authenticated;

-- Add the venue to the safe agenda without granting access to financial quotations.
CREATE OR REPLACE FUNCTION public.get_my_facilitator_agenda() RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
  SELECT COALESCE(jsonb_agg(jsonb_build_object('id',q.id,'codigo_consecutivo',q.codigo_consecutivo,'empresa_nombre',e.nombre_razon_social,'tematica',q.tematica,'aforo',q.aforo,'duracion_horas',q.duracion_horas,
    'municipio_destino',q.municipio_destino,'facilitador_id',f.id,'facilitador_nombre',f.nombre_completo,'activity_location',q.activity_location)),'[]'::jsonb)
  FROM public.cotizaciones q JOIN public.facilitadores f ON f.id=q.facilitador_asignado_id JOIN public.empresas e ON e.id=q.empresa_id
  WHERE public.current_app_role()='facilitador_externo' AND f.user_id=auth.uid() AND f.activo;
$$;
REVOKE ALL ON FUNCTION public.get_my_facilitator_agenda() FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.get_my_facilitator_agenda() TO authenticated;

COMMIT;
