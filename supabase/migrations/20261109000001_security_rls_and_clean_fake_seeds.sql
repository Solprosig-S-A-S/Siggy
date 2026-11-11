-- Migration: 20261109000001_security_rls_and_clean_fake_seeds.sql
-- Description:
-- 1. Purges demonstration seed rows from insumos_catalogo, inventario_tecnologico, and zonas_transporte.
-- 2. Revokes unauthenticated (anon) write/mutation access across operational tables.
-- 3. Replaces open 'allow_all_*' anon policies with authenticated RBAC & ownership RLS policies while preserving real-time sync for authenticated Web & Flutter users.

BEGIN;

-- 1. Eliminar semillas de demostración no referenciadas por órdenes reales
DELETE FROM public.insumos_catalogo
WHERE sku IN (
  'ACT-VR-QUEST3', 'ACT-TAB-S9', 'EQ-PRO-01', 'EQ-SON-01', 'EQ-LUX-01',
  'KIT-ALT-01', 'KIT-ERG-01', 'KIT-PRI-01', 'KIT-EXT-01',
  'MAT-CON-01', 'MAT-CHL-01', 'MAT-CAS-01',
  'INS-MAR-01', 'INS-BAL-01', 'INS-STI-01', 'INS-HID-01',
  'KIT-VIAL-01', 'KIT-ERGO-01', 'KIT-LOTO-01', 'KIT-MENTAL-01',
  'KIT-MANOS-01', 'KIT-CARDIO-01', 'KIT-JENGA-01', 'KIT-SST-GENERAL',
  'INS-CUERDA-01', 'INS-BALDE-02', 'INS-GACHE-03', 'INS-LIENZO-04', 'INS-ERGO-05'
);

DELETE FROM public.inventario_tecnologico
WHERE codigo_activo IN (
  'ACT-VR-01', 'ACT-VR-02', 'ACT-VR-03', 'ACT-VR-04',
  'ACT-TAB-01', 'ACT-TAB-02', 'ACT-TAB-03'
)
AND NOT EXISTS (
  SELECT 1 FROM public.custodia_dispositivos c WHERE c.dispositivo_id = public.inventario_tecnologico.id
);

DELETE FROM public.zonas_transporte
WHERE codigo_zona IN (
  'ZONA-01-CTG', 'ZONA-02-METRO', 'ZONA-03-INSULAR', 'ZONA-04-BOLIVAR', 'ZONA-05-CARIBE',
  'ZONA-01-ABURRA', 'ZONA-02-ORIENTE', 'ZONA-03-OCCIDENTE', 'ZONA-04-URABA'
);

DELETE FROM public.logistica_ordenes_insumos
WHERE generado_por = 'MOTOR_SST_ALGORITMICO'
   OR (empresa_nombre = 'Empresa Cliente' AND facilitador_nombre = 'Facilitador Solprosig')
   OR items_comprar::text ILIKE '%Panamericana%'
   OR items_comprar::text ILIKE '%Esferos negros punta fina%';

-- 2. Revocar permisos de escritura y mutación al rol anónimo (anon)
REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON ALL TABLES IN SCHEMA public FROM anon;
ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON TABLES FROM anon;

-- Tablas financieras y de acceso jamás deben ser leídas por anon
REVOKE ALL ON TABLE public.app_user_access FROM anon;
REVOKE ALL ON TABLE public.cuentas_cobro_facilitadores FROM anon;
REVOKE ALL ON TABLE public.notificaciones_facilitador FROM anon;
REVOKE ALL ON TABLE public.validaciones_seguridad_social FROM anon;
REVOKE ALL ON TABLE public.auditoria_sura_paquetes FROM anon;
REVOKE ALL ON TABLE public.cotizaciones FROM anon;
REVOKE ALL ON TABLE public.ordenes_logistica_insumos FROM anon;
REVOKE ALL ON TABLE public.logistica_ordenes_insumos FROM anon;
REVOKE ALL ON TABLE public.pedidos_bodega_actividad FROM anon;

