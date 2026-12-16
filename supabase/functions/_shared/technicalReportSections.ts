import type { TechnicalReport, TechnicalWorkspace } from "./technicalWorkflow.ts";
import { technicalRecordSections } from "./technicalRecordData.ts";
import type { TechnicalRecordSection } from "./technicalRecordData.ts";

/** Public-facing contents of a cut. Captured when the director approves it. */
export function technicalReportSections(data: TechnicalWorkspace, report: TechnicalReport): TechnicalRecordSection[] {
  if (report.approvedSnapshot?.sections) return report.approvedSnapshot.sections;
  const activities = new Map(data.activities.map(a => [a.id, a]));
  const assignments = new Map(data.assignments.map(a => [a.id, a]));
  const executions = data.executions.filter(e => e.date >= report.from && e.date <= report.to && e.outcome !== "cancelled" && e.review !== "returned");
  const hours = executions.reduce((sum, e) => sum + e.actualHours, 0);
  const recognized = executions.reduce((sum, e) => sum + (e.review === "approved" ? e.recognizedHours ?? 0 : 0), 0);
  const planned = data.activities.filter(a => !a.parentId && a.status !== "cancelled" && a.month <= report.to.slice(0,7));
  const verified = planned.filter(a => a.verifiedProgress != null);
  const activityName = (id: string) => activities.get(id)?.title || "";
  const reportNumber = data.reports.findIndex(r => r.id === report.id) + 1;
  const sections: TechnicalRecordSection[] = [
    { heading: "Resumen del corte", table: { headers: ["Concepto", "Resultado"], rows: [
      ["Seguimiento", String(report.reportData?.followupNumber ?? (reportNumber || 1)) + " de " + String(report.reportData?.totalFollowups ?? Math.max(1, data.reports.length))],
      ["Alcance", report.scope], ["Resultados", report.results], ["Obstáculos", report.obstacles],
      ["Horas reales", String(report.approvedSnapshot?.actualHours ?? hours)], ["Horas reconocidas", String(report.approvedSnapshot?.recognizedHours ?? recognized)],
      ["Avance esperado", report.reportData?.expectedProgress != null ? report.reportData.expectedProgress + "%" : "Por registrar"],
      ["Avance verificado", verified.length && verified.length === planned.length ? Math.round(verified.reduce((s,a) => s + a.verifiedProgress!, 0) / verified.length) + "%" : "Verificación pendiente"],
    ] } },
    ...technicalRecordSections("progress_report", report.reportData, report.reportRows, activityName),
    { heading: "Ejecuciones del corte", table: { headers: ["Fecha", "Consultor", "Actividad", "Horas reales", "Resultado"], rows: executions.map(e => {
      const a = assignments.get(e.assignmentId);
      return [e.date, a?.personName || "", activityName(a?.activityId || ""), String(e.actualHours), e.result];
    }) } },
    { heading: "Aportes del equipo", table: { headers: ["Consultor", "Aporte", "Estado"], rows: report.contributors.map(c => [c.name, c.text, c.submitted ? "Presentado" : "Pendiente"]) } },
    { heading: "Entregables del PDT", table: { headers: ["Actividad", "Entregable", "Plazo", "Avance verificado"], rows: data.activities.filter(a => a.month <= report.to.slice(0,7) && a.status !== "cancelled").map(a => [a.title, a.deliverables, a.dueDate, a.verifiedProgress == null ? "Sin verificar" : a.verifiedProgress + "%"]) } },
    { heading: "Problemas, riesgos y compromisos abiertos", table: { headers: ["Asunto", "Criticidad", "Acción", "Responsable", "Plazo"], rows: data.issues.filter(i => i.status !== "closed").map(i => [i.title, i.severity, i.immediateAction, i.owner, i.dueDate]) } },
  ];
  if (report.cadence === "final") sections.push({
    heading: "Entregas aprobadas del proyecto",
    table: { headers: ["Entrega", "Formato", "Versión", "Período"], rows: data.documents.filter(d => d.status === "approved").map(d => [d.title, d.templateName, String(d.version), d.period]) },
  });
  return sections;
}

export function technicalActivitySection(data: TechnicalWorkspace): TechnicalRecordSection {
  return { heading: "Revisión por proceso · GPS-FOR-011", table: {
    headers: ["Actividad", "Descripción", "Acción", "Horas programadas", "Procesos", "Fecha programada", "Consultores", "Entregable", "Horas ejecutadas", "Fecha ejecutada", "Estado", "Comentarios y recomendaciones"],
    rows: data.activities.map(a => {
      const team = data.assignments.filter(v => v.activityId === a.id);
      const ids = new Set(team.map(v => v.id));
      const executions = data.executions.filter(e => ids.has(e.assignmentId) && e.outcome !== "cancelled" && e.review !== "returned");
      const state = a.status === "cancelled" ? "Cancelada" : a.verifiedProgress === 100 ? "Verificada completa" : executions.length ? "En ejecución" : "Planificada";
      return [a.title, a.description || a.finding, a.action, String(a.plannedHours), a.processes || a.requirement, a.scheduledDate || "",
        Array.from(new Set(team.filter(v => v.status !== "cancelled" || executions.some(e => e.assignmentId === v.id)).map(v => v.personName))).join(", "),
        a.deliverables, String(executions.reduce((sum,e) => sum + e.actualHours,0)), executions.map(e => e.date).sort().at(-1) || "", state, a.recommendations || a.progressReviewNotes || ""];
    })
  }};
}
