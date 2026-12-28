import { technicalActivitySection, technicalReportSections } from "../../supabase/functions/_shared/technicalReportSections";
import type {
  TechnicalWorkspace,
  TechnicalReport,
  TechnicalDocument,
} from "./technicalWorkflowService";
import {
  technicalSummary,
  technicalAllocationHours,
  technicalConsultantEconomics,
  technicalOrderControl,
  technicalMonthlyBalance,
} from "./technicalWorkflowService";
import {
  OFFICIAL_TECHNICAL_FORMATS,
  calculateGpsFor009FinancialControl,
  gps009Inputs,
  type AuthorizedBudget,
  GPS_FOR_009_OFFICIAL_PROFILE_TARIFFS,
  projectPriorInformation,
  projectOfferCharacteristics,
} from "./technicalOfficialFormats";
import { buildDocxBytes, buildXlsxBytes } from "./technicalOfficeExport";
import type { DocxSection, XlsxSheetInput } from "./technicalOfficeExport";
import type { GpsFor009Input } from "./technicalOfficialFormats";
import { technicalRecordSections } from "../../supabase/functions/_shared/technicalRecordData";

export type TechnicalExportFormat = "html" | "xlsx" | "docx";

function sectionsHtml(sections: DocxSection[]): string {
  return sections.map((section) => `<h2>${escape(section.heading)}</h2>${(section.paragraphs || []).map((p) => `<div class="prose-box">${escape(p)}</div>`).join("")}${section.table ? `<table class="grid"><thead><tr>${section.table.headers.map((h) => `<th>${escape(h)}</th>`).join("")}</tr></thead><tbody>${section.table.rows.map((row) => `<tr>${row.map((v) => `<td>${escape(v)}</td>`).join("")}</tr>`).join("")}</tbody></table>` : ""}`).join("");
}

/** The same project values feed Word, Excel and the printable official forms. */
function exportOfficialTables(
  data: TechnicalWorkspace,
  code: "GPS-FOR-003" | "GPS-FOR-009" | "GPS-FOR-011",
  format: TechnicalExportFormat,
  sections: DocxSection[],
  sheets?: XlsxSheetInput[],
) {
  const spec = OFFICIAL_TECHNICAL_FORMATS[code];
  const fileName = `${code}_${data.core.company.replace(/[^\w-]+/g, "_")}`;
  const meta: Array<[string, string, string, string]> = [
    ["EMPRESA", data.core.company, "NIT", data.core.companyNit || "-"],
    ["PROYECTO", data.core.title, "ARL", data.core.arl || "Directo"],
    ["INICIO", data.core.startDate, "FIN", data.core.endDate],
    ["ÓRDENES", data.orders.map((o) => o.reference).join(", ") || "-", "CONTACTO", data.core.contactEmail || "-"],
  ];
  if (format === "xlsx") {
    const titleRows = [[spec.fullLabel], ...meta, []];
    const workbookSheets: XlsxSheetInput[] = sheets || sections.map((section, index) => ({
      name: `${index + 1} ${section.heading}`.slice(0, 31),
      rows: [
        ...titleRows,
        ...(section.paragraphs || []).map((p) => [p]),
        ...(section.table ? [section.table.headers.map((value) => ({ value, header: true })), ...section.table.rows] : []),
      ],
    }));
    if (code === "GPS-FOR-003" || code === "GPS-FOR-011") {
      const last = sections.length - 1;
      workbookSheets[last] = activitySheet(data, code, workbookSheets[last].name, titleRows, sections[last]);
    }
    download(buildXlsxBytes(workbookSheets), "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", `${fileName}.xlsx`);
  } else {
    download(buildDocxBytes({ code: spec.code, version: spec.version, validity: spec.validity, title: spec.name, metaRows: meta, sections }), "application/vnd.openxmlformats-officedocument.wordprocessingml.document", `${fileName}.docx`);
  }
}

function previaRows(data: TechnicalWorkspace): string[][] {
  const { state } = projectPriorInformation(data);
  return [
    ["ÚLTIMA AUDITORÍA INTERNA", state.audInternaRev, state.audInternaCom, state.audInternaAcc, data.projectData?.priorInformation?.internalNotes || ""],
    ["ÚLTIMA AUDITORÍA EXTERNA", state.audExternaRev, state.audExternaCom, state.audExternaAcc, data.projectData?.priorInformation?.externalNotes || ""],
    ["ACCIDENTALIDAD", state.accidCentros, state.accidEventos, state.accidDetalle, data.projectData?.priorInformation?.accidentNotes || ""],
    ...(data.projectData?.priorInformation?.additionalRows || []).map(r => [r.criterion,r.review,r.finding,r.action,r.notes]),
  ];
}

/** Totals use the same population as technicalSummary. Verified progress remains a separate review. */
function activitySheet(
  data: TechnicalWorkspace,
  code: "GPS-FOR-003" | "GPS-FOR-011",
  name: string,
  titleRows: string[][],
  section: DocxSection,
): XlsxSheetInput {
  const pdt = code === "GPS-FOR-003";
  const table = section.table!;
  const planned = pdt ? "F" : "D", actual = pdt ? "L" : "I", state = pdt ? "M" : "K";
  const level = pdt ? "P" : "M", lastColumn = pdt ? "Q" : "N";
  const plannedIndex = pdt ? 5 : 3, actualIndex = pdt ? 11 : 8;
  const summary = technicalSummary(data);
  const totals = titleRows.length + 2;
  const header = totals + 1;
  const first = header + 1, last = header + table.rows.length;
  const range = (col: string) => `${col}${first}:${col}${last}`;
  const progress = (hours: number, done: number) => hours > 0 ? Math.round(done / hours * 10000) / 100 : 0;
  const ratio = (a: string, b: string) => `IF(${a}>0,ROUND(${b}/${a}*100,2),0)`;
  const heading = (value: string) => ({ value, header: true });
  const rows: XlsxSheetInput["rows"] = [
    ...titleRows,
    ["Programadas (h)", "Ejecutadas (h)", "Pendientes (h)", "Cumplimiento (%)"].map(heading),
    [
      { value: summary.plannedHours, bold: true, formula: table.rows.length
        ? `SUMIFS(${range(planned)},${range(level)},"Principal",${range(state)},"<>Cancelada")` : "0" },
      { value: summary.actualHours, bold: true, formula: table.rows.length ? `SUM(${range(actual)})` : "0" },
      { value: Math.max(0, summary.plannedHours - summary.actualHours), bold: true, formula: `MAX(0,A${totals}-B${totals})` },
      { value: progress(summary.plannedHours, summary.actualHours), bold: true, formula: ratio("A" + totals, "B" + totals) },
    ],
    [...table.headers, "Nivel", "Ejecución de horas (%)"].map(heading),
  ];
  table.rows.forEach((row, index) => {
    const activity = data.activities[index];
    const n = first + index;
    const result: XlsxSheetInput["rows"][number] = [...row];
    const hours = Number(row[plannedIndex]), done = Number(row[actualIndex]);
    result[plannedIndex] = hours;
    result[actualIndex] = done;
    if (pdt && activity.verifiedProgress != null) result[13] = activity.verifiedProgress;
    result.push(activity.parentId ? "Subactividad" : "Principal", {
      value: progress(hours, done), formula: ratio(planned + n, actual + n),
    });
    rows.push(result);
  });
  return { name, rows, freezeRows: header, freezeColumns: pdt ? 2 : 1,
    filterRange: table.rows.length ? `A${header}:${lastColumn}${last}` : undefined };
}

function activityExecutions(data: TechnicalWorkspace, activityId: string) {
  const ids = new Set(data.assignments.filter((a) => a.activityId === activityId).map((a) => a.id));
  return data.executions.filter((e) => ids.has(e.assignmentId) && e.outcome !== "cancelled" && e.review !== "returned");
}

const escape = (value: unknown) =>
  String(value ?? "").replace(
    /[&<>"']/g,
    (char) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        char
      ]!,
  );

