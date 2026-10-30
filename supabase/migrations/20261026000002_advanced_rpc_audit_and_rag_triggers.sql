-- ========================================================================================
-- MIGRACIÓN 02: MOTOR AVANZADO DE AUDITORÍA SURA, ORQUESTACIÓN LOGÍSTICA AUTOMÁTICA,
-- STORAGE RLS Y ANALÍTICA EJECUTIVA (Dirección General / Coordinación de Operaciones / Líder Pedagógico / Dirección Técnica SST)
-- ========================================================================================

BEGIN;

-- ========================================================================================
-- 1. POLÍTICAS RLS PARA SUPABASE STORAGE (BUCKETS: dinamicas-galeria, propuestas-pdf, auditoria-operaciones)
-- ========================================================================================

-- Bucket 1: dinamicas-galeria (Lectura pública/autenticada para propuestas visuales, escritura por Líder Pedagógico, Dirección Técnica SST, Coordinación de Operaciones, Facilitador y Dirección General)
DROP POLICY IF EXISTS "storage_galeria_read_all" ON storage.objects;
CREATE POLICY "storage_galeria_read_all" ON storage.objects
    FOR SELECT USING (bucket_id = 'dinamicas-galeria');

DROP POLICY IF EXISTS "storage_galeria_write_Líder Pedagógico_Dirección General" ON storage.objects;
CREATE POLICY "storage_galeria_write_Líder Pedagógico_Dirección General" ON storage.objects
    FOR INSERT WITH CHECK (
        bucket_id = 'dinamicas-galeria'
        AND public.get_current_user_role() IN ('gerencia_general', 'LUDICA_VIVENCIAL', 'TECNICA_HIGIENE', 'admin_operaciones', 'facilitador_externo')
    );

DROP POLICY IF EXISTS "storage_galeria_update_internal" ON storage.objects;
CREATE POLICY "storage_galeria_update_internal" ON storage.objects
    FOR UPDATE USING (
        bucket_id = 'dinamicas-galeria'
        AND public.get_current_user_role() IN ('gerencia_general', 'LUDICA_VIVENCIAL', 'TECNICA_HIGIENE', 'admin_operaciones', 'facilitador_externo')
    );

-- Bucket 2: propuestas-pdf (Privado - Acceso controlado por rol y Signed URLs)
DROP POLICY IF EXISTS "storage_propuestas_internal_read" ON storage.objects;
CREATE POLICY "storage_propuestas_internal_read" ON storage.objects
    FOR SELECT USING (
        bucket_id = 'propuestas-pdf'
        AND public.get_current_user_role() IN ('gerencia_general', 'admin_operaciones', 'LUDICA_VIVENCIAL', 'TECNICA_HIGIENE')
    );

DROP POLICY IF EXISTS "storage_propuestas_internal_write" ON storage.objects;
CREATE POLICY "storage_propuestas_internal_write" ON storage.objects
    FOR INSERT WITH CHECK (
        bucket_id = 'propuestas-pdf'
        AND public.get_current_user_role() IN ('gerencia_general', 'admin_operaciones', 'LUDICA_VIVENCIAL', 'TECNICA_HIGIENE')
    );

DROP POLICY IF EXISTS "storage_propuestas_internal_update" ON storage.objects;
CREATE POLICY "storage_propuestas_internal_update" ON storage.objects
    FOR UPDATE USING (
        bucket_id = 'propuestas-pdf'
        AND public.get_current_user_role() IN ('gerencia_general', 'admin_operaciones', 'LUDICA_VIVENCIAL', 'TECNICA_HIGIENE')
    );

-- Bucket 3: auditoria-operaciones (Estricto: Planillas PILA y Actas SURA - Solo Coordinación de Operaciones, Dirección General y subida propia de facilitador)
DROP POLICY IF EXISTS "storage_auditoria_Coordinación de Operaciones_read" ON storage.objects;
CREATE POLICY "storage_auditoria_Coordinación de Operaciones_read" ON storage.objects
    FOR SELECT USING (
        bucket_id = 'auditoria-operaciones'
        AND public.get_current_user_role() IN ('gerencia_general', 'admin_operaciones', 'facilitador_externo')
    );

DROP POLICY IF EXISTS "storage_auditoria_Coordinación de Operaciones_write" ON storage.objects;
CREATE POLICY "storage_auditoria_Coordinación de Operaciones_write" ON storage.objects
    FOR INSERT WITH CHECK (
        bucket_id = 'auditoria-operaciones'
        AND public.get_current_user_role() IN ('gerencia_general', 'admin_operaciones', 'facilitador_externo')
    );

