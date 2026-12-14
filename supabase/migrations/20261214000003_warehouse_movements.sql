BEGIN;

ALTER TABLE public.pedidos_bodega_actividad ALTER COLUMN fecha_actividad DROP NOT NULL,
  ALTER COLUMN fecha_actividad DROP DEFAULT;

CREATE POLICY warehouse_catalog_internal_read ON public.insumos_catalogo AS RESTRICTIVE
FOR SELECT TO authenticated USING (public.current_app_role() IN
  ('gerencia_general','admin_operaciones','ludica_vivencial','tecnica_higiene'));

CREATE FUNCTION public.get_facilitator_material_catalog()
RETURNS TABLE(sku text, nombre_insumo text, categoria text, unidad_medida text, es_retornable boolean, ubicacion_bodega text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT c.sku::text,c.nombre_insumo::text,c.categoria::text,c.unidad_medida::text,c.es_retornable,c.ubicacion_bodega::text
  FROM public.insumos_catalogo c WHERE c.activo AND public.current_app_role() IS NOT NULL
  ORDER BY c.nombre_insumo,c.sku;
$$;
REVOKE ALL ON FUNCTION public.get_facilitator_material_catalog() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_facilitator_material_catalog() TO authenticated;

-- A warehouse line keeps its own movement totals. The calendar presents the sum
-- of all orders for that material, including supplemental deliveries.
CREATE FUNCTION public.guard_direct_warehouse_movement() RETURNS trigger
LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF current_user = 'authenticated' THEN
    IF TG_TABLE_NAME = 'event_inventory' THEN
      IF EXISTS (SELECT 1 FROM public.pedidos_bodega_actividad
        WHERE event_id=NEW.event_id AND estado_pedido<>'CANCELADO') THEN
        RAISE EXCEPTION 'Actualiza SIGGY para registrar movimientos del pedido.';
      END IF;
    ELSIF TG_OP = 'UPDATE' AND
      (NEW.estado_pedido,NEW.items_pedido,NEW.total_items_despachados,NEW.total_items_devueltos)
      IS DISTINCT FROM (OLD.estado_pedido,OLD.items_pedido,OLD.total_items_despachados,OLD.total_items_devueltos) THEN
      RAISE EXCEPTION 'Actualiza SIGGY para registrar movimientos del pedido.';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER warehouse_guard_order BEFORE UPDATE ON public.pedidos_bodega_actividad
FOR EACH ROW EXECUTE FUNCTION public.guard_direct_warehouse_movement();
CREATE TRIGGER warehouse_guard_inventory BEFORE INSERT OR UPDATE ON public.event_inventory
FOR EACH ROW EXECUTE FUNCTION public.guard_direct_warehouse_movement();

CREATE FUNCTION public.sync_warehouse_order_inventory() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE visit public.calendar_events%ROWTYPE; material record; inventory_id uuid;
BEGIN
  IF NEW.event_id IS NULL THEN RETURN NEW; END IF;
  SELECT * INTO STRICT visit FROM public.calendar_events WHERE id=NEW.event_id FOR UPDATE;
  NEW.fecha_actividad := visit.start_time;
  NEW.facilitador_id := COALESCE(visit.facilitador_id,NEW.facilitador_id);
  NEW.facilitador_nombre := COALESCE(NULLIF(visit.assigned_worker_name,''),NEW.facilitador_nombre);
  NEW.consecutivo_siggy := COALESCE(visit.consecutivo_siggy,NEW.consecutivo_siggy);
  FOR material IN
    WITH lines AS (
      SELECT j, p.estado_pedido AS status, p.total_items_devueltos AS returned_total FROM public.pedidos_bodega_actividad p
      CROSS JOIN LATERAL jsonb_array_elements(p.items_pedido) j
      WHERE p.event_id=NEW.event_id AND p.id<>NEW.id AND p.estado_pedido<>'CANCELADO'
      UNION ALL SELECT j, NEW.estado_pedido, NEW.total_items_devueltos
      FROM jsonb_array_elements(NEW.items_pedido) j WHERE NEW.estado_pedido<>'CANCELADO'
    )
    SELECT COALESCE(NULLIF(j->>'sku',''),'SOL-EXT') AS sku, lower(btrim(j->>'nombre_insumo')) AS material_key,
      min(btrim(j->>'nombre_insumo')) AS name, min(j->>'categoria') AS category, min(j->>'ubicacion_bodega') AS location,
      bool_and(COALESCE((j->>'es_retornable')::boolean,true)) AS returnable,
      sum((j->>'cantidad_solicitada')::integer) AS planned,
      sum(COALESCE((j->>'cantidad_despachada')::integer,
        CASE WHEN status IN ('DESPACHADO_BODEGA','EN_CAMPO','NOVEDAD_PENDIENTE','DEVUELTO_COMPLETO')
          THEN (j->>'cantidad_solicitada')::integer ELSE 0 END)) AS dispatched,
      sum(COALESCE((j->>'cantidad_devuelta')::integer,0)) AS returned,
      COALESCE(max(j->>'condicion') FILTER (WHERE j->>'condicion' IN ('damaged','lost')),max(j->>'condicion'),'perfect') AS condition,
      max(j->>'observaciones') AS notes,
      bool_or(returned_total>0 AND NOT (j ? 'cantidad_devuelta')) AS legacy_return
    FROM lines GROUP BY 1,2
  LOOP
    SELECT i.id INTO inventory_id FROM public.event_inventory i
    WHERE i.event_id=NEW.event_id AND COALESCE(i.sku_referencia,'SOL-EXT')=material.sku
      AND lower(btrim(i.item_name))=material.material_key
    ORDER BY i.updated_at DESC,i.id LIMIT 1 FOR UPDATE;
    IF FOUND THEN
      UPDATE public.event_inventory SET quantity_planned=material.planned,quantity_checked_out=material.dispatched,
        quantity_returned=CASE WHEN material.legacy_return THEN GREATEST(quantity_returned,material.returned)
          ELSE material.returned END,is_retornable=material.returnable,category=material.category,
        ubicacion_bodega=material.location,condition_on_return=material.condition::public.item_condition,
        notes=COALESCE(material.notes,notes),updated_at=now() WHERE id=inventory_id;
    ELSE
      INSERT INTO public.event_inventory(event_id,sku_referencia,item_name,quantity_planned,quantity_checked_out,
        quantity_returned,is_retornable,category,ubicacion_bodega,condition_on_return,notes)
      VALUES(NEW.event_id,material.sku,material.name,material.planned,material.dispatched,material.returned,
        material.returnable,material.category,material.location,material.condition::public.item_condition,material.notes);
    END IF;
  END LOOP;
  RETURN NEW;
END;
$$;
CREATE TRIGGER warehouse_sync_order BEFORE INSERT OR UPDATE OF items_pedido,estado_pedido,event_id
ON public.pedidos_bodega_actividad FOR EACH ROW EXECUTE FUNCTION public.sync_warehouse_order_inventory();

CREATE FUNCTION public.record_warehouse_movement(p_order_id uuid,p_action text,p_version timestamptz,
  p_items jsonb DEFAULT NULL,p_note text DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE warehouse_order public.pedidos_bodega_actividad%ROWTYPE; line jsonb; movements jsonb := '[]';
  entry jsonb; position integer := 0; dispatched integer; returned integer; target integer; difference integer;
  catalog_sku text; physical_condition public.item_condition; needs_attention boolean := false;
  dispatched_total integer := 0; returned_total integer := 0;
BEGIN
  IF NOT public.is_admin_operaciones() THEN RAISE EXCEPTION 'Solo Dirección y Operaciones pueden registrar movimientos.' USING ERRCODE='42501'; END IF;
  SELECT * INTO warehouse_order FROM public.pedidos_bodega_actividad WHERE id=p_order_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'No se encontró el pedido.'; END IF;
  PERFORM id FROM public.calendar_events WHERE id=warehouse_order.event_id FOR UPDATE;
  SELECT * INTO STRICT warehouse_order FROM public.pedidos_bodega_actividad WHERE id=p_order_id FOR UPDATE;
  IF p_version IS DISTINCT FROM warehouse_order.actualizado_en THEN RAISE EXCEPTION 'El pedido cambió. Actualiza la pantalla antes de registrar el movimiento.'; END IF;
  IF p_action='dispatch' AND warehouse_order.estado_pedido NOT IN ('SOLICITADO','CARRITO_BORRADOR')
    OR p_action='return' AND warehouse_order.estado_pedido NOT IN ('DESPACHADO_BODEGA','EN_CAMPO','NOVEDAD_PENDIENTE')
    OR p_action IS NULL OR p_action NOT IN ('dispatch','return') THEN
    RAISE EXCEPTION 'El estado del pedido no permite ese movimiento.';
  END IF;
  IF p_action='return' AND (jsonb_typeof(p_items) IS DISTINCT FROM 'array'
    OR jsonb_array_length(p_items)<>jsonb_array_length(warehouse_order.items_pedido)) THEN
    RAISE EXCEPTION 'Revisa las cantidades de todas las líneas del pedido.';
  END IF;
  IF jsonb_array_length(warehouse_order.items_pedido)=0 THEN RAISE EXCEPTION 'El pedido está vacío.'; END IF;
  IF p_action='return' AND warehouse_order.total_items_devueltos>0 AND EXISTS (
    SELECT 1 FROM jsonb_array_elements(warehouse_order.items_pedido) j WHERE NOT (j ? 'cantidad_devuelta')
  ) THEN
    RAISE EXCEPTION 'Este pedido anterior necesita conciliación de las devoluciones por material.';
  END IF;
  IF p_action='dispatch' AND EXISTS (SELECT 1 FROM public.calendar_events
    WHERE id=warehouse_order.event_id AND status='cancelled') THEN
    RAISE EXCEPTION 'La visita está cancelada.';
  END IF;
  PERFORM sku FROM public.insumos_catalogo WHERE sku IN
    (SELECT j->>'sku' FROM jsonb_array_elements(warehouse_order.items_pedido) j) ORDER BY sku FOR UPDATE;
  FOR line IN SELECT value FROM jsonb_array_elements(warehouse_order.items_pedido) LOOP
    catalog_sku := line->>'sku';
    dispatched := COALESCE((line->>'cantidad_despachada')::integer,
      CASE WHEN p_action='return' THEN (line->>'cantidad_solicitada')::integer ELSE 0 END);
    returned := COALESCE((line->>'cantidad_devuelta')::integer,0);
    IF p_action='dispatch' THEN
      target := (line->>'cantidad_solicitada')::integer;
      IF target IS NULL OR target<1 OR dispatched<>0 THEN RAISE EXCEPTION 'El pedido contiene una cantidad de salida inválida.'; END IF;
      IF catalog_sku IS DISTINCT FROM 'SOL-EXT' AND catalog_sku IS NOT NULL THEN
        UPDATE public.insumos_catalogo SET stock_actual=stock_actual-target
        WHERE sku=catalog_sku AND activo AND stock_actual>=target;
        IF NOT FOUND THEN RAISE EXCEPTION 'Existencias insuficientes o código inactivo: %.',catalog_sku; END IF;
      END IF;
      dispatched := target;
    ELSIF COALESCE((line->>'es_retornable')::boolean,true) THEN
      entry := p_items->position;
      target := (entry->>'cantidadDevuelta')::integer;
      physical_condition := (entry->>'condicion')::public.item_condition;
      IF target IS NULL OR physical_condition IS NULL OR target<returned OR target>dispatched THEN
        RAISE EXCEPTION 'Cantidad devuelta inválida para %.',line->>'nombre_insumo';
      END IF;
      difference := target-returned;
      IF difference>0 AND physical_condition='lost' THEN RAISE EXCEPTION 'Los elementos extraviados no se cuentan como recibidos.'; END IF;
      IF difference>0 AND physical_condition<>'damaged' THEN
        UPDATE public.insumos_catalogo SET stock_actual=stock_actual+difference WHERE sku=catalog_sku AND es_retornable;
      END IF;
      IF returned>0 AND line->>'condicion'='damaged' THEN physical_condition := 'damaged'; END IF;
      returned := target;
      needs_attention := needs_attention OR returned<dispatched OR physical_condition IN ('damaged','lost');
      line := line || jsonb_build_object('condicion',physical_condition,'observaciones',entry->>'notas');
    END IF;
    position := position+1;
    dispatched_total := dispatched_total+dispatched;
    returned_total := returned_total+returned;
    movements := movements || jsonb_build_array(line || jsonb_build_object('cantidad_despachada',dispatched,'cantidad_devuelta',returned));
  END LOOP;
  UPDATE public.pedidos_bodega_actividad SET items_pedido=movements,
    estado_pedido=CASE WHEN p_action='dispatch' THEN 'DESPACHADO_BODEGA' WHEN needs_attention THEN 'NOVEDAD_PENDIENTE' ELSE 'DEVUELTO_COMPLETO' END,
    total_items_despachados=dispatched_total,total_items_devueltos=returned_total,
    fecha_despacho=CASE WHEN p_action='dispatch' THEN now() ELSE fecha_despacho END,
    fecha_devolucion=CASE WHEN p_action='return' THEN now() ELSE fecha_devolucion END,
    observaciones=concat_ws(' | ',NULLIF(observaciones,''),NULLIF(p_note,'')),actualizado_en=clock_timestamp()
  WHERE id=p_order_id RETURNING * INTO warehouse_order;
  RETURN to_jsonb(warehouse_order);
END;
$$;
REVOKE ALL ON FUNCTION public.record_warehouse_movement(uuid,text,timestamptz,jsonb,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.record_warehouse_movement(uuid,text,timestamptz,jsonb,text) TO authenticated;

CREATE OR REPLACE FUNCTION public.prepare_facilitator_inventory_request() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE event_row public.calendar_events%ROWTYPE; person public.facilitadores%ROWTYPE; item jsonb; quantity text; actor_name text;
BEGIN
  SELECT * INTO event_row FROM public.calendar_events WHERE id = NEW.event_id AND status NOT IN ('cancelled','completed');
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
  IF (SELECT sum((j->>'cantidad')::numeric) FROM jsonb_array_elements(NEW.items_solicitados) j)>2147483647 THEN
    RAISE EXCEPTION 'La cantidad total solicitada excede el máximo admitido.' USING ERRCODE = '22023';
  END IF;
  SELECT NULLIF(btrim(display_name), '') INTO actor_name FROM public.app_user_access WHERE user_id = auth.uid();
  NEW.requested_by_user_id := auth.uid();
  NEW.requested_by_name := COALESCE(person.nombre_completo, actor_name, 'Cuenta SIGGY');
  NEW.facilitador_id := person.id;
  NEW.consecutivo_siggy := event_row.consecutivo_siggy;
  SELECT id INTO NEW.pedido_id FROM public.pedidos_bodega_actividad
  WHERE event_id = NEW.event_id AND estado_pedido IN ('SOLICITADO','CARRITO_BORRADOR')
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

CREATE OR REPLACE FUNCTION public.review_facilitator_inventory_request(p_request_id UUID, p_approve BOOLEAN, p_response TEXT DEFAULT NULL)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  request_row public.solicitudes_insumos_facilitador%ROWTYPE;
  event_row public.calendar_events%ROWTYPE;
  order_row public.pedidos_bodega_actividad%ROWTYPE;
  actor_name text; response_note text := NULLIF(btrim(p_response), '');
  order_items jsonb; item jsonb; planned_item jsonb;
  catalog_item public.insumos_catalogo%ROWTYPE;
  material_sku text; material_name text; item_category text; item_location text; item_quantity integer; item_returnable boolean;
  total_planned integer;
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
    SELECT * INTO event_row FROM public.calendar_events WHERE id = request_row.event_id AND status NOT IN ('cancelled','completed') FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'La actividad ya no está disponible para asignar materiales.'; END IF;

    SELECT * INTO order_row FROM public.pedidos_bodega_actividad
    WHERE (event_id = event_row.id OR (event_id IS NULL AND consecutivo_siggy = event_row.consecutivo_siggy))
      AND estado_pedido IN ('SOLICITADO','CARRITO_BORRADOR') AND total_items_despachados=0
    ORDER BY (event_id IS NOT NULL) DESC, creado_en DESC, id DESC LIMIT 1 FOR UPDATE;

    order_items := COALESCE(order_row.items_pedido, '[]'::jsonb);
    FOR item IN SELECT value FROM jsonb_array_elements(request_row.items_solicitados) LOOP
      material_sku := COALESCE(NULLIF(btrim(item->>'sku'), ''), 'SOL-EXT');
      material_name := COALESCE(NULLIF(btrim(item->>'nombre_insumo'), ''), NULLIF(btrim(item->>'item_name'), ''));
      item_quantity := COALESCE(item->>'cantidad', item->>'quantity')::integer;
      IF material_name IS NULL OR item_quantity IS NULL OR item_quantity < 1 THEN
        RAISE EXCEPTION 'La solicitud contiene un material o una cantidad inválida.' USING ERRCODE = '22023';
      END IF;
      item_category := COALESCE(NULLIF(btrim(item->>'categoria'), ''), 'ludica');
      item_location := COALESCE(NULLIF(btrim(item->>'ubicacion_bodega'), ''), 'Bodega Solprosig');
      IF material_sku <> 'SOL-EXT' THEN
        SELECT * INTO catalog_item FROM public.insumos_catalogo WHERE insumos_catalogo.sku=material_sku AND activo;
        IF NOT FOUND THEN RAISE EXCEPTION 'El material % ya no está habilitado en el catálogo.',material_sku; END IF;
        material_name := catalog_item.nombre_insumo;
        item_category := catalog_item.categoria;
        item_location := catalog_item.ubicacion_bodega;
      END IF;
      item_returnable := CASE WHEN material_sku='SOL-EXT' THEN COALESCE((item->>'es_retornable')::boolean,true) ELSE catalog_item.es_retornable END;
      planned_item := jsonb_build_object('sku', material_sku, 'nombre_insumo', material_name, 'categoria', item_category,
        'cantidad_solicitada', item_quantity, 'unidad_medida', CASE WHEN material_sku='SOL-EXT' THEN 'UNIDAD' ELSE catalog_item.unidad_medida END, 'es_retornable', item_returnable, 'ubicacion_bodega', item_location);

      order_items := order_items || jsonb_build_array(planned_item);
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