function download(content: string | Uint8Array, type: string, name: string) {
  const payload =
    typeof content === "string"
      ? content
      : new Uint8Array(content).buffer;
  const url = URL.createObjectURL(new Blob([payload], { type })),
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

const cop = (value: number | null | undefined) =>
  value === null || value === undefined || !Number.isFinite(value)
    ? "Por registrar"
    : new Intl.NumberFormat("es-CO", {
        style: "currency",
        currency: "COP",
        minimumFractionDigits: 0,
        maximumFractionDigits: 2,
      }).format(value);

const BASE_OFFICIAL_STYLES = `
@page{size:A4 landscape;margin:14mm}
*{box-sizing:border-box}
body{font:12.5px/1.55 Arial,Helvetica,sans-serif;color:#1e293b;margin:24px auto;max-width:1080px;padding:18px;background:#fff}
.header-box{width:100%;border-collapse:collapse;margin-bottom:16px;border:2px solid #0b1f3a}
.header-box td,.header-box th{border:1px solid #0b1f3a;padding:8px 12px;font-size:12px}
.header-brand{font-weight:800;font-size:14px;color:#0b1f3a;width:24%;text-align:center}
.header-title{font-weight:800;font-size:16px;color:#0b1f3a;text-align:center;width:52%}
.header-meta{width:24%;font-size:11px;line-height:1.4}
h2{font-size:13.5px;color:#0b1f3a;background:#e2e8f0;padding:6px 10px;margin:16px 0 8px;border-left:4px solid #1d4ed8;text-transform:uppercase}
table.grid{width:100%;border-collapse:collapse;margin:10px 0 16px}
table.grid th,table.grid td{border:1px solid #cbd5e1;padding:7px 9px;font-size:11.5px;vertical-align:top;text-align:left}
table.grid th{background:#f1f5f9;color:#0b1f3a;font-weight:700}
.num{text-align:right;font-variant-numeric:tabular-nums}
.kpi-row{display:grid;grid-template-columns:repeat(4,1fr);gap:10px;margin:12px 0}
.kpi-card{border:1px solid #cbd5e1;padding:10px;border-radius:4px;background:#f8fafc}
.kpi-card small{display:block;font-size:10.5px;color:#475569;text-transform:uppercase}
.kpi-card strong{font-size:15px;color:#0b1f3a}
.prose-box{border:1px solid #cbd5e1;padding:10px 12px;background:#fff;margin-bottom:10px;white-space:pre-wrap}
.sign-grid{display:grid;grid-template-columns:1fr 1fr;gap:24px;margin-top:28px}
.sign-box{border-top:1px solid #0b1f3a;padding-top:8px;font-size:11.5px}
footer{border-top:1px solid #cbd5e1;padding-top:12px;margin-top:24px;color:#64748b;font-size:10.5px}
@media print{body{padding:0;margin:0;max-width:none}section{break-inside:avoid}}
`;

function renderOfficialHeader(spec: {
  code: string;
  version: string;
  validity: string;
  title: string;
}) {
  return `<table class="header-box">
    <tr>
      <td class="header-brand" rowspan="3">SOLPROSIG S.A.S.<br><small style="font-weight:400;font-size:10px">Sistema de Gestión de Calidad y SST</small></td>
      <td class="header-title" rowspan="3">${escape(spec.title)}</td>
      <td class="header-meta"><strong>CÓDIGO:</strong> ${escape(spec.code)}</td>
    </tr>
    <tr><td class="header-meta"><strong>VERSIÓN:</strong> ${escape(spec.version)}</td></tr>
    <tr><td class="header-meta"><strong>VIGENCIA:</strong> ${escape(spec.validity)}</td></tr>
  </table>`;
}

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
  rows.push([], ["Control de órdenes", "ARL", "Referencia", "Tipo de servicio", "Estado SIGGY", "Estado ARL", "Motivo de retiro o cancelación", "Horas autorizadas", "Planificadas", "Asignadas", "Ejecutadas", "Reconocidas", "Saldo de horas", "Documentos por revisar"]);
  for (const order of data.orders) {
    const c = technicalOrderControl(data, order);
    rows.push([data.core.title, order.arl, order.reference, order.serviceType, order.status, order.externalStatus, order.reason, order.authorizedHours, c.planned, c.assigned, c.actual, c.recognized, c.remaining, c.pendingReview]);
  }
  download(
    "\ufeff" + rows.map((row) => row.map(csv).join(";")).join("\r\n"),
    "text/csv;charset=utf-8",
    `cumplimiento-${data.core.id}.csv`,
  );
}

/**
 * Exports `GPS-FOR-005 · INFORME DE AVANCE PROYECTO (V003 · Vig. 14-06-2025)`
 */
export function exportTechnicalReport(
  data: TechnicalWorkspace,
  report: TechnicalReport,
  format: TechnicalExportFormat = "html",
) {
  const spec = OFFICIAL_TECHNICAL_FORMATS["GPS-FOR-005"];
  const final = report.cadence === "final";
  const company = report.approvedSnapshot?.company || data.core.company;
  const project = report.approvedSnapshot?.projectTitle || data.core.title;
  const title = final ? "Informe final gerencial" : spec.name;
  const code = final ? "Informe final" : spec.code;
  const base = (final ? "Informe_final_" : "GPS-FOR-005_Informe_Avance_") + company.replace(/[^\w-]+/g, "_") + "_" + report.from;
  const meta: Array<[string,string,string,string]> = [
    ["Empresa", company, "Proyecto", project], ["Informe", report.title, "Período", report.from + " a " + report.to],
    ["Elabora", report.contributors.map(c => c.name).join(", "), "Revisión", report.status === "approved" ? (report.approvedSnapshot?.reviewerName || "Dirección del proyecto") + " · " + (report.approvedSnapshot?.approvedAt?.slice(0,10) || "") : "Pendiente"],
  ];
  const sections = technicalReportSections(data, report);
  if (format === "docx") {
    download(buildDocxBytes({ code, title, version: final ? "1" : spec.version, validity: final ? report.to : spec.validity, metaRows: meta, sections }), "application/vnd.openxmlformats-officedocument.wordprocessingml.document", base + ".docx");
  } else if (format === "xlsx") {
    const rows: XlsxSheetInput["rows"] = [[title, code], ...meta];
    for (const section of sections) {
      rows.push([], [{value:section.heading, header:true}]);
      if (section.table) rows.push(section.table.headers, ...section.table.rows);
    }
    download(buildXlsxBytes([{ name: final ? "Informe final" : "Informe de avance", rows }]), "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", base + ".xlsx");
  } else {
    const header = renderOfficialHeader({ code, title, version: final ? "1" : spec.version, validity: final ? report.to : spec.validity });
    download('<!doctype html><html lang="es"><meta charset="utf-8"><title>' + escape(title) + '</title><style>' + BASE_OFFICIAL_STYLES + '</style><body>' + header + sectionsHtml([{heading:report.title, table:{headers:["","", "", ""], rows:meta}}, ...sections]) + '</body></html>', "text/html;charset=utf-8", base + ".html");
  }
}

/**
 * Exports any `TechnicalDocument` using its matching official SOLPROSIG template:
 * - `visit_record` -> `GPS-FOR-001` (Acta de Servicios V004)
 * - `weekly_report` -> `GPS-FOR-004` (Reporte Semanal In Situ V003)
 * - `deliverable` -> `GPS-FOR-011` (Gestión de Actividades V002)
 * - `final_report` -> `GPS-FOR-005` (Informe de Avance V003)
 * - `arl_attachment` -> `GPS-FOR-003` (Cronograma de Proyecto V003)
 */
