const assert = require("node:assert/strict");
const fs = require("node:fs");
const {PGlite} = require("../tmp/technical-db-runtime/node_modules/@electric-sql/pglite");
const build = require("esbuild").buildSync({
  stdin: {contents:'export * from "./src/services/arlImport"; export {mergeOrder} from "./src/services/arlAssistance"',resolveDir:process.cwd()},
  platform:"node",bundle:true,write:false,format:"cjs",packages:"external",define:{"import.meta.env":"{}"}
});
const mod = {exports:{}};
new Function("module","exports","require",build.outputFiles[0].text)(mod,mod.exports,require);
const {formats,parseOrder,labeledOrder,mergeOrder} = mod.exports;
const docs = "Entregables:\nCantidad de entregables: 1\n1. Informe tipo A\nRequiere informe: Sí";
const order = parseOrder("Colmena","No.Orden de Servicio 123456\nActividad: Taller\nCantidad solicitada: 3 (HORAS)\n"+docs+"\nNota: Texto\nObservaciones: Visita");
assert.equal(order.service,"Taller");
assert.equal(order.instructions,"Visita");
const forbidden = {report:"Sí",delivery:"Informe tipo A",count:"1",billingReport:"Sí",deliveryItems:"Informe tipo A"};
function check(values) {
  for(const key in forbidden) assert.ok(!(key in values),key);
  assert.ok(!JSON.stringify(values).includes("Informe tipo A"));
}
check(order);
for(const format of formats){
  const local = labeledOrder("Empresa: Prueba\n"+docs+"\nHorario: 08:00",format);
  check(local);
  check(mergeOrder(format,local,forbidden).values);
}

async function verify(db){
  await db.exec(`
    create role anon;
    create role authenticated;
    create table calendar_events(id uuid, technical_activity_id uuid, technical_workspace_id uuid);
    create table order_cards(k text,body jsonb);
    create table technical_workspaces(id uuid,payload jsonb);
    create table activity_requirements(activity uuid,origin text,titles text[]);
    create table ludic_order_details(event_id uuid,required_files text);
    create function assignment_key(uuid) returns text language sql as $$select 'order1'::text$$;
    create function assignment_checklist(text) returns text[] language sql as $$select array['Anterior']$$;
    insert into order_cards values ('order1','{"requiredFiles":"Anterior"}');
    insert into calendar_events values (gen_random_uuid(),null,null);
  `);
  await db.exec(fs.readFileSync("supabase/migrations/20261230000007_activity_only_files.sql","utf8"));
  const files = async () => (await db.query("select activity_files(id) as docs from calendar_events")).rows.map(r=>r.docs).flat().sort();
  assert.deepEqual(await files(),["Anterior"]);
  await db.exec(`
    insert into calendar_events values (gen_random_uuid(),null,null), (gen_random_uuid(),gen_random_uuid(),gen_random_uuid());
    insert into ludic_order_details select id,'Acta' from calendar_events where technical_activity_id is null and id not in (select activity from legacy_activity_files);
    insert into technical_workspaces select technical_workspace_id,jsonb_build_object('activities',jsonb_build_array(jsonb_build_object('id',technical_activity_id,'requiredFiles','Informe'))) from calendar_events where technical_activity_id is not null;
    insert into calendar_events values (gen_random_uuid(),null,null);
  `);
  assert.deepEqual(await files(),["Acta","Anterior","Informe"]);
  await db.exec("insert into activity_requirements select activity,origin,'{}' from legacy_activity_files");
  assert.deepEqual(await files(),["Acta","Informe"]);
  console.log("OK - recepción, requisitos independientes y compatibilidad");
}
const db = new PGlite();
verify(db).finally(()=>db.close());
