BEGIN;

-- Older calendar policies allow writes to assigned rows. Scheduling and deletion
-- require coordination; operational updates continue through the worker guard.
CREATE POLICY calendar_require_scheduler_insert ON public.calendar_events AS RESTRICTIVE
FOR INSERT TO authenticated WITH CHECK (public.app_can_schedule_category(category::text));
CREATE POLICY calendar_require_scheduler_delete ON public.calendar_events AS RESTRICTIVE
FOR DELETE TO authenticated USING (public.app_can_schedule_category(category::text));

ALTER TABLE public.event_inventory
  ADD COLUMN IF NOT EXISTS is_retornable boolean DEFAULT true,
  ADD COLUMN IF NOT EXISTS ubicacion_bodega text,
  ADD COLUMN IF NOT EXISTS category text;

DROP POLICY IF EXISTS sol_insumos_select_scope ON public.solicitudes_insumos_facilitador;
CREATE POLICY sol_insumos_select_scope ON public.solicitudes_insumos_facilitador
FOR SELECT TO authenticated USING (
  public.current_app_role() IN ('gerencia_general', 'admin_operaciones', 'ludica_vivencial', 'tecnica_higiene')
  OR (public.current_app_role() = 'facilitador_externo' AND requested_by_user_id = auth.uid())
);

CREATE FUNCTION public.prepare_facilitator_inventory_request() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE event_row public.calendar_events%ROWTYPE; person public.facilitadores%ROWTYPE; item jsonb; quantity text; actor_name text;
BEGIN
  SELECT * INTO event_row FROM public.calendar_events WHERE id = NEW.event_id AND status <> 'cancelled';
  SELECT * INTO person FROM public.facilitadores WHERE user_id = auth.uid() AND activo ORDER BY creado_en LIMIT 1;
  IF public.current_app_role() IS NULL OR event_row.id IS NULL OR (
    NOT public.is_admin_operaciones() AND (
      person.id IS NULL OR NOT COALESCE(event_row.assigned_worker_id = auth.uid()
        OR auth.uid() = ANY(event_row.co_workers) OR event_row.facilitador_id = person.id, false)
    )
  ) THEN
    RAISE EXCEPTION 'La actividad debe estar activa y asignada a tu cuenta.' USING ERRCODE = '42501';
  END IF;
  IF jsonb_typeof(NEW.items_solicitados) IS DISTINCT FROM 'array' THEN
    RAISE EXCEPTION 'Envía una lista de materiales.' USING ERRCODE = '22023';
  END IF;
  IF jsonb_array_length(NEW.items_solicitados) = 0 THEN
    RAISE EXCEPTION 'Agrega al menos un material.' USING ERRCODE = '22023';
  END IF;
  FOR item IN SELECT value FROM jsonb_array_elements(NEW.items_solicitados) LOOP
    quantity := item->>'cantidad';
    IF jsonb_typeof(item) IS DISTINCT FROM 'object' OR NULLIF(btrim(item->>'nombre_insumo'), '') IS NULL
      OR quantity IS NULL OR quantity !~ '^[1-9][0-9]{0,9}$'
      OR (item ? 'es_retornable' AND jsonb_typeof(item->'es_retornable') IS DISTINCT FROM 'boolean') THEN
      RAISE EXCEPTION 'Indica un nombre y una cantidad entera positiva para cada material.' USING ERRCODE = '22023';
    END IF;
    IF quantity::numeric > 2147483647 THEN
      RAISE EXCEPTION 'La cantidad solicitada excede el máximo admitido.' USING ERRCODE = '22023';
    END IF;
  END LOOP;
  SELECT NULLIF(btrim(display_name), '') INTO actor_name FROM public.app_user_access WHERE user_id = auth.uid();
  NEW.requested_by_user_id := auth.uid();
  NEW.requested_by_name := COALESCE(person.nombre_completo, actor_name, 'Cuenta SIGGY');
  NEW.facilitador_id := person.id;
  NEW.consecutivo_siggy := event_row.consecutivo_siggy;
  SELECT id INTO NEW.pedido_id FROM public.pedidos_bodega_actividad
  WHERE event_id = NEW.event_id AND estado_pedido NOT IN ('DEVUELTO_COMPLETO', 'CANCELADO')
  ORDER BY creado_en DESC LIMIT 1;
  NEW.estado := 'PENDIENTE';
  NEW.respuesta_siggy := NULL;
  NEW.revisado_por := NULL;
  NEW.revisado_por_nombre := NULL;
  NEW.revisado_en := NULL;
  NEW.creado_en := now();
  NEW.actualizado_en := NEW.creado_en;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.prepare_facilitator_inventory_request() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER prepare_facilitator_inventory_request BEFORE INSERT ON public.solicitudes_insumos_facilitador
