BEGIN;

-- The project command validates the same rules before writing its calendar event.
-- Direct calendar updates (including older mobile clients) go through this guard.
CREATE FUNCTION public.guard_technical_calendar_move() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  data jsonb;
  visit jsonb;
  activity jsonb;
  contractor_order jsonb;
  day text;
BEGIN
  IF OLD.technical_workspace_id IS NULL
    OR ROW(NEW.start_time,NEW.end_time) IS NOT DISTINCT FROM ROW(OLD.start_time,OLD.end_time)
    OR (auth.role()='service_role' AND current_setting('siggy.technical_commit',true)='on') THEN
    RETURN NEW;
  END IF;
  IF NEW.status='cancelled' THEN
    RAISE EXCEPTION 'Cancela la visita con el horario que ya tiene registrado.';
  END IF;
  SELECT payload INTO data FROM public.technical_workspaces WHERE id=OLD.technical_workspace_id FOR UPDATE;
  IF EXISTS(SELECT 1 FROM jsonb_array_elements(COALESCE(data->'executions','[]'::jsonb)) e
    WHERE e->>'assignmentId'=OLD.technical_assignment_id::text AND e->>'review'='approved') THEN
    RAISE EXCEPTION 'La visita ya tiene trabajo reconocido. Conserva su horario y crea otra asignación para el trabajo adicional.';
  END IF;
  IF EXISTS(SELECT 1 FROM jsonb_array_elements(COALESCE(data->'documents','[]'::jsonb)) d
    WHERE d->>'type'='weekly_report' AND d->>'status' IN ('submitted','approved')
      AND (d->>'assignmentId'=OLD.technical_assignment_id::text
        OR COALESCE(d->'coveredAssignmentIds','[]'::jsonb) ? OLD.technical_assignment_id::text)) THEN
    RAISE EXCEPTION 'La visita ya está incluida en un reporte semanal presentado. Conserva sus datos y crea otra asignación para reprogramar.';
  END IF;
  SELECT value INTO visit FROM jsonb_array_elements(data->'assignments')
    WHERE value->>'id'=OLD.technical_assignment_id::text;
  SELECT value INTO activity FROM jsonb_array_elements(data->'activities') WHERE value->>'id'=visit->>'activityId';
  SELECT value INTO contractor_order FROM jsonb_array_elements(data->'orders') WHERE value->>'id'=activity->>'orderId';
  day := to_char(NEW.start_time AT TIME ZONE 'America/Bogota','YYYY-MM-DD');
  IF contractor_order IS NOT NULL AND (day < contractor_order->>'startDate' OR day > contractor_order->>'endDate') THEN
    RAISE EXCEPTION 'La fecha de la visita debe quedar dentro de la vigencia de la orden de servicio.';
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.guard_technical_calendar_move() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER aa_guard_technical_calendar_move BEFORE UPDATE ON public.calendar_events
FOR EACH ROW EXECUTE FUNCTION public.guard_technical_calendar_move();

COMMIT;
