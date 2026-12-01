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
      VALUES($1,$1,$2,$3,$4,$5,$6,$7,0,$7,$8::jsonb) RETURNING *`,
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
  await insert(candidates.find((e) => e.event_id === ordinary));
  assert.equal((await items()).length, 0);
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
