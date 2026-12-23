const assert = require("node:assert/strict"),
  fs = require("node:fs"),
  path = require("node:path"),
  Module = require("node:module"),
  esbuild = require("esbuild");
require("./check-technical-hooks.cjs");
if (process.exitCode) throw new Error("Technical UI hook validation failed.");
const cache = new Map(),
  database = new Map();
let account = "test-a",
  epoch = 0;
function load(relative) {
  const filename = path.resolve(relative);
  if (cache.has(filename)) return cache.get(filename).exports;
  const compiled = new Module(filename);
  compiled.paths = Module._nodeModulePaths(process.cwd());
  cache.set(filename, compiled);
  const native = compiled.require.bind(compiled);
  compiled.require = (name) => {
    if (name.endsWith("/lib/accountStorage"))
      return {
        getAccountScope: () => account,
        getAccountStorageScope: () => account,
        captureAccountGuard() {
          const current = epoch;
          return () => {
            if (current !== epoch) throw new Error("Account changed");
          };
        },
      };
    if (name.endsWith("/lib/supabase"))
      return {
        getSupabaseClient: () => null,
        isLiveSupabaseConfigured: () => false,
      };
    if (name === "./localPersistence")
      return {
        readLocalRecord: async (key) => database.get(`${account}|${key}`),
        readLocalRecords: async (prefix) =>
          [...database]
            .filter(([key]) => key.startsWith(`${account}|${prefix}`))
            .map(([, value]) => value),
        writeLocalRecord: async (key, value) =>
          database.set(`${account}|${key}`, structuredClone(value)),
        persistPendingFile: async (bucket, filePath, file) => {
          const id = crypto.randomUUID();
          const record = { id, bucket, path: filePath, file, localUrl: `http://localhost/_siggy/files/${account}/${id}` };
          database.set(`${account}|file:${id}`, record);
          return record;
        },
        deleteLocalRecord: async (key) => database.delete(`${account}|${key}`),
        writeLocalRecordIfRevision: async (key, value, expected) => {
          const scoped = `${account}|${key}`;
          assert.equal(database.get(scoped)?.revision || 0, expected);
          database.set(scoped, structuredClone(value));
        },
      };
    if (name.startsWith(".")) {
      const target = path.resolve(path.dirname(filename), name);
      for (const candidate of [target, target + ".ts", target + ".tsx"])
        if (fs.existsSync(candidate) && !fs.statSync(candidate).isDirectory())
          return load(candidate);
    }
    return native(name);
  };
  compiled._compile(
    esbuild.transformSync(fs.readFileSync(filename, "utf8"), {
      loader: filename.endsWith(".tsx") ? "tsx" : "ts",
      format: "cjs",
    }).code,
    filename,
  );
  return compiled.exports;
}
{
  const { fieldsFor, isSupportingField } = load("src/components/technical/forms/formFields.ts");
  const fields = (kind, values, secondary) => fieldsFor(kind, null, [])
    .filter(field => isSupportingField(kind, field, values) === secondary)
    .map(field => field.key);
  assert.deepEqual(fields("create", { origin: "quotation" }, false),
    ["title", "company", "kind", "origin", "startDate", "endDate"]);
  assert.ok(fields("create", { origin: "arl" }, false).includes("arl"));
  assert.ok(fields("create", { origin: "quotation" }, true).includes("scope"));
  assert.ok(fields("assignment", { status: "cancelled" }, false).includes("reason"));
  assert.ok(fields("assignment", { status: "planned" }, true).includes("reason"));
  assert.ok(fields("issue", { status: "closed" }, false).includes("resolution"));
  assert.ok(fields("document", { type: "arl_attachment" }, false).includes("templateName"));

  const { createElement } = require("react");
  const { renderToStaticMarkup } = require("react-dom/server");
  const { TechnicalOperationalRecordEditor } = load("src/components/technical/TechnicalOperationalRecordEditor.tsx");
  const form = renderToStaticMarkup(createElement(TechnicalOperationalRecordEditor, {
    kind: "visit_record", data: null, rows: { attendees: [{ name: "PRUEBA asistente" }] },
    values: { topics: "PRUEBA trabajo", clientPhone: "0000000000" },
    onRows() {}, onValues() {},
  }));
  assert.match(form, /PRUEBA trabajo[\s\S]*Más datos del formato[\s\S]*0000000000/);
  assert.match(form, /<summary>Asistentes \(1\)<\/summary>[\s\S]*PRUEBA asistente/);
  assert.match(form, /<details[^>]* open=""><summary>Descripción del servicio prestado<\/summary>/);
  console.log("Compact technical forms render core fields, retain stored details and surface conditionally required fields.");
}


const scanFile = "supabase/functions/_shared/supportScanChecks.ts";
const { billingSupportScanSchema, parseSupportChecks } = load(scanFile);
const exampleScan = {
  legibility: { status: "check", note: " El encabezado tiene reflejos. Escanear de nuevo. ", pages: [3, 1, 3, -4, "2", 1.5] },
  completeness: { status: "check", note: "La hoja aparece girada.", field: " Encabezado ", correction: " Girar la segunda página. ", pages: [2] },
  alterations: { status: "invalid", note: "Esto no es un resultado válido.", pages: [3] },
};
const pdfScan = parseSupportChecks(exampleScan, true);
assert.deepEqual(pdfScan.legibility, { status: "check", note: "El encabezado tiene reflejos. Escanear de nuevo.", pages: [1, 3] });
assert.deepEqual(pdfScan.completeness.pages, [2]);
assert.equal(pdfScan.completeness.field, "Encabezado");
assert.equal(pdfScan.completeness.correction, "Girar la segunda página.");
assert.deepEqual(billingSupportScanSchema.required, ["legibility", "completeness", "alterations"]);
assert.equal(pdfScan.alterations.status, "unknown");
assert.equal(pdfScan.company.status, "unknown");
assert.deepEqual(parseSupportChecks(exampleScan, false).legibility.pages, []);
console.log("Scan review checks passed: partial results, scan completeness, evidence pages and invalid output.");
const { canReviewTechnicalItem } = load("supabase/functions/_shared/technicalReviewRouting.ts");
const { pendingTechnicalCalendarAssignments } = load("supabase/functions/_shared/technicalScheduling.ts");
const calendarAssignment = { id: "planned", status: "planned", userId: "account", start: "2027-01-15T13:00:00Z", end: "2027-01-15T15:00:00Z", location: { latitude: 10.4, longitude: -75.5 } };
const calendarPlanning = assignments => ({ assignments, executions: [] });
assert.equal(pendingTechnicalCalendarAssignments(calendarPlanning([{ ...calendarAssignment, start: "", end: "" }])).length, 1);
assert.equal(pendingTechnicalCalendarAssignments(calendarPlanning([{ ...calendarAssignment, userId: null }])).length, 1);
assert.equal(pendingTechnicalCalendarAssignments(calendarPlanning([{ ...calendarAssignment, location: null }])).length, 1);
assert.equal(pendingTechnicalCalendarAssignments(calendarPlanning([{ ...calendarAssignment, end: calendarAssignment.start }])).length, 1);
assert.equal(pendingTechnicalCalendarAssignments(calendarPlanning([calendarAssignment])).length, 0);
assert.equal(pendingTechnicalCalendarAssignments(calendarPlanning([{ ...calendarAssignment, status: "cancelled", start: "" }])).length, 0);
assert.equal(pendingTechnicalCalendarAssignments({ assignments: [{ ...calendarAssignment, start: "", end: "" }], executions: [{ assignmentId: "planned", review: "approved", outcome: "partial" }] }).length, 0);
console.log("Calendar planning guidance passed: undated plans, unlinked accounts, missing maps, valid visits and accepted historical work.");
const reviewProject = { core: { directorId: "director" },
  activities: [{ id: "course", category: "capacitacion" }, { id: "consulting", reviewTrack: "consulting" }],
  assignments: [{ id: "visit", activityId: "course" }], executions: [{ id: "execution", assignmentId: "visit" }] };
