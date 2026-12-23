BEGIN;

-- Link each inbox entry to the published plan without exposing instructions or rates.
ALTER TABLE public.notificaciones_facilitador
  ADD COLUMN field_event_id uuid REFERENCES public.calendar_events(id) ON DELETE CASCADE,
  ADD COLUMN field_revision integer,
  ADD CONSTRAINT field_notice_pair CHECK ((field_event_id IS NULL) = (field_revision IS NULL));
CREATE UNIQUE INDEX field_notice_version ON public.notificaciones_facilitador(user_id,field_event_id,field_revision)
  WHERE field_event_id IS NOT NULL;

-- Replace only the generic notice in the existing publisher, keeping all its access and version checks.
DO $migration$
DECLARE
  proc text := pg_get_functiondef('public.field_plan_before_budget(text,jsonb)'::regprocedure);
  original text := $old$PERFORM public.field_notice(target,'Plan de visita disponible','Abre Campo y cobros para revisar las indicaciones y confirmar la lectura.');$old$;
  linked text := $new$INSERT INTO public.notificaciones_facilitador
      (facilitador_id,user_id,tipo,titulo,mensaje,field_event_id,field_revision)
    VALUES(person::text,target,'INFO','Plan de visita disponible',
      'Abre Campo y cobros para revisar las indicaciones y confirmar la lectura.',ev.id,plan.revision);$new$;
BEGIN
  IF strpos(proc,original)=0 THEN RAISE EXCEPTION 'Revisa la versión de publicación de planes.'; END IF;
  EXECUTE replace(proc,original,linked);
END $migration$;
REVOKE ALL ON FUNCTION public.field_plan_before_budget(text,jsonb) FROM PUBLIC,anon,authenticated;

CREATE FUNCTION public.finish_field_notice() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
  UPDATE public.notificaciones_facilitador SET leida=true
    WHERE user_id=OLD.worker_id AND field_event_id=OLD.event_id AND field_revision=OLD.revision
      AND NOT leida;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.finish_field_notice() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER finish_field_notice AFTER UPDATE OF acknowledged_at,revision,invalidated_at ON public.field_plans
  FOR EACH ROW WHEN (NEW.acknowledged_at IS NOT NULL OR NEW.invalidated_at IS NOT NULL OR NEW.revision<>OLD.revision)
  EXECUTE FUNCTION public.finish_field_notice();
COMMIT;
