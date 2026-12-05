import { randomInt } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";

const folder = new URL("../../tmp/siggy-qa/", import.meta.url);
const local = "http://127.0.0.1:56321";
const keys = JSON.parse(readFileSync(new URL("keys.json", folder), "utf8"));
if (keys.API_URL !== local || !keys.SERVICE_ROLE_KEY || !keys.ANON_KEY) throw new Error("Se requiere el Supabase local de SIGGY QA.");
const options = { auth: { persistSession: false, autoRefreshToken: false } };
const admin = createClient(local, keys.SERVICE_ROLE_KEY, options);
const credentialFile = new URL("accesos.txt", folder);
const roles = [
  ["d", "Dirección", "gerencia_general"],
  ["o", "Operaciones", "admin_operaciones"],
  ["l", "Línea A", "ludica_vivencial"],
  ["t", "Línea B", "tecnica_higiene"],
  ["fa", "Facilitador A", "facilitador_externo"],
  ["fb", "Facilitador B", "facilitador_externo"]
];
const previous = existsSync(credentialFile) ? readFileSync(credentialFile, "utf8") : "";
const accounts = roles.map(([alias, profile, role]) => {
  const email = `${alias}@example.test`;
  const known = previous.match(new RegExp(`Correo: ${alias}@example\\.test\\r?\\nContraseña: (\\S+)`))?.[1];
  return { alias, profile, role, email, password: known ?? `Prueba${randomInt(1000, 10000)}Qa` };
});
writeFileSync(credentialFile, [
  "SIGGY QA · USO LOCAL", "https://localhost:5188", "",
  ...accounts.flatMap(account => [account.profile, `Correo: ${account.email}`, `Contraseña: ${account.password}`, ""])
].join("\n"), { mode: 0o600 });

async function take(promise, stage) {
  const result = await promise;
  if (result.error) throw new Error(`${stage}: ${result.error.message}`);
  return result.data;
}

