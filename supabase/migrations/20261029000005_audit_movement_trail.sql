-- ==============================================================================
-- SIGGY SST & SOLPROSIG: MIGRACIÓN 05 - TRAZABILIDAD Y RECORRIDO DE MOVIMIENTOS
-- Auditoría de movimientos de agenda, reagendamientos, cambios de estado y backlog
-- ==============================================================================

BEGIN;

-- 1. EXTENDER TABLA DE EVENT_RESCHEDULE_LOGS CON CAMPOS ENRIQUECIDOS
ALTER TABLE IF EXISTS public.event_reschedule_logs 
    ADD COLUMN IF NOT EXISTS action_type TEXT DEFAULT 'REPROGRAMACION',
    ADD COLUMN IF NOT EXISTS facilitator_name TEXT,
    ADD COLUMN IF NOT EXISTS details JSONB DEFAULT '{}'::jsonb;

-- 2. ASEGURAR QUE LAS COLUMNAS PREVIAS PUEDAN SER NULAS O TENER VALORES POR DEFECTO PARA NUEVOS TIPOS DE ACCIÓN
ALTER TABLE IF EXISTS public.event_reschedule_logs 
    ALTER COLUMN previous_date DROP NOT NULL,
    ALTER COLUMN previous_start_time DROP NOT NULL,
    ALTER COLUMN previous_end_time DROP NOT NULL,
    ALTER COLUMN new_date DROP NOT NULL,
    ALTER COLUMN new_start_time DROP NOT NULL,
    ALTER COLUMN new_end_time DROP NOT NULL;

-- 3. ÍNDICES DE ALTO RENDIMIENTO PARA CONSULTAS DE TRAZABILIDAD EN TIEMPO REAL
CREATE INDEX IF NOT EXISTS idx_reschedule_action_type ON public.event_reschedule_logs(action_type);
CREATE INDEX IF NOT EXISTS idx_reschedule_company ON public.event_reschedule_logs(company);
CREATE INDEX IF NOT EXISTS idx_reschedule_created_desc ON public.event_reschedule_logs(created_at DESC);

COMMIT;

