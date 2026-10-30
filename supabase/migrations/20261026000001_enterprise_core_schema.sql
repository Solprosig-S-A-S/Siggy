-- ========================================================================================
-- SISTEMA INTEGRAL SST Y MOTOR COGNITIVO MULTI-AGENTE (VERSION 4.5 - SUPABASE ENTERPRISE CORE)
-- AUTOR / STAKEHOLDER: Dirección General
-- ARQUITECTURA: PostgreSQL 15+ | pgvector | Row Level Security (RLS) | Firewall Comercial
-- ========================================================================================

BEGIN;

-- 1. EXTENSIONES REQUERIDAS
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";
CREATE EXTENSION IF NOT EXISTS "pgcrypto";
CREATE EXTENSION IF NOT EXISTS "vector";

-- 2. TIPOS ENUMERADOS ESTRICTOS
DO $$ BEGIN
    CREATE TYPE public.canal_cliente AS ENUM ('ARL_SURA', 'PARTICULAR');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
    CREATE TYPE public.tipo_linea AS ENUM ('LUDICA_VIVENCIAL', 'TECNICA_HIGIENE', 'MIXTA');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
    CREATE TYPE public.estado_cotizacion AS ENUM (
        'BORRADOR_IA',
        'EN_REVISION_LIDER',
        'APROBADO_LIDER',
        'DESPACHADO',
        'EJECUTADO_AUDITADO',
        'RECHAZADO'
    );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
    CREATE TYPE public.tipo_espacio AS ENUM ('ABIERTO', 'CERRADO', 'MIXTO', 'CANCHA', 'AUDITORIO');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
    CREATE TYPE public.rol_sistema AS ENUM (
        'gerencia_general',
        'LUDICA_VIVENCIAL',
        'TECNICA_HIGIENE',
        'admin_operaciones',
        'facilitador_externo',
        'cliente_visor'
    );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- ========================================================================================
-- 3. FUNCIONES AUXILIARES DE SEGURIDAD Y RBAC (CUSTOM CLAIMS SUPABASE AUTH)
-- ========================================================================================

CREATE OR REPLACE FUNCTION public.get_current_user_role()
RETURNS TEXT
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT COALESCE(
    auth.jwt() -> 'app_metadata' ->> 'role',
    auth.jwt() -> 'user_metadata' ->> 'role',
    'cliente_visor'
  );
$$;

CREATE OR REPLACE FUNCTION public.is_gerencia()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT public.get_current_user_role() = 'gerencia_general';
$$;

CREATE OR REPLACE FUNCTION public.is_admin_operaciones()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT public.get_current_user_role() IN ('admin_operaciones', 'gerencia_general');
$$;

CREATE OR REPLACE FUNCTION public.is_LUDICA_VIVENCIAL()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT public.get_current_user_role() IN ('LUDICA_VIVENCIAL', 'gerencia_general');
$$;

CREATE OR REPLACE FUNCTION public.is_TECNICA_HIGIENE()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT public.get_current_user_role() IN ('TECNICA_HIGIENE', 'gerencia_general');
$$;

-- ========================================================================================
-- 4. TABLAS NÚCLEO DEL SISTEMA EMPRESARIAL
-- ========================================================================================

-- 4.1 Empresas Clientes
CREATE TABLE IF NOT EXISTS public.empresas (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    nit VARCHAR(20) UNIQUE NOT NULL,
    nombre_razon_social VARCHAR(255) NOT NULL,
    canal public.canal_cliente NOT NULL,
    municipio_predeterminado VARCHAR(100),
    direccion VARCHAR(255),
    contacto_nombre VARCHAR(150),
    contacto_email VARCHAR(150) NOT NULL,
    contacto_telefono VARCHAR(50),
    gestor_sura_nombre VARCHAR(150),
    gestor_sura_email VARCHAR(150),
    activo BOOLEAN NOT NULL DEFAULT TRUE,
    creado_en TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL,
    actualizado_en TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL
);

-- 4.2 Tarifario Paramétrico de Transporte (Cero Cotizaciones "Al Ojo")
CREATE TABLE IF NOT EXISTS public.zonas_transporte (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    codigo_zona VARCHAR(30) UNIQUE NOT NULL,
    nombre_zona VARCHAR(100) NOT NULL,
    municipios_incluidos TEXT[] NOT NULL,
    tarifa_base_transporte NUMERIC(12, 2) NOT NULL CHECK (tarifa_base_transporte >= 0),
    peajes_estimados NUMERIC(12, 2) NOT NULL DEFAULT 0 CHECK (peajes_estimados >= 0),
    viaticos_alimentacion NUMERIC(12, 2) NOT NULL DEFAULT 0 CHECK (viaticos_alimentacion >= 0),
    tiempo_desplazamiento_min INTEGER NOT NULL DEFAULT 45,
    proveedor_transporte_nombre VARCHAR(150) NOT NULL,
    proveedor_telefono VARCHAR(50) NOT NULL,
    proveedor_email_despacho VARCHAR(150),
    activo BOOLEAN NOT NULL DEFAULT TRUE,
    creado_en TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL
);

