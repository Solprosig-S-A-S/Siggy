import { technicalReportTeam } from "../../../services/technicalWorkflowService";
import type {
  TechnicalActor,
  TechnicalWorkspace,
} from "../../../services/technicalWorkflowService";
export type TechnicalSection =
  | "overview"
  | "orders"
  | "budget"
  | "plan"
  | "assignments"
  | "execution"
  | "documents"
  | "issues"
  | "reports"
  | "finance"
  | "history";
export type TechnicalFormKind =
  | "create"
  | "details"
  | "order"
  | "period"
  | "activity"
  | "assignment"
  | "execution"
  | "document"
  | "issue"
  | "report"
  | "finance";
export type Choice = { value: string; label: string; disabled?: boolean };
export type Field = {
  key: string;
  label: string;
  type?:
    | "text"
    | "textarea"
    | "number"
    | "date"
    | "month"
    | "email"
    | "datetime-local"
    | "checkbox"
    | "select";
  required?: boolean;
  nullable?: boolean;
  options?: Choice[];
  hint?: string;
};
export const choices = (values: Record<string, string>): Choice[] =>
  Object.entries(values).map(([value, label]) => ({ value, label }));
export const TECHNICAL_LABELS: Record<string, string> = {
  revoked: "Revocado",
  rejected: "No aprobado",
  inactive: "Inactivo",
  project: "Proyecto",
  single: "Servicio puntual",
  quotation: "Cotización aprobada",
  arl: "Orden ARL",
  provisional: "Provisional",
  planning: "En planeación",
  active: "Activo",
  closed: "Cerrado",
  planned: "Planificado",
  cancelled: "Cancelado",
  withdrawn: "Retirado por ARL",
  pending: "Pendiente",
  approved: "Aceptado",
  returned: "Devuelto",
  completed: "Realizado",
  partial: "Parcial",
  draft: "Borrador",
  submitted: "Presentado",
  paid: "Pagado/recibido",
  operational: "Operativas",
  administrative: "Administrativas",
  documentary: "Documentales",
  visit_record: "Acta de servicios (GPS-FOR-001)",
  weekly_report: "Reporte semanal in situ (GPS-FOR-004)",
  deliverable: "Soporte o entregable de una actividad",
  final_report: "Informe de avance / final (GPS-FOR-005)",
  arl_attachment: "Anexo externo / Soporte ARL",
  commitment: "Compromiso",
  risk: "Riesgo",
  observation: "Observación",
  open: "Abierto",
  in_progress: "En curso",
  expense: "Gasto operativo",
  consultant_payment: "Pago a consultor",
  client_invoice: "Factura al cliente/ARL",
  additional_resource: "Recurso adicional",
  weekly: "Semanal",
  monthly: "Mensual",
  bimonthly: "Bimestral",
  final: "Final",
};
export const enumChoices = (...values: string[]) =>
  values.map((value) => ({ value, label: TECHNICAL_LABELS[value] || value }));
export const today = () =>
  new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Bogota",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
