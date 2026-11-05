-- ========================================================================================
-- MIGRATION: 20261104000003_storage_lifecycle_and_retention_purge.sql
-- DESCRIPCIÓN: Política de ciclo de vida de almacenamiento y purga automática de soportes
-- pesados para cuentas de cobro liquidadas/pagadas (retención 60-90 días).
-- Preserva permanentemente el registro contable, auditoría, totales y firmas en PostgreSQL.
-- ========================================================================================

BEGIN;

-- 1. Agregar columnas de ciclo de vida y auditoría de purga
ALTER TABLE public.cuentas_cobro_facilitadores
    ADD COLUMN IF NOT EXISTS archivos_purgados boolean DEFAULT false NOT NULL,
    ADD COLUMN IF NOT EXISTS fecha_purga timestamptz;

-- 2. Índice parcial para escaneo ultrarrápido del cron / proceso de purga
CREATE INDEX IF NOT EXISTS idx_cuentas_cobro_retencion_purge
    ON public.cuentas_cobro_facilitadores (estado, creado_en)
    WHERE archivos_purgados = false;

-- 3. Función RPC de purga controlada con soporte para simulación (dry-run)
CREATE OR REPLACE FUNCTION public.purgar_soportes_cuentas_pagadas(
    p_retencion_dias integer DEFAULT 90,
    p_simulacion boolean DEFAULT false
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
    v_afectados integer := 0;
    v_cuentas_ids uuid[];
    v_cuentas_str text[];
    v_espacio_liberado_mb numeric;
BEGIN
    -- Validar umbral mínimo de seguridad (mínimo 30 días de retención para evitar borrados accidentales)
    IF p_retencion_dias < 30 THEN
        p_retencion_dias := 30;
    END IF;

    -- Identificar registros candidatos
    SELECT array_agg(id)
    INTO v_cuentas_str
    FROM public.cuentas_cobro_facilitadores
    WHERE estado IN ('PAGADA', 'APROBADA')
      AND archivos_purgados = false
      AND creado_en < (NOW() - (p_retencion_dias || ' days')::interval);

    v_afectados := COALESCE(array_length(v_cuentas_str, 1), 0);

    -- Estimación de espacio: promedio 12 MB por soporte pesado (imágenes de celular/PILA)
    v_espacio_liberado_mb := ROUND(v_afectados * 12.5, 2);

    IF NOT p_simulacion AND v_afectados > 0 THEN
        -- Ejecutar la purga: vaciar URLs de blobs pesados preservando metadatos y auditoría
        UPDATE public.cuentas_cobro_facilitadores
        SET soporte_cuenta_cobro_url = CASE 
                WHEN soporte_cuenta_cobro_url LIKE 'data:application/pdf;base64,%' THEN soporte_cuenta_cobro_url -- Preserva PDF vectorial compacto
                ELSE NULL 
            END,
            soporte_pila_url = NULL,
            archivos_adjuntos = '[]'::jsonb,
            archivos_purgados = true,
            fecha_purga = NOW(),
            observaciones_facilitador = COALESCE(observaciones_facilitador, '') || 
                ' [Soportes físicos purgados automáticamente tras ' || p_retencion_dias || ' días de retención contable.]'
        WHERE id = ANY(v_cuentas_str);

        -- Registrar en log de auditoría
        INSERT INTO public.auditoria_movimientos (
            accion,
            tabla_afectada,
            registro_id,
            datos_anteriores,
            datos_nuevos,
            usuario_id
        ) VALUES (
            'PURGA_STORAGE_RETENCION',
            'cuentas_cobro_facilitadores',
            '00000000-0000-0000-0000-000000000000'::uuid,
            jsonb_build_object('retencion_dias', p_retencion_dias, 'afectados', v_afectados),
            jsonb_build_object('espacio_liberado_estimado_mb', v_espacio_liberado_mb, 'fecha_purga', NOW()),
            '00000000-0000-0000-0000-000000000000'::uuid
        );
    END IF;

    RETURN jsonb_build_object(
        'status', 'success',
        'simulacion', p_simulacion,
        'dias_retencion', p_retencion_dias,
        'cuentas_afectadas', v_afectados,
        'espacio_liberado_estimado_mb', v_espacio_liberado_mb,
        'fecha_ejecucion', NOW()
    );
END;
$$;

-- 4. Permisos de ejecución
GRANT EXECUTE ON FUNCTION public.purgar_soportes_cuentas_pagadas(integer, boolean) TO authenticated;
GRANT EXECUTE ON FUNCTION public.purgar_soportes_cuentas_pagadas(integer, boolean) TO service_role;
GRANT EXECUTE ON FUNCTION public.purgar_soportes_cuentas_pagadas(integer, boolean) TO anon;

COMMIT;

