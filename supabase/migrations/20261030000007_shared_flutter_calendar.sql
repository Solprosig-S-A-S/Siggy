BEGIN;

-- assigned_worker_id is the mobile/Auth identity. facilitador_id is the PILA/business record.
ALTER TABLE public.calendar_events ADD COLUMN IF NOT EXISTS facilitador_id uuid REFERENCES public.facilitadores(id);
ALTER TABLE public.calendar_events ADD COLUMN IF NOT EXISTS location_name text;
ALTER TABLE public.calendar_events ADD COLUMN IF NOT EXISTS location_notes text;
ALTER TABLE public.calendar_events ADD COLUMN IF NOT EXISTS arl_name text;
ALTER TABLE public.calendar_events ADD COLUMN IF NOT EXISTS is_recurring boolean NOT NULL DEFAULT false;
ALTER TABLE public.calendar_events ADD COLUMN IF NOT EXISTS recurrence_rule text;
ALTER TABLE public.calendar_events ADD COLUMN IF NOT EXISTS series_id text;
ALTER TABLE public.calendar_events ALTER COLUMN client_id DROP NOT NULL;
CREATE INDEX IF NOT EXISTS calendar_facilitador_idx ON public.calendar_events(facilitador_id);

CREATE TABLE IF NOT EXISTS public.profiles (
  id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  email text NOT NULL UNIQUE, full_name text NOT NULL,
  avatar_url text, phone_number text, role text NOT NULL DEFAULT 'worker',
  fcm_token text, is_online boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;

-- The compatibility profile never grants access; app_user_access is authoritative.
CREATE OR REPLACE FUNCTION public.sync_approved_mobile_profile() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
  INSERT INTO public.profiles(id,email,full_name)
    SELECT u.id,u.email,COALESCE(NULLIF(NEW.display_name,''),u.email)
    FROM auth.users u WHERE u.id=NEW.user_id AND u.email IS NOT NULL
    ON CONFLICT(id) DO UPDATE SET email=excluded.email,full_name=excluded.full_name,updated_at=now();
  RETURN NEW;
END;
$$;
CREATE TRIGGER sync_approved_mobile_profile AFTER INSERT OR UPDATE ON public.app_user_access
  FOR EACH ROW EXECUTE FUNCTION public.sync_approved_mobile_profile();
INSERT INTO public.profiles(id,email,full_name)
  SELECT u.id,u.email,COALESCE(NULLIF(a.display_name,''),u.email)
  FROM public.app_user_access a JOIN auth.users u ON u.id=a.user_id WHERE u.email IS NOT NULL
  ON CONFLICT(id) DO UPDATE SET email=excluded.email,full_name=excluded.full_name;

-- Remove legacy permissive mobile policies, including anonymous/demo access.
DO $$ DECLARE p record; BEGIN
  FOR p IN SELECT schemaname,tablename,policyname FROM pg_policies
    WHERE schemaname='public' AND tablename IN ('calendar_events','profiles','client_companies','event_inventory','event_reschedule_logs') LOOP
    EXECUTE format('DROP POLICY %I ON %I.%I',p.policyname,p.schemaname,p.tablename);
  END LOOP;
END $$;
REVOKE ALL ON public.profiles FROM anon,authenticated;
GRANT SELECT ON public.profiles TO authenticated;
CREATE POLICY mobile_profile_read ON public.profiles FOR SELECT TO authenticated
  USING (public.current_app_role() IS NOT NULL AND (id=auth.uid() OR public.current_app_role() IN ('gerencia_general','admin_operaciones','ludica_vivencial','tecnica_higiene')));
REVOKE ALL ON public.calendar_events,public.client_companies FROM anon;
GRANT SELECT,INSERT,UPDATE,DELETE ON public.calendar_events,public.client_companies TO authenticated;
CREATE POLICY companies_internal ON public.client_companies FOR ALL TO authenticated
  USING (public.current_app_role() IN ('gerencia_general','admin_operaciones','ludica_vivencial','tecnica_higiene'))
  WITH CHECK (public.current_app_role() IN ('gerencia_general','admin_operaciones','ludica_vivencial','tecnica_higiene'));
CREATE POLICY active_account_required ON public.calendar_events AS RESTRICTIVE FOR ALL TO authenticated
  USING (public.current_app_role() IS NOT NULL) WITH CHECK (public.current_app_role() IS NOT NULL);
CREATE POLICY active_account_required ON public.client_companies AS RESTRICTIVE FOR ALL TO authenticated
  USING (public.current_app_role() IS NOT NULL) WITH CHECK (public.current_app_role() IS NOT NULL);
CREATE POLICY inventory_read_authorized ON public.event_inventory FOR SELECT TO authenticated
  USING (EXISTS(SELECT 1 FROM public.calendar_events e WHERE e.id=event_id));
CREATE POLICY inventory_manage_operations ON public.event_inventory FOR ALL TO authenticated
  USING (public.is_admin_operaciones()) WITH CHECK (public.is_admin_operaciones());
CREATE POLICY movement_read_internal ON public.event_reschedule_logs FOR SELECT TO authenticated
  USING (public.current_app_role() IN ('gerencia_general','admin_operaciones','ludica_vivencial','tecnica_higiene'));
-- The calendar trigger writes the audit trail. Clients cannot forge successful movements.
REVOKE INSERT,UPDATE,DELETE ON public.event_reschedule_logs FROM authenticated;

-- Convert only provable business-record assignments; never guess an Auth account by name/email.
ALTER TABLE public.calendar_events DISABLE TRIGGER USER;
UPDATE public.calendar_events e SET facilitador_id=f.id,assigned_worker_id=f.user_id
  FROM public.facilitadores f WHERE e.assigned_worker_id=f.id AND e.facilitador_id IS NULL
    AND NOT EXISTS(SELECT 1 FROM auth.users u WHERE u.id=e.assigned_worker_id);
UPDATE public.calendar_events e SET facilitador_id=f.id FROM public.facilitadores f
  WHERE e.facilitador_id IS NULL AND e.assigned_worker_id=f.user_id;
UPDATE public.calendar_events e SET assigned_worker_name=f.nombre_completo
  FROM public.facilitadores f WHERE e.facilitador_id=f.id AND e.assigned_worker_name IS DISTINCT FROM f.nombre_completo;
UPDATE public.calendar_events e SET cotizacion_id=q.id
  FROM public.cotizaciones q WHERE e.consecutivo_siggy=q.codigo_consecutivo AND e.cotizacion_id IS DISTINCT FROM q.id;
ALTER TABLE public.calendar_events ENABLE TRIGGER USER;

CREATE OR REPLACE FUNCTION public.normalize_calendar_identity() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE ficha public.facilitadores;
BEGIN
  IF TG_OP='INSERT' AND auth.uid() IS NOT NULL THEN NEW.created_by:=auth.uid(); END IF;
  IF TG_OP='UPDATE' THEN
    NEW.created_by:=OLD.created_by;
    IF NEW.assigned_worker_id IS DISTINCT FROM OLD.assigned_worker_id AND NEW.facilitador_id IS NOT DISTINCT FROM OLD.facilitador_id THEN NEW.facilitador_id:=NULL; END IF;
  END IF;
  IF NEW.facilitador_id IS NOT NULL THEN
    SELECT * INTO ficha FROM public.facilitadores WHERE id=NEW.facilitador_id;
  ELSIF NEW.assigned_worker_id IS NOT NULL THEN
    SELECT * INTO ficha FROM public.facilitadores WHERE user_id=NEW.assigned_worker_id;
  END IF;
  IF ficha.id IS NOT NULL THEN
    NEW.facilitador_id:=ficha.id; NEW.assigned_worker_id:=ficha.user_id; NEW.assigned_worker_name:=ficha.nombre_completo;
  ELSIF NEW.facilitador_id IS NOT NULL THEN RAISE EXCEPTION 'La ficha de facilitador no existe.';
  END IF;
  IF NEW.assigned_worker_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM auth.users WHERE id=NEW.assigned_worker_id) THEN
    RAISE EXCEPTION 'La cuenta asignada no existe en Supabase Auth. Vincula una cuenta real a la ficha.';
  END IF;
  IF NEW.consecutivo_siggy IS NOT NULL THEN
    PERFORM pg_advisory_xact_lock(hashtextextended(NEW.consecutivo_siggy,1));
    SELECT id INTO NEW.cotizacion_id FROM public.cotizaciones WHERE codigo_consecutivo=NEW.consecutivo_siggy;
  END IF;
  IF TG_OP='INSERT' THEN NEW.location_name:=COALESCE(NULLIF(NEW.location_name,''),NEW.company_name_snapshot); END IF;
  NEW.updated_at:=now();
  RETURN NEW;