const routedReviewer = { role: "tecnica_higiene", reviewSettings: { training: "training", consulting: "consulting" } };
assert.equal(canReviewTechnicalItem({ ...routedReviewer, id: "training" }, reviewProject, { assignmentId: "visit" }), true);
assert.equal(canReviewTechnicalItem({ ...routedReviewer, id: "director" }, reviewProject, { assignmentId: "visit" }), false);
assert.equal(canReviewTechnicalItem({ ...routedReviewer, id: "consulting" }, reviewProject, { type: "deliverable", executionId: null, activityId: "consulting" }), true);
assert.equal(canReviewTechnicalItem({ ...routedReviewer, id: "training" }, reviewProject, { type: "deliverable", executionId: "execution", activityId: null }), true);
assert.equal(canReviewTechnicalItem({ ...routedReviewer, role: "facilitador_externo", id: "training" }, reviewProject, { assignmentId: "visit" }), false);
console.log("Reviewer routing checks passed: training, consulting, linked support and role permissions.");

(async () => {
  const {
    applyTechnicalCommand: apply,
    technicalMovementOrderId,
    technicalMonthlyBalance,
    validateTechnicalWorkspace,
    technicalSummary,
    technicalDistributionWarning,
    technicalClosureBlockers,
    technicalAlerts,
    projectTechnicalWorkspace,
  } = load("supabase/functions/_shared/technicalWorkflow.ts");
  const uuid = () => crypto.randomUUID(),
    admin = { id: uuid(), name: "Test director", role: "gerencia_general" },
    coordinator = {
      id: uuid(),
      name: "Test coordinator",
      role: "tecnica_higiene",
    },
    worker = {
      id: uuid(),
      name: "Test worker",
      role: "facilitador_externo",
      facilitatorId: uuid(),
    },
    other = { ...worker, id: uuid(), facilitatorId: uuid() };
  let now = "2026-11-10T12:00:00Z";
  const core = {
    id: uuid(),
    title: "Isolated workflow fixture",
    company: "Test fixture, not an operational record",
    companyNit: "",
    contactEmail: "",
    kind: "project",
    origin: "arl",
    arl: "Test agreement",
    quoteId: null,
    quoteReference: "",
    directorId: admin.id,
    startDate: "2027-01-01",
    endDate: "2027-02-28",
    scope: "Test scope",
  };
  let data = apply(null, { type: "create", core }, admin, now);
  {
    const { createElement } = require("react");
    const { renderToStaticMarkup } = require("react-dom/server");
    const { TechnicalProjectPending } = load("src/components/technical/TechnicalProjectPending.tsx");
    const pendingData = {
      ...data,
      projectData:{automations:{version:1,items:[{id:uuid(),name:"Control interno de revisión",metric:"revision",action:"alert",operator:">",threshold:0,enabled:true}]}},
      executions: [{ id: uuid(), review: "pending", date: "2027-01-12", authorId: worker.id }],
      documents: [
        { id: uuid(), status: "submitted", title: "Informe remitido", authorId: worker.id },
        { id: uuid(), status: "returned", title: "Acta devuelta", authorId: worker.id },
        { id: uuid(), status: "returned", title: "Anexo de otra persona", authorId: other.id },
      ],
    };
    const markup = (actor, state = data.state) => renderToStaticMarkup(createElement(TechnicalProjectPending, {
      data: { ...pendingData, state }, actor, busy: false, onOpen() {},
    }));
    assert.match(markup(admin), /Revisar ejecución/);
    assert.match(markup(admin), /Control interno de revisión/);
    assert.doesNotMatch(markup(worker), /Control interno de revisión/);
    assert.match(markup(admin), /Revisar Informe remitido/);
    assert.match(markup(admin), /Registrar una orden de servicio/);
    assert.match(markup(worker), /Corregir documento devuelto · Acta devuelta/);
    assert.doesNotMatch(markup(worker), /Anexo de otra persona|Registrar una orden|Revisar ejecución|Revisar Informe/);
    assert.doesNotMatch(markup(coordinator), /Revisar ejecución|Revisar Informe/);
    assert.equal(markup(admin, "closed"), "");
    console.log("Project pending panel respects review routing, returned work ownership and closed projects.");

    const { groupTechnicalReviewRecords, TechnicalReviewFilters } = load("src/components/technical/TechnicalReviewFilters.tsx");
    const documents = pendingData.documents;
    const adminQueue = groupTechnicalReviewRecords(documents, pendingData, admin);
    const workerQueue = groupTechnicalReviewRecords(documents, pendingData, worker);
    assert.deepEqual(adminQueue.mine, [documents[0]]);
    assert.deepEqual(workerQueue.mine, []);
    assert.deepEqual(workerQueue.awaiting, [documents[0]]);
    assert.equal(groupTechnicalReviewRecords(documents, { ...pendingData, state: "closed" }, admin).mine.length, 0);
    const filteredQueue = groupTechnicalReviewRecords([documents[1]], pendingData, worker);
    const toolbar = renderToStaticMarkup(createElement(TechnicalReviewFilters, {
      documents: true, groups: filteredQueue, value: "returned", total: documents.length, onChange() {},
    }));
    assert.match(toolbar, /aria-pressed="true">Devueltos/);
    assert.match(toolbar, /1 de 3 documentos del expediente/);
    assert.doesNotMatch(toolbar, /Me toca revisar/);
    console.log("Review filters retain visible records, count matches and respect reviewer routing.");
  }
  const send = (command, actor = admin) =>
    (data = apply(data, command, actor, now));
  assert.throws(
    () =>
      apply(
        null,
        { type: "create", core: { ...core, contactEmail: "invalid" } },
        admin,
        now,
      ),
    /correo/,
  );
  assert.throws(
    () => apply(null, { type: "create", core }, worker, now),
    /crear/,
  );
  const order = {
    id: uuid(),
    reference: "TEST-ORDER",
    arl: "Test agreement",
    contact: "",
    notes: "",
    startDate: core.startDate,
    endDate: core.endDate,
    authorizedHours: 8,
    authorizedHourlyValue: 900,
    paymentCeiling: 150,
    level: "Recorded order level",
    status: "active",
    reason: "",
  };
  send({ type: "order", item: order });
  const period = {
    id: uuid(),
    month: "2027-01",
    authorizedAmount: 1000,
    reserveAmount: 100,
    fixedCosts: 100,
    notes: "Isolated budget fixture",
    approved: true,
  };
  assert.throws(
    () => apply(data, { type: "period", item: period }, coordinator, now),
    /autorizar/,
  );
  send({ type: "period", item: period });
  const activity = {
    id: uuid(),
    title: "January fixture",
    description: "",
    month: "2027-01",
    orderId: order.id,
    requirement: "",
    finding: "",
    action: "",
    deliverables: "Recorded output",
    plannedHours: 4,
    hourType: "operational",
    billable: true,
    dueDate: "2027-01-31",
    status: "planned",
    reason: "",
  };
  send({ type: "activity", item: activity });
  send({
    type: "activity",
    item: {
      ...activity,
      id: uuid(),
      title: "February fixture",
      month: "2027-02",
      dueDate: "2027-02-28",
    },
  });
  assert.equal(data.orders.length, 1);
  assert.equal(data.activities.length, 2);
  assert.equal(technicalSummary(data).plannedHours, 8);
  const allocationWarning = (rows, workspace=data) => technicalDistributionWarning(workspace,activity.month,order.id,rows);
  const sameActivity = hours => ({activity:activity.id,hours});
  assert.equal(allocationWarning([sameActivity(1),sameActivity(3)]),"");
  assert.match(allocationWarning([sameActivity(2),sameActivity(3)]),/horas disponibles/);
  assert.match(allocationWarning([{activity:"",hours:1}]),/horas autorizadas de la orden/);
  assert.match(allocationWarning([{activity:uuid(),hours:1}]),/plan cambió/);
  assert.match(allocationWarning([sameActivity(3)],{...data,assignments:[{activityId:activity.id,hours:2,status:"planned"}]}),/horas disponibles/);
  const cancelled = {...data, assignments:[{activityId:activity.id,id:"cancel",hours:4,status:"cancelled"}],
    executions:[{assignmentId:"cancel",review:"approved",recognizedHours:1}]};
  assert.equal(allocationWarning([sameActivity(3)],cancelled),"");
  assert.match(allocationWarning([sameActivity(4)],cancelled),/horas disponibles/);
  assert.throws(
    () =>
      apply(
        data,
        {
          type: "activity",
          item: { ...activity, id: uuid(), plannedHours: 1 },
        },
        admin,
        now,
      ),
    /autorizadas/,
  );
  const assignment = {
    id: uuid(),
    activityId: activity.id,
    facilitatorId: worker.facilitatorId,
    personName: worker.name,
    userId: worker.id,
    hours: 4,
    hourlyPay: 100,
    start: "2027-01-15T08:00:00-05:00",
    end: "2027-01-15T12:00:00-05:00",
    location: {
      latitude: 10.4,
      longitude: -75.5,
      label: "Test coordinates",
      municipality: "Test fixture",
      source: "map",
    },
    notes: "",
    status: "planned",
    reason: "",
  };
  assert.throws(
    () =>
      apply(
        data,
        { type: "assignment", item: { ...assignment, hourlyPay: 151 } },
        admin,
        now,
      ),
    /tope/,
  );
  assert.throws(
    () =>
      apply(
        data,
        { type: "assignment", item: { ...assignment, location: null } },
        admin,
        now,
      ),
    /mapa/,
  );
  assert.throws(
    () =>
      apply(
        data,
        {
          type: "assignment",
          item: { ...assignment, start: "2026-01-01T08:00:00-05:00" },
        },
        admin,
        now,
      ),
    /anteriores/,
  );
  send({ type: "assignment", item: assignment });
  {
    const payment = {
      id: uuid(), orderId: order.id, type: "expense", reference: " Gasto-42 ",
      date: "2027-01-20", month: "2027-01", status: "pending", amount: 85,
      assignmentId: null, notes: "Isolated duplicate check",
    };
    const record = (project, item) => apply(project, { type: "finance", item }, admin, now);
    const first = record(data, payment);
    const copy = { ...payment, id: uuid(), reference: "gasto-42", status: "paid" };
    assert.throws(() => record(first, copy), /misma referencia/);
    assert.throws(() => record(first, { ...copy, orderId: null, assignmentId: assignment.id }), /misma referencia/);
    const updated = record(first, { ...payment, status: "paid" });
    assert.equal(updated.finance.length, 1);
    assert.equal(record(first, { ...copy, type: "client_invoice" }).finance.length, 2);
    assert.equal(record(first, { ...copy, orderId: null }).finance.length, 2);
    const removed = record(first, { ...payment, status: "cancelled" });
    assert.equal(record(removed, copy).finance.length, 2);
    for (const status of ["pending", "paid"]) {
      for (const amount of [0, 0.001]) {
        assert.throws(() => record(data, { ...payment, status, amount }), /importe del movimiento/i);
      }
    }
    assert.throws(() => record(data, { ...payment, status: "cancelled" }), /ya registrado/);
    assert.equal(record(data, { ...payment, amount: 0.01 }).finance[0].amount, 0.01);
    const secondOrder = { ...order, id: uuid(), reference: "TEST-SECOND" };
    const twoOrders = apply(data, { type: "order", item: secondOrder }, admin, now);
    const transfer = {
      ...copy, type: "consultant_payment", assignmentId: assignment.id, orderId: null,
    };
    const paid = record(twoOrders, transfer);
    assert.equal(paid.finance[0].orderId, order.id);
    assert.equal(technicalMonthlyBalance(paid)[0].expenses, transfer.amount);
    assert.equal(technicalMovementOrderId(paid, transfer), order.id);
    assert.throws(() => record(paid, { ...transfer, orderId: order.id, id: uuid() }), /misma referencia/);
    const move = { type: "activity", item: { ...activity, orderId: secondOrder.id } };
    assert.throws(() => apply(paid, move, admin, now), /movimientos vinculados/);
    assert.throws(() => apply(paid, { type: "activity", item: { ...activity, orderId: null } }, admin, now), /movimientos vinculados/);
    const pending = record(twoOrders, { ...payment, assignmentId: assignment.id });
    assert.throws(() => apply(pending, { type: "planning_batch", steps: [move] }, admin, now), /movimientos vinculados/);
    assert.throws(() => apply(pending, {
      type: "assignment", item: { ...assignment, activityId: data.activities[1].id },
    }, admin, now), /movimientos vinculados/);
    assert.equal(apply(first, { type: "activity", item: { ...activity, title: "Updated" } }, admin, now).activities[0].title, "Updated");
    const legacy = { ...twoOrders, finance: [transfer] };
    assert.throws(() => apply(legacy, move, admin, now), /movimientos vinculados/);
    const annulled = record(legacy, { ...transfer, status: "cancelled" });
    const relocated = apply(annulled, move, admin, now);
    assert.equal(relocated.finance[0].orderId, order.id, "An annulled movement retains the original order");
    assert.equal(record(relocated, { ...transfer, id: uuid() }).finance[1].orderId, secondOrder.id);
    // A historical mismatch can be annulled but cannot be paid twice across orders.
    const mismatch = { ...relocated, finance: paid.finance };
    validateTechnicalWorkspace(mismatch);
    const hasWarning = project => technicalAlerts(project).some(a => a.id === "movement-reconciliation");
    assert.equal(hasWarning(legacy), false);
    assert.equal(hasWarning(mismatch), true);
    assert.equal(technicalMovementOrderId(mismatch, mismatch.finance[0]), order.id);
    assert.throws(() => record(mismatch, { ...transfer, id: uuid(), reference: " GASTO-42 " }), /misma referencia/);
    const recovered = record(mismatch, { ...transfer, status: "cancelled", amount: 1, orderId: secondOrder.id });
    assert.deepEqual(recovered.finance[0], { ...paid.finance[0], status: "cancelled" });
    assert.equal(technicalMonthlyBalance(recovered)[0].expenses, 0);
    assert.equal(hasWarning(recovered), false);
    const historicalZero = { ...data, finance: [{ ...payment, amount: 0 }] };
    validateTechnicalWorkspace(historicalZero);
    assert.equal(hasWarning(historicalZero), true);
    assert.equal(record(historicalZero, { ...payment, status: "cancelled" }).finance[0].amount, 0);
    for (const status of ["cancelled", "withdrawn"]) {
      const retired = apply(first, { type: "order", item: { ...order, status, reason: "Test" } }, admin, now);
      assert.throws(() => record(retired, copy), /cancelada o retirada/);
      assert.throws(() => record(retired, { ...copy, orderId: null, assignmentId: assignment.id }), /cancelada o retirada/);
      assert.equal(record(retired, { ...payment, status: "cancelled" }).finance[0].status, "cancelled");
    }
  }
  {
    const plan = (project, scheduledDate) =>
      apply(project, { type: "activity", item: { ...activity, scheduledDate } }, admin, now);
    for (const invalid of ["2031-04-30", "2027-02-01", "2026-12-31"])
      assert.throws(() => plan(data, invalid), /fecha programada/i);
    const planned = plan(data, "2027-01-06");
    assert.throws(() => apply(planned, { type: "order", item: { ...order, startDate: "2027-01-07" } }, admin, now), /fecha programada/i);
    assert.throws(() => apply(planned, { type: "details", core: { ...core, startDate: "2027-01-07" } }, admin, now), /fecha programada/i);
    const limited = apply(data, { type: "order", item: { ...order, startDate: "2027-01-06", endDate: "2027-01-28" } }, admin, now);
    for (const invalid of ["2027-01-05", "2027-01-29"])
      assert.throws(() => plan(limited, invalid), /fecha programada/i);
    for (const valid of ["", "2027-01-06", "2027-01-28"])
      assert.equal(plan(limited, valid).activities[0].scheduledDate, valid);
    const historic = structuredClone(planned);
    historic.activities[0].scheduledDate = "2031-04-30";
    validateTechnicalWorkspace(historic);
    assert.equal(plan(historic, "2027-01-15").activities[0].scheduledDate, "2027-01-15");
    console.log("Passed: movement recovery, order transfers, payment reconciliation and activity date limits.");
  }
  assert.throws(() => apply(
    data, { type: "order", item: { ...order, startDate: "2027-01-16" } }, admin, now
  ), /vigencia de la orden/);
  const narrower = { ...data, orders: [{ ...order, endDate: "2027-01-17" }] };
  assert.throws(() => apply(narrower, { type: "assignment", item: { ...assignment,
    start: "2027-01-18T08:00:00-05:00", end: "2027-01-18T12:00:00-05:00" } }, admin, now), /vigencia de la orden/);
  assert.throws(
    () =>
      apply(
        data,
        { type: "period", item: { ...period, authorizedAmount: 300 } },
        admin,
        now,
      ),
    /presupuesto/,
  );
  now = "2027-01-15T19:00:00Z";
  const execution = {
    id: uuid(),
    assignmentId: assignment.id,
    date: "2027-01-15",
    actualHours: 2,
    result: "Partial test output",
    justification: "Partial execution fixture",
    outcome: "partial",
    authorId: admin.id,
    review: "approved",
    recognizedHours: 999,
    reviewNotes: "forged",
    reviewerId: admin.id,
  };
  assert.throws(
    () => apply(data, { type: "execution", item: execution }, other, now),
    /acceso|asignado/,
  );
  send({ type: "execution", item: execution }, worker);
  assert.equal(data.executions[0].authorId, worker.id);
  assert.equal(data.executions[0].review, "pending");
  assert.equal(data.executions[0].recognizedHours, null);
  assert.throws(
    () =>
      apply(
        data,
        {
          type: "review_execution",
          id: execution.id,
          approved: true,
          recognizedHours: 2,
          notes: "Review",
        },
        coordinator,
        now,
      ),
    /director/,
  );
  assert.throws(
    () =>
      apply(
        data,
        {
          type: "review_execution",
          id: execution.id,
          approved: true,
          recognizedHours: 5,
          notes: "Review",
        },
        admin,
        now,
      ),
    /reconocidas/,
  );
  send({
    type: "review_execution",
    id: execution.id,
    approved: true,
    recognizedHours: 2,
    notes: "Director accepted output",
  });
  require("./check-technical-logic.cjs")({
    apply,
    data,
    admin,
    worker,
    assignment,
    activity,
    now,
    technicalSummary,
    technicalClosureBlockers,
    technicalCalendarChangeIds: load(
      "supabase/functions/_shared/technicalScheduling.ts",
    ).technicalCalendarChangeIds,
  });
  send({
    type: "assignment",
    item: {
      ...assignment,
      status: "cancelled",
      reason: "Reassign remaining hours",
    },
  });
  assert.equal(
    technicalSummary(data).committed,
    200,
    "Accepted work must retain its resource after cancellation",
  );
  assert.throws(
    () =>
      apply(
        data,
        {
          type: "assignment",
          item: { ...assignment, id: uuid(), hours: 3, start: "", end: "" },
        },
        admin,
        now,
      ),
    /aceptadas|planificadas/,
  );
  const replacement = {
    ...assignment,
    id: uuid(),
    hours: 2,
    start: "",
    end: "",
  };
  send({ type: "assignment", item: replacement });
  assert.equal(technicalSummary(data).committed, 400);
  const report = {
    id: uuid(),
    title: "Test consolidated report",
    from: "2027-01-01",
    to: "2027-01-31",
    cadence: "bimonthly",
    scope: "Fixture",
    results: "Recorded results",
    obstacles: "",
    contributors: [
      {
        facilitatorId: worker.facilitatorId,
        name: worker.name,
        text: "forged submission",
        submitted: true,
        authorId: worker.id,
      },
    ],
    status: "approved",
    reviewerId: admin.id,
  };
  send({ type: "report", item: report });
  assert.equal(data.reports[0].contributors[0].submitted, false);
  assert.throws(
    () => apply(data, { type: "approve_report", id: report.id }, admin, now),
    /aportes/,
  );
  send(
    {
      type: "contribution",
      id: report.id,
      text: "Actual test contribution",
      submitted: true,
      facilitatorId: worker.facilitatorId,
    },
    worker,
  );
  send({ type: "approve_report", id: report.id });
  assert.equal(data.reports[0].status, "approved");
  const snapshot = structuredClone(data.reports[0].approvedSnapshot);
  assert.equal(snapshot.actualHours, 2);
  assert.equal(snapshot.recognizedHours, 2);
  assert.equal(snapshot.projectTitle, core.title);
  send({
    type: "details",
    core: { ...data.core, title: "Changed planning title" },
  });
  assert.deepEqual(
    data.reports[0].approvedSnapshot,
    snapshot,
    "Approved report metrics and identity must stay frozen when planning changes",
  );
  assert.throws(
    () => apply(data, { type: "approve_report", id: report.id }, admin, now),
    /aprobación anterior/,
  );
  assert.throws(
    () =>
      apply(
        data,
        {
          type: "review_activity",
          id: activity.id,
          percentage: 50,
          notes: "Attempt",
        },
        coordinator,
        now,
      ),
    /director/,
  );
  assert.throws(
    () =>
      apply(
        data,
        {
          type: "review_activity",
          id: activity.id,
          percentage: 101,
          notes: "Outside range",
        },
        admin,
        now,
      ),
    /100/,
  );
  send({
    type: "review_activity",
    id: activity.id,
    percentage: 35,
    notes: "Director verified the actual outputs",
  });
  send({
    type: "activity",
    item: {
      ...data.activities[0],
      verifiedProgress: 100,
      progressReviewerId: coordinator.id,
    },
  });
  assert.equal(
    data.activities[0].verifiedProgress,
    35,
    "Editing a plan must not forge director-verified progress",
  );
  assert.equal(data.activities[0].progressReviewerId, admin.id);

  assert.throws(
    () =>
      apply(
        data,
        {
          type: "contribution",
          id: report.id,
          text: "Change",
          submitted: true,
          facilitatorId: worker.facilitatorId,
        },
        worker,
        now,
      ),
    /abierto/,
  );
  const doc = {
    id: uuid(),
    activityId: activity.id,
    executionId: execution.id,
    type: "visit_record",
    title: "Test visit record",
    period: "2027-01",
    summary: "Work",
    results: "Results",
    commitments: "",
    attachments: [
      {
        name: "Test attachment",
        url: `storage://auditoria-operaciones/${worker.id}/technical/${data.core.id}/test-only.pdf`,
      },
    ],
    templateName: "",
    officialTemplatePending: true,
    dueDate: "2027-01-16",
    authorId: admin.id,
    status: "submitted",
    reviewerId: null,
    reviewNotes: "",
    version: 1,
  };
  send({ type: "document", item: doc }, worker);
  assert.throws(
    () =>
      apply(
        data,
        {
          type: "review_document",
          id: doc.id,
          approved: true,
          notes: "Reviewed",
        },
        admin,
        now,
      ),
    /formato/,
  );
  send(
    {
      type: "document",
      item: {
        ...data.documents[0],
        officialTemplatePending: false,
        templateName: "Isolated test template",
        status: "submitted",
      },
    },
    worker,
  );
  send({
    type: "review_document",
    id: doc.id,
    approved: true,
    notes: "Test review",
  });
  const approved = data.documents[0];
  assert.throws(
    () =>
      apply(
        data,
        { type: "document", item: { ...approved, status: "draft" } },
        worker,
        now,
      ),
    /otra versión/,
  );
  send({
    type: "document",
    item: {
      ...approved,
      id: uuid(),
      previousVersionId: approved.id,
      status: "draft",
    },
  });
  assert.equal(data.documents[0].id, approved.id);
  assert.ok(data.documents[1].version > approved.version);
  send({
    type: "finance",
    item: {
      id: uuid(),
      type: "client_invoice",
      reference: "TEST-INVOICE",
      date: "2027-01-20",
      month: "2027-01",
      amount: 300,
      status: "pending",
      assignmentId: null,
      notes: "Test-only invoice",
    },
  });
  const projected = projectTechnicalWorkspace(data, worker);
  assert.equal(projected.finance.length, 0);
  assert.equal(projected.periods.length, 0);
  assert.equal(projected.orders.length, 0);
  assert.ok(projected.assignments.every((item) => item.hourlyPay === null));
  assert.equal(projectTechnicalWorkspace(data, coordinator).finance.length, 0);
  assert.equal(
    data.finance.length,
    1,
    "Projection must not mutate authoritative data",
  );
  assert.ok(technicalClosureBlockers(data).length > 0);
  assert.ok(technicalAlerts(data, "2027-02-01").length > 0);
  send({
    type: "order",
    item: { ...order, status: "withdrawn", reason: "Test withdrawal" },
  });
  assert.equal(data.orders.length, 1);
  assert.ok(data.assignments.every((item) => item.status === "cancelled"));
  assert.equal(data.executions[0].review, "approved");
  const service = load("src/services/technicalWorkflowService.ts");
  const local = await service.commitTechnicalCommand(
    null,
    { type: "create", core: { ...core, id: uuid(), origin: "provisional" } },
    admin,
    true,
  );
  assert.equal(local.source, "local");
  assert.equal(local.pending.length, 1);
  await service.commitTechnicalCommand(
    local,
    { type: "activate" },
    admin,
    true,
  );
  await assert.rejects(
    service.commitTechnicalCommand(local, { type: "activate" }, admin, true),
    /otra ventana/,
  );
  account = "test-b";
  epoch++;
  assert.equal(
    (await service.loadTechnicalWorkspaces(true)).records.length,
    0,
    "Local projects must be isolated by account",
  );
  const permissions = load("supabase/functions/_shared/accessControl.ts");
  assert.equal(
    permissions.canSeeEconomics("tecnica_higiene", "TECNICA_HIGIENE"),
    false,
  );
  assert.equal(
    permissions.canSeeEconomics("gerencia_general", "TECNICA_HIGIENE"),
    true,
  );
  const { technicalQuotationSource, canReceiveTechnicalQuote } = load("supabase/functions/_shared/technicalQuotationSource.ts");
  const acceptedEntry = { propuesta_tecnica_payload: { flujo_presupuesto: true }, estado: "DESPACHADO", linea_operativa: "LUDICA_VIVENCIAL" };
  assert.equal(canReceiveTechnicalQuote(acceptedEntry), false);
  assert.equal(canReceiveTechnicalQuote({ ...acceptedEntry, aceptacion_confirmada: true }), false);
  assert.equal(canReceiveTechnicalQuote({ ...acceptedEntry, linea_operativa:"TECNICA_HIGIENE", aceptacion_confirmada: true }), true);
  assert.equal(canReceiveTechnicalQuote({ ...acceptedEntry, aceptacion_confirmada: true, requires_financial_review: true }), false);
  const imported = technicalQuotationSource({}, 2, null, 399000, {
    rows: [{ kind: "material", description: "Insumo", quantity: 2, unitCost: 42000, category: "Viaje", commercialAmount: 189000 },
      { kind: "transporte", description: "Transporte diario · Urbano habitual · 3 días", quantity: 2, unitCost: 157500 },
      { kind: "personal", description: "Facilitación", quantity: 3, unitCost: 60000, staff: { minutes: 90, hourlyRate: 40000 } },
      { kind: "personal", description: "Apoyo", quantity: 1, unitCost: 20000, staff: { minutes: 90, hourlyRate: 40000 } }],
  });
  assert.equal(imported.operatingItems[0].unitCost, 42000);
  const projectWithBudget = { ...data, core: { ...data.core, sourceTechnical: imported } };
  assert.equal(projectTechnicalWorkspace(projectWithBudget, worker).core.sourceTechnical.operatingItems, undefined);
  const coordinatorItems = projectTechnicalWorkspace(projectWithBudget, coordinator).core.sourceTechnical.operatingItems;
  assert.equal(coordinatorItems.length, 4);
  assert.equal(coordinatorItems[1].kind, "transporte");
  assert.equal(coordinatorItems[1].quantity * coordinatorItems[1].unitCost, 315000);
  assert.deepEqual(coordinatorItems[2].staff, { minutes: 90, hourlyRate: 40000 });
  assert.equal(coordinatorItems[2].quantity * coordinatorItems[2].unitCost, 180000);
  assert.equal(coordinatorItems[3].staff, undefined);
  assert.ok(!JSON.stringify(imported).includes("189000"));
  const source = technicalQuotationSource(
    {
      titulo: "Source title",
      objetivo: "Recorded objective",
      requerimientos_empresa: ["Client supplies workspace"],
      propuesta_economica_payload: { total: 999 },
    },
    6,
    null,
  );
  assert.deepEqual(
    source.deliverables,
    [],
    "Client requirements must not be invented as consultant deliverables",
  );
  assert.deepEqual(source.requirements, ["Client supplies workspace"]);
  assert.equal(source.hours, 6);
  assert.ok(!JSON.stringify(source).includes("999"));
  const { buildTechnicalVisits } = load(
    "supabase/functions/_shared/technicalScheduling.ts",
  );
  const visits = buildTechnicalVisits(
    {
      ...assignment,
      hours: 1,
      start: "2027-01-20T08:00:00-05:00",
      end: "2027-01-20T09:00:00-05:00",
    },
    "2027-01-22",
    [0, 1, 2, 3, 4, 5, 6],
  );
  assert.equal(visits.length, 3);
  assert.equal(new Set(visits.map((item) => item.id)).size, 3);
  assert.throws(
    () => buildTechnicalVisits(assignment, "2027-02-01", [1]),
    /mes/,
  );
  let hierarchy = apply(
    null,
    { type: "create", core: { ...core, id: uuid() } },
    admin,
    now,
  );
  hierarchy = apply(
    hierarchy,
    { type: "order", item: { ...order, authorizedHours: 20 } },
    admin,
    now,
  );
  const provisional = { ...order, id: uuid(), reference: "TEMP-123", status: "provisional", reason: "Pendiente de la ARL" };
  let formalization = apply(hierarchy, { type: "order", item: provisional }, admin, now);
  const retainedActivity = { ...activity, id: uuid(), orderId: provisional.id };
  formalization = apply(formalization, { type: "activity", item: retainedActivity }, admin, now);
  const retainedAssignment = { ...assignment, id: uuid(), activityId: retainedActivity.id };
  formalization = apply(formalization, { type: "assignment", item: retainedAssignment }, admin, now);
  const savedAssignment = formalization.assignments.find(row => row.id === retainedAssignment.id);
  const formalOrder = { ...provisional, reference: "ARL-987", status: "active", reason: "" };
  const formalize = (item, actor = admin) => apply(formalization, { type: "order", item }, actor, now);
  assert.throws(() => formalize(formalOrder, coordinator), /formalizar/);
  assert.throws(() => formalize({ ...formalOrder, reference: provisional.reference }), /número definitivo/);
  assert.throws(() => formalize({ ...formalOrder, authorizedHours: null }), /horas autorizadas/);
  formalization = formalize(formalOrder);
  assert.deepEqual(formalization.assignments.find(row => row.id === retainedAssignment.id), savedAssignment);
  assert.equal(formalization.activities[0].orderId, formalOrder.id);
  assert.equal(formalization.history.at(-1).action, "order_formalized");
  assert.equal(formalization.history.at(-1).detail, "TEMP-123 ? ARL-987");
  assert.throws(() => formalize(provisional), /volver a ser provisional/);
  assert.throws(() => formalize({ ...formalOrder, authorizedHours: 20 }, coordinator), /ampliar/);
  assert.throws(() => formalize({ ...formalOrder, authorizedHours: null }, coordinator), /ampliar/);
  const expandedOrder = formalize({ ...formalOrder, authorizedHours: 20 }).orders.find(row => row.id === formalOrder.id);
  assert.equal(expandedOrder.authorizedHours, 20);
  const parent = { ...activity, id: uuid(), plannedHours: 10 };
  hierarchy = apply(hierarchy, { type: "activity", item: parent }, admin, now);
  const child = {
    ...activity,
    id: uuid(),
    parentId: parent.id,
    plannedHours: 4,
  };
  hierarchy = apply(hierarchy, { type: "activity", item: child }, admin, now);
  hierarchy = apply(
    hierarchy,
    {
      type: "activity",
      item: { ...activity, id: uuid(), parentId: parent.id, plannedHours: 6 },
    },
    admin,
    now,
  );
  assert.equal(
    technicalSummary(hierarchy).plannedHours,
    10,
    "PDT children must not double-count the general activity",
  );
  assert.throws(
    () =>
      apply(
        hierarchy,
        {
          type: "assignment",
          item: {
            ...assignment,
            id: uuid(),
            activityId: parent.id,
            start: "",
            end: "",
          },
        },
        admin,
        now,
      ),
    /desglosadas/,
  );
  const planned = visits.map((item) => ({ ...item, activityId: child.id }));
  const before = JSON.stringify(hierarchy);
  assert.throws(
    () =>
      apply(
        hierarchy,
        {
          type: "visits",
          items: planned.map((item) => ({ ...item, hours: 2 })),
        },
        admin,
        now,
      ),
    /horas/,
  );
  assert.equal(
    JSON.stringify(hierarchy),
    before,
    "Rejected visit batches must not mutate the original plan",
  );
  hierarchy = apply(hierarchy, { type: "visits", items: planned }, admin, now);
  assert.equal(hierarchy.assignments.length, 3);
  assert.throws(
    () =>
      apply(
        hierarchy,
        {
          type: "details",
          core: { ...hierarchy.core, directorId: coordinator.id },
        },
        coordinator,
        now,
      ),
    /director actual/,
  );
  const issue = {
    id: uuid(),
    activityId: child.id,
    type: "risk",
    title: "Fixture risk",
    description: "",
    owner: "Fixture owner",
    responsibleParty: "client",
    dueDate: "2027-01-16",
    severity: "high",
    immediateAction: "",
    status: "open",
    resolution: "",
  };
  hierarchy = apply(hierarchy, { type: "issue", item: issue }, admin, now);
  assert.throws(
    () =>
      apply(
        hierarchy,
        { type: "issue", item: { ...issue, title: "Unauthorized change" } },
        worker,
        now,
      ),
    /otra persona/,
  );
  const projectedHierarchy = projectTechnicalWorkspace(hierarchy, worker);
  load(
    "supabase/functions/_shared/technicalWorkflow.ts",
  ).validateTechnicalWorkspace(projectedHierarchy);
  assert.ok(
    projectedHierarchy.activities.every((item) => item.parentId === null),
  );
  hierarchy = apply(
    hierarchy,
    {
      type: "assignment",
      item: {
        ...hierarchy.assignments[0],
        requiredDocumentType: "visit_record",
        documentDueDate: "2027-01-19",
      },
    },
    admin,
    now,
  );
  assert.ok(
    technicalAlerts(hierarchy, "2027-01-23").some((item) =>
      item.id.startsWith("expected-"),
    ),
    "Expected documents need alerts even before a document has been created",
  );
  assert.ok(
    technicalClosureBlockers(hierarchy).some((item) =>
      item.includes("documentales"),
    ),
  );
  const observations = load("supabase/functions/_shared/technicalWorkflow.ts");
  observations.validateStandaloneObservation({
    id: issue.id,
    company: "",
    issue: { ...issue, activityId: null },
  });
  const tokens = load("supabase/functions/_shared/technicalClientReview.ts"),
    token = tokens.technicalReviewToken();
  assert.match(token, /^[a-f0-9]{64}$/);
  assert.equal((await tokens.technicalTokenHash(token)).length, 64);
  assert.notEqual(await tokens.technicalTokenHash(token), token);
  assert.equal(
    tokens.parseTechnicalReviewAccess(`${core.id}.${token}`).id,
    core.id,
  );
  assert.throws(() => tokens.parseTechnicalReviewAccess("invalid"), /válido/);
  const lists = load("supabase/functions/_shared/technicalCollections.ts");
  assert.throws(
    () => lists.technicalListQuery("projects", { pageSize: 51 }),
    /50/,
  );
  assert.throws(
    () =>
      lists.technicalListQuery("projects", {
        cursor: { at: "bad", id: uuid() },
      }),
    /p.gina/,
  );
  assert.throws(
    () => lists.technicalListQuery("projects", { status: "admin" }),
    /Filtro/,
  );
  const localRows = Array.from({ length: 61 }, (_, i) => ({
    data: {
      ...hierarchy,
      core: { ...hierarchy.core, id: uuid(), title: "Local " + i },
    },
    revision: 1,
    cloudRevision: 0,
    pending: [],
    source: "local",
  }));
  let localCursor = null;
  const localSeen = new Set();
  do {
    const result = lists.technicalLocalPage(
      "projects",
      localRows,
      { cursor: localCursor, pageSize: 20 },
      () => now,
      (row) => row.data.core.id,
    );
    result.records.forEach((row) => {
      assert.ok(!localSeen.has(row.data.core.id));
      localSeen.add(row.data.core.id);
    });
    localCursor = result.nextCursor;
  } while (localCursor);
  assert.equal(localSeen.size, 61);
  const conflicts = load("supabase/functions/_shared/technicalConflicts.ts");
  const baseline = {
    data: hierarchy,
    revision: 1,
    cloudRevision: 1,
    pending: [],
    source: "cloud",
  };
  const pendingCommand = {
    type: "issue",
    item: { ...hierarchy.issues[0], description: "Local description" },
  };
  const offline = {
    ...baseline,
    baseData: hierarchy,
    data: apply(hierarchy, pendingCommand, admin, now),
    pending: [pendingCommand],
    source: "local",
  };
  const remoteOther = {
    ...baseline,
    data: apply(
      hierarchy,
      {
        type: "activity",
        item: { ...hierarchy.activities[0], description: "Another editor" },
      },
      admin,
      now,
    ),
    cloudRevision: 2,
  };
  assert.equal(
    conflicts.compareTechnicalChanges(offline, remoteOther, admin, now)[0]
      .status,
    "safe",
  );
  const remoteSame = {
    ...baseline,
    data: apply(
      hierarchy,
      {
        type: "issue",
        item: { ...hierarchy.issues[0], description: "Server description" },
      },
      admin,
      now,
    ),
    cloudRevision: 2,
  };
  assert.equal(
    conflicts.compareTechnicalChanges(offline, remoteSame, admin, now)[0]
      .status,
    "conflict",
  );
  const reconciled = conflicts.replayTechnicalChanges(
    remoteOther,
    [pendingCommand],
    admin,
    now,
  );
  assert.equal(reconciled.activities[0].description, "Another editor");
  assert.equal(reconciled.issues[0].description, "Local description");
  assert.equal(
    conflicts.replayTechnicalChanges(remoteOther, [], admin, now),
    remoteOther.data,
  );
  const drafts = load("src/services/technicalFormDraftService.ts"),
    draftKey = "technical-form:test",
    draftGuard = () => {};
  const draftValue = {
    schemaVersion: 1,
    savedAt: now,
    sourceFingerprint: "original",
    item: { title: "Unsaved text" },
    repeatUntil: "",
    weekdays: [],
  };
  await Promise.all([
    drafts.saveTechnicalFormDraft(draftKey, draftValue, draftGuard),
    drafts.saveTechnicalFormDraft(
      draftKey,
      { ...draftValue, item: { title: "Latest text" } },
      draftGuard,
    ),
  ]);
  assert.equal(
    (await drafts.readTechnicalFormDraft(draftKey, draftGuard)).item.title,
    "Latest text",
  );
  await Promise.all([
    drafts.saveTechnicalFormDraft(draftKey, draftValue, draftGuard),
    drafts.deleteTechnicalFormDraft(draftKey, draftGuard),
  ]);
  assert.equal(
    await drafts.readTechnicalFormDraft(draftKey, draftGuard),
    undefined,
    "A confirmed save must not resurrect an older draft",
  );
  const draftEpoch = epoch,
    oldAccountGuard = () => {
      if (epoch !== draftEpoch) throw new Error("Account changed");
    };
  epoch++;
  await assert.rejects(
    drafts.saveTechnicalFormDraft(draftKey, draftValue, oldAccountGuard),
    /Account changed/,
  );
  assert.equal(
    await drafts.readTechnicalFormDraft(draftKey, draftGuard),
    undefined,
  );
  const firstDraft = uuid(),
    secondDraft = uuid();
  const rapidKey = draftKey + ":draft:" + firstDraft;
  const writing = drafts.saveTechnicalFormDraft(rapidKey,{...draftValue,draftId:firstDraft},draftGuard);
  const reopened = await drafts.listTechnicalFormDrafts(draftKey,draftGuard);
  await writing;
  assert.equal(reopened.length,1,"Reopening a form must wait for the pending autosave");
  const removing = drafts.deleteTechnicalFormDraft(rapidKey,draftGuard);
  const afterDiscard = await drafts.listTechnicalFormDrafts(draftKey,draftGuard);
  await removing;
  assert.equal(afterDiscard.length,0,"A pending discard must not offer a deleted draft");
  await Promise.all([
    drafts.saveTechnicalFormDraft(
      `${draftKey}:draft:${firstDraft}`,
      { ...draftValue, draftId: firstDraft },
      draftGuard,
    ),
    drafts.saveTechnicalFormDraft(
      `${draftKey}:draft:${secondDraft}`,
      { ...draftValue, draftId: secondDraft, item: { title: "Other tab" } },
      draftGuard,
    ),
  ]);
  assert.equal(
    (await drafts.listTechnicalFormDrafts(draftKey, draftGuard)).length,
    2,
    "Independent form sessions must retain both drafts",
  );
  await drafts.deleteTechnicalFormDraft(
    `${draftKey}:draft:${firstDraft}`,
    draftGuard,
  );
  assert.equal(
    (await drafts.listTechnicalFormDrafts(draftKey, draftGuard))[0].value.item
      .title,
    "Other tab",
  );

  // --- Official SOLPROSIG Formats (GPS-FOR-001, 003, 004, 005, 009, 011) End-to-End Verification ---
  const formats = load("src/services/technicalOfficialFormats.ts");
  const gps009 = formats.calculateGpsFor009FinancialControl({
    valorAntesIva: 12000000,
    aplicaIva19: true,
    retencionPct: 11.8,
    utilidadPct: 20,
    gastoAdminPct: 20,
    imprevistoPct: 10,
    numeroMeses: 6,
    horasMesOperativa: 48,
    horasAdministrativasMes: 4,
  });
  assert.equal(gps009.valorIva, 2280000);
  assert.equal(gps009.valorTotalContrato, 14280000);
  assert.equal(gps009.valorRetencion, 1416000);
  assert.equal(gps009.totalIvaRetencion, 10584000);
  assert.equal(gps009.valorUtilidad, 2116800);
  assert.equal(gps009.valorGastoAdmin, 2116800);
  assert.equal(gps009.recursoIntervencion, 6350400);
  assert.equal(gps009.valorImprevisto, 635040);
  assert.equal(gps009.disponible, 5715360);
  assert.equal(gps009.mesOperativo, 952560);
  assert.equal(gps009.imprevistoMes, 105840);
  assert.equal(gps009.totalHorasOperativas, 288);
  assert.equal(gps009.valorMaximoHora, 19845);
  assert.equal(gps009.valorHoraPromedioConImprevisto, 22050);

  assert.deepEqual(
    formats.GPS_FOR_009_OFFICIAL_PROFILE_TARIFFS.map((r) => r.recursoIntervencion),
    [22315, 28184, 32017, 38412],
  );
  assert.equal(formats.GPS_FOR_003_FULL_28_PDT_ITEMS.length, 28);
  assert.equal(
    formats.GPS_FOR_003_FULL_28_PDT_ITEMS.reduce((s, i) => s + i.suggestedHours, 0),
    187,
  );
  assert.equal(formats.GPS_FOR_011_EXACT_5_ACTIVITIES.length, 5);
  assert.equal(
    formats.GPS_FOR_011_EXACT_5_ACTIVITIES.reduce((s, i) => s + i.suggestedHours, 0),
    20,
  );

  // Simulate workbench batch operations on a clean project with an order ceiling
  let wbData = apply(
    null,
    {
      type: "create",
      core: {
        id: uuid(),
        title: "Proyecto Verificación Formatos Oficiales",
        company: "Empresa Verificación SAS",
        companyNit: "900123456-1",
        contactEmail: "calidad@verificacion.co",
        kind: "project",
        origin: "arl",
        arl: "ARL SURA",
        quoteId: null,
        quoteReference: "",
        scope: "Verificación integral GPS-FOR-001 a 011",
        startDate: "2027-01-01",
        endDate: "2027-06-30",
        directorId: admin.id,
        sourceTechnical: null,
      },
    },
    admin,
    "2027-01-02T12:00:00Z",
  );
  const wbOrder = {
    id: uuid(),
    reference: "OS-VERIF-01",
    arl: "ARL SURA",
    contact: "Coordinación",
    notes: "",
    startDate: "2027-01-01",
    endDate: "2027-06-30",
    authorizedHours: 30,
    authorizedHourlyValue: 66000,
    paymentCeiling: 32017,
    level: "AVANZADO",
    status: "active",
    reason: "",
  };
  wbData = apply(wbData, { type: "order", item: wbOrder }, admin, "2027-01-02T12:00:00Z");

  // 1. Generate all 6 months using GPS-FOR-009 model
  for (const m of ["2027-01", "2027-02", "2027-03", "2027-04", "2027-05", "2027-06"]) {
    wbData = apply(
      wbData,
      {
        type: "period",
        item: {
          id: uuid(),
          month: m,
          authorizedAmount: gps009.recursoTotalMesConImprevisto,
          reserveAmount: gps009.imprevistoMes,
          fixedCosts: 0,
          approved: true,
          notes: "GPS-FOR-009",
        },
      },
      admin,
      "2027-01-02T12:00:00Z",
    );
  }
  assert.equal(wbData.periods.length, 6);

  // 2. Load all 28 GPS-FOR-003 items (187h) respecting the 30h order ceiling
  let usedOrdHrs = 0;
  for (const tpl of formats.GPS_FOR_003_FULL_28_PDT_ITEMS) {
    const canAttach = usedOrdHrs + tpl.suggestedHours <= wbOrder.authorizedHours + 0.0001;
    if (canAttach) usedOrdHrs += tpl.suggestedHours;
    wbData = apply(
      wbData,
      {
        type: "activity",
        item: {
          id: uuid(),
          parentId: null,
          category: "reunion_coordinacion",
          title: `${tpl.requirement} — ${tpl.deliverables}`,
          description: tpl.action,
          month: "2027-01",
          orderId: canAttach ? wbOrder.id : null,
          requirement: tpl.requirement,
          finding: tpl.comment,
          action: tpl.action,
          deliverables: tpl.deliverables,
          plannedHours: tpl.suggestedHours,
          hourType: "operational",
          billable: true,
          dueDate: "2027-06-30",
          status: "planned",
          reason: "",
        },
      },
      admin,
      "2027-01-02T12:00:00Z",
    );
  }
  assert.equal(wbData.activities.length, 28);
  assert.equal(technicalSummary(wbData).plannedHours, 187);

  // 3. Assign consultant to first 8h activity, log 2h partial execution, approve 2h, then reassign remaining 6h to second consultant
  const targetAct = wbData.activities[0];
  const assign1Id = uuid();
  wbData = apply(
    wbData,
    {
      type: "assignment",
      item: {
        id: assign1Id,
        activityId: targetAct.id,
        facilitatorId: worker.facilitatorId,
        personName: worker.name,
        userId: worker.id,
        hours: 8,
        hourlyPay: 25000,
        start: "",
        end: "",
        location: null,
        notes: "Inicial",
        status: "planned",
        reason: "",
        requiredDocumentType: "visit_record",
        documentDueDate: "2027-06-30",
      },
    },
    admin,
    "2027-01-02T12:00:00Z",
  );
  const exec1Id = uuid();
  wbData = apply(
    wbData,
    {
      type: "execution",
      item: {
        id: exec1Id,
        assignmentId: assign1Id,
        date: "2027-01-10",
        actualHours: 2,
        reportedProgress: 25,
        result: "Avance parcial contexto",
        justification: "Ejecución parcial de 2h",
        outcome: "partial",
        authorId: worker.id,
        review: "pending",
        recognizedHours: null,
        reviewNotes: "",
        reviewerId: null,
      },
    },
    worker,
    "2027-01-10T18:00:00Z",
  );
  wbData = apply(
    wbData,
    {
      type: "review_execution",
      id: exec1Id,
      approved: true,
      recognizedHours: 2,
      notes: "Aprobadas 2h",
    },
    admin,
    "2027-01-10T19:00:00Z",
  );
  // Cancel assign1 (retaining 2h) and assign remaining 6h to second consultant
  wbData = apply(
    wbData,
    {
      type: "assignment",
      item: {
        ...wbData.assignments[0],
        status: "cancelled",
        reason: "Reasignado a segundo consultor",
      },
    },
    admin,
    "2027-01-11T10:00:00Z",
  );
  wbData = apply(
    wbData,
    {
      type: "assignment",
      item: {
        id: uuid(),
        activityId: targetAct.id,
        facilitatorId: uuid(),
        personName: "Segundo Consultor",
        userId: null,
        hours: 6,
        hourlyPay: 25000,
        start: "",
        end: "",
        location: null,
        notes: "Continuación",
        status: "planned",
        reason: "",
        requiredDocumentType: "visit_record",
        documentDueDate: "2027-06-30",
      },
    },
    admin,
    "2027-01-11T10:01:00Z",
  );
  // 4. Create, submit and approve official GPS-FOR-001 document with generated attachment
  const docId = uuid();
  const tpl001 = formats.buildOfficialDocumentTemplateContent("visit_record");
  wbData = apply(
    wbData,
    {
      type: "document",
      item: {
        id: docId,
        assignmentId: assign1Id,
        activityId: targetAct.id,
        executionId: exec1Id,
        type: "visit_record",
        title: "GPS-FOR-001 · Acta de Servicios",
        period: "2027-01",
        summary: tpl001.summary,
        results: tpl001.results,
        commitments: tpl001.commitments,
        attachments: [
          {
            name: "GPS-FOR-001_Generado_SIGGY.html",
            url: "/_siggy/files/official/gps-for-001-test.html",
          },
        ],
        templateName: tpl001.templateName,
        officialTemplatePending: false,
        dueDate: "2027-01-10",
        authorId: admin.id,
        status: "submitted",
        reviewerId: null,
        reviewNotes: "",
        version: 1,
      },
    },
    admin,
    "2027-01-11T11:00:00Z",
  );
  wbData = apply(
    wbData,
    {
      type: "review_document",
      id: docId,
      approved: true,
      notes: "Formato oficial GPS-FOR-001 conforme.",
    },
    admin,
    "2027-01-11T11:05:00Z",
  );
  assert.equal(wbData.documents[0].status, "approved");

  // 5. Verify all official export generators (GPS-FOR-001, 003, 004, 005, 009, 011)
  const exportedFiles = [];
  let lastBlobContent = "";
  const origBlob = globalThis.Blob;
  const origURL = globalThis.URL;
  const origDoc = globalThis.document;
  globalThis.Blob = class MockBlob {
    constructor(parts, opts) {
      this.content = parts.join("");
      this.type = opts?.type || "";
      lastBlobContent = this.content;
    }
  };
  globalThis.URL = {
    ...origURL,
    createObjectURL: () => "blob:mock-url",
    revokeObjectURL: () => {},
  };
  globalThis.document = {
    createElement: () => ({
      href: "",
      download: "",
      click() {
        exportedFiles.push({ name: this.download, content: lastBlobContent });
      },
    }),
  };
  try {
    const exporter = load("src/services/technicalExportService.ts");
    exporter.exportTechnicalFinancialControlGps009(wbData);
    exporter.exportTechnicalPdtCronogramaGps003(wbData);
    exporter.exportTechnicalActivityManagementGps011(wbData);
    exporter.exportTechnicalDocumentOfficial(wbData, wbData.documents[0]);
    for (const docType of ["weekly_report", "deliverable", "final_report", "arl_attachment"]) {
      const tpl = formats.buildOfficialDocumentTemplateContent(docType);
      exporter.exportTechnicalDocumentOfficial(wbData, {
        ...wbData.documents[0],
        type: docType,
        templateName: tpl.templateName,
        summary: tpl.summary,
        results: tpl.results,
        commitments: tpl.commitments,
      });
    }
    assert.equal(exportedFiles.length, 8);
    assert.ok(exportedFiles[0].content.includes("GPS-FOR-009"));
    assert.ok(exportedFiles[0].content.includes("HOJA TARIFAS 2025"));
    assert.ok(exportedFiles[1].content.includes("GPS-FOR-003"));
    assert.ok(exportedFiles[1].content.includes("ÍTEM A: Información Previa"));
    assert.ok(exportedFiles[2].content.includes("GPS-FOR-011"));
    assert.ok(exportedFiles[3].content.includes("GPS-FOR-001"));
    assert.ok(exportedFiles[4].content.includes("GPS-FOR-004"));
    assert.ok(exportedFiles[6].content.includes("GPS-FOR-005"));
  } finally {
    globalThis.Blob = origBlob;
    globalThis.URL = origURL;
    globalThis.document = origDoc;
  }

  await require("./check-technical-exports.cjs")({ load, data: wbData, apply, actor: admin });
  await require("./check-technical-project-data.cjs")({ load, data: wbData, apply, actor: admin });

  {
    const calc = load("src/services/sheetCalculations.ts");
    assert.equal(calc.pastedAmount("$ 1.250.000", true), "1250000");
    assert.equal(calc.pastedAmount("COP 85.000,50", true), "85000.50");
    assert.equal(calc.pastedAmount("-$ 50.000", true), "-50000");
    assert.equal(calc.pastedAmount("15.000", true), "15000");
    assert.equal(calc.pastedAmount("15.000", false), "15.000");
    assert.equal(calc.pastedAmount("0.125", false), "0.125");
    assert.equal(calc.pastedAmount("0.125", true), "0.125");
    assert.equal(calc.pastedAmount("1.250.000", false), "1250000");
    assert.equal(calc.pastedAmount("1,5", false), "1.5");
    assert.equal(calc.pastedAmount("=1+1", false), "=1+1");

    const fields = [
      { id: "h", name: "Horas", kind: "number", summary: "sum" },
      { id: "r", name: "Tarifa", kind: "money", summary: "sum" },
      { id: "ok", name: "Listo", kind: "check", summary: "none" },
    ];
    const values = [
      new Map([["h", 4], ["r", 10000], ["ok", 1]]),
      new Map([["h", 2], ["r", 15000], ["ok", 0]]),
    ];
    const mixed = calc.rangeStatistics(
      [{ i: 0, j: 0 }, { i: 0, j: 1 }, { i: 0, j: 2 }, { i: 1, j: 0 }, { i: 1, j: 1 }, { i: 1, j: 2 }],
      fields,
      values,
    );
    assert.match(mixed, /COP \(2\).*25\.000.*Promedio.*12\.500/);
    assert.match(mixed, /Números \(2\).*Suma 6.*Promedio 3/);
    assert.match(mixed, /1 de 2 casillas marcadas/);
    assert.doesNotMatch(mixed, /25\.007|25007/);
    assert.equal(calc.rangeStatistics([{ i: 0, j: 0 }], fields, undefined), "Revisa los datos para calcular la selección.");

    const planFixture = {
      ...wbData,
      orders: [{
        ...wbData.orders[0],
        id: "ord-calc",
        reference: "OS-CALC-1",
        authorizedHours: 8,
        status: "active",
      }],
      activities: [
        { ...wbData.activities[0], id: "act-1", orderId: "ord-calc", parentId: undefined, plannedHours: 3, status: "planned", month: "2027-01" },
        { ...wbData.activities[0], id: "act-2", orderId: "ord-calc", parentId: undefined, plannedHours: 5, status: "planned", month: "2027-01" },
      ],
      assignments: [
        { ...wbData.assignments[0], id: "asg-1", activityId: "act-1", hours: 3, hourlyPay: 100000, status: "planned" },
      ],
      executions: [],
      periods: [{
        id: "per-1", month: "2027-01", authorizedAmount: 1000000, reserveAmount: 50000, fixedCosts: 150000,
        approved: true, notes: "",
      }],
      finance: [
        { id: "fin-1", month: "2027-01", type: "expense", status: "paid", amount: 50000, date: "2027-01-06", reference: "E1", notes: "" },
        { id: "fin-2", month: "2027-01", type: "consultant_payment", status: "paid", amount: 200000, date: "2027-01-10", reference: "P1", notes: "" },
        { id: "fin-3", month: "2027-01", type: "additional_resource", status: "paid", amount: 100000, date: "2027-01-12", reference: "A1", notes: "" },
      ],
    };
    const lowIssue = calc.planHourIssues(planFixture, new Map([["act-1", 2]]));
    assert.match(lowIssue.get("act-1"), /Ya hay 3 h asignadas/);
    const overOrder = calc.planHourIssues(planFixture, new Map([["act-1", 4]]));
    assert.match(overOrder.get("act-1"), /Orden OS-CALC-1 · 9 de 8 h\. Reduce 1 h/);
    assert.equal(calc.planHourIssues(planFixture, new Map([["act-1", 3]])).size, 0);

    const breakdown = calc.monthlyControlBreakdown(planFixture).find((row) => row.month === "2027-01");
    assert.ok(breakdown);
    assert.equal(breakdown.authorized, 1000000);
    assert.equal(breakdown.reserve, 50000);
    assert.equal(breakdown.fixedCosts, 150000);
    assert.equal(breakdown.fees, 300000);
    assert.equal(breakdown.plannedBalance, 500000);
    assert.equal(breakdown.additionalPaid, 100000);
    assert.equal(breakdown.consultantPaid, 200000);
    assert.equal(breakdown.operatingPaid, 50000);
    assert.equal(breakdown.totalPaid, 250000);
    assert.equal(breakdown.realBalance, 850000);
    console.log("Sheet calculation checks passed: pasted amounts, separated range totals, plan hour warnings and monthly balance breakdown.");
  }

  console.log(
    "Technical workflow passed: budgets, order hours, assignment ceilings, partial execution, reviewer permissions, cancellation resource retention, report contributions, document versions, privacy, local revisions, account isolation and official SOLPROSIG formats + exports (GPS-FOR-001, 003, 004, 005, 009, 011). No network or operational data used.",
  );
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