export function localDateTime(value: unknown) {
  if (!value) return "";
  if (!/(Z|[+-]\d{2}:\d{2})$/.test(String(value)))
    return String(value).slice(0, 16);
  const date = new Date(String(value));
  if (!Number.isFinite(date.getTime())) return String(value).slice(0, 16);
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Bogota",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(date);
  const get = (key: string) =>
    parts.find((part) => part.type === key)?.value || "";
  return `${get("year")}-${get("month")}-${get("day")}T${get("hour")}:${get("minute")}`;
}
export function emptyTechnicalItem(
  kind: TechnicalFormKind,
  data: TechnicalWorkspace | null,
  actor: TechnicalActor,
): Record<string, unknown> {
  const id = crypto.randomUUID(),
    month = data?.core.startDate.slice(0, 7) || today().slice(0, 7),
    date = data?.core.startDate || today();
  const lastCut = data?.reports.filter(r => r.cadence === "monthly" || r.cadence === "bimonthly").map(r => r.to).sort().at(-1);
  const nextDay = lastCut ? new Date(Date.parse(lastCut) + 86400000).toISOString().slice(0,10) : date;
  const from = data && nextDay <= data.core.endDate ? nextDay : date;
  const endOfCut = (months: number) => {
    const d = new Date(from + "T00:00:00Z");
    d.setUTCMonth(d.getUTCMonth() + months, 0);
    const end = d.toISOString().slice(0,10);
    return data && end > data.core.endDate ? data.core.endDate : end;
  };
  const single = data && technicalReportTeam(data, from, endOfCut(2)).length === 1;
  const to = endOfCut(single ? 2 : 1);
  const activeOrder = data?.orders.find((o) => o.status === "active" || o.status === "provisional") ?? null;
  const activeActivities = (data?.activities || []).filter(
    (a) => a.status !== "cancelled" && !(data?.activities || []).some((child) => child.parentId === a.id),
  );
  const activeAssignments = (data?.assignments || []).filter((a) => a.status !== "cancelled");
  const primaryAssignment =
    activeAssignments.find((a) => actor.facilitatorId && a.facilitatorId === actor.facilitatorId) ||
    activeAssignments[0] ||
    null;
  const primaryActivity =
    activeActivities.find((a) => a.id === primaryAssignment?.activityId) ||
    activeActivities[0] ||
    null;
  const latestExecution =
    (data?.executions || [])
      .filter((e) => !primaryAssignment || e.assignmentId === primaryAssignment.id)
      .slice()
      .sort((a, b) => b.date.localeCompare(a.date))[0] ||
    (data?.executions || [])[0] ||
    null;
  const inheritedLocation =
    primaryAssignment?.location ??
    data?.assignments.find((a) => a.location)?.location ??
    data?.core.sourceTechnical?.location ??
    null;
  const periodExecutionResults = (data?.executions || [])
    .filter((e) => e.result?.trim() && e.outcome !== "cancelled" && e.review !== "returned" && (!from || e.date >= from) && (!to || e.date <= to))
    .map((e) => `${e.date}: ${e.result.trim()}`)
    .join("\n");
  const openIssueSummary = (data?.issues || [])
    .filter((i) => i.status !== "closed" && i.title?.trim())
    .map((i) => `• ${i.title.trim()}${i.owner ? ` (${i.owner})` : ""}`)
    .join("\n");
  const clampDate = (candidate: string) => {
    if (!data) return candidate;
    if (candidate < data.core.startDate) return data.core.startDate;
    if (candidate > data.core.endDate) return data.core.endDate;
    return candidate;
  };
  const defaults: Record<TechnicalFormKind, Record<string, unknown>> = {
    create: {
      id,
      title: "",
      company: "",
      companyNit: "",
      contactEmail: "",
      kind: "project",
      origin: "arl",
      arl: "",
      quoteId: null,
      quoteReference: "",
      directorId: "",
      startDate: today(),
      endDate: "",
      scope: "",
    },
    details: (data?.core as unknown as Record<string, unknown>) || {},
    order: {
      id,
      reference: "",
      arl: data?.core.arl || "",
      contact: "",
      notes: "",
      startDate: date,
      endDate: data?.core.endDate || "",
      authorizedHours: null,
      authorizedHourlyValue: null,
      paymentCeiling: null,
      level: "",
      status: "provisional",
      reason: "",
    },
    period: {
      id,
      month,
      authorizedAmount: null,
      reserveAmount: 0,
      fixedCosts: 0,
      notes: "",
      approved: false,
    },
    activity: {
      id,
      parentId: null,
      category: "capacitacion",
      title: "",
      description: "",
      month,
      orderId: activeOrder?.id ?? null,
      requirement: "",
      finding: "",
      action: "",
      deliverables: "",
      plannedHours: 0,
      hourType: "operational",
      billable: true,
      dueDate: data?.core.endDate || "",
      status: "planned",
      reason: "",
    },
    assignment: {
      id,
      requiredDocumentType: "visit_record",
      documentDueDate: primaryActivity?.dueDate || "",
      activityId: primaryActivity?.id || "",
      facilitatorId: "",
      personName: "",
      userId: null,
      hours: primaryActivity?.plannedHours || 0,
      hourlyPay: null,
      start: "",
      end: "",
      location: inheritedLocation,
      notes: primaryActivity ? `Asignado para ${primaryActivity.title}` : "",
      status: "planned",
      reason: "",
    },
    execution: {
      id,
      assignmentId: primaryAssignment?.id || "",
      date: clampDate(primaryAssignment?.start ? primaryAssignment.start.slice(0, 10) : today()),
      actualHours: primaryAssignment?.hours || 0,
      reportedProgress: 100,
      result: primaryActivity?.deliverables || "",
      justification: "",
      outcome: "completed",
      authorId: actor.id,
      review: "pending",
      recognizedHours: null,
      reviewNotes: "",
      reviewerId: null,
    },
    document: {
      id,
      assignmentId: primaryAssignment?.id ?? null,
      activityId: primaryActivity?.id ?? null,
      executionId: latestExecution?.id ?? null,
      type: "visit_record",
      title: data ? `Acta de Servicios — ${data.core.company}` : "",
      period: primaryActivity?.month || month,
      summary: primaryActivity?.action || primaryActivity?.description || "",
      results: latestExecution?.result || "",
      commitments: openIssueSummary,
      attachments: [],
      templateName: "GPS-FOR-001 · Acta de Servicios (V004 · Vig. 16/02/2026)",
      officialTemplatePending: false,
      dueDate: primaryActivity?.dueDate || today(),
      authorId: actor.id,
      status: "draft",
      reviewerId: null,
      reviewNotes: "",
      version: 1,
    },
    issue: {
      id,
      activityId: primaryActivity?.id ?? null,
      type: "commitment",
      title: "",
      description: "",
      owner: primaryAssignment?.personName || "",
      responsibleParty: "solprosig",
      dueDate: primaryActivity?.dueDate || "",
      severity: "medium",
      immediateAction: "",
      status: "open",
      resolution: "",
    },
    report: {
      id,
      title: data ? `Informe de avance · ${data.core.company} (${from.slice(0, 7)})` : "",
      from, to,
      cadence: single ? "bimonthly" : "monthly",
      scope: data?.core.scope || "",
      results: periodExecutionResults,
      obstacles: openIssueSummary,
      contributors: (data ? technicalReportTeam(data, from, to) : []).map((person) => ({
        facilitatorId: person.facilitatorId,
        name: person.personName,
        text: "",
        submitted: false,
        authorId: null,
      })),
      status: "draft",
      reviewerId: null,
    },
    finance: {
      id,
      type: "expense",
      reference: "",
      date: today(),
      month: today().slice(0, 7),
      amount: 0,
      status: "pending",
      assignmentId: null,
      notes: "",
    },
  };
  return defaults[kind];
}

