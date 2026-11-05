-- ==============================================================================
-- SIGGY SST & SOLPROSIG CALENDARIO: SINCRONIZACIÓN Y EXTENSIÓN COMPLETA DE CATEGORÍAS
-- Garantiza que Línea A (Lúdica) y Línea B (Técnica / Higiene) sincronicen
-- todas sus categorías directamente con Supabase PostgreSQL y la App Flutter.
-- Base de Datos: https://igwefspvbawowzukbmkx.supabase.co
-- ==============================================================================

BEGIN;

-- 1. ASEGURAR COLUMNAS COMPLETAS EN CALENDAR_EVENTS
ALTER TABLE public.calendar_events ADD COLUMN IF NOT EXISTS location_name text;
ALTER TABLE public.calendar_events ADD COLUMN IF NOT EXISTS location_notes text;
ALTER TABLE public.calendar_events ADD COLUMN IF NOT EXISTS cancellation_reason text;
ALTER TABLE public.calendar_events ADD COLUMN IF NOT EXISTS change_reason text;
ALTER TABLE public.calendar_events ADD COLUMN IF NOT EXISTS updated_by text;
ALTER TABLE public.calendar_events ADD COLUMN IF NOT EXISTS company_name_snapshot text;
ALTER TABLE public.calendar_events ADD COLUMN IF NOT EXISTS assigned_worker_name text;
ALTER TABLE public.calendar_events ADD COLUMN IF NOT EXISTS facilitador_id uuid REFERENCES public.facilitadores(id);
ALTER TABLE public.calendar_events ADD COLUMN IF NOT EXISTS cotizacion_id uuid REFERENCES public.cotizaciones(id) ON DELETE SET NULL;
ALTER TABLE public.calendar_events ADD COLUMN IF NOT EXISTS consecutivo_siggy text;
ALTER TABLE public.calendar_events ADD COLUMN IF NOT EXISTS arl_name text;
ALTER TABLE public.calendar_events ADD COLUMN IF NOT EXISTS is_recurring boolean NOT NULL DEFAULT false;
ALTER TABLE public.calendar_events ADD COLUMN IF NOT EXISTS recurrence_rule text;
ALTER TABLE public.calendar_events ADD COLUMN IF NOT EXISTS series_id text;
ALTER TABLE public.calendar_events ADD COLUMN IF NOT EXISTS activity_location jsonb;

-- 2. PERMISOS DE CATEGORÍAS: EXPANDIR LÍNEA B (TÉCNICA E HIGIENE)
-- Línea B realiza mediciones de Ruido ONAC, Luxometría, Batería Psicosocial,
-- Estándares Mínimos Res. 0312, capacitaciones y auditorías.
CREATE OR REPLACE FUNCTION public.app_can_schedule_category(category text) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
  SELECT COALESCE(
    public.current_app_role() IN ('gerencia_general', 'admin_operaciones')
    OR (public.current_app_role() = 'ludica_vivencial' AND category IN ('ludica_arl', 'pausa_activa'))
    OR (public.current_app_role() = 'tecnica_higiene' AND category IN ('capacitacion', 'inspeccion', 'auditoria', 'reunion_coordinacion', 'despacho')),
    false
  );
$$;