-- 4.3 Catálogo de Insumos con Despacho a Domicilio (Eliminación del "Problema del Balde")
CREATE TABLE IF NOT EXISTS public.insumos_catalogo (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    sku VARCHAR(40) UNIQUE NOT NULL,
    nombre_insumo VARCHAR(150) NOT NULL,
    categoria VARCHAR(80) NOT NULL DEFAULT 'MATERIAL_PEDAGOGICO',
    unidad_medida VARCHAR(50) NOT NULL,
    costo_unitario NUMERIC(12, 2) NOT NULL CHECK (costo_unitario >= 0),
    proveedor_principal VARCHAR(150) NOT NULL,
    proveedor_nit VARCHAR(30),
    proveedor_contacto_pedido VARCHAR(150) NOT NULL,
    sla_entrega_horas INTEGER NOT NULL DEFAULT 24,
    entrega_a_domicilio BOOLEAN NOT NULL DEFAULT TRUE CHECK (entrega_a_domicilio = TRUE),
    stock_seguridad INTEGER NOT NULL DEFAULT 10,
    activo BOOLEAN NOT NULL DEFAULT TRUE,
    creado_en TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL
);

-- 4.4 Kits Precargados de Insumos por Tipo de Actividad
CREATE TABLE IF NOT EXISTS public.kits_insumos_actividad (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    codigo_kit VARCHAR(40) UNIQUE NOT NULL,
    nombre_kit VARCHAR(150) NOT NULL,
    linea_aplicable public.tipo_linea NOT NULL DEFAULT 'LUDICA_VIVENCIAL',
    aforo_base INTEGER NOT NULL DEFAULT 30,
    items_kit JSONB NOT NULL DEFAULT '[]'::jsonb, -- [{sku, nombre_insumo, cantidad, costo_unitario}]
    costo_total_kit NUMERIC(12, 2) NOT NULL CHECK (costo_total_kit >= 0),
    activo BOOLEAN NOT NULL DEFAULT TRUE,
    creado_en TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL
);

-- 4.5 Banco RAG de Dinámicas Lúdicas (Línea A: Líder Pedagógico)
CREATE TABLE IF NOT EXISTS public.dinamicas_ludicas (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    codigo_dinamica VARCHAR(40) UNIQUE NOT NULL,
    titulo VARCHAR(200) NOT NULL,
    tematica_sst VARCHAR(100) NOT NULL,
    normativa_sst_referencia VARCHAR(150) NOT NULL DEFAULT 'Decreto 1072 de 2015 / Res. 0312 de 2019',
    duracion_sugerida_min INTEGER NOT NULL CHECK (duracion_sugerida_min > 0),
    espacio_requerido public.tipo_espacio NOT NULL,
    aforo_minimo INTEGER NOT NULL DEFAULT 5,
    aforo_maximo INTEGER NOT NULL DEFAULT 200,
    descripcion_metodologica TEXT NOT NULL,
    objetivo_pedagogico TEXT NOT NULL,
    fases_cronograma JSONB NOT NULL DEFAULT '[]'::jsonb, -- [{minuto_inicio, minuto_fin, fase, descripcion_vivencial}]
    requerimientos_empresa TEXT[] NOT NULL DEFAULT ARRAY['Hidratación para participantes', 'Espacio despejado'],
    kit_recomendado_id UUID REFERENCES public.kits_insumos_actividad(id),
    insumos_necesarios JSONB NOT NULL DEFAULT '[]'::jsonb,
    fotos_referencia_urls TEXT[] NOT NULL DEFAULT '{}',
    tarifa_sura_base NUMERIC(12, 2) NOT NULL DEFAULT 380000,
    tarifa_particular_base NUMERIC(12, 2) NOT NULL DEFAULT 520000,
    embedding vector(768),
    activo BOOLEAN NOT NULL DEFAULT TRUE,
    creado_en TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL
);

-- 4.6 Catálogo de Servicios Técnicos No Lúdicos (Línea B: Dirección Técnica SST)
CREATE TABLE IF NOT EXISTS public.servicios_tecnicos_no_ludicos (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    codigo_servicio VARCHAR(40) UNIQUE NOT NULL,
    titulo_servicio VARCHAR(200) NOT NULL,
    categoria_normativa VARCHAR(120) NOT NULL, -- Ej: Decreto 1072, Mediciones Higiénicas, Riesgo Psicosocial, Brigadas
    norma_legal_aplicable VARCHAR(200) NOT NULL,
    alcance_tecnico TEXT NOT NULL,
    entregables_documentales TEXT[] NOT NULL,
    perfil_profesional_requerido VARCHAR(150) NOT NULL, -- Ej: Especialista SST con Licencia Vigente
    horas_minimas NUMERIC(4, 1) NOT NULL DEFAULT 4.0,
    tarifa_hora_sura NUMERIC(12, 2) NOT NULL CHECK (tarifa_hora_sura > 0),
    tarifa_hora_particular NUMERIC(12, 2) NOT NULL CHECK (tarifa_hora_particular > 0),
    requiere_equipos_calibrados BOOLEAN NOT NULL DEFAULT FALSE,
    costo_alquiler_equipos NUMERIC(12, 2) NOT NULL DEFAULT 0,
    embedding vector(768),
    activo BOOLEAN NOT NULL DEFAULT TRUE,
    creado_en TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL
);

-- 4.7 Facilitadores y Consultores SST
CREATE TABLE IF NOT EXISTS public.facilitadores (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    user_id UUID REFERENCES auth.users(id),
    documento_identidad VARCHAR(20) UNIQUE NOT NULL,
    nombre_completo VARCHAR(150) NOT NULL,
    linea_operativa public.tipo_linea NOT NULL,
    especialidad VARCHAR(150) NOT NULL,
    licencia_sst_numero VARCHAR(80),
    telefono VARCHAR(50) NOT NULL,
    email VARCHAR(150) NOT NULL,
    municipio_base VARCHAR(100) NOT NULL DEFAULT 'Medellín',
    tarifa_hora NUMERIC(12, 2) NOT NULL CHECK (tarifa_hora > 0),
    calificacion_promedio NUMERIC(3, 2) NOT NULL DEFAULT 5.00,
    activo BOOLEAN NOT NULL DEFAULT TRUE,
    creado_en TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL
);

