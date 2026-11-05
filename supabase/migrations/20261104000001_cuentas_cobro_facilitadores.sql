BEGIN;

-- ========================================================================================
-- TABLA: CUENTAS DE COBRO DE FACILITADORES (LIQUIDACIÓN DE SERVICIOS EN CAMPO)
-- ========================================================================================
CREATE TABLE IF NOT EXISTS public.cuentas_cobro_facilitadores (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  numero_consecutivo text UNIQUE NOT NULL,
  facilitador_id uuid NOT NULL REFERENCES public.facilitadores(id) ON DELETE RESTRICT,
  assigned_worker_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  periodo_mes_anio text NOT NULL,
  fecha_radicacion timestamptz NOT NULL DEFAULT now(),
  banco_nombre text,
  tipo_cuenta text DEFAULT 'Ahorros',
  numero_cuenta text,
  titular_cuenta text,
  documento_titular text,
  total_horas numeric NOT NULL DEFAULT 0,
  total_honorarios numeric NOT NULL DEFAULT 0,
  total_viaticos numeric NOT NULL DEFAULT 0,
  total_liquidado numeric NOT NULL DEFAULT 0,
  soporte_cuenta_cobro_url text,
  soporte_pila_url text,
  soporte_pila_numero text,
  soporte_observacion_url text,
  archivos_adjuntos jsonb NOT NULL DEFAULT '[]'::jsonb,
  estado text NOT NULL DEFAULT 'RADICADA' CHECK (estado IN ('BORRADOR','RADICADA','EN_REVISION','APROBADA','DEVUELTA','REQUIERE_DETALLES','RECHAZADA','PAGADA')),
  motivo_observacion text,
  observaciones_facilitador text,
  detalles_actividades jsonb NOT NULL DEFAULT '[]'::jsonb,
  revisado_por text,
  revisado_por_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  fecha_revision timestamptz,
  creado_en timestamptz NOT NULL DEFAULT now(),
  actualizado_en timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS cdc_facilitador_idx ON public.cuentas_cobro_facilitadores(facilitador_id);
CREATE INDEX IF NOT EXISTS cdc_worker_idx ON public.cuentas_cobro_facilitadores(assigned_worker_id);
CREATE INDEX IF NOT EXISTS cdc_estado_idx ON public.cuentas_cobro_facilitadores(estado);
CREATE INDEX IF NOT EXISTS cdc_periodo_idx ON public.cuentas_cobro_facilitadores(periodo_mes_anio);

-- ========================================================================================
-- TABLA: NOTIFICACIONES DE GESTIÓN PARA FACILITADORES
-- ========================================================================================
CREATE TABLE IF NOT EXISTS public.notificaciones_facilitador (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  facilitador_id uuid NOT NULL REFERENCES public.facilitadores(id) ON DELETE CASCADE,
  user_id uuid REFERENCES auth.users(id) ON DELETE CASCADE,
  cuenta_cobro_id uuid REFERENCES public.cuentas_cobro_facilitadores(id) ON DELETE CASCADE,
  tipo text NOT NULL CHECK (tipo IN ('APROBADA','REQUIERE_DETALLES','RECHAZADA','INFO')),
  titulo text NOT NULL,
  mensaje text NOT NULL,
  leida boolean NOT NULL DEFAULT false,
  creado_en timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS notif_facilitador_idx ON public.notificaciones_facilitador(facilitador_id);
CREATE INDEX IF NOT EXISTS notif_user_idx ON public.notificaciones_facilitador(user_id);
CREATE INDEX IF NOT EXISTS notif_leida_idx ON public.notificaciones_facilitador(leida);

-- RLS
ALTER TABLE public.cuentas_cobro_facilitadores ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notificaciones_facilitador ENABLE ROW LEVEL SECURITY;

-- Políticas Cuentas de Cobro
DROP POLICY IF EXISTS cdc_read_authorized ON public.cuentas_cobro_facilitadores;
CREATE POLICY cdc_read_authorized ON public.cuentas_cobro_facilitadores FOR SELECT TO authenticated
  USING (
    public.current_app_role() IN ('gerencia_general','admin_operaciones') OR
    (public.current_app_role() = 'facilitador_externo' AND (
      assigned_worker_id = auth.uid() OR
      facilitador_id IN (SELECT id FROM public.facilitadores WHERE user_id = auth.uid())
    ))
  );

DROP POLICY IF EXISTS cdc_insert_facilitador ON public.cuentas_cobro_facilitadores;
CREATE POLICY cdc_insert_facilitador ON public.cuentas_cobro_facilitadores FOR INSERT TO authenticated
  WITH CHECK (
    public.current_app_role() IN ('gerencia_general','admin_operaciones') OR
    (public.current_app_role() = 'facilitador_externo' AND (
      assigned_worker_id = auth.uid() OR
      facilitador_id IN (SELECT id FROM public.facilitadores WHERE user_id = auth.uid())
    ))
  );

DROP POLICY IF EXISTS cdc_update_authorized ON public.cuentas_cobro_facilitadores;
CREATE POLICY cdc_update_authorized ON public.cuentas_cobro_facilitadores FOR UPDATE TO authenticated
  USING (
    public.current_app_role() IN ('gerencia_general','admin_operaciones') OR
    (public.current_app_role() = 'facilitador_externo' AND estado IN ('BORRADOR','REQUIERE_DETALLES') AND (
      assigned_worker_id = auth.uid() OR
      facilitador_id IN (SELECT id FROM public.facilitadores WHERE user_id = auth.uid())
    ))
  )
  WITH CHECK (
    public.current_app_role() IN ('gerencia_general','admin_operaciones') OR
    (public.current_app_role() = 'facilitador_externo' AND (
      assigned_worker_id = auth.uid() OR
      facilitador_id IN (SELECT id FROM public.facilitadores WHERE user_id = auth.uid())
    ))
  );

-- Políticas Notificaciones
DROP POLICY IF EXISTS notif_read_authorized ON public.notificaciones_facilitador;
CREATE POLICY notif_read_authorized ON public.notificaciones_facilitador FOR SELECT TO authenticated
  USING (
    public.current_app_role() IN ('gerencia_general','admin_operaciones') OR
    (public.current_app_role() = 'facilitador_externo' AND (
      user_id = auth.uid() OR
      facilitador_id IN (SELECT id FROM public.facilitadores WHERE user_id = auth.uid())
    ))
  );

DROP POLICY IF EXISTS notif_update_facilitador ON public.notificaciones_facilitador;
CREATE POLICY notif_update_facilitador ON public.notificaciones_facilitador FOR UPDATE TO authenticated
  USING (
    user_id = auth.uid() OR
    facilitador_id IN (SELECT id FROM public.facilitadores WHERE user_id = auth.uid()) OR
    public.current_app_role() IN ('gerencia_general','admin_operaciones')
  );

DROP POLICY IF EXISTS notif_insert_operations ON public.notificaciones_facilitador;
CREATE POLICY notif_insert_operations ON public.notificaciones_facilitador FOR INSERT TO authenticated
  WITH CHECK (public.current_app_role() IN ('gerencia_general','admin_operaciones'));

COMMIT;