export function buildOfficialDocumentPayload(
  data: TechnicalWorkspace,
  doc: TechnicalDocument,
  format: TechnicalExportFormat = "html",
): { bytes: Uint8Array | string; mimeType: string; fileName: string } {
  const templateCode = doc.templateName.match(/GPS-FOR-(?:001|003|004|005|009|011)\b/)?.[0] as keyof typeof OFFICIAL_TECHNICAL_FORMATS | undefined;
  const code = templateCode || (
    doc.type === "visit_record"
      ? "GPS-FOR-001"
      : doc.type === "weekly_report"
        ? "GPS-FOR-004"
        : doc.type === "deliverable"
          ? "GPS-FOR-011"
          : doc.type === "final_report"
            ? "GPS-FOR-005"
            : "GPS-FOR-003");
  const spec = OFFICIAL_TECHNICAL_FORMATS[code];
  const activity = data.activities.find((a) => a.id === doc.activityId);
  const assignment = data.assignments.find((a) => a.id === doc.assignmentId);
  const execution = data.executions.find((e) => e.id === doc.executionId);
  const relatedIssues = data.issues.filter(
    (iss) => !doc.activityId || iss.activityId === doc.activityId,
  );
  const safeBase = `${spec.code}_${doc.title.replace(/[^\w-]+/g, "_")}_v${doc.version}`;

  if ((doc.type === "visit_record" || doc.type === "weekly_report") && (doc.recordData || doc.recordRows)) {
    const sections = technicalRecordSections(doc.type, doc.recordData, doc.recordRows, (id) => data.activities.find((a) => a.id === id)?.title || "Sin actividad vinculada");
    if (doc.summary || doc.results || doc.commitments) sections.push({ heading: "Contenido anterior conservado", paragraphs: [doc.summary, doc.results, doc.commitments].filter(Boolean) });
    const meta: Array<[string, string, string, string]> = [["EMPRESA", data.core.company, "PROYECTO", data.core.title], ["PERÍODO", doc.period, "VERSIÓN", String(doc.version)]];
    if (format === "docx") return { bytes: buildDocxBytes({ code: spec.code, version: spec.version, validity: spec.validity, title: spec.name, metaRows: meta, sections }), mimeType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document", fileName: `${safeBase}.docx` };
    if (format === "xlsx") return { bytes: buildXlsxBytes(sections.map((section, i) => ({ name: `${i + 1} ${section.heading}`.slice(0, 31), rows: [[spec.fullLabel, data.core.company, data.core.title], ...(section.paragraphs || []).map((p) => [p]), ...(section.table ? [section.table.headers.map((value) => ({ value, header: true })), ...section.table.rows] : [])] }))), mimeType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", fileName: `${safeBase}.xlsx` };
    return { bytes: `<!doctype html><html lang="es"><head><meta charset="utf-8"><title>${escape(doc.title)}</title><style>${BASE_OFFICIAL_STYLES}</style></head><body>${renderOfficialHeader({ code: spec.code, version: spec.version, validity: spec.validity, title: spec.name })}<p>${escape(data.core.company)} · ${escape(data.core.title)} · ${escape(doc.period)}</p>${sectionsHtml(sections)}</body></html>`, mimeType: "text/html;charset=utf-8", fileName: `${safeBase}.html` };
  }

  if (format === "xlsx") {
    const bytes = buildXlsxBytes([
      {
        name: spec.code,
        rows: [
          [{ value: `SOLPROSIG S.A.S. — ${spec.name.toUpperCase()}`, header: true }, { value: `CÓDIGO: ${spec.code}`, header: true }, { value: `VERSIÓN: ${spec.version}`, header: true }, { value: `VIGENCIA: ${spec.validity}`, header: true }],
          [{ value: "CLIENTE / EMPRESA:", bold: true }, `${data.core.company} (${data.core.companyNit || "Sin NIT"})`, { value: "FECHA / PERÍODO:", bold: true }, execution?.date || doc.period || data.core.startDate],
          [{ value: "PROYECTO / SERVICIO:", bold: true }, data.core.title, { value: "LUGAR / MODALIDAD:", bold: true }, assignment?.location?.label || assignment?.location?.municipality || "Sede Cliente / Virtual"],
          [{ value: "ACTIVIDAD PDT:", bold: true }, activity?.title || doc.title, { value: "DURACIÓN / HORAS:", bold: true }, `${execution?.actualHours ?? assignment?.hours ?? activity?.plannedHours ?? "-"} h`],
          [{ value: "CONSULTOR:", bold: true }, assignment?.personName || "Equipo Técnico SOLPROSIG", { value: "ESTADO:", bold: true }, doc.status.toUpperCase()],
          [],
          [{ value: "1. DESCRIPCIÓN / RESUMEN DEL SERVICIO", header: true }, { value: doc.summary || "-" }, "", ""],
          [{ value: "2. TEMAS ABORDADOS Y RESULTADOS", header: true }, { value: doc.results || execution?.result || "-" }, "", ""],
          [{ value: "3. COMPROMISOS Y RIESGOS", header: true }, { value: doc.commitments || "-" }, "", ""],
          ...(relatedIssues.length
            ? [
                [],
                [{ value: "TIPO", header: true }, { value: "COMPROMISO / RIESGO", header: true }, { value: "RESPONSABLE", header: true }, { value: "PLAZO / ESTADO", header: true }],
                ...relatedIssues.map((iss) => [iss.type.toUpperCase(), `${iss.title}: ${iss.immediateAction || iss.description}`, iss.owner, `${iss.dueDate || "-"} (${iss.status})`]),
              ]
            : []),
        ],
      },
    ]);
    return {
      bytes,
      mimeType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      fileName: `${safeBase}.xlsx`,
    };
  }

  if (format === "docx") {
    const bytes = buildDocxBytes({
      code: spec.code,
      version: spec.version,
      validity: spec.validity,
      title: spec.name.toUpperCase(),
      metaRows: [
        ["CLIENTE / EMPRESA:", `${data.core.company} (${data.core.companyNit || "Sin NIT"})`, "FECHA / PERÍODO:", execution?.date || doc.period || data.core.startDate],
        ["PROYECTO / SERVICIO:", data.core.title, "MODALIDAD / LUGAR:", assignment?.location?.label || assignment?.location?.municipality || "Sede Cliente / Virtual"],
        ["ACTIVIDAD PDT:", activity?.title || doc.title, "DURACIÓN / HORAS:", `${execution?.actualHours ?? assignment?.hours ?? activity?.plannedHours ?? "-"} h`],
        ["CONSULTOR SOLPROSIG:", assignment?.personName || "Equipo Técnico SOLPROSIG", "ESTADO REVISIÓN:", doc.status.toUpperCase()],
      ],
      sections: [
        ...(activity
          ? [
              {
                heading: "1. Descripción del servicio prestado (Acción del PDT)",
                table: {
                  headers: ["ACCIÓN DEL PDT", "DESCRIPCIÓN", "ENTREGABLE", "AVANCE %"],
                  rows: [[activity.requirement || activity.action || "Según PDT", activity.description || activity.title, activity.deliverables || "-", `${activity.verifiedProgress ?? 0}%`]],
                },
                paragraphs: [doc.summary || "Sin resumen registrado."],
              },
            ]
          : [
              {
                heading: "1. Descripción del servicio prestado / Trabajo realizado",
                paragraphs: [doc.summary || "Sin resumen registrado."],
              },
            ]),
        {
          heading: "2. Principales temas abordados, resultados y horas documentales",
          paragraphs: [doc.results || execution?.result || "Sin resultados registrados."],
        },
        {
          heading: "3. Compromisos (Cliente / SOLPROSIG) y acciones preventivas",
          paragraphs: [doc.commitments || "Sin compromisos registrados."],
          ...(relatedIssues.length
            ? {
                table: {
                  headers: ["TIPO", "COMPROMISO / RIESGO", "ACCIÓN", "RESPONSABLE", "PLAZO"],
                  rows: relatedIssues.map((iss) => [iss.type.toUpperCase(), iss.title, iss.immediateAction || iss.description, iss.owner, iss.dueDate || "-"]),
                },
              }
            : {}),
        },
      ],
      signLeftTitle: "FIRMA EMPRESA USUARIA / CLIENTE:",
      signLeftBody: `Responsable: ${data.core.company}\nCorreo: ${data.core.contactEmail || "-"}`,
      signRightTitle: "FIRMA SOLPROSIG S.A.S.:",
      signRightBody: `Consultor: ${assignment?.personName || "Equipo Técnico"}\nRevisión: ${doc.reviewNotes || doc.status}`,
    });
    return {
      bytes,
      mimeType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      fileName: `${safeBase}.docx`,
    };
  }

  const html = `<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${escape(spec.code)} - ${escape(doc.title)}</title><style>${BASE_OFFICIAL_STYLES}</style></head><body>
  ${renderOfficialHeader({
    code: spec.code,
    version: spec.version,
    validity: spec.validity,
    title: spec.name.toUpperCase(),
  })}
  <table class="grid">
    <tr>
      <th>CLIENTE / EMPRESA USUARIA:</th>
      <td>${escape(data.core.company)} (${escape(data.core.companyNit || "Sin NIT")})</td>
      <th>FECHA / PERÍODO:</th>
      <td>${escape(execution?.date || doc.period || data.core.startDate)}</td>
    </tr>
    <tr>
      <th>PROYECTO / SERVICIO:</th>
      <td>${escape(data.core.title)}</td>
      <th>MODALIDAD / LUGAR:</th>
      <td>${escape(assignment?.location?.label || assignment?.location?.municipality || "Sede Cliente / Virtual")}</td>
    </tr>
    <tr>
      <th>ACTIVIDAD DESARROLLADA (PDT):</th>
      <td>${escape(activity?.title || doc.title)}</td>
      <th>DURACIÓN / HORAS:</th>
      <td>${escape(execution?.actualHours ?? assignment?.hours ?? activity?.plannedHours ?? "-")} h</td>
    </tr>
    <tr>
      <th>CONSULTOR / PROFESIONAL SOLPROSIG:</th>
      <td>${escape(assignment?.personName || "Equipo Técnico SOLPROSIG")}</td>
      <th>CORREO CONTACTO EMPRESA:</th>
      <td>${escape(data.core.contactEmail || "Por registrar")}</td>
    </tr>
    <tr>
      <th>FORMATO APLICADO:</th>
      <td>${escape(doc.templateName || spec.fullLabel)} (Versión doc v${doc.version})</td>
      <th>ESTADO DE REVISIÓN:</th>
      <td><strong>${escape(doc.status.toUpperCase())}</strong></td>
    </tr>
  </table>

  <h2>1. Descripción del servicio prestado / Trabajo realizado según PDT</h2>
  ${
    activity
      ? `<table class="grid">
          <thead>
            <tr><th>ACCIÓN DEL PDT / REQUISITO</th><th>DESCRIPCIÓN DE LA ACTIVIDAD</th><th>ENTREGABLE ESPERADO</th><th>ESTADO / AVANCE</th></tr>
          </thead>
          <tbody>
            <tr>
              <td>${escape(activity.requirement || activity.action || "Según PDT")}</td>
              <td>${escape(activity.description || activity.title)}</td>
              <td>${escape(activity.deliverables || "-")}</td>
              <td>${escape(activity.status)} (${activity.verifiedProgress ?? 0}%)</td>
            </tr>
          </tbody>
        </table>`
      : ""
  }
  <div class="prose-box">${escape(doc.summary || "Sin resumen registrado.")}</div>

  <h2>2. Principales temas abordados, resultados y horas documentales</h2>
  <div class="prose-box">${escape(doc.results || execution?.result || "Sin resultados registrados.")}</div>

  <h2>3. Compromisos (Cliente / SOLPROSIG) y acciones preventivas vs. riesgos</h2>
  <div class="prose-box">${escape(doc.commitments || "Sin compromisos registrados en el documento.")}</div>
  ${
    relatedIssues.length
      ? `<table class="grid">
          <thead>
            <tr><th>TIPO</th><th>COMPROMISO / RIESGO</th><th>ACCIÓN / SOLUCIÓN</th><th>RESPONSABLE</th><th>FECHA PLAZO</th><th>ESTADO</th></tr>
          </thead>
          <tbody>
            ${relatedIssues
              .map(
                (iss) => `<tr>
              <td>${escape(iss.type.toUpperCase())}</td>
              <td><strong>${escape(iss.title)}</strong><br>${escape(iss.description)}</td>
              <td>${escape(iss.immediateAction || iss.resolution || "-")}</td>
              <td>${escape(iss.owner)} (${escape(iss.responsibleParty.toUpperCase())})</td>
              <td>${escape(iss.dueDate || "-")}</td>
              <td>${escape(iss.status)}</td>
            </tr>`,
              )
              .join("")}
          </tbody>
        </table>`
      : ""
  }

  <div class="sign-grid">
    <div class="sign-box"><strong>FIRMA EMPRESA USUARIA / CLIENTE:</strong><br>Responsable: ${escape(data.core.company)}<br><small>Correo: ${escape(data.core.contactEmail || "-")}</small></div>
    <div class="sign-box"><strong>FIRMA SOLPROSIG S.A.S.:</strong><br>Consultor: ${escape(assignment?.personName || "Equipo Técnico")}<br><small>Revisión Dirección: ${escape(doc.reviewNotes || doc.status)}</small></div>
  </div>
  <footer>Formato Oficial ${escape(spec.code)} Versión ${escape(spec.version)} (Vigencia ${escape(spec.validity)}) · Documento ${escape(doc.id)} · SIGGY v4.5 Enterprise.</footer></body></html>`;

  return {
    bytes: html,
    mimeType: "text/html;charset=utf-8",
    fileName: `${safeBase}.html`,
  };
}

export function exportTechnicalDocumentOfficial(
  data: TechnicalWorkspace,
  doc: TechnicalDocument,
  format: TechnicalExportFormat = "html",
) {
  const payload = buildOfficialDocumentPayload(data, doc, format);
  download(payload.bytes, payload.mimeType, payload.fileName);
}

/**
 * Exports `GPS-FOR-003 · CRONOGRAMA DE PROYECTO (V003 · Vig. 14/02/2026)`
 */
export function exportTechnicalPdtCronogramaGps003(data: TechnicalWorkspace, format: TechnicalExportFormat = "html") {
  const spec = OFFICIAL_TECHNICAL_FORMATS["GPS-FOR-003"];
  const summary = technicalSummary(data);
  const progHours = summary.plannedHours;
  const ejeHours = summary.actualHours;
  const pendHours = Math.max(0, progHours - ejeHours);
  const cumplimientoPct =
    progHours > 0 ? Math.round((ejeHours / progHours) * 100) : 0;

  const responsible = (id: string) => Array.from(new Set(data.assignments.filter(a => a.activityId === id && a.status !== "cancelled").map(a => a.personName))).join(", ");
  const consultores = Array.from(
    new Set(data.assignments.map((a) => a.personName).filter(Boolean)),
  ).join(" - ");

  const prior = data.projectData?.priorInformation;
  const priorMeta = [prior?.preparedBy && "Diligenciado por: " + prior.preparedBy, prior?.preparedDate && "Fecha: " + prior.preparedDate, prior?.expectedResult && "Resultado esperado: " + prior.expectedResult].filter((v): v is string => Boolean(v));
  if (format !== "html") {
    exportOfficialTables(data, "GPS-FOR-003", format, [
      { heading: "ÍTEM A: Información Previa", paragraphs: priorMeta, table: { headers: ["CRITERIO", "REVISIÓN", "COMENTARIO", "ACCIÓN DE CUIDADO", "OBSERVACIONES"], rows: previaRows(data) } },
      { heading: "Cronograma PDT", paragraphs: [`PROG: ${progHours} h · EJE: ${ejeHours} h · PENDIENTES: ${pendHours} h · Cumplimiento: ${cumplimientoPct}%`, `Consultores: ${consultores || "Por asignar"}`], table: {
        headers: ["MES", "ACTIVIDAD", "REQUISITO", "HALLAZGO", "ACCIÓN", "HORAS PROGRAMADAS", "PROCESO", "FECHA PROGRAMADA", "RESPONSABLES", "ENTREGABLE", "FECHA ENTREGA", "HORAS EJECUTADAS", "ESTADO", "AVANCE VERIFICADO %", "OBSERVACIONES"],
        rows: data.activities.map((act) => [act.month, act.title, act.requirement, act.finding || act.description, act.action, String(act.plannedHours), act.processes || "", act.scheduledDate || "", responsible(act.id), act.deliverables, act.dueDate, String(activityExecutions(data, act.id).reduce((s, e) => s + (e.actualHours), 0)), act.status === "cancelled" ? "Cancelada" : "Planificada", String(act.verifiedProgress ?? "Sin verificar"), [act.recommendations, act.progressReviewNotes, act.reason].filter(Boolean).join("\n")]),
      } },
    ]);
    return;
  }

  const html = `<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${escape(spec.code)} - Cronograma PDT</title><style>${BASE_OFFICIAL_STYLES}</style></head><body>
  ${renderOfficialHeader({
    code: spec.code,
    version: spec.version,
    validity: spec.validity,
    title: "CRONOGRAMA DE PROYECTOS (PLAN DE TRABAJO PDT)",
  })}
  <table class="grid">
    <tr>
      <th>CONTRATO / ORDEN No.:</th>
      <td>${escape(data.orders.map((o) => o.reference).join(", ") || data.core.quoteReference || "No aplica")}</td>
      <th>NOMBRE DE LA EMPRESA USUARIA:</th>
      <td>${escape(data.core.company)} (${escape(data.core.companyNit || "-")})</td>
      <th>AVANCE GENERAL:</th>
      <td class="num"><strong>${cumplimientoPct}%</strong></td>
    </tr>
    <tr>
      <th>ALCANCE:</th>
      <td>${escape(data.core.scope || data.core.title)}</td>
      <th>CONTACTO EMPRESA:</th>
      <td>${escape(data.core.contactEmail || "-")}</td>
      <th>ESTADO PROYECTO:</th>
      <td>${escape(data.state.toUpperCase())}</td>
    </tr>
    <tr>
      <th>CLIENTE / ARL:</th>
      <td>${escape(data.core.arl || "Directo")}</td>
      <th>FECHA DE INICIO:</th>
      <td>${escape(data.core.startDate)}</td>
      <th>FECHA DE FINALIZACIÓN:</th>
      <td>${escape(data.core.endDate)}</td>
    </tr>
    <tr>
      <th>MODALIDAD / TRATAMIENTO:</th>
      <td>${data.core.kind === "project" ? "Proyecto Acompañamiento" : "Servicio Puntual"}</td>
      <th>CONSULTOR(ES) ASIGNADO(S):</th>
      <td colspan="3">${escape(consultores || "Por asignar")}</td>
    </tr>
  </table>

  <h2>ÍTEM A: Información Previa (Hoja 1 · GPS-FOR-003)</h2>
  <p>${priorMeta.map(escape).join(" · ")}</p>
  <table class="grid">
    <thead>
      <tr>
        <th>CRITERIO</th>
        <th>REVISIÓN</th>
        <th>COMENTARIO</th>
        <th>ACCIÓN DE CUIDADO</th>
        <th>OBSERVACIONES</th>
      </tr>
    </thead>
    <tbody>
      ${previaRows(data).map(
        (row) => `<tr>
          ${row.map((value) => `<td>${escape(value)}</td>`).join("")}
        </tr>`,
      ).join("")}
    </tbody>
  </table>

  <h2>Planificación del Proyecto (Estructura GPS-FOR-003)</h2>
  <table class="grid">
    <thead>
      <tr>
        <th>MES</th>
        <th>ACTIVIDAD / CAPÍTULO</th>
        <th>REQUISITO</th>
        <th>COMENTARIO / HALLAZGO</th>
        <th>ACCIÓN ACORDADA</th>
        <th class="num">HORAS / PESO</th>
        <th>PROCESO</th><th>FECHA PROGRAMADA</th><th>RESPONSABLES</th><th>ENTREGABLE TAREA</th>
        <th>FECHA ENTREGA</th>
        <th class="num">HORAS EJECUTADAS</th>
        <th>ESTADO</th>
        <th class="num">AVANCE %</th>
        <th>OBSERVACIONES</th>
      </tr>
    </thead>
    <tbody>
      ${
        data.activities.length
          ? data.activities
              .map((act) => {
                const actExecHours = activityExecutions(data, act.id).reduce((sum, e) => sum + e.actualHours, 0);
                return `<tr>
                  <td>${escape(act.month)}</td>
                  <td><strong>${escape(act.title)}</strong></td>
                  <td>${escape(act.requirement || "-")}</td>
                  <td>${escape(act.finding || act.description || "-")}</td>
                  <td>${escape(act.action || "-")}</td>
                  <td class="num">${act.plannedHours}</td>
                  <td>${escape(act.processes)}</td><td>${escape(act.scheduledDate)}</td><td>${escape(responsible(act.id))}</td>
                  <td>${escape(act.deliverables || "-")}</td>
                  <td>${escape(act.dueDate || "-")}</td>
                  <td class="num">${actExecHours}</td>
                  <td>${escape(act.status.toUpperCase())}</td>
                  <td class="num">${act.verifiedProgress == null ? "Sin verificar" : act.verifiedProgress + "%"}</td>
                  <td>${escape([act.recommendations, act.progressReviewNotes, act.reason].filter(Boolean).join(" · ") || "-")}</td>
                </tr>`;
              })
              .join("")
          : `<tr><td colspan="12">No hay actividades registradas en el PDT todavía.</td></tr>`
      }
    </tbody>
    <tfoot>
      <tr>
        <th colspan="5" class="num">HORAS PROGRAMADAS (PROG):</th>
        <th class="num">${progHours}</th>
        <th colspan="2" class="num">HORAS EJECUTADAS (EJE):</th>
        <th class="num">${ejeHours}</th>
        <th class="num">PENDIENTES: ${pendHours}</th>
        <th class="num">${cumplimientoPct}%</th>
        <th>Cumplimiento PDT</th>
      </tr>
    </tfoot>
  </table>
  <footer>Formato Oficial ${escape(spec.code)} Versión ${escape(spec.version)} (Vigencia ${escape(spec.validity)}) · Exportado desde SIGGY v4.5 Enterprise.</footer></body></html>`;

  download(
    html,
    "text/html;charset=utf-8",
    `GPS-FOR-003_Cronograma_PDT_${data.core.company.replace(/[^\w-]+/g, "_")}.html`,
  );
}

/**
 * Exports `GPS-FOR-011 · GESTIÓN DE ACTIVIDADES (V002 · Vig. 03/02/2026)`
 */
export function exportTechnicalActivityManagementGps011(
  data: TechnicalWorkspace,
  format: TechnicalExportFormat = "html",
) {
  const spec = OFFICIAL_TECHNICAL_FORMATS["GPS-FOR-011"];
  const summary = technicalSummary(data);
  const progHours = summary.plannedHours;
  const ejeHours = summary.actualHours;
  const pendHours = Math.max(0, progHours - ejeHours);
  const cumplimientoPct =
    progHours > 0 ? Math.round((ejeHours / progHours) * 100) : 0;
  const consultores = Array.from(
    new Set(data.assignments.map((a) => a.personName).filter(Boolean)),
  ).join(" - ");

  if (format !== "html") {
    exportOfficialTables(data, "GPS-FOR-011", format, [{ ...technicalActivitySection(data), paragraphs: ["Horas programadas: " + progHours + " · Ejecutadas: " + ejeHours + " · Pendientes: " + pendHours] }]);
    return;
  }

  const html = `<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${escape(spec.code)} - Gestión de Actividades</title><style>${BASE_OFFICIAL_STYLES}</style></head><body>
  ${renderOfficialHeader({
    code: spec.code,
    version: spec.version,
    validity: spec.validity,
    title: "GESTIÓN DE ACTIVIDADES",
  })}
  <table class="grid">
    <tr>
      <th>ACTIVIDAD PRINCIPAL:</th>
      <td>${escape(data.core.title)}</td>
      <th>NOMBRE DE LA EMPRESA USUARIA:</th>
      <td>${escape(data.core.company)}</td>
      <th>CONSULTOR ASIGNADO:</th>
      <td>${escape(consultores || "Por asignar")}</td>
    </tr>
    <tr>
      <th>ALCANCE:</th>
      <td>${escape(data.core.scope || "Según orden de servicio")}</td>
      <th>CONTACTO EMPRESA:</th>
      <td>${escape(data.core.contactEmail || "-")}</td>
      <th>CLIENTE / ARL:</th>
      <td>${escape(data.core.arl || "Directo")}</td>
    </tr>
    <tr>
      <th>FECHA DE INICIO:</th>
      <td>${escape(data.core.startDate)}</td>
      <th>FECHA DE FINALIZACIÓN:</th>
      <td>${escape(data.core.endDate)}</td>
      <th>ORDEN DE SERVICIO:</th>
      <td>${escape(data.orders.map((o) => o.reference).join(", ") || data.core.quoteReference || "-")}</td>
    </tr>
  </table>

  ${sectionsHtml([technicalActivitySection(data)])}
  <table class="grid" style="max-width:540px">
    <tr><th>PROG (Horas Programadas)</th><td class="num"><strong>${progHours}</strong></td></tr>
    <tr><th>EJE (Horas Ejecutadas)</th><td class="num"><strong>${ejeHours}</strong></td></tr>
    <tr><th>PENDIENTES</th><td class="num"><strong>${pendHours}</strong></td></tr>
    <tr><th>% Cumplimiento</th><td class="num"><strong>${cumplimientoPct}%</strong></td></tr>
  </table>

  <div class="sign-grid">
    <div class="sign-box"><strong>APROBADO POR (CLIENTE O PROYECTOS):</strong><br>Nombre / Firma: ___________________________<br>Cargo: ___________________________</div>
    <div class="sign-box"><strong>CONSULTOR / COORDINACIÓN SOLPROSIG:</strong><br>${escape(consultores || "Equipo Técnico SOLPROSIG")}<br><small>Fecha: ${escape(new Date().toISOString().slice(0, 10))}</small></div>
  </div>
  <footer>Formato Oficial ${escape(spec.code)} Versión ${escape(spec.version)} (Vigencia ${escape(spec.validity)}) · Exportado desde SIGGY v4.5 Enterprise.</footer></body></html>`;

  download(
    html,
    "text/html;charset=utf-8",
    `GPS-FOR-011_Gestion_Actividades_${data.core.company.replace(/[^\w-]+/g, "_")}.html`,
  );
}

/**
 * Exports `GPS-FOR-009 · CONTROL DE PROYECTOS (V002 · Vig. 01/02/2025)`
 */
export function exportTechnicalFinancialControlGps009(
  data: TechnicalWorkspace,
  customParams?: Partial<GpsFor009Input>,
  format: TechnicalExportFormat = "html",
  pass: AuthorizedBudget | null = null,
) {
  const spec = OFFICIAL_TECHNICAL_FORMATS["GPS-FOR-009"];
  const summary = technicalSummary(data);
  const params = gps009Inputs(data, summary, pass, customParams);
  const quotedVat = data.projectData?.quotationPricing?.ivaPct;
  const model = calculateGpsFor009FinancialControl(params, pass, quotedVat);
  const consultantRows = technicalConsultantEconomics(data);
  const offerRows = projectOfferCharacteristics(data).rows;

  const periods = [...data.periods].sort((a, b) => a.month.localeCompare(b.month));
  const activityMonth = new Map(data.activities.map((a) => [a.id, a.month]));
  const assigned = new Map<string, number>();
  for (const a of data.assignments) {
    const month = activityMonth.get(a.activityId);
    if (month) assigned.set(month, (assigned.get(month) ?? 0) + technicalAllocationHours(data, a) * (a.hourlyPay ?? 0));
  }
  const balanceSection: DocxSection = {heading:"Liquidación mensual y saldo acumulado",table:{
    headers:["Mes","Recurso autorizado","Adicionales recibidos","Gastos y pagos","Saldo del mes","Saldo acumulado","Facturas cobradas","Resultado operativo registrado"],
    rows:technicalMonthlyBalance(data).map(r => [r.month,r.resource,r.additional,r.expenses,r.balance,r.cumulative,r.collected,r.operatingResult ?? "Pendiente de bases netas o tarifas"].map(String))
  }};

  if (format !== "html") {
    const controls: Array<[string, number, string?]> = [
      ["Valor antes de IVA", model.valorAntesIva],
      ["IVA %", model.ivaPct],
      ["Valor IVA", model.valorIva, pass ? undefined : quotedVat != null ? "ROUND(B3*B4/100,2)" : "ROUND(B3*B4/100,0)"],
      ["Valor total contrato", model.valorTotalContrato, "B3+B5"],
      [pass?.withholding_unspecified ? "Retención sin informar (0 para cálculo)" : "Retención %", model.retencionPct],
      ["Valor retención", model.valorRetencion, pass ? "ROUND(B3*B7/100,2)" : "ROUND(B3*B7/100,0)"],
      ["Base menos retención", model.totalIvaRetencion, "MAX(0,ROUND(B3-B8,2))"],
      ["Utilidad %", model.utilidadPct],
      ["Valor utilidad", model.valorUtilidad, "ROUND(B9*B10/100,0)"],
      ["Gasto administrativo %", model.gastoAdminPct],
      ["Valor gasto administrativo", model.valorGastoAdmin, "ROUND(B9*B12/100,0)"],
      [pass ? "Recurso autorizado por Comercial" : "Recurso intervención", model.recursoIntervencion, pass ? undefined : "MAX(0,ROUND(B9-B11-B13,2))"],
      ["Imprevisto %", model.imprevistoPct],
      ["Valor imprevisto", model.valorImprevisto, pass ? "ROUND(B14*B15/100,2)" : "ROUND(B14*B15/100,0)"],
      ["Suvenires y comisiones", model.suveniresComisiones],
      ["Disponible", model.disponible, "MAX(0,ROUND(B14-B16-B17,2))"],
      ["Número de meses", model.numeroMeses],
      ["Mes operativo", model.mesOperativo, "IF(B19>0,ROUND(B18/B19,2),0)"],
      ["Imprevisto mes", model.imprevistoMes, "IF(B19>0,ROUND(B16/B19,2),0)"],
      ["Horas operativas por mes", model.horasMesOperativa, pass ? "IF(B19>0,B24/B19,0)" : undefined],
      ["Horas administrativas por mes", model.horasAdministrativasMes],
      [pass ? "Horas de equipo autorizadas" : "Total horas operativas", model.totalHorasOperativas, pass ? undefined : "ROUND(B19*B22,4)"],
      ["Tope global por hora antes de gastos fijos", model.valorMaximoHora, "IF(AND(B19>0,B24>0),ROUNDDOWN(B18/B24,0),0)"],
    ];
    // Keep references stable, without presenting absent margins as authorized zeroes.
    if (pass) {
      controls.splice(7, 4,
        ["IVA aprobado", model.valorIva, "B5"],
        ["Retención aprobada", model.valorRetencion, "B8"],
        ["Cobro neto", model.valorTotalContrato - model.valorRetencion, "ROUND(B6-B8,2)"],
        ["Base neta fuera del recurso", model.totalIvaRetencion - pass.resource, "ROUND(B9-B14,2)"]);
      controls[1] = ["IVA efectivo %", model.ivaPct, "IF(B3>0,ROUND(B5/B3*100,6),0)"];
    }
    const sections: DocxSection[] = [
      { heading: "Control financiero", table: { headers: ["CONCEPTO", "VALOR"], rows: controls.map(([label, value]) => [label, String(value)]) } },
      { heading: "Consultores", table: {
        headers: ["CONSULTOR", "HORAS ASIGNADAS", "HORAS REALES", "HORAS RECONOCIDAS", "TOTAL PREVISTO",
          "DEVENGADO APROBADO", "PAGADO", "PENDIENTE", "PAGADO SOBRE LO APROBADO POR ASIGNACIÓN"],
        rows: consultantRows.map((r) => [r.personName, r.assignedHours, r.actualHours, r.recognizedHours,
          r.plannedPay, r.recognizedPay, r.paidAmount, r.pendingRecognizedPay, r.paidAboveRecognized].map(String)),
      } },
      { heading: "Característica de la Oferta", table: { headers: ["DESCRIPCIÓN", "CANTIDAD / MES", "EVIDENCIA", "TOTAL OFERTA", "OBSERVACIÓN"], rows: offerRows.map((r) => [r.description, String(r.monthlyQuantity), r.evidence, String(r.totalQuantity), r.observation]) } },
      { heading: "Tarifas 2025", table: { headers: ["PERFIL", "VALOR ANTES IVA", "RETENCIÓN", "BASE MENOS RETENCIÓN", "UTILIDAD", "GASTO ADMINISTRATIVO", "RECURSO INTERVENCIÓN"], rows: GPS_FOR_009_OFFICIAL_PROFILE_TARIFFS.map((r) => [r.perfil, r.valorAntesIva, r.retencion, r.totalIvaRetencion, r.utilidad, r.gastoAdministrativo, r.recursoIntervencion].map(String)) } },
      { heading: "Recurso mensual", table: {
        headers: ["MES", "RECURSO DEL MES", "RESERVA", "COSTOS FIJOS", "ESTADO", "CONSULTORES", "SALDO PLANIFICADO", "TOPE POR HORA"],
        rows: periods.map((p) => {
          const cost = assigned.get(p.month) ?? 0;
          return [p.month, p.authorizedAmount ?? "Por autorizar", p.reserveAmount, p.fixedCosts,
            p.approved ? "Autorizado" : "Borrador", cost,
            p.authorizedAmount == null ? "Pendiente" : p.authorizedAmount - p.reserveAmount - p.fixedCosts - cost,
            p.hourlyCeiling ?? "Sin definir"].map(String);
        }),
      } },
      balanceSection,
      { heading: "Gastos previstos", table: {
        headers: ["MES", "CONCEPTO", "CANTIDAD", "VALOR UNITARIO", "TOTAL"],
        rows: periods.flatMap((p) => {
          const lines = p.expenseLines?.length ? p.expenseLines : p.fixedCosts
            ? [{ label: "Costos registrados sin desglose", quantity: 1, amount: p.fixedCosts }] : [];
          return lines.map((line) => [p.month, line.label, line.quantity, line.amount, line.quantity * line.amount].map(String));
        }),
      } },
    ];
    const sheets: XlsxSheetInput[] = sections.map((section) => ({ name: section.heading, rows: [[spec.fullLabel, data.core.company, data.core.title], section.table!.headers.map((value) => ({ value, header: true })), ...section.table!.rows] }));
    sheets[0].rows = [[spec.fullLabel, data.core.company, data.core.title], [{ value: "CONCEPTO", header: true }, { value: "VALOR", header: true }], ...controls.map(([label, value, formula]) => [label, { value, formula }])];
    // Keep leading zeros in descriptions, evidence and names.
    const numericColumns = [[], [1,2,3,4,5,6,7,8], [1,3], [1,2,3,4,5,6], [1,2,3,5,6,7], [1,2,3,4,5,6,7], [2,3,4]];
    sheets.forEach((sheet, i) => {
      sheet.freezeRows = 2;
      sheet.freezeColumns = 1;
      sheet.rows.slice(2).forEach((row) => {
        for (const column of numericColumns[i]) {
          const value = row[column];
          if (typeof value === "string" && /^-?\d+(\.\d+)?$/.test(value)) row[column] = Number(value);
        }
      });
    });
    const [, , , , resources, ledger, expenses] = sheets;
    const range = (sheet: XlsxSheetInput, col: string) => `'${sheet.name}'!$${col}$3:$${col}$${sheet.rows.length}`;
    expenses.rows.slice(2).forEach((row, i) => {
      row[4] = { value: Number(row[4]), formula: `C${i + 3}*D${i + 3}` };
    });
    resources.rows.slice(2).forEach((row, i) => {
      const n = i + 3;
      if (expenses.rows.length > 2) {
        row[3] = { value: Number(row[3]), formula: `ROUND(SUMIF(${range(expenses,"A")},A${n},${range(expenses,"E")}),2)` };
      }
      if (typeof row[1] === "number") {
        row[6] = { value: Number(row[6]), formula: `ROUND(B${n}-C${n}-D${n}-F${n},2)`, bold: true };
      }
    });
    ledger.rows.slice(2).forEach((row, index) => {
      const n = index + 3;
      if (resources.rows.length > 2) {
        row[1] = { value: Number(row[1]), formula:
          `SUMIFS(${range(resources,"B")},${range(resources,"A")},A${n},${range(resources,"E")},"Autorizado")` };
      }
      row[4] = { value: Number(row[4]), formula: `ROUND(B${n}+C${n}-D${n},2)` };
      row[5] = { value: Number(row[5]), formula: `ROUND(SUM(E$3:E${n}),2)`, bold: true };
    });
    exportOfficialTables(data, "GPS-FOR-009", format, sections, sheets);
    return;
  }

  const html = `<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${escape(spec.code)} - Control de Proyectos</title><style>${BASE_OFFICIAL_STYLES}</style></head><body>
  ${renderOfficialHeader({
    code: spec.code,
    version: spec.version,
    validity: spec.validity,
    title: "DISTRIBUCIÓN Y CONTROL DE PROYECTOS",
  })}

  <h2>1. Control Financiero del Proyecto (Modelo Oficial GPS-FOR-009)</h2>
  ${pass ? "<p>Se distribuye el recurso autorizado en el pase comercial. Los descuentos comerciales ya están contemplados.</p>" : ""}
  <table class="grid">
    <thead>
      <tr>
        <th>EMPRESA</th>
        <th>ORDEN DE SERVICIO</th>
        <th>ACTIVIDAD / PROYECTO</th>
        <th>ESTADO</th>
        <th>INICIO / FIN</th>
        <th class="num">MESES</th>
        <th class="num">VALOR TOTAL CONTRATO</th>
        <th class="num">IVA (${model.ivaPct}%)</th>
        <th class="num">VALOR ANTES DE IVA</th>
        <th class="num">RETENCIÓN (${pass?.withholding_unspecified ? "sin informar" : model.retencionPct+"%"})</th>
        <th class="num">BASE MENOS RETENCIÓN</th>
      </tr>
    </thead>
    <tbody>
      <tr>
        <td><strong>${escape(data.core.company)}</strong></td>
        <td>${escape(data.orders.map((o) => o.reference).join(", ") || data.core.quoteReference || "-")}</td>
        <td>${escape(data.core.title)}</td>
        <td>${escape(data.state.toUpperCase())}</td>
        <td>${escape(data.core.startDate)} → ${escape(data.core.endDate)}</td>
        <td class="num">${model.numeroMeses}</td>
        <td class="num">${cop(model.valorTotalContrato)}</td>
        <td class="num">${cop(model.valorIva)}</td>
        <td class="num"><strong>${cop(model.valorAntesIva)}</strong></td>
        <td class="num">${cop(model.valorRetencion)}</td>
        <td class="num"><strong>${cop(model.totalIvaRetencion)}</strong></td>
      </tr>
    </tbody>
  </table>

  <table class="grid">
    <thead>
      <tr>
        <th class="num">${pass ? "RECURSO AUTORIZADO" : `UTILIDAD (${model.utilidadPct}%)`}</th>
        <th class="num">${pass ? "HORAS AUTORIZADAS" : `GASTO ADMINISTRATIVO (${model.gastoAdminPct}%)`}</th>
        <th class="num">RECURSO INTERVENCIÓN (VALOR MÁXIMO)</th>
        <th class="num">IMPREVISTO (${model.imprevistoPct}%)</th>
        <th class="num">DISPONIBLE (ASIGNACIÓN)</th>
        <th class="num">MES OPERATIVO</th>
        <th class="num">IMPREVISTO MES</th>
        <th class="num">TOTAL HORAS</th>
        <th class="num">HORAS / MES</th>
        <th class="num">VALOR MÁXIMA HORA</th>
      </tr>
    </thead>
    <tbody>
      <tr>
        <td class="num">${cop(pass?.resource ?? model.valorUtilidad)}</td>
        <td class="num">${pass?.hours ?? cop(model.valorGastoAdmin)}</td>
        <td class="num"><strong>${cop(model.recursoIntervencion)}</strong></td>
        <td class="num">${cop(model.valorImprevisto)}</td>
        <td class="num"><strong>${cop(model.disponible)}</strong></td>
        <td class="num"><strong>${cop(model.mesOperativo)}</strong></td>
        <td class="num">${cop(model.imprevistoMes)}</td>
        <td class="num">${model.totalHorasOperativas}</td>
        <td class="num">${Number(model.horasMesOperativa.toFixed(4))}</td>
        <td class="num"><strong>${cop(model.valorMaximoHora)}</strong></td>
      </tr>
    </tbody>
  </table>

  <h2>2. Control de Horas y Ejecución Financiera por Mes y Consultor</h2>
  <table class="grid">
    <thead>
      <tr>
        <th>MES</th>
        <th>CONSULTOR</th>
        <th>ACTIVIDADES</th>
        <th class="num">ASIGNACIÓN (H)</th>
        <th class="num">VALOR HORA</th>
        <th class="num">TOTAL PLANIFICADO</th>
        <th class="num">HORAS EJE</th>
        <th class="num">HORAS PEND</th>
        <th class="num">VALOR DEVENGADO APROBADO</th>
      </tr>
    </thead>
    <tbody>
      ${
        data.assignments.length
          ? data.assignments
              .map((assign) => {
                const act = data.activities.find(
                  (a) => a.id === assign.activityId,
                );
                const execs = data.executions.filter(
                  (e) =>
                    e.assignmentId === assign.id &&
                    e.outcome !== "cancelled",
                );
                const hrsEje = execs.reduce(
                  (s, e) =>
                    s +
                    (e.review === "approved"
                      ? (e.recognizedHours ?? 0)
                      : e.actualHours),
                  0,
                );
                const allocH = technicalAllocationHours(data, assign);
                const hrsPend = Math.max(0, allocH - hrsEje);
                const rate = assign.hourlyPay ?? 0;
                return `<tr>
                  <td>${escape(act?.month || assign.start.slice(0, 7) || "-")}</td>
                  <td><strong>${escape(assign.personName)}</strong></td>
                  <td>${escape(act?.title || "-")}</td>
                  <td class="num">${allocH}</td>
                  <td class="num">${cop(assign.hourlyPay)}</td>
                  <td class="num">${cop(allocH * rate)}</td>
                  <td class="num">${hrsEje}</td>
                  <td class="num">${hrsPend}</td>
                  <td class="num"><strong>${cop(hrsEje * rate)}</strong></td>
                </tr>`;
              })
              .join("")
          : `<tr><td colspan="9">Sin asignaciones de consultores registradas.</td></tr>`
      }
    </tbody>
  </table>

  <h2>3. Consolidado por Consultor y Recurso Sin Usar</h2>
  <table class="grid">
    <thead>
      <tr>
        <th>CONSULTOR</th>
        <th class="num">ASIGNACIONES</th>
        <th class="num">HORAS ASIGNADAS</th>
        <th class="num">HORAS REALES</th>
        <th class="num">HORAS RECONOCIDAS</th>
        <th class="num">TOTAL PREVISTO</th>
        <th class="num">DEVENGADO APROBADO</th>
        <th class="num">PAGADO</th>
        <th class="num">PENDIENTE POR PAGAR</th>
        <th class="num">PAGADO SOBRE LO APROBADO POR ASIGNACIÓN</th>
      </tr>
    </thead>
    <tbody>
      ${
        consultantRows.length
          ? consultantRows
              .map(
                (r) => `<tr>
              <td><strong>${escape(r.personName)}</strong></td>
              <td class="num">${r.assignmentsCount}</td>
              <td class="num">${r.assignedHours}</td>
              <td class="num">${r.actualHours}</td>
              <td class="num">${r.recognizedHours}</td>
              <td class="num">${cop(r.plannedPay)}</td>
              <td class="num">${cop(r.recognizedPay)}</td>
              <td class="num">${cop(r.paidAmount)}</td>
              <td class="num"><strong>${cop(r.pendingRecognizedPay)}</strong></td>
              <td class="num">${cop(r.paidAboveRecognized)}</td>
            </tr>`,
              )
              .join("")
          : `<tr><td colspan="10">Sin consultores asignados aún.</td></tr>`
      }
    </tbody>
  </table>

  <h2>4. Característica de la Oferta y Estructura Tarifaria Oficial 2025 (Hoja TARIFAS)</h2>
  <table class="grid">
    <thead>
      <tr>
        <th>DESCRIPCIÓN DE LA OFERTA</th>
        <th class="num">CANTIDAD / MES</th>
        <th>EVIDENCIA EXIGIDA</th>
        <th class="num">TOTAL OFERTA</th>
        <th>OBSERVACIÓN</th>
      </tr>
    </thead>
    <tbody>
      ${offerRows.map(
        (item) => `<tr>
          <td><strong>${escape(item.description)}</strong></td>
          <td class="num">${item.monthlyQuantity}</td>
          <td>${escape(item.evidence)}</td>
          <td class="num">${item.totalQuantity}</td>
          <td>${escape(item.observation)}</td>
        </tr>`,
      ).join("")}
    </tbody>
  </table>

  <table class="grid">
    <thead>
      <tr>
        <th>PERFIL (HOJA TARIFAS 2025)</th>
        <th class="num">VALOR ANTES DE IVA</th>
        <th class="num">RETENCIÓN (11,8%)</th>
        <th class="num">BASE MENOS RETENCIÓN</th>
        <th class="num">UTILIDAD (20%)</th>
        <th class="num">GASTO ADMINISTRATIVO (25%)</th>
        <th class="num">RECURSO INTERVENCIÓN (TOPE HORA)</th>
      </tr>
    </thead>
    <tbody>
      ${GPS_FOR_009_OFFICIAL_PROFILE_TARIFFS.map(
        (row) => `<tr>
          <td><strong>${escape(row.perfil)}</strong></td>
          <td class="num">${cop(row.valorAntesIva)}</td>
          <td class="num">${cop(row.retencion)}</td>
          <td class="num">${cop(row.totalIvaRetencion)}</td>
          <td class="num">${cop(row.utilidad)}</td>
          <td class="num">${cop(row.gastoAdministrativo)}</td>
          <td class="num"><strong>${cop(row.recursoIntervencion)}</strong></td>
        </tr>`,
      ).join("")}
    </tbody>
  </table>

  <div class="kpi-row">
    <div class="kpi-card"><small>Recurso Autorizado Períodos</small><strong>${cop(summary.resource)}</strong></div>
    <div class="kpi-card"><small>Comprometido Consultores</small><strong>${cop(summary.committed)}</strong></div>
    <div class="kpi-card"><small>Devengado Aprobado</small><strong>${cop(summary.recognizedPay)}</strong></div>
    <div class="kpi-card"><small>Total Sin Usar (Disponible)</small><strong>${cop((summary.resource > 0 ? summary.resource : model.disponible) - summary.committed)}</strong></div>
    <div class="kpi-card"><small>Horas equivalentes al máximo pactado por hora</small><strong>${model.valorMaximoHora > 0 ? Math.floor(((summary.resource > 0 ? summary.resource : model.disponible) - summary.committed) / model.valorMaximoHora) : "—"} h</strong></div>
  </div>
  ${sectionsHtml([balanceSection])}
  <footer>Formato Oficial ${escape(spec.code)} Versión ${escape(spec.version)} (Vigencia ${escape(spec.validity)}) · Exportado desde SIGGY v4.5 Enterprise.</footer></body></html>`;

  download(
    html,
    "text/html;charset=utf-8",
    `GPS-FOR-009_Control_Proyecto_${data.core.company.replace(/[^\w-]+/g, "_")}.html`,
  );
}
