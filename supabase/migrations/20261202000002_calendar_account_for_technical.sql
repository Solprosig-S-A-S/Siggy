BEGIN;
CREATE FUNCTION public.require_technical_calendar_account() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
  IF NEW.technical_workspace_id IS NULL OR NEW.status::text='cancelled' THEN RETURN NEW; END IF;
  -- Historical records can still receive metadata/status corrections. A new
  -- appointment or reassignment must have a real, enabled calendar recipient.
  IF TG_OP='UPDATE' AND ROW(NEW.facilitador_id,NEW.assigned_worker_id,NEW.start_time,NEW.end_time)
    IS NOT DISTINCT FROM ROW(OLD.facilitador_id,OLD.assigned_worker_id,OLD.start_time,OLD.end_time) THEN RETURN NEW; END IF;
  IF NEW.assigned_worker_id IS NULL OR NOT EXISTS(
    SELECT 1 FROM public.facilitadores f JOIN public.app_user_access a ON a.user_id=f.user_id
    WHERE f.id=NEW.facilitador_id AND f.user_id=NEW.assigned_worker_id AND f.activo AND a.active
  ) THEN
    RAISE EXCEPTION 'Vincula al consultor con una cuenta activa de SIGGY antes de enviar la asignación a su calendario.';
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER require_technical_calendar_account BEFORE INSERT OR UPDATE ON public.calendar_events
FOR EACH ROW EXECUTE FUNCTION public.require_technical_calendar_account();
REVOKE ALL ON FUNCTION public.require_technical_calendar_account() FROM PUBLIC,anon,authenticated;
COMMIT;