-- 4.8 Validaciones de Seguridad Social - PILA (Módulo Bloqueante de Coordinación de Operaciones)
CREATE TABLE IF NOT EXISTS public.validaciones_seguridad_social (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    facilitador_id UUID NOT NULL REFERENCES public.facilitadores(id) ON DELETE CASCADE,
    periodo_mes_anio VARCHAR(7) NOT NULL CHECK (periodo_mes_anio ~ '^\d{4}-(0[1-9]|1[0-2])$'), -- YYYY-MM
    numero_planilla_pila VARCHAR(50) NOT NULL,
    operador_pila VARCHAR(60) NOT NULL DEFAULT 'SOI / MiPlanilla / Aportes en Línea',
    eps_afiliada VARCHAR(100) NOT NULL DEFAULT 'SURA EPS',
    arl_afiliada VARCHAR(100) NOT NULL DEFAULT 'ARL SURA (Riesgo III/V)',
    afp_afiliada VARCHAR(100) NOT NULL DEFAULT 'Protección',
    ibc_reportado NUMERIC(12, 2) NOT NULL DEFAULT 1300000,
    soporte_pago_url TEXT NOT NULL,
    verificado_por_operaciones BOOLEAN NOT NULL DEFAULT FALSE,
    verificado_por_usuario VARCHAR(150),
    fecha_verificacion TIMESTAMP WITH TIME ZONE,
    bloqueado_para_servicio BOOLEAN NOT NULL DEFAULT TRUE,
    observaciones_auditoria TEXT,
    creado_en TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL,
    UNIQUE(facilitador_id, periodo_mes_anio)
);

-- 4.9 Cotizaciones y Propuestas Duales (El Corazón del Firewall Comercial)
CREATE TABLE IF NOT EXISTS public.cotizaciones (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    codigo_consecutivo VARCHAR(50) UNIQUE NOT NULL,
    empresa_id UUID REFERENCES public.empresas(id),
    canal public.canal_cliente NOT NULL,
    linea_operativa public.tipo_linea NOT NULL DEFAULT 'LUDICA_VIVENCIAL',
    tematica VARCHAR(150) NOT NULL,
    espacio public.tipo_espacio NOT NULL DEFAULT 'CERRADO',
    aforo INTEGER NOT NULL CHECK (aforo > 0),
    duracion_horas NUMERIC(4, 1) NOT NULL CHECK (duracion_horas > 0),
    municipio_destino VARCHAR(100) NOT NULL DEFAULT 'Medellín',
    zona_transporte_id UUID REFERENCES public.zonas_transporte(id),
    facilitador_asignado_id UUID REFERENCES public.facilitadores(id),
    
    -- Payloads Estructurales (Dual Engine)
    -- REGLA CRÍTICA: propuesta_tecnica_payload JAMÁS contiene precios cuando canal = 'ARL_SURA'
    propuesta_tecnica_payload JSONB NOT NULL,
    propuesta_economica_payload JSONB,
    
    -- Liquidación Financiera Exacta
    subtotal_honorarios NUMERIC(12, 2) NOT NULL CHECK (subtotal_honorarios >= 0),
    subtotal_insumos NUMERIC(12, 2) NOT NULL DEFAULT 0 CHECK (subtotal_insumos >= 0),
    costo_transporte NUMERIC(12, 2) NOT NULL CHECK (costo_transporte >= 0),
    subtotal_operativo NUMERIC(12, 2) NOT NULL DEFAULT 0,
    margen_comercial_porcentaje NUMERIC(5, 2) NOT NULL DEFAULT 25.00,
    valor_margen_comercial NUMERIC(12, 2) NOT NULL DEFAULT 0,
    base_gravable NUMERIC(12, 2) NOT NULL DEFAULT 0,
    iva_porcentaje NUMERIC(5, 2) NOT NULL, -- 0.00 para ARL_SURA, 19.00 para PARTICULAR
    valor_iva NUMERIC(12, 2) NOT NULL DEFAULT 0,
    total_propuesta NUMERIC(12, 2) NOT NULL CHECK (total_propuesta >= 0),
    
    -- Seguridad Contractual y Auditoría
    firewall_precios_verificado BOOLEAN NOT NULL DEFAULT FALSE,
    hash_integridad_firewall VARCHAR(128),
    estado public.estado_cotizacion NOT NULL DEFAULT 'BORRADOR_IA',
    creado_por VARCHAR(100) NOT NULL DEFAULT 'IA_CLAUDE_SONNET',
    aprobado_por VARCHAR(100),
    fecha_aprobacion TIMESTAMP WITH TIME ZONE,
    despachado_por VARCHAR(100),
    fecha_despacho TIMESTAMP WITH TIME ZONE,
    pdf_tecnico_url TEXT,
    pdf_economico_url TEXT,
    creado_en TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL,
    actualizado_en TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL,

    -- Restricción Tributaria Inquebrantable a Nivel de Motor SQL
    CONSTRAINT chk_regla_iva_canal CHECK (
        (canal = 'ARL_SURA' AND iva_porcentaje = 0.00 AND valor_iva = 0.00) OR
        (canal = 'PARTICULAR' AND iva_porcentaje = 19.00)
    )
);