function samplePdf() {
  const text = "BT /F1 18 Tf 55 740 Td (SIGGY QA - SOPORTE FICTICIO) Tj 0 -30 Td (Sin validez operativa, tributaria ni comercial.) Tj ET";
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>",
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
    `<< /Length ${text.length} >>\nstream\n${text}\nendstream`
  ];
  let pdf = "%PDF-1.4\n";
  const offsets = objects.map((object, index) => {
    const offset = pdf.length;
    pdf += `${index + 1} 0 obj\n${object}\nendobj\n`;
    return String(offset).padStart(10, "0") + " 00000 n \n";
  });
  return Buffer.from(pdf + `xref\n0 6\n0000000000 65535 f \n${offsets.join("")}trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${pdf.length}\n%%EOF\n`);
}
const pdf = samplePdf();
writeFileSync(new URL("soporte-ficticio.pdf", folder), pdf);
writeFileSync(new URL("evidencia-ficticia.png", folder), Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jTxQAAAAASUVORK5CYII=", "base64"));

const { users } = await take(admin.auth.admin.listUsers(), "Directorio local");
for (const account of accounts) {
  const existing = users.find(user => user.email === account.email);
  if (existing && existing.user_metadata?.siggy_qa !== true) throw new Error("El correo corresponde a una cuenta fuera de la semilla QA.");
  const { user } = existing
    ? { user: existing }
    : await take(admin.auth.admin.createUser({
      email: account.email, password: account.password, email_confirm: true,
      user_metadata: { display_name: `PRUEBA ${account.profile}`, siggy_qa: true }
    }), `Crear ${account.profile}`);
  account.id = user.id;
  await take(admin.from("app_user_access").upsert({
    user_id: user.id, role: account.role, display_name: `PRUEBA ${account.profile}`, active: true
  }), `Perfil de ${account.profile}`);
}

const buckets = await take(admin.storage.listBuckets(), "Almacenamiento");
if (!buckets.some(bucket => bucket.name === "siggy-qa-mail")) {
  await take(admin.storage.createBucket("siggy-qa-mail", { public: false }), "Buzón de QA");
}
const day = new Intl.DateTimeFormat("sv-SE", { timeZone: "America/Bogota", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
const period = day.slice(0, 7);
for (const account of accounts.filter(row => row.role === "facilitador_externo")) {
  const person = await take(admin.from("facilitadores").upsert({
    user_id: account.id, nombre_completo: `PRUEBA ${account.profile}`, documento_identidad: `QA-SIGGY-${account.alias}`,
    linea_operativa: account.alias === "fa" ? "MIXTA" : "LUDICA_VIVENCIAL",
    technical_level: account.alias === "fa" ? "INTERMEDIO" : "",
    especialidad: "Simulación de servicios SST", telefono: "0000000000",
    email: account.email, municipio_base: "Cartagena", tarifa_hora: 40000
  }, { onConflict: "documento_identidad" }).select("id").single(), "Ficha ficticia");
  account.facilitatorId = person.id;
  const object = `${account.id}/qa-pila-${period}.pdf`;
  await take(admin.storage.from("auditoria-operaciones").upload(object, pdf, { upsert: true, contentType: "application/pdf" }), "Soporte PILA ficticio");
  await take(admin.from("validaciones_seguridad_social").upsert({
    facilitador_id: person.id, periodo_mes_anio: period, numero_planilla_pila: `QA-PILA-${period}-${account.alias}`,
    soporte_pago_url: `storage://auditoria-operaciones/${object}`,
    verificado_por_operaciones: account.alias === "fa", bloqueado_para_servicio: account.alias === "fb"
  }, { onConflict: "facilitador_id,periodo_mes_anio", ignoreDuplicates: true }), "PILA de prueba");
}

await take(admin.from("zonas_transporte").upsert({
  codigo_zona: "QA-CTG", nombre_zona: "PRUEBA Cartagena", municipios_incluidos: ["Cartagena"],
  tarifa_base_transporte: 10000, proveedor_transporte_nombre: "PRUEBA Transporte", proveedor_telefono: "0000000000",
  proveedor_email_despacho: "logistica@example.test"
}, { onConflict: "codigo_zona" }), "Zona de transporte");
await take(admin.from("insumos_catalogo").upsert({
  sku: "QA-PAPEL", nombre_insumo: "PRUEBA Kit de tarjetas", unidad_medida: "kit", costo_unitario: 5000,
  proveedor_principal: "PRUEBA Bodega", proveedor_contacto_pedido: "bodega@example.test", stock_seguridad: 20
}, { onConflict: "sku" }), "Insumo de prueba");
await take(admin.from("dinamicas_ludicas").upsert({
  codigo_dinamica: "QA-PAUSAS", titulo: "PRUEBA Pausas activas", tematica_sst: "Pausas activas y autocuidado",
  duracion_sugerida_min: 60, espacio_requerido: "CERRADO", descripcion_metodologica: "Actividad ficticia para probar la planeación lúdica.",
  objetivo_pedagogico: "Practicar pausas activas en un caso de prueba.", tarifa_sura_base: 80000, tarifa_particular_base: 100000
}, { onConflict: "codigo_dinamica" }), "Catálogo lúdico");
await take(admin.from("servicios_tecnicos_no_ludicos").upsert({
  codigo_servicio: "QA-DIAGNOSTICO", titulo_servicio: "PRUEBA Diagnóstico SST", categoria_normativa: "Gestión SST",
  norma_legal_aplicable: "Referencia ficticia para QA", alcance_tecnico: "Diagnóstico y entrega de un informe ficticio.",
  entregables_documentales: ["Informe de prueba"], perfil_profesional_requerido: "Consultor QA", horas_minimas: 2,
  tarifa_hora_sura: 80000, tarifa_hora_particular: 100000
}, { onConflict: "codigo_servicio" }), "Catálogo técnico");
await take(admin.from("inventario_tecnologico").upsert({
  codigo_activo: "QA-TAB-01", nombre_dispositivo: "PRUEBA Tableta", tipo_tecnologia: "TABLET_EVALUACION",
  marca_modelo: "Equipo ficticio", serial: "QA-SERIE-01", codigo_qr: "QA-QR-01",
  ubicacion_actual: "PRUEBA Bodega", creado_por: "SIGGY QA"
}, { onConflict: "codigo_activo", ignoreDuplicates: true }), "Activo de prueba");

const outcomes = [];
for (const account of accounts) {
  const publicClient = createClient(local, keys.ANON_KEY, options);
  await take(publicClient.auth.signInWithPassword({ email: account.email, password: account.password }), `Ingreso de ${account.profile}`);
  const access = await take(publicClient.rpc("get_my_app_access"), `Permisos de ${account.profile}`);
  if (access.role !== account.role || !access.active ||
    (account.facilitatorId && access.facilitator_id !== account.facilitatorId)) throw new Error(`Permiso inesperado para ${account.profile}`);
  outcomes.push(account.profile);
}
console.log(JSON.stringify({ accounts: outcomes, period, url: "https://localhost:5188" }));
