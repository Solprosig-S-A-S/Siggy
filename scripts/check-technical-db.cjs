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
    const startNotifications=billingSql.indexOf("CREATE TABLE IF NOT EXISTS public.notificaciones_facilitador");
    await db.exec(billingSql.slice(startNotifications,billingSql.indexOf("CREATE INDEX",startNotifications)));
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
    // Company details require service_briefs and empresas. The service planning
    // suite applies that migration with its prerequisites, after this baseline.
    const serviceMigration = "20261216000001_technical_company_details.sql";
    const migrations = fs
      .readdirSync("supabase/migrations")
      .filter((name) => /^\d{14}_technical.*\.sql$/.test(name) && name !== serviceMigration)
      .sort();
    assert.ok(migrations.includes("20261110000001_technical_project_workflow.sql"));
    assert.ok(migrations.includes("20261201000009_technical_support_findings.sql"));
    for (const name of migrations) {
      const sql = fs.readFileSync(path.join("supabase/migrations", name), "utf8").trimStart();
      if (name === "20261229000003_technical_history_deltas.sql") {
        // Only the audit sections belong to this baseline. Quote review and
        // coordination require their own schemas outside the technical fixture.
        const storage = fs.readFileSync("supabase/migrations/20261229000002_storage_efficiency.sql", "utf8");
        const audit = storage.split("-- Editing a budget alone")[0];
        const deltas = sql.split("-- Filter the existing protected projection")[0];
        assert.ok(audit.length < storage.length && deltas.length < sql.length);
        await db.exec(audit + "\nCOMMIT;");
        await db.exec(deltas + "\nCOMMIT;");
        const history = await db.query("SELECT public.technical_audit_restore(a,public.technical_audit_diff(a,b,ARRAY[]::text[]))=b AS ok FROM (SELECT '{\"x\":[1,2]}'::jsonb a, '{\"x\":[1,null]}'::jsonb b) d");
        assert.equal(history.rows[0].ok, true);
      } else if (name === "20261229000010_technical_intake_activities.sql") {
        await db.exec(`
          CREATE TABLE public.arl_intake(id uuid PRIMARY KEY, destination text, needs_review boolean,
            order_id uuid, edit_version int, minutes int, reviewed_at timestamptz, reviewed_by uuid);
          ALTER TABLE public.arl_intake ENABLE ROW LEVEL SECURITY;
          CREATE POLICY supervise_order ON public.arl_intake FOR UPDATE USING (false);
        `);
        await db.exec(sql);
        const files = fs.readFileSync("supabase/migrations/20261230000001_activity_delivery_files.sql", "utf8");
        await db.exec(files.trimStart().split("alter table public.ludic_order_details")[0]);
      } else {
        await db.exec(sql);
      }
    }
    await db.exec(fs.readFileSync("supabase/migrations/20261130000001_guard_budget_quote_intake.sql", "utf8"));
    // The test harness uses a minimal quote table and a stand-in for the existing commercial save RPC.
    await db.exec(`
      ALTER TABLE public.cotizaciones ADD COLUMN propuesta_economica_payload jsonb,
        ADD COLUMN canal text DEFAULT 'PARTICULAR',
        ADD COLUMN actualizado_en timestamptz DEFAULT now(),
        ADD COLUMN municipio_destino text,
        ADD COLUMN costo_transporte numeric,
        ADD COLUMN pdf_tecnico_url text,
        ADD COLUMN pdf_economico_url text,
        ADD COLUMN dispatch_receipts jsonb DEFAULT '{}',
        ADD COLUMN despachado_por text,
        ADD COLUMN fecha_despacho timestamptz;
      ALTER TABLE public.empresas ADD COLUMN gestor_sura_email text;
      CREATE FUNCTION public.is_admin_operaciones() RETURNS boolean LANGUAGE sql STABLE AS $$
        SELECT COALESCE(public.current_app_role() IN ('admin_operaciones','gerencia_general'),false)
      $$;
      CREATE FUNCTION public.save_app_quotation(p_quote jsonb) RETURNS uuid LANGUAGE sql AS $$
        INSERT INTO public.cotizaciones(id,codigo_consecutivo,estado,linea_operativa,requires_financial_review,tematica,propuesta_tecnica_payload,propuesta_economica_payload)
        VALUES (gen_random_uuid(),p_quote->>'codigo_consecutivo',p_quote->>'estado',p_quote->>'linea_operativa',
          (p_quote->>'requires_financial_review')::boolean,p_quote->>'tematica',p_quote->'propuesta_tecnica_payload',p_quote->'propuesta_economica_payload')
        RETURNING id
      $$;
    `);
    await db.exec(fs.readFileSync("supabase/migrations/20261130000002_quotation_versions.sql", "utf8"));
    await db.exec(fs.readFileSync("supabase/migrations/20261130000003_quotation_acceptance.sql", "utf8"));
    await db.exec(fs.readFileSync("supabase/migrations/20261219000004_customer_inquiries.sql", "utf8"));
    await db.exec("CREATE TRIGGER sync_calendar_location_to_quotation AFTER INSERT OR UPDATE OF activity_location ON public.calendar_events FOR EACH ROW EXECUTE FUNCTION public.sync_calendar_location_to_quotation()");
    await db.exec(fs.readFileSync("supabase/migrations/20261201000001_quotation_logistics.sql", "utf8"));
    await db.exec(fs.readFileSync("supabase/migrations/20261201000003_quotation_logistics_mail.sql", "utf8"));
    await db.exec(fs.readFileSync("supabase/migrations/20261201000004_quotation_access_mail.sql", "utf8"));
    await db.exec(fs.readFileSync("supabase/migrations/20261201000005_billing_acknowledgment.sql", "utf8"));
    await db.exec(fs.readFileSync("supabase/migrations/20261201000007_billing_archive.sql", "utf8"));
    await db.exec(`
      ALTER TABLE public.calendar_events ADD COLUMN IF NOT EXISTS cotizacion_id uuid;
      CREATE FUNCTION public.app_can_use_line(p_line text) RETURNS boolean LANGUAGE sql AS $$
        SELECT public.is_admin_operaciones() OR (public.current_app_role()='tecnica_higiene' AND p_line='TECNICA_HIGIENE')
      $$;
    `);
    await db.exec(fs.readFileSync("supabase/migrations/20261201000008_delete_quotation_drafts.sql", "utf8"));
    await db.exec(fs.readFileSync("supabase/migrations/20261219000006_commercial_followups.sql", "utf8"));
    await db.exec(fs.readFileSync("supabase/migrations/20261201000010_billing_scan.sql", "utf8"));
    await db.exec(`CREATE TABLE public.activity_scheduling_requests(
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(), quote_code text UNIQUE NOT NULL,
      payload jsonb NOT NULL,state text NOT NULL DEFAULT 'pending',
      scheduled_event_id uuid REFERENCES public.calendar_events(id),updated_at timestamptz DEFAULT now());`);
    await db.exec(fs.readFileSync("supabase/migrations/20261202000001_accepted_quote_calendar_bridge.sql", "utf8"));
    await db.exec(fs.readFileSync("supabase/migrations/20261202000002_calendar_account_for_technical.sql", "utf8"));
    await db.exec(fs.readFileSync("supabase/migrations/20261204000004_guard_technical_calendar_moves.sql", "utf8"));
    await db.exec(fs.readFileSync("supabase/migrations/20261209000003_quotation_logistics_transport.sql", "utf8"));
    await db.exec(fs.readFileSync("supabase/migrations/20261209000004_quotation_technical_calendar_visits.sql", "utf8"));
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
    {
      const intake = uuid();
      await db.query("INSERT INTO public.arl_intake(id,destination,edit_version,minutes) VALUES($1,'technical',1,60)",[intake]);
      const activity = {id:uuid(),title:"Prueba",description:"Material para la actividad: papel",minutes:60,requiredFiles:"Acta"};
      const save = (revision, item) => db.query("SELECT public.save_technical_intake_activities($1,1,$2,$3) AS revision",[intake,revision,JSON.stringify([item])]);
      await session(worker,"authenticated");
      await assert.rejects(save(0,activity),/No tienes acceso/);
      await session(tech,"authenticated");
      assert.equal((await save(0,activity)).rows[0].revision,1);
      await assert.rejects(save(0,activity),/Otra persona/);
      await assert.rejects(save(1,{...activity,minutes:61}),/superan/);
      assert.equal((await save(1,{...activity,description:"",requiredFiles:""})).rows[0].revision,2);
    }
    await session(admin, "service_role");
    await db.exec("ALTER TABLE public.cuentas_cobro_facilitadores ADD COLUMN archivos_purgados boolean NOT NULL DEFAULT false, ADD COLUMN fecha_purga timestamptz");
    await db.exec(fs.readFileSync("supabase/migrations/20261218000002_billing_daily_recovery.sql","utf8"));
    await db.exec(fs.readFileSync("supabase/migrations/20261218000003_billing_calendar_overlap.sql","utf8"));
    await db.exec(fs.readFileSync("supabase/migrations/20261219000001_billing_review_version.sql","utf8"));
    await db.exec(fs.readFileSync("supabase/migrations/20261221000002_field_visits.sql","utf8"));
    await db.exec(fs.readFileSync("supabase/migrations/20261221000003_transport_approval.sql","utf8"));
    await db.exec(fs.readFileSync("supabase/migrations/20261221000005_field_coordination.sql","utf8"));
    await db.exec(fs.readFileSync("supabase/migrations/20261221000006_field_control.sql","utf8"));
    await db.exec(fs.readFileSync("supabase/migrations/20261221000007_field_revision_checks.sql","utf8"));
    await db.exec(fs.readFileSync("supabase/migrations/20261221000008_service_settlement.sql","utf8"));
    await db.exec("ALTER TABLE public.cotizaciones ADD COLUMN IF NOT EXISTS subtotal_honorarios numeric");
    const teamSql=fs.readFileSync("supabase/migrations/20261221000009_service_team_hours.sql","utf8");
    await db.exec(teamSql.slice(0,teamSql.indexOf("CREATE FUNCTION public.check_service_team_hours"))+"COMMIT;");
    await db.exec(fs.readFileSync("supabase/migrations/20261221000010_field_plan_budget.sql","utf8"));
    await db.exec(`CREATE TABLE IF NOT EXISTS public.service_briefs(quote_id uuid,workspace_id uuid,resource numeric,hours numeric); ALTER TABLE public.cotizaciones ADD COLUMN IF NOT EXISTS subtotal_operativo numeric, ADD COLUMN IF NOT EXISTS subtotal_insumos numeric;
      ALTER TABLE public.facilitadores ALTER COLUMN id SET DEFAULT gen_random_uuid(), ADD COLUMN IF NOT EXISTS documento_identidad text, ADD COLUMN IF NOT EXISTS especialidad text, ADD COLUMN IF NOT EXISTS municipio_base text, ADD COLUMN IF NOT EXISTS telefono text, ADD COLUMN IF NOT EXISTS email text, ADD COLUMN IF NOT EXISTS licencia_sst_numero text, ADD COLUMN IF NOT EXISTS eps_nombre text, ADD COLUMN IF NOT EXISTS arl_nombre text;`);

    await db.exec(`INSERT INTO public.cuentas_cobro_facilitadores(id,numero_consecutivo,facilitador_id,periodo_mes_anio,
      estado,total_liquidado,creado_en,soporte_cuenta_cobro_url,soporte_pila_url,archivos_adjuntos)
      VALUES ('daily','daily','demo','2025-01','PAGADA',350,now()-interval '100 days','ref','pila','["file"]'),
        ('not-paid','not-paid','demo','2025-01','RADICADA',350,now()-interval '100 days','ref','pila','[]')`);
    const retention = (action,copy=null) => db.query("SELECT public.billing_retention_today($1,90,$2) result",[action,copy]).then(r=>r.rows[0].result);
    await session(admin,"authenticated");
    const currentVersion = async () => (await db.query(
      "SELECT actualizado_en::text AS stamp FROM public.cuentas_cobro_facilitadores WHERE id='not-paid'"
    )).rows[0].stamp;
    const seenVersion = await currentVersion();
    await db.query("UPDATE public.cuentas_cobro_facilitadores SET soporte_pila_url='other',actualizado_en=$1 WHERE id='not-paid'",[seenVersion]);
    const approveVersion = version => db.query(
      "UPDATE public.cuentas_cobro_facilitadores SET estado='APROBADA' WHERE id='not-paid' AND actualizado_en=$1 RETURNING id",
      [version]);
    const staleReview = await approveVersion(seenVersion);
    assert.equal(staleReview.rows.length,0,"A changed support invalidates a pending review even with the same total");
    const newVersion = await currentVersion();
    assert.notEqual(newVersion,seenVersion);
    assert.equal((await approveVersion(newVersion)).rows.length,1,"The refreshed review succeeds");
    assert.equal((await approveVersion(newVersion)).rows.length,0,"The same review cannot be committed twice");
    console.log("OK: cambio de soporte, aprobación con versión actual y bloqueo del segundo intento.");
    assert.equal((await retention("simulate")).cuentas_afectadas,1);
    assert.deepEqual(await retention("list"),[]);
    assert.equal((await retention("purge")).cuentas_afectadas,1);
    const [copy] = await retention("list");
    assert.deepEqual(Object.keys(copy).sort(),["at","id","number"]);
    assert.equal((await retention("purge")).cuentas_afectadas,0);
    assert.equal((await db.query("SELECT has_table_privilege('authenticated','public.billing_support_recovery','SELECT') allowed")).rows[0].allowed,false);
    await session(worker,"authenticated");
    await assert.rejects(retention("restore",copy.id),/cuenta activa/);
    await db.query("UPDATE public.app_user_access SET role='gerencia_general' WHERE user_id=$1",[worker]);
    assert.deepEqual(await retention("list"),[]);
    await assert.rejects(retention("restore",copy.id),/disponible/);
    await db.query("UPDATE public.app_user_access SET role='facilitador_externo' WHERE user_id=$1",[worker]);
    await session(admin,"authenticated");
    await db.exec("UPDATE public.cuentas_cobro_facilitadores SET soporte_pila_url='new' WHERE id='daily'");
    await assert.rejects(retention("restore",copy.id),/cambiaron/);
    await db.exec("UPDATE public.cuentas_cobro_facilitadores SET soporte_pila_url=NULL WHERE id='daily'");
    await retention("restore",copy.id);
    await assert.rejects(retention("restore",copy.id),/disponible/);
    assert.deepEqual((await db.query("SELECT estado,total_liquidado::int total,soporte_cuenta_cobro_url,soporte_pila_url,archivos_adjuntos FROM public.cuentas_cobro_facilitadores WHERE id='daily'")).rows[0],
      {estado:"PAGADA",total:350,soporte_cuenta_cobro_url:"ref",soporte_pila_url:"pila",archivos_adjuntos:["file"]});
    await retention("purge");
    const [expired] = await retention("list");
    await db.exec("UPDATE public.billing_support_recovery SET expires_at=now()-interval '1 second'");
    await assert.rejects(retention("restore",expired.id),/disponible/);
    assert.deepEqual(await retention("list"),[]);
    assert.equal((await db.query("SELECT * FROM public.billing_support_recovery")).rows.length,0);
    const eventId = uuid(), execution = uuid();
    const portion = {evento_id:eventId, technical_execution_id:execution};
    const whole = {event_id:eventId};
    const submitCalendar = (id, who, items, state="RADICADA", period="2026-01", linked=null) =>
      db.query(`INSERT INTO public.cuentas_cobro_facilitadores
        (id,numero_consecutivo,facilitador_id,assigned_worker_id,periodo_mes_anio,estado,detalles_actividades)
        VALUES ($1,$1,$2,$3,$4,$5,$6::jsonb)`,[id,who,linked,period,state,JSON.stringify(items)]);
    await assert.rejects(submitCalendar("double",person,[portion,whole]), /ya figura/);
    await assert.rejects(submitCalendar("wrong",person,[portion],"RADICADA","2026-01",admin), /no coinciden/);
    await submitCalendar("portion",person,[portion],"RADICADA","2026-01",worker);
    await submitCalendar("another",person,[{...portion,technical_execution_id:uuid()}]);
    await submitCalendar("draft",person,[whole],"BORRADOR");
    await db.query("UPDATE public.app_user_access SET role='admin_operaciones' WHERE user_id=$1",[admin]);
    await assert.rejects(submitCalendar("legacy",worker,[whole],"RADICADA","2026-02"), /ya figura/);
    await assert.rejects(submitCalendar("again",person,[portion]), /ya figura/);
    await assert.rejects(db.exec("UPDATE public.cuentas_cobro_facilitadores SET estado='RADICADA' WHERE id='draft'"), /ya figura/);
    await db.exec("UPDATE public.cuentas_cobro_facilitadores SET estado='RECHAZADA' WHERE id IN ('portion','another')");
    await db.exec("UPDATE public.cuentas_cobro_facilitadores SET estado='RADICADA' WHERE id='draft'");
    await assert.rejects(submitCalendar("again",worker,[portion]), /ya figura/);
    await db.query("UPDATE public.app_user_access SET role='gerencia_general' WHERE user_id=$1",[admin]);
    await session(admin,"service_role");
    await db.exec("DELETE FROM public.cuentas_cobro_facilitadores WHERE id IN ('daily','not-paid','portion','another','draft')");
    console.log("OK: cobro único por persona, visita y ejecución, también para Dirección y Operaciones.");
    console.log("OK: retención, aislamiento y recuperación de soportes sin repetir pagos.");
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
    // The recovery view must not expose the surrounding audit payload, previous days or other accounts.
    await db.exec("BEGIN");
    const moduleId = uuid();
    const recovery = (user,rev=null,id=null) => db.query(
      "SELECT public.technical_module_history($1,$2,$3,$4) AS entries",[project,user,rev,id]).then(r => r.rows[0].entries);
    const before = JSON.stringify({secret:"excluded",projectData:{modules:[
      {id:moduleId,title:"Prueba",rows:[],fields:[],restricted:false},
      {id:uuid(),title:"Restringido",rows:[],fields:[],restricted:true}
    ]}});
    for (const [rev,user] of [[110,admin],[111,tech],[112,admin]]) {
      await db.query(`INSERT INTO public.technical_workflow_audit
        (workspace_id,revision,actor_id,actions,previous_payload,payload,recorded_at)
        VALUES ($1,$2,$3,'[]',$4::jsonb,'{}',statement_timestamp() - $5::interval)`,
        [project,rev,user,before,rev===112 ? "24 hours" : "0 hours"]);
    }
    const list = await recovery(admin);
    assert.equal(list.length,2);
    assert.ok(list.every(m=>m.source==="cloud" && !m.module && m.reason==="Módulo eliminado"));
    assert.equal((await recovery(tech)).length,1);
    assert.equal((await recovery(admin,111,moduleId)).length,0);
    assert.equal((await recovery(admin,112,moduleId)).length,0);
    const restored = await recovery(admin,110,moduleId);
    assert.equal(restored[0].module.id,moduleId);
    assert.ok(!JSON.stringify(restored).includes("excluded"));
    assert.equal((await db.query("SELECT has_function_privilege('authenticated','public.technical_module_history(uuid,uuid,bigint,uuid)','EXECUTE') ok")).rows[0].ok,false);
    const rowId=uuid(), fieldId=uuid();
    const cellLog = user=>db.query("SELECT technical_cell_activity($1,$2,$3,$4,$5) as items",
      [project,user,moduleId,rowId,fieldId]).then(r=>r.rows[0].items);
    const cellPayload = (raw,restricted=false)=>JSON.stringify({...data,projectData:{modules:[
      {id:moduleId,title:"Prueba",restricted,fields:[{id:fieldId}],rows:[{id:rowId,cells:{[fieldId]:raw}}]}]},
      history:[{actorId:admin,itemId:moduleId,actor:"Autor de prueba"}]});
    await db.query("UPDATE technical_workspaces SET payload=$2::jsonb WHERE id=$1",[project,cellPayload("Privado")]);
    for(const [rev,raw,age] of [[120,"Previo",0],[121,"Privado",0],[122,"Anterior",24]])
      await db.query("INSERT INTO technical_workflow_audit (workspace_id,revision,actor_id,actions,previous_payload,payload,recorded_at) VALUES ($1,$2,$3,'[]',$4::jsonb,$5::jsonb,statement_timestamp()-$6::interval)",
        [project,rev,admin,cellPayload(raw),cellPayload("Privado"),age+" hours"]);
    const events=await cellLog(tech);
    const presence=user=>db.query("SELECT technical_active_cells($1,$2,$3,$4,$5) AS cells",[user,project,moduleId,rowId,fieldId]).then(r=>r.rows[0].cells);
    assert.deepEqual(await presence(admin),[]);
    const peers=await presence(tech);
    assert.equal(peers.length,1);
    assert.deepEqual(Object.keys(peers[0]).sort(),["field","module","name","row"]);
    assert.equal(events.length,1);
    assert.equal(events[0].actor,"Autor de prueba");
    assert.deepEqual(Object.keys(events[0]).sort(),["actor","at","revision"]);
    await db.query("UPDATE technical_workspaces SET payload=$2::jsonb WHERE id=$1",[project,cellPayload("Privado",true)]);
    assert.deepEqual(await cellLog(tech),[]);
    assert.deepEqual(await presence(tech),[]);
    assert.deepEqual(await presence(admin),[]);
    await db.exec("SAVEPOINT blocked_presence");
    await assert.rejects(presence(worker),/Presencia no disponible/);
    await db.exec("ROLLBACK TO blocked_presence");
    assert.equal((await cellLog(admin))[0].actor,"Tú");
    await db.exec("SAVEPOINT blocked_history");
    await assert.rejects(cellLog(worker),/Historial no disponible/);
    await db.exec("ROLLBACK TO blocked_history");
    await assert.rejects(recovery(worker),/Historial no disponible/);
    await db.exec("ROLLBACK TO blocked_history; ROLLBACK");
    console.log("OK: historial diario por usuario, día, perfil y módulo sin exponer la auditoría.");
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
    await assert.rejects(db.query("UPDATE public.calendar_events SET status='cancelled',cancellation_reason='Prueba',start_time=start_time+interval '1 day',end_time=end_time+interval '1 day' WHERE id=$1", [visit]), /horario que ya tiene/);
    for (const [lock, message] of [
      [{ documents: [{ id: uuid(), title: "Informe de prueba", type: "weekly_report", status: "submitted", coveredAssignmentIds: [visit] }] }, /reporte semanal/],
      [{ executions: [{ id: uuid(), review: "approved", assignmentId: visit }] }, /trabajo reconocido/],
      [{ orders: [{ id: "fixture-order", startDate: "2027-01-01", endDate: "2027-01-21" }],
        activities: [{ ...data.activities[0], orderId: "fixture-order" }] }, /vigencia de la orden/],
    ]) {
      await db.exec("BEGIN");
      await session(admin, "service_role");
      const previous = await current();
      await commit({ ...previous.payload, ...lock }, previous.revision);
      await session(tech, "authenticated");
      await assert.rejects(db.query("UPDATE public.calendar_events SET start_time='2027-01-22T13:00:00Z',end_time='2027-01-22T15:00:00Z' WHERE id=$1", [visit]), message);
      await db.exec("ROLLBACK");
      await session(tech, "authenticated");
      assert.equal((await current()).revision, previous.revision);
    }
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
    const awaitingAcceptance = uuid();
    await db.query(
      "INSERT INTO public.cotizaciones(id,estado,linea_operativa,requires_financial_review,codigo_consecutivo,propuesta_tecnica_payload) VALUES($1,'BORRADOR_IA','TECNICA_HIGIENE',false,'ISOLATED-MATRIX',$2::jsonb)",
      [awaitingAcceptance, JSON.stringify({ flujo_presupuesto: true })],
    );
    await db.query("UPDATE public.cotizaciones SET estado='DESPACHADO' WHERE id=$1", [awaitingAcceptance]);
    assert.deepEqual((await db.query("SELECT quote_id FROM public.technical_notifications WHERE quote_id=$1", [awaitingAcceptance])).rows, []);
    const eligibleEntries = (await db.query("SELECT id FROM public.query_technical_collection($1,'entries')", [tech])).rows;
    assert.ok(eligibleEntries.some(item => item.id === quote));
    assert.ok(!eligibleEntries.some(item => item.id === awaitingAcceptance));
    await assert.rejects(db.query("UPDATE public.cotizaciones SET tematica='Changed after dispatch' WHERE id=$1", [awaitingAcceptance]), /ya está cerrada/);
    await assert.rejects(db.query("UPDATE public.cotizaciones SET estado='BORRADOR_IA' WHERE id=$1", [awaitingAcceptance]), /ya está cerrada/);
    await db.query("UPDATE public.cotizaciones SET estado='EJECUTADO_AUDITADO' WHERE id=$1", [awaitingAcceptance]);
    const versionRoot = uuid();
    await db.query("INSERT INTO public.cotizaciones(id,codigo_consecutivo,estado,linea_operativa,requires_financial_review,propuesta_tecnica_payload,propuesta_economica_payload,costo_transporte) VALUES ($1,'VERSION-ROOT','DESPACHADO','TECNICA_HIGIENE',false,$2::jsonb,$3::jsonb,0)", [
      versionRoot, JSON.stringify({ flujo_presupuesto: true }), JSON.stringify({ matriz_presupuesto: { reviewed: true, rows: [{ id: "material", kind: "material", estimate: false, description: "Insumo aprobado", quantity: 1, unitCost: 1000 }] }, matriz_generada: "original" }),
    ]);
    const rpcVersion = code => db.query("SELECT public.create_quotation_version($1) AS value", [code]).then(result => result.rows[0].value);
    await session(worker, "authenticated");
    await assert.rejects(rpcVersion("VERSION-ROOT"), /Solo Operaciones/);
    await session(admin, "authenticated");
    const second = await rpcVersion("VERSION-ROOT");
    assert.equal(second.estado, "BORRADOR_IA");
    assert.equal(second.requires_financial_review, true);
    assert.equal(second.propuesta_economica_payload.matriz_presupuesto.reviewed, false);
    assert.equal(second.propuesta_economica_payload.matriz_generada, undefined);
    assert.equal((await rpcVersion("VERSION-ROOT")).id, second.id);
    await db.query("UPDATE public.cotizaciones SET estado='DESPACHADO' WHERE id=$1", [second.id]);
    const third = await rpcVersion(second.codigo_consecutivo);
    const versions = (await db.query("SELECT code,version_number,status FROM public.quotation_version_history($1)", [third.codigo_consecutivo])).rows;
    assert.deepEqual(versions.map(v => v.version_number), [3, 2, 1]);
    assert.equal(versions[2].status, "DESPACHADO");
    assert.equal((await db.query("SELECT propuesta_economica_payload FROM public.cotizaciones WHERE id=$1", [versionRoot])).rows[0].propuesta_economica_payload.matriz_generada, "original");
    const dual = uuid();
    const links = [
      { kind: "empresa", email: "empresa@example.com", hash: "a".repeat(64) },
      { kind: "arl", email: "arl@example.com", hash: "b".repeat(64) },
    ];
    const insertedDual = await db.query("INSERT INTO public.cotizaciones(id,codigo_consecutivo,estado,linea_operativa,canal,requires_financial_review,propuesta_tecnica_payload) VALUES ($1,'DUAL','BORRADOR_IA','LUDICA_VIVENCIAL','ARL_SURA',false,$2::jsonb) RETURNING actualizado_en", [
      dual, JSON.stringify({ flujo_presupuesto: true, empresa_usuaria: { razon_social: "Empresa de prueba" } }),
    ]);
    const updated = insertedDual.rows[0].actualizado_en;
    const acceptedTransport = { amount: 315000, needsReview: false, items: [{ description: "Transporte diario · Urbano habitual · 3 días", quantity: 2, unitCost: 157500 }] };
    await db.query("UPDATE public.cotizaciones SET pdf_tecnico_url='https://example.com/first-1a',pdf_economico_url='https://example.com/first-1b',costo_transporte=$2,propuesta_economica_payload=$3 WHERE id=$1", [dual, acceptedTransport.amount, JSON.stringify({ matriz_presupuesto: { rows: [
      { id: "transport", kind: "transporte", estimate: false, ...acceptedTransport.items[0], category: "Transporte en carro" },
      { id: "material", kind: "material", estimate: false, description: "Insumo aprobado", quantity: 1, unitCost: 1000 },
    ] } })]);
    await assert.rejects(db.query("UPDATE public.cotizaciones SET costo_transporte=$2 WHERE id=$1", [dual, 315001]), /no coincide con las partidas/);
    await assert.rejects(db.query("UPDATE public.cotizaciones SET propuesta_economica_payload=jsonb_set(propuesta_economica_payload,'{matriz_presupuesto,rows,0,estimate}','true') WHERE id=$1", [dual]), /no coincide con las partidas/);
    await assert.rejects(db.query("UPDATE public.cotizaciones SET propuesta_economica_payload=jsonb_set(propuesta_economica_payload,'{matriz_presupuesto,rows,0,transportDestination}',to_jsonb('10.4000000,-75.5000000'::text)) WHERE id=$1", [dual]), /después de cambiar el destino/);
    await assert.rejects(db.query("UPDATE public.cotizaciones SET propuesta_economica_payload=jsonb_set(propuesta_economica_payload,'{matriz_presupuesto}','{}') WHERE id=$1", [dual]), /no coincide con las partidas/);
    await assert.rejects(db.query("UPDATE public.cotizaciones SET propuesta_economica_payload=propuesta_economica_payload-'matriz_presupuesto' WHERE id=$1", [dual]), /no coincide con las partidas/);
    await db.exec("BEGIN");
    const locationSql = fs.readFileSync("supabase/migrations/20261030000005_coordinate_locations.sql", "utf8");
    await db.exec(locationSql.slice(locationSql.indexOf("CREATE OR REPLACE FUNCTION public.normalize_activity_location"), locationSql.indexOf("CREATE OR REPLACE FUNCTION public.refresh_pending_request_location")));
    await db.query("UPDATE public.cotizaciones SET propuesta_tecnica_payload=jsonb_set(propuesta_tecnica_payload,'{ubicacion_actividad}',$2::jsonb) WHERE id=$1", [dual, JSON.stringify({ latitude: 10.4, longitude: -75.5 })]);
    assert.equal((await db.query("SELECT requires_financial_review FROM public.cotizaciones WHERE id=$1", [dual])).rows[0].requires_financial_review, true);
    await db.query("UPDATE public.cotizaciones SET requires_financial_review=false,propuesta_economica_payload=jsonb_set(propuesta_economica_payload,'{matriz_presupuesto,rows,0,transportDestination}',to_jsonb('10.4000000,-75.5000000'::text)) WHERE id=$1", [dual]);
    assert.equal((await db.query("SELECT requires_financial_review FROM public.cotizaciones WHERE id=$1", [dual])).rows[0].requires_financial_review, false);
    await db.exec("ROLLBACK");
    const rpc = (name, values) => db.query("SELECT public." + name + "(" + values.map((_, i) => "$" + (i+1)).join(",") + ") AS result", values).then(result => result.rows[0].result);
    const queueExactQuote = async code => {
      await db.query(`INSERT INTO public.cotizaciones
        (id,codigo_consecutivo,estado,linea_operativa,duracion_horas,costo_transporte,requires_financial_review,propuesta_tecnica_payload)
        VALUES ($1,$2,'DESPACHADO','LUDICA_VIVENCIAL',1.5,0,false,$3::jsonb)`,
      [uuid(), code, JSON.stringify({ flujo_presupuesto: true, empresa_usuaria: { duracion_total_horas: 91 / 60 } })]);
      await rpc("record_quotation_acceptance", [code, "empresa", "Confirmada"]);
    };
    const requestedMinutes = async code => (await db.query(
      "SELECT (payload->>'durationMinutes')::integer AS minutes FROM public.activity_scheduling_requests WHERE quote_code=$1", [code]
    )).rows[0].minutes;
    await queueExactQuote("DURATION-PENDING");
    await queueExactQuote("DURATION-EDITED");
    assert.equal(await requestedMinutes("DURATION-PENDING"), 90);
    await db.query(`UPDATE public.activity_scheduling_requests SET payload=jsonb_set(payload,'{durationMinutes}','105')
      WHERE quote_code='DURATION-EDITED'`);
    await db.exec(fs.readFileSync("supabase/migrations/20261210000004_accepted_quote_exact_duration.sql", "utf8"));
    assert.equal(await requestedMinutes("DURATION-PENDING"), 91);
    assert.equal(await requestedMinutes("DURATION-EDITED"), 105);
    await queueExactQuote("DURATION-NEW");
    assert.equal(await requestedMinutes("DURATION-NEW"), 91);
    await db.exec(fs.readFileSync("supabase/migrations/20261223000001_line_plans_feedback.sql","utf8"));
    await db.exec("CREATE TABLE public.logistica_ordenes_insumos(consecutivo_cotizacion text PRIMARY KEY)");
    await db.exec(fs.readFileSync("supabase/migrations/20261223000003_saved_line_prices.sql","utf8"));
    await session(admin,"authenticated");
    await db.exec(`ALTER TABLE public.cotizaciones ADD COLUMN IF NOT EXISTS aforo int;
      CREATE TABLE IF NOT EXISTS public.auditoria_sura_paquetes(cotizacion_id uuid,evaluacion_satisfaccion_puntaje numeric);
      CREATE TABLE IF NOT EXISTS public.insumos_catalogo(sku text,nombre_insumo text,unidad_medida text,activo boolean,stock_actual int,stock_seguridad int);
      CREATE TABLE IF NOT EXISTS public.pedidos_bodega_actividad(consecutivo_siggy text,event_id uuid,estado_pedido text,items_pedido jsonb);`);
    await db.exec(fs.readFileSync("supabase/migrations/20261223000004_operational_links.sql","utf8"));
    await db.exec(fs.readFileSync("supabase/migrations/20261223000005_field_notice_revision.sql","utf8"));
    await db.exec(fs.readFileSync("supabase/migrations/20261223000010_billing_reminders.sql","utf8"));
    const listShared=(line="LUDICA_VIVENCIAL",input=null)=>rpc("line_agreement_prices",[line,input&&JSON.stringify(input)]);
    const shared={action:"save",label:"Taller",kind:"personal",amount:120,valid_from:"2026-01-01"};
    const planRate=(await listShared(undefined,shared)).rows[0];
    assert.equal(planRate.amount,120);
    assert.equal((await listShared("TECNICA_HIGIENE")).rows.length,0);
    await session(tech,"authenticated");
    await assert.rejects(listShared(),/Línea/);
    await assert.rejects(listShared("TECNICA_HIGIENE",shared),/Dirección/);
    await session(admin,"authenticated");
    await listShared(undefined,{action:"retire",id:planRate.id,revision:1});
    await assert.rejects(listShared(undefined,{...shared,id:planRate.id,revision:1}),/cambió/);
    const priceScope=admin+":gerencia_general";
    const catalog=(...args)=>rpc("my_line_prices",[priceScope,"LUDICA_VIVENCIAL",...args]);
    const savedPrice=(await catalog("save",null,null,"personal","Facilitación",40000,true))[0];
    assert.equal(savedPrice.preferred,true);
    assert.equal((await rpc("my_line_prices",[priceScope,"TECNICA_HIGIENE"])).length,0);
    await assert.rejects(catalog("save",null,null,"personal","facilitación",30000,true),/Ya tienes/);
    const replaced=(await catalog("save",savedPrice.id,savedPrice.revision,"personal","Facilitación",41000,true))[0];
    assert.equal(replaced.amount,41000);
    await assert.rejects(catalog("delete",savedPrice.id,savedPrice.revision),/cambió/);
    await session(tech,"authenticated");
    await assert.rejects(catalog(),/Acceso/);
    await assert.rejects(rpc("my_line_prices",[tech+":tecnica_higiene","LUDICA_VIVENCIAL"]),/Acceso/);
    await session(admin,"authenticated");
    assert.deepEqual(await catalog("delete",savedPrice.id,replaced.revision),[]);
    const registration=JSON.stringify({nombre_completo:"Especialista local", documento_identidad:"99901",telefono:"123",email:"local@example.test",tarifa_hora:30000,especialidad:"SST",municipio_base:"Cartagena",linea_operativa:"MIXTA"});
    await session(admin,"authenticated");
    await db.exec(fs.readFileSync("supabase/migrations/20261223000013_optional_facilitator_document.sql","utf8"));
    const noId=(email,documento_identidad)=>rpc("register_operational_facilitator",[JSON.stringify({...JSON.parse(registration),email,documento_identidad})]);
    const pendingA=await noId("one@example.test","   ");
    const pendingB=await noId("two@example.test");
    assert.notEqual(pendingA,pendingB);
    assert.equal((await db.query("SELECT count(*)::int n FROM public.facilitadores WHERE id IN ($1,$2) AND documento_identidad IS NULL",[pendingA,pendingB])).rows[0].n,2);
    await assert.rejects(noId("ONE@example.test"),/Ya hay/);
    await db.query("DELETE FROM public.facilitadores WHERE id IN ($1,$2)",[pendingA,pendingB]);
    const pilotPerson=await rpc("register_operational_facilitator",[registration]);
    assert.ok(pilotPerson);
    await assert.rejects(rpc("register_operational_facilitator",[registration]),/Ya hay/);
    await db.query("DELETE FROM public.facilitadores WHERE id=$1",[pilotPerson]);
    await session(worker,"authenticated");
    await assert.rejects(rpc("register_operational_facilitator",[registration]),/restringido/);
    await db.exec(fs.readFileSync("supabase/migrations/20261223000008_suggestion_contact.sql","utf8"));
    await db.exec(fs.readFileSync("supabase/migrations/20261223000009_ludic_service_modules.sql","utf8"));
    await db.exec(fs.readFileSync("supabase/migrations/20261223000011_field_authorized_budget.sql","utf8"));
    const pilotReport=await rpc("suggestion_chat",[null,"Mensaje de prueba","Fallo","Portal",true,false]);
    assert.equal(pilotReport.ready,false);
    assert.equal(pilotReport.messages.length,1);
    await session(tech,"authenticated");
    await assert.rejects(rpc("suggestion_chat",[worker]),/no autorizada/);
    await db.query("INSERT INTO public.suggestion_destination(account,whatsapp) VALUES($1,'573000000000')",[admin]);
    assert.equal((await rpc("suggestion_chat",[])).whatsapp,"573000000000");
    assert.equal((await rpc("suggestion_chat",[null,null,"Sugerencia","",false,true])).whatsapp,null);
    await session(admin,"authenticated");
    assert.equal((await rpc("suggestion_chat",[])).whatsapp,null);
    assert.equal((await rpc("suggestion_chat",[])).unread,1);
    assert.equal((await rpc("suggestion_chat",[worker,"Recibido","Sugerencia","Usuarios",true,false])).unread,0);
    await session(worker,"authenticated");
    assert.equal((await rpc("suggestion_chat",[])).unread,1);
    await session(admin,"authenticated");
    console.log("OK: alta de facilitador, duplicado, permisos, reportes privados, respuesta y notificaciones.");
    await assert.rejects(rpc("record_quotation_acceptance", ["VERSION-ROOT", "empresa", "Versión antigua"]), /no está disponible/);
    await assert.rejects(rpc("prepare_quotation_acceptance", [dual, updated, "dispatch-1", JSON.stringify([links[0], { ...links[1], email: links[0].email }])]), /Destinatarios/);
    const originalPdfs = await rpc("prepare_quotation_acceptance", [dual, updated, "dispatch-1", JSON.stringify(links)]);
    await db.query("UPDATE public.cotizaciones SET pdf_tecnico_url='https://example.com/second-1a' WHERE id=$1", [dual]);
    assert.deepEqual(await rpc("prepare_quotation_acceptance", [dual, updated, "dispatch-1", JSON.stringify(links)]), originalPdfs);
    assert.equal(originalPdfs.technical, "https://example.com/first-1a");
    await assert.rejects(db.query("UPDATE public.cotizaciones SET tematica='Racing update' WHERE id=$1", [dual]), /despacho está en curso/);
    assert.equal(await rpc("quotation_link_access", [links[0].hash, true]), null);
    await rpc("record_quotation_delivery", [dual, dual+"-dispatch-1-SALIDA_1A", JSON.stringify({ providerId: "provider-one", recipient: links[0].email })]);
    await assert.rejects(rpc("finish_quotation_dispatch", [dual, "dispatch-1", "operator"]), /no está disponible/);
    await rpc("record_quotation_delivery", [dual, dual+"-dispatch-1-SALIDA_1B", JSON.stringify({ providerId: "provider-two", recipient: links[0].email })]);
    await assert.rejects(rpc("finish_quotation_dispatch", [dual, "dispatch-1", "operator"]), /no está disponible/);
    await rpc("record_quotation_delivery", [dual, dual+"-dispatch-1-SALIDA_1B", JSON.stringify({ providerId: "provider-two", recipient: links[1].email })]);
    await rpc("finish_quotation_dispatch", [dual, "dispatch-1", "operator"]);
    const companyReview = await rpc("quotation_link_access", [links[0].hash, false]);
    const arlReview = await rpc("quotation_link_access", [links[1].hash, false]);
    assert.equal(companyReview.accepted, false);
    const inquiry=[links[0].hash,"Consulta","Revisar la fecha de la actividad"];
    const ticket=await rpc("submit_customer_inquiry",inquiry);
    assert.ok(ticket);
    assert.equal(await rpc("submit_customer_inquiry",inquiry),ticket);
    assert.equal(await rpc("submit_customer_inquiry",[links[0].hash,"Otro","No permitido"]),null);
    assert.equal((await db.query("select has_function_privilege('authenticated','public.submit_customer_inquiry(text,text,text)','execute') as allowed")).rows[0].allowed,false);
    assert.equal(companyReview.technical, originalPdfs.technical);
    assert.equal(companyReview.economic, null);
    assert.equal(arlReview.technical, null);
    assert.equal(arlReview.economic, originalPdfs.economic);
    const moved = { latitude: 10.4, longitude: -75.5, municipality: "Cartagena", label: "Nueva sede", source: "map" };
    const movedEvent = uuid();
    await db.query("INSERT INTO public.calendar_events(id,consecutivo_siggy,status,activity_location) VALUES ($1,'DUAL','confirmed',$2::jsonb)", [movedEvent, JSON.stringify(moved)]);
    assert.deepEqual((await db.query("SELECT activity_location FROM public.calendar_events WHERE id=$1", [movedEvent])).rows[0].activity_location, moved);
    assert.equal((await db.query("SELECT activity_location FROM public.cotizaciones WHERE id=$1", [dual])).rows[0].activity_location, null);
    assert.equal((await rpc("quotation_link_access", [links[0].hash, true])).accepted, true);
    assert.equal(await rpc("quotation_accepted", [dual]), false);
    assert.equal((await db.query("SELECT id FROM public.query_technical_collection($1,'entries') WHERE id=$2", [tech, dual])).rows.length, 0);
    await session(worker, "authenticated");
    await assert.rejects(rpc("record_quotation_acceptance", ["DUAL", "arl", "Orden 100"]), /Acceso denegado/);
    assert.equal((await db.query("select * from public.list_customer_inquiries()")).rows.length,0);
    await assert.rejects(rpc("resolve_customer_inquiry",[ticket,true]),/Acceso denegado/);
    const contact=["DUAL",0,"En conversación","Nota de prueba","2026-12-19"];
    await assert.rejects(rpc("add_commercial_followup",contact),/Acceso denegado/);
    await session(admin, "authenticated");
    assert.equal((await db.query("select * from public.list_customer_inquiries()")).rows[0].recipient,"empresa");
    assert.equal(await rpc("resolve_customer_inquiry",[ticket,true]),true);
    assert.equal(await rpc("resolve_customer_inquiry",[ticket,true]),false);
    assert.equal(await rpc("resolve_customer_inquiry",[ticket,false]),true);
    assert.equal(await rpc("add_commercial_followup",contact),1);
    await assert.rejects(rpc("add_commercial_followup",contact),/seguimiento cambió/);
    assert.equal((await db.query("select * from public.commercial_activity()")).rows[0].note,contact[3]);
    assert.equal((await db.query("select accepted from public.commercial_dispatch_state() where code='DUAL'")).rows[0].accepted,false);
    const receipt={action:"invoice",day:"2026-01-01",reference:"Prueba",amount:120,net:100};
    const post=(revision,change=receipt)=>rpc("record_service_movement",[dual,revision,JSON.stringify(change)]);
    const records=async()=>(await db.query("select * from public.service_settlements() where quote_id=$1",[dual])).rows;
    await assert.rejects(post(0),/aceptada/);
    await session(worker,"authenticated");
    assert.equal((await db.query("select * from public.commercial_activity()")).rows.length,0);
    assert.equal((await db.query("select * from public.commercial_dispatch_state()")).rows.length,0);
    await session(admin,"authenticated");
    await assert.rejects(rpc("record_quotation_acceptance", ["DUAL", "arl", " "]), /referencia/);
    await rpc("record_quotation_acceptance", ["DUAL", "arl", "Orden 100"]);
    assert.equal((await db.query("select accepted from public.commercial_dispatch_state() where code='DUAL'")).rows[0].accepted,true);
    assert.equal(await rpc("quotation_accepted", [dual]), true);
    assert.equal(await post(0),1);
    await assert.rejects(post(0),/cambió/);
    await assert.rejects(post(1,{...receipt,reference:" prueba "}),/referencia/);
    await assert.rejects(post(1,{...receipt,amount:121.001}),/decimales/);
    await assert.rejects(post(1,{...receipt,net:121}),/neto/);
    const payment={action:"payment",entry:1,amount:70,day:receipt.day,reference:"Recibo 1"};
    assert.equal(await post(1,payment),2);
    await assert.rejects(post(2,{...payment,amount:1}),/comprobante/);
    await assert.rejects(post(2,{...payment,reference:"Recibo 2"}),/saldo/);
    assert.equal(await post(2,{...payment,amount:50,reference:"Recibo 2"}),3);
    assert.equal((await records())[0].movements[0].paid,120);
    assert.equal(await post(3,{...payment,action:"cancel",reference:"Anulación de prueba"}),4);
    assert.equal((await records())[0].movements[0].cancelled,true);
    assert.equal((await records())[0].movements.length,4);
    await session(worker,"authenticated");
    assert.equal((await records()).length,0);
    await assert.rejects(post(4),/denegado/);
    await session(admin,"authenticated");
    const acceptedRequest = (await db.query("SELECT * FROM public.activity_scheduling_requests WHERE quote_code='DUAL'")).rows;
    assert.equal(acceptedRequest.length, 0, "An already scheduled quote must not reappear as pending");
    assert.equal((await db.query("SELECT id FROM public.query_technical_collection($1,'entries') WHERE id=$2", [tech, dual])).rows.length,0);
    assert.equal((await db.query("SELECT has_function_privilege('anon','public.quotation_link_access(text,boolean)','EXECUTE') AS allowed")).rows[0].allowed, false);
    assert.equal((await db.query("SELECT has_column_privilege('service_role','public.quotation_acceptance_links','technical_pdf_url','SELECT') AS allowed")).rows[0].allowed,true);
    assert.equal((await db.query("SELECT has_column_privilege('authenticated','public.quotation_acceptance_links','technical_pdf_url','SELECT') AS allowed")).rows[0].allowed,false);
    assert.equal((await db.query("SELECT id FROM public.technical_notifications WHERE quote_id=$1 AND recipient_user_id=$2", [dual, tech])).rows.length, 0);
    await rpc("record_quotation_acceptance", ["DUAL", "arl", "Duplicada"]);
    assert.equal((await db.query("SELECT count(*)::int AS total FROM public.activity_scheduling_requests WHERE quote_code='DUAL'")).rows[0].total, 0);
    const recorded = await rpc("quotation_acceptance_history", ["DUAL"]);
    assert.equal(recorded.responses.find(x => x.recipient_kind === "arl").evidence, "Orden 100");
    assert.deepEqual(recorded.responses.map(x => x.method).sort(), ["enlace", "interno"]);
    await assert.rejects(rpcVersion("DUAL"), /ya tiene una versión aceptada/);
    await db.query("UPDATE public.quotation_acceptance_links SET expires_at=now()-interval '1 minute' WHERE quote_id=$1", [dual]);
    assert.equal(await rpc("submit_customer_inquiry",inquiry),null);
    assert.equal(await rpc("quotation_link_access", [links[0].hash, false]), null);

    await db.exec("BEGIN");
    const ludica = uuid();
    await db.query("INSERT INTO public.cotizaciones(id,codigo_consecutivo,estado,linea_operativa,requires_financial_review,propuesta_tecnica_payload,subtotal_honorarios,costo_transporte,tematica,aforo,duracion_horas,subtotal_operativo,propuesta_economica_payload) VALUES ($1,'LUDICA','DESPACHADO','LUDICA_VIVENCIAL',false,$2::jsonb,60000,100,'Taller',20,1.5,60100,$3::jsonb)", [
      ludica, JSON.stringify({ flujo_presupuesto: true, titulo: "Pausas activas de prueba" }),
      JSON.stringify({matriz_presupuesto:{reviewed:true,rows:[{id:"transport",kind:"transporte",estimate:false,description:"Viaje",quantity:1,unitCost:100},{id:"person",kind:"personal",estimate:false,description:"Facilitar",quantity:1,unitCost:60000,staff:{minutes:90,hourlyRate:40000}},{kind:"material",id:"m",description:"Papel",quantity:7,unitCost:0}]}}),
    ]);
    await rpc("record_quotation_acceptance", ["LUDICA", "empresa", "Aceptación de prueba"]);
    assert.deepEqual(await rpc("ludic_modules",[ludica,null,null]), {revision:0,modules:[]});
    const extraModule={id:"budget",title:"Gastos internos",description:"Viáticos",version:1,fields:[],rows:[],restricted:false};
    assert.deepEqual(await rpc("ludic_modules",[ludica,0,JSON.stringify([extraModule])]), {revision:1,modules:[extraModule]});
    await db.exec("SAVEPOINT modules_revision");
    await assert.rejects(rpc("ludic_modules",[ludica,0,"[]"]),/otra sesión/);
    await db.exec("ROLLBACK TO SAVEPOINT modules_revision");
    const technicalModuleQuote = uuid();
    await db.query("INSERT INTO public.cotizaciones(id,codigo_consecutivo,estado,linea_operativa) VALUES($1,'TECH-MODULE','BORRADOR_IA','TECNICA_HIGIENE')",[technicalModuleQuote]);
    await assert.rejects(rpc("ludic_modules",[technicalModuleQuote,null,null]),/cotización aceptada de Lúdica/);
    await db.exec("ROLLBACK TO SAVEPOINT modules_revision");
    await session(worker,"authenticated");
    await assert.rejects(rpc("ludic_modules",[ludica,null,null]),/reservado/);
    await db.exec("ROLLBACK TO SAVEPOINT modules_revision");
    await session(tech,"authenticated");
    await assert.rejects(rpc("ludic_modules",[ludica,null,null]),/reservado/);
    await db.exec("ROLLBACK TO SAVEPOINT modules_revision");
    await session(admin,"authenticated");
    const ludicaRequest = (await db.query("SELECT state,payload FROM public.activity_scheduling_requests WHERE quote_code='LUDICA'")).rows[0];
    assert.equal(ludicaRequest.state, "pending");
    assert.equal(ludicaRequest.payload.quoteId, ludica);
    assert.equal(ludicaRequest.payload.technicalPlanning, false);
    assert.equal(ludicaRequest.payload.category, "ludica_arl");
    assert.equal((await db.query("SELECT payload FROM public.query_technical_collection($1,'entries') WHERE id=$2", [tech,ludica])).rows.length,0);
    assert.equal(await rpc("can_manage_quote_supplies",["LUDICA"]),true);
    await db.query("UPDATE public.facilitadores SET linea_operativa='MIXTA' WHERE id=$1",[person]);
    await db.exec(`INSERT INTO public.insumos_catalogo VALUES('A','Papel','unidad',true,8,1);
      INSERT INTO public.pedidos_bodega_actividad VALUES('OTRA',NULL,'SOLICITADO','[{"sku":"A","cantidad_solicitada":2}]');`);
    assert.equal((await rpc("quote_stock",["LUDICA"])).items[0].reserved,2);
    assert.deepEqual(await rpc("service_learning",["LUDICA_VIVENCIAL","PARTICULAR","Taller",20,90,"NEW"]),[]);
    const linkStock=JSON.stringify({key:"m",sku:"A",label:"Papel"});
    assert.equal((await rpc("quote_stock",["LUDICA",linkStock])).links.m.sku,"A");
    await db.exec("SAVEPOINT stock");
    await assert.rejects(rpc("quote_stock",["LUDICA",linkStock]),/vínculo/);
    await db.exec("ROLLBACK TO SAVEPOINT stock");
    const pilotRow={label:"Viaje",kind:"transporte",quantity:1,cost:100,paid:90,recognized:0,returned:0,settled:true,reference:"recibo",person:""};
    const pilotAssignment={...pilotRow,label:"Coordinar el taller",kind:"personal",quantity:1.5,cost:40000,paid:0,settled:false,reference:"",person};
    assert.equal(await rpc("save_line_plan",[ludica,0,JSON.stringify([{...pilotRow,person},pilotAssignment])]),1);
    const fieldPreview=(await db.query("SELECT public.field_plan_budget(jsonb_populate_record(null::public.calendar_events,$1::jsonb),false) as data",
      [JSON.stringify({id:uuid(),assigned_worker_id:worker,cotizacion_id:ludica})])).rows[0].data;
    assert.equal(fieldPreview.plan_revision,1);
    const views=await db.query("SELECT comparison FROM public.service_comparisons() WHERE quote_id=$1",[ludica]);
    assert.equal(views.rows[0].comparison.revision,1);
    assert.ok(!("person" in views.rows[0].comparison.items[0]));
    await db.exec("SAVEPOINT visits");
    for(const date of ["2026-02-01","2026-02-02"]){
      await db.query("INSERT INTO public.calendar_events(id,category,cotizacion_id,assigned_worker_id,facilitador_id,status,start_time,end_time) VALUES($1,'ludica_arl',$2,$3,$4,'completed',$5,$6)",
        [uuid(),ludica,worker,person,date+"T13:00:00Z",date+"T14:00:00Z"]);
    }
    const sample=()=>rpc("service_learning",["LUDICA_VIVENCIAL","PARTICULAR","Taller",20,90,"NEW"]);
    assert.equal((await sample()).length,1);
    const allocated=(await db.query("SELECT public.field_plan_budget(e,false) b FROM public.calendar_events e WHERE cotizacion_id=$1",[ludica])).rows;
    assert.equal(allocated[0].b.visits.length,2);
    assert.equal(await rpc("change_learning_sample",[ludica,true]),true);
    assert.equal((await sample()).length,0);
    await db.exec("ROLLBACK TO SAVEPOINT visits");
    assert.equal(fieldPreview.proposed[0].cost,100);
    assert.equal(fieldPreview.proposed[1].worker,worker);
    assert.equal(fieldPreview.proposed[1].task,"Coordinar el taller");
    assert.deepEqual((await db.query("SELECT payload->'plannedPeople' as team FROM public.activity_scheduling_requests WHERE quote_code='LUDICA'")).rows[0].team,[person]);
    await db.query("INSERT INTO public.service_briefs(quote_id,resource,hours) VALUES ($1,180000,1.25)",[ludica]);
    const receivedPlan = (await rpc("line_plan_list",["LUDICA_VIVENCIAL"])).find(q=>q.id===ludica);
    assert.equal(receivedPlan.items[0].paid,90);
    assert.equal(receivedPlan.authorized,true);
    assert.equal(Number(receivedPlan.budget),180000);
    assert.equal(receivedPlan.minutes,75);
    const fieldAfterApproval=(await db.query("SELECT public.field_plan_budget(jsonb_populate_record(null::public.calendar_events,$1::jsonb),false) as data",
      [JSON.stringify({id:uuid(),assigned_worker_id:worker,cotizacion_id:ludica})])).rows[0].data;
    assert.equal(fieldAfterApproval.minutes,75);
    assert.equal(fieldAfterApproval.resource,receivedPlan.budget);
    assert.deepEqual(fieldAfterApproval.reserves,{fees:60000,travel:100,returned:0,other:0});
    const projected=async patch=>Number((await db.query("SELECT public.field_resource_used($1::jsonb) used",
      [JSON.stringify({...fieldAfterApproval,...patch})])).rows[0].used);
    assert.equal(await projected({current_fee_minutes:3600000,current_travel:100}),60100);
    assert.equal(await projected({current_fee_minutes:3660000,current_travel:90,
      reserves:{fees:60000,travel:100,returned:10,other:50}}),61140);
    assert.equal(await projected({current_fee_minutes:3000000,current_travel:120}),60120);
    await db.exec("SAVEPOINT stale");
    await assert.rejects(rpc("save_line_plan",[ludica,1,JSON.stringify([{...pilotAssignment,slots:2}])]),/plazas/);
    await db.exec("ROLLBACK TO SAVEPOINT stale");
    await assert.rejects(rpc("save_line_plan",[ludica,0,"[]"]),/versión/);
    await db.exec("ROLLBACK TO SAVEPOINT stale");
    await assert.rejects(rpc("save_line_plan",[ludica,1,JSON.stringify([{...pilotRow,returned:91}])]),/devolución/);
    await db.exec("ROLLBACK TO SAVEPOINT stale");
    await session(tech,"authenticated");
    assert.equal(await rpc("can_manage_quote_supplies",["LUDICA"]),false);
    await assert.rejects(rpc("save_line_plan",[ludica,1,"[]"]),/de tu línea/);
    await db.exec("ROLLBACK");

    const individual = uuid();
    await db.query("INSERT INTO public.cotizaciones(id,codigo_consecutivo,estado,linea_operativa,requires_financial_review,propuesta_tecnica_payload) VALUES ($1,'DIRECT','DESPACHADO','TECNICA_HIGIENE',false,$2::jsonb)", [
      individual, JSON.stringify({ flujo_presupuesto: true, titulo: "Approved fixture service", metodologia: "Fixture instructions" }),
    ]);
    await assert.rejects(rpc("record_quotation_acceptance", ["DIRECT", "arl", "No corresponde"]), /no corresponde/);
    await rpc("record_quotation_acceptance", ["DIRECT", "empresa", "Correo recibido"]);
    assert.equal(await rpc("quotation_accepted", [individual]), true);
    const newRequest = (await db.query("SELECT * FROM public.activity_scheduling_requests WHERE quote_code='DIRECT'")).rows;
    assert.equal(newRequest.length, 1);
    assert.equal(newRequest[0].state, "pending");
    assert.equal(newRequest[0].payload.quoteId, individual);
    assert.equal(newRequest[0].payload.technicalPlanning, true);
    assert.equal(newRequest[0].payload.title, "Approved fixture service");
    assert.equal(newRequest[0].payload.materials, "Fixture instructions");
    await rpc("record_quotation_acceptance", ["DIRECT", "empresa", "Retry"]);
    assert.equal((await db.query("SELECT count(*)::int AS total FROM public.activity_scheduling_requests WHERE quote_code='DIRECT'")).rows[0].total, 1);
    await assert.rejects(db.query("INSERT INTO public.calendar_events(id,consecutivo_siggy,status) VALUES ($1,'DIRECT','pending')", [uuid()]), /desde Técnica/);
    // Accepted quote -> populated request -> technical assignment -> same calendar.
    // Use a transaction so this regression does not alter the other fixtures.
    await db.exec("BEGIN");
    const mobileCalendarSql = fs.readFileSync("supabase/migrations/20261030000007_shared_flutter_calendar.sql", "utf8");
    const technicalCommitSql = fs.readFileSync("supabase/migrations/20261117000001_fix_rls_arl_and_rpc_guards.sql", "utf8");
    await db.exec("ALTER TABLE public.calendar_events ADD COLUMN IF NOT EXISTS arl_name text");
    await db.exec(technicalCommitSql.slice(technicalCommitSql.indexOf("CREATE OR REPLACE FUNCTION public.commit_technical_workspace"), technicalCommitSql.lastIndexOf("COMMIT;")));
    await db.exec(locationSql.slice(locationSql.indexOf("CREATE OR REPLACE FUNCTION public.normalize_activity_location"), locationSql.indexOf("CREATE OR REPLACE FUNCTION public.hydrate_quotation_location")));
    const installIdentity = "FOR EACH ROW EXECUTE FUNCTION public.normalize_calendar_identity();";
    await db.exec(mobileCalendarSql.slice(mobileCalendarSql.indexOf("CREATE OR REPLACE FUNCTION public.normalize_calendar_identity"), mobileCalendarSql.indexOf(installIdentity) + installIdentity.length));
    await db.exec("CREATE TRIGGER guard_calendar_coordinates BEFORE INSERT OR UPDATE ON public.calendar_events FOR EACH ROW EXECUTE FUNCTION public.guard_calendar_coordinates()");
    await db.exec(mobileCalendarSql.slice(mobileCalendarSql.indexOf("CREATE OR REPLACE FUNCTION public.check_ludica_calendar_availability"), mobileCalendarSql.indexOf("CREATE OR REPLACE FUNCTION public.get_mobile_calendar_users")));
    await db.exec("CREATE TRIGGER check_ludica_calendar_availability BEFORE INSERT OR UPDATE ON public.calendar_events FOR EACH ROW EXECUTE FUNCTION public.check_ludica_calendar_availability()");
    await session(admin, "service_role");
    const bridgeWorkspace = structuredClone((await current()).payload);
    bridgeWorkspace.core.quoteId = individual;
    bridgeWorkspace.core.quoteReference = "DIRECT";
    const bridgeVisit = uuid();
    const secondVisit = uuid();
    const firstAppointment = { ...event, id: bridgeVisit, consecutivo_siggy: "DIRECT", title: "Accepted quote bridge", reason: "Bridge regression", start_time: "2027-01-25T13:00:00Z", end_time: "2027-01-25T15:00:00Z" };
    const secondAppointment = { ...firstAppointment, id: secondVisit, start_time: "2027-01-26T13:00:00Z", end_time: "2027-01-26T15:00:00Z" };
    for (const appointment of [firstAppointment, secondAppointment]) {
      bridgeWorkspace.assignments.push({ ...data.assignments[0], id: appointment.id, start: appointment.start_time, end: appointment.end_time });
    }
    const beforeBridge = await current();
    await commit(bridgeWorkspace, beforeBridge.revision, [firstAppointment, { ...secondAppointment, consecutivo_siggy: undefined }]);
    const linkedRequest = (await db.query("SELECT state,scheduled_event_id FROM public.activity_scheduling_requests WHERE quote_code='DIRECT'")).rows[0];
    assert.equal(linkedRequest.state, "scheduled");
    assert.equal(linkedRequest.scheduled_event_id, bridgeVisit);
    const linkedEvents = (await db.query("SELECT consecutivo_siggy,cotizacion_id,assigned_worker_id,facilitador_id FROM public.calendar_events WHERE id IN ($1,$2)", [bridgeVisit, secondVisit])).rows;
    assert.deepEqual(linkedEvents, Array(2).fill({ consecutivo_siggy: "DIRECT", cotizacion_id: individual, assigned_worker_id: worker, facilitador_id: person }));
    await db.exec("SAVEPOINT missing_calendar_account");
    await db.query("UPDATE public.app_user_access SET active=false WHERE user_id=$1", [worker]);
    await assert.rejects(db.query("UPDATE public.calendar_events SET start_time=start_time+interval '2 days',end_time=end_time+interval '2 days' WHERE id=$1", [bridgeVisit]), /cuenta activa/);
    await db.exec("ROLLBACK TO SAVEPOINT missing_calendar_account");
    const afterBridge = await current();
    await commit(afterBridge.payload, afterBridge.revision, [firstAppointment, { ...secondAppointment, consecutivo_siggy: undefined }]);
    assert.equal((await db.query("SELECT count(*)::int AS total FROM public.calendar_events WHERE technical_assignment_id=$1", [bridgeVisit])).rows[0].total, 1);
    const conflictingVisit = uuid();
    const beforeConflict = await current();
    const conflictingProject = structuredClone(beforeConflict.payload);
    conflictingProject.assignments.push({ ...bridgeWorkspace.assignments.at(-1), id: conflictingVisit });
    await db.exec("SAVEPOINT conflicting_appointment");
    await assert.rejects(commit(conflictingProject, beforeConflict.revision, [{ ...secondAppointment, id: conflictingVisit }]), /ya tiene una actividad en ese horario/);
    await db.exec("ROLLBACK TO SAVEPOINT conflicting_appointment");
    assert.equal((await current()).revision, beforeConflict.revision);
    assert.equal((await db.query("SELECT id FROM public.calendar_events WHERE id=$1", [conflictingVisit])).rows.length, 0);
    await session(tech, "authenticated");
    await db.query("UPDATE public.calendar_events SET start_time=start_time+interval '1 day',end_time=end_time+interval '1 day' WHERE id=$1", [secondVisit]);
    const movedVisit = (await current()).payload.assignments.find(item => item.id === secondVisit);
    assert.equal(movedVisit.start, "2027-01-27T13:00:00Z");
    assert.equal((await db.query("SELECT scheduled_event_id FROM public.activity_scheduling_requests WHERE quote_code='DIRECT'")).rows[0].scheduled_event_id, bridgeVisit);
    await session(admin, "service_role");
    await db.query("INSERT INTO public.cotizaciones(id,codigo_consecutivo,estado,linea_operativa) VALUES ($1,'ORDINARY','BORRADOR_IA','LUDICA_VIVENCIAL')", [uuid()]);
    const ordinaryVisit = "INSERT INTO public.calendar_events(id,consecutivo_siggy,status,latitude,longitude,location_address) VALUES ($1,'ORDINARY','pending',10.4,-75.5,'Sitio ficticio')";
    await db.query(ordinaryVisit, [uuid()]);
    await db.exec("SAVEPOINT ordinary_duplicate");
    await assert.rejects(db.query(ordinaryVisit, [uuid()]), /ya tiene una actividad agendada/);
    await db.exec("ROLLBACK TO SAVEPOINT ordinary_duplicate");
    await db.exec("ROLLBACK");
    console.log("Accepted quotation bridge passed: two linked assignments, one request, retry, conflict rollback and technical rescheduling after the Ludica handoff.");
    const preparations = await rpc("quotation_logistics_inbox", []);
    assert.ok(preparations.some(row => row.id === dual));
    assert.ok(!preparations.some(row => row.id === awaitingAcceptance));
    assert.equal(await rpc("claim_quotation_logistics_mail", [awaitingAcceptance]), null);
    const claimedMail = await rpc("claim_quotation_logistics_mail", [dual]);
    assert.ok(claimedMail.code);
    assert.equal(await rpc("claim_quotation_logistics_mail", [dual]), null);
    await rpc("finish_quotation_logistics_mail", [dual, "mock-mail-receipt"]);
    await db.query("UPDATE public.quotation_logistics_mail SET last_attempt=now()-interval '1 minute' WHERE quote_id=$1", [dual]);
    assert.equal(await rpc("claim_quotation_logistics_mail", [dual]), null);
    const blank = await rpc("open_quotation_logistics", [dual]);
    assert.equal(blank.revision, 0);
    assert.deepEqual(blank.approved_transport, acceptedTransport);
    // Simulate a historical accepted snapshot that predates the new transport check.
    await db.exec("BEGIN; ALTER TABLE public.cotizaciones DISABLE TRIGGER validate_confirmed_quotation_transport; ALTER TABLE public.cotizaciones DISABLE TRIGGER protect_dispatched_budget_quote");
    await db.query("UPDATE public.cotizaciones SET costo_transporte=1 WHERE id=$1", [dual]);
    assert.deepEqual((await rpc("open_quotation_logistics", [dual])).approved_transport, { amount: null, items: [], needsReview: true });
    await db.query("UPDATE public.cotizaciones SET costo_transporte=$2,propuesta_economica_payload=jsonb_set(propuesta_economica_payload,'{matriz_presupuesto,rows,0,transportDestination}',to_jsonb('10.4000000,-75.5000000'::text)) WHERE id=$1", [dual, acceptedTransport.amount]);
    assert.deepEqual((await rpc("open_quotation_logistics", [dual])).approved_transport, { amount: null, items: [], needsReview: true });
    await db.exec("ROLLBACK");
    assert.equal(blank.preparation.materials.length, 1);
    assert.equal(blank.preparation.materials[0].id, "material");
    await assert.rejects(rpc("open_quotation_logistics", [awaitingAcceptance]), /no está disponible/);
    const preparation = { materials: [{ id: "test", name: "Insumo", needed: 10, stock: null, unitCost: 1000 }],
      commitments: [], access: { affiliation: true, requirements: "Test authorized entry requirements" } };
    const saveLogistics = (revision, payload, action, reference = "") =>
      rpc("save_quotation_logistics", [dual, revision, JSON.stringify(payload), action, reference]);
    const unsupplied = await saveLogistics(0, preparation, "save");
    assert.deepEqual((await rpc("open_quotation_logistics", [dual])).approved_transport, acceptedTransport);
    await assert.rejects(saveLogistics(0, preparation, "save"), /Otro usuario/);
    await assert.rejects(saveLogistics(unsupplied.revision, preparation, "request"), /existencia verificada/);
    preparation.materials[0].stock = 3;
    const supplied = await saveLogistics(unsupplied.revision, preparation, "save");
    const pendingPurchase = await saveLogistics(supplied.revision, preparation, "request");
    assert.equal(pendingPurchase.purchase_status, "requested");
    await assert.rejects(saveLogistics(pendingPurchase.revision, preparation, "pay", "123"), /estado/);
    await assert.rejects(saveLogistics(pendingPurchase.revision, { ...preparation, materials: [] }, "save"), /quedan fijados/);
    await session(tech, "authenticated");
    await assert.rejects(rpc("open_quotation_logistics", [dual]), /no está disponible/);
    await session(admin, "authenticated");
    const approvedPurchase = await saveLogistics(pendingPurchase.revision, preparation, "approve");
    const paid = await saveLogistics(approvedPurchase.revision, preparation, "pay", "Comprobante 100");
    assert.equal(paid.purchase_status, "paid");
    assert.equal(paid.payment_reference, "Comprobante 100");
    assert.equal(paid.approved_by, admin);
    const packet = await rpc("quotation_access_packet", [dual, paid.revision]);
    assert.ok(packet.email);
    assert.equal(packet.access.requirements, "Test authorized entry requirements");
    assert.equal(await rpc("quotation_access_packet", [dual, pendingPurchase.revision]), null);
    const claimAccess = (digest) => rpc("claim_quotation_access_mail", [dual, paid.revision, admin, digest]);
    const packetHash = "c".repeat(64);
    assert.equal(await claimAccess(packetHash), "claimed");
    assert.equal(await claimAccess(packetHash), "pending");
    assert.equal(await claimAccess("d".repeat(64)), "different");
    await rpc("finish_quotation_access_mail", [dual, paid.revision, "mock-access-receipt"]);
    assert.equal(await claimAccess(packetHash), "recorded");
    await assert.rejects(rpc("delete_quotation_draft", ["DUAL"]), /Solo se pueden eliminar borradores/);
    const disposable = uuid();
    const insertDisposable = () => db.query("INSERT INTO public.cotizaciones(id,codigo_consecutivo,estado,linea_operativa) VALUES ($1,'DELETE-DRAFT','BORRADOR_IA','LUDICA_VIVENCIAL')", [disposable]);
    await insertDisposable();
    await session(tech, "authenticated");
    await assert.rejects(rpc("delete_quotation_draft", ["DELETE-DRAFT"]), /esta línea/);
    await session(admin, "authenticated");
    assert.equal(await rpc("delete_quotation_draft", ["DELETE-DRAFT"]), true);
    assert.equal(await rpc("delete_quotation_draft", ["DELETE-DRAFT"]), false);
    assert.deepEqual(await rpc("find_deleted_quotation_drafts", [["DELETE-DRAFT","DUAL"]]), ["DELETE-DRAFT"]);
    await assert.rejects(insertDisposable(), /fue eliminado/);
    const disposableVersion = await rpc("create_quotation_version", ["VERSION-ROOT"]);
    assert.equal(disposableVersion.estado, "BORRADOR_IA");
    assert.equal(await rpc("delete_quotation_draft", [disposableVersion.codigo_consecutivo]), true);
    const remainingVersions = (await db.query("SELECT code,status FROM public.quotation_version_history('VERSION-ROOT')")).rows;
    assert.ok(remainingVersions.some(row => row.code === "VERSION-ROOT" && row.status === "DESPACHADO"));
    assert.ok(!remainingVersions.some(row => row.code === disposableVersion.codigo_consecutivo));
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
    assert.deepEqual(
      (await page(null, null, "entries")).rows.map(item => item.id).sort(),
      [quote, individual].sort(),
    );
    await assert.rejects(page(null, null, "entries", "", worker), /coordinaci/);
    await require("./check-facilitator-calendar-db.cjs")(db, {
      session,
      admin,
      worker,
      person,
      data,
      event,
    });
    const surveyHash = "a".repeat(64), newSurveyHash = "b".repeat(64);
    const survey = (action, value = "") => rpc("manage_technical_satisfaction", [project, visit, action, value]);
    await session(worker);
    await db.query("UPDATE public.technical_workspaces SET payload=jsonb_set(payload,'{executions}','[]') WHERE id=$1", [project]);
    await assert.rejects(survey("issue", surveyHash), /ejecución/);
    await db.query("UPDATE public.technical_workspaces SET payload=jsonb_set(payload,'{executions}',$2::jsonb) WHERE id=$1", [
      project, JSON.stringify([{ assignmentId: visit, outcome: "completed" }]),
    ]);
    await assert.rejects(rpc("manage_technical_satisfaction", [project, uuid(), "view", ""]), /denegado/);
    await survey("issue", surveyHash);
    await survey("issue", newSurveyHash);
    assert.equal(await rpc("technical_satisfaction_link", [surveyHash, null]), null);
    assert.deepEqual(await rpc("technical_satisfaction_link", [newSurveyHash, null]), { company: "Test only", title: "Isolated project", answered: false });
    await assert.rejects(rpc("technical_satisfaction_link", [newSurveyHash, JSON.stringify({ quality: 5, usefulness: 4, complaint: true, comment: " " })]), /calificaciones/);
    const answer = { quality: 2, usefulness: 3, complaint: true, comment: " Test complaint " };
    await rpc("technical_satisfaction_link", [newSurveyHash, JSON.stringify(answer)]);
    await rpc("technical_satisfaction_link", [newSurveyHash, JSON.stringify({ ...answer, quality: 5 })]);
    const result = await survey("view");
    assert.deepEqual(result.response, { ...answer, comment: "Test complaint" });
    assert.ok(!("token_hash" in result));
    await assert.rejects(survey("issue", surveyHash), /respondida/);
    await assert.rejects(survey("resolve", "Test response"), /resolver/);
    const complaint = await db.query("SELECT recipient_user_id FROM public.technical_notifications WHERE kind='satisfaction_complaint' AND subject_id=$1", [visit]);
    assert.ok(complaint.rows.some(row => row.recipient_user_id === worker));
    assert.ok(complaint.rows.some(row => row.recipient_user_id === admin));
    await assert.rejects(rpc("technical_satisfaction_summary", [project]), /denegado/);
    await session(admin);
    assert.deepEqual(await rpc("technical_satisfaction_summary", [project]), {
      issued: 1, responses: 1, quality: 2, usefulness: 3, openComplaints: 1,
    });
    assert.equal((await survey("resolve", "Test response")).resolution, "Test response");
    assert.equal((await rpc("technical_satisfaction_summary", [project])).openComplaints, 0);
    await session(tech);
    await db.query(
      "UPDATE public.app_user_access SET active=false WHERE user_id=$1",
      [tech],
    );
    await assert.rejects(page(), /activo/);
    for (const name of ["20261210000001_transport_fare_observations.sql", "20261210000002_transport_fare_consistency.sql"]) {
      await db.exec(fs.readFileSync(path.join("supabase/migrations", name), "utf8"));
    }
    const fareRoute = ["UberX", 10.4231, -75.54935, 10.42271, -75.53937];
    const fareHistory = async (route, page = 0) =>
      (await db.query("SELECT public.get_transport_fare_history($1,$2,$3,$4,$5,$6) AS history", [...route, page])).rows[0].history;
    const recordFare = async (amount, included) =>
      (await db.query("SELECT public.record_transport_fare($1,$2,$3,$4,$5,$6,$7) AS inserted", [...fareRoute, amount, included])).rows[0].inserted;
    await assert.rejects(fareHistory(fareRoute), /No tienes acceso/);
    await assert.rejects(recordFare(10000, true), /No tienes acceso/);
    await session(admin);
    for (const fare of [10000, 12000, 14000]) assert.equal(await recordFare(fare, true), true);
    assert.equal(await recordFare(14000, false), false);
    await db.exec(`
      INSERT INTO public.transport_fare_observations
        (id, provider, origin_lat, origin_lng, destination_lat, destination_lng, amount_cop, included, observed_at)
      SELECT gen_random_uuid(), 'UberX', 10.4231, -75.54935, 10.42271, -75.53937, 99999, false, now() + interval '1 second'
      FROM generate_series(1,55);
    `);
    const currentFares = await fareHistory(fareRoute);
    assert.equal(currentFares.count, 3);
    assert.equal(currentFares.average, 12000);
    assert.equal(currentFares.rows.length, 50);
    assert.ok(currentFares.rows.every(row => !row.included));
    assert.equal(currentFares.hasMore, true);
    assert.equal((await fareHistory(fareRoute, 1)).rows.length, 8);
    assert.equal((await fareHistory(["UberX", ...fareRoute.slice(3), ...fareRoute.slice(1, 3)])).count, 0);
    assert.equal((await fareHistory(["inDrive", ...fareRoute.slice(1)])).count, 0);
    await db.exec("ALTER TABLE public.cotizaciones ADD COLUMN IF NOT EXISTS subtotal_honorarios numeric");
    await db.exec(fs.readFileSync("supabase/migrations/20261210000003_quotation_hourly_personnel.sql", "utf8"));
    const hourlyQuote = uuid();
    const staffMatrix = { matriz_presupuesto: { reviewed: true, personnelHourlyRate: 40000,
      rows: [{ kind: "personal", description: "Facilitación", quantity: 3, unitCost: 60000, estimate: false,
        staff: { minutes: 90, hourlyRate: 40000, useQuoteDuration: true, useStandardRate: true } }] } };
    await db.query(`INSERT INTO public.cotizaciones
      (id,codigo_consecutivo,estado,linea_operativa,duracion_horas,subtotal_honorarios,costo_transporte,requires_financial_review,propuesta_tecnica_payload,propuesta_economica_payload)
      VALUES ($1,'HORAS-PERSONAL','BORRADOR_IA','LUDICA_VIVENCIAL',1.5,180000,0,false,'{"flujo_presupuesto":true}'::jsonb,$2::jsonb)`,
    [hourlyQuote, JSON.stringify(staffMatrix)]);
    await assert.rejects(db.query("UPDATE public.cotizaciones SET duracion_horas=2 WHERE id=$1", [hourlyQuote]), /horas y tarifa/);
    await assert.rejects(db.query("UPDATE public.cotizaciones SET subtotal_honorarios=60000 WHERE id=$1", [hourlyQuote]), /subtotal de honorarios/);
    await assert.rejects(db.query(`UPDATE public.cotizaciones SET propuesta_economica_payload =
      jsonb_set(propuesta_economica_payload,'{matriz_presupuesto,personnelHourlyRate}','30000') WHERE id=$1`, [hourlyQuote]), /horas y tarifa/);
    const exactStaff = { ...staffMatrix.matriz_presupuesto, rows: [{ ...staffMatrix.matriz_presupuesto.rows[0], unitCost: 60667,
      staff: { ...staffMatrix.matriz_presupuesto.rows[0].staff, minutes: 91 } }] };
    await db.query(`UPDATE public.cotizaciones SET subtotal_honorarios=182001, propuesta_tecnica_payload=$2::jsonb,
      propuesta_economica_payload=$3::jsonb WHERE id=$1`, [hourlyQuote,
      JSON.stringify({ flujo_presupuesto: true, empresa_usuaria: { duracion_total_horas: 91 / 60 } }),
      JSON.stringify({ matriz_presupuesto: exactStaff })]);
    console.log(
      "Technical SQL runtime passed: quotation revision history, mixed acceptance with ARL, technical handoff, cursor pagination/search/privacy, calendar/project atomic rollback, conflict protection, shared movements, retained calendar status/cancellation reason, review deadlines from dispatch, explicit rejection, approved reports, versioned 011 plans and deduplicated overdue notices. Isolated dependency schema and selected policy composition; real Supabase Auth/Storage APIs, complete legacy policies, email and device synchronization not exercised.",
    );
  } finally {
    await db.close();
  }
})().catch((error) => {
  console.error(error.stack || error.message);
  process.exitCode = 1;
});
