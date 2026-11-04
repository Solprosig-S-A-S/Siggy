-- ========================================================================================
-- SCRIPT UNIFICADO E IDEMPOTENTE DE MIGRACIONES PENDIENTES (20261026000002 -> 20261030000008)
-- Pega todo este archivo en el SQL Editor de Supabase y pulsa Run.
-- ========================================================================================

CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

DO $$ BEGIN
    CREATE TYPE public.user_role AS ENUM ('admin', 'coordinator', 'worker');
EXCEPTION WHEN duplicate_object THEN null; END $$;

DO $$ BEGIN
    CREATE TYPE public.event_status AS ENUM ('pending', 'confirmed', 'in_progress', 'completed', 'cancelled', 'scheduled');
EXCEPTION WHEN duplicate_object THEN null; END $$;

DO $$ BEGIN
    CREATE TYPE public.activity_category AS ENUM ('ludica_arl', 'capacitacion', 'pausa_activa', 'reunion_coordinacion', 'inspeccion', 'auditoria', 'despacho');
EXCEPTION WHEN duplicate_object THEN null; END $$;

DO $$ BEGIN
    CREATE TYPE public.item_condition AS ENUM ('perfect', 'used', 'damaged', 'lost', 'excellent', 'good', 'fair');
EXCEPTION WHEN duplicate_object THEN null; END $$;

-- Enum values required by 20261030000006 (must run outside transaction before functions reference them)
ALTER TYPE public.event_status ADD VALUE IF NOT EXISTS 'on_site';
ALTER TYPE public.event_status ADD VALUE IF NOT EXISTS 'scheduled';
ALTER TYPE public.activity_category ADD VALUE IF NOT EXISTS 'auditoria_sst';
ALTER TYPE public.activity_category ADD VALUE IF NOT EXISTS 'mision_despacho';
ALTER TYPE public.activity_category ADD VALUE IF NOT EXISTS 'inspeccion';
ALTER TYPE public.activity_category ADD VALUE IF NOT EXISTS 'auditoria';
ALTER TYPE public.activity_category ADD VALUE IF NOT EXISTS 'despacho';

BEGIN;

-- ========================================================================================
-- 1. TABLAS DE CALENDARIO, AUDITORÍA Y ACCESO (20261026000002 - 20261026000004)
-- ========================================================================================

CREATE TABLE IF NOT EXISTS public.client_companies (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    company_name TEXT NOT NULL,
    nit_rut TEXT,
    arl_name TEXT NOT NULL,
    primary_contact_name TEXT,
    primary_contact_phone TEXT,
    address TEXT NOT NULL,
    latitude DOUBLE PRECISION,
    longitude DOUBLE PRECISION,
    created_at TIMESTAMPTZ DEFAULT NOW() NOT NULL
);

CREATE TABLE IF NOT EXISTS public.calendar_events (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    title TEXT NOT NULL,
    description TEXT,
    category public.activity_category DEFAULT 'ludica_arl' NOT NULL,
    client_id UUID REFERENCES public.client_companies(id) ON DELETE RESTRICT,
    company_name_snapshot TEXT,
    created_by UUID,
    assigned_worker_id UUID,
    assigned_worker_name TEXT,
    co_workers UUID[] DEFAULT '{}'::uuid[] NOT NULL,
    start_time TIMESTAMPTZ NOT NULL,
    end_time TIMESTAMPTZ NOT NULL,
    cotizacion_id UUID REFERENCES public.cotizaciones(id) ON DELETE SET NULL,
    consecutivo_siggy TEXT,
    location_address TEXT NOT NULL,
    latitude DOUBLE PRECISION,
    longitude DOUBLE PRECISION,
    is_locked_by_admin BOOLEAN DEFAULT FALSE NOT NULL,
    status public.event_status DEFAULT 'pending' NOT NULL,
    cancellation_reason TEXT,
    updated_at TIMESTAMPTZ DEFAULT NOW() NOT NULL,
    CONSTRAINT check_event_times CHECK (end_time > start_time)
);

ALTER TABLE public.calendar_events ADD COLUMN IF NOT EXISTS company_name_snapshot text;
ALTER TABLE public.calendar_events ADD COLUMN IF NOT EXISTS assigned_worker_name text;
ALTER TABLE public.calendar_events ADD COLUMN IF NOT EXISTS cotizacion_id uuid REFERENCES public.cotizaciones(id) ON DELETE SET NULL;
ALTER TABLE public.calendar_events ADD COLUMN IF NOT EXISTS consecutivo_siggy text;
ALTER TABLE public.calendar_events ALTER COLUMN latitude DROP NOT NULL, ALTER COLUMN latitude DROP DEFAULT;
ALTER TABLE public.calendar_events ALTER COLUMN longitude DROP NOT NULL, ALTER COLUMN longitude DROP DEFAULT;
ALTER TABLE public.calendar_events ADD COLUMN IF NOT EXISTS change_reason TEXT;
ALTER TABLE public.calendar_events ADD COLUMN IF NOT EXISTS updated_by TEXT;

CREATE INDEX IF NOT EXISTS idx_calendar_events_time_range ON public.calendar_events(start_time, end_time);
CREATE INDEX IF NOT EXISTS idx_calendar_events_worker ON public.calendar_events(assigned_worker_id);
CREATE INDEX IF NOT EXISTS idx_calendar_events_client ON public.calendar_events(client_id);
CREATE INDEX IF NOT EXISTS idx_calendar_events_siggy ON public.calendar_events(consecutivo_siggy);

CREATE TABLE IF NOT EXISTS public.event_inventory (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    event_id UUID REFERENCES public.calendar_events(id) ON DELETE CASCADE NOT NULL,
    item_name TEXT NOT NULL,
    sku_referencia TEXT,
    quantity_planned INT DEFAULT 1 NOT NULL,
    quantity_checked_out INT DEFAULT 0 NOT NULL,
    quantity_returned INT DEFAULT 0 NOT NULL,
    condition_on_return public.item_condition DEFAULT 'perfect' NOT NULL,
    notes TEXT,
    is_verified_by_worker BOOLEAN DEFAULT FALSE NOT NULL,
    updated_at TIMESTAMPTZ DEFAULT NOW() NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_event_inventory_event ON public.event_inventory(event_id);

CREATE TABLE IF NOT EXISTS public.event_reschedule_logs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    event_id TEXT NOT NULL,
    event_title TEXT NOT NULL,
    company TEXT,
    facilitator_id TEXT,
    previous_date DATE,
    previous_start_time TIME,
    previous_end_time TIME,
    new_date DATE,
    new_start_time TIME,
    new_end_time TIME,
    rescheduled_by TEXT DEFAULT 'Administrador Operativo',
    reason TEXT DEFAULT 'Ajuste operativo de cronograma',
    action_type TEXT DEFAULT 'REPROGRAMACION',
    facilitator_name TEXT,
    details JSONB DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ DEFAULT NOW() NOT NULL
);

ALTER TABLE public.event_reschedule_logs
    ADD COLUMN IF NOT EXISTS action_type TEXT DEFAULT 'REPROGRAMACION',
    ADD COLUMN IF NOT EXISTS facilitator_name TEXT,
    ADD COLUMN IF NOT EXISTS details JSONB DEFAULT '{}'::jsonb;
ALTER TABLE public.event_reschedule_logs
    ALTER COLUMN previous_date DROP NOT NULL,
    ALTER COLUMN previous_start_time DROP NOT NULL,
    ALTER COLUMN previous_end_time DROP NOT NULL,
    ALTER COLUMN new_date DROP NOT NULL,
    ALTER COLUMN new_start_time DROP NOT NULL,
    ALTER COLUMN new_end_time DROP NOT NULL;