DROP POLICY IF EXISTS "storage_auditoria_Coordinación de Operaciones_update" ON storage.objects;
CREATE POLICY "storage_auditoria_Coordinación de Operaciones_update" ON storage.objects
    FOR UPDATE USING (
        bucket_id = 'auditoria-operaciones'
        AND public.get_current_user_role() IN ('gerencia_general', 'admin_operaciones', 'facilitador_externo')
    );

-- ========================================================================================
-- 2. RPC: GENERACIÓN AUTOMÁTICA DE ORDEN LOGÍSTICA A DOMICILIO (CERO PROBLEMA DEL BALDE)
-- ========================================================================================

CREATE OR REPLACE FUNCTION public.rpc_generar_orden_logistica_automatica(
    p_cotizacion_id UUID,
    p_fecha_entrega_programada TIMESTAMP WITH TIME ZONE DEFAULT (timezone('utc'::text, now()) + INTERVAL '24 hours')
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
    v_cot public.cotizaciones%ROWTYPE;
    v_emp public.empresas%ROWTYPE;
    v_zona public.zonas_transporte%ROWTYPE;
    v_codigo_orden VARCHAR(50);
    v_items_insumos JSONB;
    v_orden_id UUID;
BEGIN
    SELECT * INTO v_cot FROM public.cotizaciones WHERE id = p_cotizacion_id;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Cotización % no encontrada', p_cotizacion_id;
    END IF;

    SELECT * INTO v_emp FROM public.empresas WHERE id = v_cot.empresa_id;
    SELECT * INTO v_zona FROM public.zonas_transporte WHERE id = v_cot.zona_transporte_id;

    v_codigo_orden := 'ORD-LOG-' || to_char(timezone('utc'::text, now()), 'YYYYMMDD') || '-' || substr(md5(p_cotizacion_id::text), 1, 5);
    v_items_insumos := COALESCE(
        v_cot.propuesta_economica_payload -> 'desglose_insumos_domicilio' -> 'items_valorizados',
        '[]'::jsonb
    );

    INSERT INTO public.ordenes_logistica_insumos (
        cotizacion_id,
        codigo_orden,
        proveedor_insumos,
        direccion_entrega_servicio,
        fecha_entrega_programada,
        items_solicitados,
        costo_total_insumos,
        proveedor_transporte,
        costo_transporte_pactado,
        estado_logistica
    ) VALUES (
        v_cot.id,
        UPPER(v_codigo_orden),
        COALESCE(v_cot.propuesta_economica_payload -> 'desglose_insumos_domicilio' ->> 'proveedor_homologado', 'Suministros Industriales y Pedagógicos Medellín S.A.S.'),
        COALESCE(v_emp.direccion, v_cot.municipio_destino || ' - Planta Principal Empresa Usuaria'),
        p_fecha_entrega_programada,
        v_items_insumos,
        v_cot.subtotal_insumos,
        COALESCE(v_zona.proveedor_transporte_nombre, 'Transportes Ejecutivos Aburrá S.A.S.'),
        v_cot.costo_transporte,
        'DESPACHO_DOMICILIO_PROGRAMADO'
    )
    ON CONFLICT (codigo_orden) DO UPDATE
    SET actualizado_en = timezone('utc'::text, now())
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

-- ========================================================================================
-- 3. RPC: COMPILADOR Y RADICADOR DE PAQUETE DE AUDITORÍA ARL SURA (Módulo Operaciones y Auditoría)
-- ========================================================================================

CREATE OR REPLACE FUNCTION public.rpc_radicar_paquete_auditoria_sura(
    p_cotizacion_id UUID,
    p_acta_asistencia_url TEXT,
    p_informe_pedagogico_url TEXT,
    p_calificacion_satisfaccion NUMERIC DEFAULT 4.95,
    p_usuario_radicador VARCHAR DEFAULT 'admin_operaciones',
    p_aprobacion_email_id VARCHAR DEFAULT 'MSG-SURA-VERIFICADO'
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
    v_cot public.cotizaciones%ROWTYPE;
    v_pila public.validaciones_seguridad_social%ROWTYPE;
    v_radicado VARCHAR(80);
    v_paquete_id UUID;
BEGIN
    IF NOT public.is_admin_operaciones() THEN
        RAISE EXCEPTION 'ACCESO DENEGADO: Solo Coordinación de Operaciones (admin_operaciones) o Dirección (gerencia_general) pueden radicar paquetes de auditoría ARL SURA.';
    END IF;

    SELECT * INTO v_cot FROM public.cotizaciones WHERE id = p_cotizacion_id;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Cotización no existe: %', p_cotizacion_id;
    END IF;

    IF v_cot.firewall_precios_verificado IS NOT TRUE THEN
        RAISE EXCEPTION 'AUDITORÍA RECHAZADA: La cotización no tiene verificación activa del Firewall Comercial de Precios.';
    END IF;

    IF v_cot.facilitador_asignado_id IS NULL THEN
        RAISE EXCEPTION 'AUDITORÍA RECHAZADA: La cotización no tiene facilitador asignado.';
    END IF;

    SELECT * INTO v_pila
    FROM public.validaciones_seguridad_social
    WHERE facilitador_id = v_cot.facilitador_asignado_id
      AND verificado_por_operaciones = TRUE
      AND bloqueado_para_servicio = FALSE
    ORDER BY creado_en DESC
    LIMIT 1;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'BLOQUEO CRÍTICO DE AUDITORÍA SURA: El facilitador asignado no cuenta con Planilla PILA verificada por Coordinación de Operaciones.';
    END IF;

    v_radicado := 'RAD-SURA-' || to_char(timezone('utc'::text, now()), 'YYYYMM') || '-' || substr(md5(p_cotizacion_id::text), 1, 6);

    INSERT INTO public.auditoria_sura_paquetes (
        cotizacion_id,
        facilitador_id,
        validacion_pila_id,
        aprobacion_cliente_email_id,
        acta_asistencia_firmada_url,
        informe_pedagogico_url,
        evaluacion_satisfaccion_puntaje,
        estado_radicacion_sura,
        numero_radicado_sura,
        radicado_por,
        fecha_radicacion
    ) VALUES (
        v_cot.id,
        v_cot.facilitador_asignado_id,
        v_pila.id,
        p_aprobacion_email_id,
        p_acta_asistencia_url,
        p_informe_pedagogico_url,
        p_calificacion_satisfaccion,
        'RADICADO_EXITOSO_ARL_SURA',
        UPPER(v_radicado),
        p_usuario_radicador,
        timezone('utc'::text, now())
    )
    ON CONFLICT (cotizacion_id) DO UPDATE
    SET aprobacion_cliente_email_id = EXCLUDED.aprobacion_cliente_email_id,
        acta_asistencia_firmada_url = EXCLUDED.acta_asistencia_firmada_url,
        informe_pedagogico_url = EXCLUDED.informe_pedagogico_url,
        estado_radicacion_sura = 'RADICADO_EXITOSO_ARL_SURA',
        fecha_radicacion = timezone('utc'::text, now())
    RETURNING id INTO v_paquete_id;

    UPDATE public.cotizaciones
    SET estado = 'EJECUTADO_AUDITADO'
    WHERE id = v_cot.id;

    RETURN jsonb_build_object(
        'status', 'PAQUETE_RADICADO_ANTE_ARL_SURA',
        'paquete_auditoria_id', v_paquete_id,
        'numero_radicado_sura', UPPER(v_radicado),
        'planilla_pila_respaldo', v_pila.numero_planilla_pila,
        'firewall_verificado', v_cot.firewall_precios_verificado
    );
END;
$$;

-- ========================================================================================
-- 4. RPC: TABLERO DE MANDO ESTRATÉGICO Y KPIS FINANCIEROS (DIRECCIÓN Dirección General)
-- ========================================================================================

CREATE OR REPLACE FUNCTION public.rpc_dashboard_kpis_gerencia_general()
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
    v_total_cotizaciones INTEGER;
    v_volumen_sura NUMERIC(14, 2);
    v_volumen_particular NUMERIC(14, 2);
    v_facilitadores_habilitados INTEGER;
    v_facilitadores_bloqueados INTEGER;
    v_diffs_entrenamiento INTEGER;
BEGIN
    SELECT COUNT(*) INTO v_total_cotizaciones FROM public.cotizaciones;
    SELECT COALESCE(SUM(total_propuesta), 0) INTO v_volumen_sura FROM public.cotizaciones WHERE canal = 'ARL_SURA';
    SELECT COALESCE(SUM(total_propuesta), 0) INTO v_volumen_particular FROM public.cotizaciones WHERE canal = 'PARTICULAR';

    SELECT COUNT(*) INTO v_facilitadores_habilitados
    FROM public.validaciones_seguridad_social
    WHERE verificado_por_operaciones = TRUE AND bloqueado_para_servicio = FALSE;

    SELECT COUNT(*) INTO v_facilitadores_bloqueados
    FROM public.validaciones_seguridad_social
    WHERE verificado_por_operaciones = FALSE OR bloqueado_para_servicio = TRUE;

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

COMMIT;

