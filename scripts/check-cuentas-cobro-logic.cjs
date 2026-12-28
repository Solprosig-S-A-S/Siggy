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
  const { scheduledHours, previewFees } = mod.exports;
  const start_time = "2026-12-01T08:00:00-05:00";
  assert.equal(scheduledHours({start_time,end_time:"2026-12-01T08:45:00-05:00"}),.75);
  assert.equal(scheduledHours({start_time,end_time:"2026-12-01T08:15:00-05:00"}),.25);
  assert.equal(scheduledHours({start_time,end_time:start_time}),null);
  const visit = { event_id:"v",eligible:true,horas:.75 };
  const technical = {...visit,rate_source:"technical_assignment",tarifa_hora:80};
  assert.deepEqual(previewFees([technical,{...technical,horas:1,tarifa_hora:100}],999).get("v"),{hours:1.75,fees:160,assigned:true});
  assert.equal(previewFees([technical,{...technical,eligible:false}],999).get("v"),null);
  assert.equal(previewFees([visit],100).get("v").fees,75);
  assert.equal(previewFees([{...visit,rate_source:"field_plan",plan_revision:1,tarifa_hora:40}],999).get("v").fees,30);
  const sourceFrom = client.from;
  const periods = ["2026-12","2026-11","2026-10"].map((periodo_mes_anio,i) => ({
    id: crypto.randomUUID(), facilitador_id:person.id, periodo_mes_anio, total_liquidado:100+i,
    actualizado_en:"2026-12-19T10:00:00.123456Z", estado:"RADICADA",
  }));
  let pageMode = "regular";
  client.from = (table) => {
    if (table !== "cuentas_cobro_facilitadores") return sourceFrom(table);
    return {
      select() {return this;}, order() {return this;}, or() {return this;},
      async range(start) {
        if (pageMode === "empty") return {data:[],count:0,error:null};
        const data = pageMode === "duplicate" && start > 0 ? [periods[1]] : periods.slice(start,start+2);
        const count = pageMode === "changed" && start > 0 ? periods.length + 1 : periods.length;
        return {data,count,error:null};
      },
    };
  };
  const loaded = await service.getCuentasCobro(person.id,true);
  assert.equal(loaded.length,3);
  assert.equal(loaded[2].actualizado_en,periods[2].actualizado_en);
  for (pageMode of ["duplicate","changed"])
    await assert.rejects(service.getCuentasCobro(person.id,true),/versión actual/);
  pageMode = "empty";
  assert.deepEqual(await service.getCuentasCobro(person.id,true),[]);
  client.from = sourceFrom;
  service.getCuentasCobro = async () => [];
  const claim = {
    id: crypto.randomUUID(),
    numero_consecutivo: "ISOLATED-CLAIM",
    facilitador_id: person.user_id,
    facilitador_nombre: "Isolated person",
    periodo_mes_anio: "2026-11",
    fecha_radicacion: "2026-11-11T12:00:00Z",
    actualizado_en: "2026-11-11T12:00:00.123456Z",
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
  await assert.rejects(service.generarDesdeEventosCalendario(person.id, "Persona de prueba", "", "2026-11", [], 999, 20),/autorización de otros viáticos/);
  const technicalClaim = await service.generarDesdeEventosCalendario(person.id, "Persona de prueba", "", "2026-11", [], 999, 0);
  assert.equal(technicalClaim.total_horas, 1.5);
  assert.equal(technicalClaim.total_honorarios, 187.5);
  assert.equal(technicalClaim.total_liquidado, 187.5);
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
  workItems=[{event_id:crypto.randomUUID(),eligible:true,horas:1.5,field_revision:1,
    transport_amount:26500,transport_outbound:12000,transport_return:14500,transport_payer:"personal"}];
  const claimWithExtras=()=>service.generarDesdeEventosCalendario(person.id,"Persona de prueba","","2026-11",[],10000,1000);
  await assert.rejects(claimWithExtras,/autorización de otros viáticos/);
  workItems[0].other_ceiling=999;
  await assert.rejects(claimWithExtras,/superan lo autorizado/);
  workItems[0].other_ceiling=1000;
  const field=await claimWithExtras();
  assert.equal(field.total_viaticos,27500);
  assert.equal(field.total_liquidado,42500);
  Object.assign(workItems[0],{rate_source:"field_plan",tarifa_hora:100,horas:0.4});
  await assert.rejects(prepare(),/plan individual/);
  workItems[0].plan_revision=4;
  const agreed=await prepare();
  assert.equal(agreed.items[0].plan_revision,4);
  const duration = new Module("billingTime");
  duration._compile(esbuild.buildSync({entryPoints:["src/lib/billingTime.ts"],bundle:true,write:false,format:"cjs"}).outputFiles[0].text,"billingTime");
  assert.equal(duration.exports.billingTime(agreed.items[0]),"24 min asignados");
  assert.equal(duration.exports.billingTime(technicalClaim.items[0]),"1,5 h reconocidas");
  assert.equal(agreed.items[0].hora_inicio,"");
  Object.assign(workItems[0],{transport_ceiling:26499,other_ceiling:0});
  await assert.rejects(prepare(),/transporte autorizado/);
  workItems[0].transport_ceiling=26500;
  await assert.rejects(service.generarDesdeEventosCalendario(person.id,"Persona de prueba","","2026-11",[],999,1),/otros viáticos/);
  workItems[0].travel_pending=true;
  await assert.rejects(prepare(),/solicitud pendiente/);
  workItems[0].travel_pending=false;
  workItems[0].transport_payer="company";
  await assert.rejects(prepare(),/transportes/);
  workItems[0].transport_payer="shared";
  await assert.rejects(service.generarDesdeEventosCalendario(person.id,"Persona de prueba","","2026-11",[],999,0.001),/viáticos/);
  assert.equal(agreed.total_honorarios,40);
  assert.equal(agreed.total_liquidado,26540);
  workItems[0].transport_amount=50000;
  await assert.rejects(prepare(),/transportes/);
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
  for (const change of [{estado:"PAGADA"}, {total_liquidado:70}, {fecha_revision:"2026-11-12"},
    {soporte_pila_url:"updated",actualizado_en:"2026-11-11T12:00:00.123457Z"}]) {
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
      single: async () => conflict ? {error:{code:"PGRST116"}} :
        {data:{...claim,estado:"APROBADA",actualizado_en:"2026-11-12T12:00:00Z"}},
    };
  };
  await assert.rejects(approve(), /otra sesión/);
  assert.equal(notifications,0);
  assert.deepEqual(filters, {id:claim.id,estado:"RADICADA",fecha_radicacion:claim.fecha_radicacion,
    facilitador_id:claim.facilitador_id,total_liquidado:50,fecha_revision:null,actualizado_en:claim.actualizado_en});
  conflict = false;
  const reviewed = await approve();
  assert.equal(reviewed.cuenta.estado, "APROBADA");
  assert.equal(reviewed.cuenta.actualizado_en,"2026-11-12T12:00:00Z");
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
