const assert = require("node:assert/strict");

// Runs only inside check-technical-db's disposable PostgreSQL instance.
module.exports = async function checkFacilitatorCalendar(
  db,
  { session, admin, worker, person, data, event },
) {
  const uuid = () => crypto.randomUUID(),
    project = uuid(),
    visit = uuid(),
    activity = uuid(),
    first = uuid(),
    second = uuid();
  const dates = (
    await db.query(
      "SELECT to_char(now() AT TIME ZONE 'America/Bogota','YYYY-MM') AS period,to_char(now() AT TIME ZONE 'America/Bogota','YYYY-MM-DD') AS today,to_char((now() AT TIME ZONE 'America/Bogota')+interval '1 day','YYYY-MM-DD') AS tomorrow",
    )
  ).rows[0];
  const { period, today, tomorrow } = dates;
  const payload = structuredClone(data);
  payload.core = {
    ...payload.core,
    id: project,
    startDate: period + "-01",
    endDate: today,
  };
  payload.activities = [
    { ...payload.activities[0], id: activity, month: period },
  ];
  payload.assignments = [
    {
      ...payload.assignments[0],
      id: visit,
      activityId: activity,
      start: today + "T13:00:00Z",
      end: today + "T15:00:00Z",
      status: "cancelled",
      reason: "Test cancellation after accepted work",
      hourlyPay: 125,
    },
  ];
  payload.executions = [
    {
      id: first,
      assignmentId: visit,
      date: today,
      actualHours: 0.5,
      recognizedHours: 0.5,
      review: "approved",
    },
    {
      id: second,
      assignmentId: visit,
      date: today,
      actualHours: 0.75,
      recognizedHours: 0.75,
      review: "approved",
    },
    {
      id: uuid(),
      assignmentId: visit,
      date: today,
      actualHours: 0.5,
      recognizedHours: null,
      review: "pending",
    },
  ];
  await session(admin, "service_role");
  await db.query(
    "SELECT public.commit_technical_workspace($1,0,$2,$3::jsonb,'[]'::jsonb,$4::jsonb)",
    [
      project,
      admin,
      JSON.stringify(payload),
      JSON.stringify([
        {
          ...event,
          id: visit,
          activity_id: activity,
          start_time: payload.assignments[0].start,
          end_time: payload.assignments[0].end,
          status: "cancelled",
          reason: payload.assignments[0].reason,
        },
      ]),
    ],
  );
  const ordinary = uuid(),
    unassigned = uuid(),
    coworkerOnly = uuid(),
    future = uuid();
  for (const [id, owner, coWorkers, date] of [
    [ordinary, worker, [], today],
    [unassigned, null, [], today],
    [coworkerOnly, null, [worker], today],
    [future, worker, [], tomorrow],
  ]) {
    await db.query(
      "INSERT INTO public.calendar_events(id,title,category,start_time,end_time,assigned_worker_id,co_workers,status) VALUES($1,'Isolated ordinary visit','ludica_arl',$2,$3,$4,$5,'completed')",
      [id, date + "T13:00:00Z", date + "T13:30:00Z", owner, coWorkers],
    );
  }
  await session(worker, "authenticated");
  const items = async () =>
    (
      await db.query("SELECT public.get_my_calendar_work_items($1) AS items", [
        period,
      ])
    ).rows[0].items;
  await assert.rejects(db.query("SELECT public.technical_review_settings()"), /denegado/);
  await session(admin, "authenticated");
  await db.query("SELECT public.technical_review_settings($1::jsonb)", [JSON.stringify({ billing: admin })]);
  const reviewBilling = async (approve, expected = null) => (await db.query(
    "SELECT public.technical_billing_review($1,$2,$3,$4,$5) AS result",
    [project, first, approve, "Acta validada para cobro", expected],
  )).rows[0].result;
  assert.equal((await reviewBilling(false)).fingerprint, null, "An approved support is required for billing");
  await session(worker, "authenticated");
  assert.equal((await items()).length, 1, "Only ordinary work is billable before technical approval");
  await assert.rejects(reviewBilling(true), /denegado/);
  await session(admin, "authenticated");
  const reviewedDocument = { id: uuid(), assignmentId: visit, authorId: worker, status: "approved", title: "Test field report",
    attachments: [{ name: "support.pdf", url: "storage://auditoria-operaciones/test" }] };
  await db.query("UPDATE public.technical_workspaces SET payload=jsonb_set(payload,'{documents}',$2::jsonb) WHERE id=$1", [
    project, JSON.stringify([reviewedDocument]),
  ]);
  const reviewBefore = await reviewBilling(false);
  assert.ok(reviewBefore.fingerprint);
  await assert.rejects(reviewBilling(true, "stale-checksum"), /cambiaron/);
  assert.ok((await reviewBilling(true, reviewBefore.fingerprint)).approvedAt);
  await session(worker, "authenticated");
  assert.deepEqual((await items()).filter(row => row.technical_execution_id).map(row => row.technical_execution_id), [first]);
  await session(admin, "authenticated");
  await db.query("UPDATE public.technical_workspaces SET payload=jsonb_set(payload,'{documents}',$2::jsonb) WHERE id=$1", [
    project, JSON.stringify([{ ...reviewedDocument, attachments: [{ name: "changed.pdf", url: "storage://auditoria-operaciones/other" }] }]),
  ]);
  assert.equal((await reviewBilling(false)).approvedAt, null, "A changed support invalidates the prior billing review");
  await db.query("SELECT public.technical_review_settings('{}'::jsonb)");
  await session(worker, "authenticated");
  let candidates = await items();

  await db.exec("BEGIN");
  try {
    const reminder = async (action, eventId, workspace, execution, recipient, revision = 0) =>
      (await db.query("SELECT public.billing_reminder($1,$2,$3,$4,$5,NULL,$6) AS result",
        [action,eventId,workspace,execution,recipient,revision])).rows[0].result;
    const cycle = async id => (await db.query("SELECT public.deliver_billing_reminders($1) AS count",[id])).rows[0].count;
    const notices = async () => (await db.query("SELECT count(*)::int AS count FROM public.notificaciones_facilitador WHERE user_id=$1 AND titulo='Trabajo disponible para cobro'",[worker])).rows[0].count;
    await db.exec("SAVEPOINT billing_reminder_test");
    await assert.rejects(reminder("list",ordinary,null,null,null),/coordinación de Lúdica/);
    await db.exec("ROLLBACK TO SAVEPOINT billing_reminder_test");
    await session(admin,"authenticated");
    assert.equal((await reminder("list",ordinary,null,null,null)).people[0].ready,false);
    await db.query("INSERT INTO public.validaciones_seguridad_social VALUES($1,$2,true,false,'storage://test/reminder.pdf')",[person,period]);
    const lead = (await reminder("list",ordinary,null,null,null)).people[0];
    assert.equal(lead.id,person);
    assert.equal(lead.ready,true);
    const technical = (await reminder("list",null,project,first,null)).people[0];
    assert.equal(technical.ready,true);
    assert.equal((await reminder("list",null,project,payload.executions[2].id,null)).people[0].ready,false);
    assert.equal((await reminder("list",future,null,null,null)).people[0].ready,false);

    const initial = await notices();
    assert.equal((await reminder("send",ordinary,null,null,person)).people[0].state,"sent");
    assert.equal(await notices(),initial+1);
    await db.exec("SAVEPOINT duplicate_billing_reminder");
    await assert.rejects(reminder("send",ordinary,null,null,person),/cambió/);
    await db.exec("ROLLBACK TO SAVEPOINT duplicate_billing_reminder");

    const due = uuid(), delayed = uuid();
    await db.query(
      `INSERT INTO public.billing_reminders(id,event_id,execution_id,person_id,worker_id,period,notify_at,state,revision)
      VALUES($1,$3,$4,$6,$7,$8,now()-interval '1 min','pending',1),
            ($2,$3,$5,$6,$7,$8,now()+interval '1 day','pending',1)`,
      [due,delayed,visit,first,second,person,worker,period],
    );
    await db.exec("SAVEPOINT changed_execution");
    await db.query("UPDATE public.technical_workspaces SET payload=jsonb_set(payload,'{executions,0,recognizedHours}','0'::jsonb) WHERE id=$1",[project]);
    const states=async()=> (await db.query("SELECT state FROM public.billing_reminders WHERE id IN ($1,$2) ORDER BY notify_at",[due,delayed])).rows.map(r=>r.state);
    assert.deepEqual(await states(),["unavailable","pending"]);
    await db.exec("ROLLBACK TO SAVEPOINT changed_execution");
    const shift="UPDATE public.calendar_events SET start_time=start_time+interval '1 min',end_time=end_time+interval '1 min' WHERE id=$1";
    await assert.rejects(db.query(shift,[visit]),/horario/);
    await db.exec("ROLLBACK TO SAVEPOINT changed_execution");
    assert.deepEqual(await states(),["pending","pending"]);
    const scheduled=async()=> {
      await db.query(`INSERT INTO public.billing_reminders(event_id,person_id,worker_id,period,notify_at,state,revision)
        VALUES($1,$2,$3,$4,now()+interval '1 day','pending',1)`,[coworkerOnly,person,worker,period]);
    };
    const noticeState=async()=> (await db.query("SELECT state FROM public.billing_reminders WHERE event_id=$1",[coworkerOnly])).rows[0].state;
    await scheduled();
    await db.query(shift,[coworkerOnly]);
    assert.equal(await noticeState(),"unavailable");
    await db.exec("ROLLBACK TO SAVEPOINT changed_execution");
    await scheduled();
    await db.query("UPDATE public.calendar_events SET co_workers='{}' WHERE id=$1",[coworkerOnly]);
    assert.equal(await noticeState(),"unavailable");
    await db.exec("ROLLBACK TO SAVEPOINT changed_execution");
    await session(null,"anon");
    assert.equal(await cycle(due),1, "The scheduled check works without a signed-in user");
    assert.equal(await cycle(due),0);
    assert.equal(await cycle(delayed),0);
    assert.equal(await notices(),initial+2);
    await db.query("UPDATE public.billing_reminders SET notify_at=now()-interval '1 min' WHERE id=$1",[delayed]);
    await db.query("DELETE FROM public.validaciones_seguridad_social WHERE facilitador_id=$1 AND soporte_pago_url='storage://test/reminder.pdf'",[person]);
    assert.equal(await cycle(delayed),0);
    assert.equal((await db.query("SELECT state FROM public.billing_reminders WHERE id=$1",[delayed])).rows[0].state,"unavailable");
    assert.equal(await notices(),initial+2);
    assert.equal((await db.query("SELECT has_function_privilege('authenticated','public.billable_work_internal(text,uuid,text)','execute') AS accessible")).rows[0].accessible,false);
    console.log("Billing reminders passed: line scope, own eligible work, immediate delivery, due time, replay and eligibility recheck.");
  } finally {
    await db.exec("ROLLBACK");
    await session(worker,"authenticated");
  }
  assert.equal(
    candidates.length,
    3,
    "Only own completed/accepted work, not co-worker-only, future or unassigned events",
  );
  const earned = candidates.filter((e) => e.technical_execution_id);
  assert.equal(
    earned.length,
    2,
    "Each approved partial execution is a distinct payable unit after cancellation",
  );
  assert.deepEqual(
    new Set(earned.map((e) => e.technical_execution_id)),
    new Set([first, second]),
  );
  assert.equal(
    earned.reduce((n, e) => n + e.horas, 0),
    1.25,
  );
  assert.ok(earned.every((e) => e.tarifa_hora === 125 && e.hora_inicio === ""));
  assert.equal(
    candidates.find((e) => e.event_id === ordinary).horas,
    0.5,
    "No minimum one-hour inflation",
  );
  assert.equal(
    candidates.find((e) => e.event_id === ordinary).tarifa_hora,
    null,
    "Ordinary visit rate must be explicitly declared",
  );
  const roster = (
    await db.query("SELECT public.get_mobile_calendar_users() AS people")
  ).rows[0].people;
  assert.equal(roster.length, 1);
  assert.equal(roster[0].id, worker);
  assert.equal(roster[0].facilitador_id, person);
  const insert = async (item, overrides = {}) => {
    const id = uuid(),
      hours = item.horas,
      rate = overrides.rate ?? item.tarifa_hora ?? 90;
    return db.query(
      `INSERT INTO public.cuentas_cobro_facilitadores(id,numero_consecutivo,facilitador_id,assigned_worker_id,periodo_mes_anio,estado,total_horas,total_honorarios,total_viaticos,total_liquidado,detalles_actividades)
      VALUES($1,$1,$2,$3,$4,$5,$6,$7,$9,$7::numeric+$9::numeric,$8::jsonb) RETURNING *`,
      [
        id,
        worker,
        worker,
        period,
        overrides.status ?? "RADICADA",
        hours,
        hours * rate,
        JSON.stringify([
          { ...item, tarifa_hora: rate, subtotal: hours * rate },
        ]),
        overrides.travel ?? 0,
      ],
    );
  };
  await assert.rejects(insert(earned[0], { rate: 999 }), /tarifa pactada/);
  await assert.rejects(
    insert(earned[0], { status: "APROBADA" }),
    /Operaciones/,
  );
  await assert.rejects(insert({ ...earned[0], horas: 2 }), /horas y tarifa/);
  const saved = (await insert({ ...earned[0], titulo: "Forged title" }))
    .rows[0];
  assert.equal(
    saved.detalles_actividades[0].titulo,
    "Test task",
    "Server retains the actual calendar description",
  );
  await assert.rejects(
    db.query("DELETE FROM public.cuentas_cobro_facilitadores WHERE id=$1", [
      saved.id,
    ]),
    /presentada|historial/,
    "Deleting a submitted claim must never free the same work for another payment",
  );
  assert.equal(
    saved.facilitador_id,
    person,
    "Normalize Auth UUID to business/PILA UUID",
  );
  await assert.rejects(insert(earned[0]), /disponible|otra cuenta/);
  assert.equal(
    (await items()).filter((e) => e.technical_execution_id).length,
    1,
    "The remaining partial execution stays payable",
  );
  for (const legacyIdentity of [person, worker]) {
    const legacyId = uuid();
    await session(admin, "service_role");
    await db.query(
      "INSERT INTO public.cuentas_cobro_facilitadores(id,numero_consecutivo,facilitador_id,periodo_mes_anio,estado,detalles_actividades) VALUES($1,$1,$2,'1900-01','PAGADA',$3::jsonb)",
      [
        legacyId,
        legacyIdentity,
        JSON.stringify([{ event_id: visit, horas: 1.25 }]),
      ],
    );
    await session(worker, "authenticated");
    assert.equal(
      (await items()).filter((e) => e.technical_execution_id).length,
      0,
      "A historical claim with no execution IDs blocks recharging the visit, across periods and legacy identities",
    );
    await assert.rejects(insert(earned[1]), /disponible|otra cuenta/);
    await session(admin, "service_role");
    await db.query(
      "DELETE FROM public.cuentas_cobro_facilitadores WHERE id=$1",
      [legacyId],
    );
    await session(worker, "authenticated");
  }
  await session(admin, "authenticated");
  await assert.rejects(
    db.query(
      "UPDATE public.cuentas_cobro_facilitadores SET estado='PAGADA' WHERE id=$1",
      [saved.id],
    ),
    /Aprueba/,
  );
  await db.query(
    "UPDATE public.cuentas_cobro_facilitadores SET estado='APROBADA' WHERE id=$1",
    [saved.id],
  );
  const scanClaim = async () => (await db.query("SELECT public.claim_billing_scan() AS result")).rows[0].result;
  const scanStatus = async () => (await db.query("SELECT public.billing_scan_status($1) AS result",[saved.id])).rows[0].result;
  assert.deepEqual(await scanStatus(), []);
  const scanPdf = `storage://documentos-firmados/${worker}/cuentas_cobro/fake/claim.pdf`;
  const scanPhoto = `storage://documentos-firmados/${worker}/cuentas_cobro/fake/photo.png`;
  await db.query("UPDATE public.cuentas_cobro_facilitadores SET estado='RADICADA',soporte_cuenta_cobro_url=$2,archivos_adjuntos=$3::jsonb WHERE id=$1", [
    saved.id, scanPdf, JSON.stringify([{ url: scanPdf, nombre: "Duplicado" }, { url: scanPhoto, nombre: "Foto" }, { url: "not-scanned", tipo: "FIRMA_MANUSCRITA" }]),
  ]);
  assert.equal((await scanStatus()).length, 2);
  const scanJob = await scanClaim();
  assert.equal(scanJob.state, "processing");
  const completed = (await db.query("SELECT public.finish_billing_scan($1,$2,$3,$4::jsonb,NULL,false) AS result", [
    saved.id, scanJob.file_key, scanJob.lease, JSON.stringify({ legibility: { status: "check" } }),
  ])).rows[0].result;
  assert.equal(completed, true);
  await session(worker, "authenticated");
  assert.ok((await scanStatus()).some(file => file.state === "complete"));
  await session(admin, "authenticated");
  await db.query("UPDATE public.cuentas_cobro_facilitadores SET estado='APROBADA' WHERE id=$1", [saved.id]);
  const acknowledgment = async (accept = false, version = null) =>
    (await db.query("SELECT public.billing_acknowledgment($1,$2,$3) AS status", [saved.id, accept, version])).rows[0].status;
  const forOperations = await acknowledgment();
  assert.equal(forOperations.mayAccept, false);
  await assert.rejects(acknowledgment(true, forOperations.version), /Solo el titular/);
  await session(worker, "authenticated");
  const beforeAcceptance = await acknowledgment();
  assert.equal(beforeAcceptance.mayAccept, true);
  assert.equal(beforeAcceptance.acceptedAt, null);
  await assert.rejects(acknowledgment(true, "old version"), /cambió/);
  const acceptedClaim = await acknowledgment(true, beforeAcceptance.version);
  assert.ok(acceptedClaim.acceptedAt);
  assert.equal((await acknowledgment(true, beforeAcceptance.version)).acceptedAt, acceptedClaim.acceptedAt);
  const archiveState = async () => (await db.query("SELECT public.billing_archive_status($1,$2) AS state",
    [saved.id, acceptedClaim.version])).rows[0].state;
  assert.equal((await archiveState()).state, "queued");
  await session(admin, "service_role");
  const job = (await db.query("SELECT public.claim_billing_archive() AS job")).rows[0].job;
  assert.equal(job.claim_id, saved.id);
  assert.equal((await db.query("SELECT public.claim_billing_archive() AS job")).rows[0].job, null);
  assert.equal((await db.query("SELECT public.finish_billing_archive($1,$2,$3,'archived') AS saved",
    [saved.id, acceptedClaim.version, uuid()])).rows[0].saved, false);
  assert.equal((await db.query("SELECT public.finish_billing_archive($1,$2,$3,'archived') AS saved",
    [saved.id, acceptedClaim.version, job.lease_id])).rows[0].saved, true);
  await session(worker, "authenticated");
  assert.equal((await archiveState()).state, "archived");
  await session(admin, "authenticated");
  await db.query(
    "UPDATE public.cuentas_cobro_facilitadores SET estado='PAGADA' WHERE id=$1",
    [saved.id],
  );
  assert.equal((await acknowledgment()).acceptedAt, acceptedClaim.acceptedAt);
  await assert.rejects(
    db.query(
      "UPDATE public.cuentas_cobro_facilitadores SET estado='RECHAZADA' WHERE id=$1",
      [saved.id],
    ),
    /pagada/,
  );
  await assert.rejects(
    db.query(
      "UPDATE public.cuentas_cobro_facilitadores SET total_liquidado=0 WHERE id=$1",
      [saved.id],
    ),
    /pagada/,
  );
  await assert.rejects(
    db.query("DELETE FROM public.cuentas_cobro_facilitadores WHERE id=$1", [
      saved.id,
    ]),
    /presentada/,
  );
  await session(worker, "authenticated");
  await insert(earned[1]);
  const ride = {payer:"personal", outbound:12000, return:14500, notes:"Solo para Operaciones"};
  const saveRide = async (id, report, version=0, request=uuid()) =>
    (await db.query("SELECT * FROM public.save_field_visit($1,$2,$3,$4::jsonb)", [id,version,request,JSON.stringify(report)])).rows[0];
  await assert.rejects(saveRide(unassigned,ride),/asignada/);
  await assert.rejects(saveRide(coworkerOnly,ride),/asignada/);
  await assert.rejects(saveRide(ordinary,{...ride,payer:"company"}),/pagado/);
  await assert.rejects(saveRide(ordinary,{...ride,files:["otro/campo/foto.png"]}),/soporte/);
  const request=uuid();
  assert.equal((await saveRide(ordinary,ride,0,request)).revision,1);
  assert.equal((await saveRide(ordinary,ride,0,request)).revision,1);
  await assert.rejects(saveRide(ordinary,ride), /sesión/);
  const withRide=(await items()).find(i=>i.event_id===ordinary);
  assert.equal(withRide.transport_amount,26500);
  assert.equal(withRide.notes,undefined);
  await assert.rejects(insert(candidates.find(e=>e.event_id===ordinary)), /transporte/);
  await assert.rejects(insert(withRide), /transporte/);
  await assert.rejects(insert({...withRide,transport_amount:30000},{travel:30000}), /transporte/);
  const travel = async(action,body={}) => (await db.query('SELECT field_travel($1,$2::jsonb) AS data',[action,JSON.stringify(body)])).rows[0].data;
  const ask = (amount,kind='transport')=>travel('request',{event:ordinary,amount,kind,reason:'Trayecto de prueba'});
  await assert.rejects(insert(withRide,{travel:26500}),/supera/);
  await assert.rejects(travel('designate',{user:worker,enabled:true}), /Gerencia/);
  const base=await ask(20000);
  await assert.rejects(ask(26500),/pendiente/);
  await assert.rejects(travel('approve',{id:base.id,reason:'Autorizado'}),/encargado/);
  await session(admin,'authenticated');
  await assert.rejects(travel('approve',{id:base.id,reason:'Autorizado'}),/encargado/);
  await travel('designate',{user:admin,enabled:true});
  await travel('approve',{id:base.id,reason:'Tope inicial'});
  await assert.rejects(travel('approve',{id:base.id,reason:'Duplicado'}), /cambió/);
  await session(worker,'authenticated');
  await assert.rejects(insert(withRide,{travel:26500}),/supera/);
  const rejected=await ask(29000);
  assert.equal((await items()).find(i=>i.event_id===ordinary).travel_pending,true);
  await assert.rejects(insert(withRide,{travel:26500}),/pendiente/);
  await session(admin,'authenticated');
  await travel('reject',{id:rejected.id,reason:'Falta justificar la diferencia'});
  await session(worker,'authenticated');
  assert.equal((await travel('list')).requests[0].allowed,20000);
  const extra=await ask(26500);
  await session(admin,'authenticated');
  await travel('designate',{user:admin,enabled:false});
  await assert.rejects(travel('approve',{id:extra.id,reason:'Ya no es encargado'}), /encargado/);
  await travel('designate',{user:admin,enabled:true});
  await travel('approve',{id:extra.id,reason:'Diferencia comprobada'});
  assert.equal((await db.query('SELECT * FROM public.notificaciones_facilitador WHERE user_id=$1',[worker])).rows.length,3);
  await session(worker,'authenticated');
  await assert.rejects(insert(withRide,{travel:27000}),/viáticos/);
  assert.equal((await items()).find(i=>i.event_id===ordinary).transport_ceiling,26500);
  await insert(withRide,{travel:26500});
  await assert.rejects(ask(30000),/presentada/);
  await assert.rejects(saveRide(ordinary,ride,1), /presentada/);
  assert.equal((await items()).length, 0);
  {
  const event = coworkerOnly;
  const summary=async(id=event)=>(await db.query("SELECT * FROM public.field_control() WHERE event_id=$1",[id])).rows[0];
  const alerts=async()=>(await db.query("SELECT public.field_alerts() AS data")).rows[0].data;
  await assert.rejects(summary(),/Operaciones/);
  const plan = async (action, data={}) => (await db.query(
    "SELECT public.field_plan($1,$2::jsonb) AS data", [action,JSON.stringify({event,...data})])).rows[0].data;
  const costs = {event,amount:20000,reason:"Trayecto individual"};
  await assert.rejects(plan("list"),/Operaciones/);
  await assert.rejects(travel("request",costs),/asignación/);
  await session(admin,"authenticated");
  const initial = await plan("list");
  const spec = {worker,minutes:24,hourly_rate:100,travel_estimate:18000,instructions:"Organizar el cierre",
    revision:0,version:initial.version};
  await assert.rejects(plan("publish",spec),/PILA/);
  await db.query("INSERT INTO public.validaciones_seguridad_social VALUES($1,$2,true,false,'storage://test/team.pdf')",[person,period]);
  await assert.rejects(plan("publish",{...spec,minutes:31}),/superan/);
  await db.exec("BEGIN");
  try{
    const id=uuid();
    await db.query(`INSERT INTO public.cotizaciones(id,codigo_consecutivo,estado,linea_operativa,requires_financial_review,
      subtotal_honorarios,costo_transporte,propuesta_tecnica_payload)
      VALUES($1,'FIELD-PREVIEW','DESPACHADO','LUDICA_VIVENCIAL',false,39,0,'{"flujo_presupuesto":true,"titulo":"Prueba de campo"}')`,[id]);
    await db.query("SELECT public.record_quotation_acceptance('FIELD-PREVIEW','empresa','Aceptación de prueba')");
    await db.query("UPDATE public.calendar_events SET cotizacion_id=$1 WHERE id=$2",[id,event]);
    await db.query("UPDATE public.facilitadores SET linea_operativa='TECNICA_HIGIENE' WHERE id=$1",[person]);
    const linked=await plan("list");
    assert.equal(linked.budget.fees,39);
    const publish={...spec,travel_estimate:0,version:linked.version,budget:linked.budget};
    await db.exec("SAVEPOINT wrong_line");
    await assert.rejects(plan("publish",publish),/personal de Lúdica/);
    await db.exec("ROLLBACK TO SAVEPOINT wrong_line");
    await db.query("UPDATE public.facilitadores SET linea_operativa='MIXTA' WHERE id=$1",[person]);
    const eligible=await plan("list");
    Object.assign(publish,{version:eligible.version,budget:eligible.budget});
    await db.exec("SAVEPOINT field_authorization");
    await db.query("INSERT INTO public.service_briefs(quote_id,resource,hours) VALUES($1,38,0.5)",[id]);
    await assert.rejects(plan("publish",publish),/planes cambiaron/);
    await db.exec("ROLLBACK TO SAVEPOINT field_authorization");
    await db.query("INSERT INTO public.service_briefs(quote_id,resource,hours) VALUES($1,38,0.5)",[id]);
    const brief=(await plan("list")).budget;
    assert.equal(brief.minutes,30);
    assert.equal(brief.resource,38);
    await db.exec("SAVEPOINT limit_only");
    await assert.rejects(plan("publish",{...publish,minutes:23,hourly_rate:100,budget:brief}),/presupuesto/);
    await db.exec("ROLLBACK TO SAVEPOINT limit_only");
    const exception=await plan("publish",{...publish,minutes:23,hourly_rate:100,budget:brief,confirm_overrun:true});
    assert.equal(exception.budget.current_fee_minutes,2300);
    const saved=await db.query("SELECT public.line_plan_list('LUDICA_VIVENCIAL') plans");
    assert.deepEqual(saved.rows[0].plans.find(p=>p.id===id).field,{minutes:23,fees:38.33,travel:0});
    await db.exec("ROLLBACK TO SAVEPOINT field_authorization");
    await db.exec("SAVEPOINT overrun");
    await assert.rejects(plan("publish",publish),/presupuesto/);
    await db.exec("ROLLBACK TO SAVEPOINT overrun");
    assert.equal((await plan("list")).team[0].revision,0);
    const confirmed=await plan("publish",{...publish,confirm_overrun:true});
    assert.equal(confirmed.budget.current_fee_minutes,2400);
    // Run the same visit as its lead and its support. Export only the isolated fixture on demand.
    await db.exec("SAVEPOINT paired");
    const lead=uuid(),leadPerson=uuid();
    await session(admin,"service_role");
    await db.query("INSERT INTO auth.users(id) VALUES($1)",[lead]);
    await db.query("INSERT INTO public.app_user_access(user_id,role,active) VALUES($1,'facilitador_externo',true)",[lead]);
    await db.query("INSERT INTO public.facilitadores(id,user_id,nombre_completo,activo,linea_operativa,tarifa_hora) VALUES($1,$2,'Equipo de prueba',true,'LUDICA_VIVENCIAL',120)",[leadPerson,lead]);
    await db.query("INSERT INTO public.validaciones_seguridad_social VALUES($1,$2,true,false,'storage://test/primary.pdf')",[leadPerson,period]);
    await db.query("UPDATE public.calendar_events SET assigned_worker_id=$1,facilitador_id=$2 WHERE id=$3",[lead,leadPerson,event]);
    await session(admin,"authenticated");
    const pair=(await plan("list"));
    assert.equal(pair.team.length,2);
    const fixture={event:(await db.query("SELECT to_jsonb(e) AS data FROM public.calendar_events e WHERE id=$1",[event])).rows[0].data,accounts:[]};
    for(const [account,instructions,minutes,rate,travel] of [[lead,"Dirigir el taller",18,120,10501],[worker,"Preparar materiales",12,100,10500]]){
      await session(admin,"authenticated");
      const state=await plan("list");
      const prev=state.team.find(member=>member.worker===account);
      await plan("publish",{worker:account,version:state.version,budget:state.budget,revision:prev.revision,minutes,hourly_rate:rate,travel_estimate:travel,instructions,confirm_overrun:true});
    }
    for(const account of [lead,worker]){
      await session(account,"authenticated");
      const mine=await plan("mine",{events:[event]});
      assert.equal(mine.length,1);
      assert.equal(mine[0].instructions,account===lead?"Dirigir el taller":"Preparar materiales");
      assert.equal(mine[0].travel_estimate,account===lead?10501:10500);
      assert.equal(mine[0].minutes,account===lead?18:12);
      assert.equal(mine[0].hourly_rate,account===lead?120:100);
      assert.equal(mine[0].acknowledged,false);
      const unread = async () => (await db.query("SELECT user_id FROM public.notificaciones_facilitador WHERE field_event_id=$1 AND NOT leida",[event])).rows.map(r=>r.user_id);
      assert.ok((await unread()).includes(account));
      assert.equal((await plan("ack",{revision:mine[0].revision})).acknowledged,true);
      assert.deepEqual(await unread(),account===lead?[worker]:[]);
      assert.equal((await plan("ack",{revision:mine[0].revision})).acknowledged,true);
      assert.deepEqual(await unread(),account===lead?[worker]:[]);
      const bill=(await items()).find(i=>i.event_id===event);
      assert.equal(bill.tarifa_hora,mine[0].hourly_rate);
      assert.equal(bill.horas,mine[0].minutes/60);
      fixture.accounts.push({account,mine,bill});
    }
    if(process.env.SIGGY_FIELD_BRIDGE==="1")require("node:fs").writeFileSync("tmp/verification/field-pair.json",JSON.stringify(fixture));
    await db.exec("ROLLBACK TO SAVEPOINT paired");
    await assert.rejects(plan("publish",{...publish,confirm_overrun:true,minutes:23,revision:1}),/planes cambiaron/);
  }finally{await db.exec("ROLLBACK");}
  await plan("publish",spec);
  await assert.rejects(plan("publish",spec),/desactualizado/);
  assert.deepEqual(await plan("mine",{events:[event]}),[]);
  await session(worker,"authenticated");
  const mine = async () => (await plan("mine",{events:[event]}))[0];
  assert.equal((await mine()).acknowledged,false);
  await plan("ack",{revision:1});
  assert.equal((await mine()).acknowledged,true);
  const solo=(await items()).find(i=>i.event_id===event);
  assert.equal(solo.horas,0.4);
  assert.equal(solo.tarifa_hora,100);
  assert.equal(solo.transport_ceiling,0);
  await assert.rejects(insert(solo,{rate:101}),/tarifa/);
  await assert.rejects(saveRide(event,ride),/plan/);
  const snapshot={start:today+"T13:00:00Z",end:today+"T13:30:00Z",address:"",lat:null,lng:null};
  await assert.rejects(saveRide(event,{...ride,planRevision:1,visit:{...snapshot,lat:10}}),/ruta/);
  await assert.rejects(saveRide(event,{...ride,planRevision:1,feedback:{minutes:"0"}}),/evaluación/);
  await saveRide(event,{...ride,origin:"Punto de prueba",visit:snapshot,planRevision:1,feedback:{worked:"Trabajo en parejas",minutes:"26"}});
  await assert.rejects(travel("request",{...costs,visit:{...snapshot,address:"Otra sede"}}),/ruta/);
  const requested=await travel("request",{...costs,visit:snapshot});
  await session(admin,"authenticated");
  assert.equal((await plan("list")).team[0].feedback.worked,"Trabajo en parejas");
  await assert.rejects(plan("publish",{...spec,revision:1}),/ya está publicado/);
  const unchanged=(await plan("list")).team[0];
  assert.equal(unchanged.report_revision,1);
  await assert.rejects(plan("publish",{...spec,minutes:23,revision:1}),/informe cambió/);
  await assert.rejects(plan("publish",{...spec,minutes:23,revision:1,report_revision:2}),/informe cambió/);
  assert.equal((await plan("list")).team[0].report_revision,1);
  assert.equal(unchanged.reported,true);
  assert.equal(unchanged.acknowledged,true);
  assert.equal(unchanged.revision,1);
  await db.query("BEGIN");
  try{
    await plan("publish",{...spec,minutes:23,revision:1,report_revision:unchanged.report_revision});
    const changed=(await plan("list")).team[0];
    assert.equal(changed.revision,2);
    assert.equal(changed.reported,false);
    assert.equal(changed.acknowledged,false);
    assert.equal(changed.report_revision,null);
  }finally{await db.query("ROLLBACK");}
  assert.ok((await alerts()).some(a=>a.kind==="pending"&&a.version===requested.id));
  assert.equal(Number((await summary()).fees),40);
  assert.equal(Number((await summary(ordinary)).claimed_transport),26500);
  assert.equal(Number((await summary()).over_limit),1);
  assert.equal(Number((await summary()).duplicates),0);
  const secondRider=uuid();
  await db.query("INSERT INTO public.field_visits(event_id,worker_id,revision,request_id,report,transport) VALUES($1,$2,1,$3,$4::jsonb,26500)",
    [event,secondRider,uuid(),JSON.stringify({...ride,origin:" PUNTO  de prueba "})]);
  assert.equal(Number((await summary()).duplicates),2);
  assert.equal((await travel("list",{event})).requests[0].duplicate_trip,true);
  await session(worker,"authenticated");
  assert.equal((await travel("list",{event})).requests[0].duplicate_trip,undefined);
  await session(admin,"authenticated");
  assert.equal(Number((await summary()).spent),53000);
  assert.equal(Number((await summary()).estimate),18000);
  await db.query("DELETE FROM public.field_visits WHERE worker_id=$1",[secondRider]);
  assert.equal((await travel("list",{event})).requests[0].duplicate_trip,false);
  assert.equal((await plan("list",{event:future})).history.minutes,26);
  await travel("approve",{id:requested.id,reason:"Aprobación de prueba"});
  await session(worker,"authenticated");
  await assert.rejects(travel("request",{...costs,amount:26500,increase:6501}),/tope/);
  assert.ok((await alerts()).some(a=>a.kind==="approved"&&a.version===requested.id));
  const pending=await travel("request",{...costs,amount:26500,increase:6500});
  await session(admin,"authenticated");
  for (const lat of [10.4,null]) {
    await db.query("UPDATE public.calendar_events SET latitude=$1 WHERE id=$2",[lat,event]);
    const row=(await plan("list")).team[0];
    assert.equal(row.pending,false);
    assert.equal(row.allowed,0);
    assert.equal(row.invalid,true);
    assert.equal((await summary()).spent,null);
    assert.equal(Number((await summary()).withdrawn),1);
    assert.equal((await alerts()).some(a=>a.event_id===event),false);
  }
  await assert.rejects(travel("approve",{id:pending.id,reason:"Decisión vieja"}),/cambió/);
  assert.equal((await plan("list",{event:future})).history.count,0);
  await session(worker,"authenticated");
  assert.equal(await mine(),undefined);
  assert.equal((await items()).length,0);
  await session(admin,"authenticated");
  const latest=await plan("list");
  await plan("publish",{...spec,revision:latest.team[0].revision,version:latest.version});
  await session(worker,"authenticated");
  await assert.rejects(plan("ack",{revision:1}),/desactualizado/);
  await travel("request",costs);
  await saveRide(event,{payer:"none",outbound:0,return:0,planRevision:3},2);
  await travel("cancel",{id:(await travel("list",{event})).requests.find(r=>r.status==="pending").id});
  const latestItem=(await items()).find(i=>i.event_id===event);
  await assert.rejects(insert({...latestItem,plan_revision:1}),/plan de campo cambió/);
  await assert.rejects(insert({...latestItem,evento_id:ordinary}),/referencias/);
  await assert.rejects(insert(latestItem,{travel:0.001}),/decimales/);
  await insert(latestItem);
  assert.equal((await items()).length,0);
  await session(admin,"authenticated");
  await db.query("DELETE FROM public.validaciones_seguridad_social WHERE facilitador_id=$1 AND soporte_pago_url='storage://test/team.pdf'",[person]);
  await session(worker,"authenticated");
  }
  await assert.rejects(
    db.query(
      "UPDATE public.cuentas_cobro_facilitadores SET estado='APROBADA' WHERE id=$1",
      [saved.id],
    ),
    /Operaciones|pagada/,
  );
  await assert.rejects(
    db.query("SELECT public.get_calendar_facilitator_work_items($1,$2)", [
      period,
      uuid(),
    ]),
    /Solo Operaciones/,
  );
  await assert.rejects(
    db.query("SELECT public.get_my_calendar_work_items('2026-13')"),
    /inválido/,
  );

  // Attach the replaced legacy guards explicitly: the minimal fixture has no
  // unrelated legacy migrations, but production already has these triggers.
  await session(admin, "service_role");
  await db.exec(`CREATE TRIGGER ab_calendar_worker_changes BEFORE INSERT OR UPDATE ON public.calendar_events FOR EACH ROW EXECUTE FUNCTION public.guard_mobile_worker_changes();
    CREATE TRIGGER guard_calendar_facilitator_compliance BEFORE INSERT OR UPDATE ON public.calendar_events FOR EACH ROW EXECUTE FUNCTION public.guard_calendar_compliance_v2();`);
  await session(worker, "authenticated");
  await assert.rejects(
    db.query(
      "UPDATE public.calendar_events SET location_address='Unauthorized change' WHERE id=$1",
      [ordinary],
    ),
    /Coordinación/,
  );
  await assert.rejects(
    db.query(
      "UPDATE public.calendar_events SET status='cancelled' WHERE id=$1",
      [ordinary],
    ),
    /Coordinación/,
  );
  await session(admin, "authenticated");
  await assert.rejects(
    db.query(
      "UPDATE public.calendar_events SET status='confirmed',facilitador_id=$2 WHERE id=$1",
      [ordinary, person],
    ),
    /PILA/,
  );
  await db.query(
    "INSERT INTO public.validaciones_seguridad_social VALUES($1,$2,true,false,'storage://test/support.pdf')",
    [person, period],
  );
  await db.query(
    "UPDATE public.calendar_events SET status='confirmed',facilitador_id=$2 WHERE id=$1",
    [ordinary, person],
  );
  await session(worker, "authenticated");
  await db.query(
    "UPDATE public.calendar_events SET status='completed' WHERE id=$1",
    [ordinary],
  );
  await assert.rejects(
    db.query("UPDATE public.calendar_events SET status='pending' WHERE id=$1", [
      unassigned,
    ]),
    /asignadas/,
  );

  await session(admin, "service_role");
  const asset = uuid();
  await db.query(
    "INSERT INTO public.inventario_tecnologico(id,codigo_activo,nombre_dispositivo,tipo_tecnologia,marca_modelo,serial,codigo_qr,estado_operativo) VALUES($1,'ISOLATED-ASSET','Isolated asset','REALIDAD_VIRTUAL','Test model','ISOLATED-SERIAL','ISOLATED-QR','DISPONIBLE')",
    [asset],
  );
  await session(worker, "authenticated");
  const checkout = () =>
    db.query(
      "INSERT INTO public.custodia_dispositivos(dispositivo_id,evento_calendario_id,facilitador_id,assigned_worker_id,facilitador_nombre,empresa_cliente,estado_prestamo,bateria_salida_pct,autorizado_por) VALUES($1,$2,$3,$4,'Tampered name','Tampered company','DESPACHADO',75,'Forged authorization') RETURNING *",
      [asset, ordinary, person, worker],
    );
  // The company is a real event snapshot; populate the fixture as Operations.
  await session(admin, "authenticated");
  await db.query(
    "UPDATE public.calendar_events SET company_name_snapshot='Isolated company' WHERE id=$1",
    [ordinary],
  );
  await session(worker, "authenticated");
  const custody = (await checkout()).rows[0];
  assert.equal(custody.facilitador_nombre, "Isolated consultant");
  assert.equal(custody.empresa_cliente, "Isolated company");
  assert.equal(
    custody.autorizado_por,
    null,
    "A worker cannot fabricate Operations authorization",
  );
  await assert.rejects(checkout(), /reservado|prestado/);
  await assert.rejects(
    db.query(
      "UPDATE public.inventario_tecnologico SET estado_operativo='DISPONIBLE' WHERE id=$1",
      [asset],
    ),
    /batería/,
  );
  await db.query(
    "UPDATE public.inventario_tecnologico SET nivel_bateria_pct=60 WHERE id=$1",
    [asset],
  );
  await assert.rejects(
    db.query(
      "UPDATE public.custodia_dispositivos SET facilitador_nombre='Other person' WHERE id=$1",
      [custody.id],
    ),
    /propio/,
  );
  await db.query(
    "UPDATE public.custodia_dispositivos SET estado_prestamo='RETORNADO',bateria_retorno_pct=55 WHERE id=$1",
    [custody.id],
  );
  const returned = (
    await db.query(
      "SELECT estado_operativo,custodio_actual_id,nivel_bateria_pct FROM public.inventario_tecnologico WHERE id=$1",
      [asset],
    )
  ).rows[0];
  assert.equal(returned.estado_operativo, "DISPONIBLE");
  assert.equal(returned.custodio_actual_id, null);
  assert.equal(Number(returned.nivel_bateria_pct), 55);
  await assert.rejects(
    db.query(
      "UPDATE public.custodia_dispositivos SET estado_prestamo='DESPACHADO' WHERE id=$1",
      [custody.id],
    ),
    /cerrado/,
  );
  await assert.rejects(
    db.query("DELETE FROM public.custodia_dispositivos WHERE id=$1", [
      custody.id,
    ]),
    /historial/,
  );
  const fileAllowed = async (bucket, name, write = false) =>
    (
      await db.query(
        "SELECT public.can_access_calendar_file($1,$2,$3) AS allowed",
        [bucket, name, write],
      )
    ).rows[0].allowed;
  assert.equal(
    await fileAllowed(
      "documentos-firmados",
      `${worker}/cuentas_cobro/file.pdf`,
      true,
    ),
    true,
  );
  assert.equal(
    await fileAllowed("documentos-firmados", `${admin}/cuentas_cobro/file.pdf`),
    false,
  );
  assert.equal(
    await fileAllowed(
      "auditoria-operaciones",
      `${worker}/technical/${project}/file.docx`,
      true,
    ),
    true,
  );
  assert.equal(
    await fileAllowed(
      "auditoria-operaciones",
      `${worker}/technical/${uuid()}/file.docx`,
      true,
    ),
    false,
  );
  assert.equal(
    await fileAllowed(
      "auditoria-operaciones",
      `${admin}/technical/${project}/other.docx`,
    ),
    false,
  );
  await session(admin, "authenticated");
  assert.equal(
    await fileAllowed(
      "auditoria-operaciones",
      `${worker}/technical/${project}/file.docx`,
    ),
    true,
  );
  await session(null, "anon");
  assert.equal(
    await fileAllowed(
      "documentos-firmados",
      `${worker}/cuentas_cobro/file.pdf`,
    ),
    false,
  );
  // Exercise actual policy composition, including a permissive legacy policy.
  // This remains an isolated storage.objects fixture, not the Storage service.
  await db.exec(`ALTER TABLE storage.objects ENABLE ROW LEVEL SECURITY;
    GRANT USAGE ON SCHEMA storage,public,auth TO authenticated,anon;
    GRANT SELECT,INSERT,UPDATE,DELETE ON storage.objects TO authenticated,anon;
    CREATE POLICY isolated_legacy_storage_all ON storage.objects FOR ALL TO authenticated USING(true) WITH CHECK(true);`);
  const ownFile = `${worker}/cuentas_cobro/policy.pdf`,
    otherFile = `${admin}/cuentas_cobro/policy.pdf`,
    technicalFile = `${worker}/technical/${project}/policy.docx`;
  for (const [bucket, name] of [
    ["documentos-firmados", ownFile],
    ["documentos-firmados", otherFile],
    ["auditoria-operaciones", technicalFile],
  ])
    await db.query("INSERT INTO storage.objects VALUES($1,$2)", [bucket, name]);
  await session(worker, "authenticated");
  await db.exec("SET ROLE authenticated");
  assert.equal(
    (await db.query("SELECT * FROM storage.objects")).rows.length,
    2,
    "Restrictive boundary blocks another person's claim despite legacy permissive policies",
  );
  await assert.rejects(
    db.query("INSERT INTO storage.objects VALUES('documentos-firmados',$1)", [
      `${admin}/cuentas_cobro/forged.pdf`,
    ]),
    /row-level security/,
  );
  assert.equal(
    (
      await db.query(
        "UPDATE storage.objects SET name=$1 WHERE name=$2 RETURNING *",
        [technicalFile + ".changed", technicalFile],
      )
    ).rows.length,
    0,
    "A submitted technical file cannot be overwritten",
  );
  assert.equal(
    (
      await db.query("DELETE FROM storage.objects WHERE name=$1 RETURNING *", [
        technicalFile,
      ])
    ).rows.length,
    0,
    "A submitted technical file cannot be deleted",
  );
  await db.exec("RESET ROLE");
  await session(null, "anon");
  await db.exec("SET ROLE anon");
  assert.equal(
    (await db.query("SELECT * FROM storage.objects")).rows.length,
    0,
  );
  await db.exec("RESET ROLE");
  console.log(
    "Facilitator SQL contract passed: identities, partial execution payments, duplicate prevention, frozen rates, future exclusion, permissions, event-period PILA, custody, private file policies and immutable technical attachments.",
  );
};
