// Actual JS Supabase SDK -> isolated PostgreSQL -> canonical wire rows. No network.
const assert = require("node:assert/strict"),
  fs = require("node:fs"),
  path = require("node:path"),
  Module = require("node:module");
const { createClient } = require("@supabase/supabase-js"),
  esbuild = require("esbuild");
const {
  PGlite,
} = require("../tmp/technical-db-runtime/node_modules/@electric-sql/pglite");
const user = "00000000-0000-4000-8000-000000000601",
  person = "00000000-0000-4000-8000-000000000602";
const eventId = "00000000-0000-4000-8000-000000000603",
  requestId = "00000000-0000-4000-8000-000000000604";
const companyId = "00000000-0000-4000-8000-000000000605";
const store = new Map(),
  pending = new Map(),
  cache = new Map();
global.localStorage = {
  getItem: (k) => store.get(k) ?? null,
  setItem: (k, v) => store.set(k, v),
  removeItem: (k) => store.delete(k),
};
global.CustomEvent = class {
  constructor(type, init) {
    this.type = type;
    this.detail = init?.detail;
  }
};
let client;
function load(relative) {
  const filename = path.resolve(relative);
  if (cache.has(filename)) return cache.get(filename).exports;
  const mod = new Module(filename);
  mod.paths = Module._nodeModulePaths(process.cwd());
  cache.set(filename, mod);
  const native = mod.require.bind(mod);
  mod.require = (name) => {
    if (name.endsWith("/lib/supabase"))
      return {
        getSupabaseClient: () => client,
        isLiveSupabaseConfigured: () => true,
        hasCloudSession: async () =>
          !!(await client.auth.getSession()).data.session,
      };
    if (name.endsWith("/localPersistence"))
      return {
        readLocalRecords: async () => [...pending.values()],
        deleteLocalRecord: async (k) => pending.delete(k),
        writeLocalRecord: async (k, v) => pending.set(k, v),
      };
    if (name.startsWith(".")) {
      const p = path.resolve(path.dirname(filename), name);
      for (const v of [p, p + ".ts"])
        if (fs.existsSync(v) && v.endsWith(".ts")) return load(v);
    }
    return native(name);
  };
  mod._compile(
    esbuild.transformSync(fs.readFileSync(filename, "utf8"), {
      loader: "ts",
      format: "cjs",
    }).code,
    filename,
  );
  return mod.exports;
}
(async () => {
  const db = new PGlite();
  try {
    await db.exec(`CREATE ROLE anon; CREATE ROLE authenticated; CREATE SCHEMA auth;
      CREATE FUNCTION public.uuid_generate_v4() RETURNS uuid LANGUAGE sql AS $$ SELECT gen_random_uuid() $$;
      CREATE TABLE auth.users(id uuid PRIMARY KEY);
      CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql AS $$ SELECT '${user}'::uuid $$;
      CREATE FUNCTION public.current_app_role() RETURNS text LANGUAGE sql AS $$ SELECT 'admin_operaciones'::text $$;
      CREATE TABLE public.facilitadores(id uuid PRIMARY KEY,user_id uuid,nombre_completo text);
      CREATE TABLE public.cotizaciones(id uuid PRIMARY KEY,codigo_consecutivo text UNIQUE);
      CREATE TYPE activity_category AS ENUM('ludica_arl','capacitacion','pausa_activa','reunion_coordinacion','inspeccion','auditoria','despacho');
      CREATE TYPE event_status AS ENUM('pending','scheduled','confirmed','in_progress','on_site','completed','cancelled');`);
    const core = fs.readFileSync(
      "supabase/migrations/20261026000004_calendar_and_logistics_integration.sql",
      "utf8",
    );
    await db.exec(
      core.slice(
        core.indexOf("CREATE TABLE IF NOT EXISTS public.client_companies"),
        core.indexOf("-- Also support a database"),
      ),
    );
    const mobile = fs.readFileSync(
      "supabase/migrations/20261030000007_shared_flutter_calendar.sql",
      "utf8",
    );
    await db.exec(
      mobile.slice(
        mobile.indexOf("ALTER TABLE public.calendar_events ADD COLUMN"),
        mobile.indexOf("CREATE TABLE IF NOT EXISTS public.profiles"),
      ),
    );
    await db.exec(`ALTER TABLE public.calendar_events ADD COLUMN activity_location jsonb, ADD COLUMN technical_workspace_id uuid, ADD COLUMN technical_activity_id uuid, ADD COLUMN technical_assignment_id uuid, ADD COLUMN change_reason text, ADD COLUMN updated_by text;
      CREATE TABLE public.activity_scheduling_requests(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),quote_code text UNIQUE,payload jsonb,state text DEFAULT 'pending',scheduled_event_id uuid REFERENCES public.calendar_events,created_at timestamptz DEFAULT now(),updated_at timestamptz DEFAULT now());`);
    await db.exec(
      mobile.slice(
        mobile.indexOf(
          "CREATE OR REPLACE FUNCTION public.normalize_calendar_identity()",
        ),
        mobile.indexOf("CREATE POLICY calendar_read_authorized"),
      ),
    );
    await db.exec(
      fs.readFileSync(
        "supabase/migrations/20261111000001_calendar_bridge_integrity.sql",
        "utf8",
      ),
    );
    await db.query("INSERT INTO auth.users VALUES($1)", [user]);
    await db.query("INSERT INTO public.facilitadores VALUES($1,$2,$3)", [
      person,
      user,
      "Canonical consultant",
    ]);
    await db.query(
      `INSERT INTO public.client_companies(id,company_name,arl_name,address,primary_contact_name) VALUES($1,'Isolated company','','Isolated point','Keep this contact')`,
      [companyId],
    );
    await db.query(
      `INSERT INTO public.cotizaciones VALUES(gen_random_uuid(),'ISOLATED-BRIDGE')`,
    );
    const response = (body, status = 200) =>
      new Response(JSON.stringify(body), {
        status,
        headers: { "content-type": "application/json" },
      });
    let holdRead,
      rejectMutation = false;
    const fetch = async (input, init = {}) => {
      const url = new URL(typeof input === "string" ? input : input.url),
        method = init.method || "GET",
        headers = new Headers(init.headers),
        body = init.body ? JSON.parse(init.body) : null;
      if (url.pathname.includes("/auth/v1/"))
        return response({
          access_token: "isolated.jwt.fixture",
          refresh_token: "fixture-refresh",
          token_type: "bearer",
          expires_in: 3600,
          user: {
            id: user,
            aud: "authenticated",
            email: "bridge@example.test",
            created_at: "2026-01-01T00:00:00Z",
            app_metadata: {},
            user_metadata: {},
          },
        });
      try {
        if (url.pathname.endsWith("/rpc/schedule_calendar_request")) {
          return response(
            (
              await db.query(
                "SELECT public.schedule_calendar_request($1::jsonb,$2) AS row",
                [JSON.stringify(body.p_event), body.p_quote_code],
              )
            ).rows[0].row,
          );
        }
        const table = url.pathname.split("/").pop();
        assert.ok(
          ["calendar_events", "activity_scheduling_requests"].includes(table),
          `Unexpected local endpoint ${table}`,
        );
        let found;
        if (method === "GET") {
          found = (
            await db.query(
              `SELECT to_jsonb(t) AS row FROM public.${table} t ORDER BY id`,
            )
          ).rows.map((r) => r.row);
          for (const [key, filter] of url.searchParams) {
            if (["select", "order", "offset", "limit"].includes(key)) continue;
            found = found.filter((row) => {
              const value = row[key];
              if (filter.startsWith("eq."))
                return String(value) === filter.slice(3);
              if (filter.startsWith("neq."))
                return String(value) !== filter.slice(4);
              if (filter.startsWith("lt."))
                return Date.parse(value) < Date.parse(filter.slice(3));
              if (filter.startsWith("gt."))
                return Date.parse(value) > Date.parse(filter.slice(3));
              return true;
            });
          }
          found = found.slice(
            Number(url.searchParams.get("offset") || 0),
            Number(url.searchParams.get("offset") || 0) +
              Number(url.searchParams.get("limit") || 1000),
          );
          if (holdRead) {
            const hold = holdRead;
            holdRead = null;
            await hold;
          }
        } else {
          if (rejectMutation)
            return response(
              { code: "42501", message: "Isolated write denied" },
              403,
            );
          const id = url.searchParams.get("id")?.slice(3),
            version = url.searchParams.get("updated_at");
          const keys = Object.keys(body || {});
          assert.ok(keys.every((k) => /^[a-z_]+$/.test(k)));
          const columns = keys.map((k) => `"${k}"`).join(",");
          if (method === "POST")
            found = (
              await db.query(
                `INSERT INTO public.${table}(${columns}) SELECT ${columns} FROM jsonb_populate_record(NULL::public.${table},$1::jsonb) RETURNING to_jsonb(${table}.*) AS row`,
                [JSON.stringify(body)],
              )
            ).rows.map((r) => r.row);
          else {
            const where =
              "id=$1::uuid" +
              (version
                ? ` AND updated_at IS NOT DISTINCT FROM $2::timestamptz`
                : "");
            const params = [
              id,
              ...(version
                ? [version === "is.null" ? null : version.slice(3)]
                : []),
            ];
            if (method === "PATCH") {
              params.push(JSON.stringify(body));
              found = (
                await db.query(
                  `UPDATE public.${table} SET (${columns})=(SELECT ${columns} FROM jsonb_populate_record(NULL::public.${table},$${params.length}::jsonb)) WHERE ${where} RETURNING to_jsonb(${table}.*) AS row`,
                  params,
                )
              ).rows.map((r) => r.row);
            } else
              found = (
                await db.query(
                  `DELETE FROM public.${table} WHERE ${where} RETURNING to_jsonb(${table}.*) AS row`,
                  params,
                )
              ).rows.map((r) => r.row);
          }
        }
        if (headers.get("accept")?.includes("vnd.pgrst.object"))
          return found.length === 1
            ? response(found[0])
            : response(
                { code: "PGRST116", message: "No matching current row" },
                406,
              );
        return response(found);
      } catch (error) {
        return response(
          { code: error.code || "ISOLATED_DB", message: error.message },
          400,
        );
      }
    };
    global.window = { dispatchEvent() {} };
    client = createClient(
      "https://isolated.supabase.test",
      "isolated-public-key",
      {
        global: { fetch },
        auth: {
          persistSession: false,
          autoRefreshToken: false,
          detectSessionInUrl: false,
        },
      },
    );
    await client.auth.signInWithPassword({
      email: "bridge@example.test",
      password: "isolated-test-password",
    });
    const account = load("src/lib/accountStorage.ts");
    account.setAccountScope(user, "admin_operaciones");
    const service = load("src/services/ludicaCalendarService.ts");
    const base = {
      id: eventId,
      title: "Web to Flutter",
      description: "Keep methodology",
      category: "ludica_arl",
      company_name_snapshot: "Isolated company",
      client_id: companyId,
      arl_name: "",
      location_name: "Isolated company",
      location_address: "Isolated point",
      latitude: 10.4,
      longitude: -75.5,
      activity_location: {
        latitude: 10.4,
        longitude: -75.5,
        label: "Isolated point",
        municipality: "Cartagena",
        source: "map",
      },
      start_time: "2030-11-15T13:00:00Z",
      end_time: "2030-11-15T14:30:00Z",
      facilitador_id: person,
      assigned_worker_id: user,
      assigned_worker_name: "Stale display label",
      status: "pending",
      is_recurring: true,
      recurrence_rule: "FREQ=WEEKLY",
      series_id: "shared-fixture-series",
      location_notes: "Keep access instructions",
      is_locked_by_admin: false,
    };
    const first = await service.saveLudicaCalendarEvent(
      base,
      [],
      "Web actor",
      "Create",
    );
    assert.equal(first.source, "cloud");
    assert.equal(first.event.assigned_worker_name, "Canonical consultant");
    assert.equal(first.event.facilitador_id, person);
    assert.equal(first.event.created_by, user);
    assert.ok(first.event.updated_at);
    const canonical = first.event;
    // Fixed fixture with sub-millisecond precision, read back through PostgreSQL.
    await db.exec(
      "ALTER TABLE public.calendar_events DISABLE TRIGGER aa_calendar_identity",
    );
    await db.query(
      "UPDATE public.calendar_events SET updated_at='2026-11-11T12:00:00.123456Z' WHERE id=$1",
      [eventId],
    );
    await db.exec(
      "ALTER TABLE public.calendar_events ENABLE TRIGGER aa_calendar_identity",
    );
    canonical.updated_at = (
      await db.query(
        "SELECT to_jsonb(t) AS row FROM calendar_events t WHERE id=$1",
        [eventId],
      )
    ).rows[0].row.updated_at;
    if (process.argv.includes("--verify-flutter")) {
      const output = JSON.parse(
        fs.readFileSync("tmp/flutter-calendar-bridge-output.json", "utf8"),
      );
      const fixture = JSON.parse(
        fs.readFileSync("scripts/fixtures/web-to-flutter.json", "utf8"),
      );
      const exactStamp = (value) =>
        value
          .replace(/\+00:00$/, "Z")
          .replace(
            /(?:\.(\d+))?Z$/,
            (_, fraction) => "." + (fraction || "").padEnd(6, "0") + "Z",
          );
      assert.equal(
        exactStamp(output.expectedVersion),
        exactStamp(fixture.event.updated_at),
        "Dart retains the precise database version",
      );
      await db.exec(
        "ALTER TABLE public.calendar_events DISABLE TRIGGER aa_calendar_identity",
      );
      await db.query(
        "UPDATE public.calendar_events SET updated_at=$1 WHERE id=$2",
        [output.expectedVersion, eventId],
      );
      await db.exec(
        "ALTER TABLE public.calendar_events ENABLE TRIGGER aa_calendar_identity",
      );
      const { data, error } = await client
        .from("calendar_events")
        .update(output.payload)
        .eq("id", eventId)
        .eq("updated_at", output.expectedVersion)
        .select()
        .single();
      assert.ifError(error);
      assert.equal(data.title, "Edited in Flutter");
      assert.equal(data.client_id, companyId);
      assert.equal(data.series_id, base.series_id);
      assert.equal(data.location_notes, base.location_notes);
      assert.equal(data.latitude, 10.45);
      assert.equal(data.longitude, -75.55);
      assert.equal(data.activity_location.municipality, "Cartagena");
      const loaded = await service.loadLudicaCalendar();
      assert.equal(
        loaded.events.find((e) => e.id === eventId).title,
        "Edited in Flutter",
      );
      await assert.rejects(
        service.saveLudicaCalendarEvent(
          {
            ...canonical,
            updated_at: output.expectedVersion,
            title: "Stale web overwrite",
          },
          [canonical],
          "Web",
          "Stale",
        ),
        /cambi|actualiza/i,
      );
      assert.equal(
        (
          await db.query("SELECT title FROM calendar_events WHERE id=$1", [
            eventId,
          ])
        ).rows[0].title,
        "Edited in Flutter",
      );
      console.log(
        "Cross-platform round trip passed: web SQL row -> Dart SDK update -> SQL -> web, with preserved fields and stale edit rejection.",
      );
      await client.auth.signOut({ scope: "local" });
      return;
    } else {
      fs.mkdirSync("scripts/fixtures", { recursive: true });
      fs.writeFileSync(
        "scripts/fixtures/web-to-flutter.json",
        JSON.stringify(
          {
            event: canonical,
            request: {
              id: requestId,
              quote_code: "ISOLATED-BRIDGE",
              state: "pending",
              payload: {
                id: "backlog-ISOLATED-BRIDGE",
                consecutivo_siggy: "ISOLATED-BRIDGE",
                title: "Shared pending request",
                category: "ludica_arl",
                company: "Isolated company",
                address: "Isolated point",
                activity_location: base.activity_location,
                durationMinutes: 90,
                arl: "",
                facilitatorId: person,
                facilitatorName: "Canonical consultant",
              },
            },
          },
          null,
          2,
        ),
      );
    }
    const newer = await service.saveLudicaCalendarEvent(
      { ...canonical, title: "Confirmed web edit" },
      [canonical],
      "Web",
      "Edit",
    );
    await assert.rejects(
      service.saveLudicaCalendarEvent(
        { ...canonical, title: "Stale edit" },
        [canonical],
        "Web",
        "Edit",
      ),
      /cambi|actualiza/i,
    );
    rejectMutation = true;
    await assert.rejects(
      service.deleteLudicaCalendarEvent(eventId, "Web", newer.event.updated_at),
      /No se elimin/,
    );
    rejectMutation = false;
    await service.deleteLudicaCalendarEvent(
      eventId,
      "Web",
      newer.event.updated_at,
    );
    assert.equal(
      (await service.loadLudicaCalendar()).events.some((e) => e.id === eventId),
      false,
      "A confirmed deletion is never resurrected as an unknown draft",
    );
    await db.query(
      "INSERT INTO public.activity_scheduling_requests(id,quote_code,payload) VALUES($1,$2,$3::jsonb)",
      [requestId, "ISOLATED-BRIDGE", "{}"],
    );
    const scheduled = await service.saveLudicaCalendarEvent(
      { ...base, id: requestId, consecutivo_siggy: "ISOLATED-BRIDGE" },
      [],
      "Web",
      "Schedule",
      "ISOLATED-BRIDGE",
    );
    assert.equal(scheduled.event.id, requestId);
    assert.equal(
      (await db.query("SELECT state FROM activity_scheduling_requests")).rows[0]
        .state,
      "scheduled",
    );
    await assert.rejects(
      service.saveLudicaCalendarEvent(
        {
          ...base,
          id: crypto.randomUUID(),
          consecutivo_siggy: "ISOLATED-BRIDGE",
        },
        [],
        "Other device",
        "Schedule",
        "ISOLATED-BRIDGE",
      ),
      /ya fue agendada|horario/i,
    );
    assert.equal(
      (await db.query("SELECT count(*)::int AS n FROM calendar_events")).rows[0]
        .n,
      1,
    );
    const retry = await service.saveLudicaCalendarEvent(
      { ...base, id: requestId, consecutivo_siggy: "ISOLATED-BRIDGE" },
      [],
      "Web",
      "Schedule",
      "ISOLATED-BRIDGE",
    );
    assert.equal(retry.event.id, requestId);
    // Dart sends null for the optional quote/Auth references. The database fills
    // those references from the quotation and the business facilitator record.
    // Retrying that identical native request must acknowledge the saved event.
    await db.exec(
      "INSERT INTO cotizaciones VALUES(gen_random_uuid(),'ISOLATED-NATIVE'); INSERT INTO activity_scheduling_requests(quote_code,payload) VALUES('ISOLATED-NATIVE','{}')",
    );
    const nativePayload = {
      ...base,
      id: crypto.randomUUID(),
      consecutivo_siggy: "ISOLATED-NATIVE",
      assigned_worker_id: null,
      cotizacion_id: null,
      created_by: null,
      start_time: "2030-11-16T13:00:00Z",
      end_time: "2030-11-16T14:30:00Z",
    };
    const nativeFirst = await client.rpc("schedule_calendar_request", {
      p_event: nativePayload,
      p_quote_code: "ISOLATED-NATIVE",
    });
    assert.ifError(nativeFirst.error);
    assert.equal(nativeFirst.data.assigned_worker_id, user);
    assert.ok(nativeFirst.data.cotizacion_id);
    const nativeRetry = await client.rpc("schedule_calendar_request", {
      p_event: nativePayload,
      p_quote_code: "ISOLATED-NATIVE",
    });
    assert.ifError(nativeRetry.error);
    assert.equal(nativeRetry.data.id, nativeFirst.data.id);
    const changedNative = await client.rpc("schedule_calendar_request", {
      p_event: { ...nativePayload, title: "A different request" },
      p_quote_code: "ISOLATED-NATIVE",
    });
    assert.match(changedNative.error?.message || "", /cambió/);
    await assert.rejects(
      db.query(
        "UPDATE activity_scheduling_requests SET state='pending',scheduled_event_id=NULL WHERE id=$1",
        [requestId],
      ),
      /ya fue agendada/,
    );
    // Force a constraint error after the request lock: the request stays pending.
    await db.exec(
      `INSERT INTO public.cotizaciones VALUES(gen_random_uuid(),'ISOLATED-ROLLBACK'); INSERT INTO public.activity_scheduling_requests(quote_code,payload) VALUES('ISOLATED-ROLLBACK','{}')`,
    );
    await assert.rejects(
      db.query("SELECT schedule_calendar_request($1::jsonb,$2)", [
        JSON.stringify({
          ...base,
          id: crypto.randomUUID(),
          end_time: base.start_time,
          consecutivo_siggy: "ISOLATED-ROLLBACK",
        }),
        "ISOLATED-ROLLBACK",
      ]),
    );
    assert.equal(
      (
        await db.query(
          "SELECT state FROM activity_scheduling_requests WHERE quote_code='ISOLATED-ROLLBACK'",
        )
      ).rows[0].state,
      "pending",
    );
    console.log(
      "Calendar connection checks passed: actual JS SDK, canonical identity/version, stale edits, confirmed deletions, transactional requests, conflicting clients, retry and SQL rollback. Isolated schema/transport; no production RLS or device network.",
    );
    await client.auth.signOut({ scope: "local" });
  } finally {
    await db.close();
  }
})().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
