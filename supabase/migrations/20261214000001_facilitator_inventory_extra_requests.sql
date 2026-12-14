-- Migration: 20261214000001_facilitator_inventory_extra_requests.sql
-- Description: Permite al facilitador solicitar materiales/insumos adicionales desde Flutter
-- y a Operaciones/Coordinación aprobarlos o rechazarlos desde SIGGY.

BEGIN;

CREATE TABLE IF NOT EXISTS public.solicitudes_insumos_facilitador (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  event_id UUID NOT NULL REFERENCES public.calendar_events(id) ON DELETE CASCADE,
  pedido_id UUID REFERENCES public.pedidos_bodega_actividad(id) ON DELETE SET NULL,
  consecutivo_siggy TEXT,
  facilitador_id UUID REFERENCES public.facilitadores(id) ON DELETE SET NULL,
  requested_by_user_id UUID NOT NULL DEFAULT auth.uid(),
  requested_by_name TEXT NOT NULL,
  items_solicitados JSONB NOT NULL DEFAULT '[]'::jsonb,
  motivo TEXT NOT NULL DEFAULT '',
  estado TEXT NOT NULL DEFAULT 'PENDIENTE' CHECK (estado IN ('PENDIENTE', 'APROBADA', 'RECHAZADA')),
  respuesta_siggy TEXT,
  revisado_por UUID,
  revisado_por_nombre TEXT,
  revisado_en TIMESTAMPTZ,
  creado_en TIMESTAMPTZ NOT NULL DEFAULT now(),
  actualizado_en TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_sol_insumos_event ON public.solicitudes_insumos_facilitador(event_id);
CREATE INDEX IF NOT EXISTS idx_sol_insumos_estado ON public.solicitudes_insumos_facilitador(estado);
CREATE INDEX IF NOT EXISTS idx_sol_insumos_user ON public.solicitudes_insumos_facilitador(requested_by_user_id);

ALTER TABLE public.solicitudes_insumos_facilitador ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.solicitudes_insumos_facilitador FROM anon;
GRANT SELECT, INSERT, UPDATE ON TABLE public.solicitudes_insumos_facilitador TO authenticated, service_role;

DROP POLICY IF EXISTS sol_insumos_select_scope ON public.solicitudes_insumos_facilitador;
CREATE POLICY sol_insumos_select_scope ON public.solicitudes_insumos_facilitador
FOR SELECT TO authenticated
USING (
  public.current_app_role() IN ('gerencia_general', 'admin_operaciones', 'ludica_vivencial', 'tecnica_higiene')
  OR requested_by_user_id = auth.uid()
  OR EXISTS (
    SELECT 1
    FROM public.calendar_events e
    WHERE e.id = event_id
      AND (
        e.assigned_worker_id = auth.uid()
        OR auth.uid() = ANY(e.co_workers)
        OR e.facilitador_id IN (SELECT id FROM public.facilitadores WHERE user_id = auth.uid())
      )
  )
);

DROP POLICY IF EXISTS sol_insumos_insert_facilitator ON public.solicitudes_insumos_facilitador;
CREATE POLICY sol_insumos_insert_facilitator ON public.solicitudes_insumos_facilitador
FOR INSERT TO authenticated
WITH CHECK (
  public.current_app_role() IS NOT NULL
  AND requested_by_user_id = auth.uid()
  AND estado = 'PENDIENTE'
  AND jsonb_typeof(items_solicitados) = 'array'
  AND jsonb_array_length(items_solicitados) > 0
  AND (
    public.is_admin_operaciones()
    OR EXISTS (
      SELECT 1
      FROM public.calendar_events e
      WHERE e.id = event_id
        AND (
          e.assigned_worker_id = auth.uid()
          OR auth.uid() = ANY(e.co_workers)
          OR e.facilitador_id IN (SELECT id FROM public.facilitadores WHERE user_id = auth.uid())
        )
    )
  )
);

DROP POLICY IF EXISTS sol_insumos_update_operations ON public.solicitudes_insumos_facilitador;
CREATE POLICY sol_insumos_update_operations ON public.solicitudes_insumos_facilitador
FOR UPDATE TO authenticated
USING (public.is_admin_operaciones())
WITH CHECK (public.is_admin_operaciones());

CREATE OR REPLACE FUNCTION public.review_facilitator_inventory_request(
  p_request_id UUID,
  p_approve BOOLEAN,
  p_response TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_req public.solicitudes_insumos_facilitador%ROWTYPE;
  v_event public.calendar_events%ROWTYPE;
  v_pedido public.pedidos_bodega_actividad%ROWTYPE;
  v_reviewer_name TEXT;
  v_item JSONB;
  v_sku TEXT;
  v_name TEXT;
  v_cat TEXT;
  v_qty INTEGER;
  v_retornable BOOLEAN;
  v_ubicacion TEXT;
  v_inv_id UUID;
  v_existing_items JSONB;
  v_merged_items JSONB := '[]'::jsonb;
  v_found_in_pedido BOOLEAN;
  v_p_item JSONB;
  v_total_planned INTEGER := 0;
  v_now TIMESTAMPTZ := now();
  v_new_estado TEXT;
  v_new_pedido_num TEXT;
  v_fac_name TEXT;
BEGIN
  IF NOT public.is_admin_operaciones() THEN
    RAISE EXCEPTION 'Solo Dirección u Operaciones puede autorizar solicitudes adicionales de bodega.'
      USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_req
  FROM public.solicitudes_insumos_facilitador
  WHERE id = p_request_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'La solicitud de insumos no existe.' USING ERRCODE = 'P0002';
  END IF;

  IF v_req.estado <> 'PENDIENTE' THEN
    RAISE EXCEPTION 'Esta solicitud ya fue revisada (%).', v_req.estado USING ERRCODE = 'P0001';
  END IF;

  SELECT COALESCE(NULLIF(trim(display_name), ''), NULLIF(trim(email), ''), 'Operaciones Solprosig')
  INTO v_reviewer_name
  FROM public.app_user_access
  WHERE user_id = auth.uid();

  v_new_estado := CASE WHEN p_approve THEN 'APROBADA' ELSE 'RECHAZADA' END;

  IF p_approve THEN
    SELECT * INTO v_event FROM public.calendar_events WHERE id = v_req.event_id;

    -- Buscar pedido activo asociado al evento o consecutivo
    SELECT * INTO v_pedido
    FROM public.pedidos_bodega_actividad
    WHERE event_id = v_req.event_id
       OR (v_req.pedido_id IS NOT NULL AND id = v_req.pedido_id)
       OR (v_req.consecutivo_siggy IS NOT NULL AND consecutivo_siggy = v_req.consecutivo_siggy AND event_id IS NULL)
    ORDER BY creado_en DESC
    LIMIT 1
    FOR UPDATE;

    v_existing_items := COALESCE(v_pedido.items_pedido, '[]'::jsonb);

    FOR v_item IN SELECT * FROM jsonb_array_elements(v_req.items_solicitados)
    LOOP
      v_sku := COALESCE(NULLIF(trim(v_item->>'sku'), ''), 'SOL-EXT');
      v_name := COALESCE(NULLIF(trim(v_item->>'nombre_insumo'), ''), NULLIF(trim(v_item->>'item_name'), ''), 'Insumo adicional');
      v_cat := COALESCE(NULLIF(trim(v_item->>'categoria'), ''), 'ludica');
      v_qty := GREATEST(1, COALESCE((v_item->>'cantidad')::integer, (v_item->>'quantity')::integer, 1));
      v_retornable := COALESCE((v_item->>'es_retornable')::boolean, TRUE);
      v_ubicacion := COALESCE(NULLIF(trim(v_item->>'ubicacion_bodega'), ''), 'Bodega Solprosig');

      -- 1) Sincronizar en event_inventory
      SELECT id INTO v_inv_id
      FROM public.event_inventory
      WHERE event_id = v_req.event_id
        AND (
          (sku_referencia IS NOT NULL AND sku_referencia = v_sku AND lower(item_name) = lower(v_name))
          OR lower(item_name) = lower(v_name)
        )
      LIMIT 1;

      IF v_inv_id IS NOT NULL THEN
        UPDATE public.event_inventory
        SET quantity_planned = quantity_planned + v_qty,
            notes = COALESCE(NULLIF(notes, ''), '') || CASE WHEN COALESCE(notes, '') = '' THEN '' ELSE ' | ' END || 'Adicional aprobado SIGGY (+' || v_qty || ')',
            updated_at = v_now
        WHERE id = v_inv_id;
      ELSE
        INSERT INTO public.event_inventory (
          event_id, item_name, sku_referencia, is_retornable, ubicacion_bodega,
          category, quantity_planned, quantity_checked_out, quantity_returned,
          condition_on_return, notes, is_verified_by_worker, updated_at
        ) VALUES (
          v_req.event_id, v_name, v_sku, v_retornable, v_ubicacion,
          v_cat, v_qty, 0, 0,
          'perfect', 'Solicitado por facilitador y aprobado en SIGGY', FALSE, v_now
        );
      END IF;

      -- 2) Fusionar en items_pedido de pedidos_bodega_actividad
      v_found_in_pedido := FALSE;
      v_merged_items := '[]'::jsonb;
      FOR v_p_item IN SELECT * FROM jsonb_array_elements(v_existing_items)
      LOOP
        IF COALESCE(v_p_item->>'sku', '') = v_sku AND lower(COALESCE(v_p_item->>'nombre_insumo', '')) = lower(v_name) THEN
          v_found_in_pedido := TRUE;
          v_merged_items := v_merged_items || jsonb_build_array(
            v_p_item || jsonb_build_object(
              'cantidad_solicitada', GREATEST(1, COALESCE((v_p_item->>'cantidad_solicitada')::integer, 0) + v_qty)
            )
          );
        ELSE
          v_merged_items := v_merged_items || jsonb_build_array(v_p_item);
        END IF;
      END LOOP;

      IF NOT v_found_in_pedido THEN
        v_merged_items := v_merged_items || jsonb_build_array(
          jsonb_build_object(
            'sku', v_sku,
            'nombre_insumo', v_name,
            'categoria', v_cat,
            'cantidad_solicitada', v_qty,
            'unidad_medida', 'UNIDAD',
            'es_retornable', v_retornable,
            'ubicacion_bodega', v_ubicacion,
            'observaciones', NULLIF(trim(v_req.motivo), '')
          )
        );
      END IF;
      v_existing_items := v_merged_items;
    END LOOP;

    SELECT COALESCE(SUM(GREATEST(1, COALESCE((el->>'cantidad_solicitada')::integer, 1))), 0)
    INTO v_total_planned
    FROM jsonb_array_elements(v_existing_items) el;

    IF v_pedido.id IS NOT NULL THEN
      UPDATE public.pedidos_bodega_actividad
      SET items_pedido = v_existing_items,
          total_items_planeados = v_total_planned,
          actualizado_en = v_now
      WHERE id = v_pedido.id;
    ELSE
      v_new_pedido_num := 'PED-BOD-' || to_char(v_now, 'YYYY') || '-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 8));
      v_fac_name := COALESCE(NULLIF(trim(v_event.assigned_worker_name), ''), v_req.requested_by_name, 'Facilitador asignado');
      INSERT INTO public.pedidos_bodega_actividad (
        numero_pedido, event_id, consecutivo_siggy, facilitador_id, facilitador_nombre,
        empresa_cliente, actividad_titulo, fecha_actividad, estado_pedido,
        items_pedido, total_items_planeados, total_items_despachados, total_items_devueltos,
        responsable_bodega, observaciones, codigo_qr_remision, creado_en, actualizado_en
      ) VALUES (
        v_new_pedido_num,
        v_req.event_id,
        COALESCE(v_req.consecutivo_siggy, v_event.consecutivo_siggy),
        COALESCE(v_req.facilitador_id, v_event.facilitador_id),
        v_fac_name,
        COALESCE(v_event.company_name_snapshot, 'Cliente Solprosig'),
        COALESCE(v_event.title, 'Actividad SST de Campo'),
        COALESCE(v_event.start_time, v_now),
        'SOLICITADO',
        v_existing_items,
        v_total_planned,
        0,
        0,
        COALESCE(v_reviewer_name, 'Coordinación de Bodega'),
        NULLIF(trim(v_req.motivo), ''),
        'QR-PEDIDO-' || v_new_pedido_num,
        v_now,
        v_now
      )
      RETURNING * INTO v_pedido;
    END IF;
  END IF;

  UPDATE public.solicitudes_insumos_facilitador
  SET estado = v_new_estado,
      pedido_id = COALESCE(v_pedido.id, pedido_id),
      respuesta_siggy = NULLIF(trim(COALESCE(p_response, '')), ''),
      revisado_por = auth.uid(),
      revisado_por_nombre = v_reviewer_name,
      revisado_en = v_now,
      actualizado_en = v_now
  WHERE id = p_request_id
  RETURNING * INTO v_req;

  RETURN to_jsonb(v_req);
END;
$$;

REVOKE ALL ON FUNCTION public.review_facilitator_inventory_request(UUID, BOOLEAN, TEXT) FROM public;
GRANT EXECUTE ON FUNCTION public.review_facilitator_inventory_request(UUID, BOOLEAN, TEXT) TO authenticated, service_role;

DO $$
BEGIN
  BEGIN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.solicitudes_insumos_facilitador;
  EXCEPTION WHEN duplicate_object THEN END;
END $$;

COMMIT;