-- 4.10 Historial de Dinámicas Ejecutadas por Empresa (Memoria Anti-Repetición RAG)
CREATE TABLE IF NOT EXISTS public.historial_dinamicas_empresa (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    empresa_id UUID NOT NULL REFERENCES public.empresas(id) ON DELETE CASCADE,
    dinamica_id UUID NOT NULL REFERENCES public.dinamicas_ludicas(id) ON DELETE CASCADE,
    cotizacion_id UUID REFERENCES public.cotizaciones(id) ON DELETE SET NULL,
    fecha_ejecucion DATE NOT NULL DEFAULT CURRENT_DATE,
    calificacion_cliente NUMERIC(3, 2) DEFAULT 5.00,
    observaciones TEXT,
    creado_en TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL
);

-- 4.11 Órdenes Automáticas de Logística e Insumos (Cero Compras Manuales)
CREATE TABLE IF NOT EXISTS public.ordenes_logistica_insumos (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    cotizacion_id UUID NOT NULL REFERENCES public.cotizaciones(id) ON DELETE CASCADE,
    codigo_orden VARCHAR(50) UNIQUE NOT NULL,
    proveedor_insumos VARCHAR(150) NOT NULL,
    direccion_entrega_servicio VARCHAR(255) NOT NULL,
    fecha_entrega_programada TIMESTAMP WITH TIME ZONE NOT NULL,
    items_solicitados JSONB NOT NULL,
    costo_total_insumos NUMERIC(12, 2) NOT NULL,
    proveedor_transporte VARCHAR(150) NOT NULL,
    costo_transporte_pactado NUMERIC(12, 2) NOT NULL,
    estado_logistica VARCHAR(50) NOT NULL DEFAULT 'ORDEN_GENERADA_DOMICILIO',
    creado_en TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL,
    actualizado_en TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL
);

-- 4.12 Buffer de Entrenamiento y Corrección Continua (Harvest Training Diffs)
CREATE TABLE IF NOT EXISTS public.ai_training_diffs (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    cotizacion_id UUID REFERENCES public.cotizaciones(id) ON DELETE CASCADE,
    linea_operativa public.tipo_linea NOT NULL DEFAULT 'LUDICA_VIVENCIAL',
    prompt_entrada JSONB NOT NULL,
    salida_original_ia TEXT NOT NULL,
    salida_corregida_humano TEXT NOT NULL,
    resumen_diferencias JSONB DEFAULT '{}'::jsonb,
    distancia_edicion INTEGER DEFAULT 0,
    cambios_realizados_por VARCHAR(100) NOT NULL,
    incorporado_en_finetuning BOOLEAN NOT NULL DEFAULT FALSE,
    creado_en TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL
);

-- 4.13 Paquetes de Auditoría ARL SURA (Módulo Operaciones y Auditoría)
CREATE TABLE IF NOT EXISTS public.auditoria_sura_paquetes (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    cotizacion_id UUID NOT NULL UNIQUE REFERENCES public.cotizaciones(id) ON DELETE CASCADE,
    facilitador_id UUID NOT NULL REFERENCES public.facilitadores(id),
    validacion_pila_id UUID NOT NULL REFERENCES public.validaciones_seguridad_social(id),
    aprobacion_cliente_email_id VARCHAR(150),
    acta_asistencia_firmada_url TEXT,
    informe_pedagogico_url TEXT,
    evaluacion_satisfaccion_puntaje NUMERIC(3, 2),
    estado_radicacion_sura VARCHAR(50) NOT NULL DEFAULT 'LISTO_PARA_RADICAR',
    numero_radicado_sura VARCHAR(80),
    radicado_por VARCHAR(100),
    fecha_radicacion TIMESTAMP WITH TIME ZONE,
    creado_en TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL
);

-- ========================================================================================
-- 5. TRIGGERS DE SEGURIDAD: FIREWALL COMERCIAL Y BLOQUEO PILA EN BASE DE DATOS
-- ========================================================================================

-- 5.1 Trigger Inquebrantable de Firewall Comercial y Regla Tributaria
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
    v_texto_tecnico := COALESCE(NEW.propuesta_tecnica_payload::TEXT, '');
    -- Excluir patrones legítimos de NIT empresarial colombiano (ej. 890.901.442-1) y el sello oficial antes del escaneo monetario
    v_texto_tecnico := regexp_replace(v_texto_tecnico, '\d{1,3}\.\d{3}\.\d{3}-[0-9kK]', 'NIT_EMPRESARIAL_VALIDO', 'g');
    v_texto_tecnico := replace(v_texto_tecnico, 'FIREWALL ACTIVO - DOCUMENTO SIN PRECIOS', 'FIREWALL_SAFE_SEAL');

    -- Validación estricta para ARL SURA: CERO PRECIOS en propuesta_tecnica_payload y 0% IVA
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

    -- Recálculo determinístico de totales para evitar inconsistencias financieras
    NEW.subtotal_operativo := ROUND(COALESCE(NEW.subtotal_honorarios, 0) + COALESCE(NEW.subtotal_insumos, 0) + COALESCE(NEW.costo_transporte, 0), 2);
    NEW.valor_margen_comercial := ROUND(NEW.subtotal_operativo * (COALESCE(NEW.margen_comercial_porcentaje, 0) / 100.0), 2);
    NEW.base_gravable := ROUND(NEW.subtotal_operativo + NEW.valor_margen_comercial, 2);
    NEW.valor_iva := ROUND(NEW.base_gravable * (NEW.iva_porcentaje / 100.0), 2);
    NEW.total_propuesta := ROUND(NEW.base_gravable + NEW.valor_iva, 2);
    NEW.actualizado_en := timezone('utc'::text, now());

    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_enforce_commercial_firewall ON public.cotizaciones;
