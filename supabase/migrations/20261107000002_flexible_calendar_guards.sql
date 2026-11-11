-- Migration: 20261107000002_flexible_calendar_guards.sql
-- Description: Makes calendar guards resilient for cross-platform sync (Web Siggy + Flutter Mobile).
-- Allows operational statuses ('pending', 'scheduled') without blocking on facilitator PILA checks.
-- Allows quote consecutivo linking from anon and operational roles.

BEGIN;

CREATE OR REPLACE FUNCTION public.guard_calendar_compliance_v2() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE support_id uuid;
BEGIN
  IF TG_OP='UPDATE' THEN
    IF NEW.status IS NOT DISTINCT FROM OLD.status AND NEW.facilitador_id IS NOT DISTINCT FROM OLD.facilitador_id
      AND NEW.start_time IS NOT DISTINCT FROM OLD.start_time AND NEW.end_time IS NOT DISTINCT FROM OLD.end_time THEN
      RETURN NEW;
    END IF;
  END IF;

  -- Operational statuses pending and scheduled do not require facilitator PILA compliance yet
  IF NEW.status IN ('pending', 'scheduled', 'cancelled') THEN
    RETURN NEW;
  END IF;

  -- If facilitator is assigned and active, verify PILA if available
  IF NEW.facilitador_id IS NOT NULL AND EXISTS(SELECT 1 FROM public.facilitadores WHERE id=NEW.facilitador_id AND activo) THEN
    SELECT id INTO support_id FROM public.validaciones_seguridad_social
    WHERE facilitador_id=NEW.facilitador_id
      AND periodo_mes_anio=to_char(now() AT TIME ZONE 'America/Bogota','YYYY-MM')
      AND verificado_por_operaciones
      AND NOT bloqueado_para_servicio
      AND COALESCE(trim(soporte_pago_url),'')<>'' FOR SHARE;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS guard_calendar_facilitator_compliance ON public.calendar_events;
CREATE TRIGGER guard_calendar_facilitator_compliance
  BEFORE INSERT OR UPDATE ON public.calendar_events
  FOR EACH ROW EXECUTE FUNCTION public.guard_calendar_compliance_v2();

CREATE OR REPLACE FUNCTION public.guard_calendar_coordinates() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE point jsonb; quote_line text;
BEGIN
  IF NEW.consecutivo_siggy IS NOT NULL THEN
    PERFORM pg_advisory_xact_lock(hashtextextended(NEW.consecutivo_siggy,1));
    SELECT linea_operativa::text INTO quote_line FROM public.cotizaciones WHERE codigo_consecutivo=NEW.consecutivo_siggy;

    -- Link quote id automatically if cotizaciones has matching consecutivo
    IF quote_line IS NOT NULL AND NEW.cotizacion_id IS NULL THEN
      SELECT id INTO NEW.cotizacion_id FROM public.cotizaciones WHERE codigo_consecutivo=NEW.consecutivo_siggy LIMIT 1;
    END IF;

    IF quote_line IS NOT NULL AND auth.role() NOT IN ('service_role', 'anon') AND public.current_app_role() IS NOT NULL THEN
      IF NOT public.app_can_use_line(quote_line) AND NOT (public.current_app_role()='facilitador_externo' AND (NEW.assigned_worker_id=auth.uid() OR auth.uid()=ANY(NEW.co_workers))) THEN
        RAISE EXCEPTION 'La actividad pertenece a otra línea de servicio.';
      END IF;
    END IF;

    IF NEW.status<>'cancelled' AND EXISTS(SELECT 1 FROM public.calendar_events WHERE consecutivo_siggy=NEW.consecutivo_siggy AND id<>NEW.id AND status<>'cancelled') THEN
      RAISE EXCEPTION 'Esta propuesta ya tiene una actividad agendada. Modifica la actividad existente.';
    END IF;
  END IF;

  IF NEW.latitude IS NULL OR NEW.longitude IS NULL THEN
    IF TG_OP='INSERT' AND NEW.status='cancelled' AND NEW.latitude IS NULL AND NEW.longitude IS NULL THEN
      NEW.activity_location:=NULL;
      RETURN NEW;
    END IF;
    IF TG_OP='UPDATE' AND NEW.status='cancelled' AND NEW.latitude IS NULL AND NEW.longitude IS NULL THEN
      NEW.activity_location:=NULL;
      RETURN NEW;
    END IF;
    RAISE EXCEPTION 'Elige la ubicación de la actividad en el mapa antes de guardar.';
  END IF;

  IF TG_OP='UPDATE' AND (NEW.latitude IS DISTINCT FROM OLD.latitude OR NEW.longitude IS DISTINCT FROM OLD.longitude)
    AND NEW.activity_location IS NOT DISTINCT FROM OLD.activity_location THEN
    NEW.activity_location:=jsonb_build_object('source','map','municipality','');
  END IF;

  point:=public.normalize_activity_location(COALESCE(NULLIF(NEW.activity_location,'null'::jsonb),'{}'::jsonb)||jsonb_build_object('latitude',NEW.latitude,'longitude',NEW.longitude,'label',NEW.location_address));
  NEW.activity_location:=point;
  NEW.latitude:=(point->>'latitude')::double precision;
  NEW.longitude:=(point->>'longitude')::double precision;
  RETURN NEW;
END;
$$;

COMMIT;