END;
$$;
CREATE TRIGGER aa_calendar_identity BEFORE INSERT OR UPDATE ON public.calendar_events
  FOR EACH ROW EXECUTE FUNCTION public.normalize_calendar_identity();

CREATE POLICY calendar_read_authorized ON public.calendar_events FOR SELECT TO authenticated USING (
  public.current_app_role() IN ('gerencia_general','admin_operaciones','ludica_vivencial','tecnica_higiene') OR
  (public.current_app_role()='facilitador_externo' AND (assigned_worker_id=auth.uid() OR auth.uid()=ANY(co_workers))));
CREATE POLICY calendar_insert_own_line ON public.calendar_events FOR INSERT TO authenticated WITH CHECK (public.app_can_schedule_category(category::text));
CREATE POLICY calendar_update_own_line ON public.calendar_events FOR UPDATE TO authenticated USING (public.app_can_schedule_category(category::text)) WITH CHECK (public.app_can_schedule_category(category::text));
CREATE POLICY calendar_delete_own_line ON public.calendar_events FOR DELETE TO authenticated USING (public.app_can_schedule_category(category::text));
CREATE POLICY calendar_worker_update ON public.calendar_events FOR UPDATE TO authenticated
  USING (public.current_app_role()='facilitador_externo' AND (assigned_worker_id=auth.uid() OR auth.uid()=ANY(co_workers)))
  WITH CHECK (public.current_app_role()='facilitador_externo' AND (assigned_worker_id=auth.uid() OR auth.uid()=ANY(co_workers)));

