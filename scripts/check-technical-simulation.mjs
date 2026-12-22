import { checkIntegratedTechnicalViews } from "./check-technical-integrated-views.mjs";
import { checkCustomModules } from "./check-technical-modules.mjs";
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
page.on("dialog", (d) => d.message().includes("Hay cambios sin guardar en las automatizaciones") ? d.dismiss() : d.accept());
page.setDefaultTimeout(15000);
await context.route("**/*", (route) => {
  const target = new URL(route.request().url());
  if (target.origin === new URL(url).origin) return route.continue();
  outside.push(target.origin);
  return route.abort();
});
const button = (name, el = page) => el.getByRole("button", { name, exact: typeof name === "string" });
const work = page.locator(".service-book");
const openIndex = () => button("Ir a cuadro", work).click();
const jump = async (name) => {
  await openIndex();
  await work.locator(".service-section-nav").getByRole("link", { name, exact: true }).click();
  await work.locator(".service-section-nav a").first().waitFor({ state: "hidden" });
};
const field = (name, el = work) => el.getByLabel(name, { exact: typeof name === "string" });
const saved = () => work.getByText("Guardado en el simulador de este navegador.").waitFor();
const heading = "Caja de compensación y usuaria";
try {
  await page.goto(url, { waitUntil: "domcontentloaded" });
  await page.getByRole("heading", { name: "Simulador de Línea Técnica", exact: true }).waitFor();
  await work.getByRole("heading", { name: "Planeación por cliente" }).waitFor();
  await button("Orden de servicio ARL").click();
  const createProject = page.locator(".technical-form[role=dialog]");
  await field("Empresa usuaria", createProject).waitFor();
  assert.equal(await field("Empresa cliente", createProject).inputValue(), "");
  await button("+ Crear empresa usuaria", createProject).click();
  const newCompany = {
    "Razón social": "Empresa nueva desde el proyecto",
    "NIT de la empresa": "901234567-8",
    "Correo principal": "empresa-nueva@example.test",
    Municipio: "Cartagena",
    Dirección: "Dirección ficticia",
    "Nombre del contacto": "Contacto ficticio",
    "Cargo del contacto": "Coordinación",
    "Teléfono del contacto": "5550100",
    "Correo de facturación": "contabilidad@example.test",
  };
  for (const [name, value] of Object.entries(newCompany)) await field(name, createProject).fill(value);
  await button("Guardar empresa y usar sus datos", createProject).click();
  await createProject.getByText(/Empresa guardada en el directorio/).waitFor();
  const selectedUser = field("Empresa usuaria", createProject).locator("option:checked");
  assert.match(await selectedUser.innerText(), /Empresa nueva desde el proyecto/);
  await button("+ Crear empresa cliente", createProject).click();
  await field("Razón social", createProject).fill("Pagador de prueba");
  await field("NIT de la empresa", createProject).fill("000123-4");
  await field("Correo principal", createProject).fill("pagador@example.test");
  await field("Tipo de empresa", createProject).fill("ARL");
  await button("Guardar empresa y usar sus datos", createProject).click();
  await createProject.getByText(/Empresa guardada en el directorio/).waitFor();
  assert.match(await selectedUser.innerText(), /Empresa nueva desde el proyecto/);
  assert.match(await field("Empresa cliente", createProject).locator("option:checked").innerText(), /Pagador de prueba/);
  await page.keyboard.press("Escape");
  await createProject.waitFor({ state: "hidden" });
  assert.equal(await page.locator(".technical-dock").count(), 0);
  assert.equal(await work.count(), 1);
  assert.equal(await page.locator(".simulation-tabs").count(), 0);
  await button(heading).click();
  await work.getByText(/8 h · .*1.000.000/).waitFor();
  await work.locator("details input[name=start]").fill("2027-01-01");
  await work.locator("details input[name=end]").fill("2027-02-28");
  await work.locator("select[name=director]").selectOption({ index: 1 });
  await button("Recibir y planificar").click();
  for (const name of [
    "Ficha y alcance",
    "Diagnóstico y oferta",
    "Órdenes",
    "Presupuesto y cobros",
    "Actividades y cronograma",
  ]) {
    await work.getByRole("region", { name, exact: true }).waitFor();
  }
  await work.getByText(/Cliente pagador · Caja de compensación de prueba/).waitFor();
  await work.getByText(/Material de formación de prueba/).waitFor();
  const toolbar = work.locator(".service-section-nav");
  assert.ok(await toolbar.evaluate(bar => bar.scrollWidth <= bar.clientWidth + 1));
  const indicators = work.locator(".project-indicators");
  await button("Ver detalle", indicators).click();
  await indicators.getByText(/Saldo de caja/).waitFor();
  await button("Ocultar detalle", indicators).click();
  await jump("Diagnóstico y oferta");
  const closeWindow = async () => {
    await page.keyboard.press("Escape");
  };
  await button("Editar diagnóstico").click();
  const diagnosis = work.locator("dialog").filter({ hasText: "Diagnóstico e información previa" });
  await button("+ Añadir hallazgo", diagnosis).click();
  await field("Hallazgo 1", diagnosis).fill("Hallazgo ficticio de la hoja");
  await field("Acción 1", diagnosis).fill("Revisar la señalización");
  await button("Guardar información previa del proyecto", diagnosis).click();
  await diagnosis.getByText(/Información previa guardada/).waitFor();
  await closeWindow();
  await button("Editar oferta").click();
  const offer = work.locator("dialog").filter({ hasText: "Oferta del proyecto" });
  await button("+ Partida de oferta", offer).click();
  await offer
    .getByLabel(/Descripción oferta/)
    .last()
    .fill("Capacitación de cortesía");
  await offer
    .getByLabel(/Cantidad total oferta/)
    .last()
    .fill("2");
  await offer
    .getByLabel(/Evidencia oferta/)
    .last()
    .fill("Lista de prueba de la oferta");
  await button("Guardar característica de la oferta", offer).click();
  await offer.getByText(/Oferta guardada para este proyecto/).waitFor();
  await closeWindow();
  await work.getByText(/Recibir pase de Línea A/).click();
  await button("Consultar entradas").click();
  await work.getByText(/Sin entradas disponibles/).waitFor();
  await work.getByText(/Recibir pase de Línea A/).click();
  console.log("OK: pase único, pagador, usuaria, 8 horas, presupuesto e insumos.");
  await jump("Ficha y alcance");
  await button(/Abrir directorio/).click();
  const party = work.locator(".sheet-party").filter({ hasText: "caja@example.test" });
  await button("Aprobar empresa", party).click();
  await button(/Simular solicitud/, party).click();
  await work.getByText(/No se envió ningún correo/).waitFor();
  const docs = party.locator("dialog");
  await button(/Documentos de/, party).click();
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
  await button(/Usuaria de prueba/).click();
  await jump("Diagnóstico y oferta");
  assert.equal(await field("Hallazgo 1", diagnosis).inputValue(), "Hallazgo ficticio de la hoja");
  assert.equal(await field("Acción 1", diagnosis).inputValue(), "Revisar la señalización");
  assert.equal(
    await offer
      .getByLabel(/Descripción oferta/)
      .last()
      .inputValue(),
    "Capacitación de cortesía",
  );
  assert.equal(
    await offer
      .getByLabel(/Cantidad total oferta/)
      .last()
      .inputValue(),
    "2",
  );
  console.log("OK: diagnóstico y oferta editados en la hoja y recuperados tras recargar.");
  await jump("Ficha y alcance");
  await button(/Abrir directorio/).click();
  await party.getByText("Solicitud simulada", { exact: true }).waitFor();
  await button(/Documentos de.*\(2\)/, party).click();
  const download = page.waitForEvent("download");
  await button("soporte.pdf", docs).click();
  assert.equal(readFileSync(await (await download).path(), "utf8"), "documento ficticio");
  await closeWindow();
  await closeWindow();
  console.log("OK: aprobación, solicitud ficticia, dos archivos aislados y descarga tras recarga.");
  await jump("Presupuesto y cobros");
  await button("Editar presupuesto y gastos").click();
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
  await closeWindow();
  await jump("Órdenes");
  await button("+ Orden de servicio").click();
  await field("Referencia").fill("OS-TEST-001");
  await work.locator("input[name=hours]").fill("8");
  await button("Registrar orden").click();
  await work.getByText(/OS-TEST-001 · Activa/).waitFor();
  await jump("Actividades y cronograma");
  await button("+ Actividades y consultores").click();
  await field("Actividad del plan").selectOption({ label: "Revisar la señalización" });
  assert.equal(await field("Actividad puntual").inputValue(), "Revisar la señalización");
  await field("Actividad del plan").selectOption({ label: "Capacitación de cortesía" });
  assert.equal(await field("Actividad puntual").inputValue(), "Capacitación de cortesía");
  assert.equal(await field("Facturación").inputValue(), "no");
  await closeWindow();
  await jump("Presupuesto y cobros");
  await jump("Actividades y cronograma");
  await button("+ Actividades y consultores").click();
  assert.equal(await field("Actividad puntual").inputValue(), "Capacitación de cortesía");
  const orderFilter = work.getByRole("combobox", { name: "Orden", exact: true, includeHidden: true });
  assert.equal(await orderFilter.locator("option:checked").textContent(), "OS-TEST-001");
  await button(/Consultor o día/).click();
  await field("Actividad del plan").nth(1).selectOption({ label: "Revisar la señalización" });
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
  await work.getByText("Repartir horas entre estas filas").click();
  await field("Horas a distribuir").fill("9");
  assert.ok(await button("Aplicar reparto al borrador").isDisabled());
  await field("Horas a distribuir").fill("0.001");
  assert.ok(await button("Aplicar reparto al borrador").isDisabled());
  await field("Pago por hora").nth(1).fill("120000");
  await field("Horas a distribuir").fill("8");
  assert.ok(await button("Aplicar reparto al borrador").isDisabled());
  await field("Pago por hora").nth(1).fill("100000");
  await field("Horas a distribuir").fill("8");
  await button("Aplicar reparto al borrador").click();
  assert.deepEqual(await field("Horas").evaluateAll(items=>items.map(x=>x.value)),["4","4"]);
  await button("Deshacer edición",work.locator("dialog[open]")).click();
  assert.deepEqual(await field("Horas").evaluateAll(items=>items.map(x=>x.value)),["3","6"]);
  await work.getByText("Repartir horas entre estas filas").click();
  await button("Guardar y asignar").click();
  await work.getByText(/supera las horas disponibles/).waitFor();
  await field("Horas").nth(1).fill("5");
  await field("Pago por hora").nth(1).fill("120000");
  await button("Guardar y asignar").click();
  await work.getByText(/costo supera el saldo/).waitFor();
  await field("Pago por hora").nth(1).fill("100000");
  await button("Guardar y asignar").click();
  await work.getByText("8.00 de 8 · 100%", { exact: true }).waitFor();
  await closeWindow();
  console.log("OK: reserva y gastos, orden, bloqueos de horas y costos, asignación 3+5.");
  await jump("Presupuesto y cobros");
  await button("+ Movimiento").click();
  await work.locator("input[name=reference]").fill("EG-001");
  await work.locator("input[name=amount]").fill("50000");
  await work.locator("input[name=date]").fill("2027-01-06");
  await work.locator("input[name=notes]").fill("Compra de prueba");
  await work.locator("select[name=status]").selectOption("paid");
  await button("Registrar movimiento").click();
  await work.getByText("EG-001", { exact: true }).waitFor();
  assert.match(await work.innerText(), /950.000/);

  const pdtGrid = work.locator('[data-tile="pdt"]');
  const monthlyGrid = work.locator('[data-tile="distribution"]');
  const reportGrid = work.locator('[data-tile="followup"]');
  await jump("Plan de trabajo · 003 / 011");
  await button("Editar celdas", pdtGrid).click();
  const firstProcess = field("Procesos · fila 1", pdtGrid);
  await firstProcess.evaluate((el) => {
    const clipboardData = new DataTransfer();
    clipboardData.setData("text/plain", "Proceso de prueba A\nProceso de prueba B");
    el.dispatchEvent(new ClipboardEvent("paste", { bubbles: true, cancelable: true, clipboardData }));
  });
  assert.equal(await field("Procesos · fila 2", pdtGrid).inputValue(), "Proceso de prueba B");
  await field("Horas plan · fila 1", pdtGrid).fill("2");
  await pdtGrid.getByText(/Ya hay 3 h asignadas o reconocidas/).waitFor();
  assert.equal(await field("Horas plan · fila 1", pdtGrid).getAttribute("aria-invalid"), "true");
  await button("Guardar filas · 2", pdtGrid).click();
  await work.locator("p[role=alert]:visible").first().waitFor();
  assert.equal(await field("Horas plan · fila 1", pdtGrid).inputValue(), "2");
  await field("Horas plan · fila 1", pdtGrid).fill("4");
  await pdtGrid.getByText(/Orden OS-TEST-001 · 9 de 8 h/).waitFor();
  await field("Horas plan · fila 1", pdtGrid).fill("3");
  await button("Guardar filas · 2", pdtGrid).click();
  await button("Editar celdas", pdtGrid).waitFor();
  await pdtGrid.getByText("Proceso de prueba A", { exact: true }).waitFor();
  await jump("Control mensual · 009");
  await button("Desglose de 2027-01", monthlyGrid).click();
  const breakdown = monthlyGrid.getByRole("region", { name: "Desglose de 2027-01" });
  await breakdown.waitFor();
  assert.match(await breakdown.innerText(), /Saldo previsto[\s\S]*Reserva[\s\S]*Gastos fijos[\s\S]*Honorarios/);
  assert.match(await breakdown.innerText(), /Saldo real \(caja del mes\)[\s\S]*Gastos operativos pagados[\s\S]*950\.000/);
  await button("Cerrar desglose", breakdown).click();
  await button("Control financiero 009", monthlyGrid).click();
  await monthlyGrid.getByText(/Pase autorizado · .*1.000.000 para 8 h/).waitFor();
  await closeWindow();
  await button("2027-02", monthlyGrid).click();
  assert.equal(await field("Mes", work.locator('[data-tile="budget"]')).inputValue(), "2027-02");
  await button("2027-01", monthlyGrid).click();
  console.log("OK: pegar, validar, guardar dos filas y abrir el 009 desde la misma cuadrícula.");
  await jump("Seguimiento · 004 / 005");
  const windowForm = page.locator(".sheet-record-window");
  await button("+ Reporte semanal 004", reportGrid).click();
  await field("Horas semanales programadas", windowForm).fill("8");
  await button(/Añadir registro a actividades y temas/, windowForm).click();
  await field(/fila 1, Horas presenciales/, windowForm).fill("3");
  await field(/fila 1, Horas virtuales/, windowForm).fill("5");
  await field(/fila 1, Actividades realizadas/, windowForm).fill("Contenido semanal de prueba");
  await field("Observaciones y puntos de preocupación", windowForm).fill("Notas de prueba del 004");
  await button("Guardar registro", windowForm).click();
  await reportGrid.getByText("Notas de prueba del 004").waitFor();
  await button("+ Informe de avance 005", reportGrid).click();
  await field(/Temas desarrollados y resultados alcanzados/, windowForm).fill("Corte de prueba del 005");
  await button("Guardar registro", windowForm).click();
  await reportGrid.getByText("Corte de prueba del 005").waitFor();
  await button("Ver 004", reportGrid).click();
  await reportGrid.getByRole("dialog").getByText("Contenido semanal de prueba").waitFor();
  await closeWindow();
  await button("Ver 005", reportGrid).click();
  await reportGrid.getByRole("dialog").getByText("Entregables del PDT").waitFor();
  await closeWindow();
  for (const code of ["004", "005"]) {
    const pending = page.waitForEvent("download");
    await button("Descargar " + code + " (.xlsx)", reportGrid).click();
    const file = await pending;
    assert.ok(file.suggestedFilename().endsWith(".xlsx"));
    assert.ok(readFileSync(await file.path(), "utf8").includes("GPS-FOR-" + code));
  }
  console.log("OK: crear y exportar 004 y 005 desde la hoja del cliente.");
  await jump("Plan de trabajo · 003 / 011");
  await pdtGrid.screenshot({ path: "tmp/verification/plan-grid.png" });
  await button("Vista", work.locator(".service-section-nav")).click();
  await button("Ajustar a pantalla").click();
  await page.waitForFunction(() => {
    const box = document.querySelector(".service-matrix").getBoundingClientRect();
    return box.top >= 88 && box.bottom <= innerHeight;
  });
  await work.locator(".service-matrix").screenshot({ path: "tmp/worksheet.png" });
  const layout = () =>
    work
      .locator(".client-sheet-panel")
      .evaluateAll((items) => items.map((item) => item.getBoundingClientRect().top));
  const grid = await layout();
  assert.equal(grid[0], grid[2]);
  assert.equal(grid[3], grid[4]);
  await button(/Restablecer zoom/).click();
  await button("Vista", work.locator(".service-section-nav")).click();
  await button("Una columna").click();
  assert.equal(new Set(await layout()).size, 8);
  await button("Vista", work.locator(".service-section-nav")).click();
  await button("Ver en cuadrícula").click();
  const tile = (id) => work.locator('[data-tile="' + id + '"]');
  const dragBoard = async (name, dx, dy) => {
    const grip = button(name, work);
    await grip.scrollIntoViewIfNeeded();
    const box = await grip.boundingBox();
    const x = box.x + box.width / 2,
      y = box.y + box.height / 2;
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x + dx, y + dy, { steps: 8 });
    await page.mouse.up();
  };
  await button("Organizar").click();
  const position = work.getByRole("combobox", { name: "Posición de Órdenes" });
  const firstLink = async () => {
    await openIndex();
    const label = await work.locator(".service-section-nav a").first().innerText();
    await page.keyboard.press("Escape");
    return label;
  };
  await position.selectOption("0");
  assert.match(await firstLink(), /Órdenes/);
  assert.ok((await tile("orders").boundingBox()).x < (await tile("overview").boundingBox()).x);
  // A competing write must not consume the undo step or replace another tab's layout.
  const conflict = await page.evaluate(() => {
    const key = Object.keys(localStorage).find(k => k.includes("technical-board:v1:"));
    const previous = localStorage.getItem(key);
    const changed = JSON.stringify({ ...JSON.parse(previous), testRevision: 2 });
    localStorage.setItem(key, changed);
    return { key, previous, changed };
  });
  await button("Deshacer").click();
  await work.getByText(/La distribución cambió en otra pestaña/).waitFor();
  assert.match(await firstLink(), /Órdenes/);
  assert.equal(await page.evaluate(key => localStorage.getItem(key),conflict.key),conflict.changed);
  await page.evaluate(({ key, previous }) => localStorage.setItem(key,previous),conflict);
  await button("Deshacer").click();
  assert.match(await firstLink(), /Ficha y alcance/);
  await button("Rehacer").click();
  assert.match(await firstLink(), /Órdenes/);
  await button("Deshacer").click();
  const firstBox = await tile("overview").boundingBox();
  await dragBoard("Mover Ficha y alcance", firstBox.width + 8, 0);
  assert.ok((await tile("overview").boundingBox()).x > firstBox.x + 200);
  const before = await tile("overview").boundingBox();
  await dragBoard("Redimensionar Ficha y alcance", -114, 48);
  const after = await tile("overview").boundingBox();
  assert.ok(after.width < before.width && after.height > before.height);
  await button("Quitar Órdenes").click();
  assert.equal(await tile("orders").isVisible(), false);
  const boardOrder = async () => {
    await openIndex();
    const order = await work
      .locator(".service-section-nav a")
      .evaluateAll((links) =>
        links.map((link) => document.getElementById(link.hash.slice(1)).closest(".board-tile").dataset.tile),
      );
    await page.keyboard.press("Escape");
    return order;
  };
  const beforeTour = await boardOrder();
  await button("Herramientas", work.locator(".service-section-nav")).click();
  await button("Recorrido guiado").click();
  await jump("Órdenes");
  await tile("orders")
    .getByText(/OS-TEST-001 · Activa/)
    .waitFor();
  await button("Salir de la guía").click();
  assert.equal(await tile("orders").isVisible(), false);
  assert.deepEqual(await boardOrder(), beforeTour);
  await button("Listo").click();
  await button("Vista", work.locator(".service-section-nav")).click();
  await button("Tablas completas").click();
  await button("+ Cuadro").click();
  await button("Carga por consultor", work.getByRole("dialog")).click();
  await tile("team").getByText("3.00", { exact: true }).waitFor();
  await button("+ Cuadro").click();
  await button("Gastos previstos", work.getByRole("dialog")).click();
  await tile("expenses").getByText("Material de prueba", { exact: true }).waitFor();
  await button("+ Cuadro").click();
  await button("Actividades sin asignar", work.getByRole("dialog")).click();
  await tile("pending").getByText("Sin actividades pendientes de asignar").waitFor();
  await button("+ Cuadro").click();
  await button("+ Nota personal").click();
  const note = work.getByRole("textbox", { name: "Nota 1", exact: true });
  await note.fill("Nota de prueba local");
  await button("Listo").click();
  const checkFullTables = async () => {
    await button("Vista", work.locator(".service-section-nav")).click();
    await button("Tablas completas").click();
    const clipped = await work
      .locator(".board-full .sheet-scroll:visible")
      .evaluateAll((nodes) =>
        nodes
          .filter(
            (node) => node.scrollHeight > node.clientHeight + 1 || node.scrollWidth > node.clientWidth + 1,
          )
          .map((node) => [
            node.getAttribute("aria-label"),
            node.clientWidth,
            node.scrollWidth,
            node.clientHeight,
            node.scrollHeight,
          ]),
      );
    assert.deepEqual(clipped, []);
    await button("Vista", work.locator(".service-section-nav")).click();
    await button("Volver a mi distribución").click();
  };
  await checkFullTables();
  const savedOrder = await boardOrder();
  assert.equal((await tile("overview").boundingBox()).width, after.width);
  const overlaps = await work.locator(".board-tile:visible").evaluateAll((nodes) => {
    const rects = nodes.map((node) => node.getBoundingClientRect());
    return rects.some((a, i) =>
      rects
        .slice(i + 1)
        .some((b) => a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top),
    );
  });
  assert.equal(overlaps, false);
  await page.reload();
  await button(/Usuaria de prueba/).click();
  assert.equal(await note.inputValue(), "Nota de prueba local");
  await pdtGrid.getByText("Proceso de prueba B", { exact: true }).waitFor();
  await reportGrid.getByText("Notas de prueba del 004").waitFor();
  await reportGrid.getByText("Corte de prueba del 005").waitFor();
  assert.deepEqual(await boardOrder(), savedOrder);
  assert.equal(await tile("orders").isVisible(), false);
  assert.ok((await tile("overview").boundingBox()).x > firstBox.x + 200);
  // Simulate an old, incomplete layout in this temporary browser profile.
  await page.evaluate(() => {
    const key = Object.keys(localStorage).find((key) => key.includes("technical-board:v1:"));
    const stored = JSON.parse(localStorage.getItem(key));
    delete stored.boxes.team;
    localStorage.setItem(key, JSON.stringify(stored));
  });
  await page.reload();
  await button(/Usuaria de prueba/).click();
  assert.equal(await note.inputValue(), "Nota de prueba local");
  assert.deepEqual(await boardOrder(), savedOrder);
  await note.fill("Nota recuperada");
  await page.reload();
  await button(/Usuaria de prueba/).click();
  assert.equal(await note.inputValue(), "Nota recuperada");
  assert.deepEqual(await boardOrder(), savedOrder);
  console.log("OK: recuperación del orden y notas con dimensiones incompletas.");
  await button("Eliminar nota").click();
  await note.waitFor({state:"hidden"});

  await button("Herramientas", work.locator(".service-section-nav")).click();
  await button("Historial de hoy").click();
  const daily = work.getByRole("dialog",{name:"Historial de hoy"});
  // Simulate a full browser quota once. The recovery must remain open and retryable.
  await page.evaluate(() => {
    const write = Storage.prototype.setItem;
    Storage.prototype.setItem = function(key,value) {
      if (this === localStorage && key.includes("technical-board:v1:")) {
        Storage.prototype.setItem = write;
        throw new DOMException("Prueba de cuota", "QuotaExceededError");
      }
      return write.call(this,key,value);
    };
  });
  await button("Recuperar nota",daily.getByRole("listitem").filter({hasText:"Nota eliminada"}).first()).click();
  await daily.getByText(/No se pudo guardar la nota/).waitFor();
  assert.equal(await note.count(),0);
  await button("Recuperar nota",daily.getByRole("listitem").filter({hasText:"Nota eliminada"}).first()).click();
  await note.waitFor();
  assert.equal(await note.inputValue(),"Nota recuperada");
  await button("Eliminar nota").click();
  await note.waitFor({state:"hidden"});
  await button("+ Cuadro").click();
  await button("Órdenes", work.getByRole("dialog")).click();
  await tile("orders")
    .getByText(/OS-TEST-001 · Activa/)
    .waitFor();
  assert.equal((await boardOrder()).indexOf("orders"), 2);
  await button("Restablecer distribución").click();
  await button("Listo").click();
  assert.equal(await work.locator(".board-tile:visible").count(), 8);
  console.log("OK: mover, redimensionar, añadir, quitar, restaurar y conservar distribución y notas.");
  await button("Herramientas", work.locator(".service-section-nav")).click();
  await button("Recorrido guiado").click();
  const guide = work.locator(".sheet-tour");
  for (const [i, section] of [
    "overview",
    "diagnosis",
    "orders",
    "budget",
    "activities",
    "pdt",
    "distribution",
    "followup",
    "budget",
  ].entries()) {
    if (i) await button("Siguiente", guide).click();
    assert.ok((await guide.innerText()).includes(`${i + 1} de 9`));
    assert.equal(await guide.evaluate((tip, id) => tip.parentElement.id.endsWith(id), section), true);
  }
  await button("Finalizar recorrido", guide).click();
  assert.equal(await guide.count(), 0);
  await work.getByText("8.00 de 8 · 100%", { exact: true }).waitFor();
  console.log("OK: recorrido por los ocho cuadros y regreso a movimientos.");
  await button("Proyecto", work.locator(".service-section-nav")).click();
  await button("Resumen técnico", work).click();
  await page
    .locator(".technical-workspace")
    .getByText(/Formación/)
    .first()
    .waitFor();
  await button("Cerrar detalle", page.locator(".technical-dock")).click();
  await button("Proyecto", work.locator(".service-section-nav")).click();
  await button("Plan 003 / 011", work).click();
  await button(/Información previa \(Hoja 1/).click();
  assert.equal(
    await field("Hallazgo 1", page.locator(".technical-workspace")).inputValue(),
    "Hallazgo ficticio de la hoja",
  );
  console.log("OK: el expediente técnico también muestra el diagnóstico guardado desde la hoja.");
  const expediente = page.locator(".technical-dock");
  const exportedWorkbook = async (label) => {
    await expediente.locator("summary").filter({ hasText: label }).click();
    const pending = page.waitForEvent("download");
    await button(label + ": Hoja de cálculo (.xlsx)", expediente).click();
    const file = await pending;
    return readFileSync(await file.path(), "utf8");
  };
  const pdt = await exportedWorkbook("Exportar Cronograma (GPS-FOR-003)");
  assert.ok(pdt.includes("Lista de prueba de la oferta"));
  assert.ok(pdt.includes("Diagnóstico 003"));
  assert.ok(pdt.includes("Revisar la señalización"));
  assert.ok(pdt.includes("SUMIFS("));
  await button("Cerrar detalle", expediente).click();
  await button("Proyecto", work.locator(".service-section-nav")).click();
  await button("Control 009", work).click();
  await expediente.getByText(/Pase autorizado · .*1.000.000 para 8 h/).waitFor();
  const rate = field("Retención (%)", expediente);
  assert.equal(await rate.inputValue(), "4");
  assert.equal(await rate.isEditable(), false);
  assert.equal(await field(/Valor Antes de IVA/, expediente).inputValue(), "1250000");
  assert.equal(await field(/Horas operativas \/ mes/, expediente).inputValue(), "4");
  const contract = await exportedWorkbook("Exportar GPS-FOR-009");
  assert.match(contract, /r="B14"[^>]*><v>1000000<\/v>/);
  assert.match(contract, /r="B24"[^>]*><v>8<\/v>/);
  await expediente.getByText(/no cubre los gastos y las asignaciones existentes/).waitFor();
  await field(/Número de meses/, expediente).fill("1");
  await field("Imprevisto (%)", expediente).fill("5");
  await field(/Confirmo los cambios de montos/, expediente).check();
  await button(/Generar \/ actualizar/, expediente).click();
  await expediente.getByText(/Se distribuyó el presupuesto/).waitFor();
  await expediente
    .getByRole("region", { name: "Distribución mensual propuesta" })
    .getByText(/150.000/)
    .waitFor();
  console.log(
    "OK: exportación 003 con origen y evidencia, pase 009 sin descuentos duplicados y protección de compromisos.",
  );
  await button("Cerrar detalle", expediente).click();
  await work.getByText("8.00 de 8 · 100%", { exact: true }).waitFor();
  for (const width of [1280, 390, 320]) {
    await page.setViewportSize({ width, height: 840 });
    await checkFullTables();
    await button("Herramientas", work.locator(".service-section-nav")).click();
    await button("Recorrido guiado").click();
    await jump("Órdenes");
    await button("Anterior", guide).click();
    assert.match(await guide.innerText(), /2 de 9/);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), true);
    await button("Salir de la guía", guide).click();
    for (const sheet of [
      "Ficha y alcance",
      "Diagnóstico y oferta",
      "Órdenes",
      "Presupuesto y cobros",
      "Actividades y cronograma",
    ]) {
      await jump(sheet);
      const panel = work.getByRole("region", { name: sheet, exact: true });
      await panel.waitFor();
      assert.equal(await panel.evaluate((element) => document.activeElement === element), true);
      assert.equal(
        await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1),
        true,
        "Desborde a " + width + " en " + sheet,
      );
    }
  }
  await button("Alejar hoja").click();
  await button(/Restablecer zoom, actual 90%/).waitFor();
  await button("Acercar hoja").click();
  await button("Acercar hoja").click();
  await button(/Restablecer zoom, actual 110%/).click();
  await button(/Restablecer zoom, actual 100%/).waitFor();
  await button("Vista", work.locator(".service-section-nav")).click();
  await button("Ampliar vista").click();
  assert.equal(await work.evaluate((element) => getComputedStyle(element).position), "fixed");
  await page.keyboard.press("Escape");
  await button("Vista", work.locator(".service-section-nav")).waitFor();
  assert.notEqual(await work.evaluate((element) => getComputedStyle(element).position), "fixed");
  await button("Vista", work.locator(".service-section-nav")).click();
  await button("Mover tablas").click();
  await jump("Actividades y cronograma");
  await button("+ Actividades y consultores").click();
  const assignmentTable = work.getByRole("region", { name: "Tabla de asignación de actividades" });
  await assignmentTable.scrollIntoViewIfNeeded();
  const tableBox = await assignmentTable.boundingBox();
  assert.ok(tableBox && tableBox.width > 170);
  const leftBefore = await assignmentTable.evaluate((element) => element.scrollLeft);
  await page.mouse.move(tableBox.x + 150, tableBox.y + 16);
  await page.mouse.down();
  await page.mouse.move(tableBox.x + 50, tableBox.y + 16, { steps: 6 });
  await page.mouse.up();
  assert.ok((await assignmentTable.evaluate((element) => element.scrollLeft)) > leftBefore);
  await field("Actividad puntual").fill("Edición con desplazamiento activado");
  assert.equal(await field("Actividad puntual").inputValue(), "Edición con desplazamiento activado");
  await closeWindow();
  await button("Vista", work.locator(".service-section-nav")).click();
  await button("Mover tablas").click();
  await page.setViewportSize({ width: 1400, height: 900 });
  console.log("OK: egreso y saldo, expediente, persistencia, anchos 1280, 390 y 320.");

  await jump("Actividades y cronograma");
  const schedule = work.getByRole("region", { name: "Tabla del cronograma" });
  const assignmentRow = schedule.getByRole("row").filter({ hasText: "Tarea de prueba 1" });
  const otherRow = schedule.getByRole("row").filter({ hasText: "Tarea de prueba 0" });
  const consultant = await assignmentRow.locator('[data-label="Consultor"]').innerText();
  await button("Ver asignación", assignmentRow).click();
  await expediente.getByRole("heading", { name: "Equipo y agenda", exact: true }).waitFor();
  await page.keyboard.press("Escape");
  await expediente.waitFor({ state: "hidden" });
  await button("Registrar ejecución", assignmentRow).click();
  const operationalForm = page.locator(".technical-form[role=dialog]");
  assert.ok((await field(/Asignación ejecutada/, operationalForm).locator("option:checked").textContent()).includes(consultant));
  assert.equal(await field(/Fecha real/, operationalForm).inputValue(), "2027-01-08");
  const actualHours = field(/Horas reales de trabajo/, operationalForm);
  assert.equal(await actualHours.inputValue(), "");
  await actualHours.fill("5");
  await field(/Qué se hizo y resultados/, operationalForm).fill("Resultado ficticio del segundo consultor");
  await page.clock.setFixedTime(new Date("2027-01-07T12:00:00-05:00"));
  await button("Guardar registro", operationalForm).click();
  await operationalForm.getByText(/ejecución futura/).waitFor();
  await page.clock.setFixedTime(new Date("2027-01-09T12:00:00-05:00"));
  await button("Guardar registro", operationalForm).click();
  await operationalForm.waitFor({ state: "hidden" });
  await button(/5 h reales · En revisión/, assignmentRow).waitFor();
  assert.doesNotMatch(await otherRow.innerText(), /h reales/);
  await button("Crear acta 001", assignmentRow).click();
  assert.ok((await field(/Asignación \/ visita relacionada/, operationalForm).locator("option:checked").textContent()).includes(consultant));
  assert.match(await operationalForm.locator("#technical-executionId option:checked").textContent(), /2027-01-08/);
  await page.keyboard.press("Escape");
  await operationalForm.waitFor({ state: "hidden" });
  await button("Revisar ejecución", assignmentRow).click();
  assert.match(await operationalForm.innerText(), /5 h reportadas/);
  const recognized = field(/Horas reconocidas por el entregable/, operationalForm);
  assert.equal(await recognized.inputValue(), "");
  await recognized.fill("4");
  await operationalForm.getByRole("textbox", { name: /Resultado de la revisión/ }).fill("Se reconocen cuatro horas en la simulación");
  await button("Aceptar con revisión", operationalForm).click();
  await button(/5 h reales · 4 h reconocidas/, assignmentRow).waitFor();
  assert.equal(await button("Revisar ejecución", assignmentRow).count(), 0);
  assert.doesNotMatch(await otherRow.innerText(), /h reconocidas/);
  await button(/5 h reales · 4 h reconocidas/, assignmentRow).click();
  await expediente.getByText(/Resultado ficticio del segundo consultor/).first().waitFor();
  await button("Cerrar detalle", expediente).click();
  await work.getByText("8.00 de 8 · 100%", { exact: true }).waitFor();
  const activityRow = work.locator(".sheet-scroll tr").filter({ hasText: "Tarea de prueba 1" })
    .filter({ has: button("Verificar avance") });
  await button("Verificar avance", activityRow).click();
  await field(/Avance técnico verificado/, operationalForm).fill("75");
  await operationalForm.getByRole("textbox", { name: /Resultado de la revisión/ }).fill("Avance verificado en el simulador");
  await button("Aceptar con revisión", operationalForm).click();
  await activityRow.getByText("Verificado 75 %").waitFor();
  await jump("Seguimiento · 004 / 005");
  for (const label of ["Gestionar 004", "Gestionar 005"]) {
    await button(new RegExp(label), work).click();
    await button("Cerrar detalle", expediente).click();
  }
  await work.locator('td[data-label="Horas reales"]').filter({ hasText: /^5 h$/ }).first().waitFor();
  await work.locator('td[data-label="Reconocidas"]').filter({ hasText: /^4 h$/ }).first().waitFor();
  assert.equal(await schedule.evaluate((node) => node.scrollWidth <= node.clientWidth + 1), true);
  await schedule.screenshot({ path: "tmp/verification/cronograma-integrado.png" });
  await checkFullTables();
  await button("Consultores").click();
  await work.waitFor({ state: "hidden" });
  await button("Operación y proyectos").click();
  await button(/5 h reales · 4 h reconocidas/, assignmentRow).waitFor();
  await jump("Actividades y cronograma");
  await button("Ver asignación", assignmentRow).click();
  const selectedAssignment = expediente.locator('[id^="technical-record-assignments-"]').filter({ hasText: consultant });
  await button(/Solicitar kit en Bodega/, selectedAssignment).click();
  const preview = page.getByRole("dialog", { name: "Vista previa de solicitud a Bodega" });
  await preview.getByText(consultant).waitFor();
  await preview.getByText("Tarea de prueba 1").waitFor();
  await expediente.waitFor({ state: "hidden" });
  await button("Cerrar vista previa", preview).click();
  await button("Proyecto", work.locator(".service-section-nav")).click();
  await button("Facturación y cierre", work).click();
  await expediente.getByRole("heading", { name: "Facturación y cierre", exact: true }).waitFor();
  await button("Cerrar detalle", expediente).click();
  console.log("OK: asignación, fecha futura bloqueada, ejecución, acta 001, revisión, avance, corte 005, Bodega y cierre.");
  await button("Organizar").click();
  await position.selectOption("0");
  await button("Listo").click();
  await button(/Proyecto o servicio directo/).click();
  await field("Empresa usuaria", work.getByRole("dialog")).waitFor();
  assert.equal(await field("Empresa cliente", work.getByRole("dialog")).inputValue(), "");
  await button(/Crear empresa usuaria/).click();
  await field("Razón social").fill("Cliente directo ficticio");
  await field("NIT").fill("000009-2");
  await field("Correo de contacto").fill("directo@example.test");
  await field("Tipo de empresa").fill("Tipo de prueba");
  await field("Municipio").fill("Cartagena");
  await field("Correo de facturación").fill("facturas@example.test");
  await button("Guardar empresa").click();
  await work.getByRole("dialog", { name: "Crear empresa usuaria" }).waitFor({ state: "hidden" });
  await work.locator("input[name=title]").fill("Auditoría de práctica");
  await work.locator("form.sheet-fields input[name=start]").last().fill("2027-03-10");
  await work.locator("form.sheet-fields input[name=end]").last().fill("2027-03-12");
  await work.locator("textarea[name=scope]").fill("Servicio directo de prueba");
  await button(/Crear para Cliente directo ficticio/).click();
  await work.getByText(/Servicio puntual · 2027-03-10/).waitFor();
  assert.deepEqual(await boardOrder(), [
    "overview",
    "diagnosis",
    "orders",
    "budget",
    "activities",
    "pdt",
    "distribution",
    "followup",
  ]);
  await button(/Usuaria de prueba/).click();
  await work.getByText("8.00 de 8 · 100%", { exact: true }).waitFor();
  assert.deepEqual(await boardOrder(), [
    "orders",
    "overview",
    "diagnosis",
    "budget",
    "activities",
    "pdt",
    "distribution",
    "followup",
  ]);
  await button(/Cliente directo ficticio/).click();
  await work.getByText(/Servicio puntual · 2027-03-10/).waitFor();
  assert.equal((await boardOrder())[0], "overview");
  console.log("OK: orden de cuadros independiente al cambiar de proyecto y regresar.");
  await button(/Abrir directorio/).click();
  await button("Ver ficha", work.locator(".sheet-party").filter({ hasText: "directo@example.test" })).click();
  const companyWindow = work.getByRole("dialog", { name: "Ficha de Cliente directo ficticio" });
  assert.equal(await field("Municipio", companyWindow).inputValue(), "Cartagena");
  assert.equal(await field("Correo de facturación", companyWindow).inputValue(), "facturas@example.test");
  await field("Cargo del contacto", companyWindow).fill("Dirección de prueba");
  await button("Actualizar ficha", companyWindow).click();
  await companyWindow.waitFor({ state: "hidden" });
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
  await button(/Cliente directo ficticio/).click();
  await work.getByText("0.00 de 6 · 0%", { exact: true }).waitFor();
  await button(/Abrir directorio/).click();
  await button("Ver ficha", work.locator(".sheet-party").filter({ hasText: "directo@example.test" })).click();
  assert.equal(await field("Cargo del contacto", companyWindow).inputValue(), "Dirección de prueba");
  await closeWindow();
  await closeWindow();
  await jump("Actividades y cronograma");
  await button("+ Actividades y consultores").click();
  await button("Elegir ubicación").click();
  await button("Usar punto de prueba en Cartagena").click();
  await work.getByText(/Punto de prueba · Cartagena/).waitFor();
  await closeWindow();
  await button("Preparar pase de Línea A").click();
  const commercial = page.getByRole("region", { name: "Preparar pase de Línea A" });
  await field("Empresa usuaria", commercial).selectOption({ index: 2 });
  await field("Empresa cliente", commercial).selectOption({ index: 1 });
  await commercial.getByRole("combobox", { name: "Modalidad", exact: true }).selectOption("single");
  await field("Tipo de servicio", commercial).fill("Asesoría de prueba");
  await field("Descripción y alcance", commercial).fill("Visita de diagnóstico de prueba");
  await field("Base antes de IVA", commercial).fill("100002.20");
  await field("IVA (%)", commercial).fill("2.5");
  await field(/Retención sobre/, commercial).fill("2.5");
  await commercial.getByText(/^IVA .*2\.500,06$/).waitFor();
  await commercial.getByText(/^Retención .*2\.500,06$/).waitFor();
  await commercial.getByText(/^Máximo operativo .*97\.502,14$/).waitFor();
  await field("Base antes de IVA", commercial).fill("750000");
  await field("IVA (%)", commercial).fill("19");
  await field(/Retención sobre/, commercial).fill("4");
  await field(/Duración de la actividad/, commercial).fill("2");
  await field("Horas del equipo", commercial).fill("4");
  await field(/Recurso para Técnica/, commercial).fill("700000");
  await button(/Confirmar pase comercial/, commercial).click();
  await work.getByText(/Visita de diagnóstico de prueba · 4 h · .*700.000/).waitFor();
  assert.match(await work.locator(".sheet-block .company-pair").getByLabel("Empresa cliente").inputValue(), /Caja de compensación de prueba/);
  await page.reload();
  await work.getByText(/Recibir pase de Línea A/).click();
  await button("Consultar entradas").click();
  await field(/Cotización aceptada/).selectOption({ index: 1 });
  await work.locator("details input[name=start]").fill("2027-04-01");
  await work.locator("details input[name=end]").fill("2027-04-28");
  await button("Recibir y planificar").click();
  await work.getByText(/Servicio puntual · 2027-04-01/).waitFor();
  await work.getByText(/Cliente pagador · Caja de compensación de prueba · Asesoría de prueba/).waitFor();
  await work.getByText("0.00 de 4 · 0%", { exact: true }).waitFor();
  await button(/Abrir directorio/).click();
  await work.getByText(/4 h · .*700.000 autorizados/).waitFor();
  assert.match(await work.innerText(), /862.500/);
  console.log("OK: pase personalizado de Línea A, recepción tras recarga, modalidad y valores.");
  await closeWindow();
  await button("Orden de servicio ARL").click();
  await button("Recuperar mi borrador", createProject).click();
  await button("Completar datos de la empresa", createProject).waitFor();
  assert.match(await selectedUser.innerText(), /Empresa nueva desde el proyecto/);
  assert.match(await field("Empresa cliente", createProject).locator("option:checked").innerText(), /Pagador de prueba/);
  await button("Completar datos de la empresa", createProject).click();
  await button("Actualizar empresa y usar sus datos", createProject).waitFor();
  assert.equal(await field("Correo de facturación", createProject).inputValue(), "contabilidad@example.test");
  await page.keyboard.press("Escape");
  await createProject.waitFor({ state: "hidden" });
  await button("Cotización técnica aprobada").click();
  const quotedEntry = page
    .locator(".technical-incoming")
    .getByRole("button", { name: /Recibir y planificar/ })
    .first();
  await quotedEntry.click();
  await button("Completar datos de la empresa", createProject).click();
  await field("Nombre del contacto", createProject).fill("Responsable de la cotización");
  assert.equal(await field("NIT de la empresa", createProject).evaluate((input) => input.readOnly), true);
  await button("Actualizar empresa y usar sus datos", createProject).click();
  await createProject.getByText(/Empresa guardada en el directorio/).waitFor();
  await page.keyboard.press("Escape");
  await createProject.waitFor({ state: "hidden" });
  await button("Cerrar detalle", expediente).click();
  await expediente.waitFor({ state: "hidden" });
  console.log(
    "OK: alta desde el proyecto, ficha recuperada y datos completados en una cotización sin cambiar su NIT.",
  );
  await checkIntegratedTechnicalViews({ page, work, button, field, saved });
  await checkCustomModules({ page, work, button, field });
  assert.deepEqual(errors, []);
  assert.deepEqual(outside, []);
  console.log(
    "OK: cliente directo, tipo personalizado, IVA y retención, pase de 960.000, recarga y ubicación local. Sin solicitudes externas ni errores JS.",
  );
} catch (e) {
  await page.screenshot({ path: "tmp/verification/simulator-failure.png" }).catch(() => {});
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
