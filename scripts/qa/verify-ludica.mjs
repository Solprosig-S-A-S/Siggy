import assert from "node:assert/strict";
import { randomInt, randomUUID } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";

const folder = new URL("../../tmp/siggy-qa/", import.meta.url);
const backend = "http://127.0.0.1:56321";
const keys = JSON.parse(readFileSync(new URL("keys.json", folder), "utf8"));
assert.equal(keys.API_URL, backend);
const options = { auth: { persistSession: false, autoRefreshToken: false } };
const admin = createClient(backend, keys.SERVICE_ROLE_KEY, options);
const credentials = readFileSync(new URL("accesos.txt", folder), "utf8");
const checks = [];
const isArl = process.argv.includes("--arl");
const channel = isArl ? "ARL_SURA" : "PARTICULAR";

async function take(promise, stage) {
  const { data, error } = await promise;
  if (error) {
    const response = error.context ? await error.context.json().catch(() => null) : null;
    throw new Error(`${stage}: ${response?.message ?? error.message}`);
  }
  return data;
}

async function signIn(alias) {
  const email = `${alias}@example.test`;
  const password = credentials.match(new RegExp(`Correo: ${alias}@example\\.test\\r?\\nContraseña: (\\S+)`))?.[1];
  assert.ok(password);
  const client = createClient(backend, keys.ANON_KEY, options);
  await take(client.auth.signInWithPassword({ email, password }), `Ingreso de ${alias}`);
  return client;
}

const [ludica, operations, facilitator, other] = await Promise.all(["l", "o", "fa", "fb"].map(signIn));
const customer = createClient(backend, keys.ANON_KEY, options);
const { facilitator_id: person } = await take(facilitator.rpc("get_my_app_access"), "Ficha de prueba");
const { data: { user } } = await facilitator.auth.getUser();
const caseNumber = randomInt(100000, 999999);
const code = `PRUEBA-QA-${caseNumber}`;
const companyName = `PRUEBA Empresa QA ${caseNumber}`;
const company = await take(operations.from("empresas").insert({
  nombre_razon_social: companyName, nit: `99${caseNumber}-1`, contacto_email: "empresa@example.test",
  canal: channel, gestor_sura_email: isArl ? "arl@example.test" : null
}).select("id").single(), "Empresa ficticia");
const title = "PRUEBA Pausas activas";
const location = { latitude: 10.406, longitude: -75.519, label: "PRUEBA Sede Cartagena", municipality: "Cartagena", source: "map" };
const quote = {
  codigo_consecutivo: code, empresa_id: company.id, facilitador_asignado_id: person,
  canal: channel, nombre_arl: isArl ? "PRUEBA ARL" : null, linea_operativa: "LUDICA_VIVENCIAL", tematica: title,
  espacio: "CERRADO", aforo: 20, duracion_horas: 1, municipio_destino: "Cartagena", activity_location: location,
  estado: "BORRADOR_IA", subtotal_honorarios: 40000, subtotal_insumos: 0, costo_transporte: 10000,
  subtotal_operativo: 50000, margen_comercial_porcentaje: 0, valor_margen_comercial: 0, base_gravable: 50000,
  iva_porcentaje: isArl ? 0 : 19, valor_iva: isArl ? 0 : 9500, total_propuesta: isArl ? 50000 : 59500, firewall_precios_verificado: true,
  requires_financial_review: false,
  propuesta_tecnica_payload: {
    flujo_presupuesto: true, titulo: title, objetivo: "Reconocer la importancia de las pausas.",
    metodologia: "Apertura con conversación y práctica guiada de autocuidado.",
    cronograma: [
      { minuto_inicio: 0, minuto_fin: 15, fase: "Apertura", descripcion_vivencial: "Reconocimiento" },
      { minuto_inicio: 15, minuto_fin: 60, fase: "Práctica", descripcion_vivencial: "Ejercicio guiado" }
    ]
  },
  propuesta_economica_payload: { tarifaHora: 40000, factorAforo: 1, matriz_presupuesto: { reviewed: true }, matriz_generada: "QA" }
};
const id = await take(ludica.rpc("save_app_quotation", { p_quote: quote }), "Borrador de Línea A");
assert.equal(await take(operations.rpc("save_app_quotation", { p_quote: quote }), "Presupuesto de Operaciones"), id);
checks.push("cotización nueva y relevo a Operaciones");

