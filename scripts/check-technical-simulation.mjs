import assert from "node:assert/strict";
import { createRequire } from "node:module";
const require = createRequire(new URL("../tmp/siggy-browser-test/package.json", import.meta.url));
const { chromium } = require("playwright-core");
import { readFileSync } from "node:fs";
const url = process.env.SIGGY_SIMULATION_TEST_URL || "http://127.0.0.1:5194/";
const target = new URL(url);
assert.ok(
  ["127.0.0.1", "localhost", "siggy-tecnica-pruebas.devsolprotech.workers.dev"].includes(target.hostname),
  "Solo se permite el simulador.",
);
const browser = await chromium.launch({ channel: "chrome", headless: true });
const context = await browser.newContext({ locale: "es-CO", viewport: { width: 1400, height: 900 } });
const page = await context.newPage();
const errors = [],
  outside = [];
page.on("pageerror", (e) => errors.push(e.message));
page.on("dialog", (d) => d.accept());
page.setDefaultTimeout(15000);
await context.route("**/*", (route) => {
  const target = new URL(route.request().url());
  if (target.origin === new URL(url).origin) return route.continue();
  outside.push(target.origin);
  return route.abort();
});
const button = (name, el = page) => el.getByRole("button", { name, exact: typeof name === "string" });
const work = page.locator(".service-book");
const field = (name, el = work) => el.getByLabel(name, { exact: typeof name === "string" });
const saved = () => work.getByText("Guardado en el simulador de este navegador.").waitFor();
const heading = "Caja de compensación y usuaria";
try {
  await page.goto(url, { waitUntil: "domcontentloaded" });
  await page.getByRole("heading", { name: "Simulador de Línea Técnica", exact: true }).waitFor();
  await button(heading).click();
  await work.getByText(/8 h · .*1.000.000/).waitFor();
  await work.locator("details input[name=start]").fill("2027-01-01");
  await work.locator("details input[name=end]").fill("2027-02-28");
  await work.locator("select[name=director]").selectOption({ index: 1 });
  await button("Recibir y planificar").click();
  await work.getByText(/Cliente pagador · Caja de compensación de prueba/).waitFor();
  await work.getByText("Alcance, diagnóstico e insumos de origen").click();
  await work.getByText(/Material de formación de prueba/).waitFor();
  await button("Consultar entradas").click();
  await work.getByText(/Sin entradas disponibles/).waitFor();
  await work.getByText(/Recibir un pase autorizado/).click();
  console.log("OK: pase único, pagador, usuaria, 8 horas, presupuesto e insumos.");
  await button(/Abrir directorio/).click();
  const party = work.locator(".sheet-party").filter({ hasText: "caja@example.test" });
  await button("Aprobar empresa", party).click();
  await button(/Simular solicitud/, party).click();
  await work.getByText(/No se envió ningún correo/).waitFor();
  const docs = party.locator("details");
  await docs.locator("summary").click();
  await docs.locator("input[type=file]").setInputFiles([
    { name: "soporte.pdf", mimeType: "application/pdf", buffer: Buffer.from("documento ficticio") },
    { name: "solicitud.pdf", mimeType: "application/pdf", buffer: Buffer.from("segunda prueba") },
  ]);
  await docs.getByText("Documentos guardados.").waitFor();
  assert.equal(
    await work
      .locator(".sheet-party")
      .filter({ hasText: "cliente@example.test" })
      .getByText("soporte.pdf")
      .count(),
    0,
  );
  await page.reload();
  await button("Planeación por cliente").click();
  await button(/Usuaria de prueba/).click();
  await button(/Abrir directorio/).click();
  await party.getByText("Solicitud simulada", { exact: true }).waitFor();
  await docs.locator("summary").filter({ hasText: "(2)" }).click();
  const download = page.waitForEvent("download");
  await button("soporte.pdf", docs).click();
  assert.equal(readFileSync(await (await download).path(), "utf8"), "documento ficticio");
  await button(/Clientes y alcance del servicio/).click();
  console.log("OK: aprobación, solicitud ficticia, dos archivos aislados y descarga tras recarga.");
  await work.locator("summary").filter({ hasText: "Previsión de gastos" }).click();
  await field("Recurso del mes").fill("1100000");
  await field("Reserva de imprevistos").fill("50000");
  await button(/Gasto u obsequio/).click();
  await field("Concepto").fill("Material de prueba");
  await field("Cantidad").fill("2");
  await field("Valor unitario").fill("75000");
  await field("Autorizar presupuesto mensual").check();
  await button("Guardar presupuesto del mes").click();
  await work.getByText(/El plan supera el saldo/).waitFor();
  await field("Recurso del mes").fill("1000000");
  await button("Guardar presupuesto del mes").click();
  await saved();
  await work.locator("summary").filter({ hasText: "Previsión de gastos" }).click();
  await button("+ Orden de servicio").click();
  await field("Referencia").fill("OS-TEST-001");
  await work.locator("input[name=hours]").fill("8");
  await button("Registrar orden").click();
  await work.getByText(/OS-TEST-001 · Activa/).waitFor();
  await button(/Consultor o día/).click();
  for (let i = 0; i < 2; i++) {
    await field("Actividad puntual")
      .nth(i)
      .fill("Tarea de prueba " + i);
    await field("Consultor")
      .nth(i)
      .selectOption({ index: i + 1 });
    await field("Día").nth(i).fill("2027-01-08");
    await field("Horas")
      .nth(i)
      .fill(i ? "6" : "3");
    await field("Pago por hora").nth(i).fill("100000");
  }
  await button("Guardar y asignar").click();
  await work.getByText(/supera las horas disponibles/).waitFor();
  await field("Horas").nth(1).fill("5");
  await field("Pago por hora").nth(1).fill("120000");
  await button("Guardar y asignar").click();
  await work.getByText(/costo supera el saldo/).waitFor();
  await field("Pago por hora").nth(1).fill("100000");
  await button("Guardar y asignar").click();
  await work.getByText("8.00 de 8", { exact: true }).waitFor();
  console.log("OK: reserva y gastos, orden, bloqueos de horas y costos, asignación 3+5.");
  await work.getByText(/Movimientos de OS-TEST-001/).click();
  await work.locator("input[name=reference]").fill("EG-001");
  await work.locator("input[name=amount]").fill("50000");
  await work.locator("input[name=date]").fill("2027-01-06");
  await work.locator("input[name=notes]").fill("Compra de prueba");
  await work.locator("select[name=status]").selectOption("paid");
  await button("Registrar movimiento").click();
  await work.getByText("EG-001", { exact: true }).waitFor();
  assert.match(await work.innerText(), /950.000/);

  await button("Abrir expediente y cronograma").click();
  await page
    .locator(".technical-workspace")
    .getByText(/Formación/)
    .first()
    .waitFor();
  await button("Planeación por cliente").click();
  await button(/Usuaria de prueba/).click();
  await work.getByText("8.00 de 8", { exact: true }).waitFor();
  for (const width of [1280, 390, 320]) {
    await page.setViewportSize({ width, height: 840 });
    assert.equal(
      await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1),
      true,
      "Desborde a " + width,
    );
  }
  await page.setViewportSize({ width: 1400, height: 900 });
  console.log("OK: egreso y saldo, expediente, persistencia, anchos 1280, 390 y 320.");
  await button(/Proyecto o servicio directo/).click();
  await button(/Abrir directorio/).click();
  await button(/Crear empresa usuaria/).click();
  await field("Razón social").fill("Cliente directo ficticio");
  await field("NIT").fill("000009-2");
  await field("Correo de contacto").fill("directo@example.test");
  await field("Tipo de empresa").fill("Tipo de prueba");
  await button("Guardar empresa").click();
  await work.locator("input[name=title]").fill("Auditoría de práctica");
  await work.locator("form.sheet-fields input[name=start]").last().fill("2027-03-10");
  await work.locator("form.sheet-fields input[name=end]").last().fill("2027-03-12");
  await work.locator("textarea[name=scope]").fill("Servicio directo de prueba");
  await button(/Crear para Cliente directo ficticio/).click();
  await work.getByText(/Servicio puntual · 2027-03-10/).waitFor();
  await button(/Abrir directorio/).click();
  await field("Base antes de IVA").fill("1000000");
  await field(/IVA \(%/).fill("19");
  await field(/Retención sobre/).fill("4");
  await field("Horas del equipo").fill("6");
  await field(/Recurso para Técnica/).fill("970000");
  await button(/Confirmar pase comercial/).click();
  await work.getByText(/dentro del disponible/).waitFor();
  await field(/Recurso para Técnica/).fill("960000");
  await button(/Confirmar pase comercial/).click();
  await work.getByText(/Pase comercial registrado/).waitFor();
  assert.match(await work.innerText(), /1.150.000/);
  await page.reload();
  await button("Planeación por cliente").click();
  await button(/Cliente directo ficticio/).click();
  await work.getByText("0.00 de 6", { exact: true }).waitFor();
  await button("Elegir ubicación").click();
  await button("Usar punto de prueba en Cartagena").click();
  await work.getByText(/Punto de prueba · Cartagena/).waitFor();
  await button("Preparar pase de Línea A").click();
  const commercial = page.getByRole("region", { name: "Preparar pase de Línea A" });
  await commercial.getByRole("combobox", { name: "Origen", exact: true }).selectOption("other");
  await field(/Empresa cliente · paga/, commercial).selectOption({ index: 1 });
  await field(/Empresa usuaria · recibe/, commercial).selectOption({ index: 2 });
  await commercial.getByRole("combobox", { name: "Modalidad", exact: true }).selectOption("single");
  await field("Tipo de servicio", commercial).fill("Asesoría de prueba");
  await field("Descripción y alcance", commercial).fill("Visita de diagnóstico de prueba");
  await field("Base antes de IVA", commercial).fill("750000");
  await field("IVA (%)", commercial).fill("19");
  await field(/Retención sobre/, commercial).fill("4");
  await field(/Duración de la actividad/, commercial).fill("2");
  await field("Horas del equipo", commercial).fill("4");
  await field(/Recurso para Técnica/, commercial).fill("700000");
  await button(/Confirmar pase comercial/, commercial).click();
  await work.getByText(/Visita de diagnóstico de prueba · 4 h · .*700.000/).waitFor();
  await page.reload();
  await button("Planeación por cliente").click();
  await work.getByText(/Recibir un pase autorizado/).click();
  await button("Consultar entradas").click();
  await field(/Cotización aceptada/).selectOption({ index: 1 });
  await work.locator("details input[name=start]").fill("2027-04-01");
  await work.locator("details input[name=end]").fill("2027-04-28");
  await button("Recibir y planificar").click();
  await work.getByText(/Servicio puntual · 2027-04-01/).waitFor();
  await work.getByText(/Cliente pagador · Caja de compensación de prueba · Asesoría de prueba/).waitFor();
  await work.getByText("0.00 de 4", { exact: true }).waitFor();
  await button(/Abrir directorio/).click();
  await work.getByText(/4 h · .*700.000 autorizados/).waitFor();
  assert.match(await work.innerText(), /862.500/);
  console.log("OK: pase personalizado de Línea A, recepción tras recarga, modalidad y valores.");
  assert.deepEqual(errors, []);
  assert.deepEqual(outside, []);
  console.log(
    "OK: cliente directo, tipo personalizado, IVA y retención, pase de 960.000, recarga y ubicación local. Sin solicitudes externas ni errores JS.",
  );
} catch (e) {
  console.log(
    e.message,
    (
      await page
        .locator("body")
        .innerText({ timeout: 1000 })
        .catch(() => "")
    ).slice(-1300),
    errors,
    outside,
  );

  throw e;
} finally {
  await browser.close();
}