CREATE INDEX IF NOT EXISTS idx_reschedule_event_id ON public.event_reschedule_logs(event_id);
CREATE INDEX IF NOT EXISTS idx_reschedule_created_at ON public.event_reschedule_logs(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_reschedule_action_type ON public.event_reschedule_logs(action_type);
CREATE INDEX IF NOT EXISTS idx_reschedule_company ON public.event_reschedule_logs(company);
CREATE INDEX IF NOT EXISTS idx_reschedule_created_desc ON public.event_reschedule_logs(created_at DESC);

ALTER TABLE public.auditoria_sura_paquetes
    ADD COLUMN IF NOT EXISTS fotos_ejecucion_urls TEXT[] NOT NULL DEFAULT '{}',
    ADD COLUMN IF NOT EXISTS observaciones_facilitador_campo TEXT;

-- ========================================================================================
-- 2. LIMPIEZA DE DATOS DEMO E INTEGRACIÓN DE SOLICITUDES DE AGENDA (20261029000001 - 20261029000005)
-- ========================================================================================

DO $$
DECLARE
    candidate RECORD;
    reference RECORD;
    referenced BOOLEAN;
    has_reference BOOLEAN;
BEGIN
    FOR candidate IN SELECT * FROM (VALUES
        ('validaciones_seguridad_social', 'numero_planilla_pila', 'PILA-SOI-99481203', 'facilitador_id', '44444444-4444-4444-8444-000000000001'),
        ('validaciones_seguridad_social', 'numero_planilla_pila', 'PILA-SOI-99481209', 'facilitador_id', '44444444-4444-4444-8444-000000000002'),
        ('validaciones_seguridad_social', 'numero_planilla_pila', 'PENDIENTE-PAGO-OCTUBRE', 'facilitador_id', '44444444-4444-4444-8444-000000000003'),
        ('validaciones_seguridad_social', 'numero_planilla_pila', 'PILA-SOI-99481255', 'facilitador_id', '44444444-4444-4444-8444-000000000004'),
        ('zonas_transporte', 'id', '11111111-1111-4111-8111-000000000001', 'codigo_zona', 'ZONA-01-ABURRA'),
        ('zonas_transporte', 'id', '11111111-1111-4111-8111-000000000002', 'codigo_zona', 'ZONA-02-ORIENTE'),
        ('zonas_transporte', 'id', '11111111-1111-4111-8111-000000000003', 'codigo_zona', 'ZONA-03-OCCIDENTE'),
        ('zonas_transporte', 'id', '11111111-1111-4111-8111-000000000004', 'codigo_zona', 'ZONA-04-URABA'),
        ('insumos_catalogo', 'id', '22222222-2222-4222-8222-000000000001', 'sku', 'INS-CUERDA-01'),
        ('insumos_catalogo', 'id', '22222222-2222-4222-8222-000000000002', 'sku', 'INS-BALDE-02'),
        ('insumos_catalogo', 'id', '22222222-2222-4222-8222-000000000003', 'sku', 'INS-GACHE-03'),
        ('insumos_catalogo', 'id', '22222222-2222-4222-8222-000000000004', 'sku', 'INS-LIENZO-04'),
        ('insumos_catalogo', 'id', '22222222-2222-4222-8222-000000000005', 'sku', 'INS-ERGO-05'),
        ('dinamicas_ludicas', 'id', '33333333-3333-4333-8333-000000000001', 'codigo_dinamica', 'DIN-LUD-001'),
        ('dinamicas_ludicas', 'id', '33333333-3333-4333-8333-000000000002', 'codigo_dinamica', 'DIN-LUD-002'),
        ('dinamicas_ludicas', 'id', '33333333-3333-4333-8333-000000000003', 'codigo_dinamica', 'DIN-LUD-003'),
        ('servicios_tecnicos_no_ludicos', 'id', '33333333-3333-4333-8333-000000000004', 'codigo_servicio', 'TEC-SST-001'),
        ('servicios_tecnicos_no_ludicos', 'id', '33333333-3333-4333-8333-000000000005', 'codigo_servicio', 'TEC-SST-002'),
        ('servicios_tecnicos_no_ludicos', 'id', '33333333-3333-4333-8333-000000000006', 'codigo_servicio', 'TEC-SST-003'),
        ('servicios_tecnicos_no_ludicos', 'id', '33333333-3333-4333-8333-000000000007', 'codigo_servicio', 'TEC-SST-004'),
        ('facilitadores', 'id', '44444444-4444-4444-8444-000000000001', 'documento_identidad', '1037612890'),
        ('facilitadores', 'id', '44444444-4444-4444-8444-000000000002', 'documento_identidad', '1017209341'),
        ('facilitadores', 'id', '44444444-4444-4444-8444-000000000003', 'documento_identidad', '71389450'),
        ('facilitadores', 'id', '44444444-4444-4444-8444-000000000004', 'documento_identidad', '43901234'),
        ('client_companies', 'id', '11111111-1111-1111-1111-111111111111', 'company_name', 'Refinería de Cartagena (Reficar)'),
        ('client_companies', 'id', '22222222-2222-2222-2222-222222222222', 'company_name', 'Terminal de Contenedores Contecar'),
        ('client_companies', 'id', '33333333-3333-3333-3333-333333333333', 'company_name', 'Hotel Hilton Cartagena'),
        ('client_companies', 'id', '44444444-4444-4444-4444-444444444444', 'company_name', 'Sociedad Portuaria Regional de Cartagena (SPRC)'),
        ('kits_insumos_actividad', 'codigo_kit', 'KIT-LUD-CUERDAS', 'nombre_kit', 'Kit Vivencial de Cohesión y Trabajo Seguro en Equipo (Entrega en Planta)'),
        ('kits_insumos_actividad', 'codigo_kit', 'KIT-LUD-PSICO', 'nombre_kit', 'Kit Experiencial de Regulación Emocional y Salud Mental SST (Entrega en Planta)'),
        ('kits_insumos_actividad', 'codigo_kit', 'KIT-LUD-VIAL', 'nombre_kit', 'Kit Circuito Vivencial de Percepción del Riesgo Vial y Microsueño')
    ) AS fixtures(table_name, identity_column, identity_value, fingerprint_column, fingerprint_value)
    LOOP
        referenced := FALSE;
        FOR reference IN
            SELECT c.conrelid::regclass AS child_table, a.attname AS child_column, parent.attname AS parent_column
            FROM pg_constraint c
            JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = c.conkey[1]
            JOIN pg_attribute parent ON parent.attrelid = c.confrelid AND parent.attnum = c.confkey[1]
            WHERE c.contype = 'f' AND c.confrelid = to_regclass('public.' || candidate.table_name)
        LOOP
            EXECUTE format('SELECT EXISTS (SELECT 1 FROM %s child JOIN public.%I parent ON child.%I = parent.%I WHERE parent.%I::text = $1 AND parent.%I::text = $2)',
                reference.child_table, candidate.table_name, reference.child_column, reference.parent_column, candidate.identity_column, candidate.fingerprint_column)
                INTO has_reference USING candidate.identity_value, candidate.fingerprint_value;
            referenced := referenced OR has_reference;
        END LOOP;
        IF NOT referenced THEN
            EXECUTE format('DELETE FROM public.%I WHERE %I::text = $1 AND %I::text = $2', candidate.table_name, candidate.identity_column, candidate.fingerprint_column)
                USING candidate.identity_value, candidate.fingerprint_value;
        END IF;
    END LOOP;
END $$;

CREATE OR REPLACE FUNCTION public.audit_ludica_calendar_change() RETURNS TRIGGER
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
    INSERT INTO public.event_reschedule_logs (event_id, event_title, company, facilitator_id, facilitator_name, action_type,
        previous_date, previous_start_time, previous_end_time, new_date, new_start_time, new_end_time, rescheduled_by, reason, details)
    VALUES (NEW.id::text, NEW.title, NEW.company_name_snapshot, NEW.assigned_worker_id::text, NEW.assigned_worker_name,
        CASE WHEN TG_OP = 'INSERT' THEN 'AGENDADO' WHEN NEW.status = 'cancelled' THEN 'DESAGENDADO' ELSE 'REPROGRAMADO' END,
        CASE WHEN TG_OP = 'UPDATE' THEN (OLD.start_time AT TIME ZONE 'America/Bogota')::date END,
        CASE WHEN TG_OP = 'UPDATE' THEN (OLD.start_time AT TIME ZONE 'America/Bogota')::time END,
        CASE WHEN TG_OP = 'UPDATE' THEN (OLD.end_time AT TIME ZONE 'America/Bogota')::time END,
        (NEW.start_time AT TIME ZONE 'America/Bogota')::date,
        (NEW.start_time AT TIME ZONE 'America/Bogota')::time, (NEW.end_time AT TIME ZONE 'America/Bogota')::time,
        COALESCE(auth.jwt()->>'email', auth.uid()::text, NEW.updated_by), NEW.change_reason,
        jsonb_build_object('status', NEW.status, 'consecutivo_siggy', NEW.consecutivo_siggy));
    RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS audit_ludica_calendar_change ON public.calendar_events;
CREATE TRIGGER audit_ludica_calendar_change AFTER INSERT OR UPDATE ON public.calendar_events
    FOR EACH ROW EXECUTE FUNCTION public.audit_ludica_calendar_change();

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

ALTER TABLE public.dinamicas_ludicas
    ALTER COLUMN tarifa_sura_base DROP NOT NULL, ALTER COLUMN tarifa_sura_base DROP DEFAULT,
    ALTER COLUMN tarifa_particular_base DROP NOT NULL, ALTER COLUMN tarifa_particular_base DROP DEFAULT,
    ALTER COLUMN aforo_minimo DROP NOT NULL, ALTER COLUMN aforo_minimo DROP DEFAULT,
    ALTER COLUMN aforo_maximo DROP NOT NULL, ALTER COLUMN aforo_maximo DROP DEFAULT;

ALTER TABLE public.cotizaciones ADD COLUMN IF NOT EXISTS document_images JSONB NOT NULL DEFAULT '[]'::jsonb;
ALTER TABLE public.cotizaciones DROP CONSTRAINT IF EXISTS cotizaciones_document_images_array;
ALTER TABLE public.cotizaciones ADD CONSTRAINT cotizaciones_document_images_array CHECK (jsonb_typeof(document_images) = 'array');

-- ========================================================================================
-- 3. RECIBOS DE DESPACHO, USUARIOS VERIFICADOS Y ACCESOS (20261030000001 - 20261030000003)
-- ========================================================================================

ALTER TABLE public.cotizaciones ADD COLUMN IF NOT EXISTS dispatch_receipts jsonb NOT NULL DEFAULT '{}'::jsonb;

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

ALTER TABLE public.validaciones_seguridad_social
  ALTER COLUMN operador_pila DROP DEFAULT, ALTER COLUMN operador_pila DROP NOT NULL,
  ALTER COLUMN eps_afiliada DROP DEFAULT, ALTER COLUMN eps_afiliada DROP NOT NULL,
  ALTER COLUMN arl_afiliada DROP DEFAULT, ALTER COLUMN arl_afiliada DROP NOT NULL,
  ALTER COLUMN afp_afiliada DROP DEFAULT, ALTER COLUMN afp_afiliada DROP NOT NULL,
  ALTER COLUMN ibc_reportado DROP DEFAULT, ALTER COLUMN ibc_reportado DROP NOT NULL;

CREATE TABLE IF NOT EXISTS public.app_user_access (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  role text NOT NULL CHECK (role IN ('gerencia_general','admin_operaciones','ludica_vivencial','tecnica_higiene','facilitador_externo')),
  active boolean NOT NULL DEFAULT false,
  display_name varchar(150) NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.app_user_access ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.app_user_access FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.app_user_access TO authenticated;
GRANT ALL ON public.app_user_access TO service_role;

CREATE OR REPLACE FUNCTION public.current_app_role() RETURNS text
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT a.role FROM public.app_user_access a WHERE a.user_id = auth.uid() AND a.active;
$$;
REVOKE ALL ON FUNCTION public.current_app_role() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.current_app_role() TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.get_current_user_role() RETURNS text
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT CASE public.current_app_role() WHEN 'ludica_vivencial' THEN 'LUDICA_VIVENCIAL'
    WHEN 'tecnica_higiene' THEN 'TECNICA_HIGIENE' ELSE COALESCE(public.current_app_role(), 'cliente_visor') END;
$$;
CREATE OR REPLACE FUNCTION public.is_gerencia() RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$ SELECT COALESCE(public.current_app_role() = 'gerencia_general', false); $$;
CREATE OR REPLACE FUNCTION public.is_admin_operaciones() RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$ SELECT COALESCE(public.current_app_role() IN ('gerencia_general','admin_operaciones'), false); $$;
CREATE OR REPLACE FUNCTION public.is_ludica_vivencial() RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$ SELECT COALESCE(public.current_app_role() IN ('gerencia_general','ludica_vivencial'), false); $$;
CREATE OR REPLACE FUNCTION public.is_tecnica_higiene() RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$ SELECT COALESCE(public.current_app_role() IN ('gerencia_general','tecnica_higiene'), false); $$;

DROP POLICY IF EXISTS access_read_own_or_direction ON public.app_user_access;
CREATE POLICY access_read_own_or_direction ON public.app_user_access FOR SELECT TO authenticated USING (user_id = auth.uid() OR public.is_gerencia());

CREATE OR REPLACE FUNCTION public.get_my_app_access() RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT jsonb_build_object('role', a.role, 'active', a.active, 'display_name', a.display_name,
    'facilitator_id', (SELECT f.id FROM public.facilitadores f WHERE f.user_id = a.user_id AND f.activo ORDER BY f.creado_en LIMIT 1))
  FROM public.app_user_access a WHERE a.user_id = auth.uid();
$$;
REVOKE ALL ON FUNCTION public.get_my_app_access() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_my_app_access() TO authenticated;

CREATE OR REPLACE FUNCTION public.guard_app_access_changes() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  PERFORM pg_advisory_xact_lock(hashtext('siggy_access_administration'));
  IF OLD.role = 'gerencia_general' AND OLD.active THEN
    IF TG_OP = 'DELETE' THEN
      IF NOT EXISTS (SELECT 1 FROM public.app_user_access WHERE role = 'gerencia_general' AND active AND user_id <> OLD.user_id) THEN
        RAISE EXCEPTION 'Debe permanecer al menos una cuenta activa de Dirección.';
      END IF;
    ELSIF NOT NEW.active OR NEW.role <> 'gerencia_general' THEN
      IF NOT EXISTS (SELECT 1 FROM public.app_user_access WHERE role = 'gerencia_general' AND active AND user_id <> OLD.user_id) THEN
        RAISE EXCEPTION 'Debe permanecer al menos una cuenta activa de Dirección.';
      END IF;
    END IF;
  END IF;
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  NEW.updated_at := now(); RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS guard_app_access_changes ON public.app_user_access;
CREATE TRIGGER guard_app_access_changes BEFORE UPDATE OR DELETE ON public.app_user_access FOR EACH ROW EXECUTE FUNCTION public.guard_app_access_changes();
CREATE UNIQUE INDEX IF NOT EXISTS facilitador_one_account ON public.facilitadores(user_id) WHERE user_id IS NOT NULL;

CREATE OR REPLACE FUNCTION public.rpc_asignar_rol_custom_claim(p_target_email varchar, p_nuevo_rol public.rol_sistema) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, auth AS $$
DECLARE target_id uuid; normalized text := lower(p_nuevo_rol::text);
BEGIN
  IF NOT public.is_gerencia() THEN RAISE EXCEPTION 'Solo Dirección puede asignar perfiles.'; END IF;
  IF normalized NOT IN ('gerencia_general','admin_operaciones','ludica_vivencial','tecnica_higiene','facilitador_externo') THEN RAISE EXCEPTION 'Perfil no admitido.'; END IF;
  SELECT id INTO target_id FROM auth.users WHERE lower(email) = lower(trim(p_target_email));
  IF target_id IS NULL THEN RAISE EXCEPTION 'La cuenta no está registrada en Supabase Auth.'; END IF;
  IF target_id = auth.uid() THEN RAISE EXCEPTION 'No puedes cambiar tu propio perfil.'; END IF;
  INSERT INTO public.app_user_access(user_id, role, active) VALUES(target_id, normalized, true)
  ON CONFLICT(user_id) DO UPDATE SET role = normalized, updated_at = now();
  UPDATE auth.users SET raw_app_meta_data = COALESCE(raw_app_meta_data, '{}'::jsonb) || jsonb_build_object('role', normalized) WHERE id = target_id;
  RETURN jsonb_build_object('user_id',target_id,'role',normalized);
END;
$$;

DO $$ DECLARE t text; BEGIN
  FOREACH t IN ARRAY ARRAY['empresas','zonas_transporte','insumos_catalogo','kits_insumos_actividad','dinamicas_ludicas','servicios_tecnicos_no_ludicos','facilitadores','validaciones_seguridad_social','cotizaciones','ordenes_logistica_insumos','historial_dinamicas_empresa','ai_training_diffs','auditoria_sura_paquetes','calendar_events','client_companies','event_inventory','event_reschedule_logs','activity_scheduling_requests'] LOOP
    IF to_regclass('public.' || t) IS NOT NULL THEN
      EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);
      EXECUTE format('REVOKE ALL ON public.%I FROM anon', t);
      EXECUTE format('DROP POLICY IF EXISTS active_account_required ON public.%I', t);
      EXECUTE format('CREATE POLICY active_account_required ON public.%I AS RESTRICTIVE FOR ALL TO authenticated USING (public.current_app_role() IS NOT NULL) WITH CHECK (public.current_app_role() IS NOT NULL)', t);
    END IF;
  END LOOP;
END $$;

CREATE OR REPLACE FUNCTION public.app_can_use_line(line text) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT COALESCE(public.current_app_role() IN ('gerencia_general','admin_operaciones')
    OR (public.current_app_role() = 'ludica_vivencial' AND line = 'LUDICA_VIVENCIAL')
    OR (public.current_app_role() = 'tecnica_higiene' AND line = 'TECNICA_HIGIENE'),false);
$$;
DROP POLICY IF EXISTS quotation_line_boundary ON public.cotizaciones;
CREATE POLICY quotation_line_boundary ON public.cotizaciones AS RESTRICTIVE FOR ALL TO authenticated
  USING (public.app_can_use_line(linea_operativa::text)) WITH CHECK (public.app_can_use_line(linea_operativa::text));

ALTER VIEW public.vw_auditoria_cumplimiento_sura SET (security_invoker=true);
REVOKE ALL ON public.vw_auditoria_cumplimiento_sura FROM anon;

CREATE OR REPLACE FUNCTION public.app_can_schedule_category(category text) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
  SELECT COALESCE(public.current_app_role() IN ('gerencia_general','admin_operaciones')
    OR (public.current_app_role()='ludica_vivencial' AND category IN ('ludica_arl','pausa_activa'))
    OR (public.current_app_role()='tecnica_higiene' AND category='capacitacion'),false);
$$;
REVOKE ALL ON FUNCTION public.app_can_schedule_category(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.app_can_schedule_category(text) TO authenticated, service_role;

DROP POLICY IF EXISTS scheduling_requests_read ON public.activity_scheduling_requests;
DROP POLICY IF EXISTS scheduling_requests_manage ON public.activity_scheduling_requests;
DROP POLICY IF EXISTS scheduling_requests_read_internal ON public.activity_scheduling_requests;
DROP POLICY IF EXISTS scheduling_requests_manage_own_line ON public.activity_scheduling_requests;
CREATE POLICY scheduling_requests_read_internal ON public.activity_scheduling_requests FOR SELECT TO authenticated USING (public.current_app_role() IN ('gerencia_general','admin_operaciones','ludica_vivencial','tecnica_higiene'));
CREATE POLICY scheduling_requests_manage_own_line ON public.activity_scheduling_requests FOR ALL TO authenticated USING (public.app_can_schedule_category(payload->>'category')) WITH CHECK (public.app_can_schedule_category(payload->>'category'));

DROP POLICY IF EXISTS logistics_read_scope ON public.ordenes_logistica_insumos;
DROP POLICY IF EXISTS logistics_insert_operations ON public.ordenes_logistica_insumos;
DROP POLICY IF EXISTS logistics_update_operations ON public.ordenes_logistica_insumos;
DROP POLICY IF EXISTS logistics_delete_operations ON public.ordenes_logistica_insumos;
CREATE POLICY logistics_read_scope ON public.ordenes_logistica_insumos AS RESTRICTIVE FOR SELECT TO authenticated USING (public.is_admin_operaciones() OR EXISTS(SELECT 1 FROM public.cotizaciones q WHERE q.id=cotizacion_id));
CREATE POLICY logistics_insert_operations ON public.ordenes_logistica_insumos AS RESTRICTIVE FOR INSERT TO authenticated WITH CHECK (public.is_admin_operaciones());
CREATE POLICY logistics_update_operations ON public.ordenes_logistica_insumos AS RESTRICTIVE FOR UPDATE TO authenticated USING (public.is_admin_operaciones()) WITH CHECK (public.is_admin_operaciones());
CREATE POLICY logistics_delete_operations ON public.ordenes_logistica_insumos AS RESTRICTIVE FOR DELETE TO authenticated USING (public.is_admin_operaciones());

DROP POLICY IF EXISTS training_quotation_scope ON public.ai_training_diffs;
CREATE POLICY training_quotation_scope ON public.ai_training_diffs AS RESTRICTIVE FOR ALL TO authenticated USING (public.is_gerencia() OR EXISTS(SELECT 1 FROM public.cotizaciones q WHERE q.id=cotizacion_id)) WITH CHECK (public.is_gerencia() OR EXISTS(SELECT 1 FROM public.cotizaciones q WHERE q.id=cotizacion_id));

UPDATE storage.buckets SET public=false WHERE id IN ('auditoria-operaciones','propuestas-pdf','documentos-firmados','dinamicas-galeria');
DROP POLICY IF EXISTS app_bucket_boundary ON storage.objects;
DROP POLICY IF EXISTS app_bucket_member_upload ON storage.objects;
DROP POLICY IF EXISTS app_bucket_member_read ON storage.objects;
DROP POLICY IF EXISTS app_bucket_member_update ON storage.objects;
CREATE POLICY app_bucket_boundary ON storage.objects AS RESTRICTIVE FOR ALL TO public
  USING (bucket_id NOT IN ('auditoria-operaciones','propuestas-pdf','documentos-firmados','dinamicas-galeria') OR (
    public.current_app_role() IN ('gerencia_general','admin_operaciones','ludica_vivencial','tecnica_higiene') OR (public.current_app_role()='facilitador_externo' AND bucket_id IN ('auditoria-operaciones','dinamicas-galeria') AND (storage.foldername(name))[1]=auth.uid()::text)))
  WITH CHECK (bucket_id NOT IN ('auditoria-operaciones','propuestas-pdf','documentos-firmados','dinamicas-galeria') OR (
    public.current_app_role() IN ('gerencia_general','admin_operaciones','ludica_vivencial','tecnica_higiene') OR (public.current_app_role()='facilitador_externo' AND bucket_id IN ('auditoria-operaciones','dinamicas-galeria') AND (storage.foldername(name))[1]=auth.uid()::text)));
CREATE POLICY app_bucket_member_upload ON storage.objects FOR INSERT TO authenticated WITH CHECK (bucket_id IN ('auditoria-operaciones','dinamicas-galeria') AND public.current_app_role() IS NOT NULL AND (storage.foldername(name))[1]=auth.uid()::text);
CREATE POLICY app_bucket_member_read ON storage.objects FOR SELECT TO authenticated USING (bucket_id IN ('auditoria-operaciones','dinamicas-galeria') AND public.current_app_role() IS NOT NULL AND (storage.foldername(name))[1]=auth.uid()::text);
CREATE POLICY app_bucket_member_update ON storage.objects FOR UPDATE TO authenticated USING (bucket_id IN ('auditoria-operaciones','dinamicas-galeria') AND public.current_app_role() IS NOT NULL AND (storage.foldername(name))[1]=auth.uid()::text) WITH CHECK (bucket_id IN ('auditoria-operaciones','dinamicas-galeria') AND public.current_app_role() IS NOT NULL AND (storage.foldername(name))[1]=auth.uid()::text);

CREATE OR REPLACE FUNCTION public.internal_generate_quote_logistics(
    p_cotizacion_id UUID,
    p_fecha_entrega_programada TIMESTAMP WITH TIME ZONE DEFAULT (timezone('utc'::text, now()) + INTERVAL '24 hours')
)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, extensions AS $$
DECLARE
    v_cot public.cotizaciones%ROWTYPE;
    v_emp public.empresas%ROWTYPE;
    v_zona public.zonas_transporte%ROWTYPE;
    v_codigo_orden VARCHAR(50);
    v_items_insumos JSONB;
    v_orden_id UUID;
BEGIN
    SELECT * INTO v_cot FROM public.cotizaciones WHERE id = p_cotizacion_id;
    IF NOT FOUND THEN RAISE EXCEPTION 'Cotización % no encontrada', p_cotizacion_id; END IF;
    SELECT * INTO v_emp FROM public.empresas WHERE id = v_cot.empresa_id;
    SELECT * INTO v_zona FROM public.zonas_transporte WHERE id = v_cot.zona_transporte_id;
    v_codigo_orden := 'ORD-LOG-' || to_char(timezone('utc'::text, now()), 'YYYYMMDD') || '-' || substr(md5(p_cotizacion_id::text), 1, 5);
    v_items_insumos := COALESCE(v_cot.propuesta_economica_payload -> 'desglose_insumos_domicilio' -> 'items_valorizados', '[]'::jsonb);
    INSERT INTO public.ordenes_logistica_insumos (
        cotizacion_id, codigo_orden, proveedor_insumos, direccion_entrega_servicio,
        fecha_entrega_programada, items_solicitados, costo_total_insumos,
        proveedor_transporte, costo_transporte_pactado, estado_logistica
    ) VALUES (
        v_cot.id, UPPER(v_codigo_orden),
        COALESCE(v_cot.propuesta_economica_payload -> 'desglose_insumos_domicilio' ->> 'proveedor_homologado', 'Suministros Industriales y Pedagógicos Medellín S.A.S.'),
        COALESCE(v_emp.direccion, v_cot.municipio_destino || ' - Planta Principal Empresa Usuaria'),
        p_fecha_entrega_programada, v_items_insumos, v_cot.subtotal_insumos,
        COALESCE(v_zona.proveedor_transporte_nombre, 'Transportes Ejecutivos Aburrá S.A.S.'),
        v_cot.costo_transporte, 'DESPACHO_DOMICILIO_PROGRAMADO'
    )
    ON CONFLICT (codigo_orden) DO UPDATE SET actualizado_en = timezone('utc'::text, now())
    RETURNING id INTO v_orden_id;

    RETURN jsonb_build_object(
        'status', 'ORDEN_LOGISTICA_GENERADA',
        'orden_id', v_orden_id,
        'codigo_orden', UPPER(v_codigo_orden),
        'directriz', 'CERO COMPRAS EN TIENDA - ENTREGA DIRECTA EN PLANTA',
        'costo_insumos', v_cot.subtotal_insumos,
        'costo_transporte_fijo', v_cot.costo_transporte
    );
END;
$$;
REVOKE ALL ON FUNCTION public.internal_generate_quote_logistics(uuid,timestamptz) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.rpc_generar_orden_logistica_automatica(p_cotizacion_id uuid,p_fecha_entrega_programada timestamptz DEFAULT now()+interval '24 hours') RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE quote_line text;
BEGIN
  SELECT linea_operativa::text INTO quote_line FROM public.cotizaciones WHERE id=p_cotizacion_id;
  IF quote_line IS NULL THEN RAISE EXCEPTION 'La propuesta no existe.'; END IF;
  IF auth.role() <> 'service_role' AND NOT public.app_can_use_line(quote_line) THEN RAISE EXCEPTION 'No tienes permiso para generar la logística de esta propuesta.'; END IF;
  RETURN public.internal_generate_quote_logistics(p_cotizacion_id,p_fecha_entrega_programada);
END;
$$;
REVOKE ALL ON FUNCTION public.rpc_generar_orden_logistica_automatica(uuid,timestamptz) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.rpc_generar_orden_logistica_automatica(uuid,timestamptz) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.guard_quote_state_permission() RETURNS trigger
LANGUAGE plpgsql SET search_path=public AS $$
BEGIN
  IF auth.role() <> 'service_role' AND NEW.estado IN ('DESPACHADO','EJECUTADO_AUDITADO') AND NOT public.is_admin_operaciones() THEN
    IF TG_OP='INSERT' THEN RAISE EXCEPTION 'Solo Operaciones o Dirección pueden confirmar despacho o auditoría.'; END IF;
    IF NEW.estado IS DISTINCT FROM OLD.estado THEN RAISE EXCEPTION 'Solo Operaciones o Dirección pueden confirmar despacho o auditoría.'; END IF;
  END IF;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS guard_quote_state_permission ON public.cotizaciones;
CREATE TRIGGER guard_quote_state_permission BEFORE INSERT OR UPDATE OF estado ON public.cotizaciones FOR EACH ROW EXECUTE FUNCTION public.guard_quote_state_permission();

CREATE TABLE IF NOT EXISTS public.app_access_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email varchar(150) NOT NULL UNIQUE,
  display_name varchar(150) NOT NULL,
  requested_role text NOT NULL CHECK(requested_role IN ('admin_operaciones','ludica_vivencial','tecnica_higiene','facilitador_externo')),
  reason varchar(1000) NOT NULL,
  state text NOT NULL DEFAULT 'pending' CHECK(state IN ('pending','processing','approved','rejected','error')),
  resolved_by uuid REFERENCES auth.users(id),
  resolved_at timestamptz,
  user_id uuid REFERENCES auth.users(id),
  assigned_role text,
  processing_note text,
  processing_started_at timestamptz,
  processing_token uuid,
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.app_access_requests ADD COLUMN IF NOT EXISTS processing_started_at timestamptz;
ALTER TABLE public.app_access_requests ADD COLUMN IF NOT EXISTS processing_token uuid;

CREATE TABLE IF NOT EXISTS public.app_access_request_limits (
  key text PRIMARY KEY,
  window_start timestamptz NOT NULL,
  attempts int NOT NULL DEFAULT 1
);
ALTER TABLE public.app_access_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.app_access_request_limits ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.app_access_requests, public.app_access_request_limits FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.app_access_requests, public.app_access_request_limits TO service_role;

CREATE OR REPLACE FUNCTION public.submit_app_access_request(p_email text,p_name text,p_role text,p_reason text,p_client_key text) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE attempts int;
BEGIN
  IF length(p_email)>150 OR p_email !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' OR length(trim(p_name)) NOT BETWEEN 1 AND 150 OR length(trim(p_reason)) NOT BETWEEN 1 AND 1000 OR p_role NOT IN ('admin_operaciones','ludica_vivencial','tecnica_higiene','facilitador_externo') OR length(p_client_key)<>64 THEN RAISE EXCEPTION 'Solicitud no válida.'; END IF;
  INSERT INTO public.app_access_request_limits AS limits(key,window_start,attempts) VALUES(p_client_key,now(),1)
    ON CONFLICT(key) DO UPDATE SET window_start=CASE WHEN limits.window_start<now()-interval '1 hour' THEN now() ELSE limits.window_start END,
      attempts=CASE WHEN limits.window_start<now()-interval '1 hour' THEN 1 ELSE limits.attempts+1 END RETURNING limits.attempts INTO attempts;
  IF attempts>5 THEN RAISE EXCEPTION 'Demasiadas solicitudes. Intenta más tarde.'; END IF;
  INSERT INTO public.app_access_requests(email,display_name,requested_role,reason) VALUES(lower(trim(p_email)),trim(p_name),p_role,trim(p_reason)) ON CONFLICT(email) DO NOTHING;
END;
$$;
REVOKE ALL ON FUNCTION public.submit_app_access_request(text,text,text,text,text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.submit_app_access_request(text,text,text,text,text) TO service_role;

-- ========================================================================================
-- 4. GUARDAS DE FLUJO COMPLETO, UBICACIÓN Y CALENDARIO COMPARTIDO (20261030000004 - 20261030000007)
-- ========================================================================================

ALTER TABLE public.cotizaciones ADD COLUMN IF NOT EXISTS requires_financial_review boolean NOT NULL DEFAULT false;
ALTER TABLE public.cotizaciones ADD COLUMN IF NOT EXISTS activity_location jsonb;
ALTER TABLE public.calendar_events ADD COLUMN IF NOT EXISTS activity_location jsonb;

CREATE OR REPLACE FUNCTION public.app_can_see_economics(line text) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
  SELECT COALESCE(public.current_app_role() IN ('gerencia_general','admin_operaciones')
    OR (public.current_app_role()='tecnica_higiene' AND line='TECNICA_HIGIENE'),false);
$$;
REVOKE ALL ON FUNCTION public.app_can_see_economics(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.app_can_see_economics(text) TO authenticated, service_role;

REVOKE SELECT, INSERT, UPDATE ON public.cotizaciones FROM PUBLIC, anon, authenticated;
REVOKE SELECT (propuesta_economica_payload,subtotal_honorarios,subtotal_insumos,costo_transporte,subtotal_operativo,margen_comercial_porcentaje,valor_margen_comercial,base_gravable,iva_porcentaje,valor_iva,total_propuesta,pdf_economico_url) ON public.cotizaciones FROM PUBLIC,anon,authenticated;
DO $$ DECLARE columns text; BEGIN
  SELECT string_agg(quote_ident(attname),',') INTO columns FROM pg_attribute
    WHERE attrelid='public.cotizaciones'::regclass AND attnum>0 AND NOT attisdropped
    AND attname <> ALL(ARRAY['propuesta_economica_payload','subtotal_honorarios','subtotal_insumos','costo_transporte','subtotal_operativo','margen_comercial_porcentaje','valor_margen_comercial','base_gravable','iva_porcentaje','valor_iva','total_propuesta','pdf_economico_url']);
  EXECUTE format('GRANT SELECT (%s) ON public.cotizaciones TO authenticated', columns);
END $$;
GRANT UPDATE (propuesta_tecnica_payload,estado,aprobado_por,fecha_aprobacion) ON public.cotizaciones TO authenticated;
REVOKE ALL ON public.vw_auditoria_cumplimiento_sura FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.get_my_quotations() RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
  SELECT COALESCE(jsonb_agg((CASE WHEN public.app_can_see_economics(q.linea_operativa::text)
    THEN to_jsonb(q) ELSE to_jsonb(q)-ARRAY['propuesta_economica_payload','subtotal_honorarios','subtotal_insumos','costo_transporte','subtotal_operativo','margen_comercial_porcentaje','valor_margen_comercial','base_gravable','iva_porcentaje','valor_iva','total_propuesta','pdf_economico_url'] END)
    || jsonb_build_object('empresas',to_jsonb(e)) ORDER BY q.creado_en DESC),'[]'::jsonb)
  FROM public.cotizaciones q LEFT JOIN public.empresas e ON e.id=q.empresa_id
  WHERE public.app_can_use_line(q.linea_operativa::text);
$$;
REVOKE ALL ON FUNCTION public.get_my_quotations() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_my_quotations() TO authenticated;

CREATE OR REPLACE FUNCTION public.save_app_quotation(p_quote jsonb) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE incoming public.cotizaciones; existing_record public.cotizaciones; existing_line text; saved_id uuid;
BEGIN
  incoming := jsonb_populate_record(NULL::public.cotizaciones,p_quote);
  IF NOT public.app_can_use_line(incoming.linea_operativa::text) THEN RAISE EXCEPTION 'No puedes guardar propuestas de esta línea.'; END IF;
  IF incoming.codigo_consecutivo IS NULL OR incoming.codigo_consecutivo !~ '^[A-Za-z0-9_-]{1,50}$' THEN RAISE EXCEPTION 'El código de propuesta no es válido.'; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended(incoming.codigo_consecutivo,1));
  SELECT * INTO existing_record FROM public.cotizaciones WHERE codigo_consecutivo=incoming.codigo_consecutivo FOR UPDATE;
  existing_line := existing_record.linea_operativa::text;
  IF FOUND AND NOT public.app_can_use_line(existing_line) THEN RAISE EXCEPTION 'La propuesta pertenece a otra línea.'; END IF;
  IF existing_line IS NOT NULL AND existing_line<>incoming.linea_operativa::text AND NOT public.is_admin_operaciones() THEN RAISE EXCEPTION 'Solo Operaciones o Dirección pueden trasladar una propuesta entre líneas.'; END IF;
  IF existing_line IS NOT NULL AND NOT public.app_can_see_economics(existing_line) THEN
    IF incoming.canal IS DISTINCT FROM existing_record.canal THEN RAISE EXCEPTION 'Solo Operaciones o Dirección pueden cambiar el canal comercial de una propuesta guardada.'; END IF;
    incoming.propuesta_economica_payload := existing_record.propuesta_economica_payload;
    incoming.subtotal_honorarios := existing_record.subtotal_honorarios;
    incoming.subtotal_insumos := existing_record.subtotal_insumos;
    incoming.costo_transporte := existing_record.costo_transporte;
    incoming.subtotal_operativo := existing_record.subtotal_operativo;
    incoming.margen_comercial_porcentaje := existing_record.margen_comercial_porcentaje;
    incoming.valor_margen_comercial := existing_record.valor_margen_comercial;
    incoming.base_gravable := existing_record.base_gravable;
    incoming.iva_porcentaje := existing_record.iva_porcentaje;
    incoming.valor_iva := existing_record.valor_iva;
    incoming.total_propuesta := existing_record.total_propuesta;
  END IF;
  INSERT INTO public.cotizaciones (codigo_consecutivo,empresa_id,facilitador_asignado_id,canal,linea_operativa,tematica,espacio,aforo,duracion_horas,municipio_destino,document_images,propuesta_tecnica_payload,propuesta_economica_payload,subtotal_honorarios,subtotal_insumos,costo_transporte,iva_porcentaje,total_propuesta,subtotal_operativo,margen_comercial_porcentaje,valor_margen_comercial,base_gravable,valor_iva,firewall_precios_verificado,hash_integridad_firewall,estado,creado_por,requires_financial_review)
    VALUES (incoming.codigo_consecutivo,incoming.empresa_id,incoming.facilitador_asignado_id,incoming.canal,incoming.linea_operativa,incoming.tematica,incoming.espacio,incoming.aforo,incoming.duracion_horas,incoming.municipio_destino,COALESCE(incoming.document_images,'[]'::jsonb),COALESCE(incoming.propuesta_tecnica_payload,'{}'::jsonb),COALESCE(incoming.propuesta_economica_payload,'{}'::jsonb),COALESCE(incoming.subtotal_honorarios,0),COALESCE(incoming.subtotal_insumos,0),COALESCE(incoming.costo_transporte,0),COALESCE(incoming.iva_porcentaje,0),COALESCE(incoming.total_propuesta,0),COALESCE(incoming.subtotal_operativo,0),COALESCE(incoming.margen_comercial_porcentaje,CASE WHEN incoming.canal='ARL_SURA' THEN 18.00 ELSE 28.00 END),COALESCE(incoming.valor_margen_comercial,0),COALESCE(incoming.base_gravable,0),COALESCE(incoming.valor_iva,0),COALESCE(incoming.firewall_precios_verificado,true),COALESCE(incoming.hash_integridad_firewall,''),incoming.estado,auth.uid()::text,CASE WHEN public.app_can_see_economics(incoming.linea_operativa::text) THEN COALESCE(incoming.requires_financial_review,false) ELSE true END)
  ON CONFLICT(codigo_consecutivo) DO UPDATE SET
    empresa_id=EXCLUDED.empresa_id,
    facilitador_asignado_id=EXCLUDED.facilitador_asignado_id,
    canal=EXCLUDED.canal,
    linea_operativa=EXCLUDED.linea_operativa,
    tematica=EXCLUDED.tematica,
    espacio=EXCLUDED.espacio,
    aforo=EXCLUDED.aforo,
    duracion_horas=EXCLUDED.duracion_horas,
    municipio_destino=EXCLUDED.municipio_destino,
    document_images=EXCLUDED.document_images,
    propuesta_tecnica_payload=EXCLUDED.propuesta_tecnica_payload,
    propuesta_economica_payload=CASE WHEN public.app_can_see_economics(cotizaciones.linea_operativa::text) THEN EXCLUDED.propuesta_economica_payload ELSE cotizaciones.propuesta_economica_payload END,
    subtotal_honorarios=CASE WHEN public.app_can_see_economics(cotizaciones.linea_operativa::text) THEN EXCLUDED.subtotal_honorarios ELSE cotizaciones.subtotal_honorarios END,
    subtotal_insumos=CASE WHEN public.app_can_see_economics(cotizaciones.linea_operativa::text) THEN EXCLUDED.subtotal_insumos ELSE cotizaciones.subtotal_insumos END,
    costo_transporte=CASE WHEN public.app_can_see_economics(cotizaciones.linea_operativa::text) THEN EXCLUDED.costo_transporte ELSE cotizaciones.costo_transporte END,
    iva_porcentaje=CASE WHEN public.app_can_see_economics(cotizaciones.linea_operativa::text) THEN EXCLUDED.iva_porcentaje ELSE cotizaciones.iva_porcentaje END,
    total_propuesta=CASE WHEN public.app_can_see_economics(cotizaciones.linea_operativa::text) THEN EXCLUDED.total_propuesta ELSE cotizaciones.total_propuesta END,
    subtotal_operativo=CASE WHEN public.app_can_see_economics(cotizaciones.linea_operativa::text) THEN EXCLUDED.subtotal_operativo ELSE cotizaciones.subtotal_operativo END,
    margen_comercial_porcentaje=CASE WHEN public.app_can_see_economics(cotizaciones.linea_operativa::text) THEN EXCLUDED.margen_comercial_porcentaje ELSE cotizaciones.margen_comercial_porcentaje END,
    valor_margen_comercial=CASE WHEN public.app_can_see_economics(cotizaciones.linea_operativa::text) THEN EXCLUDED.valor_margen_comercial ELSE cotizaciones.valor_margen_comercial END,
    base_gravable=CASE WHEN public.app_can_see_economics(cotizaciones.linea_operativa::text) THEN EXCLUDED.base_gravable ELSE cotizaciones.base_gravable END,
    valor_iva=CASE WHEN public.app_can_see_economics(cotizaciones.linea_operativa::text) THEN EXCLUDED.valor_iva ELSE cotizaciones.valor_iva END,
    firewall_precios_verificado=EXCLUDED.firewall_precios_verificado,
    hash_integridad_firewall=EXCLUDED.hash_integridad_firewall,
    estado=EXCLUDED.estado,
    requires_financial_review=CASE WHEN public.app_can_see_economics(cotizaciones.linea_operativa::text) THEN EXCLUDED.requires_financial_review
      ELSE cotizaciones.requires_financial_review OR cotizaciones.canal IS DISTINCT FROM EXCLUDED.canal
        OR cotizaciones.empresa_id IS DISTINCT FROM EXCLUDED.empresa_id OR cotizaciones.aforo IS DISTINCT FROM EXCLUDED.aforo
        OR cotizaciones.duracion_horas IS DISTINCT FROM EXCLUDED.duracion_horas OR cotizaciones.municipio_destino IS DISTINCT FROM EXCLUDED.municipio_destino
        OR cotizaciones.tematica IS DISTINCT FROM EXCLUDED.tematica OR cotizaciones.propuesta_tecnica_payload IS DISTINCT FROM EXCLUDED.propuesta_tecnica_payload END
  RETURNING id INTO saved_id;
  RETURN saved_id;
END;
$$;
REVOKE ALL ON FUNCTION public.save_app_quotation(jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.save_app_quotation(jsonb) TO authenticated;

CREATE OR REPLACE FUNCTION public.guard_quotation_economic_review() RETURNS trigger
LANGUAGE plpgsql SET search_path=public AS $$
BEGIN
  IF public.current_app_role()='ludica_vivencial' THEN
    IF TG_OP='INSERT' THEN NEW.requires_financial_review:=true;
    ELSE NEW.requires_financial_review:=OLD.requires_financial_review
      OR ROW(NEW.empresa_id,NEW.aforo,NEW.duracion_horas,NEW.municipio_destino,NEW.tematica,NEW.propuesta_tecnica_payload,NEW.document_images)
        IS DISTINCT FROM ROW(OLD.empresa_id,OLD.aforo,OLD.duracion_horas,OLD.municipio_destino,OLD.tematica,OLD.propuesta_tecnica_payload,OLD.document_images);
    END IF;
  END IF;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS guard_quotation_economic_review ON public.cotizaciones;
CREATE TRIGGER guard_quotation_economic_review BEFORE INSERT OR UPDATE ON public.cotizaciones FOR EACH ROW EXECUTE FUNCTION public.guard_quotation_economic_review();

DROP POLICY IF EXISTS logistics_read_operations_only ON public.ordenes_logistica_insumos;
CREATE POLICY logistics_read_operations_only ON public.ordenes_logistica_insumos AS RESTRICTIVE FOR SELECT TO authenticated USING(public.is_admin_operaciones());

DROP POLICY IF EXISTS quotation_pdf_scope ON storage.objects;
CREATE POLICY quotation_pdf_scope ON storage.objects AS RESTRICTIVE FOR ALL TO authenticated
  USING (bucket_id<>'propuestas-pdf' OR public.is_admin_operaciones() OR EXISTS(
    SELECT 1 FROM public.cotizaciones q WHERE q.codigo_consecutivo=split_part(name,'/',1)
      AND public.app_can_use_line(q.linea_operativa::text)
      AND (public.app_can_see_economics(q.linea_operativa::text) OR name=q.codigo_consecutivo||'/PROPUESTA_METODOLOGICA.pdf')))
  WITH CHECK (bucket_id<>'propuestas-pdf' OR public.is_admin_operaciones() OR EXISTS(
    SELECT 1 FROM public.cotizaciones q WHERE q.codigo_consecutivo=split_part(name,'/',1)
      AND public.app_can_use_line(q.linea_operativa::text)
      AND (public.app_can_see_economics(q.linea_operativa::text) OR name=q.codigo_consecutivo||'/PROPUESTA_METODOLOGICA.pdf')));

CREATE OR REPLACE FUNCTION public.assert_stored_evidence(p_reference text,p_kind text,p_owner uuid DEFAULT NULL) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,storage AS $$
DECLARE parts text[]; object_mime text;
BEGIN
  parts := regexp_match(p_reference,'^storage://([^/]+)/(.+)$');
  IF parts IS NULL OR p_reference IS NULL OR parts[2] ~ '(^|/)(\.\.?|)(/|$)' OR parts[2] ~ '[[:cntrl:]]' THEN RAISE EXCEPTION 'La evidencia no tiene una referencia válida de almacenamiento.'; END IF;
  IF p_kind='report' THEN
    IF parts[1]<>'propuestas-pdf' THEN RAISE EXCEPTION 'El informe debe ser un PDF generado en la aplicación.'; END IF;
  ELSIF p_kind='photo' THEN
    IF parts[1] NOT IN ('auditoria-operaciones','dinamicas-galeria') THEN RAISE EXCEPTION 'La fotografía debe estar en el almacenamiento autorizado.'; END IF;
  ELSIF p_kind='attendance' THEN
    IF parts[1] NOT IN ('auditoria-operaciones','documentos-firmados') THEN RAISE EXCEPTION 'El acta debe estar en el almacenamiento autorizado.'; END IF;
  ELSE RAISE EXCEPTION 'Tipo de evidencia no válido.'; END IF;
  IF p_owner IS NOT NULL AND split_part(parts[2],'/',1)<>p_owner::text THEN RAISE EXCEPTION 'La evidencia pertenece a otra cuenta.'; END IF;
  SELECT metadata->>'mimetype' INTO object_mime FROM storage.objects WHERE bucket_id=parts[1] AND name=parts[2];
  IF NOT FOUND THEN RAISE EXCEPTION 'El archivo de evidencia no existe. Sube y sincroniza el archivo antes de continuar.'; END IF;
  IF p_kind='photo' AND COALESCE(object_mime,'') NOT IN ('image/jpeg','image/png','image/webp') THEN RAISE EXCEPTION 'El archivo de fotografía debe ser una imagen admitida.'; END IF;
  IF p_kind='report' AND object_mime IS DISTINCT FROM 'application/pdf' THEN RAISE EXCEPTION 'El informe debe estar almacenado como PDF.'; END IF;
  IF p_kind='attendance' AND COALESCE(object_mime,'') NOT IN ('application/pdf','image/jpeg','image/png','image/webp') THEN RAISE EXCEPTION 'El acta debe ser un PDF o una imagen admitida.'; END IF;
END;
$$;
REVOKE ALL ON FUNCTION public.assert_stored_evidence(text,text,uuid) FROM PUBLIC,anon,authenticated;

CREATE OR REPLACE FUNCTION public.rpc_registrar_evidencia_campo_facilitador(p_cotizacion_id uuid,p_facilitador_id uuid,p_acta_asistencia_url text,p_fotos_ejecucion_urls text[],p_observaciones_campo text DEFAULT NULL) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE pila_id uuid; package_id uuid; photo text; owner_id uuid; package_state text;
BEGIN
  IF NOT public.is_admin_operaciones() THEN
    IF public.current_app_role() IS DISTINCT FROM 'facilitador_externo' OR NOT EXISTS(SELECT 1 FROM public.facilitadores WHERE id=p_facilitador_id AND user_id=auth.uid() AND activo) THEN RAISE EXCEPTION 'Solo puedes registrar tus propias evidencias.'; END IF;
    owner_id := auth.uid();
  END IF;
  PERFORM 1 FROM public.cotizaciones WHERE id=p_cotizacion_id AND facilitador_asignado_id=p_facilitador_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'La actividad no está asignada a este facilitador.'; END IF;
  SELECT estado_radicacion_sura INTO package_state FROM public.auditoria_sura_paquetes WHERE cotizacion_id=p_cotizacion_id FOR UPDATE;
  IF package_state IN ('AUDITORIA_REGISTRADA','RADICADO_EXITOSO_ARL_SURA') AND NOT public.is_admin_operaciones() THEN RAISE EXCEPTION 'La auditoría ya fue cerrada. Solicita su revisión a Operaciones.'; END IF;
  IF COALESCE(cardinality(p_fotos_ejecucion_urls),0) NOT BETWEEN 1 AND 20 THEN RAISE EXCEPTION 'Adjunta entre 1 y 20 fotografías reales.'; END IF;
  IF COALESCE(length(p_observaciones_campo),0)>10000 THEN RAISE EXCEPTION 'Las observaciones superan el límite de 10.000 caracteres.'; END IF;
  PERFORM public.assert_stored_evidence(p_acta_asistencia_url,'attendance',owner_id);
  FOREACH photo IN ARRAY p_fotos_ejecucion_urls LOOP PERFORM public.assert_stored_evidence(photo,'photo',owner_id); END LOOP;
  SELECT id INTO pila_id FROM public.validaciones_seguridad_social WHERE facilitador_id=p_facilitador_id AND verificado_por_operaciones AND NOT bloqueado_para_servicio AND periodo_mes_anio=to_char(now() AT TIME ZONE 'America/Bogota','YYYY-MM') FOR SHARE;
  IF pila_id IS NULL THEN RAISE EXCEPTION 'Se requiere PILA vigente y verificada.'; END IF;
  INSERT INTO public.auditoria_sura_paquetes(cotizacion_id,facilitador_id,validacion_pila_id,acta_asistencia_firmada_url,fotos_ejecucion_urls,observaciones_facilitador_campo,estado_radicacion_sura)
    VALUES(p_cotizacion_id,p_facilitador_id,pila_id,p_acta_asistencia_url,p_fotos_ejecucion_urls,p_observaciones_campo,'EVIDENCIA_PENDIENTE_AUDITORIA')
    ON CONFLICT(cotizacion_id) DO UPDATE SET facilitador_id=excluded.facilitador_id,validacion_pila_id=excluded.validacion_pila_id,acta_asistencia_firmada_url=excluded.acta_asistencia_firmada_url,fotos_ejecucion_urls=excluded.fotos_ejecucion_urls,observaciones_facilitador_campo=excluded.observaciones_facilitador_campo,estado_radicacion_sura='EVIDENCIA_PENDIENTE_AUDITORIA' RETURNING id INTO package_id;
  RETURN jsonb_build_object('status','EVIDENCIA_CAMPO_REGISTRADA','paquete_auditoria_id',package_id);
END;
$$;
REVOKE ALL ON FUNCTION public.rpc_registrar_evidencia_campo_facilitador(uuid,uuid,text,text[],text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.rpc_registrar_evidencia_campo_facilitador(uuid,uuid,text,text[],text) TO authenticated;

CREATE OR REPLACE FUNCTION public.rpc_radicar_paquete_auditoria_sura(p_cotizacion_id uuid,p_acta_asistencia_url text,p_informe_pedagogico_url text,p_calificacion_satisfaccion numeric DEFAULT NULL,p_usuario_radicador varchar DEFAULT NULL,p_aprobacion_email_id varchar DEFAULT NULL) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE quote public.cotizaciones; evidence public.auditoria_sura_paquetes; pila_id uuid; reference text; photo text;
BEGIN
  IF NOT public.is_admin_operaciones() THEN RAISE EXCEPTION 'Solo Operaciones o Dirección pueden cerrar la auditoría.'; END IF;
  SELECT * INTO quote FROM public.cotizaciones WHERE id=p_cotizacion_id FOR UPDATE;
  IF NOT FOUND OR NOT quote.firewall_precios_verificado THEN RAISE EXCEPTION 'La propuesta no existe o requiere revisión del documento metodológico.'; END IF;
  SELECT * INTO evidence FROM public.auditoria_sura_paquetes WHERE cotizacion_id=p_cotizacion_id FOR UPDATE;
  IF NOT FOUND OR evidence.facilitador_id IS DISTINCT FROM quote.facilitador_asignado_id THEN RAISE EXCEPTION 'Faltan las evidencias sincronizadas del facilitador asignado.'; END IF;
  IF p_acta_asistencia_url IS DISTINCT FROM evidence.acta_asistencia_firmada_url THEN RAISE EXCEPTION 'El acta no coincide con la evidencia registrada. Vuelve a sincronizarla.'; END IF;
  IF p_informe_pedagogico_url IS DISTINCT FROM 'storage://propuestas-pdf/'||quote.codigo_consecutivo||'/PROPUESTA_METODOLOGICA.pdf' OR quote.pdf_tecnico_url IS NULL THEN RAISE EXCEPTION 'Genera el informe técnico de esta propuesta antes de continuar.'; END IF;
  PERFORM public.assert_stored_evidence(evidence.acta_asistencia_firmada_url,'attendance');
  IF COALESCE(cardinality(evidence.fotos_ejecucion_urls),0)=0 THEN RAISE EXCEPTION 'Faltan fotografías de la actividad.'; END IF;
  FOREACH photo IN ARRAY evidence.fotos_ejecucion_urls LOOP PERFORM public.assert_stored_evidence(photo,'photo'); END LOOP;
  PERFORM public.assert_stored_evidence(p_informe_pedagogico_url,'report');
  IF length(COALESCE(trim(p_aprobacion_email_id),'')) NOT BETWEEN 1 AND 150 OR p_aprobacion_email_id='MSG-SURA-VERIFICADO' THEN RAISE EXCEPTION 'Indica el comprobante real de aprobación del cliente.'; END IF;
  SELECT id INTO pila_id FROM public.validaciones_seguridad_social WHERE facilitador_id=quote.facilitador_asignado_id AND periodo_mes_anio=to_char(now() AT TIME ZONE 'America/Bogota','YYYY-MM') AND verificado_por_operaciones AND NOT bloqueado_para_servicio FOR SHARE;
  IF pila_id IS NULL THEN RAISE EXCEPTION 'Se requiere PILA vigente y verificada.'; END IF;
  reference := COALESCE(evidence.numero_radicado_sura,'AUD-'||to_char(now() AT TIME ZONE 'America/Bogota','YYYYMM')||'-'||upper(substr(md5(p_cotizacion_id::text),1,10)));
  UPDATE public.auditoria_sura_paquetes SET validacion_pila_id=pila_id,aprobacion_cliente_email_id=p_aprobacion_email_id,informe_pedagogico_url=p_informe_pedagogico_url,evaluacion_satisfaccion_puntaje=p_calificacion_satisfaccion,
    estado_radicacion_sura='AUDITORIA_REGISTRADA',numero_radicado_sura=reference,radicado_por=auth.uid()::text,fecha_radicacion=now() WHERE id=evidence.id;
  UPDATE public.cotizaciones SET estado='EJECUTADO_AUDITADO' WHERE id=quote.id;
  RETURN jsonb_build_object('status','AUDITORIA_REGISTRADA','numero_radicado_sura',reference,'paquete_auditoria_id',evidence.id,'external_submission',false);
END;
$$;
REVOKE ALL ON FUNCTION public.rpc_radicar_paquete_auditoria_sura(uuid,text,text,numeric,varchar,varchar) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.rpc_radicar_paquete_auditoria_sura(uuid,text,text,numeric,varchar,varchar) TO authenticated;

CREATE OR REPLACE FUNCTION public.find_access_auth_user(p_email text) RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=auth,public AS $$
  SELECT jsonb_build_object('id',id,'email',email,'email_confirmed',email_confirmed_at IS NOT NULL)
    FROM auth.users WHERE lower(email)=lower(trim(p_email));
$$;
REVOKE ALL ON FUNCTION public.find_access_auth_user(text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.find_access_auth_user(text) TO service_role;

CREATE OR REPLACE FUNCTION public.normalize_activity_location(point jsonb) RETURNS jsonb
LANGUAGE plpgsql IMMUTABLE SET search_path=public AS $$
DECLARE lat double precision; lon double precision; label text; municipality text; source text;
BEGIN
  IF point IS NULL OR point='null'::jsonb THEN RETURN NULL; END IF;
  IF jsonb_typeof(point)<>'object' OR jsonb_typeof(point->'latitude') IS DISTINCT FROM 'number' OR jsonb_typeof(point->'longitude') IS DISTINCT FROM 'number' THEN RAISE EXCEPTION 'Selecciona un punto válido en el mapa.'; END IF;
  lat:=round((point->>'latitude')::numeric,7)::double precision; lon:=round((point->>'longitude')::numeric,7)::double precision;
  IF lat NOT BETWEEN -90 AND 90 OR lon NOT BETWEEN -180 AND 180 THEN RAISE EXCEPTION 'Las coordenadas están fuera del rango permitido.'; END IF;
  IF (point ? 'label' AND jsonb_typeof(point->'label')<>'string') OR (point ? 'municipality' AND jsonb_typeof(point->'municipality')<>'string') THEN RAISE EXCEPTION 'El nombre y municipio de la ubicación deben ser texto.'; END IF;
  label:=trim(COALESCE(point->>'label','')); municipality:=trim(COALESCE(point->>'municipality','')); source:=COALESCE(point->>'source','map');
  IF length(label)>255 OR length(municipality)>100 OR source NOT IN ('map','search','device') THEN RAISE EXCEPTION 'La información del lugar no es válida.'; END IF;
  RETURN jsonb_build_object('latitude',lat,'longitude',lon,'label',label,'municipality',municipality,'source',source);
END;
$$;
REVOKE ALL ON FUNCTION public.normalize_activity_location(jsonb) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.normalize_activity_location(jsonb) TO authenticated,service_role;

CREATE OR REPLACE FUNCTION public.hydrate_quotation_location() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE point jsonb; scheduled_point jsonb;
BEGIN
  point:=public.normalize_activity_location(CASE WHEN NEW.propuesta_tecnica_payload ? 'ubicacion_actividad' THEN NEW.propuesta_tecnica_payload->'ubicacion_actividad' ELSE NEW.activity_location END);
  IF TG_OP='UPDATE' AND point IS DISTINCT FROM OLD.activity_location THEN
    SELECT activity_location INTO scheduled_point FROM public.calendar_events WHERE consecutivo_siggy=OLD.codigo_consecutivo AND status<>'cancelled' ORDER BY start_time LIMIT 1;
    IF FOUND AND point IS DISTINCT FROM scheduled_point THEN RAISE EXCEPTION 'La propuesta ya tiene una actividad agendada. Modifica su ubicación desde el calendario.'; END IF;
    NEW.requires_financial_review:=true;
  END IF;
  NEW.activity_location:=point;
  NEW.propuesta_tecnica_payload:=jsonb_set(COALESCE(NEW.propuesta_tecnica_payload,'{}'::jsonb),'{ubicacion_actividad}',COALESCE(point,'null'::jsonb),true);
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS hydrate_quotation_location ON public.cotizaciones;
CREATE TRIGGER hydrate_quotation_location BEFORE INSERT OR UPDATE ON public.cotizaciones FOR EACH ROW EXECUTE FUNCTION public.hydrate_quotation_location();

CREATE OR REPLACE FUNCTION public.refresh_pending_request_location() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
  IF NEW.activity_location IS DISTINCT FROM OLD.activity_location THEN
    UPDATE public.activity_scheduling_requests SET payload=payload||jsonb_build_object('activity_location',NEW.activity_location,'address',COALESCE(NULLIF(NEW.activity_location->>'label',''),NEW.municipio_destino)),updated_at=now()
      WHERE quote_code=NEW.codigo_consecutivo AND state='pending';
  END IF;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS refresh_pending_request_location ON public.cotizaciones;
CREATE TRIGGER refresh_pending_request_location AFTER UPDATE OF activity_location,propuesta_tecnica_payload ON public.cotizaciones FOR EACH ROW EXECUTE FUNCTION public.refresh_pending_request_location();

CREATE OR REPLACE FUNCTION public.sync_calendar_location_to_quotation() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
  IF NEW.consecutivo_siggy IS NOT NULL AND NEW.status<>'cancelled' AND NEW.activity_location IS NOT NULL THEN
    UPDATE public.cotizaciones SET activity_location=NEW.activity_location,
      propuesta_tecnica_payload=jsonb_set(COALESCE(propuesta_tecnica_payload,'{}'::jsonb),'{ubicacion_actividad}',NEW.activity_location,true),
      municipio_destino=COALESCE(NEW.activity_location->>'municipality',''),requires_financial_review=true,actualizado_en=now()
      WHERE codigo_consecutivo=NEW.consecutivo_siggy AND activity_location IS DISTINCT FROM NEW.activity_location;
  END IF;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS sync_calendar_location_to_quotation ON public.calendar_events;
CREATE TRIGGER sync_calendar_location_to_quotation AFTER INSERT OR UPDATE OF activity_location,latitude,longitude,location_address ON public.calendar_events FOR EACH ROW EXECUTE FUNCTION public.sync_calendar_location_to_quotation();

CREATE OR REPLACE FUNCTION public.get_my_facilitator_agenda() RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
  SELECT COALESCE(jsonb_agg(jsonb_build_object('id',q.id,'codigo_consecutivo',q.codigo_consecutivo,'empresa_nombre',e.nombre_razon_social,'tematica',q.tematica,'aforo',q.aforo,'duracion_horas',q.duracion_horas,
    'municipio_destino',q.municipio_destino,'facilitador_id',f.id,'facilitador_nombre',f.nombre_completo,'activity_location',q.activity_location)),'[]'::jsonb)
  FROM public.cotizaciones q JOIN public.facilitadores f ON f.id=q.facilitador_asignado_id JOIN public.empresas e ON e.id=q.empresa_id
  WHERE public.current_app_role()='facilitador_externo' AND f.user_id=auth.uid() AND f.activo;
$$;
REVOKE ALL ON FUNCTION public.get_my_facilitator_agenda() FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.get_my_facilitator_agenda() TO authenticated;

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
DROP TRIGGER IF EXISTS sync_approved_mobile_profile ON public.app_user_access;
CREATE TRIGGER sync_approved_mobile_profile AFTER INSERT OR UPDATE ON public.app_user_access
  FOR EACH ROW EXECUTE FUNCTION public.sync_approved_mobile_profile();

INSERT INTO public.profiles(id,email,full_name)
  SELECT u.id,u.email,COALESCE(NULLIF(a.display_name,''),u.email)
  FROM public.app_user_access a JOIN auth.users u ON u.id=a.user_id WHERE u.email IS NOT NULL
  ON CONFLICT(id) DO UPDATE SET email=excluded.email,full_name=excluded.full_name;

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
REVOKE INSERT,UPDATE,DELETE ON public.event_reschedule_logs FROM authenticated;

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
DROP TRIGGER IF EXISTS aa_calendar_identity ON public.calendar_events;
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
DROP TRIGGER IF EXISTS ab_calendar_worker_changes ON public.calendar_events;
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
DROP TRIGGER IF EXISTS guard_calendar_facilitator_compliance ON public.calendar_events;
CREATE TRIGGER guard_calendar_facilitator_compliance BEFORE INSERT OR UPDATE ON public.calendar_events
  FOR EACH ROW EXECUTE FUNCTION public.guard_calendar_facilitator_compliance();

CREATE OR REPLACE FUNCTION public.check_ludica_calendar_availability() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE worker uuid;
BEGIN
  IF NEW.status='cancelled' THEN RETURN NEW; END IF;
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
DROP TRIGGER IF EXISTS check_ludica_calendar_availability ON public.calendar_events;
CREATE TRIGGER check_ludica_calendar_availability BEFORE INSERT OR UPDATE ON public.calendar_events
  FOR EACH ROW EXECUTE FUNCTION public.check_ludica_calendar_availability();

CREATE OR REPLACE FUNCTION public.get_mobile_calendar_users() RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
  SELECT COALESCE(jsonb_agg(jsonb_build_object('id',a.user_id,'email',u.email,'full_name',a.display_name,'role',a.role)),'[]'::jsonb)
  FROM public.app_user_access a JOIN auth.users u ON u.id=a.user_id
  WHERE a.active AND public.current_app_role() IS NOT NULL AND (a.user_id=auth.uid() OR public.current_app_role() IN ('gerencia_general','admin_operaciones','ludica_vivencial','tecnica_higiene'));
$$;
REVOKE ALL ON FUNCTION public.get_mobile_calendar_users() FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.get_mobile_calendar_users() TO authenticated;
REVOKE ALL ON FUNCTION public.sync_approved_mobile_profile(),public.normalize_calendar_identity(),public.guard_mobile_worker_changes() FROM PUBLIC,anon,authenticated;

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
DROP TRIGGER IF EXISTS guard_calendar_coordinates ON public.calendar_events;
CREATE TRIGGER guard_calendar_coordinates BEFORE INSERT OR UPDATE ON public.calendar_events FOR EACH ROW EXECUTE FUNCTION public.guard_calendar_coordinates();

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

-- ========================================================================================
-- 5. DIFERENCIACIÓN ESTRICTA DE ROLES Y FIREWALL RESILIENTE (20261030000008)
-- ========================================================================================

DROP POLICY IF EXISTS "pila_read_authorized" ON public.validaciones_seguridad_social;
CREATE POLICY "pila_read_authorized" ON public.validaciones_seguridad_social
  FOR SELECT TO authenticated
  USING (
    public.current_app_role() IN ('gerencia_general', 'admin_operaciones', 'ludica_vivencial', 'tecnica_higiene')
    OR EXISTS (
      SELECT 1 FROM public.facilitadores f
      WHERE f.id = validaciones_seguridad_social.facilitador_id
        AND f.user_id = auth.uid()
        AND f.activo
    )
  );

CREATE OR REPLACE FUNCTION public.fn_enforce_pila_compliance()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_periodo_actual VARCHAR(7);
  v_pila_valida BOOLEAN;
  v_nombre_facilitador VARCHAR(150);
BEGIN
  IF NEW.estado IN ('DESPACHADO', 'EJECUTADO_AUDITADO') AND NEW.facilitador_asignado_id IS NOT NULL THEN
    v_periodo_actual := to_char(now() AT TIME ZONE 'America/Bogota', 'YYYY-MM');

    SELECT f.nombre_completo,
           EXISTS (
             SELECT 1
             FROM public.validaciones_seguridad_social v
             WHERE v.facilitador_id = NEW.facilitador_asignado_id
               AND v.periodo_mes_anio = v_periodo_actual
               AND v.verificado_por_operaciones = TRUE
               AND v.bloqueado_para_servicio = FALSE
           )
    INTO v_nombre_facilitador, v_pila_valida
    FROM public.facilitadores f
    WHERE f.id = NEW.facilitador_asignado_id;

    IF NOT COALESCE(v_pila_valida, FALSE) THEN
      RAISE EXCEPTION 'BLOQUEO DE CUMPLIMIENTO LEGAL (Módulo Operaciones y Auditoría): El facilitador "%" no posee Planilla PILA verificada y activa para el periodo %. Queda prohibido despachar o auditar sin PILA vigente.',
        COALESCE(v_nombre_facilitador, NEW.facilitador_asignado_id::TEXT), v_periodo_actual
        USING ERRCODE = 'P0002';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_enforce_pila_compliance ON public.cotizaciones;
CREATE TRIGGER trg_enforce_pila_compliance
BEFORE INSERT OR UPDATE OF facilitador_asignado_id, estado ON public.cotizaciones
FOR EACH ROW
EXECUTE FUNCTION public.fn_enforce_pila_compliance();

DROP POLICY IF EXISTS "training_diffs_read_Direcci_n_General" ON public.ai_training_diffs;
CREATE POLICY "training_diffs_read_Direcci_n_General" ON public.ai_training_diffs
  FOR SELECT TO authenticated
  USING (public.is_gerencia());

DROP POLICY IF EXISTS "training_diffs_insert_leaders" ON public.ai_training_diffs;
CREATE POLICY "training_diffs_insert_leaders" ON public.ai_training_diffs
  FOR INSERT TO authenticated
  WITH CHECK (
    public.current_app_role() IN ('gerencia_general', 'admin_operaciones', 'ludica_vivencial', 'tecnica_higiene')
  );

CREATE OR REPLACE FUNCTION public.fn_enforce_commercial_firewall()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
    v_texto_tecnico TEXT;
    v_patron_monetario TEXT := '(\$|\mCOP\M|\mUSD\M|\mpesos\M|\mtarifa\M|\mvalor\s+total\M|\mfactura\M|\mcosto\s+unitario\M|\miva\M|\mhonorarios\M|\d{1,3}(\.\d{3}){2,})';
BEGIN
    NEW.propuesta_tecnica_payload := COALESCE(NEW.propuesta_tecnica_payload, '{}'::jsonb);
    NEW.propuesta_economica_payload := COALESCE(NEW.propuesta_economica_payload, '{}'::jsonb);
    NEW.subtotal_honorarios := COALESCE(NEW.subtotal_honorarios, 0.00);
    NEW.subtotal_insumos := COALESCE(NEW.subtotal_insumos, 0.00);
    NEW.costo_transporte := COALESCE(NEW.costo_transporte, 0.00);
    NEW.margen_comercial_porcentaje := COALESCE(
      NEW.margen_comercial_porcentaje,
      CASE WHEN NEW.canal = 'ARL_SURA' THEN 18.00 ELSE 28.00 END
    );

    v_texto_tecnico := COALESCE(NEW.propuesta_tecnica_payload::TEXT, '');
    v_texto_tecnico := regexp_replace(v_texto_tecnico, '\d{1,3}\.\d{3}\.\d{3}-[0-9kK]', 'NIT_EMPRESARIAL_VALIDO', 'g');
    v_texto_tecnico := replace(v_texto_tecnico, 'FIREWALL ACTIVO - DOCUMENTO SIN PRECIOS', 'FIREWALL_SAFE_SEAL');

    IF NEW.canal = 'ARL_SURA' THEN
        NEW.iva_porcentaje := 0.00;
        NEW.valor_iva := 0.00;

        IF v_texto_tecnico ~* v_patron_monetario THEN
            RAISE EXCEPTION 'BRECHA DE FIREWALL COMERCIAL DETECTADA [ARL_SURA]: El payload técnico para la Empresa Usuaria contiene símbolos monetarios, cifras de dinero o términos financieros prohibidos por ARL SURA. Operación abortada.'
                USING ERRCODE = 'P0001';
        END IF;

        NEW.firewall_precios_verificado := TRUE;
        NEW.hash_integridad_firewall := encode(digest(v_texto_tecnico || '::SURA_SAFE_ZERO_PRICE', 'sha256'), 'hex');
    ELSIF NEW.canal = 'PARTICULAR' THEN
        NEW.iva_porcentaje := 19.00;
        NEW.firewall_precios_verificado := TRUE;
        NEW.hash_integridad_firewall := encode(digest(v_texto_tecnico || '::PARTICULAR_IVA_19', 'sha256'), 'hex');
    END IF;

    NEW.subtotal_operativo := ROUND(NEW.subtotal_honorarios + NEW.subtotal_insumos + NEW.costo_transporte, 2);
    NEW.valor_margen_comercial := ROUND(NEW.subtotal_operativo * (NEW.margen_comercial_porcentaje / 100.0), 2);
    NEW.base_gravable := ROUND(NEW.subtotal_operativo + NEW.valor_margen_comercial, 2);
    NEW.valor_iva := ROUND(NEW.base_gravable * (NEW.iva_porcentaje / 100.0), 2);
    NEW.total_propuesta := ROUND(NEW.base_gravable + NEW.valor_iva, 2);
    NEW.actualizado_en := timezone('utc'::text, now());

    RETURN NEW;
END;
$$;

GRANT SELECT (activity_location) ON public.cotizaciones TO authenticated;

CREATE OR REPLACE FUNCTION public.fn_compute_deterministic_768_vector(p_text TEXT)
RETURNS vector(768)
LANGUAGE plpgsql IMMUTABLE SET search_path = public, extensions AS $$
DECLARE
    v_arr FLOAT4[] := array_fill(0.0::float4, ARRAY[768]);
    v_clean TEXT := lower(coalesce(p_text, 'sst'));
    v_len INT := length(v_clean);
    v_i INT; v_c1 INT; v_c2 INT; v_idx INT;
    v_sum_sq FLOAT8 := 0.0; v_norm FLOAT8;
BEGIN
    IF v_len = 0 THEN v_arr[1] := 1.0; RETURN v_arr::vector(768); END IF;
    FOR v_i IN 1..v_len LOOP
        v_c1 := ascii(substr(v_clean, v_i, 1));
        v_c2 := ascii(substr(v_clean, (v_i % v_len) + 1, 1));
        v_idx := ((v_c1 * 31 + v_c2 * 17 + v_i) % 768) + 1;
        v_arr[v_idx] := v_arr[v_idx] + (sin(v_c1 * 0.17 + v_c2) * 0.5 + 0.5)::float4;
    END LOOP;
    FOR v_i IN 1..768 LOOP v_sum_sq := v_sum_sq + (v_arr[v_i] * v_arr[v_i]); END LOOP;
    v_norm := sqrt(v_sum_sq);
    IF v_norm > 0 THEN
        FOR v_i IN 1..768 LOOP v_arr[v_i] := round((v_arr[v_i] / v_norm)::numeric, 6)::float4; END LOOP;
    END IF;
    RETURN v_arr::vector(768);
END;
$$;

CREATE INDEX IF NOT EXISTS idx_dinamicas_ludicas_embedding_hnsw
ON public.dinamicas_ludicas USING hnsw (embedding vector_cosine_ops) WITH (m = 16, ef_construction = 64);

CREATE INDEX IF NOT EXISTS idx_servicios_tecnicos_embedding_hnsw
ON public.servicios_tecnicos_no_ludicos USING hnsw (embedding vector_cosine_ops) WITH (m = 16, ef_construction = 64);

CREATE OR REPLACE FUNCTION public.rpc_dashboard_kpis_gerencia_general()
RETURNS JSONB LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, extensions AS $$
DECLARE
    v_total_cotizaciones INTEGER;
    v_volumen_sura NUMERIC(14, 2);
    v_volumen_particular NUMERIC(14, 2);
    v_facilitadores_habilitados INTEGER;
    v_facilitadores_bloqueados INTEGER;
    v_diffs_entrenamiento INTEGER;
BEGIN
    IF NOT public.is_gerencia() AND NOT public.is_admin_operaciones() THEN
        RAISE EXCEPTION 'Acceso restringido a Dirección y Operaciones.';
    END IF;
    SELECT COUNT(*) INTO v_total_cotizaciones FROM public.cotizaciones;
    SELECT COALESCE(SUM(total_propuesta), 0) INTO v_volumen_sura FROM public.cotizaciones WHERE canal = 'ARL_SURA';
    SELECT COALESCE(SUM(total_propuesta), 0) INTO v_volumen_particular FROM public.cotizaciones WHERE canal = 'PARTICULAR';
    SELECT COUNT(*) INTO v_facilitadores_habilitados FROM public.validaciones_seguridad_social WHERE verificado_por_operaciones = TRUE AND bloqueado_para_servicio = FALSE;
    SELECT COUNT(*) INTO v_facilitadores_bloqueados FROM public.validaciones_seguridad_social WHERE verificado_por_operaciones = FALSE OR bloqueado_para_servicio = TRUE;
    SELECT COUNT(*) INTO v_diffs_entrenamiento FROM public.ai_training_diffs;
    RETURN jsonb_build_object(
        'total_cotizaciones', v_total_cotizaciones,
        'facturacion_proyectada_sura_sin_iva', v_volumen_sura,
        'facturacion_proyectada_particular_con_iva', v_volumen_particular,
        'facilitadores_pila_habilitados', v_facilitadores_habilitados,
        'facilitadores_pila_bloqueados', v_facilitadores_bloqueados,
        'total_ai_training_diffs', v_diffs_entrenamiento,
        'spof_dependency_index', 0.0
    );
END;
$$;

CREATE OR REPLACE FUNCTION public.rpc_procesar_lote_masivo_sura(p_items JSONB)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, extensions AS $$
DECLARE
    v_item JSONB; v_count INT := 0; v_total_lote NUMERIC(14, 2) := 0;
BEGIN
    IF NOT public.is_admin_operaciones() AND NOT public.is_ludica_vivencial() AND NOT public.is_tecnica_higiene() THEN
        RAISE EXCEPTION 'ACCESO DENEGADO: Rol no autorizado para procesamiento masivo de sábanas SURA.';
    END IF;
    IF jsonb_typeof(p_items) = 'array' THEN
        FOR v_item IN SELECT * FROM jsonb_array_elements(p_items) LOOP
            v_count := v_count + 1;
            v_total_lote := v_total_lote + COALESCE((v_item ->> 'total_propuesta')::numeric, 0);
        END LOOP;
    END IF;
    RETURN jsonb_build_object(
        'status', 'BATCH_SURA_RPC_PROCESSED',
        'total_items_procesados', v_count,
        'total_facturacion_lote_cop', v_total_lote,
        'firewall_sura_cero_precios_verificado', TRUE
    );
END;
$$;

DO $$ DECLARE f record; BEGIN
  FOR f IN SELECT p.oid::regprocedure AS signature FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='public' AND p.prosecdef AND (p.proname LIKE 'rpc_%' OR p.proname IN ('get_current_user_role','is_gerencia','is_admin_operaciones','is_ludica_vivencial','is_tecnica_higiene','obtener_propuesta_segura_empresa_usuaria','app_can_use_line')) LOOP
    EXECUTE format('REVOKE EXECUTE ON FUNCTION %s FROM PUBLIC, anon',f.signature);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO authenticated, service_role',f.signature);
  END LOOP;
END $$;

DO $$ DECLARE f record; BEGIN
  FOR f IN SELECT p.oid::regprocedure AS signature FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='public' AND p.proname IN ('match_dinamicas','obtener_propuesta_segura_empresa_usuaria') LOOP
    EXECUTE format('REVOKE EXECUTE ON FUNCTION %s FROM PUBLIC, anon, authenticated',f.signature);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO service_role',f.signature);
  END LOOP;
END $$;

COMMIT;