const pdfs = await take(operations.functions.invoke("render-pdf", { body: { cotizacion_id: id, variant: "1B" } }), "Generación de PDF");
for (const url of [pdfs.pdf_tecnico_url, pdfs.pdf_economico_url]) {
  const resource = new URL(url);
  assert.equal(resource.origin, "https://localhost:5188");
  const pdf = await fetch(backend + resource.pathname + resource.search);
  assert.equal(pdf.status, 200);
  assert.equal(Buffer.from(await pdf.arrayBuffer()).subarray(0, 5).toString(), "%PDF-");
}
checks.push("PDF técnico y financiero en Storage");

await take(operations.functions.invoke("dispatch-quote", {
  body: { cotizacion_id: id, snapshot_version: pdfs.snapshot_version, pdf_tecnico_url: pdfs.pdf_tecnico_url, pdf_economico_url: pdfs.pdf_economico_url }
}), "Despacho al buzón local");
const inbox = admin.storage.from("siggy-qa-mail");
const deliveries = (await take(inbox.list("", { limit: 100, sortBy: { column: "updated_at", order: "desc" } }), "Comprobante en el buzón"))
  .filter(entry => entry.name.includes(id) && !entry.name.includes("logistics"));
assert.equal(deliveries.length, isArl ? 2 : 1);
const messages = await Promise.all(deliveries.map(async entry =>
  JSON.parse(await (await take(inbox.download(entry.name), "Mensaje local")).text())
));
function respond(recipient, action) {
  const mail = messages.find(message => message.to.length === 1 && message.to[0] === recipient);
  const token = mail?.html.match(/#aceptar-cotizacion=([a-f0-9]{64})/)?.[1];
  assert.ok(token, "El buzón debe recibir el enlace de aceptación");
  return take(customer.functions.invoke("quote-acceptance", { body: { token, action } }), "Revisión del destinatario ficticio");
}
assert.equal((await respond("empresa@example.test", "view")).accepted, false);
assert.equal((await respond("empresa@example.test", "accept")).accepted, true);
if (isArl) {
  const partial = await take(ludica.from("activity_scheduling_requests").select("state").eq("quote_code", code).maybeSingle(), "Aceptación parcial");
  assert.equal(partial, null);
  assert.equal((await respond("arl@example.test", "accept")).accepted, true);
}
checks.push(isArl ? "despacho local, aceptación parcial y aceptación de la ARL ficticia" : "despacho local y aceptación por la empresa ficticia");

const request = await take(ludica.from("activity_scheduling_requests").select("state,payload").eq("quote_code", code).single(), "Por agendar");
assert.equal(request.state, "pending");
assert.equal(request.payload.category, "ludica_arl");
assert.equal(request.payload.technicalPlanning, false);
const day = new Intl.DateTimeFormat("sv-SE", { timeZone: "America/Bogota", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
const midnight = Date.parse(`${day}T00:00:00-05:00`);
const scheduled = await take(admin.from("calendar_events").select("start_time,end_time").eq("assigned_worker_id", user.id)
  .neq("status", "cancelled").gte("end_time", new Date(midnight).toISOString()), "Buscar un horario libre");
const start = Array.from({ length: 24 }, (_, hour) => midnight + hour * 3600000).find(time =>
  time + 3600000 <= Date.now() && scheduled.every(row => Date.parse(row.start_time) >= time + 3600000 || Date.parse(row.end_time) <= time)
);
assert.ok(start, "Se necesita una hora libre transcurrida hoy para probar la ejecución.");
const eventId = randomUUID();
await take(ludica.rpc("schedule_calendar_request", {
  p_quote_code: code, p_event: {
    id: eventId, consecutivo_siggy: code, title, category: "ludica_arl", company_name_snapshot: companyName,
    assigned_worker_id: user.id, facilitador_id: person, start_time: new Date(start).toISOString(), end_time: new Date(start + 3600000).toISOString(),
    location_address: location.label, activity_location: location, latitude: location.latitude, longitude: location.longitude,
    co_workers: [], status: "pending"
  }
}), "Programar desde Línea A");
const own = await take(facilitator.from("calendar_events").select("id").eq("id", eventId), "Agenda de Facilitador A");
const hidden = await take(other.from("calendar_events").select("id").eq("id", eventId), "Agenda de Facilitador B");
assert.equal(own.length, 1);
assert.equal(hidden.length, 0);
checks.push("agenda de Línea A e aislamiento entre facilitadores");

await take(facilitator.from("calendar_events").update({ status: "completed" }).eq("id", eventId).select("id").single(), "Marcar visita finalizada");
const work = await take(facilitator.rpc("get_my_calendar_work_items", { p_period: day.slice(0, 7) }), "Trabajo facturable del período");
const activity = work.find(item => item.event_id === eventId);
assert.ok(activity?.eligible, "La visita finalizada debe poder seleccionarse para cobro");

const acta = `${user.id}/qa/${code}-acta.pdf`;
const photo = `${user.id}/qa/${code}-foto.png`;
await take(facilitator.storage.from("auditoria-operaciones").upload(acta, readFileSync(new URL("soporte-ficticio.pdf", folder)), { contentType: "application/pdf" }), "Subir acta ficticia");
await take(facilitator.storage.from("dinamicas-galeria").upload(photo, readFileSync(new URL("evidencia-ficticia.png", folder)), { contentType: "image/png" }), "Subir fotografía ficticia");
const actaReference = `storage://auditoria-operaciones/${acta}`;
const evidence = await take(facilitator.rpc("rpc_registrar_evidencia_campo_facilitador", {
  p_cotizacion_id: id, p_facilitador_id: person, p_acta_asistencia_url: actaReference,
  p_fotos_ejecucion_urls: [`storage://dinamicas-galeria/${photo}`], p_observaciones_campo: "Evidencia ficticia del entorno QA"
}), "Presentar evidencias");
assert.equal(evidence.status, "EVIDENCIA_CAMPO_REGISTRADA");
checks.push("ejecución y evidencias privadas del facilitador");

const claim = {
  id: randomUUID(), numero_consecutivo: `COBRO-${code}`, facilitador_id: person, assigned_worker_id: user.id,
  periodo_mes_anio: day.slice(0, 7), estado: "RADICADA", total_horas: 1, total_honorarios: 40000,
  total_viaticos: 0, total_liquidado: 40000, detalles_actividades: [{ ...activity, tarifa_hora: 40000, subtotal: 40000 }],
  observaciones_facilitador: "Cuenta ficticia. Sin movimiento bancario."
};
await take(facilitator.from("cuentas_cobro_facilitadores").insert(claim), "Radicar cuenta ficticia");
const duplicate = await facilitator.from("cuentas_cobro_facilitadores").insert({
  ...claim, id: randomUUID(), numero_consecutivo: `DUP-${code}`
});
assert.ok(duplicate.error, "La misma ejecución debe quedar excluida de un segundo cobro");
await take(operations.from("cuentas_cobro_facilitadores").update({ estado: "DEVUELTA", motivo_observacion: "PRUEBA · Ajustar observación" }).eq("id", claim.id).select("id").single(), "Devolver cuenta para corrección");
await take(facilitator.from("cuentas_cobro_facilitadores").update({ estado: "RADICADA", observaciones_facilitador: "PRUEBA · Observación corregida" }).eq("id", claim.id).select("id").single(), "Volver a presentar");
await take(operations.from("cuentas_cobro_facilitadores").update({ estado: "APROBADA" }).eq("id", claim.id).select("id").single(), "Aprobar la cuenta de prueba");
const version = await take(facilitator.rpc("billing_acknowledgment", { p_claim: claim.id }), "Consultar liquidación");
const acknowledgment = await take(facilitator.rpc("billing_acknowledgment", { p_claim: claim.id, p_accept: true, p_version: version.version }), "Confirmar liquidación");
assert.ok(acknowledgment.acceptedAt);
checks.push("cuenta radicada, duplicado rechazado, devolución, corrección y aprobación");

const report = `storage://${new URL(pdfs.pdf_tecnico_url).pathname.split("/object/sign/")[1]}`;
const wrongReport = await operations.rpc("rpc_radicar_paquete_auditoria_sura", {
  p_cotizacion_id: id, p_acta_asistencia_url: actaReference, p_informe_pedagogico_url: actaReference
});
assert.match(wrongReport.error?.message ?? "", /informe técnico/);
const audit = await take(operations.rpc("rpc_radicar_paquete_auditoria_sura", {
  p_cotizacion_id: id, p_acta_asistencia_url: actaReference, p_informe_pedagogico_url: report
}), "Cerrar auditoría con PDF archivado");
assert.equal(audit.status, "AUDITORIA_REGISTRADA");
assert.equal(audit.external_submission, false);
assert.equal(audit.approval_reference, `SIGGY:${code}`);
checks.push("cierre interno con evidencia, PDF archivado y aceptación de prueba");
writeFileSync(new URL(isArl ? "resultado-ludica-arl.json" : "resultado-ludica.json", folder), JSON.stringify({ code, channel, checks }, null, 2));
console.log(JSON.stringify({ code, channel, checks }));
