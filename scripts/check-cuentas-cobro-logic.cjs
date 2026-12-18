const assert = require("node:assert/strict"),
  fs = require("node:fs"),
  path = require("node:path"),
  Module = require("node:module"),
  esbuild = require("esbuild");

(async () => {
  let epoch = 0,
    live = true,
    cacheFails = false,
    remoteFails = false,
    mutations = 0,
    lastPayload;
  const person = { id: crypto.randomUUID(), user_id: crypto.randomUUID() },
    cache = new Map();
  const client = {
    from(table) {
      if (table === "facilitadores")
        return {
          select() {
            return this;
          },
          or() {
            return this;
          },
          maybeSingle: async () => ({ data: person, error: null }),
        };
      assert.equal(table, "cuentas_cobro_facilitadores");
      return {
        upsert(payload) {
          mutations++;
          lastPayload = structuredClone(payload);
          return {
            select() {
              return {
                single: async () =>
                  remoteFails
                    ? { error: { message: "Rejected fixture write" } }
                    : {
                        data: {
                          id: payload.id,
                          facilitador_id: payload.facilitador_id,
                          assigned_worker_id: payload.assigned_worker_id,
                          detalles_actividades: [
                            {
                              event_id: "event",
                              actividad_titulo: "Actual calendar title",
                              horas: 0.5,
                              tarifa_hora: 100,
                              subtotal: 50,
                            },
                          ],
                        },
                        error: null,
                      },
              };
            },
          };
        },
      };
    },
  };
  const filename = path.resolve("src/services/cuentasCobroService.ts"),
    mod = new Module(filename);
  mod.paths = Module._nodeModulePaths(process.cwd());
  const native = mod.require.bind(mod);
  mod.require = (name) => {
    if (name.endsWith("/lib/accountStorage"))
      return {
        captureAccountGuard() {
          const expected = epoch;
          return () => {
            if (epoch !== expected) throw Error("Account changed");
          };
        },
        appStorage: {
          getItem: (key) => cache.get(key) || null,
          setItem(key, value) {
            if (cacheFails) throw Error("Storage full");
            cache.set(key, value);
          },
        },
      };
    if (name.endsWith("/lib/supabase"))
      return {
        getSupabaseClient: () => client,
        isLiveSupabaseConfigured: () => live,
      };
    if (name === "./ludicaCalendarService") return {};
    if (name.endsWith("/lib/demoDataCleanup"))
      return { isDemoRecord: () => false };
    return native(name);
  };
  mod._compile(
    esbuild.transformSync(fs.readFileSync(filename, "utf8"), {
      loader: "ts",
      format: "cjs",
    }).code,
    filename,
  );
  const service = mod.exports.CuentasCobroService;
  service.getCuentasCobro = async () => [];
  const claim = {
    id: crypto.randomUUID(),
    numero_consecutivo: "ISOLATED-CLAIM",
    facilitador_id: person.user_id,
    facilitador_nombre: "Isolated person",
    periodo_mes_anio: "2026-11",
    fecha_radicacion: "2026-11-11T12:00:00Z",
    estado: "RADICADA",
    total_horas: 0.5,
    total_honorarios: 50,
    total_viaticos: 0,
    total_liquidado: 50,
    items: [],
  };
  const saved = await service.saveCuentaCobro(claim);
  assert.equal(
    lastPayload.facilitador_id,
    person.id,
    "Legacy Auth identity resolves to the actual business identity",
  );
  assert.equal(lastPayload.assigned_worker_id, person.user_id);
  assert.equal(saved.facilitador_id, person.id);
  assert.equal(
    saved.items[0].actividad_titulo,
    "Actual calendar title",
    "Return canonical server data instead of stale client fields",
  );
  const cachedBefore = cache.get("siggy_v45_cuentas_cobro");
  remoteFails = true;
  await assert.rejects(service.saveCuentaCobro(claim), /Rejected/);
  assert.equal(cache.get("siggy_v45_cuentas_cobro"), cachedBefore);
  remoteFails = false;
  await service.saveCuentaCobro({
    ...claim,
    estado: "PAGADA",
    assigned_worker_id: null,
  });
  assert.equal(
    lastPayload.facilitador_id,
    person.user_id,
    "Historical paid identity is preserved during support-file maintenance",
  );
  assert.equal(lastPayload.assigned_worker_id, null);
  cacheFails = true;
  const warn = console.warn;
  let warning = 0;
  console.warn = () => warning++;
  try {
    assert.equal((await service.saveCuentaCobro(claim)).id, claim.id);
  } finally {
    console.warn = warn;
  }
  assert.equal(
    warning,
    1,
    "A confirmed remote save is not falsely reported as failed when local cache is full",
  );
  live = false;
  await assert.rejects(
    service.saveCuentaCobro({ ...claim, estado: "BORRADOR" }),
    /Storage full/,
    "An offline draft must never report success without local persistence",
  );
  cacheFails = false;
  await assert.rejects(
    service.saveCuentaCobro(claim),
    /Supabase/,
    "An offline draft is not a submitted shared account",
  );
  await assert.rejects(service.purgarSoportesAntiguos(),/Supabase/);
  live = true;
  let workItems = [{ event_id: crypto.randomUUID(), technical_execution_id: crypto.randomUUID(),
    technical_workspace_id: crypto.randomUUID(), technical_assignment_id: crypto.randomUUID(),
    titulo: "Servicio técnico aprobado", fecha: "2026-11-10", horas: 1.5, tarifa_hora: 125, eligible: true, rate_source: "technical_assignment" }];
  client.rpc = async (name, params) => {
    assert.equal(name, "get_calendar_facilitator_work_items");
    assert.equal(params.p_facilitator, person.id);
    return { data: workItems, error: null };
  };
  const technicalClaim = await service.generarDesdeEventosCalendario(person.id, "Persona de prueba", "", "2026-11", [], 999, 20);
  assert.equal(technicalClaim.total_horas, 1.5);
  assert.equal(technicalClaim.total_honorarios, 187.5);
  assert.equal(technicalClaim.total_liquidado, 207.5);
  assert.equal(technicalClaim.items[0].tarifa_hora, 125, "Technical billing keeps the assignment rate instead of the entered default");
  assert.equal(technicalClaim.items[0].technical_execution_id, workItems[0].technical_execution_id);
  assert.equal(technicalClaim.items[0].technical_workspace_id, workItems[0].technical_workspace_id);
  assert.equal(technicalClaim.items[0].technical_assignment_id, workItems[0].technical_assignment_id);
  const prepare = () => service.generarDesdeEventosCalendario(person.id, "Persona de prueba", "", "2026-11", [], 999);
  workItems.push({ ...workItems[0] });
  await assert.rejects(prepare(), /repetida/);
  workItems[1].technical_execution_id = crypto.randomUUID();
  assert.equal((await prepare()).total_honorarios, 375, "Two distinct partial executions can share a visit");
  delete workItems[1].technical_execution_id;
  await assert.rejects(prepare(), /repetida/, "A whole visit cannot be added to one of its own partial executions");
  workItems = [{ ...workItems[0], eligible: false }];
  await assert.rejects(service.generarDesdeEventosCalendario(person.id, "Persona de prueba", "", "2026-11", [], 999), /tarifa pendiente/);
  const beforePurge = [...cache];
  client.rpc = async (name,params) => {
    assert.equal(name,"billing_retention_today");
    assert.equal(params.p_action,"purge");
    return {data:null,error:{message:"Operación rechazada"}};
  };
  await assert.rejects(service.purgarSoportesAntiguos(),/Operación rechazada/);
  assert.deepEqual([...cache],beforePurge,"A failed removal must not change local claims");
  client.rpc = async () => ({data:{status:"success",simulacion:true,cuentas_afectadas:1},error:null});
  await assert.rejects(service.purgarSoportesAntiguos(), /no confirmó/);
  assert.deepEqual([...cache], beforePurge);
  const approve = () => service.actualizarEstadoRevision(claim, "APROBADA");
  await assert.rejects(approve(), /no está disponible/);
  for (const change of [{estado:"PAGADA"}, {total_liquidado:70}, {fecha_revision:"2026-11-12"}]) {
    service.getCuentasCobro = async () => [{...claim,...change}];
    await assert.rejects(approve(), /cambió/);
  }
  service.getCuentasCobro = async () => [claim];
  const originalFrom = client.from;
  const filters = {};
  let conflict = true, notifications = 0;
  client.from = (table) => {
    if (table === "notificaciones_facilitador") return {
      async insert() { notifications++; return {error:{message:"Notification failed"}}; },
    };
    assert.equal(table, "cuentas_cobro_facilitadores");
    return {
      update() { return this; },
      eq(field,value) { filters[field] = value; return this; },
      is(field,value) { filters[field] = value; return this; },
      select() { return this; },
      single: async () => conflict ? {error:{code:"PGRST116"}} : {data:{...claim,estado:"APROBADA"}},
    };
  };
  await assert.rejects(approve(), /otra sesión/);
  assert.equal(notifications,0);
  assert.deepEqual(filters, {id:claim.id,estado:"RADICADA",fecha_radicacion:claim.fecha_radicacion,
    facilitador_id:claim.facilitador_id,total_liquidado:50,fecha_revision:null});
  conflict = false;
  const reviewed = await approve();
  assert.equal(reviewed.cuenta.estado, "APROBADA");
  assert.equal(reviewed.notificada, false);
  assert.equal(notifications,1);
  const notificationKey = "siggy_v45_notificaciones_facilitador";
  const unread = JSON.stringify([{id:"notice",facilitador_id:person.id,leida:false}]);
  cache.set(notificationKey, unread);
  let receipt = {data:null,error:{message:"Denied"}};
  client.from = () => ({
    select() {return this;}, update(){return this;}, eq(){return this;},
    order:async()=>({data:[],error:null}),single:async()=>receipt,
  });
  assert.deepEqual(await service.getNotificaciones(), [], "An empty inbox cannot resurrect cached notices");
  await assert.rejects(service.marcarLeida("notice"),/confirmar la lectura/);
  assert.equal(cache.get(notificationKey),unread);
  receipt = {data:{id:"notice",leida:true},error:null};
  await service.marcarLeida("notice");
  assert.equal(JSON.parse(cache.get(notificationKey))[0].leida,true);
  client.from = originalFrom;
  let release;
  service.getCuentasCobro = () => new Promise((resolve) => (release = resolve));
  const before = mutations,
    pending = service.saveCuentaCobro(claim);
  epoch++;
  release([]);
  await assert.rejects(pending, /Account changed/);
  assert.equal(
    mutations,
    before,
    "A session change before the write cannot submit the previous account's work",
  );
  console.log(
    "Cobros verificados con respuestas aisladas del SDK. Se comprobaron horas, tarifas, ejecuciones parciales, identidad, revisiones concurrentes, avisos, retención, almacenamiento lleno, borradores locales y cambios de sesión.",
  );
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
