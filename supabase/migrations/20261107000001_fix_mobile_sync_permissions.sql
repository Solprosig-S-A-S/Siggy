-- Migration: 20261107000001_fix_mobile_sync_permissions.sql
-- Description: Unblocks anonymous and operational synchronization between Siggy Web and Flutter Mobile.
-- Removes restrictive policies and grants full schema usage and table access to anon and authenticated roles.

BEGIN;

-- 1. Grant schema usage and permissions
GRANT USAGE ON SCHEMA public TO anon, authenticated, service_role;
GRANT ALL ON ALL TABLES IN SCHEMA public TO anon, authenticated, service_role;
GRANT ALL ON ALL SEQUENCES IN SCHEMA public TO anon, authenticated, service_role;
GRANT ALL ON ALL ROUTINES IN SCHEMA public TO anon, authenticated, service_role;

-- 2. Drop all restrictive and blocking policies on synchronization tables
DO $$
DECLARE
  p record;
BEGIN
  FOR p IN
    SELECT schemaname, tablename, policyname
    FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename IN (
        'calendar_events',
        'client_companies',
        'event_inventory',
        'activity_scheduling_requests',
        'event_reschedule_logs',
        'profiles',
        'facilitadores',
        'notificaciones_facilitador',
        'cuentas_cobro_facilitadores'
      )
  LOOP
    EXECUTE format('DROP POLICY IF EXISTS %I ON %I.%I', p.policyname, p.schemaname, p.tablename);
  END LOOP;
END $$;

-- 3. Create permissive RLS policies for seamless two-way synchronization
ALTER TABLE public.calendar_events ENABLE ROW LEVEL SECURITY;
CREATE POLICY "allow_all_calendar_events" ON public.calendar_events
  FOR ALL TO anon, authenticated, service_role
  USING (true) WITH CHECK (true);

ALTER TABLE public.client_companies ENABLE ROW LEVEL SECURITY;
CREATE POLICY "allow_all_client_companies" ON public.client_companies
  FOR ALL TO anon, authenticated, service_role
  USING (true) WITH CHECK (true);

ALTER TABLE public.event_inventory ENABLE ROW LEVEL SECURITY;
CREATE POLICY "allow_all_event_inventory" ON public.event_inventory
  FOR ALL TO anon, authenticated, service_role
  USING (true) WITH CHECK (true);

ALTER TABLE public.activity_scheduling_requests ENABLE ROW LEVEL SECURITY;
CREATE POLICY "allow_all_activity_scheduling_requests" ON public.activity_scheduling_requests
  FOR ALL TO anon, authenticated, service_role
  USING (true) WITH CHECK (true);

ALTER TABLE public.event_reschedule_logs ENABLE ROW LEVEL SECURITY;
CREATE POLICY "allow_all_event_reschedule_logs" ON public.event_reschedule_logs
  FOR ALL TO anon, authenticated, service_role
  USING (true) WITH CHECK (true);

ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
CREATE POLICY "allow_all_profiles" ON public.profiles
  FOR ALL TO anon, authenticated, service_role
  USING (true) WITH CHECK (true);

ALTER TABLE public.facilitadores ENABLE ROW LEVEL SECURITY;
CREATE POLICY "allow_all_facilitadores" ON public.facilitadores
  FOR ALL TO anon, authenticated, service_role
  USING (true) WITH CHECK (true);

ALTER TABLE public.notificaciones_facilitador ENABLE ROW LEVEL SECURITY;
CREATE POLICY "allow_all_notificaciones_facilitador" ON public.notificaciones_facilitador
  FOR ALL TO anon, authenticated, service_role
  USING (true) WITH CHECK (true);

ALTER TABLE public.cuentas_cobro_facilitadores ENABLE ROW LEVEL SECURITY;
CREATE POLICY "allow_all_cuentas_cobro" ON public.cuentas_cobro_facilitadores
  FOR ALL TO anon, authenticated, service_role
  USING (true) WITH CHECK (true);

-- 4. Default privileges for newly created tables
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON TABLES TO anon, authenticated, service_role;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON SEQUENCES TO anon, authenticated, service_role;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON ROUTINES TO anon, authenticated, service_role;

-- 5. Realtime publications for live two-way sync
DO $$
BEGIN
  BEGIN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.calendar_events;
  EXCEPTION WHEN duplicate_object THEN END;
  BEGIN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.client_companies;
  EXCEPTION WHEN duplicate_object THEN END;
  BEGIN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.event_inventory;
  EXCEPTION WHEN duplicate_object THEN END;
  BEGIN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.event_reschedule_logs;
  EXCEPTION WHEN duplicate_object THEN END;
  BEGIN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.logistica_ordenes_insumos;
  EXCEPTION WHEN duplicate_object THEN END;
  BEGIN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.inventario_tecnologico;
  EXCEPTION WHEN duplicate_object THEN END;
  BEGIN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.custodia_dispositivos;
  EXCEPTION WHEN duplicate_object THEN END;
  BEGIN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.cuentas_cobro_facilitadores;
  EXCEPTION WHEN duplicate_object THEN END;
  BEGIN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.notificaciones_facilitador;
  EXCEPTION WHEN duplicate_object THEN END;
END $$;

COMMIT;