-- 3. Reemplazar políticas abiertas 'allow_all_*' por políticas autenticadas basadas en rol y usuario
DO $$
DECLARE
  pol record;
BEGIN
  FOR pol IN
    SELECT tablename, policyname
    FROM pg_policies
    WHERE schemaname = 'public'
      AND policyname LIKE 'allow_all_%'
  LOOP
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', pol.policyname, pol.tablename);
  END LOOP;
END $$;

-- 3.1 Calendario Operativo y Empresas (Sincronización Web + Flutter para usuarios autenticados)
DROP POLICY IF EXISTS calendar_events_auth_select ON public.calendar_events;
CREATE POLICY calendar_events_auth_select ON public.calendar_events
  FOR SELECT TO authenticated, service_role
  USING (public.current_app_role() IS NOT NULL OR auth.uid() IS NOT NULL);

DROP POLICY IF EXISTS calendar_events_auth_write ON public.calendar_events;
CREATE POLICY calendar_events_auth_write ON public.calendar_events
  FOR ALL TO authenticated, service_role
  USING (
    public.current_app_role() IN ('gerencia_general', 'admin_operaciones', 'ludica_vivencial', 'tecnica_higiene')
    OR assigned_worker_id = auth.uid()
  )
  WITH CHECK (
    public.current_app_role() IN ('gerencia_general', 'admin_operaciones', 'ludica_vivencial', 'tecnica_higiene')
    OR assigned_worker_id = auth.uid()
  );

DROP POLICY IF EXISTS client_companies_auth_select ON public.client_companies;
CREATE POLICY client_companies_auth_select ON public.client_companies
  FOR SELECT TO authenticated, service_role
  USING (auth.uid() IS NOT NULL);

DROP POLICY IF EXISTS client_companies_auth_write ON public.client_companies;
CREATE POLICY client_companies_auth_write ON public.client_companies
  FOR ALL TO authenticated, service_role
  USING (public.current_app_role() IN ('gerencia_general', 'admin_operaciones', 'ludica_vivencial', 'tecnica_higiene'))
  WITH CHECK (public.current_app_role() IN ('gerencia_general', 'admin_operaciones', 'ludica_vivencial', 'tecnica_higiene'));

-- 3.2 Inventario de Evento, Catálogo de Insumos y Pedidos de Bodega (SKU / Carrito)
DROP POLICY IF EXISTS insumos_catalogo_auth_select ON public.insumos_catalogo;
CREATE POLICY insumos_catalogo_auth_select ON public.insumos_catalogo
  FOR SELECT TO authenticated, service_role
  USING (auth.uid() IS NOT NULL);

DROP POLICY IF EXISTS insumos_catalogo_auth_write ON public.insumos_catalogo;
CREATE POLICY insumos_catalogo_auth_write ON public.insumos_catalogo
  FOR ALL TO authenticated, service_role
  USING (public.current_app_role() IN ('gerencia_general', 'admin_operaciones', 'ludica_vivencial', 'tecnica_higiene'))
  WITH CHECK (public.current_app_role() IN ('gerencia_general', 'admin_operaciones', 'ludica_vivencial', 'tecnica_higiene'));

DROP POLICY IF EXISTS pedidos_bodega_auth_select ON public.pedidos_bodega_actividad;
CREATE POLICY pedidos_bodega_auth_select ON public.pedidos_bodega_actividad
  FOR SELECT TO authenticated, service_role
  USING (auth.uid() IS NOT NULL);

DROP POLICY IF EXISTS pedidos_bodega_auth_write ON public.pedidos_bodega_actividad;
CREATE POLICY pedidos_bodega_auth_write ON public.pedidos_bodega_actividad
  FOR ALL TO authenticated, service_role
  USING (auth.uid() IS NOT NULL)
  WITH CHECK (auth.uid() IS NOT NULL);

