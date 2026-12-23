const fs = require("node:fs");
const assert = require("node:assert/strict");
const { PGlite } = require("../tmp/technical-db-runtime/node_modules/@electric-sql/pglite");

async function check() {
  const db = new PGlite();
  const value = async (sql, args = []) => (await db.query(sql, args)).rows[0].result;
  try {
    await db.exec(`
      create role anon; create role authenticated; create role service_role;
      create schema auth; create schema storage;
      create function auth.uid() returns uuid language sql as $$ select '11111111-0000-4000-8000-000000000001'::uuid $$;
      create function public.current_app_role() returns text language sql as $$ select current_setting('test.role', true) $$;
      create function public.app_can_use_line(text) returns boolean language sql as $$ select current_setting('test.role') <> 'tecnica_higiene' $$;
      create function public.quotation_accepted(uuid) returns boolean language sql as $$ select true $$;
      create table public.empresas(id uuid primary key default gen_random_uuid(), nit text unique, nombre_razon_social text, contacto_email text, canal text, activo boolean default true,
        municipio_predeterminado text, direccion text, contacto_nombre text, contacto_telefono text);
      create table public.technical_workspaces(id uuid primary key,payload jsonb);
      create table public.cotizaciones(id uuid primary key, codigo_consecutivo text, empresa_id uuid, estado text, linea_operativa text, requires_financial_review boolean,
        base_gravable numeric, valor_iva numeric, subtotal_operativo numeric);
      create table storage.objects(bucket_id text, name text);
      create table storage.buckets(id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
      create function storage.foldername(text) returns text[] language sql as $$ select string_to_array($1,'/') $$;
      set test.role='admin_operaciones';
    `);
    await db.exec(
      fs.readFileSync("supabase/migrations/20261215000001_service_clients_and_resources.sql", "utf8"),
    );
    await db.exec(fs.readFileSync("supabase/migrations/20261216000001_technical_company_details.sql", "utf8"));
    await db.exec(fs.readFileSync("supabase/migrations/20261219000005_work_center_links.sql", "utf8"));
    await db.exec("ALTER TABLE public.cotizaciones ADD COLUMN propuesta_economica_payload jsonb");
    await db.exec(fs.readFileSync("supabase/migrations/20261221000009_service_team_hours.sql","utf8"));
    const library = fs.readFileSync("supabase/migrations/20261223000012_line_activity_library.sql","utf8");
    await db.exec(library.split("-- Personal labels")[0]+"COMMIT;");
    const companyData = { name: "Ficha técnica de prueba", nit: "901001", email: "contacto@example.test", kind: "Empresa",
      municipality: "Cartagena", address: "Dirección ficticia", contactName: "Contacto ficticio",
      contactPosition: "Coordinación", contactPhone: "5550100", billingEmail: "facturas@example.test" };
    const saveCompany = (id, fields) => value("select save_technical_company($1,$2) as result", [id, JSON.stringify(fields)]);
    const company = await saveCompany(null, companyData);
    assert.equal(company.details.billingEmail, companyData.billingEmail);
    assert.equal(company.details.municipality, "Cartagena");
    await assert.rejects(saveCompany(null, { ...companyData, nit: "901.001" }), /registrado/);
    const editedCompany = await saveCompany(company.id, { ...companyData, nit: "999999", contactPosition: "Dirección" });
    assert.equal(editedCompany.nit, companyData.nit);
    assert.equal(editedCompany.details.contactPosition, "Dirección");
    await assert.rejects(saveCompany(company.id, { ...companyData, billingEmail: "incompleto" }), /facturación/);
    assert.equal(await value("select has_function_privilege('anon','public.technical_company_details(uuid)','execute') as result"), false);
    const register = (nit) =>
      value("select register_service_company('Prueba',$1,'prueba@example.test','Empresa') as result", [nit]);
    const payer = await register("900001");
    const beneficiary = await register("900002");
    await assert.rejects(register("900.002"), /registrado/);
    await db.query("select approve_service_company($1,'prueba@example.test')", [payer]);
    assert.equal(
      await value("select approved as result from service_companies() where id=$1", [payer]),
      true,
    );
    const quoteId = crypto.randomUUID();
    const id = crypto.randomUUID();
    await db.query(
      "insert into cotizaciones values($1,'CONTROL',$2,'DESPACHADO','LUDICA_VIVENCIAL',false,1200000,228000,1000000)",
      [quoteId, beneficiary],
    );
    const input = {
      payer,
      beneficiary,
      kind: "project",
      service_type: "Formación",
      description: "Caso de prueba",
      resource: 1000000,
      hours: 8,
      base: 1200000,
      vat: 228000,
      withholding_pct: 5, modality:"Programa anual",
    };
    const authorize = (data) =>
      value("select authorize_service_brief('CONTROL',null,$1::jsonb) as result", [JSON.stringify(data)]);
    const scope = await value("select quotation_service_scope('CONTROL',$1::jsonb) as result", [
      JSON.stringify({ ...input, revision: 0 }),
    ]);
    assert.equal(scope.payer, payer);
    assert.equal(scope.modality,input.modality);
    assert.equal(await value("select payer as result from service_work_links()"),payer);
    assert.equal(scope.base, undefined);
    await assert.rejects(authorize(input), /alcance/);
    input.revision = scope.revision;
    await assert.rejects(authorize({ ...input, resource: 1000001 }), /supera/);
    await assert.rejects(authorize({ ...input, beneficiary: payer }), /usuaria/);
    await assert.rejects(authorize({ ...input, base: 1 }), /cambiaron/);
    const crew=(quantity,minutes)=>({kind:"personal",quantity,staff:{minutes}});
    const matrix=rows=>({reviewed:true,rows});
    const minutes=rows=>value("select public.service_team_minutes($1::jsonb)::int as result",[JSON.stringify(matrix(rows))]);
    assert.equal(await minutes([crew(2,91),crew(1,9),{kind:"material"}]),191);
    assert.equal(await minutes([crew(1,20),{kind:"personal",quantity:1}]),null);
    await db.query("update cotizaciones set propuesta_economica_payload=$1::jsonb where id=$2",
      [JSON.stringify({matriz_presupuesto:matrix([crew(2,240)])}),quoteId]);
    await assert.rejects(authorize({...input,hours:8.0001}),/horas de personal/);
    const approved = await authorize(input);
    assert.equal(approved.payer, payer);
    assert.equal(approved.modality,input.modality);
    assert.equal(await value("select count(*)::int as result from service_work_links() where beneficiary=$1",[beneficiary]),1);
    assert.equal(approved.vat, 228000);
    await assert.rejects(authorize(input), /ya fue confirmado/);
    await assert.rejects(
      db.exec("update cotizaciones set valor_iva=1 where codigo_consecutivo='CONTROL'"),
      /recursos autorizados/,
    );
    const directId = crypto.randomUUID();
    const direct = {
      core: { kind: "single", companyNit: "900002", quoteId: null },
      state: "planning",
      periods: [],
      assignments: [],
      executions: [],
    };
    await db.query("insert into technical_workspaces values($1,$2)", [directId, JSON.stringify(direct)]);
    const manual = (data) =>
      value("select authorize_service_brief('', $1, $2::jsonb) as result", [directId, JSON.stringify(data)]);
    await assert.rejects(
      manual({ ...input, kind: "single", vatPct: 19, withholding_pct: 25 }),
      /check constraint/,
    );
    const directBrief = await manual({ ...input, kind: "single", vatPct: 19 });
    assert.equal(directBrief.vat, 228000);
    assert.equal(directBrief.beneficiary, beneficiary);
    const centsId = crypto.randomUUID();
    await db.query("insert into technical_workspaces values($1,$2)", [centsId, JSON.stringify(direct)]);
    const centsBrief = resource => value("select authorize_service_brief('', $1, $2::jsonb) as result",
      [centsId,JSON.stringify({...input,kind:"single",base:100002.2,vatPct:2.5,withholding_pct:2.5,resource})]);
    await assert.rejects(centsBrief(97502.15), /check constraint/);
    const limit = await centsBrief(97502.14);
    assert.equal(limit.vat,2500.06);
    assert.equal(limit.resource,97502.14);
    const project = {
      core: { quoteId, kind: "project", companyNit: "900002" },
      periods: [
        {
          id: "enero",
          approved: true,
          authorizedAmount: 1000000,
          reserveAmount: 50000,
          fixedCosts: 150000,
          expenseLines: [{ label: "Materiales", quantity: 3, amount: 50000 }],
        },
      ],
      assignments: [
        { id: "a", hours: 3, hourlyPay: 100000 },
        { id: "b", hours: 5, hourlyPay: 100000 },
      ],
      executions: [],
    };
    await db.query("insert into technical_workspaces values($1,$2)", [id, JSON.stringify(project)]);
    await db.exec("set test.role='tecnica_higiene'");
    assert.equal((await value("select get_service_brief('CONTROL',null) as result")).hours, 8);
    const visible = await value("select get_service_brief('', $1) as result", [id]);
    assert.equal(visible.resource, 1000000);
    assert.equal(visible.base, undefined);
    assert.equal(visible.withholding_pct, undefined);
    await assert.rejects(authorize(input), /comercial/);
    const update = () =>
      db.query("update technical_workspaces set payload=$1 where id=$2", [JSON.stringify(project), id]);
    project.periods[0].expenseLines[0].amount = 20000;
    await assert.rejects(update(), /desglose/);
    project.periods[0].expenseLines[0].amount = 50000;
    project.finance = [{ type: "expense", amount: 1000001, status: "paid" }];
    await assert.rejects(update(), /pagos superan/);
    project.finance.push({ type: "additional_resource", amount: 1, status: "paid" });
    await update();
    project.assignments[1].hours = 6;
    await assert.rejects(update(), /horas/);
    project.assignments[1].hours = 5;
    project.assignments[1].hourlyPay = 100001;
    await assert.rejects(update(), /recurso/);
    project.assignments[1].status = "cancelled";
    project.executions.push({ assignmentId: "b", review: "approved", recognizedHours: 2 });
    project.assignments.push({ id: "c", hours: 4, hourlyPay: 10000 });
    await assert.rejects(update(), /horas/);
    project.assignments[2].hours = 3;
    await update();
    await db.exec("set test.role='facilitador_externo'");
    assert.equal(await value("select count(*)::int as result from service_companies()"), 0);
    assert.equal(await value("select count(*)::int as result from service_work_links()"),0);
    await assert.rejects(value("select get_service_brief('', $1) as result", [id]), /restringido/);
    console.log(
      "OK: clientes, aprobación, proyección por perfil, costos, dos consultores y horas reconocidas.",
    );
  } finally {
    await db.close();
  }
}
check().catch((error) => {
  console.error(error.message, error.where || "");
  process.exitCode = 1;
});