export const TECHNICAL_SECTIONS: Array<{
  id: TechnicalSection;
  title: string;
  description: string;
  accent: string;
}> = [
  {
    id: "overview",
    title: "Resumen",
    description: "Alcance, horas y pendientes del proyecto",
    accent: "blue",
  },
  {
    id: "orders",
    title: "Órdenes de servicio",
    description: "Respaldo ARL, provisionales y cancelaciones",
    accent: "blue",
  },
  {
    id: "budget",
    title: "Control del proyecto · 009",
    description: "Datos financieros, oferta y distribución mensual",
    accent: "amber",
  },
  {
    id: "plan",
    title: "Plan de trabajo · 003 / 011",
    description: "Información previa, procesos, actividades y cronograma",
    accent: "purple",
  },
  {
    id: "assignments",
    title: "Equipo y agenda",
    description: "Consultores, horas y ubicaciones",
    accent: "purple",
  },
  {
    id: "execution",
    title: "Ejecución",
    description: "Trabajo real y revisión del director",
    accent: "teal",
  },
  {
    id: "documents",
    title: "Servicios y seguimiento · 001 / 004",
    description: "Reuniones, asistentes, servicios, reportes y compromisos",
    accent: "teal",
  },
  {
    id: "issues",
    title: "Riesgos y compromisos",
    description: "Responsables, plazos y acciones",
    accent: "amber",
  },
  {
    id: "reports",
    title: "Avance del proyecto · 005",
    description: "Resultados, atrasos, riesgos, recomendaciones y conclusiones",
    accent: "teal",
  },
  {
    id: "finance",
    title: "Facturación y cierre",
    description: "Movimientos reales y conciliación",
    accent: "amber",
  },
  {
    id: "history",
    title: "Historial",
    description: "Cambios registrados con autor y fecha",
    accent: "blue",
  },
];
