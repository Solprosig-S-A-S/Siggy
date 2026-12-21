const assert = require('node:assert/strict');
const fs = require('node:fs');

module.exports = async function checkFacilitatorMaterialDb(PGlite) {
  const db = new PGlite();
  const worker = '00000000-0000-4000-8000-000000000001';
  const coworker = '00000000-0000-4000-8000-000000000002';
  const operations = '00000000-0000-4000-8000-000000000003';
  const event = '00000000-0000-4000-8000-000000000011';
  const foreignEvent = '00000000-0000-4000-8000-000000000012';
  const cancelledEvent = '00000000-0000-4000-8000-000000000013';
  const newEvent = '00000000-0000-4000-8000-000000000014';
  const firstRequest = '00000000-0000-4000-8000-000000000021';
  const items = JSON.stringify([{ sku: 'SOL-EXT', nombre_insumo: 'Extensión', cantidad: 2, es_retornable: true }]);
  const read = async (sql, values) => (await db.query(sql, values)).rows;
  const login = id => db.exec(`RESET ROLE; SET ROLE authenticated; SELECT set_config('request.jwt.claim.sub','${id}',false);`);
  const migration = name => fs.readFileSync(`supabase/migrations/${name}.sql`, 'utf8');
  const insertEvent = `INSERT INTO calendar_events(id, status, assigned_worker_id, co_workers) VALUES ('${newEvent}', 'scheduled', '${worker}', '{}')`;

  try {
    await db.exec(`
      CREATE ROLE authenticated; CREATE ROLE anon; CREATE ROLE service_role;
      CREATE SCHEMA auth; GRANT USAGE ON SCHEMA auth TO authenticated;
      CREATE TABLE auth.users(id uuid PRIMARY KEY);
      CREATE SCHEMA storage;
      CREATE TABLE storage.objects(id uuid PRIMARY KEY);
      CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
      CREATE FUNCTION public.uuid_generate_v4() RETURNS uuid LANGUAGE sql AS $$ SELECT gen_random_uuid() $$;
      CREATE TYPE public.item_condition AS ENUM ('perfect','used','damaged','lost','excellent','good','fair');
      CREATE TABLE public.app_user_access(user_id uuid PRIMARY KEY, role text NOT NULL, display_name text, active boolean NOT NULL);
      INSERT INTO public.app_user_access VALUES
        ('${worker}','facilitador_externo','Cuenta de campo',true),
        ('${coworker}','facilitador_externo','Otra cuenta de campo',true),
        ('${operations}','admin_operaciones','Operaciones',true);
      CREATE FUNCTION public.current_app_role() RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
        SELECT role FROM app_user_access WHERE user_id = auth.uid() AND active
      $$;
      CREATE FUNCTION public.is_admin_operaciones() RETURNS boolean LANGUAGE sql STABLE AS $$
        SELECT coalesce(public.current_app_role() IN ('gerencia_general','admin_operaciones'),false)
      $$;
      CREATE FUNCTION public.app_can_schedule_category(text) RETURNS boolean LANGUAGE sql STABLE AS $$
        SELECT public.is_admin_operaciones()
      $$;
      CREATE TABLE public.facilitadores(id uuid PRIMARY KEY, user_id uuid, activo boolean, nombre_completo text, creado_en timestamptz DEFAULT now());
      INSERT INTO public.facilitadores(id,user_id,activo,nombre_completo) VALUES
        ('${worker}','${worker}',true,'Facilitador propio'), ('${coworker}','${coworker}',true,'Facilitador acompañante');
      CREATE TABLE public.calendar_events(id uuid PRIMARY KEY, status text, assigned_worker_id uuid, co_workers uuid[], facilitador_id uuid,
        consecutivo_siggy text, assigned_worker_name text, company_name_snapshot text, title text, start_time timestamptz);
      INSERT INTO public.calendar_events VALUES
        ('${event}','scheduled','${worker}','{${coworker}}','${worker}','QA-001','Facilitador propio','Empresa de prueba','Inspección',now()),
        ('${foreignEvent}','scheduled','${coworker}','{}','${coworker}','QA-002','Facilitador acompañante','Empresa de prueba','Otra actividad',now()),
        ('${cancelledEvent}','cancelled','${worker}','{}','${worker}','QA-003','Facilitador propio','Empresa de prueba','Cancelada',now());
      ALTER TABLE public.calendar_events ADD COLUMN category text NOT NULL DEFAULT 'capacitacion';
      CREATE TABLE public.inventario_tecnologico(id uuid PRIMARY KEY);
      CREATE TABLE public.insumos_catalogo(sku text PRIMARY KEY,nombre_insumo text,categoria text,
        unidad_medida text,es_retornable boolean,ubicacion_bodega text,activo boolean,stock_actual integer,costo_unitario integer);
      INSERT INTO public.insumos_catalogo VALUES ('KIT-1','Kit','SST','CAJA',true,'Estante',true,2,42);
      CREATE TABLE public.custodia_dispositivos(id uuid PRIMARY KEY, estado text, assigned_worker_id uuid, facilitador_id text);
      INSERT INTO public.custodia_dispositivos VALUES ('${event}','EN_USO','${worker}','${worker}');
      GRANT SELECT ON public.calendar_events, public.facilitadores TO authenticated;
      CREATE PUBLICATION supabase_realtime;
    `);
    for (const [file, table] of [
      ['20261026000004_calendar_and_logistics_integration', 'event_inventory'],
      ['20261107000003_pedidos_bodega_y_catalogo_insumos', 'pedidos_bodega_actividad'],
    ]) {
      const ddl = migration(file).match(new RegExp(`CREATE TABLE IF NOT EXISTS public\\.${table} \\([\\s\\S]*?\\);`));
      assert.ok(ddl, `No se encontró el esquema de ${table}`);
      await db.exec(ddl[0]);
    }
    for (const table of ['calendar_events', 'event_inventory', 'pedidos_bodega_actividad', 'custodia_dispositivos', 'insumos_catalogo']) {
      await db.exec(`ALTER TABLE public.${table} ENABLE ROW LEVEL SECURITY;
        GRANT ALL ON public.${table} TO authenticated;
        CREATE POLICY legacy ON public.${table} FOR ALL TO authenticated USING(true) WITH CHECK(true);`);
    }
    await db.exec(migration('20261125000001_security_access_fences'));
    await db.exec(migration('20261214000001_facilitator_inventory_extra_requests'));
    await db.exec(migration('20261214000002_facilitator_material_permissions'));
    await db.exec(migration('20261214000003_warehouse_movements'));
    await db.exec("ALTER TABLE insumos_catalogo ADD COLUMN codigo_barras_qr text; UPDATE insumos_catalogo SET codigo_barras_qr='ETIQUETA-01'");
    await db.exec(migration('20261221000001_material_catalog_qr'));
    await db.exec('SET ROLE anon');
    await assert.rejects(db.exec('SELECT * FROM get_facilitator_material_catalog_qr()'), /permission denied/);
    await db.exec('RESET ROLE');
    assert.deepEqual(await read('SELECT * FROM get_facilitator_material_catalog_qr()'), []);
    await db.exec(`INSERT INTO event_inventory(event_id,item_name) VALUES ('${event}','Material previsto');`);

    await login(worker);
    assert.equal((await read('SELECT costo_unitario FROM insumos_catalogo')).length, 0);
    assert.deepEqual(await read('SELECT sku,unidad_medida FROM get_facilitator_material_catalog()'), [{sku:'KIT-1',unidad_medida:'CAJA'}]);
    assert.deepEqual(await read('SELECT * FROM get_facilitator_material_catalog_qr()'), [{
      sku:'KIT-1',nombre_insumo:'Kit',categoria:'SST',unidad_medida:'CAJA',
      es_retornable:true,ubicacion_bodega:'Estante',codigo_barras_qr:'ETIQUETA-01',
    }]);
    await assert.rejects(db.exec(insertEvent), /row-level security/);
    assert.equal((await read(`DELETE FROM calendar_events WHERE id='${event}' RETURNING id`)).length, 0);
    assert.deepEqual(await read(`UPDATE calendar_events SET status='in_progress' WHERE id='${event}' RETURNING status`), [{status:'in_progress'}]);
    assert.equal((await read(`UPDATE event_inventory SET quantity_checked_out=1 WHERE event_id='${event}' RETURNING *`)).length, 0);
    assert.equal((await read(`UPDATE custodia_dispositivos SET estado='RETORNADO' RETURNING *`)).length, 0);
    await assert.rejects(db.exec(`INSERT INTO pedidos_bodega_actividad(numero_pedido, facilitador_nombre, actividad_titulo) VALUES ('Pedido','Campo','Actividad')`), /row-level security/);
    await assert.rejects(db.exec(`INSERT INTO event_inventory(event_id,item_name) VALUES ('${event}','No autorizado')`), /row-level security/);
    await assert.rejects(db.query(`INSERT INTO solicitudes_insumos_facilitador(event_id,requested_by_name,items_solicitados) VALUES ($1,'Facilitador',$2)`, [foreignEvent,items]), /asignada a tu cuenta/);
    await assert.rejects(db.query(`INSERT INTO solicitudes_insumos_facilitador(event_id,requested_by_name,items_solicitados) VALUES ($1,'Facilitador',$2)`, [cancelledEvent,items]), /asignada a tu cuenta/);
    await assert.rejects(db.query(`INSERT INTO solicitudes_insumos_facilitador(event_id,requested_by_name,items_solicitados) VALUES ($1,'Facilitador',$2)`, [event,items.replace('"cantidad":2','"cantidad":0')]), /cantidad entera positiva/);
    const request = await read(`INSERT INTO solicitudes_insumos_facilitador(id,event_id,facilitador_id,requested_by_name,consecutivo_siggy,items_solicitados,estado)
      VALUES ($1,$2,$3,'Nombre modificado','Otro consecutivo',$4,'APROBADA') RETURNING *`, [firstRequest,event,coworker,items]);
    assert.equal(request[0].estado, 'PENDIENTE');
    assert.equal(request[0].facilitador_id, worker);
    assert.equal(request[0].requested_by_name, 'Facilitador propio');
    assert.equal(request[0].consecutivo_siggy, 'QA-001');
    await db.query(`INSERT INTO solicitudes_insumos_facilitador(id,event_id,requested_by_name,items_solicitados)
      VALUES ($1,$2,'Facilitador',$3) ON CONFLICT(id) DO NOTHING`, [firstRequest,event,items]);
    await assert.rejects(db.query(`SELECT review_facilitator_inventory_request($1,true)`, [firstRequest]), /Solo Dirección u Operaciones/);
    await login(coworker);
    assert.equal((await read('SELECT * FROM solicitudes_insumos_facilitador')).length, 0);
    const [second] = await read(`INSERT INTO solicitudes_insumos_facilitador(event_id,requested_by_name,items_solicitados) VALUES ($1,'Campo',$2) RETURNING id`, [event,items]);

    await login(operations);
    await db.exec(insertEvent);
    assert.equal((await read(`DELETE FROM calendar_events WHERE id='${newEvent}' RETURNING id`)).length, 1);
    assert.equal((await read('SELECT * FROM solicitudes_insumos_facilitador')).length, 2);
    await assert.rejects(db.query(`SELECT review_facilitator_inventory_request($1,false)`, [second.id]), /escribe el motivo/);
    await db.query(`SELECT review_facilitator_inventory_request($1,true,'Autorizada')`, [firstRequest]);
    await db.query(`SELECT review_facilitator_inventory_request($1,true)`, [second.id]);
    assert.deepEqual(await read(`SELECT quantity_planned FROM event_inventory WHERE item_name='Extensión'`), [{quantity_planned:4}]);
    assert.deepEqual(await read(`SELECT total_items_planeados FROM pedidos_bodega_actividad`), [{total_items_planeados:4}]);
    await assert.rejects(db.query(`SELECT review_facilitator_inventory_request($1,true)`, [firstRequest]), /no está pendiente/);
    assert.equal((await read(`UPDATE custodia_dispositivos SET estado='RETORNADO' RETURNING *`)).length, 1);
    const [manual] = await read('SELECT id,actualizado_en::text AS version FROM pedidos_bodega_actividad');
    const move = (order, action, lines = null) => read(
      'SELECT record_warehouse_movement($1,$2,$3,$4) AS result', [order.id,action,order.version,lines && JSON.stringify(lines)]);
    const [{result: sent}] = await move(manual,'dispatch');
    assert.equal(sent.total_items_despachados,4);
    await assert.rejects(move(manual,'dispatch'),/pedido cambió/);
    const [partial] = await move({id:manual.id,version:sent.actualizado_en},'return',
      [{cantidadDevuelta:1,condicion:'perfect'},{cantidadDevuelta:0,condicion:'perfect'}]);
    assert.equal(partial.result.estado_pedido,'NOVEDAD_PENDIENTE');
    const catalogItems = JSON.stringify([{sku:'KIT-1', nombre_insumo:'Kit', cantidad:4}]);
    await login(worker);
    const [extra] = await read(`INSERT INTO solicitudes_insumos_facilitador(event_id,requested_by_name,items_solicitados)
      VALUES ($1,'Campo',$2) RETURNING id`, [event,catalogItems]);
    await login(operations);
    const [approved] = await read('SELECT review_facilitator_inventory_request($1,true) AS result',[extra.id]);
    assert.notEqual(approved.result.pedido_id,manual.id);
    const [supplement] = await read('SELECT id,actualizado_en::text AS version,items_pedido FROM pedidos_bodega_actividad WHERE id=$1',[approved.result.pedido_id]);
    assert.equal(supplement.items_pedido[0].unidad_medida,'CAJA');
    await assert.rejects(move(supplement,'dispatch'),/Existencias insuficientes/);
    assert.deepEqual(await read('SELECT stock_actual FROM insumos_catalogo'),[{stock_actual:2}]);
    assert.deepEqual(await read("SELECT quantity_checked_out FROM event_inventory WHERE item_name='Kit'"),[{quantity_checked_out:0}]);
    await db.exec("UPDATE insumos_catalogo SET stock_actual=6 WHERE sku='KIT-1'");
    const [secondOrder] = await read(`INSERT INTO pedidos_bodega_actividad(numero_pedido,facilitador_nombre,actividad_titulo,items_pedido,total_items_planeados)
      VALUES ('Pedido simultáneo','Campo','Visita',$1,4) RETURNING id,actualizado_en::text AS version`,[JSON.stringify(supplement.items_pedido)]);
    const results = await Promise.allSettled([move(supplement,'dispatch'),move(secondOrder,'dispatch')]);
    assert.equal(results.filter(result => result.status === 'fulfilled').length,1);
    assert.deepEqual(await read('SELECT stock_actual FROM insumos_catalogo'),[{stock_actual:2}]);
    await db.exec(`UPDATE pedidos_bodega_actividad SET consecutivo_siggy='QA-002' WHERE id='${secondOrder.id}'`);
    const [legacyOrder] = await read(`INSERT INTO pedidos_bodega_actividad(numero_pedido,consecutivo_siggy,facilitador_nombre,actividad_titulo,items_pedido,total_items_planeados)
      VALUES ('Desde cotización','QA-002','Campo','Visita',$1,4) RETURNING id`,[JSON.stringify(supplement.items_pedido)]);
    await login(coworker);
    const [legacyExtra] = await read(`INSERT INTO solicitudes_insumos_facilitador(event_id,requested_by_name,items_solicitados)
      VALUES ($1,'Campo',$2) RETURNING id`,[foreignEvent,items]);
    await login(operations);
    const [linked] = await read('SELECT review_facilitator_inventory_request($1,true) AS result',[legacyExtra.id]);
    assert.equal(linked.result.pedido_id,legacyOrder.id);
    assert.deepEqual(await read('SELECT sum(quantity_planned)::int AS total FROM event_inventory WHERE event_id=$1',[foreignEvent]),[{total:6}]);
    await db.exec(`UPDATE calendar_events SET status='completed' WHERE id='${event}';`);
    await login(worker);
    await assert.rejects(db.query(`INSERT INTO solicitudes_insumos_facilitador(event_id,requested_by_name,items_solicitados)
      VALUES ($1,'Campo',$2)`,[event,items]),/actividad debe estar activa/);
    console.log('Facilitator permissions passed: protected scheduling, custody and dispatch, own requests, retry, atomic approval and quantities.');
  } finally {
    await db.close();
  }
};