CREATE OR REPLACE FUNCTION public.guard_mobile_worker_changes() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
  IF public.current_app_role()='facilitador_externo' THEN
    IF TG_OP<>'UPDATE' OR NOT (OLD.assigned_worker_id=auth.uid() OR auth.uid()=ANY(OLD.co_workers)) THEN RAISE EXCEPTION 'Solo puedes actualizar tus actividades asignadas.'; END IF;
    IF (to_jsonb(NEW)-ARRAY['status','latitude','longitude','location_address','location_notes','activity_location','updated_at']) IS DISTINCT FROM
       (to_jsonb(OLD)-ARRAY['status','latitude','longitude','location_address','location_notes','activity_location','updated_at']) THEN
      RAISE EXCEPTION 'La fecha, asignación y propuesta solo pueden modificarse desde coordinación.';
    END IF;
    IF NEW.status IS DISTINCT FROM OLD.status AND NOT
      ((OLD.status IN ('scheduled','confirmed') AND NEW.status='in_progress') OR
       (OLD.status='in_progress' AND NEW.status='on_site') OR (OLD.status='on_site' AND NEW.status='completed')) THEN
      RAISE EXCEPTION 'El estado debe avanzar de programada a en ruta, en sitio y completada.';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER ab_calendar_worker_changes BEFORE INSERT OR UPDATE ON public.calendar_events
  FOR EACH ROW EXECUTE FUNCTION public.guard_mobile_worker_changes();