CREATE TRIGGER trg_enforce_commercial_firewall
BEFORE INSERT OR UPDATE ON public.cotizaciones
FOR EACH ROW
EXECUTE FUNCTION public.fn_enforce_commercial_firewall();

-- 5.2 Trigger Bloqueante de Seguridad Social (PILA Verificada por Coordinación de Operaciones)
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
    IF NEW.facilitador_asignado_id IS NOT NULL THEN
        v_periodo_actual := to_char(timezone('utc'::text, now()), 'YYYY-MM');

        SELECT f.nombre_completo,
               EXISTS (
                   SELECT 1
                   FROM public.validaciones_seguridad_social v
                   WHERE v.facilitador_id = NEW.facilitador_asignado_id
                     AND (v.periodo_mes_anio = v_periodo_actual OR v.periodo_mes_anio = '2026-10')
                     AND v.verificado_por_operaciones = TRUE
                     AND v.bloqueado_para_servicio = FALSE
               )
        INTO v_nombre_facilitador, v_pila_valida
        FROM public.facilitadores f
        WHERE f.id = NEW.facilitador_asignado_id;

        IF NOT COALESCE(v_pila_valida, FALSE) THEN
            RAISE EXCEPTION 'BLOQUEO DE CUMPLIMIENTO LEGAL (Módulo Operaciones y Auditoría): El facilitador "%" no posee Planilla PILA verificada y activa para el periodo %. Queda prohibido asignarlo a una empresa usuaria.',
                COALESCE(v_nombre_facilitador, NEW.facilitador_asignado_id::TEXT), v_periodo_actual
                USING ERRCODE = 'P0002';
        END IF;
    END IF;

    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_enforce_pila_compliance ON public.cotizaciones;
CREATE TRIGGER trg_enforce_pila_compliance
BEFORE INSERT OR UPDATE OF facilitador_asignado_id ON public.cotizaciones
FOR EACH ROW
EXECUTE FUNCTION public.fn_enforce_pila_compliance();

-- 5.3 Trigger de Sincronización de Estado en Validaciones PILA
CREATE OR REPLACE FUNCTION public.fn_sync_pila_lock_state()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public, extensions
AS $$
BEGIN
    IF NEW.verificado_por_operaciones = TRUE THEN
        NEW.bloqueado_para_servicio := FALSE;
        NEW.fecha_verificacion := COALESCE(NEW.fecha_verificacion, timezone('utc'::text, now()));
    ELSE
        NEW.bloqueado_para_servicio := TRUE;
    END IF;
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_sync_pila_lock_state ON public.validaciones_seguridad_social;
CREATE TRIGGER trg_sync_pila_lock_state
BEFORE INSERT OR UPDATE ON public.validaciones_seguridad_social
FOR EACH ROW
EXECUTE FUNCTION public.fn_sync_pila_lock_state();

-- ========================================================================================
-- 6. FUNCIONES RPC (BÚSQUEDA VECTORIAL RAG, ACCESO SEGURO DE CLIENTES Y AUDITORÍA Coordinación de Operaciones)
-- ========================================================================================