FOR EACH ROW EXECUTE FUNCTION public.prepare_facilitator_inventory_request();

-- Decisions must use the transactional RPC, even for warehouse managers.
DROP POLICY IF EXISTS sol_insumos_update_operations ON public.solicitudes_insumos_facilitador;
REVOKE UPDATE ON TABLE public.solicitudes_insumos_facilitador FROM authenticated;

CREATE OR REPLACE FUNCTION public.review_facilitator_inventory_request(p_request_id UUID, p_approve BOOLEAN, p_response TEXT DEFAULT NULL)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  request_row public.solicitudes_insumos_facilitador%ROWTYPE;
  event_row public.calendar_events%ROWTYPE;
  order_row public.pedidos_bodega_actividad%ROWTYPE;
  actor_name text; response_note text := NULLIF(btrim(p_response), '');
  order_items jsonb; item jsonb; planned_item jsonb; inventory_id uuid;
  sku text; material_name text; item_category text; item_location text; item_quantity integer; item_returnable boolean;
  matched boolean; total_planned integer;
BEGIN
  IF NOT public.is_admin_operaciones() THEN
    RAISE EXCEPTION 'Solo Dirección u Operaciones puede revisar solicitudes de bodega.' USING ERRCODE = '42501';
  END IF;
  IF p_approve IS NULL OR (NOT p_approve AND response_note IS NULL) THEN
    RAISE EXCEPTION 'Indica la decisión y escribe el motivo si rechazas la solicitud.' USING ERRCODE = '22023';
  END IF;
  SELECT * INTO request_row FROM public.solicitudes_insumos_facilitador WHERE id = p_request_id FOR UPDATE;
  IF NOT FOUND OR request_row.estado <> 'PENDIENTE' THEN
    RAISE EXCEPTION 'La solicitud no está pendiente de revisión.';
  END IF;
  SELECT NULLIF(btrim(display_name), '') INTO actor_name FROM public.app_user_access WHERE user_id = auth.uid();

  IF p_approve THEN
    SELECT * INTO event_row FROM public.calendar_events WHERE id = request_row.event_id AND status <> 'cancelled' FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'La actividad ya no está disponible para asignar materiales.'; END IF;

    SELECT * INTO order_row FROM public.pedidos_bodega_actividad
    WHERE (event_id = event_row.id OR (event_id IS NULL AND consecutivo_siggy = event_row.consecutivo_siggy))
      AND estado_pedido NOT IN ('CANCELADO', 'DEVUELTO_COMPLETO')
    ORDER BY (event_id IS NOT NULL) DESC, creado_en DESC, id DESC LIMIT 1 FOR UPDATE;

    order_items := COALESCE(order_row.items_pedido, '[]'::jsonb);
    FOR item IN SELECT value FROM jsonb_array_elements(request_row.items_solicitados) LOOP
      sku := COALESCE(NULLIF(btrim(item->>'sku'), ''), 'SOL-EXT');
      material_name := COALESCE(NULLIF(btrim(item->>'nombre_insumo'), ''), NULLIF(btrim(item->>'item_name'), ''));
      item_quantity := COALESCE(item->>'cantidad', item->>'quantity')::integer;
      IF material_name IS NULL OR item_quantity IS NULL OR item_quantity < 1 THEN
        RAISE EXCEPTION 'La solicitud contiene un material o una cantidad inválida.' USING ERRCODE = '22023';
      END IF;
      item_category := COALESCE(NULLIF(btrim(item->>'categoria'), ''), 'ludica');
      item_location := COALESCE(NULLIF(btrim(item->>'ubicacion_bodega'), ''), 'Bodega Solprosig');
      item_returnable := COALESCE((item->>'es_retornable')::boolean, true);
      planned_item := jsonb_build_object('sku', sku, 'nombre_insumo', material_name, 'categoria', item_category,
        'cantidad_solicitada', item_quantity, 'unidad_medida', 'UNIDAD', 'es_retornable', item_returnable, 'ubicacion_bodega', item_location);

      SELECT id INTO inventory_id FROM public.event_inventory
      WHERE event_id = event_row.id AND lower(item_name) = lower(material_name)
        AND COALESCE(sku_referencia, 'SOL-EXT') = sku
      ORDER BY id LIMIT 1 FOR UPDATE;
      IF FOUND THEN
        UPDATE public.event_inventory SET quantity_planned = quantity_planned + item_quantity, updated_at = now() WHERE id = inventory_id;
      ELSE
        INSERT INTO public.event_inventory(event_id, item_name, sku_referencia, category, is_retornable, ubicacion_bodega, quantity_planned)
        VALUES (event_row.id, material_name, sku, item_category, item_returnable, item_location, item_quantity);
      END IF;

      SELECT COALESCE(jsonb_agg(CASE WHEN same_item THEN value || jsonb_build_object(
        'cantidad_solicitada', (value->>'cantidad_solicitada')::integer + item_quantity) ELSE value END ORDER BY position), '[]'::jsonb),
        COALESCE(bool_or(same_item), false)
      INTO order_items, matched
      FROM (
        SELECT value, position, value->>'sku' = sku AND lower(value->>'nombre_insumo') = lower(material_name) AS same_item
        FROM jsonb_array_elements(order_items) WITH ORDINALITY AS order_item(value, position)
      ) AS entries;
      IF NOT matched THEN order_items := order_items || jsonb_build_array(planned_item); END IF;
    END LOOP;
    SELECT COALESCE(sum((entry->>'cantidad_solicitada')::integer), 0) INTO total_planned FROM jsonb_array_elements(order_items) AS entry;
    IF order_row.id IS NULL THEN
      INSERT INTO public.pedidos_bodega_actividad(numero_pedido, event_id, consecutivo_siggy, facilitador_id, facilitador_nombre,
        empresa_cliente, actividad_titulo, fecha_actividad, items_pedido, total_items_planeados, responsable_bodega, observaciones)
      VALUES ('PED-BOD-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 12)), event_row.id, event_row.consecutivo_siggy,
        COALESCE(event_row.facilitador_id, request_row.facilitador_id), COALESCE(NULLIF(event_row.assigned_worker_name, ''), request_row.requested_by_name),
        event_row.company_name_snapshot, event_row.title, event_row.start_time, order_items, total_planned, actor_name, NULLIF(request_row.motivo, ''))
      RETURNING * INTO order_row;
    ELSE
      UPDATE public.pedidos_bodega_actividad SET event_id = event_row.id, items_pedido = order_items,
        total_items_planeados = total_planned, actualizado_en = now() WHERE id = order_row.id;
    END IF;
  END IF;

  UPDATE public.solicitudes_insumos_facilitador
  SET estado = CASE WHEN p_approve THEN 'APROBADA' ELSE 'RECHAZADA' END, pedido_id = COALESCE(order_row.id, request_row.pedido_id),
    respuesta_siggy = response_note, revisado_por = auth.uid(), revisado_por_nombre = actor_name, revisado_en = now(), actualizado_en = now()
  WHERE id = request_row.id RETURNING * INTO request_row;
  RETURN to_jsonb(request_row);
END;
$$;

COMMIT;
