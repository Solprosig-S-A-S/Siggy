const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const Module = require("node:module");
const esbuild = require("esbuild");
const React = require("react");
const { renderToStaticMarkup } = require("react-dom/server");
const cache = new Map();
const storage = new Map();
const localRecords = new Map();
let cloud = false, cloudError = null, cloudRows = [], writes = [], cloudRowsByTable = {};
global.localStorage = {
  getItem: key => storage.get(key) ?? null,
  setItem: (key, value) => storage.set(key, value),
  removeItem: key => storage.delete(key),
};
global.window = { confirm(message) { assert.match(message,/fuera de Cartagena/); return true; }, dispatchEvent() {}, location: { search: "" } };
global.CustomEvent = class { constructor(type) { this.type = type; } };
const cloudClient = { auth: { getSession: async () => ({ data: { session: { user: { id: "test-account" } } } }) }, rpc: async (name, args) => { writes.push({ rpc: name, args }); return { data: { ...args.p_event, updated_at: "2030-01-01T00:00:00Z" }, error: cloudError }; }, from: table => {
  let payload, operation, offset = 0, end;
  const query = { select() { return this; }, in() { return this; }, order() { return this; }, eq() { return this; }, is() { return this; }, neq() { return this; }, lt() { return this; }, gt() { return this; }, limit() { return this; }, range(a,b) { offset=a; end=b; return this; },
    upsert(value) { writes.push({ table, value }); return this; },
    insert(value) { payload=value; operation="insert"; writes.push({ table, value }); return this; },
    update(value) { payload=value; operation="update"; writes.push({ table, value }); return this; },
    delete() { writes.push({ table, action: "delete" }); return this; },
    async maybeSingle() { const data = cloudRowsByTable[table] ?? cloudRows; return { data: Array.isArray(data) ? data[0] ?? null : data, error: cloudError }; },
    async single() { return operation ? { data: { ...payload, updated_at: "2030-01-01T00:00:00Z" }, error: cloudError } : this.maybeSingle(); },
    then(resolve, reject) { const rows=cloudRowsByTable[table] ?? cloudRows; return Promise.resolve({ data: Array.isArray(rows) ? rows.slice(offset, end === undefined ? undefined : end+1) : rows, error: cloudError }).then(resolve, reject); },
  }; return query;
} };
function load(relative) {
  const filename = path.resolve(relative);
  if (cache.has(filename)) return cache.get(filename).exports;
  const compiled = new Module(filename); compiled.paths = Module._nodeModulePaths(process.cwd()); cache.set(filename, compiled);
  const nativeRequire = compiled.require.bind(compiled);
  compiled.require = name => {
    if (name.endsWith("/lib/supabase")) return { getRuntimeConfig: () => ({}), getSupabaseClient: () => cloud ? cloudClient : null, isLiveSupabaseConfigured: () => cloud, hasCloudSession: async () => cloud, isLiveGeminiConfigured: () => false, formatCOPCurrency: value => String(value) };
    if (name.endsWith("/localPersistence") || name.endsWith("/localPersistence.ts")) return { isLocalFileUrl: () => false, writeLocalRecord: async (k, v) => { localRecords.set(k, v); }, readLocalRecord: async k => localRecords.get(k) ?? null, readLocalRecords: async (p = "") => [...localRecords.entries()].filter(([k]) => k.startsWith(p)).map(([, v]) => v), deleteLocalRecord: async k => { localRecords.delete(k); }, listPendingFiles: async () => [] };
    if (name.endsWith(".css")) return {};
    if (name.startsWith(".")) {
      const resolved = path.resolve(path.dirname(filename), name);
      if (fs.existsSync(resolved) && /\.tsx?$/.test(resolved)) return load(resolved);
      for (const extension of [".ts", ".tsx"]) if (fs.existsSync(resolved + extension)) return load(resolved + extension);
    }
    return nativeRequire(name);
  };
  compiled._compile(esbuild.transformSync(fs.readFileSync(filename, "utf8"), { loader: filename.endsWith("tsx") ? "tsx" : "ts", format: "cjs" }).code, filename);
  return compiled.exports;
}
(async () => {
  const { setAccountScope, appStorage } = load("src/lib/accountStorage.ts");
  setAccountScope("test-account", "admin_operaciones");
  const { moduleFromSearch, modulePath } = load("src/lib/moduleNavigation.ts");
  assert.equal(moduleFromSearch("?modulo=ludica", "tecnica_higiene"), "LUDICA_ESTUDIO_PEDAGOGICO");
  assert.equal(moduleFromSearch("?modulo=usuarios", "admin_operaciones"), "MAPA_PROCESOS");
  assert.equal(moduleFromSearch("?modulo=tecnica", "facilitador_externo"), "FACILITADOR_PORTAL");
  assert.equal(moduleFromSearch("?modulo=tutorial", "facilitador_externo"), "TUTORIAL");
  assert.equal(moduleFromSearch("?modulo=constructor", "gerencia_general"), "MAPA_PROCESOS");
  assert.equal(modulePath("LOGISTICA_TRANSPORTE", new URL("https://example.test/?modulo=ludica&vista=mes")), "/?modulo=logistica&vista=mes");
  const cleanup = load("src/lib/demoDataCleanup.ts");
  const bridge = load("src/services/calendarBridgeService.ts");
  const service = load("src/services/ludicaCalendarService.ts");
  const testDate = service.bogotaDate();
  const actual = { id: "real-event", title: "Actividad registrada por el administrador", company_name_snapshot: "Empresa registrada", location_address: "Dirección indicada", latitude: 6.2442, longitude: -75.5812, activity_location: { latitude: 6.2442, longitude: -75.5812, label: "Dirección indicada", municipality: "Medellín", source: "map" }, category: "ludica_arl", start_time: service.calendarTimestamp(testDate, "08:00"), end_time: service.calendarTimestamp(testDate, "09:00"), status: "pending", assigned_worker_name: "", assigned_worker_id: null };
  appStorage.setItem("siggy_scheduled_calendar_events", JSON.stringify([{ ...actual, id: "ev_seed_1" }, actual]));
  appStorage.setItem("siggy_v45_facilitadores_pila", "[]");
  localStorage.setItem("unrelated_user_records", JSON.stringify([{ id: "ev_seed_1" }]));
  appStorage.setItem("siggy_sst_knowledge_base", JSON.stringify([{ id: "sample_doc_123", nombreArchivo: "Plantilla_Oficial_Solprosig_Alturas_2026.pdf" }, { id: "custom", nombreArchivo: "Mi documento.pdf" }]));
  cleanup.removeLegacyDemoData();
  assert.deepEqual(bridge.getLocalScheduledEvents(), [actual]);
  assert.equal(JSON.parse(localStorage.getItem("unrelated_user_records")).length, 1);
  assert.equal(JSON.parse(appStorage.getItem("siggy_sst_knowledge_base"))[0].id, "custom");
  assert.deepEqual(bridge.getLocalBacklogOrders(), []);
  assert.deepEqual(bridge.getLocalMovementLogs(), []);
  const types = load("src/types/enterprise.ts");
  assert.deepEqual(types.FACILITADORES_PILA_SEED, []);
  assert.equal(load("src/data/catalogSeed.ts").BANCO_RAG_SEED.length > 0, true);
  assert.deepEqual(types.ZONAS_TRANSPORTE_SEED, []);
  assert.deepEqual(types.INSUMOS_CATALOGO_SEED, []);
  const repo = load("src/services/supabaseRepository.ts").SupabaseEnterpriseRepository;
  const state = await repo.loadInitialEnterpriseState();
  for (const key of ["facilitadores", "zonasTransporte", "catalogoInsumos", "cotizaciones", "ordenesLogistica", "paquetesSura"]) assert.deepEqual(state[key], []);
  assert.equal(state.bancoRag.length > 0, true);
  await assert.rejects(repo.dispatchDualQuoteViaEdgeFunction({ consecutivo: "real-quote" }), /No se ha enviado/);
  await assert.rejects(repo.radicarPaqueteAuditoriaSuraRpc({ consecutivo: "real-quote" }), /evidencias reales/);
  assert.equal(localStorage.getItem("siggy_v45_bandeja_correos_operaciones"), null);
  assert.equal(localStorage.getItem("siggy_v45_paquetes_auditoria_sura"), null);
  assert.equal(service.bogotaDate(new Date("2026-10-30T02:00:00Z")), "2026-10-29");
  const { personalOperationalTasks } = load("src/lib/personalOperationalTasks.ts");
  const past = { end_time: "2026-12-10T17:00:00Z", status: "scheduled" };
  const tasks = personalOperationalTasks(
    { id: "cuenta-A", facilitatorId: "ficha-A" },
    [
      { ...past, id: "propia", assigned_worker_id: "cuenta-A" },
      { ...past, id: "por-ficha", facilitador_id: "ficha-A" },
      { ...past, id: "ajena", assigned_worker_id: "cuenta-B", assigned_worker_name: "Mismo nombre" },
      { ...past, id: "sin-asignar" },
      { ...past, id: "cerrada", assigned_worker_id: "cuenta-A", status: "completed" },
      { ...past, id: "cancelada", assigned_worker_id: "cuenta-A", status: "cancelled" },
      { ...past, id: "futura", assigned_worker_id: "cuenta-A", end_time: "2026-12-15T17:00:00Z" },
    ],
    [{ id: "ficha-B" }, { id: "ficha-A", soporte_pago_url: "storage://soporte" }],
    [
      { id: "mía", facilitador_id: "ficha-A", estado: "DEVUELTA" },
      { id: "histórica", facilitador_id: "cuenta-A", estado: "REQUIERE_DETALLES" },
      { id: "ajena", facilitador_id: "ficha-B", estado: "DEVUELTA" },
      { id: "radicada", facilitador_id: "ficha-A", estado: "RADICADA" },
    ],
    Date.parse("2026-12-14T17:00:00Z"),
  );
  assert.deepEqual(tasks.overdue.map(event => event.id), ["propia", "por-ficha"]);
  assert.deepEqual(tasks.billsToCorrect.map(bill => bill.id), ["mía", "histórica"]);
  assert.equal(tasks.missingPila, false);
  const { linkedServiceVisits, serviceVisitProgress } = load("src/lib/serviceProgress.ts");
  const scheduled = { id: "pendiente", start_time: "2026-12-14T15:00:00Z", cotizacion_id: "cot-1", consecutivo_siggy: "COT-1", status: "scheduled" };
  const completed = { ...scheduled, id: "completada", start_time: "2026-12-10T15:00:00Z", cotizacion_id: null, status: "completed" };
  const linked = linkedServiceVisits([
    scheduled, completed, scheduled,
    { ...scheduled, id: "otra-cotización", cotizacion_id: "cot-2" },
    { ...scheduled, id: "cancelada-2", status: "cancelled" },
  ], "cot-1", "COT-1");
  assert.deepEqual(linked.map(visit => visit.id), ["completada", "pendiente"]);
  assert.equal(serviceVisitProgress(linked, false).executed, false);
  assert.equal(serviceVisitProgress(linked, false).next.id, "pendiente");
  assert.equal(serviceVisitProgress([completed], false).executed, true);
  assert.equal(service.bogotaTime("2026-10-29T13:00:00Z"), "08:00");
  const assigned = { ...actual, assigned_worker_id: "registered-person" };
  assert.throws(() => service.validateCalendarEvent({ ...assigned, id: "second" }, [assigned]), /horario/);
  service.validateCalendarEvent({ ...assigned, id: "adjacent", start_time: assigned.end_time, end_time: service.calendarTimestamp(testDate, "10:00") }, [assigned]);
  assert.throws(() => service.validateCalendarEvent({ ...actual, end_time: actual.start_time }, []), /posterior/);
  assert.throws(() => service.validateCalendarEvent({ ...actual, location_address: " ", latitude: undefined, longitude: undefined, activity_location: null }, []), /Selecciona|Completa/);
  const source = await service.saveLudicaCalendarEvent(actual, [], "admin_operaciones", "Creación solicitada");
  assert.equal(source.source, "local"); assert.equal(bridge.getLocalScheduledEvents().length, 1);
  const moved = { ...actual, start_time: service.calendarTimestamp(testDate, "10:00"), end_time: service.calendarTimestamp(testDate, "11:00") };
  await service.saveLudicaCalendarEvent(moved, [actual], "admin_operaciones", "Cambio solicitado por la empresa");
  assert.equal(bridge.getLocalScheduledEvents().length, 1);
  assert.equal(bridge.getLocalMovementLogs()[0].previous_start_time, "08:00");
  assert.equal(bridge.getLocalMovementLogs()[0].new_start_time, "10:00");
  const overlap = [actual, { ...actual, id: "b", start_time: service.calendarTimestamp(testDate, "08:30"), end_time: service.calendarTimestamp(testDate, "09:30") }, { ...actual, id: "c", start_time: service.calendarTimestamp(testDate, "09:00"), end_time: service.calendarTimestamp(testDate, "10:00") }];
  const layout = service.layoutDayEvents(overlap, testDate);
  assert.ok(layout.every(row => row.columns === 2));
  for (const row of layout) for (const other of layout) if (row !== other && row.start < other.end && row.end > other.start) assert.notEqual(row.column, other.column);
  cloud = true; cloudError = { message: "Denied" };
  const before = appStorage.getItem("siggy_scheduled_calendar_events");
  await assert.rejects(service.saveLudicaCalendarEvent({ ...actual, id: "unsaved" }, [], "admin_operaciones", "Creation"), /No se guardó/);
  assert.equal(appStorage.getItem("siggy_scheduled_calendar_events"), before);
  assert.equal((await service.loadLudicaCalendar()).source, "local");
  cloudError = null; cloudRows = [assigned];
  await assert.rejects(service.saveLudicaCalendarEvent({ ...assigned, id: "conflicting" }, [], "admin_operaciones", "Creation"), /horario/);
  cloudRows = [];
  await service.saveLudicaCalendarEvent(actual, [], "admin_operaciones", "Creation");
  assert.equal(writes.at(-1).value.latitude, 6.2442); assert.equal(writes.at(-1).value.longitude, -75.5812);
  assert.equal(writes.at(-1).value.updated_by, "admin_operaciones");
  const technical = { ...actual, id: "real-technical-event", category: "capacitacion" };
  bridge.saveLocalScheduledEvent(technical);
  await service.loadLudicaCalendar();
  assert.ok(bridge.getLocalScheduledEvents().some(row => row.id === technical.id));
  assert.ok(service.getActualLocalEvents().some(row => row.id === technical.id));
  storage.clear(); cloud = false;
  const { enqueueSchedulingRequest, loadSchedulingRequests } = load("src/services/schedulingRequestService.ts");
  const { updateQuoteProposal, saveQuoteLocally, mergeSavedQuotes, markQuoteSynced, listPendingQuotes } = load("src/services/quoteDraftService.ts");
  const baseQuote = { id: "quote-id", codigo_consecutivo: "QUOTE-REAL-TEST", empresa_nombre: "Empresa de prueba", propuesta_tecnica_payload: { ficha_metodologica: {} }, duracion_horas: 2 };
  const draft = { title: "Título editado para la actividad", objective: "Practicar la coordinación", specificObjectives: ["Acordar acciones"], methodology: "Práctica por equipos según las instrucciones", expectedImpact: "Compromisos observables", legalReference: "Referencia registrada", requirements: ["Espacio definido"], phases: [{ minuto_inicio: 0, minuto_fin: 120, fase: "Taller", objetivo_momento: "Coordinar", descripcion_vivencial: "Resolver el reto en equipo" }] };
  const editedQuote = updateQuoteProposal(baseQuote, draft);
  assert.deepEqual(updateQuoteProposal(editedQuote, draft), editedQuote);
  saveQuoteLocally(editedQuote);
  assert.deepEqual(listPendingQuotes(), JSON.parse(JSON.stringify([editedQuote])));
  markQuoteSynced(baseQuote.codigo_consecutivo, baseQuote);
  assert.deepEqual(listPendingQuotes(), JSON.parse(JSON.stringify([editedQuote])));
  assert.equal((await repo.loadInitialEnterpriseState()).cotizaciones[0].propuesta_tecnica_payload.ficha_metodologica.titulo_intervencion, draft.title);
  assert.equal(mergeSavedQuotes([editedQuote], [baseQuote])[0].propuesta_tecnica_payload.titulo, draft.title, "An unsynced draft must survive a cloud refresh");
  markQuoteSynced(baseQuote.codigo_consecutivo);
  assert.deepEqual(listPendingQuotes(), []);
  assert.equal(mergeSavedQuotes([editedQuote], [baseQuote])[0], baseQuote);
  const input = { consecutivo: baseQuote.codigo_consecutivo, empresaNombre: "Empresa de prueba", municipioZona: "Ubicación indicada", activityLocation: actual.activity_location, tematicaSst: "Coordinación", duracionHoras: 2, canal: "PARTICULAR", tipoActividad: "LUDICA", facilitadorId: "real-person", facilitadorNombre: "Persona registrada", tituloActividad: draft.title, descripcion: draft.methodology };
  const { card } = await enqueueSchedulingRequest(input);
  await enqueueSchedulingRequest(input);
  assert.equal(bridge.getLocalBacklogOrders().length, 1, "Sending twice must update the same request");
  assert.equal(card.title, draft.title); assert.equal(card.facilitatorId, input.facilitadorId); assert.equal(card.durationMinutes, 120);
  assert.ok(card.materials.includes(draft.methodology));
  const fromRequest = { ...actual, id: "scheduled-request", title: card.title, consecutivo_siggy: card.consecutivo_siggy, end_time: service.calendarTimestamp(testDate, "10:00") };
  await service.saveLudicaCalendarEvent(fromRequest, [], "admin_operaciones", "Solicitud programada", card.consecutivo_siggy);
  assert.equal(bridge.getLocalBacklogOrders().length, 0);
  assert.equal(service.getActualLocalEvents()[0].consecutivo_siggy, baseQuote.codigo_consecutivo);
  await assert.rejects(enqueueSchedulingRequest(input), /ya tiene una actividad/);
  storage.clear(); cloud = true; cloudRows = []; cloudRowsByTable = {};
  await enqueueSchedulingRequest(input);
  assert.equal(writes.at(-1).table, "activity_scheduling_requests");
  cloudError = { message: "Transaction failed" };
  await assert.rejects(service.saveLudicaCalendarEvent(fromRequest, [], "admin_operaciones", "Programación", card.consecutivo_siggy), /No se guardó/);
  assert.equal(bridge.getLocalBacklogOrders().length, 1, "A failed transfer must keep its request");
  assert.equal(service.getActualLocalEvents().length, 0);
  cloudError = null;
  await service.saveLudicaCalendarEvent(fromRequest, [], "admin_operaciones", "Programación", card.consecutivo_siggy);
  assert.equal(writes.at(-1).rpc, "schedule_calendar_request");
  assert.equal(writes.at(-1).args.p_quote_code, card.consecutivo_siggy);
  assert.equal(bridge.getLocalBacklogOrders().length, 0);
  bridge.saveLocalBacklogOrder(card);
  cloudRowsByTable.activity_scheduling_requests = [{ quote_code: card.consecutivo_siggy, payload: card, state: "scheduled" }];
  assert.equal((await loadSchedulingRequests()).orders.length, 0, "Requests scheduled by another user must leave the queue");
  const { calendarDays } = load("src/services/ludicaCalendarService.ts");
  assert.equal(calendarDays("2026-10-29", "month").length, 35);
  assert.equal(calendarDays("2026-03-15", "month").length, 42);
  assert.equal(calendarDays("2027-02-15", "month").length, 28);
  assert.equal(calendarDays("2026-10-29", "week")[0], "2026-10-26");
  const { batchRowToQuote } = load("src/services/batchQuoteRecordService.ts");
  cloud = false;
  const batchRecord = batchRowToQuote({ consecutivo: "BATCH-REAL-TEST", dinamicaId: "registered-experience", empresaNombre: "Empresa de prueba", nit: "900.123.456-7", emailEmpresa: "test@example.invalid", canal: "PARTICULAR", linea: "LUDICA", tematica: "Coordinación", municipio: "Lugar registrado", aforo: 10, espacio: "ABIERTO", horas: 2, honorarios: 200, insumosDomicilio: 0, transporteFijo: 0, ivaPct: 19, totalPropuesta: 305 }, [{ id: "registered-experience", titulo: draft.title, objetivo_pedagogico: draft.objective, descripcion_metodologica: draft.methodology, tarifa_hora_particular: 100 }]);
  await repo.saveCurrentQuote(batchRecord);
  assert.equal((await repo.loadInitialEnterpriseState()).cotizaciones.find(row => row.codigo_consecutivo === batchRecord.codigo_consecutivo).propuesta_tecnica_payload.titulo, draft.title);
  storage.clear(); cloud = false;
  for (const [file, name, props] of [
    ["src/components/LudicaCalendar.tsx", "LudicaCalendar", { currentRole: "admin_operaciones" }],
    ["src/components/LineaLudicaStudio.tsx", "LineaLudicaStudio", { catalogoDinamicas: [], facilitadores: [], onAddDinamica() {}, onSelectForCotizador() {} }],
    ["src/components/PortalFacilitadorExterno.tsx", "PortalFacilitadorExterno", { facilitadores: [], agendaServicios: [] }],
    ["src/App.tsx", "default", { identity: { id: "test-account", email: "admin@example.com", role: "gerencia_general", displayName: "Admin", facilitatorId: null }, onSignOut() {} }],
  ]) {
    const component = load(file)[name];
    const markup = renderToStaticMarkup(React.createElement(component, props));
    assert.ok(markup.length > 30, file);
    assert.ok(!markup.includes("NaN"), `${file}: invalid calculation`);
    assert.ok(!markup.includes("SINCRONIZACIÓN EN VIVO"), `${file}: false presence`);
  }
  // Exercise the actual form handlers using a small hook harness, without a DOM or network.
  const savedHooks = { useMemo: React.useMemo, useState: React.useState, useRef: React.useRef, useEffect: React.useEffect };
  const slots = []; let cursor = 0;
  React.useState = initial => { const index = cursor++; if (!(index in slots)) slots[index] = typeof initial === "function" ? initial() : initial; return [slots[index], update => { slots[index] = typeof update === "function" ? update(slots[index]) : update; }]; };
  React.useRef = initial => { const index = cursor++; if (!(index in slots)) slots[index] = { current: initial }; return slots[index]; };
  React.useMemo = factory => factory();
  React.useEffect = () => {};
  const find = (node, predicate) => {
    if (!node || typeof node !== "object") return null;
    if (Array.isArray(node)) { for (const child of node) { const found = find(child, predicate); if (found) return found; } return null; }
    return predicate(node) ? node : find(node.props?.children, predicate);
  };
  try {
    const Calendar = load("src/components/LudicaCalendar.tsx").LudicaCalendar;
    const render = role => { cursor = 0; return Calendar({ currentRole: role, facilitadores: [], catalogoDinamicas: [] }); };
    let tree = render("admin_operaciones");
    find(tree, node => node.type === "button" && node.props.children === "+ Agendar actividad").props.onClick();
    tree = render("admin_operaciones");
    assert.ok(find(tree,node=>node.type==="label" && node.props.children?.[0]==="Cotización relacionada"));
    find(tree,node=>node.type==="button" && node.props.children==="Evento interno sin cotización").props.onClick();
    const changeLabel = (label, value) => {
      tree = render("admin_operaciones");
      const field = find(tree, node => node.type === "label" && node.props.children?.[0] === label);
      const input = find(field, node => ["input", "textarea", "select"].includes(node.type));
      assert.ok(input, label); input.props.onChange({ target: { value } });
    };
    changeLabel("Actividad", "Taller registrado desde el formulario");
    changeLabel("Empresa solicitante", "Mi empresa");
    tree = render("admin_operaciones");
    find(tree, node => typeof node.type === "function" && node.type.name === "CoordinateLocationPicker").props.onChange(actual.activity_location);
    tree = render("admin_operaciones");
    await find(tree, node => node.type === "form").props.onSubmit({ preventDefault() {} });
    assert.equal(bridge.getLocalScheduledEvents()[0].title, "Taller registrado desde el formulario");
    assert.equal(bridge.getLocalScheduledEvents()[0].status, "pending");
    tree = render("admin_operaciones");
    assert.ok(!find(tree, node => node.type === "dialog"));
    tree = render("facilitador_externo");
    assert.ok(!find(tree, node => node.type === "button" && node.props.children === "+ Agendar actividad"));
    slots.length = 0; cursor = 0;
    let selectedDay = null, selectedQuote = null;
    const View = load("src/components/LudicaCalendarView.tsx").LudicaCalendarView;
    const monthTree = View({ events: [fromRequest], backlog: [], focusDate: testDate, view: "month", canManage: false,
      onSelectDate: day => { selectedDay = day; }, onCreate() {}, onEdit() {}, onSchedule() {}, onOpenQuote: code => { selectedQuote = code; } });
    find(monthTree, node => node.type === "button" && node.props["aria-label"] === `Ver agenda del ${testDate}`).props.onClick();
    assert.equal(selectedDay, testDate);
    find(monthTree, node => node.type === "button" && node.props.children === "Ver propuesta ↗").props.onClick();
    assert.equal(selectedQuote, baseQuote.codigo_consecutivo);
    assert.ok(!find(monthTree, node => node.type === "button" && node.props.children === "Editar actividad"));
  } finally { Object.assign(React, savedHooks); }
  const ac = load("supabase/functions/_shared/accessControl.ts");
  assert.equal(ac.canAccessModule("gerencia_general", "DIRECCION_GOBERNANZA_RAG"), true);
  assert.equal(ac.canAccessModule("admin_operaciones", "DIRECCION_GOBERNANZA_RAG"), false);
  assert.equal(ac.canAccessModule("gerencia_general", "OPERACIONES_PILA_AUDITORIA"), true);
  assert.equal(ac.canAccessModule("admin_operaciones", "OPERACIONES_PILA_AUDITORIA"), true);
  assert.equal(ac.canAccessModule("ludica_vivencial", "OPERACIONES_PILA_AUDITORIA"), false);
  assert.equal(ac.canAccessModule("tecnica_higiene", "OPERACIONES_PILA_AUDITORIA"), false);
  assert.equal(ac.canAccessModule("facilitador_externo", "FACILITADOR_PORTAL"), true);
  assert.equal(ac.canAccessModule("facilitador_externo", "COTIZADOR_TRI_PANEL"), false);
  assert.equal(ac.canUseLine("ludica_vivencial", "LUDICA"), true);
  assert.equal(ac.canUseLine("ludica_vivencial", "LUDICA_VIVENCIAL"), true);
  assert.equal(ac.canUseLine("ludica_vivencial", "NO_LUDICA"), false);
  assert.equal(ac.canUseLine("tecnica_higiene", "NO_LUDICA"), true);
  assert.equal(ac.canUseLine("tecnica_higiene", "TECNICA_HIGIENE"), true);
  assert.equal(ac.canUseLine("tecnica_higiene", "LUDICA"), false);
  assert.equal(ac.canManageCalendarCategory("ludica_vivencial", "ludica_arl"), true);
  assert.equal(ac.canManageCalendarCategory("ludica_vivencial", "pausa_activa"), true);
  assert.equal(ac.canManageCalendarCategory("ludica_vivencial", "capacitacion"), false);
  assert.equal(ac.canManageCalendarCategory("tecnica_higiene", "capacitacion"), true);
  assert.equal(ac.canManageCalendarCategory("tecnica_higiene", "inspeccion"), true);
  assert.equal(ac.canManageCalendarCategory("tecnica_higiene", "auditoria"), true);
  assert.equal(ac.canManageCalendarCategory("tecnica_higiene", "reunion_coordinacion"), true);
  assert.equal(ac.canManageCalendarCategory("tecnica_higiene", "despacho"), true);
  assert.equal(ac.canManageCalendarCategory("tecnica_higiene", "ludica_arl"), false);
  assert.equal(ac.canManageCalendarCategory("gerencia_general", "inspeccion"), true);
  assert.equal(ac.canManageCalendarCategory("admin_operaciones", "auditoria"), true);

  // Test calendar event deletion
  cloud = true;
  const delSource = await service.deleteLudicaCalendarEvent("real-event", "admin_operaciones", "2030-01-01T00:00:00Z");
  assert.equal(delSource, "cloud");
  assert.equal(writes.at(-1).table, "calendar_events");
  assert.equal(writes.at(-1).action, "delete");

  console.log("Calendar checks passed: drafts, batches, quotation links, requests, scheduling, failed transfers, Bogotá dates, conflicts, empty modules and fixture cleanup.");
})().catch(error => { console.error(error); process.exitCode = 1; });