DROP POLICY IF EXISTS event_inventory_auth_all ON public.event_inventory;
CREATE POLICY event_inventory_auth_all ON public.event_inventory
  FOR ALL TO authenticated, service_role
  USING (auth.uid() IS NOT NULL)
  WITH CHECK (auth.uid() IS NOT NULL);

-- 3.3 Facilitadores, Cuentas de Cobro y Notificaciones (Aislamiento por Facilitador y Dirección/Operaciones)
DROP POLICY IF EXISTS facilitadores_auth_select ON public.facilitadores;
CREATE POLICY facilitadores_auth_select ON public.facilitadores
  FOR SELECT TO authenticated, service_role
  USING (
    public.current_app_role() IN ('gerencia_general', 'admin_operaciones', 'ludica_vivencial', 'tecnica_higiene')
    OR user_id = auth.uid()
  );

DROP POLICY IF EXISTS facilitadores_auth_write ON public.facilitadores;
CREATE POLICY facilitadores_auth_write ON public.facilitadores
  FOR ALL TO authenticated, service_role
  USING (
    public.current_app_role() IN ('gerencia_general', 'admin_operaciones')
    OR user_id = auth.uid()
  )
  WITH CHECK (
    public.current_app_role() IN ('gerencia_general', 'admin_operaciones')
    OR user_id = auth.uid()
  );

DROP POLICY IF EXISTS cdc_read_authorized ON public.cuentas_cobro_facilitadores;
CREATE POLICY cdc_read_authorized ON public.cuentas_cobro_facilitadores
  FOR SELECT TO authenticated, service_role
  USING (
    public.current_app_role() IN ('gerencia_general', 'admin_operaciones')
    OR assigned_worker_id = auth.uid()
    OR facilitador_id = auth.uid()::text
    OR facilitador_id IN (SELECT id::text FROM public.facilitadores WHERE user_id = auth.uid())
  );

DROP POLICY IF EXISTS cdc_write_authorized ON public.cuentas_cobro_facilitadores;
CREATE POLICY cdc_write_authorized ON public.cuentas_cobro_facilitadores
  FOR ALL TO authenticated, service_role
  USING (
    public.current_app_role() IN ('gerencia_general', 'admin_operaciones')
    OR assigned_worker_id = auth.uid()
    OR facilitador_id = auth.uid()::text
    OR facilitador_id IN (SELECT id::text FROM public.facilitadores WHERE user_id = auth.uid())
  )
  WITH CHECK (
    public.current_app_role() IN ('gerencia_general', 'admin_operaciones')
    OR assigned_worker_id = auth.uid()
    OR facilitador_id = auth.uid()::text
    OR facilitador_id IN (SELECT id::text FROM public.facilitadores WHERE user_id = auth.uid())
  );

DROP POLICY IF EXISTS notif_authorized_all ON public.notificaciones_facilitador;
CREATE POLICY notif_authorized_all ON public.notificaciones_facilitador
  FOR ALL TO authenticated, service_role
  USING (
    public.current_app_role() IN ('gerencia_general', 'admin_operaciones')
    OR user_id = auth.uid()
    OR facilitador_id = auth.uid()::text
    OR facilitador_id IN (SELECT id::text FROM public.facilitadores WHERE user_id = auth.uid())
  )
  WITH CHECK (
    public.current_app_role() IN ('gerencia_general', 'admin_operaciones')
    OR user_id = auth.uid()
    OR facilitador_id = auth.uid()::text
    OR facilitador_id IN (SELECT id::text FROM public.facilitadores WHERE user_id = auth.uid())
  );

-- 3.4 Inventario Tecnológico: Revocar política anónima previa
DROP POLICY IF EXISTS inv_tech_read_anon ON public.inventario_tecnologico;
DROP POLICY IF EXISTS custodia_read_anon ON public.custodia_dispositivos;

COMMIT;