CREATE OR REPLACE FUNCTION public.guard_calendar_facilitator_compliance() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE support_id uuid;
BEGIN
  IF TG_OP='UPDATE' THEN
    IF NEW.status IS NOT DISTINCT FROM OLD.status AND NEW.facilitador_id IS NOT DISTINCT FROM OLD.facilitador_id
      AND NEW.start_time IS NOT DISTINCT FROM OLD.start_time AND NEW.end_time IS NOT DISTINCT FROM OLD.end_time THEN RETURN NEW; END IF;
  END IF;
  IF NEW.status IN ('pending','cancelled') THEN RETURN NEW; END IF;
  IF NEW.facilitador_id IS NULL OR NOT EXISTS(SELECT 1 FROM public.facilitadores WHERE id=NEW.facilitador_id AND activo) THEN RAISE EXCEPTION 'Asigna un facilitador activo antes de confirmar la actividad.'; END IF;
  SELECT id INTO support_id FROM public.validaciones_seguridad_social WHERE facilitador_id=NEW.facilitador_id
    AND periodo_mes_anio=to_char(now() AT TIME ZONE 'America/Bogota','YYYY-MM') AND verificado_por_operaciones
    AND NOT bloqueado_para_servicio AND COALESCE(trim(soporte_pago_url),'')<>'' FOR SHARE;
  IF support_id IS NULL THEN RAISE EXCEPTION 'El facilitador no tiene PILA vigente y verificada. Guarda la actividad como pendiente.'; END IF;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.check_ludica_calendar_availability() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE worker uuid;
BEGIN
  IF NEW.status='cancelled' THEN RETURN NEW; END IF;
  -- Sort locks so multi-worker assignments cannot take them in opposite order.
  FOR worker IN SELECT DISTINCT uid FROM unnest(array_append(COALESCE(NEW.co_workers,'{}'::uuid[]),NEW.assigned_worker_id)) uid WHERE uid IS NOT NULL ORDER BY uid LOOP
    PERFORM pg_advisory_xact_lock(hashtextextended(worker::text,0));
    IF EXISTS(SELECT 1 FROM public.calendar_events e WHERE e.id<>NEW.id AND e.status<>'cancelled'
      AND (e.assigned_worker_id=worker OR worker=ANY(e.co_workers)) AND e.start_time<NEW.end_time AND e.end_time>NEW.start_time) THEN RAISE EXCEPTION 'Un facilitador ya tiene una actividad en ese horario.'; END IF;
  END LOOP;
  IF NEW.facilitador_id IS NOT NULL THEN
    PERFORM pg_advisory_xact_lock(hashtextextended(NEW.facilitador_id::text,2));
    IF EXISTS(SELECT 1 FROM public.calendar_events e WHERE e.id<>NEW.id AND e.facilitador_id=NEW.facilitador_id AND e.status<>'cancelled'
      AND e.start_time<NEW.end_time AND e.end_time>NEW.start_time) THEN RAISE EXCEPTION 'El facilitador ya tiene una actividad en ese horario.'; END IF;
  END IF;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.get_mobile_calendar_users() RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
  SELECT COALESCE(jsonb_agg(jsonb_build_object('id',a.user_id,'email',u.email,'full_name',a.display_name,'role',a.role)),'[]'::jsonb)
  FROM public.app_user_access a JOIN auth.users u ON u.id=a.user_id
  WHERE a.active AND public.current_app_role() IS NOT NULL AND (a.user_id=auth.uid() OR public.current_app_role() IN ('gerencia_general','admin_operaciones','ludica_vivencial','tecnica_higiene'));
$$;
REVOKE ALL ON FUNCTION public.get_mobile_calendar_users() FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.get_mobile_calendar_users() TO authenticated;
REVOKE ALL ON FUNCTION public.sync_approved_mobile_profile(),public.normalize_calendar_identity(),public.guard_mobile_worker_changes() FROM PUBLIC,anon,authenticated;

-- Realtime delivers shared rows under the same RLS rules as a normal query.
DO $$ BEGIN
  IF EXISTS(SELECT 1 FROM pg_publication WHERE pubname='supabase_realtime') AND NOT EXISTS(
    SELECT 1 FROM pg_publication_tables WHERE pubname='supabase_realtime' AND schemaname='public' AND tablename='calendar_events') THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.calendar_events;
  END IF;
END $$;

