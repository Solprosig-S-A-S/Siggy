const assert = require("node:assert/strict");

module.exports = async function checkProjectData({ load, data, apply, actor }) {
  await require("./check-technical-modules.cjs")({ load, data, apply, actor });
  const forms = load("src/services/technicalOfficialFormats.ts");
  const domain = load("supabase/functions/_shared/technicalWorkflow.ts");
  const handoff = { ...data, activities: [], core: { ...data.core, sourceTechnical: {
    title:"Taller",hours:.75,requirements:["Sala","Proyector"],objective:"Objetivo",methodology:"Taller práctico",
    deliverables:["Informe"],operatingItems:[{kind:"personal",description:"Facilitador",quantity:1,unitCost:1200},
      {kind:"transporte",description:"Viaje",quantity:2,unitCost:15000},{kind:"material",description:"Guía",quantity:4,unitCost:1000}]
  }}, periods:[{month:"2026-11",expenseLines:[{label:"Viaje",quantity:1,amount:15000}]}]};
  assert.deepEqual(forms.firstActivityFromQuote(handoff),{task:"Taller",hours:"0.75",requirement:"Sala · Proyector",
    action:"Taller práctico",deliverables:"Informe"});
  assert.equal(forms.firstActivityFromQuote({...handoff,activities:[{}]}),null);
  const recorded = [{label:"Guía",quantity:4,amount:1200}];
  const missingFromQuote = forms.pendingQuoteExpenses(handoff,"2026-12",recorded);
  assert.deepEqual(missingFromQuote,[{label:"Viaje",quantity:1,amount:15000}]);
  assert.deepEqual(forms.pendingQuoteExpenses(handoff,"2026-12",[...recorded,...missingFromQuote]),[]);
  const initialDocuments = data.documents.length;
  const values = Object.fromEntries(Object.keys(forms.defaultGps003PreviaState()).map((key) => [key, `Dato real ${key}`]));
  const offer = [{ description: "Acompañamiento pactado", monthlyQuantity: 3, totalQuantity: 18, evidence: "Resultados del proyecto", observation: "Alcance acordado" }];
  const control = { valorAntesIva: 24000000, aplicaIva19: false, numeroMeses: 6, horasMesOperativa: 32, retencionPct: 11.8, utilidadPct: 20, gastoAdminPct: 20, imprevistoPct: 10 };
  let saved = apply(data, { type: "project_data", field: "priorInformation", value: values }, actor);
  saved = apply(saved, { type: "project_data", field: "offer", value: offer }, actor);
  saved = apply(saved, { type: "project_data", field: "control", value: control }, actor);
  assert.equal(saved.documents.length, initialDocuments, "Project data does not create parallel official documents");
  const reloaded = JSON.parse(JSON.stringify(saved));
  assert.deepEqual(forms.projectPriorInformation(reloaded).state, values);
  assert.deepEqual(forms.projectOfferCharacteristics(reloaded).rows, offer);
  assert.deepEqual(reloaded.projectData.control, control);
  const coordinator = { id: crypto.randomUUID(), name: "Coordinación de prueba", role: "tecnica_higiene" };
  assert.throws(() => apply(saved, { type: "project_data", field: "control", value: control }, coordinator), /Dirección/);
  assert.equal(domain.projectTechnicalWorkspace(saved, coordinator).projectData.control, undefined, "Commercial control inputs are not disclosed to technical coordination");
  assert.throws(() => apply(saved, { type: "project_data", field: "offer", value: [{ ...offer[0], totalQuantity: -1 }] }, actor), /cantidades/);
  assert.throws(() => apply(saved, { type: "project_data", field: "control", value: { ...control, numeroMeses: 0 } }, actor), /meses/);
  // A previous control and unsaved edits must not override a verified commercial pass.
  const pass = forms.authorizedBudget({ base: 1250000, vat: 62500, withholding_pct: 4, hours: 8.25, resource: 1000000.01 });
  assert.throws(() => forms.authorizedBudget({ hours: 8, resource: 100 }), /ficha financiera/);
  assert.throws(() => forms.authorizedBudget({ ...pass, resource: 1200001 }), /ficha financiera/);
  const input = forms.gps009Inputs(saved, domain.technicalSummary(saved), pass, {
    valorAntesIva: 1, retencionPct: 88, horasMesOperativa: 999, numeroMeses: 3, utilidadPct: 60, imprevistoPct: 5,
  });
  assert.equal(input.valorAntesIva, pass.base);
  assert.equal(input.retencionPct, 4);
  assert.equal(input.horasMesOperativa, 2.75);
  assert.equal(input.utilidadPct, 0);
  const model = forms.calculateGpsFor009FinancialControl(input, pass);
  const halfCent = { ...pass, base:100002.2, withholding_pct:2.5, resource:97502.14 };
  assert.equal(forms.calculateGpsFor009FinancialControl(input,forms.authorizedBudget(halfCent)).valorRetencion,2500.06);
  assert.throws(() => forms.authorizedBudget({...halfCent,resource:97502.15}),/ficha financiera/);
  assert.equal(forms.calculateGpsFor009FinancialControl({...input,valorAntesIva:100002.2},null,2.5).valorIva,2500.06);
  assert.equal(forms.calculateGpsFor009FinancialControl({...input,imprevistoPct:2.5},{...pass,resource:100002.2}).valorImprevisto,2500.06);
  assert.equal(model.valorIva, 62500);
  assert.equal(model.ivaPct, 5);
  assert.equal(model.valorRetencion, 50000);
  assert.equal(model.totalHorasOperativas, 8.25);
  assert.equal(model.disponible, 950000.01);
  assert.equal(model.mesOperativo,316666.67);
  assert.equal(forms.travelBudget([{quantity:2,rate:0},{quantity:1.25,rate:100,fractional:true}]),125);
  assert.equal(forms.travelBudget([{quantity:1,rate:null}]),null);
  assert.equal(forms.travelBudget([{quantity:0,rate:null},{quantity:1,rate:43500}]),43500);
  assert.equal(forms.travelBudget([{quantity:1.5,rate:5000}]),null);
  assert.equal(forms.travelBudget([{quantity:1,rate:-1}]),null);
  assert.equal(model.valorMaximoHora, Math.floor(950000.01 / 8.25));
  const preview = forms.gps009Distribution({ ...saved, assignments: [], periods: [] }, model, domain.technicalAllocationHours);
  assert.equal(preview.length, 3);
  assert.equal(preview.reduce((sum, row) => sum + Math.round(row.amount * 100), 0), 100000001);
  for (const n of [1, 2, 3, 7, 12, 36]) {
    const portions = Array.from({ length: n }, (_, i) => forms.gps009Share(pass.resource, i, n));
    assert.equal(portions.reduce((sum, amount) => sum + Math.round(amount * 100), 0), 100000001);
  }
  const sameAction = ["A", "B"].map((finding) => ({
    criterion: "Criterio", review: "Revisión", finding, action: "Verificar", notes: "Nota " + finding,
  }));
  const origins = forms.technicalPlanSuggestions({
    ...saved, projectData: { ...saved.projectData, priorInformation: { ...values, additionalRows: sameAction } },
  });
  assert.equal(origins.length, 6);
  const duplicates = origins.filter((row) => row.task === "Verificar");
  assert.deepEqual(duplicates.map((row) => row.finding), ["A", "B"]);
  assert.notEqual(duplicates[0].key, duplicates[1].key);
  assert.equal(duplicates[1].recommendations, "Nota B");
  assert.equal(origins.find((row) => row.fromOffer).deliverables, offer[0].evidence);
  const period = saved.periods[0];
  const broken = { ...period, expenseLines: [{ label: "Gasto", quantity: 1, amount: period.fixedCosts + 1 }] };
  assert.throws(() => apply(saved, { type: "period", item: broken }, actor), /partidas/);
  const detailed = { ...period, expenseLines: [{ label: "Gasto", quantity: 1, amount: period.fixedCosts }] };
  const withLines = apply(saved, { type: "period", item: detailed }, actor);
  const updated = apply(withLines, { type: "period", item: { ...period, notes: "Conservar detalle" } }, actor);
  assert.deepEqual(updated.periods.find((p) => p.id === period.id).expenseLines, detailed.expenseLines);
  const conflict = load("supabase/functions/_shared/technicalConflicts.ts");
  const command = { type: "project_data", field: "priorInformation", value: { ...values, audInternaCom: "Actualización local" } };
  const local = { data: saved, baseData: saved, pending: [command], revision: 1, cloudRevision: 1, source: "local" };
  const remote = { ...local, pending: [], source: "cloud" };
  assert.equal(conflict.compareTechnicalChanges(local, remote, actor)[0].status, "safe");
  const changed = apply(saved, { type: "project_data", field: "priorInformation", value: { ...values, audInternaCom: "Cambio remoto" } }, actor);
  assert.equal(conflict.compareTechnicalChanges(local, { ...remote, data: changed }, actor)[0].status, "conflict");

  const base = data.documents[0];
  const record = { ...base, id: crypto.randomUUID(), previousVersionId: null, status: "draft", summary: "", results: "", commitments: "", type: "visit_record", recordData: { objectives: "Revisar controles operativos", documentaryHours: 2, duration: 3, date: "2027-01-10" }, recordRows: { attendees: [{ name: "Asistente de prueba", position: "Responsable" }], clientCommitments: [{ description: "Enviar información", owner: "Responsable", dueDate: "2027-01-20" }] } };
  saved = apply(saved, { type: "document", item: record }, actor);
  assert.deepEqual(saved.documents.find((d) => d.id === record.id).recordRows, record.recordRows);
  assert.throws(() => apply(saved, { type: "document", item: { ...record, recordData: { ...record.recordData, documentaryHours: -1 } } }, actor), /Horas documentales/);
  const sections = load("supabase/functions/_shared/technicalRecordData.ts").technicalRecordSections("visit_record", record.recordData, record.recordRows);
  assert.ok(sections.some((s) => s.table?.rows.some((r) => r.includes("Asistente de prueba"))));
  const exporter = load("src/services/technicalExportService.ts");
  for (const format of ["html", "xlsx", "docx"]) {
    const payload = exporter.buildOfficialDocumentPayload(saved, record, format);
    const text = typeof payload.bytes === "string" ? payload.bytes : new TextDecoder().decode(payload.bytes);
    assert.ok(text.includes("Revisar controles operativos"));
    assert.ok(text.includes("Asistente de prueba"));
    assert.ok(text.includes("Enviar información"));
  }
  const weekly = { ...record, id: crypto.randomUUID(), type: "weekly_report", templateName: forms.defaultTemplateForDocumentType("weekly_report"), recordData: { weekNumber: 2, plannedHours: 8, objectives: "Control semanal", concerns: "Revisar entregas" }, recordRows: { work: [{ date: "2027-01-10", onSiteHours: 5, remoteHours: 3, results: "Controles revisados", evidence: "Registro de inspección" }] } };
  saved = apply(saved, { type: "document", item: weekly }, actor);
  assert.throws(() => apply(saved, { type: "document", item: { ...weekly, recordData: { weekNumber: 54 } } }, actor), /semana/);
  assert.throws(() => apply(saved, { type: "document", item: { ...weekly, recordRows: { work: [{ activityId: crypto.randomUUID() }] } } }, actor), /no pertenece/);
  for (const format of ["html", "xlsx", "docx"]) {
    const payload = exporter.buildOfficialDocumentPayload(saved, weekly, format);
    const text = typeof payload.bytes === "string" ? payload.bytes : new TextDecoder().decode(payload.bytes);
    assert.ok(text.includes("Control semanal"));
    assert.ok(text.includes("Registro de inspección"));
  }
  const report = { id: crypto.randomUUID(), title: "Avance del proyecto", from: "2027-01-01", to: "2027-01-31", cadence: "monthly", scope: "Alcance real", results: "Resultados verificados", obstacles: "", contributors: [], status: "draft", reviewerId: null, reportData: { expectedProgress: 35, optimization: "Optimización registrada", recommendations: "Recomendación registrada", conclusions: "Conclusión registrada" }, reportRows: { risks: [{ description: "Riesgo identificado", solution: "Control propuesto", owner: "Responsable", dueDate: "2027-01-25" }] } };
  saved = apply(saved, { type: "report", item: report }, actor);
  assert.deepEqual(saved.reports.find((r) => r.id === report.id).reportData, report.reportData);
  const team = domain.technicalReportTeam(saved, report.from, report.to);
  assert.ok(team.length >= 2);
  const captured = saved.reports.find(r => r.id === report.id);
  assert.deepEqual(captured.contributors.map(c => c.facilitatorId).sort(), team.map(p => p.facilitatorId).sort());
  let contributions = saved;
  for (const person of team) {
    const submit = {type:"contribution", id:report.id, facilitatorId:person.facilitatorId, text:"Aporte individual de " + person.personName, submitted:true};
    assert.throws(() => apply(contributions, submit, actor), /propio aporte/);
    assert.throws(() => apply(contributions, {type:"approve_report",id:report.id}, actor), /aportes/);
    contributions = apply(contributions, submit, {id:person.userId || crypto.randomUUID(), name:person.personName, facilitatorId:person.facilitatorId, role:"facilitador_externo"});
  }
  const approved = apply(contributions,{type:"approve_report",id:report.id},actor);
  const submittedCut = contributions.reports.find(r => r.id === report.id);
  assert.throws(() => apply(contributions, {type:"report", item:{...submittedCut, to:"2027-02-28"}}, actor), /corte tiene aportes/);
  assert.equal(apply(contributions, {type:"report", item:{...submittedCut, title:"Título corregido"}}, actor).reports.find(r => r.id === report.id).contributors[0].submitted, true);
  const sealed = approved.reports.find(r => r.id === report.id);
  const reportSections = load("supabase/functions/_shared/technicalReportSections.ts");
  assert.deepEqual(reportSections.technicalReportSections({...approved,activities:[],issues:[],executions:[]},sealed), sealed.approvedSnapshot.sections);
  assert.ok(sealed.approvedSnapshot.sections.some(s => s.heading === "Aportes del equipo" && s.table.rows.length === team.length));
  const liveAssignment = saved.assignments.find(a => a.status !== "cancelled");
  const nightVisit = {...liveAssignment, start:"2027-02-01T04:00:00Z", end:"2027-02-01T04:30:00Z"};
  const monthEnd = {...saved, assignments:[nightVisit], executions:[]};
  assert.equal(domain.technicalReportTeam(monthEnd,"2027-01-01","2027-01-31").length,1,"A January 31 visit in Colombia belongs to January even when stored as February 1 UTC");
  assert.equal(domain.technicalReportTeam(monthEnd,"2027-02-01","2027-02-28").length,0);
  const documentedVisit = {...weekly, assignmentId:liveAssignment.id, activityId:liveAssignment.activityId, executionId:null, status:"submitted"};
  const weeklyData = {...saved, documents:[...saved.documents.filter(d => d.id !== weekly.id), documentedVisit]};
  assert.throws(() => apply(weeklyData, {type:"assignment", item:{...liveAssignment, start:"2027-01-20T08:00:00-05:00", end:"2027-01-20T09:00:00-05:00"}}, actor), /reporte semanal presentado/);
  const recordModel = load("supabase/functions/_shared/technicalRecordData.ts");
  for (const invalid of ["2027-02-29", "2027-04-31", "2027-13-01"]) {
    assert.throws(() => recordModel.validateTechnicalRecordData("visit_record", {date:invalid}), /Fecha del servicio/);
    assert.throws(() => recordModel.validateTechnicalRecordData("weekly_report", {}, {work:[{date:invalid}]}), /Fecha/);
  }
  recordModel.validateTechnicalRecordData("visit_record", {date:"2028-02-29"});
  const unassigned = saved.activities.find(a => !saved.assignments.some(v => v.activityId === a.id && v.facilitatorId === liveAssignment.facilitatorId));
  assert.ok(unassigned);
  const consultant = {id:liveAssignment.userId || crypto.randomUUID(), facilitatorId:liveAssignment.facilitatorId, name:liveAssignment.personName, role:"facilitador_externo"};
  assert.throws(() => apply(saved,{type:"document",item:{...record,id:crypto.randomUUID(),assignmentId:liveAssignment.id,activityId:liveAssignment.activityId,executionId:null,recordRows:{services:[{activityId:unassigned.id,description:"Actividad de otro equipo"}]}}},consultant), /no pertenece/);
  const value = 31237;
  const withoutLimits = {...saved, orders:saved.orders.map(o => ({...o,paymentCeiling:null})), periods:saved.periods.map(p => ({...p,approved:false}))};
  const pact = apply(withoutLimits,{type:"assignment",item:{...liveAssignment,hourlyPay:value}},actor);
  assert.equal(pact.assignments.find(a => a.id === liveAssignment.id).hourlyPay,value);
  assert.deepEqual(pact.orders,withoutLimits.orders);
  const replace = {type:"planning_batch",steps:[
    {type:"assignment",item:{...liveAssignment,status:"cancelled",reason:"Cambio de consultor"}},
    {type:"assignment",item:{...liveAssignment,id:crypto.randomUUID(),hours:9999}}
  ]};
  const before = JSON.stringify(saved);
  assert.throws(() => apply(saved,replace,actor),/horas/);
  assert.equal(JSON.stringify(saved),before);
  const shared = {...saved, projectData:{...saved.projectData,quotationPricing:{base:1234567,ivaPct:19}},
    periods:saved.periods.map(p => ({...p,notes:"GPS-FOR-009 (Base antes IVA: $12.000.000, Máx/h: $30.000)."}))};
  const projected = domain.projectTechnicalWorkspace(shared,coordinator);
  assert.equal(projected.projectData.quotationPricing,undefined);
  assert.ok(projected.periods.every(p => !p.notes.includes("12.000.000")));
  const cash = domain.technicalMonthlyBalance({...saved,periods:[{month:"2027-01",approved:true,authorizedAmount:100}],finance:[
    {type:"expense",month:"2027-01",status:"paid",amount:120},{type:"additional_resource",month:"2027-02",status:"paid",amount:30},
    {type:"client_invoice",month:"2027-02",status:"paid",amount:300},{type:"expense",month:"2027-02",status:"cancelled",amount:50}]});
  assert.deepEqual(cash.map(r => r.cumulative),[-20,10]);
  assert.equal(cash[1].collected,300);
  assert.equal(cash[1].operatingResult,null);
  const net = domain.technicalMonthlyBalance({...saved,periods:[],executions:[],finance:[
    {month:"2027-01",type:"client_invoice",status:"pending",amount:1190,netAmount:1000},
    {month:"2027-01",type:"expense",status:"paid",amount:595,netAmount:500},
    {month:"2027-01",type:"consultant_payment",status:"paid",amount:200}]});
  assert.equal(net[0].operatingResult,500,"Settling a consultant payment does not double-count the recognized hours");

  const assignedActivity = saved.activities.find(a => a.id === liveAssignment.activityId);
  const acceptedExecution = saved.executions.find(e => e.review === "approved");
  const acceptedAssignment = saved.assignments.find(a => a.id === acceptedExecution.assignmentId);
  const acceptedActivity = saved.activities.find(a => a.id === acceptedAssignment.activityId);
  assert.throws(() => apply(saved, {type:"activity", item:{...acceptedActivity, month:"2027-02"}}, actor), /Conserva su mes y orden/);
  assert.throws(() => apply(saved, {type:"activity", item:{...acceptedActivity, orderId:null}}, actor), /Conserva su mes y orden/);
  assert.throws(() => apply(saved, {type:"assignment", item:{...acceptedAssignment, activityId:unassigned.id}}, actor), /Conserva su actividad/);
  const reviewedPlan = apply(saved, {type:"review_activity",id:assignedActivity.id,percentage:100,notes:"Entregable comprobado"}, actor);
  const revisedPlan = apply(reviewedPlan, {type:"activity",item:{...reviewedPlan.activities.find(a => a.id === assignedActivity.id),deliverables:"Nuevo entregable agregado al alcance"}}, actor);
  assert.equal(revisedPlan.activities.find(a => a.id === assignedActivity.id).verifiedProgress,null);
  assert.equal(reviewedPlan.activities.find(a => a.id === assignedActivity.id).verifiedProgress,100);
  const creditorA = {...liveAssignment,id:crypto.randomUUID(),facilitatorId:crypto.randomUUID(),hourlyPay:100};
  const creditorB = {...liveAssignment,id:crypto.randomUUID(),facilitatorId:crypto.randomUUID(),hourlyPay:100};
  const accounting = {...saved, assignments:[creditorA,creditorB],executions:[
    {...acceptedExecution,assignmentId:creditorA.id,recognizedHours:2},
    {...acceptedExecution,id:crypto.randomUUID(),assignmentId:creditorB.id,recognizedHours:3}],finance:[
    {id:crypto.randomUUID(),type:"consultant_payment",status:"paid",assignmentId:creditorA.id,amount:500}]};
  assert.equal(domain.technicalSummary(accounting).consultantPendingPay,300,"Overpaying one consultant does not settle another consultant's recognized work");
  const samePerson = {...accounting,assignments:[{...creditorA,hours:2},{...creditorB,hours:3,facilitatorId:creditorA.facilitatorId}]};
  const [balance] = domain.technicalConsultantEconomics(samePerson);
  assert.equal(balance.paidAmount,500);
  assert.equal(balance.pendingRecognizedPay,300,"A payment on one assignment cannot settle another assignment of the same person");
  assert.equal(balance.pendingPlannedPay,300);
  assert.equal(balance.paidAboveRecognized,300);
  assert.equal(domain.technicalSummary(samePerson).paidAboveRecognized,300);
  assert.equal(domain.technicalSummary(samePerson).consultantPendingPay,300);
  const installment = {...samePerson.finance[0],id:crypto.randomUUID(),assignmentId:creditorB.id,amount:80};
  assert.equal(domain.technicalSummary({...samePerson,finance:[...samePerson.finance,installment,
    {...installment,id:crypto.randomUUID(),amount:30},{...installment,id:crypto.randomUUID(),status:"cancelled"}]}).consultantPendingPay,190);
  const legacyPayment = {...accounting.finance[0],id:crypto.randomUUID(),assignmentId:null,amount:400};
  const historicalPayments = {...accounting,finance:[...accounting.finance,legacyPayment]};
  assert.equal(domain.technicalSummary(historicalPayments).consultantPendingPay,300);
  assert.equal(domain.technicalSummary(historicalPayments).unallocatedConsultantPayments,400);
  assert.ok(domain.technicalAlerts(historicalPayments).some(a => a.id === "payments-unallocated"));
  assert.throws(() => apply(saved,{type:"finance",item:{...legacyPayment,reference:"Pago sin vínculo",date:"2027-01-20",month:"2027-01",notes:"Transferencia"}},actor),/Relaciona el pago/);
  const linkedPayment = {...legacyPayment,id:crypto.randomUUID(),assignmentId:liveAssignment.id,reference:"Transferencia del consultor",date:"2027-01-20",month:"2027-01",notes:"Pago registrado"};
  const paidVisit = {...saved,finance:[linkedPayment]};
  assert.throws(() => apply(paidVisit,{type:"assignment",item:{...liveAssignment,facilitatorId:crypto.randomUUID()}},actor),/pagos vinculados/);
  assert.throws(() => apply(paidVisit,{type:"assignment",item:{...liveAssignment,activityId:unassigned.id}},actor),/pagos vinculados/);
  const stoppedVisit = apply(paidVisit,{type:"assignment",item:{...liveAssignment,status:"cancelled",reason:"Continuar con otro consultor"}},actor);
  assert.equal(stoppedVisit.finance[0].assignmentId,liveAssignment.id);
  assert.equal(stoppedVisit.assignments.find(a => a.id === liveAssignment.id).facilitatorId,liveAssignment.facilitatorId);
  const orderMismatch = {...linkedPayment,orderId:crypto.randomUUID()};
  assert.throws(() => apply(saved,{type:"finance",item:orderMismatch},actor),/coincidir con la orden/);
  const evidenceRequired = {...saved,activities:saved.activities.map(a => a.id === assignedActivity.id ? {...a,requireApprovedDeliverable:true} : a)};
  const delivery = { ...saved.executions[0],id:crypto.randomUUID(),assignmentId:liveAssignment.id, review:"pending",recognizedHours:null,reviewerId:null };
  const pending = {...evidenceRequired,executions:[...saved.executions,delivery]};
  const decision = {type:"review_execution",id:delivery.id,approved:true,recognizedHours:1,notes:"Entrega revisada"};
  assert.throws(() => apply(pending,decision,actor),/entregable/);
  const supporting = {...record,id:crypto.randomUUID(),type:"deliverable",status:"approved",assignmentId:liveAssignment.id,activityId:liveAssignment.activityId,executionId:delivery.id,reviewerId:actor.id,attachments:[{name:"Resultado",url:"https://example.test/resultado"}]};
  assert.equal(apply({...pending,documents:[...pending.documents,supporting]},decision,actor).executions.at(-1).recognizedHours,1);
  const originalDocument = globalThis.document, originalURL = globalThis.URL;
  let blob;
  globalThis.document = { createElement: () => ({ click() {} }) };
  globalThis.URL = { createObjectURL(value) { blob = value; return "blob:project-data-check"; }, revokeObjectURL() {} };
  try {
    exporter.exportTechnicalFinancialControlGps009(saved);
    assert.ok((await blob.text()).includes("24.000.000"), "Financial export reads the saved project control");
    for (const format of ["html", "xlsx", "docx"]) {
      exporter.exportTechnicalReport(saved, report, format);
      const bytes = new Uint8Array(await blob.arrayBuffer());
      const text = new TextDecoder().decode(bytes);
      assert.ok(text.includes("Optimización registrada"));
      assert.ok(text.includes("Conclusión registrada"));
      assert.ok(text.includes("Riesgo identificado"));
    }
  } finally { globalThis.document = originalDocument; globalThis.URL = originalURL; }
  console.log("Project data passed: canonical financial control, previous information and offer; no parallel documents; permissions, reload, conflicts, structured service data and exports.");
};
