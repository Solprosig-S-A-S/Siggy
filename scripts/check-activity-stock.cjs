const {PGlite}=require('../tmp/technical-db-runtime/node_modules/@electric-sql/pglite');
const fs=require('node:fs');
const assert=require('node:assert/strict');
(async()=>{
 const db=new PGlite();
 try{
  const ev='00000000-0000-0000-0000-000000000001',other='00000000-0000-0000-0000-000000000002';
  await db.exec(`create role anon; create role authenticated; create schema auth;
    create function auth.uid() returns uuid language sql as $$select '${ev}'::uuid$$;
    create function public.current_app_role() returns text language sql as $$select current_setting('test.role')$$;
    create table calendar_events(id uuid,status text,technical_workspace_id uuid,technical_activity_id uuid,description text);
    create table technical_workspaces(id uuid,payload jsonb);
    create table insumos_catalogo(sku text,nombre_insumo text,unidad_medida text,activo boolean,stock_actual int);
    create table pedidos_bodega_actividad(event_id uuid,estado_pedido text,items_pedido jsonb);
    insert into insumos_catalogo values('X','Demo','unidad',true,5);
    insert into calendar_events values('${ev}','scheduled',null,null,E'Interno\\nMaterial para la actividad: 4 × Demo [SKU: X]'),('${other}','scheduled',null,null,null);
    insert into pedidos_bodega_actividad values
    ('${ev}','SOLICITADO','[{"sku":"X","cantidad_solicitada":2}]'),
    ('${ev}','CANCELADO','[{"sku":"X","cantidad_solicitada":12}]'),
    ('${other}','DESPACHADO_BODEGA','[{"sku":"X","cantidad_solicitada":1}]');
    set test.role='facilitador_externo';`);
  await db.exec(fs.readFileSync('supabase/migrations/20261230000006_activity_stock.sql','utf8'));
  const read=async(id=null)=>(await db.query('select activity_stock($1) result',[id])).rows[0].result;
  await assert.rejects(read(),/Sin acceso/);
  for(const role of ['ludica_vivencial','tecnica_higiene']){
    await db.exec("set test.role='"+role+"'");
    const data=await read();
    assert.equal(data.items[0].reserved,2);assert.equal(data.items[0].ordered,0);
    await assert.rejects(read(ev),/Sin acceso/);
  }
  await db.exec("set test.role='admin_operaciones'");
  const plan=await read(ev);
  assert.deepEqual(plan.lines,['Material para la actividad: 4 × Demo [SKU: X]']);
  assert.equal(plan.items[0].ordered,2);
  await db.exec(`update calendar_events set technical_workspace_id='${ev}',technical_activity_id='${other}';
    insert into technical_workspaces values('${ev}','{"activities":[{"id":"${other}","description":"Material para la actividad: equipo"}]}')`);
  const tech=await read(ev);
  assert.deepEqual(tech.lines,['Material para la actividad: equipo']);
  assert.equal(tech.items[0].ordered,3);
  assert.equal(tech.items[0].stock,5);
  console.log('OK permisos, actividad técnica compartida, Lúdica, cancelaciones y saldo físico');
 }finally{await db.close()}
})().catch(e=>{console.error(e.message);process.exitCode=1});