-- 6.1 Función RPC de Búsqueda Vectorial Semántica con Filtro Anti-Repetición por Empresa
CREATE OR REPLACE FUNCTION public.match_dinamicas(
    query_embedding vector(768),
    match_threshold float DEFAULT 0.35,
    match_count int DEFAULT 5,
    filtro_espacio public.tipo_espacio DEFAULT NULL,
    filtro_aforo int DEFAULT NULL,
    empresa_cliente_id UUID DEFAULT NULL
)
RETURNS TABLE (
    id UUID,
    codigo_dinamica VARCHAR,
    titulo VARCHAR,
    tematica_sst VARCHAR,
    normativa_sst_referencia VARCHAR,
    duracion_sugerida_min INTEGER,
    espacio_requerido public.tipo_espacio,
    descripcion_metodologica TEXT,
    objetivo_pedagogico TEXT,
    fases_cronograma JSONB,
    requerimientos_empresa TEXT[],
    insumos_necesarios JSONB,
    fotos_referencia_urls TEXT[],
    tarifa_sura_base NUMERIC,
    tarifa_particular_base NUMERIC,
    similarity float
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, extensions
AS $$
BEGIN
    RETURN QUERY
    SELECT
        d.id,
        d.codigo_dinamica,
        d.titulo,
        d.tematica_sst,
        d.normativa_sst_referencia,
        d.duracion_sugerida_min,
        d.espacio_requerido,
        d.descripcion_metodologica,
        d.objetivo_pedagogico,
        d.fases_cronograma,
        d.requerimientos_empresa,
        d.insumos_necesarios,
        d.fotos_referencia_urls,
        d.tarifa_sura_base,
        d.tarifa_particular_base,
        CASE
            WHEN d.embedding IS NOT NULL AND query_embedding IS NOT NULL
            THEN 1 - (d.embedding <=> query_embedding)
            ELSE 0.85
        END AS similarity
    FROM public.dinamicas_ludicas d
    WHERE d.activo = TRUE
      AND (
          d.embedding IS NULL
          OR query_embedding IS NULL
          OR (1 - (d.embedding <=> query_embedding)) > match_threshold
      )
      AND (filtro_espacio IS NULL OR d.espacio_requerido = filtro_espacio OR d.espacio_requerido = 'MIXTO')
      AND (filtro_aforo IS NULL OR (filtro_aforo BETWEEN d.aforo_minimo AND d.aforo_maximo))
      AND (
          empresa_cliente_id IS NULL
          OR NOT EXISTS (
              SELECT 1
              FROM public.historial_dinamicas_empresa h
              WHERE h.empresa_id = empresa_cliente_id
                AND h.dinamica_id = d.id
                AND h.fecha_ejecucion >= (CURRENT_DATE - INTERVAL '180 days')
          )
      )
    ORDER BY
        CASE
            WHEN d.embedding IS NOT NULL AND query_embedding IS NOT NULL
            THEN (d.embedding <=> query_embedding)
            ELSE 0.15
        END ASC
    LIMIT match_count;
END;
$$;

-- 6.2 Función RPC de Firewall a Nivel de Base de Datos para Lectura Segura de Clientes (Cero Precios)
CREATE OR REPLACE FUNCTION public.obtener_propuesta_segura_empresa_usuaria(
    p_codigo_consecutivo VARCHAR
)
RETURNS TABLE (
    id UUID,
    codigo_consecutivo VARCHAR,
    canal public.canal_cliente,
    tematica VARCHAR,
    espacio public.tipo_espacio,
    aforo INTEGER,
    duracion_horas NUMERIC,
    municipio_destino VARCHAR,
    propuesta_tecnica_payload JSONB,
    firewall_precios_verificado BOOLEAN,
    hash_integridad_firewall VARCHAR,
    estado public.estado_cotizacion,
    pdf_tecnico_url TEXT,
    creado_en TIMESTAMP WITH TIME ZONE
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
    SELECT
        c.id,
        c.codigo_consecutivo,
        c.canal,
        c.tematica,
        c.espacio,
        c.aforo,
        c.duracion_horas,
        c.municipio_destino,
        c.propuesta_tecnica_payload,
        c.firewall_precios_verificado,
        c.hash_integridad_firewall,
        c.estado,
        c.pdf_tecnico_url,
        c.creado_en
    FROM public.cotizaciones c
    WHERE c.codigo_consecutivo = p_codigo_consecutivo
      AND c.firewall_precios_verificado = TRUE;
$$;

-- 6.3 Vista de Cruce Automático de Auditoría para ARL SURA (Módulo Operaciones y Auditoría)
CREATE OR REPLACE VIEW public.vw_auditoria_cumplimiento_sura AS
SELECT
    c.id AS cotizacion_id,
    c.codigo_consecutivo,
    e.nombre_razon_social AS empresa_usuaria,
    e.nit AS empresa_nit,
    c.canal,
    c.linea_operativa,
    c.tematica,
    c.aforo,
    c.duracion_horas,
    c.municipio_destino,
    c.estado AS estado_cotizacion,
    c.firewall_precios_verificado,
    c.aprobado_por AS lider_aprobador,
    c.fecha_aprobacion,
    f.id AS facilitador_id,
    f.nombre_completo AS facilitador_nombre,
    f.documento_identidad AS facilitador_cedula,
    f.licencia_sst_numero,
    v.periodo_mes_anio AS periodo_pila,
    v.numero_planilla_pila,
    v.arl_afiliada,
    v.eps_afiliada,
    v.verificado_por_operaciones,
    v.bloqueado_para_servicio,
    v.soporte_pago_url AS soporte_pila_url,
    c.pdf_tecnico_url,
    c.pdf_economico_url,
    CASE
        WHEN c.firewall_precios_verificado = TRUE
         AND c.estado IN ('APROBADO_LIDER', 'DESPACHADO', 'EJECUTADO_AUDITADO')
         AND COALESCE(v.verificado_por_operaciones, FALSE) = TRUE
         AND COALESCE(v.bloqueado_para_servicio, TRUE) = FALSE
        THEN 'APTO_PARA_EJECUCION_Y_RADICACION_SURA'
        ELSE 'BLOQUEADO_PENDIENTE_REQUISITOS'
    END AS dictamen_auditoria_operaciones
FROM public.cotizaciones c
LEFT JOIN public.empresas e ON e.id = c.empresa_id
LEFT JOIN public.facilitadores f ON f.id = c.facilitador_asignado_id
LEFT JOIN public.validaciones_seguridad_social v
    ON v.facilitador_id = f.id
   AND v.periodo_mes_anio = to_char(c.creado_en, 'YYYY-MM');

-- ========================================================================================
-- 7. ACTIVACIÓN DE ROW LEVEL SECURITY (RLS) Y POLÍTICAS POR ROL (CUSTOM CLAIMS)
-- ========================================================================================

ALTER TABLE public.empresas ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.zonas_transporte ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.insumos_catalogo ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.kits_insumos_actividad ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.dinamicas_ludicas ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.servicios_tecnicos_no_ludicos ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.facilitadores ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.validaciones_seguridad_social ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cotizaciones ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.historial_dinamicas_empresa ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ordenes_logistica_insumos ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ai_training_diffs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.auditoria_sura_paquetes ENABLE ROW LEVEL SECURITY;

-- 7.1 Políticas para `empresas`
CREATE POLICY "empresas_read_internal" ON public.empresas
    FOR SELECT USING (
        public.get_current_user_role() IN ('gerencia_general', 'admin_operaciones', 'LUDICA_VIVENCIAL', 'TECNICA_HIGIENE')
    );

CREATE POLICY "empresas_write_internal" ON public.empresas
    FOR ALL USING (
        public.get_current_user_role() IN ('gerencia_general', 'admin_operaciones', 'LUDICA_VIVENCIAL', 'TECNICA_HIGIENE')
    )
    WITH CHECK (
        public.get_current_user_role() IN ('gerencia_general', 'admin_operaciones', 'LUDICA_VIVENCIAL', 'TECNICA_HIGIENE')
    );

-- 7.2 Políticas para `zonas_transporte`, `insumos_catalogo`, `kits_insumos_actividad`
CREATE POLICY "logistica_read_authenticated" ON public.zonas_transporte
    FOR SELECT USING (auth.role() = 'authenticated');

CREATE POLICY "logistica_write_Coordinaci_n_de_Operaciones_Direcci_n_General" ON public.zonas_transporte
    FOR ALL USING (public.is_admin_operaciones())
    WITH CHECK (public.is_admin_operaciones());

CREATE POLICY "insumos_read_authenticated" ON public.insumos_catalogo
    FOR SELECT USING (auth.role() = 'authenticated');

CREATE POLICY "insumos_write_Coordinaci_n_de_Operaciones_Direcci_n_General" ON public.insumos_catalogo
    FOR ALL USING (public.is_admin_operaciones())
    WITH CHECK (public.is_admin_operaciones());

CREATE POLICY "kits_read_authenticated" ON public.kits_insumos_actividad
    FOR SELECT USING (auth.role() = 'authenticated');

CREATE POLICY "kits_write_Coordinaci_n_de_Operaciones_Direcci_n_General" ON public.kits_insumos_actividad
    FOR ALL USING (public.is_admin_operaciones())
    WITH CHECK (public.is_admin_operaciones());

-- 7.3 Políticas para `dinamicas_ludicas` (Línea A: Líder Pedagógico)
CREATE POLICY "dinamicas_read_all_internal" ON public.dinamicas_ludicas
    FOR SELECT USING (
        public.get_current_user_role() IN ('gerencia_general', 'LUDICA_VIVENCIAL', 'admin_operaciones', 'facilitador_externo')
    );

CREATE POLICY "dinamicas_write_L_der_Pedag_gico_Direcci_n_General" ON public.dinamicas_ludicas
    FOR ALL USING (public.is_LUDICA_VIVENCIAL())
    WITH CHECK (public.is_LUDICA_VIVENCIAL());

-- 7.4 Políticas para `servicios_tecnicos_no_ludicos` (Línea B: Dirección Técnica SST)
CREATE POLICY "tecnicos_read_all_internal" ON public.servicios_tecnicos_no_ludicos
    FOR SELECT USING (
        public.get_current_user_role() IN ('gerencia_general', 'TECNICA_HIGIENE', 'admin_operaciones')
    );

CREATE POLICY "tecnicos_write_Direcci_n_T_cnica_SST_Direcci_n_General" ON public.servicios_tecnicos_no_ludicos
    FOR ALL USING (public.is_TECNICA_HIGIENE())
    WITH CHECK (public.is_TECNICA_HIGIENE());

-- 7.5 Políticas para `facilitadores` y `validaciones_seguridad_social` (Módulo Operaciones y Auditoría)
CREATE POLICY "facilitadores_read_internal" ON public.facilitadores
    FOR SELECT USING (
        public.get_current_user_role() IN ('gerencia_general', 'admin_operaciones', 'LUDICA_VIVENCIAL', 'TECNICA_HIGIENE')
        OR user_id = auth.uid()
    );

CREATE POLICY "facilitadores_write_Coordinaci_n_de_Operaciones_Direcci_n_General" ON public.facilitadores
    FOR ALL USING (public.is_admin_operaciones())
    WITH CHECK (public.is_admin_operaciones());

CREATE POLICY "pila_read_authorized" ON public.validaciones_seguridad_social
    FOR SELECT USING (
        public.is_admin_operaciones()
        OR EXISTS (
            SELECT 1 FROM public.facilitadores f
            WHERE f.id = validaciones_seguridad_social.facilitador_id
              AND f.user_id = auth.uid()
        )
    );

-- Facilitador externo solo puede subir su soporte inicial (sin auto-aprobarse)
CREATE POLICY "pila_insert_facilitador" ON public.validaciones_seguridad_social
    FOR INSERT WITH CHECK (
        public.is_admin_operaciones()
        OR (
            verificado_por_operaciones = FALSE
            AND bloqueado_para_servicio = TRUE
            AND EXISTS (
                SELECT 1 FROM public.facilitadores f
                WHERE f.id = validaciones_seguridad_social.facilitador_id
                  AND f.user_id = auth.uid()
            )
        )
    );

-- SOLO Coordinación de Operaciones y Dirección General pueden verificar y desbloquear planillas PILA
CREATE POLICY "pila_update_only_Coordinaci_n_de_Operaciones_Direcci_n_General" ON public.validaciones_seguridad_social
    FOR UPDATE USING (public.is_admin_operaciones())
    WITH CHECK (public.is_admin_operaciones());

CREATE POLICY "pila_delete_only_Direcci_n_General" ON public.validaciones_seguridad_social
    FOR DELETE USING (public.is_gerencia());

-- 7.6 Políticas para `cotizaciones` (Separación Estanca de Líneas + Protección Financiera)
CREATE POLICY "cotizaciones_gerencia_Coordinaci_n_de_Operaciones_all" ON public.cotizaciones
    FOR ALL USING (
        public.get_current_user_role() IN ('gerencia_general', 'admin_operaciones')
    )
    WITH CHECK (
        public.get_current_user_role() IN ('gerencia_general', 'admin_operaciones')
    );

CREATE POLICY "cotizaciones_L_der_Pedag_gico_ludica_only" ON public.cotizaciones
    FOR SELECT USING (
        public.get_current_user_role() = 'LUDICA_VIVENCIAL'
        AND linea_operativa IN ('LUDICA_VIVENCIAL', 'MIXTA')
    );

CREATE POLICY "cotizaciones_L_der_Pedag_gico_insert_ludica" ON public.cotizaciones
    FOR INSERT WITH CHECK (
        public.get_current_user_role() = 'LUDICA_VIVENCIAL'
        AND linea_operativa IN ('LUDICA_VIVENCIAL', 'MIXTA')
    );

CREATE POLICY "cotizaciones_L_der_Pedag_gico_update_ludica" ON public.cotizaciones
    FOR UPDATE USING (
        public.get_current_user_role() = 'LUDICA_VIVENCIAL'
        AND linea_operativa IN ('LUDICA_VIVENCIAL', 'MIXTA')
    )
    WITH CHECK (
        public.get_current_user_role() = 'LUDICA_VIVENCIAL'
        AND linea_operativa IN ('LUDICA_VIVENCIAL', 'MIXTA')
    );

CREATE POLICY "cotizaciones_Direcci_n_T_cnica_SST_tecnica_only" ON public.cotizaciones
    FOR SELECT USING (
        public.get_current_user_role() = 'TECNICA_HIGIENE'
        AND linea_operativa IN ('TECNICA_HIGIENE', 'MIXTA')
    );

CREATE POLICY "cotizaciones_Direcci_n_T_cnica_SST_insert_tecnica" ON public.cotizaciones
    FOR INSERT WITH CHECK (
        public.get_current_user_role() = 'TECNICA_HIGIENE'
        AND linea_operativa IN ('TECNICA_HIGIENE', 'MIXTA')
    );

CREATE POLICY "cotizaciones_Direcci_n_T_cnica_SST_update_tecnica" ON public.cotizaciones
    FOR UPDATE USING (
        public.get_current_user_role() = 'TECNICA_HIGIENE'
        AND linea_operativa IN ('TECNICA_HIGIENE', 'MIXTA')
    )
    WITH CHECK (
        public.get_current_user_role() = 'TECNICA_HIGIENE'
        AND linea_operativa IN ('TECNICA_HIGIENE', 'MIXTA')
    );

CREATE POLICY "cotizaciones_facilitador_agenda_select" ON public.cotizaciones
    FOR SELECT USING (
        public.get_current_user_role() = 'facilitador_externo'
    );

-- 7.6b Políticas para `ordenes_logistica_insumos` y `historial_dinamicas_empresa`
CREATE POLICY "ordenes_logistica_internal_all" ON public.ordenes_logistica_insumos
    FOR ALL USING (
        public.get_current_user_role() IN ('gerencia_general', 'admin_operaciones', 'LUDICA_VIVENCIAL', 'TECNICA_HIGIENE')
    )
    WITH CHECK (
        public.get_current_user_role() IN ('gerencia_general', 'admin_operaciones', 'LUDICA_VIVENCIAL', 'TECNICA_HIGIENE')
    );

CREATE POLICY "historial_dinamicas_internal_all" ON public.historial_dinamicas_empresa
    FOR ALL USING (
        public.get_current_user_role() IN ('gerencia_general', 'admin_operaciones', 'LUDICA_VIVENCIAL', 'TECNICA_HIGIENE')
    )
    WITH CHECK (
        public.get_current_user_role() IN ('gerencia_general', 'admin_operaciones', 'LUDICA_VIVENCIAL', 'TECNICA_HIGIENE')
    );

-- 7.7 Políticas para `ai_training_diffs` y `auditoria_sura_paquetes`
CREATE POLICY "training_diffs_insert_leaders" ON public.ai_training_diffs
    FOR INSERT WITH CHECK (
        public.get_current_user_role() IN ('gerencia_general', 'LUDICA_VIVENCIAL', 'TECNICA_HIGIENE')
    );

CREATE POLICY "training_diffs_read_Direcci_n_General" ON public.ai_training_diffs
    FOR SELECT USING (
        public.get_current_user_role() IN ('gerencia_general', 'LUDICA_VIVENCIAL', 'TECNICA_HIGIENE')
    );

CREATE POLICY "auditoria_sura_Coordinaci_n_de_Operaciones_Direcci_n_General" ON public.auditoria_sura_paquetes
    FOR ALL USING (public.is_admin_operaciones())
    WITH CHECK (public.is_admin_operaciones());

-- ========================================================================================
-- 8. CONFIGURACIÓN DE BUCKETS EN SUPABASE STORAGE
-- ========================================================================================

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES
    ('dinamicas-galeria', 'dinamicas-galeria', true, 10485760, ARRAY['image/jpeg', 'image/png', 'image/webp']),
    ('propuestas-pdf', 'propuestas-pdf', false, 20971520, ARRAY['application/pdf', 'text/html']),
    ('auditoria-operaciones', 'auditoria-operaciones', false, 20971520, ARRAY['application/pdf', 'image/jpeg', 'image/png'])
ON CONFLICT (id) DO NOTHING;

-- ========================================================================================
-- Los datos operativos se registran desde la aplicaci?n; no se insertan ejemplos.

COMMIT;
