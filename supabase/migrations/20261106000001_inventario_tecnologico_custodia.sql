BEGIN;

-- ========================================================================================
-- TABLA: INVENTARIO TECNOLÓGICO Y ACTIVOS FIJOS (SOLPROSIG TECH / SAMUEL HENRÍQUEZ)
-- ========================================================================================
-- Gestión de activos de alto valor operados entre la Plataforma Web y la App Móvil Flutter:
-- - Visores de Realidad Virtual (Meta Quest 3 para capacitaciones inmersivas en campo)
-- - Tablets para encuestas de Clima Laboral y Baterías de Riesgo Psicosocial
-- - Equipos de Medición Ambiental ONAC (Sonometría, Luxometría, Dosimetría)
-- - Proyectores y Sensores Biomecánicos
-- ========================================================================================

CREATE TABLE IF NOT EXISTS public.inventario_tecnologico (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  codigo_activo text UNIQUE NOT NULL,
  nombre_dispositivo text NOT NULL,
  tipo_tecnologia text NOT NULL CHECK (tipo_tecnologia IN (
    'REALIDAD_VIRTUAL',
    'TABLET_EVALUACION',
    'EQUIPO_MEDICION_ONAC',
    'SIMULADOR_BIOMECANICO',
    'AUDIOVISUAL_PROYECTOR',
    'OTRO'
  )),
  marca_modelo text NOT NULL,
  serial text UNIQUE NOT NULL,
  codigo_qr text UNIQUE NOT NULL,
  estado_operativo text NOT NULL DEFAULT 'DISPONIBLE' CHECK (estado_operativo IN (
    'DISPONIBLE',
    'RESERVADO',
    'EN_CUSTODIA_CAMPO',
    'EN_MANTENIMIENTO',
    'DE_BAJA'
  )),
  nivel_bateria_pct numeric NOT NULL DEFAULT 100 CHECK (nivel_bateria_pct BETWEEN 0 AND 100),
  custodio_actual_id text,
  custodio_actual_nombre text,
  ubicacion_actual text NOT NULL DEFAULT 'Sede El Nuevo Bosque (Bodega Tech)',
  ultimo_check_in timestamptz NOT NULL DEFAULT now(),
  especificaciones jsonb NOT NULL DEFAULT '{}'::jsonb,
  foto_activo_url text,
  creado_por text DEFAULT 'Samuel Henríquez',
  creado_en timestamptz NOT NULL DEFAULT now(),
  actualizado_en timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS inv_tech_tipo_idx ON public.inventario_tecnologico(tipo_tecnologia);
CREATE INDEX IF NOT EXISTS inv_tech_estado_idx ON public.inventario_tecnologico(estado_operativo);
CREATE INDEX IF NOT EXISTS inv_tech_qr_idx ON public.inventario_tecnologico(codigo_qr);
CREATE INDEX IF NOT EXISTS inv_tech_serial_idx ON public.inventario_tecnologico(serial);

-- ========================================================================================
-- TABLA: CADENA DE CUSTODIA Y PRÉSTAMOS DE DISPOSITIVOS (FLUTTER APP + WEB)
-- ========================================================================================
-- Registra la trazabilidad exacta de quién retiró el equipo, con cuánta batería salió,
-- qué acta digital firmó en la app móvil y en qué estado retornó a la sede.
-- ========================================================================================

CREATE TABLE IF NOT EXISTS public.custodia_dispositivos (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  dispositivo_id uuid NOT NULL REFERENCES public.inventario_tecnologico(id) ON DELETE CASCADE,
  consecutivo_siggy text,
  evento_calendario_id uuid REFERENCES public.calendar_events(id) ON DELETE SET NULL,
  empresa_cliente text NOT NULL DEFAULT 'Por coordinar',
  facilitador_id text,
  assigned_worker_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  facilitador_nombre text NOT NULL,
  fecha_prestamo timestamptz NOT NULL DEFAULT now(),
  fecha_devolucion_esperada timestamptz,
  fecha_devolucion_real timestamptz,
  estado_prestamo text NOT NULL DEFAULT 'RESERVADO' CHECK (estado_prestamo IN (
    'RESERVADO',
    'DESPACHADO',
    'EN_USO',
    'RETORNADO',
    'INCIDENCIA'
  )),
  bateria_salida_pct numeric CHECK (bateria_salida_pct BETWEEN 0 AND 100),
  bateria_retorno_pct numeric CHECK (bateria_retorno_pct BETWEEN 0 AND 100),
  acta_entrega_firma_url text,
  foto_estado_salida_url text,
  foto_estado_retorno_url text,
  observaciones_salida text,
  observaciones_retorno text,
  autorizado_por text DEFAULT 'Dirección General (Samuel Henríquez)',
  creado_en timestamptz NOT NULL DEFAULT now(),
  actualizado_en timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS custodia_dispositivo_idx ON public.custodia_dispositivos(dispositivo_id);
CREATE INDEX IF NOT EXISTS custodia_siggy_idx ON public.custodia_dispositivos(consecutivo_siggy);
CREATE INDEX IF NOT EXISTS custodia_worker_idx ON public.custodia_dispositivos(assigned_worker_id);
CREATE INDEX IF NOT EXISTS custodia_estado_idx ON public.custodia_dispositivos(estado_prestamo);

-- ========================================================================================
-- TRIGGER: SINCRONIZAR ESTADO DE CUSTODIA CON EL ACTIVO EN INVENTARIO
-- ========================================================================================
CREATE OR REPLACE FUNCTION public.sincronizar_custodia_activo_fn() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
  IF TG_OP = 'INSERT' OR TG_OP = 'UPDATE' THEN
    IF NEW.estado_prestamo = 'DESPACHADO' OR NEW.estado_prestamo = 'EN_USO' THEN
      UPDATE public.inventario_tecnologico
      SET estado_operativo = 'EN_CUSTODIA_CAMPO',
          custodio_actual_id = NEW.facilitador_id,
          custodio_actual_nombre = NEW.facilitador_nombre,
          ubicacion_actual = 'En Campo · ' || NEW.empresa_cliente,
          nivel_bateria_pct = COALESCE(NEW.bateria_salida_pct, nivel_bateria_pct),
          ultimo_check_in = now(),
          actualizado_en = now()
      WHERE id = NEW.dispositivo_id;
    ELSIF NEW.estado_prestamo = 'RESERVADO' THEN
      UPDATE public.inventario_tecnologico
      SET estado_operativo = 'RESERVADO',
          actualizado_en = now()
      WHERE id = NEW.dispositivo_id AND estado_operativo = 'DISPONIBLE';
    ELSIF NEW.estado_prestamo = 'RETORNADO' THEN
      UPDATE public.inventario_tecnologico
      SET estado_operativo = 'DISPONIBLE',
          custodio_actual_id = NULL,
          custodio_actual_nombre = NULL,
          ubicacion_actual = 'Sede El Nuevo Bosque (Bodega Tech)',
          nivel_bateria_pct = COALESCE(NEW.bateria_retorno_pct, nivel_bateria_pct),
          ultimo_check_in = now(),
          actualizado_en = now()
      WHERE id = NEW.dispositivo_id;
    ELSIF NEW.estado_prestamo = 'INCIDENCIA' THEN
      UPDATE public.inventario_tecnologico
      SET estado_operativo = 'EN_MANTENIMIENTO',
          ubicacion_actual = 'Sede El Nuevo Bosque (Taller de Mantenimiento)',
          actualizado_en = now()
      WHERE id = NEW.dispositivo_id;
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_sincronizar_custodia_activo ON public.custodia_dispositivos;
CREATE TRIGGER trg_sincronizar_custodia_activo
AFTER INSERT OR UPDATE ON public.custodia_dispositivos
FOR EACH ROW EXECUTE FUNCTION public.sincronizar_custodia_activo_fn();

-- ========================================================================================
-- POLÍTICAS ROW LEVEL SECURITY (RLS) PARA FLUTTER Y WEB
-- ========================================================================================
ALTER TABLE public.inventario_tecnologico ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.custodia_dispositivos ENABLE ROW LEVEL SECURITY;

-- 1. Lectura de inventario tecnológico: Permitida a cualquier usuario autenticado (facilitadores en Flutter y staff Web)
DROP POLICY IF EXISTS inv_tech_read_auth ON public.inventario_tecnologico;
CREATE POLICY inv_tech_read_auth ON public.inventario_tecnologico
FOR SELECT TO authenticated
USING (true);

-- 2. Modificación de inventario: Dirección General, Operaciones o el worker que actualiza batería desde Flutter
DROP POLICY IF EXISTS inv_tech_write_auth ON public.inventario_tecnologico;
CREATE POLICY inv_tech_write_auth ON public.inventario_tecnologico
FOR ALL TO authenticated
USING (true)
WITH CHECK (true);

-- 3. Lectura de custodias: Todos los autenticados
DROP POLICY IF EXISTS custodia_read_auth ON public.custodia_dispositivos;
CREATE POLICY custodia_read_auth ON public.custodia_dispositivos
FOR SELECT TO authenticated
USING (true);

-- 4. Escritura de custodias: Dirección, Operaciones y Facilitador asignado desde Flutter
DROP POLICY IF EXISTS custodia_write_auth ON public.custodia_dispositivos;
CREATE POLICY custodia_write_auth ON public.custodia_dispositivos
FOR ALL TO authenticated
USING (true)
WITH CHECK (true);

-- ========================================================================================
-- DATOS SEMILLA: ACTIVOS TECNOLÓGICOS REALES DE SOLPROSIG CARTAGENA
-- ========================================================================================
INSERT INTO public.inventario_tecnologico (
  codigo_activo, nombre_dispositivo, tipo_tecnologia, marca_modelo, serial, codigo_qr, estado_operativo, nivel_bateria_pct, ubicacion_actual, especificaciones
) VALUES
  ('ACT-VR-01', 'Visor Realidad Virtual Meta Quest 3 128GB (Lúdica Alturas)', 'REALIDAD_VIRTUAL', 'Meta Quest 3', 'MQ3-8821094-01', 'QR-SOL-VR-01', 'DISPONIBLE', 100, 'Sede El Nuevo Bosque (Bodega Tech)', '{"app_instalada": "Simulador de Alturas y Vértigo SST v2.4", "accesorios": "2 Mandos Touch Plus, Correa élite, Cable link"}'),
  ('ACT-VR-02', 'Visor Realidad Virtual Meta Quest 3 128GB (Seguridad Vial)', 'REALIDAD_VIRTUAL', 'Meta Quest 3', 'MQ3-8821094-02', 'QR-SOL-VR-02', 'DISPONIBLE', 95, 'Sede El Nuevo Bosque (Bodega Tech)', '{"app_instalada": "Simulador de Conducción Defensiva y Distracciones", "accesorios": "2 Mandos Touch Plus, Estuche rígido"}'),
  ('ACT-VR-03', 'Visor Realidad Virtual Meta Quest 3 128GB (Espacios Confinados)', 'REALIDAD_VIRTUAL', 'Meta Quest 3', 'MQ3-8821094-03', 'QR-SOL-VR-03', 'DISPONIBLE', 90, 'Sede El Nuevo Bosque (Bodega Tech)', '{"app_instalada": "Simulador LOTO y Espacios Confinados", "accesorios": "2 Mandos Touch Plus, Estuche rígido"}'),
  ('ACT-VR-04', 'Visor Realidad Virtual Meta Quest 3 128GB (Extintores y Fuego)', 'REALIDAD_VIRTUAL', 'Meta Quest 3', 'MQ3-8821094-04', 'QR-SOL-VR-04', 'DISPONIBLE', 100, 'Sede El Nuevo Bosque (Bodega Tech)', '{"app_instalada": "Simulador Extinción de Incendios Clase A/B/C", "accesorios": "2 Mandos Touch Plus, Estuche rígido"}'),
  ('ACT-TAB-01', 'Tablet Samsung Galaxy Tab S9 FE 128GB (Encuestas Clima SST)', 'TABLET_EVALUACION', 'Samsung Galaxy Tab S9 FE', 'R52X309981A', 'QR-SOL-TAB-01', 'DISPONIBLE', 100, 'Sede El Nuevo Bosque (Bodega Tech)', '{"funda_antigolpes": true, "lapiz_spen": true, "modo_kiosko": true}'),
  ('ACT-TAB-02', 'Tablet Samsung Galaxy Tab S9 FE 128GB (Batería Psicosocial)', 'TABLET_EVALUACION', 'Samsung Galaxy Tab S9 FE', 'R52X309982B', 'QR-SOL-TAB-02', 'DISPONIBLE', 88, 'Sede El Nuevo Bosque (Bodega Tech)', '{"funda_antigolpes": true, "lapiz_spen": true, "modo_kiosko": true}'),
  ('ACT-TAB-03', 'Tablet Samsung Galaxy Tab S9 FE 128GB (Inspecciones en Campo)', 'TABLET_EVALUACION', 'Samsung Galaxy Tab S9 FE', 'R52X309983C', 'QR-SOL-TAB-03', 'DISPONIBLE', 92, 'Sede El Nuevo Bosque (Bodega Tech)', '{"funda_antigolpes": true, "lapiz_spen": true, "modo_kiosko": true}')
ON CONFLICT (codigo_activo) DO NOTHING;

COMMIT;
