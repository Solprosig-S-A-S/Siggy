BEGIN;

ALTER TABLE public.cotizaciones ADD COLUMN IF NOT EXISTS dispatch_receipts jsonb NOT NULL DEFAULT '{}'::jsonb;

-- Enforce the same date rule as the UI for inserts and rescheduling.
-- Existing historical events remain editable when their schedule is unchanged.
CREATE OR REPLACE FUNCTION public.guard_calendar_past_schedule()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF TG_OP = 'INSERT' OR NEW.start_time IS DISTINCT FROM OLD.start_time OR NEW.end_time IS DISTINCT FROM OLD.end_time THEN
    IF (NEW.start_time AT TIME ZONE 'America/Bogota')::date < (now() AT TIME ZONE 'America/Bogota')::date THEN
      RAISE EXCEPTION 'No puedes agendar una actividad en una fecha anterior a hoy.';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS guard_calendar_past_schedule ON public.calendar_events;
CREATE TRIGGER guard_calendar_past_schedule BEFORE INSERT OR UPDATE OF start_time, end_time ON public.calendar_events FOR EACH ROW EXECUTE FUNCTION public.guard_calendar_past_schedule();

COMMIT;