CREATE OR REPLACE FUNCTION public.guard_calendar_coordinates() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE point jsonb; quote_line text;
BEGIN
  IF NEW.consecutivo_siggy IS NOT NULL THEN
    PERFORM pg_advisory_xact_lock(hashtextextended(NEW.consecutivo_siggy,1));
    SELECT linea_operativa::text INTO quote_line FROM public.cotizaciones WHERE codigo_consecutivo=NEW.consecutivo_siggy;
    IF quote_line IS NULL THEN RAISE EXCEPTION 'La cotización relacionada no existe.'; END IF;
    IF auth.role() IS DISTINCT FROM 'service_role' AND NOT public.app_can_use_line(quote_line) AND NOT (public.current_app_role()='facilitador_externo' AND (NEW.assigned_worker_id=auth.uid() OR auth.uid()=ANY(NEW.co_workers))) THEN RAISE EXCEPTION 'La actividad pertenece a otra línea de servicio.'; END IF;
    IF NEW.status<>'cancelled' AND EXISTS(SELECT 1 FROM public.calendar_events WHERE consecutivo_siggy=NEW.consecutivo_siggy AND id<>NEW.id AND status<>'cancelled') THEN RAISE EXCEPTION 'Esta propuesta ya tiene una actividad agendada. Modifica la actividad existente.'; END IF;
  END IF;
  IF NEW.latitude IS NULL OR NEW.longitude IS NULL THEN
    IF TG_OP='INSERT' AND NEW.status='cancelled' AND NEW.latitude IS NULL AND NEW.longitude IS NULL THEN NEW.activity_location:=NULL; RETURN NEW; END IF;
    IF TG_OP='UPDATE' AND NEW.status='cancelled' AND NEW.latitude IS NULL AND NEW.longitude IS NULL THEN NEW.activity_location:=NULL; RETURN NEW; END IF;
    RAISE EXCEPTION 'Elige la ubicación de la actividad en el mapa antes de guardar.';
  END IF;
  -- A legacy scalar-coordinate patch must not retain the previous municipality.
  IF TG_OP='UPDATE' AND (NEW.latitude IS DISTINCT FROM OLD.latitude OR NEW.longitude IS DISTINCT FROM OLD.longitude)
    AND NEW.activity_location IS NOT DISTINCT FROM OLD.activity_location THEN
    NEW.activity_location:=jsonb_build_object('source','map','municipality','');
  END IF;
  point:=public.normalize_activity_location(COALESCE(NULLIF(NEW.activity_location,'null'::jsonb),'{}'::jsonb)||jsonb_build_object('latitude',NEW.latitude,'longitude',NEW.longitude,'label',NEW.location_address));
  NEW.activity_location:=point;
  NEW.latitude:=(point->>'latitude')::double precision; NEW.longitude:=(point->>'longitude')::double precision;
  RETURN NEW;
END;
$$;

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
  INSERT INTO public.calendar_events (id,title,description,category,company_name_snapshot,facilitador_id,assigned_worker_id,assigned_worker_name,start_time,end_time,location_address,latitude,longitude,activity_location,status,consecutivo_siggy,is_locked_by_admin,change_reason,updated_by,co_workers)
    VALUES ((p_event->>'id')::uuid,p_event->>'title',p_event->>'description',(p_event->>'category')::public.activity_category,p_event->>'company_name_snapshot',NULLIF(p_event->>'facilitador_id','')::uuid,NULLIF(p_event->>'assigned_worker_id','')::uuid,p_event->>'assigned_worker_name',
      (p_event->>'start_time')::timestamptz,(p_event->>'end_time')::timestamptz,p_event->>'location_address',(p_event->>'latitude')::double precision,(p_event->>'longitude')::double precision,p_event->'activity_location',
      (p_event->>'status')::public.event_status,p_quote_code,true,p_event->>'change_reason',COALESCE(auth.jwt()->>'email',auth.uid()::text),ARRAY(SELECT jsonb_array_elements_text(COALESCE(p_event->'co_workers','[]'::jsonb)))::uuid[]) RETURNING id INTO event_id;
  UPDATE public.activity_scheduling_requests SET state='scheduled',scheduled_event_id=event_id,updated_at=now() WHERE id=request_id;
  RETURN event_id;
END;
$$;
REVOKE ALL ON FUNCTION public.schedule_ludica_activity(jsonb,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.schedule_ludica_activity(jsonb,text) TO authenticated;


COMMIT;
