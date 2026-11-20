// Optional, isolated PostgreSQL runtime check. Uses no network or application DB.
// Install @electric-sql/pglite under tmp/technical-db-runtime before running.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const {
  PGlite,
} = require("../tmp/technical-db-runtime/node_modules/@electric-sql/pglite");
const uuid = () => crypto.randomUUID();
(async () => {
  const db = new PGlite();
  try {
    // Minimal dependency schema, not a replica of Supabase or its existing RLS.
    await db.exec(`
      CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
      CREATE SCHEMA auth; CREATE SCHEMA storage;
      CREATE TABLE auth.users(id uuid PRIMARY KEY,email text);
      CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT NULLIF(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
      CREATE FUNCTION auth.role() RETURNS text LANGUAGE sql STABLE AS $$ SELECT current_setting('request.jwt.claim.role',true) $$;
      CREATE TABLE public.app_user_access(user_id uuid PRIMARY KEY REFERENCES auth.users,role text,active boolean,display_name text);
      CREATE FUNCTION public.current_app_role() RETURNS text LANGUAGE sql STABLE AS $$ SELECT role FROM public.app_user_access WHERE user_id=auth.uid() AND active $$;
      CREATE TABLE public.facilitadores(id uuid PRIMARY KEY,user_id uuid REFERENCES auth.users,nombre_completo text,activo boolean,linea_operativa text,tarifa_hora numeric);
      CREATE TABLE public.profiles(id uuid PRIMARY KEY,avatar_url text,phone_number text);
      CREATE TABLE public.validaciones_seguridad_social(facilitador_id uuid,periodo_mes_anio text,verificado_por_operaciones boolean,bloqueado_para_servicio boolean,soporte_pago_url text);
      CREATE TABLE storage.objects(bucket_id text,name text);
      CREATE TABLE storage.buckets(id text PRIMARY KEY,public boolean,allowed_mime_types text[]);
      CREATE TYPE public.activity_category AS ENUM('ludica_arl','capacitacion','pausa_activa','reunion_coordinacion');
      CREATE TYPE public.event_status AS ENUM('pending','scheduled','confirmed','in_progress','completed','cancelled');
      CREATE TABLE public.calendar_events(id uuid PRIMARY KEY,title text,description text,category public.activity_category,company_name_snapshot text,location_name text,location_address text,activity_location jsonb,latitude numeric,longitude numeric,start_time timestamptz,end_time timestamptz,facilitador_id uuid,assigned_worker_id uuid,assigned_worker_name text,status public.event_status,is_locked_by_admin boolean,updated_at timestamptz,cancellation_reason text,change_reason text,created_by uuid,updated_by text,co_workers uuid[] DEFAULT '{}',consecutivo_siggy text,CHECK(end_time>start_time));
      CREATE TABLE public.empresas(id uuid PRIMARY KEY,nombre_razon_social text,nit text,contacto_email text);
      CREATE TABLE public.cotizaciones(id uuid PRIMARY KEY,estado text,linea_operativa text,requires_financial_review boolean,codigo_consecutivo text,empresa_id uuid REFERENCES public.empresas,tematica text,nombre_arl text,duracion_horas numeric,activity_location jsonb,propuesta_tecnica_payload jsonb,creado_en timestamptz DEFAULT now());
    `);
    // Use the actual billing table definition, without importing unrelated legacy
    // policies/triggers into this isolated technical contract harness.
    const billingSql = fs.readFileSync(
      "supabase/migrations/20261104000001_cuentas_cobro_facilitadores.sql",
      "utf8",
    );
    await db.exec(
      billingSql.slice(
        billingSql.indexOf(
          "CREATE TABLE IF NOT EXISTS public.cuentas_cobro_facilitadores",
        ),
        billingSql.indexOf("CREATE INDEX"),
      ),
    );
    const inventorySql = fs.readFileSync(
      "supabase/migrations/20261106000001_inventario_tecnologico_custodia.sql",
      "utf8",
    );
    await db.exec(
      inventorySql.slice(
        inventorySql.indexOf(
          "CREATE TABLE IF NOT EXISTS public.inventario_tecnologico",
        ),
        inventorySql.indexOf("-- DATOS SEMILLA:"),
      ),
    );
    const migrations = fs
      .readdirSync("supabase/migrations")
      .filter((name) => /^\d{14}_technical.*\.sql$/.test(name))
      .sort();
    assert.equal(migrations.length, 9);
    for (const name of migrations) {
      await db.exec(
        fs.readFileSync(path.join("supabase/migrations", name), "utf8"),
      );
    }
    const admin = uuid(),
      tech = uuid(),
      worker = uuid(),
      person = uuid(),
      project = uuid(),
      activity = uuid(),
      visit = uuid();
    for (const [id, role] of [
      [admin, "gerencia_general"],
      [tech, "tecnica_higiene"],
      [worker, "facilitador_externo"],
    ]) {
      await db.query("INSERT INTO auth.users(id) VALUES($1)", [id]);
      await db.query(
        "INSERT INTO public.app_user_access(user_id,role,active) VALUES($1,$2,true)",
        [id, role],
      );
    }
    await db.query(
      "INSERT INTO public.facilitadores VALUES($1,$2,'Isolated consultant',true,'TECNICA_HIGIENE',100,'')",
      [person, worker],
    );
    const session = async (id, role) => {
      await db.query(
        "SELECT set_config('request.jwt.claim.sub',$1,false),set_config('request.jwt.claim.role',$2,false)",
        [id, role],
      );
    };
    await session(admin, "service_role");
    const location = {
      source: "map",
      latitude: 10.4,
      longitude: -75.5,
      label: "Isolated test point",
      municipality: "Cartagena",
    };
    const data = {
      schemaVersion: 1,
      core: {
        id: project,
        title: "Isolated project",
        company: "Test only",
        directorId: tech,
        startDate: "2027-01-01",
        endDate: "2027-02-28",
        quoteId: null,
      },
      state: "planning",
      orders: [],
      periods: [],
      activities: [
        {
          id: activity,
          month: "2027-01",
          title: "Test task",
          status: "planned",
        },
      ],
      assignments: [
        {
          id: visit,
          activityId: activity,
          facilitatorId: person,
          userId: worker,
          personName: "Isolated consultant",
          hours: 2,
          start: "2027-01-20T13:00:00Z",
          end: "2027-01-20T15:00:00Z",
          location,
          status: "planned",
        },
      ],
      executions: [],
      documents: [],
      issues: [],
      reports: [],
      finance: [],
      history: [],
    };
    const event = {
      id: visit,
      activity_id: activity,
      category: "capacitacion",
      title: "Test task",
      description: "Test scope",
      company: "Test only",
      address: location.label,
      activity_location: location,
      start_time: data.assignments[0].start,
      end_time: data.assignments[0].end,
      facilitador_id: person,
      assigned_worker_id: worker,
      person_name: "Isolated consultant",
      status: "pending",
      reason: "",
    };
    const commit = async (payload, revision, events = []) =>
      db.query(
        "SELECT public.commit_technical_workspace($1,$2,$3,$4::jsonb,$5::jsonb,$6::jsonb) AS revision",
        [
          project,
          revision,
          admin,
          JSON.stringify(payload),
          "[]",
          JSON.stringify(events),
        ],
      );
    const current = async () =>
      (
        await db.query(
          "SELECT revision,payload FROM public.technical_workspaces WHERE id=$1",
          [project],
        )
      ).rows[0];
    await commit(data, 0, [event]);
    assert.equal((await current()).revision, 1);
    assert.equal(
      (
        await db.query(
          "SELECT count(*)::integer AS count FROM public.technical_notifications WHERE recipient_user_id=$1",
          [worker],
        )
      ).rows[0].count,
      1,
    );
    await session(worker, "authenticated");
    await db.query(
      "UPDATE public.calendar_events SET status='completed' WHERE id=$1",
      [visit],
    );
    await session(admin, "service_role");
    await commit(data, 1, [{ ...event, description: "Corrected scope" }]);
    assert.equal(
      (
        await db.query(
          "SELECT status FROM public.calendar_events WHERE id=$1",
          [visit],
        )
      ).rows[0].status,
      "completed",
      "Metadata edits must not restart completed calendar work",
    );
    await assert.rejects(commit(data, 1, [event]), /CONFLICT/);
    await assert.rejects(
      commit(data, 2, [{ ...event, category: "invalid-category" }]),
      /activity_category/,
    );
    assert.equal(
      (await current()).revision,
      2,
      "Invalid calendar write must roll back the project transaction",
    );
    await session(tech, "authenticated");
    await db.query(
      "UPDATE public.calendar_events SET start_time='2027-01-21T13:00:00Z',end_time='2027-01-21T15:00:00Z',change_reason='Test movement' WHERE id=$1",
      [visit],
    );
    assert.equal(
      (await current()).payload.assignments[0].start,
      "2027-01-21T13:00:00Z",
    );
    await assert.rejects(
      db.query(
        "UPDATE public.calendar_events SET start_time='2027-02-01T13:00:00Z',end_time='2027-02-01T15:00:00Z' WHERE id=$1",
        [visit],
      ),
      /mes/,
    );
    await assert.rejects(
      db.query(
        "UPDATE public.calendar_events SET title='Disconnected title' WHERE id=$1",
        [visit],
      ),
      /proyecto/,
    );
    await assert.rejects(
      db.query("DELETE FROM public.calendar_events WHERE id=$1", [visit]),
      /historial/,
    );
    await session(admin, "service_role");
    let row = await current();
    const doc = uuid();
    row.payload.documents = [
      {
        id: doc,
        version: 1,
        type: "visit_record",
        title: "Test official version",
        status: "approved",
        officialTemplatePending: false,
        attachments: [],
      },
    ];
    await commit(row.payload, row.revision);
    const review = uuid(),
      hash = "a".repeat(64),
      expiry = new Date(Date.now() + 86400000).toISOString();
    await db.query(
      "SELECT public.create_technical_client_review($1,$2,$3,1,$4,'client@example.test',$5::jsonb,$6,$7)",
      [
        review,
        project,
        doc,
        hash,
        JSON.stringify({ title: "Test official version", attachments: [] }),
        expiry,
        admin,
      ],
    );
    row = await current();
    await assert.rejects(
      commit({ ...row.payload, state: "closed" }, row.revision),
      /cliente pendiente/,
    );
    await db.query(
      "SELECT public.respond_technical_client_review($1,$2,'rejected','Recorded response')",
      [review, hash],
    );
    await db.query(
      "SELECT public.respond_technical_client_review($1,$2,'approved','Later response')",
      [review, hash],
    );
    assert.equal(
      (
        await db.query(
          "SELECT status,response_notes FROM public.technical_client_reviews WHERE id=$1",
          [review],
        )
      ).rows[0].response_notes,
      "Recorded response",
      "Only the first client response may be retained",
    );
    row = await current();
    row.payload.assignments[0].requiredDocumentType = "weekly_report";
    row.payload.assignments[0].documentDueDate = "2020-06-05";
    await commit(row.payload,row.revision);
    await db.query("SELECT public.notify_overdue_technical_visits()");
    await db.query("SELECT public.notify_overdue_technical_visits()");
    const overdue = await db.query("SELECT recipient_user_id,count(*)::int AS n FROM public.technical_notifications WHERE kind='visit_document_due' AND subject_id=$1 GROUP BY recipient_user_id", [row.payload.assignments[0].id]);
    assert.ok(overdue.rows.length > 0 && overdue.rows.every(r => r.n === 1));
    const createReview = async (id, target, version, snapshot, token) => db.query(
      "SELECT public.create_technical_client_review($1,$2,$3,$4,$5,'client@example.test',$6::jsonb,now()+interval '7 days',$7)",
      [id, project, target, version, token, JSON.stringify(snapshot), admin]);
    const timed = uuid(), timedHash = "b".repeat(64);
    await createReview(timed,doc,1,{acceptAfter72Hours:true,title:"Acta"},timedHash);
    await db.query("SELECT public.settle_technical_review_deadlines($1)",[project]);
    const getDecision = async id => (await db.query("SELECT status,accepted_by_deadline,decision_deadline,responded_at FROM public.technical_client_reviews WHERE id=$1",[id])).rows[0];
    assert.equal((await getDecision(timed)).status,"pending", "Preparing a link does not start the clock");
    await db.query("UPDATE public.technical_client_reviews SET sent_at=now()-interval '73 hours' WHERE id=$1",[timed]);
    await db.query("SELECT public.settle_technical_review_deadlines($1)",[project]);
    const automatic = await getDecision(timed);
    assert.equal(automatic.status,"approved"); assert.equal(automatic.accepted_by_deadline,true);
    assert.equal(+new Date(automatic.responded_at),+new Date(automatic.decision_deadline));
    assert.equal((await db.query("SELECT public.respond_technical_client_review($1,$2,'rejected','Late') AS decision",[timed,timedHash])).rows[0].decision,"approved");
    const explicit = uuid(), explicitHash = "c".repeat(64);
    await createReview(explicit,doc,1,{acceptAfter72Hours:true,title:"Acta"},explicitHash);
    await db.query("UPDATE public.technical_client_reviews SET sent_at=now()-interval '71 hours' WHERE id=$1",[explicit]);
    await db.query("SELECT public.respond_technical_client_review($1,$2,'rejected','Correction')",[explicit,explicitHash]);
    assert.equal((await getDecision(explicit)).status,"rejected");
    assert.equal((await getDecision(explicit)).accepted_by_deadline,false);
    row = await current();
    const reportId = uuid();
    row.payload.reports = [{id:reportId,title:"Avance",status:"draft",contributors:[]}];
    await commit(row.payload,row.revision);
    await assert.rejects(createReview(uuid(),reportId,1,{sourceKind:"report"},"d".repeat(64)),/informe aprobado/);
    row = await current();
    row.payload.reports[0].status="approved";
    await commit(row.payload,row.revision);
    await createReview(uuid(),reportId,1,{sourceKind:"report",title:"Avance"},"d".repeat(64));
    row = await current();
    await assert.rejects(createReview(uuid(),project,row.revision-1,{sourceKind:"activities"},"e".repeat(64)),/PDT cambió/);
    await createReview(uuid(),project,row.revision,{sourceKind:"activities",title:"Gestión de actividades"},"e".repeat(64));
    row = await current();
    row.payload.assignments[0].status = "cancelled";
    row.payload.assignments[0].reason = "Recorded cancellation";
    await commit(row.payload, row.revision, [
      {
        ...event,
        start_time: row.payload.assignments[0].start,
        end_time: row.payload.assignments[0].end,
        status: "cancelled",
        reason: "Recorded cancellation",
      },
    ]);
    assert.equal(
      (
        await db.query(
          "SELECT cancellation_reason FROM public.calendar_events WHERE id=$1",
          [visit],
        )
      ).rows[0].cancellation_reason,
      "Recorded cancellation",
    );
    const quote = uuid();
    await db.query(
      "INSERT INTO public.cotizaciones(id,estado,linea_operativa,requires_financial_review,codigo_consecutivo) VALUES($1,'APROBADO_LIDER','TECNICA_HIGIENE',false,'ISOLATED-QUOTE')",
      [quote],
    );
    assert.equal(
      (
        await db.query(
          "SELECT count(*)::integer AS count FROM public.technical_notifications WHERE quote_id=$1 AND recipient_user_id=$2",
          [quote, tech],
        )
      ).rows[0].count,
      1,
    );
    const observation = uuid();
    await db.query(
      "SELECT public.save_technical_observation($1,$2,0,$3::jsonb)",
      [
        observation,
        worker,
        JSON.stringify({
          id: observation,
          issue: { title: "Isolated risk", severity: "high", status: "open" },
        }),
      ],
    );
    assert.ok(
      (
        await db.query(
          "SELECT count(*)::integer AS count FROM public.technical_notifications WHERE subject_id=$1",
          [observation],
        )
      ).rows[0].count > 0,
    );
    await db.query(
      "INSERT INTO public.technical_workspaces(id,revision,payload,updated_by,updated_at) SELECT u.id,1,jsonb_set(jsonb_set($1::jsonb,'{core,id}',to_jsonb(u.id::text)),'{assignments}','[]'::jsonb),$2,'2026-11-10T12:00:00.123456Z' FROM (SELECT gen_random_uuid() AS id FROM generate_series(1,61)) u",
      [JSON.stringify(data), admin],
    );
    const page = async (
      after = null,
      afterId = null,
      collection = "projects",
      search = "",
      actor = tech,
    ) =>
      db.query(
        "SELECT id,payload,to_char(updated_at AT TIME ZONE 'UTC','YYYY-MM-DD\"T\"HH24:MI:SS.US\"Z\"') AS stamp FROM public.query_technical_collection($1,$2,$3,'','',20,$4,$5,NULL)",
        [actor, collection, search, after, afterId],
      );
    const seen = new Set();
    let after = null,
      afterId = null;
    for (let i = 0; i < 10; i++) {
      const found = (await page(after, afterId)).rows;
      const shown = found.slice(0, 20);
      for (const item of shown) {
        assert.ok(
          !seen.has(item.id),
          "Cursor pages must not repeat timestamp ties",
        );
        seen.add(item.id);
      }
      if (found.length <= 20) break;
      const last = shown[shown.length - 1];
      after = last.stamp;
      afterId = last.id;
    }
    assert.equal(
      seen.size,
      62,
      "Older records must remain reachable through all pages",
    );
    assert.equal(
      (await page(null, null, "projects", "%_,)'quoted")).rows.length,
      0,
      "Search is literal text, never a filter expression",
    );
    assert.equal(
      (await page(null, null, "projects", "", worker)).rows.length,
      1,
      "Consultants may only list assigned projects",
    );
    assert.equal((await page(null, null, "entries")).rows.length, 1);
    await assert.rejects(page(null, null, "entries", "", worker), /coordinaci/);
    await require("./check-facilitator-calendar-db.cjs")(db, {
      session,
      admin,
      worker,
      person,
      data,
      event,
    });
    await db.query(
      "UPDATE public.app_user_access SET active=false WHERE user_id=$1",
      [tech],
    );
    await assert.rejects(page(), /activo/);
    console.log(
      "Technical SQL runtime passed: nine migrations, cursor pagination/search/privacy, calendar/project atomic rollback, conflict protection, shared movements, retained calendar status/cancellation reason, review deadlines from dispatch, explicit rejection, approved reports, versioned 011 plans and deduplicated overdue notices. Isolated dependency schema and selected policy composition; real Supabase Auth/Storage APIs, complete legacy policies, email and device synchronization not exercised.",
    );
  } finally {
    await db.close();
  }
})().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
