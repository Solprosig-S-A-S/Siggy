-- ==============================================================================
-- SIGGY SST & SOLPROSIG CALENDARIO: MIGRACIÓN 20261106000005
-- PLAN LOGÍSTICO, INVENTARIO OPERATIVO Y LISTA DE COMPRAS SINTETIZADA POR IA
-- Base de Datos: https://igwefspvbawowzukbmkx.supabase.co
-- ==============================================================================

BEGIN;

CREATE TABLE IF NOT EXISTS public.logistica_ordenes_insumos (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    consecutivo_cotizacion TEXT NOT NULL UNIQUE,
    empresa_nombre TEXT NOT NULL,
    tematica_sst TEXT,
    aforo_personas INT DEFAULT 20,
    duracion_horas NUMERIC DEFAULT 2,
    facilitador_id TEXT,
    facilitador_nombre TEXT,
    lugar_direccion TEXT,
    resumen_ejecutivo_ia TEXT,
    items_comprar JSONB DEFAULT '[]'::jsonb NOT NULL,
    items_llevar JSONB DEFAULT '[]'::jsonb NOT NULL,
    checklist_operativo JSONB DEFAULT '[]'::jsonb NOT NULL,
    presupuesto_total_compras NUMERIC DEFAULT 0 NOT NULL,
    estado_plan TEXT DEFAULT 'LISTO_PARA_EMPAQUE' NOT NULL,
    generado_por TEXT DEFAULT 'GEMINI_AI' NOT NULL,
    creado_en TIMESTAMPTZ DEFAULT NOW() NOT NULL,
    actualizado_en TIMESTAMPTZ DEFAULT NOW() NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_logistica_consecutivo ON public.logistica_ordenes_insumos(consecutivo_cotizacion);
CREATE INDEX IF NOT EXISTS idx_logistica_empresa ON public.logistica_ordenes_insumos(empresa_nombre);
CREATE INDEX IF NOT EXISTS idx_logistica_estado ON public.logistica_ordenes_insumos(estado_plan);

-- RLS
ALTER TABLE public.logistica_ordenes_insumos ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "logistica_ordenes_insumos_read" ON public.logistica_ordenes_insumos;
CREATE POLICY "logistica_ordenes_insumos_read"
    ON public.logistica_ordenes_insumos
    FOR SELECT
    TO public
    USING (true);

DROP POLICY IF EXISTS "logistica_ordenes_insumos_write" ON public.logistica_ordenes_insumos;
CREATE POLICY "logistica_ordenes_insumos_write"
    ON public.logistica_ordenes_insumos
    FOR ALL
    TO public
    USING (true)
    WITH CHECK (true);

-- Realtime
DO $$
BEGIN
  BEGIN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.logistica_ordenes_insumos;
  EXCEPTION WHEN duplicate_object THEN
    NULL;
  END;
END $$;

COMMIT;