REVOKE ALL ON FUNCTION public.app_can_schedule_category(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.app_can_schedule_category(text) TO authenticated, service_role;

-- 3. ACTUALIZAR FUNCIÓN RPC DE AGENDAMIENTO PARA SOPORTAR TODAS LAS CATEGORÍAS
CREATE OR REPLACE FUNCTION public.schedule_ludica_activity(p_event jsonb, p_quote_code text) RETURNS uuid
LANGUAGE plpgsql SET search_path=public AS $$
DECLARE
  event_id uuid;
  request_id uuid;
BEGIN
  IF public.current_app_role() NOT IN ('gerencia_general', 'admin_operaciones', 'ludica_vivencial', 'tecnica_higiene') OR public.current_app_role() IS NULL THEN
    RAISE EXCEPTION 'No tienes permisos para programar actividades.';
  END IF;

  PERFORM pg_advisory_xact_lock(hashtextextended(p_quote_code, 1));
  PERFORM 1 FROM public.cotizaciones WHERE codigo_consecutivo = p_quote_code FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'La propuesta no existe o no está disponible para tu perfil.';
  END IF;

  SELECT id INTO request_id FROM public.activity_scheduling_requests WHERE quote_code = p_quote_code AND state = 'pending' FOR UPDATE;
  IF request_id IS NULL THEN
    -- Si la solicitud ya fue agendada o fue creada de forma directa, verificar si el evento existe
    SELECT id INTO event_id FROM public.calendar_events WHERE consecutivo_siggy = p_quote_code LIMIT 1;
    IF event_id IS NOT NULL THEN
      RETURN event_id;
    END IF;
  END IF;

  IF p_event->>'consecutivo_siggy' IS DISTINCT FROM p_quote_code THEN
    RAISE EXCEPTION 'La actividad debe conservar la cotización de su solicitud.';
  END IF;

  INSERT INTO public.calendar_events (
    id, title, description, category, company_name_snapshot, location_name,
    facilitador_id, assigned_worker_id, assigned_worker_name,
    start_time, end_time, location_address, latitude, longitude, activity_location,
    status, consecutivo_siggy, is_locked_by_admin, change_reason, updated_by, co_workers
  ) VALUES (
    (p_event->>'id')::uuid,
    p_event->>'title',
    p_event->>'description',
    (p_event->>'category')::public.activity_category,
    p_event->>'company_name_snapshot',
    COALESCE(p_event->>'location_name', p_event->>'company_name_snapshot'),
    NULLIF(p_event->>'facilitador_id', '')::uuid,
    NULLIF(p_event->>'assigned_worker_id', '')::uuid,
    p_event->>'assigned_worker_name',
    (p_event->>'start_time')::timestamptz,
    (p_event->>'end_time')::timestamptz,
    p_event->>'location_address',
    (p_event->>'latitude')::double precision,
    (p_event->>'longitude')::double precision,
    p_event->'activity_location',
    (p_event->>'status')::public.event_status,
    p_quote_code,
    true,
    p_event->>'change_reason',
    COALESCE(auth.jwt()->>'email', auth.uid()::text),
    ARRAY(SELECT jsonb_array_elements_text(COALESCE(p_event->'co_workers', '[]'::jsonb)))::uuid[]
  )
  ON CONFLICT (id) DO UPDATE SET
    title = EXCLUDED.title,
    description = EXCLUDED.description,
    category = EXCLUDED.category,
    company_name_snapshot = EXCLUDED.company_name_snapshot,
    location_name = EXCLUDED.location_name,
    facilitador_id = EXCLUDED.facilitador_id,
    assigned_worker_id = EXCLUDED.assigned_worker_id,
    assigned_worker_name = EXCLUDED.assigned_worker_name,
    start_time = EXCLUDED.start_time,
    end_time = EXCLUDED.end_time,
    location_address = EXCLUDED.location_address,
    latitude = EXCLUDED.latitude,
    longitude = EXCLUDED.longitude,
    activity_location = EXCLUDED.activity_location,
    status = EXCLUDED.status,
    change_reason = EXCLUDED.change_reason,
    updated_by = EXCLUDED.updated_by,
    updated_at = now()
  RETURNING id INTO event_id;

  IF request_id IS NOT NULL THEN
    UPDATE public.activity_scheduling_requests
    SET state = 'scheduled', scheduled_event_id = event_id, updated_at = now()
    WHERE id = request_id;
  END IF;

  RETURN event_id;
END;
$$;

REVOKE ALL ON FUNCTION public.schedule_ludica_activity(jsonb, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.schedule_ludica_activity(jsonb, text) TO authenticated, service_role;

-- 4. REALTIME PUBLICATION RECONFIRMATION
DO $$ BEGIN
  IF EXISTS(SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') AND NOT EXISTS(
    SELECT 1 FROM pg_publication_tables WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'calendar_events'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.calendar_events;
  END IF;
END $$;

COMMIT;

