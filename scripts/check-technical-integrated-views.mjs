import assert from "node:assert/strict";

// Called at the end of the browser walkthrough with the same isolated browser
// and test data. Use a new case so the financial checks start with an empty ledger.
export async function checkIntegratedTechnicalViews({ page, work, button, field, saved }) {
  const dock = page.locator(".technical-dock");
  const tabs = work.locator(".sheet-tabs");
  const budget = work.getByRole("region", { name: "Presupuesto y cobros", exact: true });
  const form = page.locator(".technical-form[role=dialog]");
  const modal = budget.getByRole("dialog");
  const closeDock = () => button("Cerrar detalle", dock).click();
  const closeModal = () => button("Cerrar ventana", modal).click();
  const editBudget = () => button("Editar presupuesto y gastos", budget).click();
  const saveBudget = async () => {
    await button("Guardar presupuesto del mes", modal).click();
    await saved();
    await closeModal();
  };
  const generate = async (percent) => {
    await button("Control 009", work).click();
    await dock.getByText(/Pase autorizado · .*1.000.000 para 8 h/).waitFor();
    await field(/Número de meses/, dock).fill("1");
    await field("Imprevisto (%)", dock).fill(String(percent));
    await field(/Confirmo los cambios de montos/, dock).check();
    await button(/Generar \/ actualizar/, dock).click();
    await dock.getByText(/Se distribuyó el presupuesto/).waitFor();
    await closeDock();
  };

  await page.clock.setFixedTime(new Date("2027-01-19T12:00:00-05:00"));
  await button("Caja de compensación y usuaria").click();
  await work.getByText(/8 h · .*1.000.000/).first().waitFor();
  await work.locator("details input[name=start]").fill("2027-01-01");
  await work.locator("details input[name=end]").fill("2027-02-28");
  await work.locator("select[name=director]").selectOption({ index: 1 });
  await button("Recibir y planificar").click();
  await work.getByText("0.00 de 8", { exact: true }).waitFor();
  const company = await work.locator(".service-book-project-name h3").innerText();
  const reopen = async () => {
    await page.reload();
    await tabs.getByRole("button", { name: company }).click();
    await work.getByText(/Cliente pagador · Caja de compensación de prueba/).first().waitFor();
  };

  await editBudget();
  await field("Recurso del mes", modal).fill("1000000");
  await field("Reserva de imprevistos", modal).fill("50000");
  await field("Autorizar presupuesto mensual", modal).check();
  await saveBudget();
  await generate(4);
  await editBudget();
  const reserve = field("Reserva de imprevistos", modal);
  assert.equal(await reserve.inputValue(), "40000");
  await saveBudget();
  await reopen();
  await editBudget();
  assert.equal(await reserve.inputValue(), "40000");
  await reserve.fill("32000");
  await closeModal();
  await generate(3);
  await editBudget();
  assert.equal(await reserve.inputValue(), "32000");
  assert.equal(await button("Guardar presupuesto del mes", modal).isDisabled(), true);
  await button("Volver al presupuesto guardado", modal).click();
  assert.equal(await reserve.inputValue(), "30000");
  await closeModal();
  console.log("OK: el 009 actualiza el editor mensual y un borrador anterior no sobrescribe la nueva reserva.");

  const registerExpense = async () => {
    await button("+ Movimiento", budget).click();
    await field("Referencia de pago o factura", modal).fill("GASTO-IGUAL");
    await field("Fecha del movimiento", modal).fill("2027-01-15");
    await field("Importe total", modal).fill("12500");
    await field("Soporte o motivo", modal).fill("Soporte ficticio");
    await modal.locator("select[name=status]").selectOption("paid");
    await button("Registrar movimiento", modal).click();
  };
  await registerExpense();
  await modal.waitFor({ state: "hidden" });
  await registerExpense();
  await modal.getByText(/Ya hay un movimiento/).waitFor();
  await closeModal();
  await button("Facturación y cierre", work).click();
  await button("Registrar movimiento", dock).click();
  const details = form.locator("details.technical-form-details > summary");
  if (await details.isVisible()) await details.click();
  await form.locator("#technical-type").selectOption("expense");
  await form.locator("#technical-reference").fill(" gasto-igual ");
  await form.locator("#technical-date").fill("2027-01-15");
  await form.locator("#technical-month").fill("2027-01");
  await form.locator("#technical-amount").fill("12500");
  await form.locator("#technical-status").selectOption("paid");
  await form.locator("#technical-notes").fill("Soporte ficticio");
  await button("Guardar registro", form).click();
  await form.getByText(/Ya hay un movimiento/).waitFor();
  await page.keyboard.press("Escape");
  await form.waitFor({ state: "hidden" });
  await closeDock();
  await reopen();
  assert.equal(await budget.getByRole("row").filter({ hasText: /GASTO-IGUAL/i }).count(), 1);
  assert.match(await budget.locator(".sheet-summary").innerText(), /987.500/);
  console.log("OK: la hoja y Facturación rechazan el mismo gasto, incluso con mayúsculas o espacios.");

  const orderSelector = work.getByRole("combobox", { name: "Orden", exact: true });
  const schedule = work.getByRole("region", { name: "Tabla del cronograma" });
  for (const reference of ["OS-A", "OS-B"]) {
    await button("+ Orden de servicio").click();
    await field("Referencia").fill(reference);
    await work.locator("input[name=hours]").fill("8");
    await button("Registrar orden").click();
    await work.getByText(new RegExp(reference + " · Activa")).waitFor();
    await button("+ Actividades y consultores").click();
    await field("Actividad puntual").fill("Actividad " + reference);
    await field("Día").fill("2027-01-12");
    await field("Horas").fill("2");
    await button("Guardar plan sin asignar").click();
    await saved();
    await button("Cerrar ventana", work.getByRole("dialog")).click();
  }
  await button("Órdenes de servicio", work).click();
  await button("Abrir / modificar", dock.locator("article").filter({ hasText: "OS-B" })).click();
  const status = form.locator("#technical-status");
  if (!(await status.isVisible())) await details.click();
  await status.selectOption("cancelled");
  const reason = form.locator("#technical-reason");
  if (!(await reason.isVisible())) await details.click();
  await reason.fill("Cancelación de prueba");
  await button("Guardar registro", form).click();
  await form.waitFor({ state: "hidden" });
  await closeDock();
  assert.equal(await orderSelector.inputValue(), "");
  assert.match(await schedule.innerText(), /Actividad OS-A/);
  assert.match(await budget.innerText(), /Movimientos de todo el proyecto/);
  assert.equal(await button("+ Movimiento", budget).count(), 0);
  await button("Facturación y cierre", work).click();
  await button("Registrar movimiento", dock).click();
  // The rejected duplicate is still a recoverable draft in this test account.
  const discard = button("Descartar borrador anterior", form);
  const ready = form.locator('button[type="submit"]:enabled');
  await discard.or(ready).first().waitFor();
  if (await discard.isVisible()) await discard.click();
  await ready.waitFor();
  await form.locator("details.technical-form-details > summary").click();
  assert.equal(await form.locator("#technical-orderId option").filter({ hasText: "OS-B" }).isDisabled(), true);
  assert.equal(await form.locator("#technical-orderId option").filter({ hasText: "OS-A" }).isDisabled(), false);
  await page.keyboard.press("Escape");
  await form.waitFor({ state: "hidden" });
  await closeDock();
  await orderSelector.selectOption({ label: "OS-A" });
  await button("+ Movimiento", budget).waitFor();
  console.log("OK: al cancelar la orden activa, el cronograma y los movimientos dejan de usar su ID.");

  const total = await tabs.getByRole("button").count();
  assert.ok(total > 0);
  await button("Resumen técnico", work).click();
  await button(/Todos los proyectos/, dock).click();
  await dock.locator(".technical-board-toolbar select").first().selectOption("closed");
  await dock.getByText(/No hay proyectos con esos filtros/).waitFor();
  await closeDock();
  assert.equal(await tabs.getByRole("button").count(), total);
  await field("Buscar proyecto").fill(company);
  await button("Actualizar", work).click();
  await work.getByText("Consultando SIGGY…").waitFor({ state: "hidden" });
  await tabs.getByRole("button", { name: company }).click();
  await schedule.getByText("Actividad OS-A").waitFor();
  console.log("OK: filtrar en la bandeja no oculta los clientes de la hoja, incluso tras actualizar.");
}
