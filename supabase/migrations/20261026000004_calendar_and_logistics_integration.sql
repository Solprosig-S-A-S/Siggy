-- ==============================================================================
-- SIGGY SST & SOLPROSIG CALENDARIO: UNIFICACIÓN Y MIGRACIÓN 04
-- MÓDULO DE CALENDARIO OPERATIVO, EVENTOS DE CAMPO, INVENTARIO Y REPROGRAMACIONES
-- Base de Datos Unificada: https://igwefspvbawowzukbmkx.supabase.co
-- ==============================================================================

BEGIN;

-- 1. EXTENSIÓN UUID
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- 2. TIPOS ENUM OPERACIONALES (Idempotentes)
DO $$ BEGIN
    CREATE TYPE user_role AS ENUM ('admin', 'coordinator', 'worker');
EXCEPTION
    WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
    CREATE TYPE event_status AS ENUM ('pending', 'confirmed', 'in_progress', 'completed', 'cancelled', 'scheduled');
EXCEPTION
    WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
    CREATE TYPE activity_category AS ENUM ('ludica_arl', 'capacitacion', 'pausa_activa', 'reunion_coordinacion', 'inspeccion', 'auditoria', 'despacho');
EXCEPTION
    WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
    CREATE TYPE item_condition AS ENUM ('perfect', 'used', 'damaged', 'lost', 'excellent', 'good', 'fair');
EXCEPTION
    WHEN duplicate_object THEN null;
END $$;

-- 3. TABLA DE EMPRESAS CLIENTES / SEDES ARL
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

-- 4. TABLA PRINCIPAL DE EVENTOS DE CALENDARIO OPERATIVO
-- Vincula la agenda de campo con las cotizaciones generadas en Siggy y los facilitadores PILA
CREATE TABLE IF NOT EXISTS public.calendar_events (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    title TEXT NOT NULL,
    description TEXT,
    category activity_category DEFAULT 'ludica_arl' NOT NULL,
    client_id UUID REFERENCES public.client_companies(id) ON DELETE RESTRICT,
    company_name_snapshot TEXT,
    created_by UUID,
    assigned_worker_id UUID,
    assigned_worker_name TEXT,
    co_workers UUID[] DEFAULT '{}'::uuid[] NOT NULL,
    start_time TIMESTAMPTZ NOT NULL,
    end_time TIMESTAMPTZ NOT NULL,
    -- Vinculación directa con Siggy Core (Cotización origen si aplica)
    cotizacion_id UUID REFERENCES public.cotizaciones(id) ON DELETE SET NULL,
    consecutivo_siggy TEXT,
    -- Datos de localización física estándar Cartagena / Mamonal ($0 costo OSM)
    location_address TEXT NOT NULL,
    latitude DOUBLE PRECISION,
    longitude DOUBLE PRECISION,
    -- Control y estados
    is_locked_by_admin BOOLEAN DEFAULT FALSE NOT NULL,
    status event_status DEFAULT 'pending' NOT NULL,
    cancellation_reason TEXT,
    updated_at TIMESTAMPTZ DEFAULT NOW() NOT NULL,
    CONSTRAINT check_event_times CHECK (end_time > start_time)
);

-- Also support a database originally created by the Flutter calendar schema.
ALTER TABLE public.calendar_events ADD COLUMN IF NOT EXISTS company_name_snapshot text;
ALTER TABLE public.calendar_events ADD COLUMN IF NOT EXISTS assigned_worker_name text;
ALTER TABLE public.calendar_events ADD COLUMN IF NOT EXISTS cotizacion_id uuid REFERENCES public.cotizaciones(id) ON DELETE SET NULL;
ALTER TABLE public.calendar_events ADD COLUMN IF NOT EXISTS consecutivo_siggy text;
CREATE INDEX IF NOT EXISTS idx_calendar_events_time_range ON public.calendar_events(start_time, end_time);
CREATE INDEX IF NOT EXISTS idx_calendar_events_worker ON public.calendar_events(assigned_worker_id);
CREATE INDEX IF NOT EXISTS idx_calendar_events_client ON public.calendar_events(client_id);
CREATE INDEX IF NOT EXISTS idx_calendar_events_siggy ON public.calendar_events(consecutivo_siggy);

-- 5. TABLA DE INVENTARIO Y CHECKLIST DE DOTACIÓN POR EVENTO (Fases 1, 2 y 3)
CREATE TABLE IF NOT EXISTS public.event_inventory (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    event_id UUID REFERENCES public.calendar_events(id) ON DELETE CASCADE NOT NULL,
    item_name TEXT NOT NULL,
    sku_referencia TEXT,
    quantity_planned INT DEFAULT 1 NOT NULL,
    quantity_checked_out INT DEFAULT 0 NOT NULL,
    quantity_returned INT DEFAULT 0 NOT NULL,
    condition_on_return item_condition DEFAULT 'perfect' NOT NULL,
    notes TEXT,
    is_verified_by_worker BOOLEAN DEFAULT FALSE NOT NULL,
    updated_at TIMESTAMPTZ DEFAULT NOW() NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_event_inventory_event ON public.event_inventory(event_id);

-- 6. TABLA DE AUDITORÍA Y TRAZABILIDAD DE REPROGRAMACIONES (Event Reschedule Logs)
CREATE TABLE IF NOT EXISTS public.event_reschedule_logs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    event_id TEXT NOT NULL,
    event_title TEXT NOT NULL,
    company TEXT,
    facilitator_id TEXT,
    previous_date DATE NOT NULL,
    previous_start_time TIME NOT NULL,
    previous_end_time TIME NOT NULL,
    new_date DATE NOT NULL,
    new_start_time TIME NOT NULL,
    new_end_time TIME NOT NULL,
    rescheduled_by TEXT DEFAULT 'Administrador Operativo',
    reason TEXT DEFAULT 'Ajuste operativo de cronograma',
    created_at TIMESTAMPTZ DEFAULT NOW() NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_reschedule_event_id ON public.event_reschedule_logs(event_id);
CREATE INDEX IF NOT EXISTS idx_reschedule_created_at ON public.event_reschedule_logs(created_at DESC);

-- 7. ACTIVACIÓN DE RLS Y POLÍTICAS DE ACCESO
ALTER TABLE public.client_companies ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.calendar_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.event_inventory ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.event_reschedule_logs ENABLE ROW LEVEL SECURITY;

-- Políticas de lectura/escritura abiertas para usuarios autenticados y anon autorizados por clave API
DROP POLICY IF EXISTS "client_companies_all_access" ON public.client_companies;
CREATE POLICY "client_companies_all_access" ON public.client_companies FOR ALL USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "calendar_events_all_access" ON public.calendar_events;
CREATE POLICY "calendar_events_all_access" ON public.calendar_events FOR ALL USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "event_inventory_all_access" ON public.event_inventory;
CREATE POLICY "event_inventory_all_access" ON public.event_inventory FOR ALL USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "event_reschedule_logs_all_access" ON public.event_reschedule_logs;
CREATE POLICY "event_reschedule_logs_all_access" ON public.event_reschedule_logs FOR ALL USING (true) WITH CHECK (true);

-- 8. VINCULAR PUBLICACIÓN REALTIME DE SUPABASE
DO $$ BEGIN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.calendar_events;
EXCEPTION
    WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.event_inventory;
EXCEPTION
    WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.event_reschedule_logs;
EXCEPTION
    WHEN duplicate_object THEN null;
END $$;

-- Los datos operativos se registran desde la aplicaci?n; no se insertan ejemplos.

COMMIT;
