const assert = require("node:assert/strict");
const { randomUUID } = require("node:crypto");
const fs = require("node:fs");
const { PGlite } = require("../tmp/technical-db-runtime/node_modules/@electric-sql/pglite");

(async () => {
  const db = new PGlite();
  try {
    await db.exec(`
      CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
      CREATE SCHEMA auth;
      GRANT USAGE ON SCHEMA auth TO authenticated;
      CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$
        SELECT NULLIF(current_setting('request.jwt.claim.sub',true),'')::uuid
      $$;
      CREATE TABLE public.app_user_access(user_id uuid PRIMARY KEY, role text, active boolean, display_name text);
      CREATE FUNCTION public.current_app_role() RETURNS text LANGUAGE sql SECURITY DEFINER STABLE AS $$
        SELECT role FROM public.app_user_access WHERE user_id=auth.uid() AND active
      $$;
      CREATE TABLE public.facilitadores(id uuid PRIMARY KEY,user_id uuid,documento_identidad text,
        nombre_completo text,linea_operativa text,especialidad text,licencia_sst_numero text,
        telefono text,email text,municipio_base text,tarifa_hora numeric,calificacion_promedio numeric,
        activo boolean,creado_en timestamptz,technical_level text);
      CREATE TABLE public.validaciones_seguridad_social(facilitador_id uuid,periodo_mes_anio text,
        numero_planilla_pila text,verificado_por_operaciones boolean,bloqueado_para_servicio boolean,eps_afiliada text,arl_afiliada text);
      CREATE TABLE public.calendar_events(facilitador_id uuid,assigned_worker_id uuid,start_time timestamptz,
        latitude double precision,longitude double precision,status text);
      CREATE TABLE public.cuentas_cobro_facilitadores(facilitador_id text,assigned_worker_id uuid,estado text);
      GRANT ALL ON public.facilitadores,public.validaciones_seguridad_social TO anon,authenticated;
      ALTER DEFAULT PRIVILEGES GRANT ALL ON TABLES TO authenticated;
      ALTER TABLE public.facilitadores ENABLE ROW LEVEL SECURITY;
      ALTER TABLE public.validaciones_seguridad_social ENABLE ROW LEVEL SECURITY;
      CREATE POLICY fac_read_public ON public.facilitadores FOR SELECT TO anon,authenticated USING(true);
      CREATE POLICY pila_read_public ON public.validaciones_seguridad_social FOR SELECT TO anon,authenticated USING(true);
    `);
    const migrate = name => db.exec(fs.readFileSync(`supabase/migrations/${name}.sql`, "utf8"));
    for (const name of ["20261207000001_consultant_banking_and_legal_profile", "20261207000002_facilitator_score_history",
      "20261209000001_protect_facilitator_payment_profiles", "20261209000002_authoritative_facilitator_scores"]) {
      await migrate(name);
    }

    const ops = randomUUID(), lane = randomUUID(), worker = randomUUID();
    const person = randomUUID(), other = randomUUID();
    await db.query(`INSERT INTO public.app_user_access VALUES
      ($1,'admin_operaciones',true,'Operaciones de prueba'),($2,'ludica_vivencial',true,'Línea A de prueba'),
      ($3,'facilitador_externo',true,'Facilitador de prueba')`, [ops,lane,worker]);
    await db.query(`INSERT INTO public.facilitadores(id,user_id,activo,nombre_completo,tarifa_hora,
      banco_nombre,numero_cuenta_bancaria,rut_numero,eps_nombre,arl_nombre,afp_nombre) VALUES
      ($1,$2,true,'Homónimo de prueba',30000,'Banco de prueba','PRUEBA-A','RUT-A','EPS','ARL','AFP'),
      ($3,NULL,true,'Homónimo de prueba',30000,'Banco de prueba','PRUEBA-B','RUT-B','EPS','ARL','AFP')`, [person,worker,other]);
    await db.query(`INSERT INTO public.validaciones_seguridad_social VALUES
      ($1,to_char(now() AT TIME ZONE 'America/Bogota','YYYY-MM'),'PILA-A',true,false,'EPS','ARL')`, [person]);
    await db.query(`INSERT INTO public.calendar_events VALUES
      ($1,$2,now()-interval '2 days',10.4,-75.5,'completed'),
      ($1,$2,now()-interval '1 day',10.4,-75.5,'pending'),
      ($1,$2,now()+interval '1 day',NULL,NULL,'pending'),
      ($3,NULL,now()+interval '2 days',10.4,-75.5,'pending')`, [person,worker,other]);
    await db.query(`INSERT INTO public.cuentas_cobro_facilitadores VALUES
      ($1,$2,'PAGADA'),($2,$2,'DEVUELTA')`, [person,worker]);

    const login = async (role, id) => {
      await db.exec(`RESET ROLE; SET ROLE ${role}`);
      await db.query("SELECT set_config('request.jwt.claim.sub',$1,false)", [id]);
    };
    const payment = async id => (await db.query("SELECT public.get_facilitator_payment_profiles($1) AS result", [id])).rows[0].result;
    const score = async id => (await db.query("SELECT public.get_facilitator_scores($1) AS result", [id])).rows[0].result[0];
    const record = (personId, actor) => db.query(`INSERT INTO public.facilitador_evaluaciones_log
      (facilitador_id,tipo,categoria,puntos,motivo,periodo,registrado_por,registrado_por_nombre)
      VALUES ($1,'INCUMPLIMIENTO','EJECUCION',9,'Prueba de evaluación','2023-02',$2,'Otro nombre')
      RETURNING periodo, registrado_por, registrado_por_nombre, puntos`, [personId,actor]);

    await login("anon", "");
    await assert.rejects(db.exec("SELECT numero_cuenta_bancaria FROM public.facilitadores"), /permission denied/);
    await assert.rejects(payment(person), /permission denied/);
    await login("authenticated", lane);
    assert.equal((await db.query("SELECT id FROM public.facilitadores")).rows.length, 2);
    await assert.rejects(db.exec("SELECT numero_cuenta_bancaria FROM public.facilitadores"), /permission denied/);
    await assert.rejects(db.exec("UPDATE public.facilitadores SET puntuacion_actual=100"), /permission denied/);
    assert.deepEqual(await payment(person), []);
    await assert.rejects(record(person,lane), /Solo Dirección y Operaciones/);
    const limited = await score(person);
    assert.equal(limited.score, 69);
    assert.deepEqual(limited.breakdown, []);

    await login("authenticated", worker);
    assert.deepEqual(await payment(other), []);
    assert.equal((await payment(null))[0].numero_cuenta_bancaria, "PRUEBA-A");
    assert.equal((await db.query("SELECT id FROM public.facilitadores")).rows.length, 1);
    await assert.rejects(score(person), /no puede/);

    await login("authenticated", ops);
    assert.equal((await payment(null)).length, 2);
    assert.equal((await score(person)).breakdown.length, 8);
    const recorded = (await record(person,worker)).rows[0];
    assert.equal(recorded.registrado_por, ops);
    assert.equal(recorded.registrado_por_nombre, "Operaciones de prueba");
    assert.equal(recorded.puntos, -9);
    assert.notEqual(recorded.periodo, "2023-02");
    assert.equal((await score(person)).score, 60);
    assert.equal((await score(person)).level, "EN_DESARROLLO");
    assert.equal((await score(other)).score, 44);
    await assert.rejects(db.query("SELECT public.update_facilitator_score_snapshot($1,100,'EN_OBSERVACION')", [person]), /does not exist/);
    console.log("Facilitator profiles and scores passed: column and row permissions, own profile, server-authored history, role limits, and canonical scores by identity.");
  } finally {
    await db.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
