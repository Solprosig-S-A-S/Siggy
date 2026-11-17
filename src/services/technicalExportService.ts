import type {
  TechnicalWorkspace,
  TechnicalReport,
} from "./technicalWorkflowService";
import { technicalSummary } from "./technicalWorkflowService";
const escape = (value: unknown) =>
  String(value ?? "").replace(
    /[&<>"']/g,
    (char) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        char
      ]!,
  );
function download(content: string, type: string, name: string) {
  const url = URL.createObjectURL(new Blob([content], { type })),
    anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = name;
  anchor.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
const csv = (value: unknown) => {
  let text = String(value ?? "");
  if (/^[\s]*[=+@-]/.test(text) || /^[\t\r\n]/.test(text)) text = "'" + text;
  return `"${text.replace(/"/g, '""')}"`;
};
export function exportTechnicalCompliance(data: TechnicalWorkspace) {
  const rows: unknown[][] = [
    [
      "Proyecto",
      "Empresa",
      "Orden",
      "Actividad",
      "Mes",
      "Tipo de horas",
      "Horas previstas",
      "Consultor",
      "Horas asignadas",
      "Fecha real",
      "Horas reales",
      "Horas reconocidas",
      "Estado revisión",
      "Estado asignación",
      "Entregable",
      "Resultado",
      "Justificación",
      "Pago/hora (COP)",
      "Total previsto (COP)",
      "Total reconocido (COP)",
    ],
  ];
  for (const activity of data.activities) {
    const assignments = data.assignments.filter(
        (item) => item.activityId === activity.id,
      ),
      base = [
        data.core.title,
        data.core.company,
        data.orders.find((item) => item.id === activity.orderId)?.reference ||
          "",
        activity.title,
        activity.month,
        activity.hourType,
        activity.plannedHours,
      ];
    if (!assignments.length)
      rows.push([
        ...base,
        "",
        "",
        "",
        "",
        "",
        "",
        "",
        activity.deliverables,
        "",
        activity.reason,
        "",
        "",
        "",
      ]);
    for (const person of assignments) {
      const executions = data.executions.filter(
        (item) => item.assignmentId === person.id,
      );
      const plannedCost =
        person.hourlyPay === null ? "" : person.hours * person.hourlyPay;
      if (!executions.length)
        rows.push([
          ...base,
          person.personName,
          person.hours,
          "",
          "",
          "",
          "",
          person.status,
          activity.deliverables,
          "",
          person.reason,
          person.hourlyPay ?? "",
          plannedCost,
          "",
        ]);
      for (const execution of executions)
        rows.push([
          ...base,
          person.personName,
          person.hours,
          execution.date,
          execution.actualHours,
          execution.recognizedHours,
          execution.review,
          person.status,
          activity.deliverables,
          execution.result,
          execution.justification,
          person.hourlyPay ?? "",
          plannedCost,
          execution.review === "approved" &&
          execution.recognizedHours !== null &&
          person.hourlyPay !== null
            ? execution.recognizedHours * person.hourlyPay
            : "",
        ]);
    }
  }
  download(
    "\ufeff" + rows.map((row) => row.map(csv).join(";")).join("\r\n"),
    "text/csv;charset=utf-8",
    `cumplimiento-${data.core.id}.csv`,
  );
}
export function exportTechnicalReport(
  data: TechnicalWorkspace,
  report: TechnicalReport,
) {
  const summary =
    report.status === "approved"
      ? report.approvedSnapshot || { actualHours: null, recognizedHours: null }
      : technicalSummary({
          ...data,
          executions: data.executions.filter(
            (item) => item.date >= report.from && item.date <= report.to,
          ),
        });
  const section = (title: string, text: string) =>
    `<section><h2>${escape(title)}</h2><p>${escape(text).replace(/\n/g, "<br>") || "Pendiente de registrar"}</p></section>`;
  const content = `<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${escape(report.title)}</title><style>@page{size:A4;margin:20mm}*{box-sizing:border-box}body{font:14px/1.7 Arial,sans-serif;color:#263747;margin:40px auto;max-width:820px;padding:24px}header{border-bottom:2px solid #294e6c;padding-bottom:22px;margin-bottom:26px}h1{font-size:27px;line-height:1.3;margin:12px 0}h2{font-size:16px;color:#294e6c}small,footer{color:#5b6c7a;font-size:11px}section{margin:24px 0}p{overflow-wrap:anywhere}table{width:100%;border-collapse:collapse;margin:20px 0}th,td{text-align:left;border-bottom:1px solid #d9e0e6;padding:10px;font-size:12px}.note{border:1px solid #d9e0e6;padding:12px;font-size:12px}footer{border-top:1px solid #d9e0e6;padding-top:18px;margin-top:32px}@media print{body{padding:0;margin:0;max-width:none}section{break-inside:avoid}}</style></head><body><header><small>SOLPROSIG · Consolidación operativa</small><h1>${escape(report.title)}</h1><p>${escape(report.approvedSnapshot?.company || data.core.company)}<br>${escape(report.approvedSnapshot?.projectTitle || data.core.title)}<br>Corte: ${escape(report.from)} a ${escape(report.to)}</p><small>Estado: ${report.status === "approved" ? "Contenido revisado por el director" : "Borrador de trabajo"}</small></header><p class="note">Registro interno de trabajo. La adaptación al formato oficial del cliente o de la ARL está pendiente de recibir la plantilla correspondiente. No acredita envío ni aprobación del cliente.</p><table><thead><tr><th>Horas reales reportadas en el corte</th><th>Horas reconocidas en el corte</th></tr></thead><tbody><tr><td>${summary.actualHours ?? "No disponible en esta vista"}</td><td>${summary.recognizedHours ?? "No disponible en esta vista"}</td></tr></tbody></table>${section("Alcance", report.scope)}${section("Resultados consolidados", report.results)}${section("Obstáculos y acciones", report.obstacles)}<section><h2>Aportes del equipo</h2>${report.contributors.map((person) => `<article><h3>${escape(person.name)}</h3><small>${person.submitted ? "Aporte presentado" : "Aporte pendiente"}</small><p>${escape(person.text).replace(/\n/g, "<br>") || "Sin contenido registrado"}</p></article>`).join("")}</section><footer>Proyecto ${escape(data.core.id)} · Informe ${escape(report.id)}<br>Exportado: ${escape(new Date().toLocaleString("es-CO", { timeZone: "America/Bogota" }))}. Los registros originales y su historial permanecen en SIGGY.</footer></body></html>`;
  download(content, "text/html;charset=utf-8", `informe-${report.id}.html`);
}
