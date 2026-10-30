BEGIN;

-- Shared requests are the bridge between a quotation and its scheduled activity.
CREATE TABLE IF NOT EXISTS public.activity_scheduling_requests (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    quote_code TEXT NOT NULL UNIQUE,
    payload JSONB NOT NULL,
    state TEXT NOT NULL DEFAULT 'pending' CHECK (state IN ('pending', 'scheduled')),
    scheduled_event_id UUID REFERENCES public.calendar_events(id),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE public.activity_scheduling_requests ENABLE ROW LEVEL SECURITY;
CREATE POLICY scheduling_requests_read ON public.activity_scheduling_requests
    FOR SELECT TO authenticated USING (true);
CREATE POLICY scheduling_requests_manage ON public.activity_scheduling_requests
    FOR ALL TO authenticated
    USING (lower(public.get_current_user_role()::text) IN ('gerencia_general', 'admin_operaciones', 'ludica_vivencial', 'tecnica_higiene'))
    WITH CHECK (lower(public.get_current_user_role()::text) IN ('gerencia_general', 'admin_operaciones', 'ludica_vivencial', 'tecnica_higiene'));

-- Save the activity and consume its request in one transaction, never half a transfer.
CREATE OR REPLACE FUNCTION public.schedule_ludica_activity(p_event JSONB, p_quote_code TEXT)
RETURNS UUID LANGUAGE plpgsql SET search_path = public AS $$
DECLARE event_id UUID; request_id UUID;
BEGIN
    IF COALESCE(lower(public.get_current_user_role()::text), '') NOT IN ('gerencia_general', 'admin_operaciones', 'ludica_vivencial', 'tecnica_higiene') THEN
        RAISE EXCEPTION 'No tienes permisos para programar actividades.';
    END IF;
    SELECT id INTO request_id FROM public.activity_scheduling_requests
        WHERE quote_code = p_quote_code AND state = 'pending' FOR UPDATE;
    IF request_id IS NULL THEN
        RAISE EXCEPTION 'La solicitud ya fue agendada o no está disponible. Actualiza la bandeja.';
    END IF;
    IF p_event->>'consecutivo_siggy' IS DISTINCT FROM p_quote_code THEN
        RAISE EXCEPTION 'La actividad debe conservar la cotización de su solicitud.';
    END IF;
    INSERT INTO public.calendar_events (id, title, description, category, company_name_snapshot,
        assigned_worker_id, assigned_worker_name, start_time, end_time, location_address,
        latitude, longitude, status, consecutivo_siggy, is_locked_by_admin, change_reason, updated_by)
    VALUES ((p_event->>'id')::uuid, p_event->>'title', p_event->>'description',
        (p_event->>'category')::public.activity_category, p_event->>'company_name_snapshot',
        NULLIF(p_event->>'assigned_worker_id', '')::uuid, p_event->>'assigned_worker_name',
        (p_event->>'start_time')::timestamptz, (p_event->>'end_time')::timestamptz, p_event->>'location_address',
        (p_event->>'latitude')::double precision, (p_event->>'longitude')::double precision,
        (p_event->>'status')::public.event_status, p_quote_code, true, p_event->>'change_reason', p_event->>'updated_by')
    RETURNING id INTO event_id;
    UPDATE public.activity_scheduling_requests SET state = 'scheduled', scheduled_event_id = event_id, updated_at = now()
        WHERE id = request_id;
    RETURN event_id;
END $$;
REVOKE EXECUTE ON FUNCTION public.schedule_ludica_activity(JSONB, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.schedule_ludica_activity(JSONB, TEXT) TO authenticated;

-- Experiences without a registered price or capacity remain incomplete, never invented.
ALTER TABLE public.dinamicas_ludicas
    ALTER COLUMN tarifa_sura_base DROP NOT NULL, ALTER COLUMN tarifa_sura_base DROP DEFAULT,
    ALTER COLUMN tarifa_particular_base DROP NOT NULL, ALTER COLUMN tarifa_particular_base DROP DEFAULT,
    ALTER COLUMN aforo_minimo DROP NOT NULL, ALTER COLUMN aforo_minimo DROP DEFAULT,
    ALTER COLUMN aforo_maximo DROP NOT NULL, ALTER COLUMN aforo_maximo DROP DEFAULT;
COMMIT;
