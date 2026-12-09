BEGIN;

-- Resolve the quotation from the workspace before normalizing the calendar
-- identity, including older commits that omit consecutivo_siggy.
ALTER TRIGGER link_technical_calendar_quotation ON public.calendar_events
  RENAME TO aa_calendar_derive_quotation;

CREATE OR REPLACE FUNCTION public.guard_calendar_coordinates() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE point jsonb; quote_line text; scheduling_line text;
BEGIN
  IF NEW.consecutivo_siggy IS NOT NULL THEN
    PERFORM pg_advisory_xact_lock(hashtextextended(NEW.consecutivo_siggy,1));
    SELECT linea_operativa::text INTO quote_line FROM public.cotizaciones WHERE codigo_consecutivo=NEW.consecutivo_siggy;
    IF quote_line IS NOT NULL AND NEW.cotizacion_id IS NULL THEN
      SELECT id INTO NEW.cotizacion_id FROM public.cotizaciones WHERE codigo_consecutivo=NEW.consecutivo_siggy;
    END IF;

    -- The project owns scheduling after the handoff. The quotation keeps its original line.
    scheduling_line := CASE WHEN NEW.technical_workspace_id IS NOT NULL THEN 'TECNICA_HIGIENE' ELSE quote_line END;
    IF quote_line IS NOT NULL AND auth.role() NOT IN ('service_role','anon') AND public.current_app_role() IS NOT NULL THEN
      IF NOT public.app_can_use_line(scheduling_line) AND NOT (public.current_app_role()='facilitador_externo'
        AND (NEW.assigned_worker_id=auth.uid() OR auth.uid()=ANY(NEW.co_workers))) THEN
        RAISE EXCEPTION 'La actividad pertenece a otra línea de servicio.';
      END IF;
    END IF;

    -- Ordinary requests still have a single event. A technical project can
    -- schedule distinct assignments. The assignment UUID stays unique.
    IF NEW.status<>'cancelled' AND EXISTS (
      SELECT 1 FROM public.calendar_events e
      WHERE e.consecutivo_siggy=NEW.consecutivo_siggy AND e.id<>NEW.id AND e.status<>'cancelled'
        AND (NEW.technical_workspace_id IS NULL OR e.technical_workspace_id IS DISTINCT FROM NEW.technical_workspace_id)
    ) THEN
      RAISE EXCEPTION 'Esta propuesta ya tiene una actividad agendada. Modifica la actividad existente.';
    END IF;
  END IF;

  IF NEW.latitude IS NULL OR NEW.longitude IS NULL THEN
    IF NEW.status='cancelled' AND NEW.latitude IS NULL AND NEW.longitude IS NULL THEN
      NEW.activity_location:=NULL;
      RETURN NEW;
    END IF;
    RAISE EXCEPTION 'Elige la ubicación de la actividad en el mapa antes de guardar.';
  END IF;

  IF TG_OP='UPDATE' AND (NEW.latitude IS DISTINCT FROM OLD.latitude OR NEW.longitude IS DISTINCT FROM OLD.longitude)
    AND NEW.activity_location IS NOT DISTINCT FROM OLD.activity_location THEN
    NEW.activity_location:=jsonb_build_object('source','map','municipality','');
  END IF;

  point:=public.normalize_activity_location(COALESCE(NULLIF(NEW.activity_location,'null'::jsonb),'{}'::jsonb)
    ||jsonb_build_object('latitude',NEW.latitude,'longitude',NEW.longitude,'label',NEW.location_address));
  NEW.activity_location:=point;
  NEW.latitude:=(point->>'latitude')::double precision;
  NEW.longitude:=(point->>'longitude')::double precision;
  RETURN NEW;
END;
$$;

COMMIT;
