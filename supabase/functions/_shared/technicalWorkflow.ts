import { technicalReportSections } from "./technicalReportSections.ts";
import type { TechnicalRecordSection } from "./technicalRecordData.ts";
// Shared by the browser and the Edge Function. No financial percentages or ARL
// templates are inferred here: amounts, ceilings and deliverables are explicit.
import type { MapLocation } from "./location.ts";
import { hasCoordinates } from "./location.ts";
import { validateTechnicalProjectData } from "./technicalProjectData.ts";
import { updateModules } from "./technicalModules.ts";
import { validateTechnicalRecordData } from "./technicalRecordData.ts";
import type { TechnicalRecordRows } from "./technicalRecordData.ts";
import type { TechnicalProjectData, TechnicalProjectDataCommand } from "./technicalProjectData.ts";
import type { TechnicalQuotationSource } from "./technicalQuotationSource.ts";
import { personnelUnitCost } from "./quotationBudgetGate.ts";
import { canReviewTechnicalItem, type TechnicalReviewSettings } from "./technicalReviewRouting.ts";
export type TechnicalRole =
  | "gerencia_general"
  | "admin_operaciones"
  | "tecnica_higiene"
  | "facilitador_externo";
import { evaluateRules, missingRates, namedInputs, validateRules } from "./technicalRules.ts";
export interface TechnicalActor {
  id: string;
  name: string;
  role: TechnicalRole;
  facilitatorId?: string | null;
  reviewSettings?: TechnicalReviewSettings;
}
export interface TechnicalConsultantPaymentProfile {
  documentType?: string;
  documentNumber?: string;
  rutNumber?: string;
  taxRegime?: string;
  sstLicense?: string;
  bankName?: string;
  accountType?: string;
  accountNumber?: string;
  accountHolder?: string;
  eps?: string;
  arl?: string;
  afp?: string;
}
export interface TechnicalDirectoryPerson {
  specialty?:string;
  id: string;
  name: string;
  role: string;
  facilitatorId?: string;
  active: boolean;
  userId?: string;
  level?: string;
  hourlyRate?: number | null;
  paymentProfile?: TechnicalConsultantPaymentProfile;
}
export interface TechnicalCore {
  servicePayerId?: string;
  contactName?: string;
  contactPosition?: string;
  contactPhone?: string;
  sourceTechnical?: TechnicalQuotationSource;
  id: string;
  title: string;
  company: string;
  companyNit: string;
  contactEmail: string;
  kind: "project" | "single";
  modality?: string;
  origin: "quotation" | "arl" | "provisional";
  arl: string;
  quoteId: string | null;
  quoteReference: string;
  directorId: string;
  startDate: string;
  endDate: string;
  scope: string;
}
export interface TechnicalOrder {
  externalStatus?: string;
  serviceType?: string;
  id: string;
  reference: string;
  arl: string;
  contact: string;
  notes: string;
  startDate: string;
  endDate: string;
  authorizedHours: number | null;
  authorizedHourlyValue: number | null;
  paymentCeiling: number | null;
  level: string;
  status: "provisional" | "active" | "cancelled" | "withdrawn";
  reason: string;
}
export interface TechnicalPeriod {
  expenseLines?: { label: string; quantity: number; amount: number }[];
  hourlyCeiling?: number;
  id: string;
  month: string;
  authorizedAmount: number | null;
  reserveAmount: number;
  fixedCosts: number;
  notes: string;
  approved: boolean;
}
export interface TechnicalActivity {
  requiredFiles?:string;
  reviewTrack?: "consulting" | null;
  requireApprovedDeliverable?: boolean;
  processes?: string;
  scheduledDate?: string;
  recommendations?: string;
  verifiedProgress?: number | null;
  progressReviewerId?: string | null;
  progressReviewNotes?: string;
  id: string;
  parentId?: string | null;
  category?:
    | "capacitacion"
    | "inspeccion"
    | "auditoria"
    | "reunion_coordinacion";
  title: string;
  description: string;
  month: string;
  orderId: string | null;
  requirement: string;
  finding: string;
  action: string;
  deliverables: string;
  plannedHours: number;
  hourType: "operational" | "administrative" | "documentary";
  billable: boolean;
  dueDate: string;
  status: "planned" | "cancelled";
  reason: string;
}
export interface TechnicalAssignment {
  /** COP por asignación. Solo estimación, sin autorizar cobros. */
  travelEstimate?: number | null;
  id: string;
  requiredDocumentType?: TechnicalDocument["type"] | null;
  documentDueDate?: string;
  activityId: string;
  facilitatorId: string;
  personName: string;
  userId: string | null;
  hours: number;
  hourlyPay: number | null;
  start: string;
  end: string;
  location: MapLocation | null;
  notes: string;
  status: "planned" | "cancelled";
  reason: string;
}
export interface TechnicalExecution {
  reportedProgress?: number | null;
  id: string;
  assignmentId: string;
  date: string;
  actualHours: number;
  result: string;
  justification: string;
  outcome: "completed" | "partial" | "cancelled";
  authorId: string;
  review: "pending" | "approved" | "returned";
  recognizedHours: number | null;
  reviewNotes: string;
  reviewerId: string | null;
}
export interface TechnicalAttachment {
  name: string;
  url: string;
}
export interface TechnicalDocument {
  coveredAssignmentIds?: string[];
  arlFormat?: string;
  recordData?: Record<string, string | number>;
  recordRows?: TechnicalRecordRows;
  id: string;
  assignmentId?: string | null;
  previousVersionId?: string | null;
  activityId: string | null;
  executionId: string | null;
  type:
    | "visit_record"
    | "weekly_report"
    | "deliverable"
    | "final_report"
    | "arl_attachment";
  title: string;
  period: string;
  summary: string;
  results: string;
  commitments: string;
  attachments: TechnicalAttachment[];
  templateName: string;
  officialTemplatePending: boolean;
  dueDate: string;
  authorId: string;
  status: "draft" | "submitted" | "approved" | "returned";
  reviewerId: string | null;
  reviewNotes: string;
  version: number;
  officialFormData?:
    | { format: "GPS-FOR-003"; values: {
        audInternaRev: string; audInternaCom: string; audInternaAcc: string;
        audExternaRev: string; audExternaCom: string; audExternaAcc: string;
        accidCentros: string; accidEventos: string; accidDetalle: string;
      } }
    | { format: "GPS-FOR-009"; rows: Array<{
        description: string; monthlyQuantity: number; evidence: string;
        totalQuantity: number; observation: string;
      }> };
}
export interface TechnicalIssue {
  sourceDocumentId?: string;
  sourceRow?: string;
  id: string;
  authorId?: string;
  activityId: string | null;
  type: "commitment" | "risk" | "observation";
  title: string;
  description: string;
  owner: string;
  responsibleParty: "solprosig" | "client" | "other";
  dueDate: string;
  severity: "low" | "medium" | "high";
  immediateAction: string;
  status: "open" | "in_progress" | "closed";
  resolution: string;
}
export interface TechnicalContribution {
  facilitatorId: string;
  name: string;
  text: string;
  submitted: boolean;
  authorId: string | null;
}
export interface TechnicalReport {
  reportData?: Record<string, string | number>;
  reportRows?: TechnicalRecordRows;
  approvedSnapshot?: {
    sections?: TechnicalRecordSection[];
    reviewerName?: string;
    projectTitle: string;
    company: string;
    actualHours: number;
    recognizedHours: number;
    approvedAt: string;
    approvedBy: string;
  };
  id: string;
  title: string;
  from: string;
  to: string;
  cadence: "weekly" | "monthly" | "bimonthly" | "final";
  scope: string;
  results: string;
  obstacles: string;
  contributors: TechnicalContribution[];
  status: "draft" | "approved";
  reviewerId: string | null;
}
export interface TechnicalFinance {
  netAmount?: number | null;
  orderId?: string | null;
  id: string;
  type:
    | "expense"
    | "consultant_payment"
    | "client_invoice"
    | "additional_resource";
  reference: string;
  date: string;
  month: string;
  amount: number;
  status: "pending" | "paid" | "cancelled";
  assignmentId: string | null;
  notes: string;
}
export interface TechnicalHistory {
  id: string;
  at: string;
  actorId: string;
  actor: string;
  action: string;
  itemId: string;
  detail?: string;
}
export interface TechnicalWorkspace {
  projectData?: TechnicalProjectData;
  schemaVersion: 1;
  core: TechnicalCore;
  state: "planning" | "active" | "closed";
  closureNotes: string;
  orders: TechnicalOrder[];
  periods: TechnicalPeriod[];
  activities: TechnicalActivity[];
  assignments: TechnicalAssignment[];
  executions: TechnicalExecution[];
  documents: TechnicalDocument[];
  issues: TechnicalIssue[];
  reports: TechnicalReport[];
  finance: TechnicalFinance[];
  history: TechnicalHistory[];
}
export interface TechnicalEnvelope {
  baseData?: TechnicalWorkspace;
  data: TechnicalWorkspace;
  revision: number;
  cloudRevision: number;
  pending: TechnicalCommand[];
  source: "local" | "cloud";
}
export interface StandaloneTechnicalObservation {
  id: string;
  company: string;
  issue: TechnicalIssue;
  authorId: string;
  updatedAt: string;
  revision: number;
  cloudRevision: number;
  source: "local" | "cloud";
  pending: boolean;
}
export function validateStandaloneObservation(
  value: StandaloneTechnicalObservation,
) {
  id(value.id);
  string(value.company, "Empresa", 200);
  requireCondition(
    value.issue &&
      value.issue.id === value.id &&
      value.issue.activityId === null,
    "La observación independiente no debe vincular una actividad de otro expediente.",
  );
  const item = value.issue;
  oneOf(item.type, ["commitment", "risk", "observation"]);
  string(item.title, "Asunto", 200, true);
  string(item.description, "Descripción");
  string(item.owner, "Responsable", 200, true);
  oneOf(item.responsibleParty, ["solprosig", "client", "other"]);
  date(item.dueDate, "Plazo", true);
  oneOf(item.severity, ["low", "medium", "high"]);
  oneOf(item.status, ["open", "in_progress", "closed"]);
  string(item.immediateAction, "Acción inmediata");
  string(item.resolution, "Cierre");
  requireCondition(
    item.status !== "closed" || item.resolution.trim(),
    "Explica cómo se resolvió la observación.",
  );
}
export type TechnicalPlanningStep = TechnicalProjectDataCommand
  | { type: "period"; item: TechnicalPeriod }
  | { type: "activity"; item: TechnicalActivity }
  | { type: "assignment"; item: TechnicalAssignment };

export type TechnicalCommand =
  | { type: "planning_batch"; steps: TechnicalPlanningStep[] }
  | TechnicalProjectDataCommand
  | { type: "create"; core: TechnicalCore }
  | { type: "details"; core: TechnicalCore }
  | { type: "order"; item: TechnicalOrder }
  | { type: "period"; item: TechnicalPeriod }
  | { type: "activity"; item: TechnicalActivity }
  | { type: "review_activity"; id: string; percentage: number; notes: string }
  | { type: "assignment"; item: TechnicalAssignment }
  | { type: "visits"; items: TechnicalAssignment[] }
  | { type: "execution"; item: TechnicalExecution }
  | {
      type: "review_execution";
      id: string;
      approved: boolean;
      recognizedHours: number;
      notes: string;
    }
  | { type: "document"; item: TechnicalDocument }
  | { type: "review_document"; id: string; approved: boolean; notes: string }
  | { type: "issue"; item: TechnicalIssue }
  | { type: "report"; item: TechnicalReport }
  | {
      type: "contribution";
      id: string;
      text: string;
      submitted: boolean;
      facilitatorId: string;
    }
  | { type: "approve_report"; id: string }
  | { type: "finance"; item: TechnicalFinance }
  | { type: "activate" }
  | { type: "close"; notes: string };

const INTERNAL = ["gerencia_general", "admin_operaciones", "tecnica_higiene"];
export const canManageTechnical = (actor: TechnicalActor) =>
  INTERNAL.includes(actor.role);
export const canManageTechnicalFinance = (actor: TechnicalActor) =>
  ["gerencia_general", "admin_operaciones"].includes(actor.role);
export const canReviewTechnical = (
  actor: TechnicalActor,
  data: TechnicalWorkspace,
) =>
  actor.role === "gerencia_general" ||
  (canManageTechnical(actor) && data.core.directorId === actor.id);
export function technicalAssignmentOrder(data: TechnicalWorkspace, assignment: TechnicalAssignment): TechnicalOrder | undefined {
  const orderId = data.activities.find(activity => activity.id === assignment.activityId)?.orderId;
  return data.orders.find(order => order.id === orderId);
}

function requireCondition(value: unknown, message: string): asserts value {
  if (!value) throw new Error(message);
}
const uuid = (value: string) =>
  typeof value === "string" &&
  /^[a-f0-9]{8}-[a-f0-9]{4}-[1-5][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i.test(
    value,
  );
function string(
  value: unknown,
  label: string,
  max = 10000,
  required = false,
): asserts value is string {
  requireCondition(
    typeof value === "string" &&
      value.length <= max &&
      (!required || value.trim()),
    `${label}: revisa el contenido y su longitud (máximo ${max}).`,
  );
}
function number(
  value: unknown,
  label: string,
  nullable = false,
): asserts value is number | null {
  requireCondition(
    (nullable && value === null) ||
      (typeof value === "number" &&
        Number.isFinite(value) &&
        value >= 0 &&
        value <= 1e12),
    `${label}: indica un número válido mayor o igual a cero.`,
  );
}
function date(
  value: unknown,
  label: string,
  optional = false,
): asserts value is string {
  requireCondition(
    (optional && value === "") ||
      (typeof value === "string" &&
        /^\d{4}-\d{2}-\d{2}$/.test(value) &&
        Number.isFinite(Date.parse(value + "T12:00:00Z")) &&
        new Date(value + "T12:00:00Z").toISOString().slice(0, 10) === value),
    `${label}: fecha inválida.`,
  );
}
function month(value: unknown): asserts value is string {
  requireCondition(
    typeof value === "string" && /^\d{4}-(0[1-9]|1[0-2])$/.test(value),
    "Selecciona un mes válido.",
  );
}
function id(value: string) {
  requireCondition(uuid(value), "Identificador de registro inválido.");
}
function oneOf(value: unknown, options: string[]) {
  requireCondition(
    typeof value === "string" && options.includes(value),
    "Estado o clasificación no admitidos.",
  );
}
function upsert<T extends { id: string }>(items: T[], item: T): T[] {
  return items.some((row) => row.id === item.id)
    ? items.map((row) => (row.id === item.id ? item : row))
    : [...items, item];
}
function ownedAssignment(
  data: TechnicalWorkspace,
  assignmentId: string,
  actor: TechnicalActor,
) {
  const row = data.assignments.find((item) => item.id === assignmentId);
  requireCondition(row, "La asignación no existe.");
  requireCondition(
    canManageTechnical(actor) ||
      (actor.facilitatorId && row.facilitatorId === actor.facilitatorId),
    "Solo puedes registrar tu trabajo asignado.",
  );
  return row;
}
import {allocationHours} from "./technicalProjection.ts";
export const technicalAllocationHours = allocationHours;
// Cancelling planned scope releases only its unperformed portion. Accepted
// outputs remain charged against their parent PDT and original order.
const plannedOrRetainedHours = (
  data: TechnicalWorkspace,
  activity: TechnicalActivity,
) => {
  if (activity.status !== "cancelled") return activity.plannedHours;
  const family = new Set([
    activity.id,
    ...data.activities
      .filter((item) => item.parentId === activity.id)
      .map((item) => item.id),
  ]);
  const assignments = new Set(
    data.assignments
      .filter((item) => family.has(item.activityId))
      .map((item) => item.id),
  );
  return data.executions
    .filter(
      (item) =>
        assignments.has(item.assignmentId) && item.review === "approved",
    )
    .reduce((sum, item) => sum + (item.recognizedHours ?? 0), 0);
};
export function validateTechnicalWorkspace(data: TechnicalWorkspace): void {
  validateTechnicalProjectData(data.projectData);
  for (const field of [data.core.contactName, data.core.contactPosition, data.core.contactPhone])
    if (field !== undefined) string(field, "Contacto del proyecto", 200);
  requireCondition(
    data?.schemaVersion === 1,
    "Versión de proyecto no admitida.",
  );
  const core = data.core;
  requireCondition(core, "Faltan los datos del servicio.");
  id(core.id);
  string(core.title, "Título", 200, true);
  string(core.company, "Empresa", 200, true);
  string(core.companyNit, "NIT", 40);
  string(core.contactEmail, "Correo", 254);
  requireCondition(
    !core.contactEmail || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(core.contactEmail),
    "Escribe un correo válido.",
  );
  oneOf(core.kind, ["project", "single"]);
  if(core.modality!=null) string(core.modality, "Modalidad", 100, true);
  oneOf(core.origin, ["quotation", "arl", "provisional"]);
  string(core.arl, "ARL", 150);
  string(core.quoteReference, "Referencia", 120);
  string(core.scope, "Alcance");
  if (core.sourceTechnical) {
    const source = core.sourceTechnical;
    if (source.operatingItems !== undefined) {
      requireCondition(Array.isArray(source.operatingItems) && source.operatingItems.length <= 100, "Revisa las partidas del presupuesto de origen.");
      for (const item of source.operatingItems) {
        oneOf(item.kind, ["material", "personal", "transporte", "otro"]);
        number(item.quantity, "Cantidad presupuestada");
        number(item.unitCost, "Costo unitario presupuestado");
        if (item.staff !== undefined) requireCondition(item.kind === "personal" && item.staff &&
          personnelUnitCost(item.staff.minutes, item.staff.hourlyRate) === item.unitCost,
          "Los minutos y la tarifa del personal deben coincidir con el costo unitario de origen.");
        string(item.description, "Recurso presupuestado", 180);
        for (const detail of [item.category, item.group, item.shift, item.level]) string(detail, "Detalle del recurso", 100);
      }
    }
    if (source.operatingAmount !== undefined) number(source.operatingAmount, "Recurso operativo de origen");
    requireCondition(
      core.origin === "quotation",
      "La referencia técnica debe proceder de una cotización aprobada.",
    );
    for (const field of [source.title, source.objective, source.methodology])
      string(field, "Referencia de propuesta");
    for (const values of [source.requirements, source.deliverables]) {
      requireCondition(
        Array.isArray(values) && values.length <= 200,
        "Revisa los requisitos/entregables de origen.",
      );
      for (const value of values) string(value, "Referencia de propuesta");
    }
    number(source.hours, "Horas de propuesta", true);
    if (source.location)
      requireCondition(
        hasCoordinates(source.location),
        "Ubicación de propuesta inválida.",
      );
  }
  if (core.servicePayerId !== undefined) id(core.servicePayerId);
  if (core.quoteId !== null) id(core.quoteId);
  if (core.directorId) id(core.directorId);
  requireCondition(
    core.origin !== "quotation" || (core.quoteId && core.quoteReference),
    "Selecciona la cotización aprobada de origen.",
  );
  requireCondition(
    core.origin !== "arl" || core.arl.trim(),
    "Indica la ARL de origen.",
  );
  date(core.startDate, "Inicio");
  date(core.endDate, "Vencimiento");
  requireCondition(
    core.endDate >= core.startDate,
    "El vencimiento no puede ser anterior al inicio.",
  );
  oneOf(data.state, ["planning", "active", "closed"]);
  string(data.closureNotes, "Cierre");
  const collections = [
    data.orders,
    data.periods,
    data.activities,
    data.assignments,
    data.executions,
    data.documents,
    data.issues,
    data.reports,
    data.finance,
    data.history,
  ];
  for (const rows of collections) {
    requireCondition(
      Array.isArray(rows) && rows.length <= 5000,
      "El proyecto supera el límite de registros por sección.",
    );
    const ids = new Set<string>();
    for (const row of rows) {
      id(row.id);
      requireCondition(
        !ids.has(row.id),
        "Hay identificadores duplicados en una sección.",
      );
      ids.add(row.id);
    }
  }
  const within = (value: string) =>
    value >= core.startDate && value <= core.endDate;
  requireCondition(
    new Set(
      data.orders.map(
        (item) =>
          `${item.arl.trim().toLocaleLowerCase()}:${item.reference.trim().toLocaleLowerCase()}`,
      ),
    ).size === data.orders.length,
    "Esa orden de la misma ARL ya está registrada en el proyecto; distribuye sus horas sin duplicarla.",
  );
  for (const row of data.orders) {
    if (row.externalStatus !== undefined) string(row.externalStatus, "Estado registrado en la ARL", 200);
    if (row.serviceType !== undefined) string(row.serviceType, "Tipo de servicio", 200);
    string(row.reference, "Orden", 120, true);
    string(row.arl, "ARL", 150, true);
    string(row.contact, "Contacto", 500);
    string(row.notes, "Observaciones");
    date(row.startDate, "Inicio de orden");
    date(row.endDate, "Vencimiento de orden");
    requireCondition(
      row.endDate >= row.startDate,
      "Revisa la vigencia de la orden.",
    );
    number(row.authorizedHours, "Horas de orden", true);
    number(row.authorizedHourlyValue, "Valor autorizado por hora", true);
    number(row.paymentCeiling, "Tope de pago", true);
    string(row.level, "Nivel", 120);
    oneOf(row.status, ["provisional", "active", "cancelled", "withdrawn"]);
    string(row.reason, "Motivo");
    requireCondition(
      row.status === "active" || row.reason.trim(),
      "Explica la provisionalidad, cancelación o retiro de la orden.",
    );
  }
  for (const row of data.periods) {
    month(row.month);
    requireCondition(
      row.month >= core.startDate.slice(0, 7) &&
        row.month <= core.endDate.slice(0, 7),
      "El período queda fuera de la vigencia del proyecto.",
    );
    number(row.authorizedAmount, "Recurso autorizado", true);
    number(row.reserveAmount, "Reserva");
    number(row.fixedCosts, "Costos fijos");
    string(row.notes, "Notas de presupuesto");
    requireCondition(
      typeof row.approved === "boolean",
      "Estado de presupuesto inválido.",
    );
    requireCondition(
      !row.approved || row.authorizedAmount !== null,
      "Indica el recurso antes de autorizar el presupuesto.",
    );
    requireCondition(
      row.authorizedAmount === null ||
        row.reserveAmount + row.fixedCosts <= row.authorizedAmount,
      "La reserva y los costos fijos superan el recurso del mes.",
    );
  }
  requireCondition(
    new Set(data.periods.map((row) => row.month)).size === data.periods.length,
    "Ya existe un presupuesto para ese mes.",
  );
  for (const row of data.activities) {
    if (row.processes !== undefined) string(row.processes, "Procesos participantes", 3000);
    if (row.recommendations !== undefined) string(row.recommendations, "Recomendaciones de la actividad", 3000);
    if (row.scheduledDate) date(row.scheduledDate, "Fecha programada");
    if (row.verifiedProgress !== null && row.verifiedProgress !== undefined) {
      number(row.verifiedProgress, "Avance verificado");
      requireCondition(
        row.verifiedProgress <= 100 && row.progressReviewerId,
        "El avance verificado debe estar entre 0 y 100 y tener revisor.",
      );
      id(row.progressReviewerId);
    }
    if (row.progressReviewNotes !== undefined)
      string(row.progressReviewNotes, "Revisión de avance");
    if (row.parentId) {
      requireCondition(
        row.parentId !== row.id,
        "Una actividad no puede depender de sí misma.",
      );
      const parent = data.activities.find((item) => item.id === row.parentId);
      requireCondition(
        parent && !parent.parentId,
        "Selecciona una actividad general válida para el desglose del PDT.",
      );
      requireCondition(
        !parent.orderId || parent.orderId === row.orderId,
        "La acción del PDT debe conservar la orden de su actividad general.",
      );
    }
    if (row.reviewTrack != null) oneOf(row.reviewTrack, ["consulting"]);
    if (row.category)
      oneOf(row.category, [
        "capacitacion",
        "inspeccion",
        "auditoria",
        "reunion_coordinacion",
      ]);
    string(row.title, "Actividad", 200, true);
    string(row.description, "Descripción");
    month(row.month);
    requireCondition(
      row.month >= core.startDate.slice(0, 7) &&
        row.month <= core.endDate.slice(0, 7),
      "La actividad queda fuera de la vigencia del proyecto.",
    );
    if (row.orderId !== null)
      requireCondition(
        data.orders.some((order) => order.id === row.orderId),
        "La orden de la actividad no existe.",
      );
    for (const field of [
      row.requirement,
      row.finding,
      row.action,
      row.deliverables,
      row.reason,
    ])
      string(field, "Planeación");
    if (row.requireApprovedDeliverable !== undefined) requireCondition(typeof row.requireApprovedDeliverable === "boolean", "Revisa el criterio de aceptación del entregable.");
    number(row.plannedHours, "Horas planificadas");
    requireCondition(
      typeof row.billable === "boolean",
      "Indica si la actividad es facturable.",
    );
    oneOf(row.hourType, ["operational", "administrative", "documentary"]);
    oneOf(row.status, ["planned", "cancelled"]);
    date(row.dueDate, "Entrega", true);
    requireCondition(
      !row.dueDate || within(row.dueDate),
      "La entrega queda fuera de la vigencia.",
    );
    requireCondition(
      row.status !== "cancelled" || row.reason.trim(),
      "Explica la cancelación de la actividad.",
    );
  }
  for (const row of data.assignments) {
    if (row.requiredDocumentType)
      oneOf(row.requiredDocumentType, [
        "visit_record",
        "weekly_report",
        "deliverable",
        "final_report",
        "arl_attachment",
      ]);
    if (row.documentDueDate) date(row.documentDueDate, "Plazo documental");
    const activity = data.activities.find((item) => item.id === row.activityId);
    requireCondition(activity, "La actividad de la asignación no existe.");
    requireCondition(
      !data.activities.some((item) => item.parentId === activity.id),
      "Asigna las acciones desglosadas del PDT para no contar dos veces la actividad general.",
    );
    id(row.facilitatorId);
    if (row.userId !== null) id(row.userId);
    string(row.personName, "Consultor", 200, true);
    number(row.hours, "Horas asignadas");
    number(row.hourlyPay, "Pago por hora", true);
    string(row.notes, "Indicaciones");
    string(row.reason, "Motivo");
    oneOf(row.status, ["planned", "cancelled"]);
    requireCondition(
      row.status !== "cancelled" || row.reason.trim(),
      "Explica la desasignación.",
    );
    if (row.start || row.end) {
      const start = Date.parse(row.start),
        end = Date.parse(row.end);
      requireCondition(
        Number.isFinite(start) && Number.isFinite(end) && end > start,
        "Revisa el horario de la asignación.",
      );
      requireCondition(
        hasCoordinates(row.location),
        "Selecciona la ubicación en el mapa.",
      );
      const localDate = new Date(start - 5 * 3600000)
        .toISOString()
        .slice(0, 10);
      requireCondition(
        within(localDate) && localDate.slice(0, 7) === activity.month,
        "El horario debe corresponder al mes de la actividad y a la vigencia.",
      );
      requireCondition(
        new Date(end - 5 * 3600000).toISOString().slice(0, 10) === localDate,
        "Programa cada visita en una misma fecha.",
      );
      requireCondition(
        (end - start) / 3600000 <= row.hours + 0.0001,
        "La visita supera las horas de esta asignación; distribuye las visitas en asignaciones separadas.",
      );
    }
    const periodCeiling = data.periods.find(p => p.approved && p.month === activity.month)?.hourlyCeiling;
    requireCondition(row.status === "cancelled" || periodCeiling === undefined || row.hourlyPay === null || row.hourlyPay <= periodCeiling,
      "El pago por hora supera el máximo operativo autorizado del mes.");
    const order = data.orders.find((item) => item.id === activity.orderId);
    requireCondition(
      row.status === "cancelled" ||
        !order ||
        order.paymentCeiling === null ||
        row.hourlyPay === null ||
        row.hourlyPay <= order.paymentCeiling,
      "El pago por hora supera el tope registrado de la orden.",
    );
    requireCondition(
      row.status === "cancelled" || activity.status !== "cancelled",
      "No se puede asignar una actividad cancelada.",
    );
    requireCondition(
      row.status === "cancelled" ||
        !order ||
        !["cancelled", "withdrawn"].includes(order.status),
      "La orden ya no es ejecutable; cancela sus asignaciones.",
    );
  }
  for (const activity of data.activities) {
    const children = data.activities.filter(
      (item) => item.parentId === activity.id,
    );
    requireCondition(
      children.reduce(
        (sum, item) => sum + plannedOrRetainedHours(data, item),
        0,
      ) <=
        activity.plannedHours + 0.0001,
      "El desglose del PDT supera las horas de la actividad general.",
    );
    const hours = data.assignments
      .filter((row) => row.activityId === activity.id)
      .reduce((sum, row) => sum + allocationHours(data, row), 0);
    requireCondition(
      hours <= activity.plannedHours + 0.0001,
      "Las asignaciones y horas ya aceptadas superan las horas planificadas de una actividad.",
    );
  }
  for (const order of data.orders) {
    const hours = data.activities
      .filter(
        (row) =>
          row.orderId === order.id &&
          (!row.parentId ||
            !data.activities.some(
              (parent) =>
                parent.id === row.parentId && parent.orderId === order.id,
            )),
      )
      .reduce((sum, row) => sum + plannedOrRetainedHours(data, row), 0);
    requireCondition(
      order.authorizedHours === null || hours <= order.authorizedHours + 0.0001,
      "La planeación y el trabajo ya aceptado superan las horas autorizadas de la orden.",
    );
  }
  for (const period of data.periods) {
    if (period.hourlyCeiling !== undefined) number(period.hourlyCeiling, "Tope operativo por hora");
    const planned = data.assignments
      .filter((row) =>
        data.activities.some(
          (activity) =>
            activity.id === row.activityId && activity.month === period.month,
        ),
      )
      .reduce(
        (sum, row) => sum + allocationHours(data, row) * (row.hourlyPay ?? 0),
        0,
      );
    requireCondition(
      !period.approved ||
        planned + period.fixedCosts + period.reserveAmount <=
          (period.authorizedAmount ?? 0) + 0.01,
      "Las asignaciones, fijos y reserva superan el presupuesto autorizado del mes.",
    );
  }
  for (const row of data.executions) {
    if (row.reportedProgress !== null && row.reportedProgress !== undefined) {
      number(row.reportedProgress, "Avance reportado");
      requireCondition(
        row.reportedProgress <= 100,
        "El avance reportado debe estar entre 0 y 100.",
      );
    }
    const assignment = data.assignments.find(
      (item) => item.id === row.assignmentId,
    );
    requireCondition(assignment, "La ejecución no tiene asignación.");
    date(row.date, "Fecha de ejecución");
    requireCondition(
      within(row.date),
      "La ejecución queda fuera de la vigencia.",
    );
    number(row.actualHours, "Horas reales");
    requireCondition(
      row.outcome !== "cancelled" || row.actualHours === 0,
      "Si hubo trabajo parcial, registra ejecución parcial y sus horas reales.",
    );
    string(row.result, "Resultado", 10000, row.outcome !== "cancelled");
    string(row.justification, "Justificación");
    if (assignment.start) {
      const scheduledDate = new Date(Date.parse(assignment.start) - 5 * 3600000)
        .toISOString()
        .slice(0, 10);
      requireCondition(
        row.date === scheduledDate || row.justification.trim(),
        "Explica la diferencia entre la fecha planificada y la ejecución real.",
      );
    }
    oneOf(row.outcome, ["completed", "partial", "cancelled"]);
    oneOf(row.review, ["pending", "approved", "returned"]);
    number(row.recognizedHours, "Horas reconocidas", true);
    id(row.authorId);
    if (row.reviewerId !== null) id(row.reviewerId);
    string(row.reviewNotes, "Revisión");
    requireCondition(
      row.outcome === "completed" || row.justification.trim(),
      "Justifica la ejecución parcial o cancelada.",
    );
    requireCondition(
      row.actualHours === assignment.hours || row.justification.trim(),
      "Explica la diferencia entre las horas asignadas y las reales.",
    );
    requireCondition(
      row.review !== "approved" ||
        (row.reviewerId && row.recognizedHours !== null),
      "La aceptación requiere revisor y horas reconocidas explícitas.",
    );
  }
  for (const assignment of data.assignments) {
    const accepted = data.executions
      .filter(
        (row) =>
          row.assignmentId === assignment.id && row.review === "approved",
      )
      .reduce((sum, row) => sum + (row.recognizedHours ?? 0), 0);
    requireCondition(
      accepted <= assignment.hours + 0.0001,
      "Las horas reconocidas superan las horas asignadas.",
    );
  }
  for (const row of data.documents) {
    if (row.assignmentId) {
      const assignment = data.assignments.find(
        (item) => item.id === row.assignmentId,
      );
      requireCondition(
        assignment && assignment.activityId === row.activityId,
        "Relaciona el documento con la actividad de esa asignación.",
      );
      if (row.executionId)
        requireCondition(
          data.executions.some(
            (item) =>
              item.id === row.executionId &&
              item.assignmentId === row.assignmentId,
          ),
          "La ejecución no corresponde a esa asignación.",
        );
    }
    if (row.activityId !== null)
      requireCondition(
        data.activities.some((item) => item.id === row.activityId),
        "La actividad del documento no existe.",
      );
    if (row.executionId !== null)
      requireCondition(
        data.executions.some(
          (item) =>
            item.id === row.executionId &&
            data.assignments.some(
              (assignment) =>
                assignment.id === item.assignmentId &&
                assignment.activityId === row.activityId,
            ),
        ),
        "La ejecución del documento no existe.",
      );
    oneOf(row.type, [
      "visit_record",
      "weekly_report",
      "deliverable",
      "final_report",
      "arl_attachment",
    ]);
    if (row.arlFormat) string(row.arlFormat, "Formato de la aseguradora", 200, true);
    string(row.title, "Documento", 200, true);
    if (row.type === "visit_record" || row.type === "weekly_report") validateTechnicalRecordData(row.type, row.recordData, row.recordRows, new Set(data.activities.map((a) => a.id)));
    for (const field of [
      row.period,
      row.summary,
      row.results,
      row.commitments,
      row.templateName,
      row.reviewNotes,
    ])
      string(field, "Contenido documental");
    date(row.dueDate, "Plazo del documento", true);
    id(row.authorId);
    if (row.reviewerId !== null) id(row.reviewerId);
    oneOf(row.status, ["draft", "submitted", "approved", "returned"]);
    requireCondition(
      typeof row.officialTemplatePending === "boolean",
      "Indica si falta el formato oficial.",
    );
    requireCondition(
      Number.isInteger(row.version) && row.version >= 1,
      "Versión documental inválida.",
    );
    requireCondition(
      Array.isArray(row.attachments) && row.attachments.length <= 30,
      "Máximo 30 archivos por documento.",
    );
    for (const file of row.attachments) {
      string(file.name, "Archivo", 255, true);
      string(file.url, "Archivo", 2048, true);
      requireCondition(
        /^(https:\/\/|storage:\/\/|\/_siggy\/files\/|http:\/\/[^/]+\/_siggy\/files\/)/.test(
          file.url,
        ),
        "Usa archivos del almacenamiento o enlaces HTTPS.",
      );
      if (file.url.startsWith("storage://") || /\/storage\/v1\/object\//.test(file.url)) {
        const storageMatch = file.url.startsWith("storage://")
          ? file.url.match(/^storage:\/\/([^/]+)\/(.+)$/s)
          : file.url.match(/\/storage\/v1\/object\/(?:sign|public|authenticated)\/([^/]+)\/([^?#]+)/);
        const bucket = storageMatch?.[1] || "";
        const rawPath = storageMatch?.[2] || "";
        let decodedPath = "";
        try {
          decodedPath = file.url.startsWith("storage://") ? rawPath : decodeURIComponent(rawPath);
        } catch {
          decodedPath = "";
        }
        const parts = decodedPath.split("/");
        requireCondition(
          (bucket === "auditoria-operaciones" || bucket === "documentos-firmados") &&
            parts.length >= 4 &&
            /^[a-f0-9-]{36}$/i.test(parts[0]) &&
            parts[1] === "technical" &&
            parts[2] === data.core.id &&
            parts.slice(3).every((seg) => Boolean(seg) && seg !== "." && seg !== "..") &&
            !/[\x00-\x1f\x7f]/.test(decodedPath),
          "Usa adjuntos almacenados dentro del expediente de este proyecto técnico.",
        );
      }
    }
    if (row.officialFormData) {
      const form = row.officialFormData;
      requireCondition(form.format === "GPS-FOR-003" || form.format === "GPS-FOR-009", "Formato de datos oficiales inválido.");
      if (form.format === "GPS-FOR-003") {
        requireCondition(form.values && typeof form.values === "object", "Falta la información previa del PDT.");
        for (const key of ["audInternaRev", "audInternaCom", "audInternaAcc", "audExternaRev", "audExternaCom", "audExternaAcc", "accidCentros", "accidEventos", "accidDetalle"] as const)
          string(form.values[key], "Información previa", 3000);
      } else {
        requireCondition(Array.isArray(form.rows) && form.rows.length > 0 && form.rows.length <= 20, "Revisa las filas de la oferta.");
        for (const offer of form.rows) {
          string(offer.description, "Descripción de la oferta", 300, true);
          string(offer.evidence, "Evidencia de la oferta", 500);
          string(offer.observation, "Observación de la oferta", 500);
          number(offer.monthlyQuantity, "Cantidad mensual de la oferta");
          number(offer.totalQuantity, "Cantidad total de la oferta");
        }
      }
    }
    requireCondition(
      row.status !== "approved" ||
        (!row.officialTemplatePending &&
          row.reviewerId &&
          row.templateName.trim() &&
          row.attachments.length > 0),
      "Recibe y relaciona el formato oficial antes de aprobar ese documento.",
    );
  }
  for (const row of data.issues) {
    if (row.activityId !== null)
      requireCondition(
        data.activities.some((item) => item.id === row.activityId),
        "La actividad del seguimiento no existe.",
      );
    oneOf(row.type, ["commitment", "risk", "observation"]);
    string(row.title, "Seguimiento", 200, true);
    string(row.description, "Descripción");
    string(row.owner, "Responsable", 200, true);
    oneOf(row.responsibleParty, ["solprosig", "client", "other"]);
    date(row.dueDate, "Plazo", true);
    oneOf(row.severity, ["low", "medium", "high"]);
    oneOf(row.status, ["open", "in_progress", "closed"]);
    string(row.immediateAction, "Acción inmediata");
    string(row.resolution, "Cierre");
    requireCondition(
      row.status !== "closed" || row.resolution.trim(),
      "Describe cómo se resolvió el seguimiento.",
    );
  }
  for (const row of data.reports) {
    if (row.approvedSnapshot) {
      const snapshot = row.approvedSnapshot;
      string(snapshot.projectTitle, "Proyecto del informe", 200, true);
      string(snapshot.company, "Empresa del informe", 200, true);
      number(snapshot.actualHours, "Horas capturadas");
      number(snapshot.recognizedHours, "Horas capturadas");
      id(snapshot.approvedBy);
      requireCondition(
        Number.isFinite(Date.parse(snapshot.approvedAt)),
        "Fecha de aprobación de informe inválida.",
      );
    }
    string(row.title, "Informe", 200, true);
    validateTechnicalRecordData("progress_report", row.reportData, row.reportRows, new Set(data.activities.map((a) => a.id)));
    date(row.from, "Inicio del corte");
    date(row.to, "Fin del corte");
    requireCondition(
      row.from <= row.to && within(row.from) && within(row.to),
      "Revisa el período del informe.",
    );
    oneOf(row.cadence, ["weekly", "monthly", "bimonthly", "final"]);
    for (const field of [row.scope, row.results, row.obstacles])
      string(field, "Informe");
    oneOf(row.status, ["draft", "approved"]);
    if (row.reviewerId !== null) id(row.reviewerId);
    requireCondition(
      Array.isArray(row.contributors) && row.contributors.length <= 100,
      "Revisa los aportantes.",
    );
    requireCondition(
      new Set(row.contributors.map((item) => item.facilitatorId)).size ===
        row.contributors.length,
      "Hay aportantes duplicados.",
    );
    for (const person of row.contributors) {
      id(person.facilitatorId);
      string(person.name, "Consultor", 200, true);
      string(person.text, "Aporte");
      requireCondition(
        typeof person.submitted === "boolean",
        "Estado de aporte inválido.",
      );
      if (person.authorId !== null) id(person.authorId);
      requireCondition(
        !person.submitted || person.text.trim(),
        "Un aporte vacío no puede marcarse como entregado.",
      );
    }
    requireCondition(
      row.status !== "approved" ||
        (row.reviewerId &&
          row.contributors.every((person) => person.submitted)),
      "Faltan aportes o revisión del director para finalizar el informe.",
    );
  }
  for (const row of data.finance) {
    if (row.netAmount != null) {
      number(row.netAmount, "Valor neto del movimiento");
      requireCondition(row.netAmount <= row.amount && (row.type === "client_invoice" || row.type === "expense"), "Revisa el importe sin impuestos del gasto o factura.");
    }
    if (row.orderId) requireCondition(data.orders.some(o => o.id === row.orderId), "La orden del movimiento debe pertenecer al proyecto.");
    oneOf(row.type, [
      "expense",
      "consultant_payment",
      "client_invoice",
      "additional_resource",
    ]);
    string(row.reference, "Referencia", 150, true);
    date(row.date, "Fecha del movimiento");
    month(row.month);
    number(row.amount, "Importe");
    oneOf(row.status, ["pending", "paid", "cancelled"]);
    if (row.assignmentId !== null)
      requireCondition(
        data.assignments.some((item) => item.id === row.assignmentId),
        "La asignación del movimiento no existe.",
      );
    string(row.notes, "Soporte/motivo", 10000, true);
  }
  requireCondition(
    JSON.stringify(data).length <= 2_000_000,
    "El proyecto supera 2 MB de datos estructurados. Adjunta archivos mediante almacenamiento.",
  );
}

// An explicit order is historical evidence. Only infer missing links in older records.
export function technicalMovementOrderId(
  data: TechnicalWorkspace,
  item: Pick<TechnicalFinance, "orderId" | "assignmentId"> & Partial<Pick<TechnicalFinance, "status">>,
): string | null {
  if (item.orderId) return item.orderId;
  if (!item.assignmentId || item.status === "cancelled") return null;
  const assignment = data.assignments.find((row) => row.id === item.assignmentId);
  return assignment ? technicalAssignmentOrder(data, assignment)?.id ?? null : null;
}

export function technicalMovementWarning(data: TechnicalWorkspace, item: TechnicalFinance) {
  if (item.status === "cancelled") return "";
  if (item.assignmentId && item.orderId &&
      item.orderId !== technicalMovementOrderId(data, { assignmentId: item.assignmentId })) {
    return "La orden registrada difiere de la asignación actual. Revisa el soporte antes de registrar otro movimiento.";
  }
  return item.amount < 0.01 ? "Revisa el importe de este movimiento en Facturación y cierre." : "";
}

function prepareTechnicalMovement(data: TechnicalWorkspace, item: TechnicalFinance): TechnicalFinance {
  // Validate on write. A historical mismatch or zero must never prevent annulment.
  if (item.status === "cancelled") {
    const original = data.finance.find((row) => row.id === item.id);
    requireCondition(original, "Solo puedes anular un movimiento ya registrado.");
    return {
      ...original, orderId: technicalMovementOrderId(data, original),
      status: "cancelled", notes: item.notes,
    };
  }
  number(item.amount, "Importe");
  requireCondition(item.amount >= 0.01, "El importe del movimiento debe ser de al menos 0,01 COP.");
  requireCondition(item.type !== "consultant_payment" || item.assignmentId,
    "Relaciona el pago con la asignación del consultor para conciliar su cuenta.");
  const orderId = technicalMovementOrderId(data, item);
  if (item.orderId && item.assignmentId) {
    requireCondition(technicalMovementOrderId(data, { assignmentId: item.assignmentId }) === item.orderId,
      "La orden del movimiento debe coincidir con la orden de su asignación.");
  }
  if (orderId) {
    const order = data.orders.find((row) => row.id === orderId);
    requireCondition(order, "La orden del movimiento debe pertenecer al proyecto.");
    requireCondition(order.status !== "cancelled" && order.status !== "withdrawn",
      "No se pueden registrar movimientos en una orden cancelada o retirada.");
  }
  string(item.reference, "Referencia", 150, true);
  const reference = item.reference.trim().toLowerCase();
  requireCondition(!data.finance.some((other) =>
    other.id !== item.id && other.status !== "cancelled" && other.type === item.type &&
    other.reference.trim().toLowerCase() === reference &&
    (technicalMovementOrderId(data, other) === orderId ||
      (item.assignmentId && other.assignmentId === item.assignmentId))
  ), "Ya hay un movimiento de ese tipo con la misma referencia. Comprueba el registro existente.");
  return { ...item, orderId };
}

export function technicalActivityDateRange(data: TechnicalWorkspace, month: string, orderId?: string | null) {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) return { start: "", end: "" };
  const order = data.orders.find((row) => row.id === orderId);
  const [year, num] = month.split("-").map(Number);
  const lastDay = new Date(Date.UTC(year, num, 0)).toISOString().slice(0, 10);
  return {
    start: [month + "-01", data.core.startDate, order?.startDate || ""].sort().at(-1)!,
    end: [lastDay, data.core.endDate, order?.endDate || lastDay].sort()[0],
  };
}

function checkActivitySchedule(data: TechnicalWorkspace, activity: TechnicalActivity) {
  if (!activity.scheduledDate || activity.status === "cancelled") return;
  const { start, end } = technicalActivityDateRange(data, activity.month, activity.orderId);
  requireCondition(activity.scheduledDate >= start && activity.scheduledDate <= end,
    "La fecha programada de «" + activity.title + "» debe corresponder al mes de planeación y a la vigencia del proyecto y de su orden.");
}

export function planningSteps(command: TechnicalCommand): TechnicalCommand[] {
  if (command.type !== "planning_batch") return [command];
  requireCondition(Array.isArray(command.steps) && command.steps.length > 0 && command.steps.length <= 40 &&
    command.steps.every(step => step && ["project_data", "period", "activity", "assignment"].includes(step.type)),
    "Revisa los cambios de planeación antes de guardar.");
  return command.steps;
}

export function applyTechnicalCommand(
  current: TechnicalWorkspace | null,
  command: TechnicalCommand,
  actor: TechnicalActor,
  now = new Date().toISOString(),
): TechnicalWorkspace {
  requireCondition(actor && uuid(actor.id), "Identidad de usuario inválida.");
  requireCondition(
    command && typeof command.type === "string",
    "Operación inválida.",
  );
  if (command.type === "planning_batch") {
    requireCondition(current && canManageTechnical(actor), "La planeación corresponde a coordinación.");
    return planningSteps(command).reduce<TechnicalWorkspace>((result, step) => applyTechnicalCommand(result, step, actor, now), current);
  }
  if (command.type === "visits") {
    requireCondition(
      current && canManageTechnical(actor),
      "La programación de visitas corresponde a coordinación.",
    );
    requireCondition(
      Array.isArray(command.items) &&
        command.items.length > 0 &&
        command.items.length <= 100,
      "Programa de 1 a 100 visitas por operación.",
    );
    let result = current;
    for (const item of command.items)
      result = applyTechnicalCommand(
        result,
        { type: "assignment", item },
        actor,
        now,
      );
    return result;
  }
  if (command.type === "create") {
    requireCondition(
      canManageTechnical(actor),
      "Tu perfil no puede crear proyectos.",
    );
    requireCondition(!current, "El servicio ya existe.");
    const data: TechnicalWorkspace = {
      schemaVersion: 1,
      core: command.core,
      state: "planning",
      closureNotes: "",
      orders: [],
      periods: [],
      activities: [],
      assignments: [],
      executions: [],
      documents: [],
      issues: [],
      reports: [],
      finance: [],
      history: [],
    };
    validateTechnicalWorkspace(data);
    data.history.push({
      id: crypto.randomUUID(),
      at: now,
      actorId: actor.id,
      actor: actor.name,
      action: "create",
      itemId: data.core.id,
    });
    return data;
  }
  requireCondition(current, "El proyecto no existe.");
  requireCondition(
    current.state !== "closed",
    "El proyecto está cerrado; su historial se conserva.",
  );
  const data: TechnicalWorkspace = JSON.parse(JSON.stringify(current));
  const own = data.assignments.some(
    (item) => item.facilitatorId === actor.facilitatorId,
  );
  requireCondition(
    canManageTechnical(actor) || (actor.role === "facilitador_externo" && own),
    "No tienes acceso a este proyecto.",
  );
  const collaborative = ["execution", "document", "contribution", "issue"];
  requireCondition(
    canManageTechnical(actor) || collaborative.includes(command.type),
    "Esta acción corresponde a la coordinación del proyecto.",
  );
  const director = canReviewTechnical(actor, data),
    finance = canManageTechnicalFinance(actor);
  let formalizedOrder: string | undefined;
  switch (command.type) {
    case "project_data":
      if(command.field==="automations"){
        validateRules(command.value);
        const old=data.projectData?.automations;
        requireCondition(command.value.version===(old?.version??0)+1,"Las automatizaciones cambiaron. Actualiza el proyecto.");
        const blocks=(items:typeof command.value.items)=>items.filter(x=>x.action==="block");
        requireCondition(director || finance || JSON.stringify(blocks(old?.items??[]))===JSON.stringify(blocks(command.value.items)),
          "Solo Dirección, Operaciones o la dirección del proyecto pueden modificar bloqueos de cierre.");
        data.projectData={...data.projectData,automations:command.value};
        break;
      }
      if (command.field === "modules") {
        const previous=data.projectData?.modules ?? [];
        const modules = updateModules(previous, command, finance);
        const watched=data.projectData?.automations?.items.filter(r=>r.enabled && r.metric==="celda")??[];
        if(watched.length){
          const before=namedInputs(previous), after=namedInputs(modules);
          for(const rule of watched){
            const source=before.find(c=>c.name===rule.variable?.toUpperCase());
            requireCondition(source && after.some(c=>c.name===source.name && c.m.id===source.m.id &&
              c.id===source.id && c.m.rows[c.i].id===source.m.rows[source.i].id),
              "Pausa la regla «"+rule.name+"» antes de cambiar su celda de origen.");
          }
        }
        data.projectData = { ...data.projectData, modules };
        break;
      }
      requireCondition(command.field !== "control" || finance, "El control financiero corresponde a Dirección u Operaciones.");
      requireCondition(["control", "priorInformation", "offer"].includes(command.field), "Dato de proyecto no admitido.");
      requireCondition(command.value && typeof command.value === "object", "Diligencia los datos del proyecto antes de guardar.");
      data.projectData = { ...data.projectData, [command.field]: command.value };
      break;
    case "details":
      requireCondition(
        command.core.id === data.core.id,
        "No se puede cambiar la identidad del proyecto.",
      );
      requireCondition(
        command.core.quoteId === data.core.quoteId &&
          command.core.quoteReference === data.core.quoteReference,
        "Conserva la cotización original del proyecto.",
      );
      requireCondition(
        command.core.directorId === data.core.directorId ||
          !data.core.directorId ||
          director ||
          finance,
        "Solo el director actual, Dirección u Operaciones pueden cambiar la dirección del proyecto.",
      );
      requireCondition(
        JSON.stringify(command.core.sourceTechnical) ===
          JSON.stringify(data.core.sourceTechnical),
        "La referencia técnica de la cotización se conserva sin sobrescribirla.",
      );
      data.core = command.core;
      break;
    case "order": {
      const old = data.orders.find((item) => item.id === command.item.id);
      const next = command.item;
      if (old?.status === "provisional" && next.status === "active") {
        requireCondition(canReviewTechnical(actor, data), "Solo Dirección o la dirección del proyecto puede formalizar la orden.");
        requireCondition(next.reference.trim() && next.reference.trim().toLocaleLowerCase("es") !== old.reference.trim().toLocaleLowerCase("es"),
          "Registra el número definitivo de la orden para formalizarla.");
        requireCondition(next.authorizedHours !== null && next.authorizedHours > 0, "Registra las horas autorizadas de la orden definitiva.");
        formalizedOrder = old.reference + " ? " + next.reference;
      }
      if (old?.status === "active") {
        requireCondition(next.status !== "provisional", "Una orden en firme no puede volver a ser provisional.");
        const increasesLimit = (current: number | null, previous: number | null) =>
          previous !== null && (current === null || current > previous);
        const expands = increasesLimit(next.authorizedHours, old.authorizedHours) ||
          increasesLimit(next.authorizedHourlyValue, old.authorizedHourlyValue) ||
          increasesLimit(next.paymentCeiling, old.paymentCeiling) ||
          next.startDate < old.startDate || next.endDate > old.endDate;
        requireCondition(!expands || canReviewTechnical(actor, data), "Solo Dirección o la dirección del proyecto puede ampliar una orden en firme.");
      }
      if (old && ["cancelled", "withdrawn"].includes(old.status))
        requireCondition(
          command.item.status === old.status,
          "Una orden cancelada o retirada conserva su estado histórico.",
        );
      data.orders = upsert(data.orders, command.item);
      if (["cancelled", "withdrawn"].includes(command.item.status)) {
        const activities = new Set(
          data.activities
            .filter((item) => item.orderId === command.item.id)
            .map((item) => item.id),
        );
        const affectedAssignments = new Set(
          data.assignments
            .filter((item) => activities.has(item.activityId))
            .map((item) => item.id),
        );
        requireCondition(
          !data.executions.some(
            (e) =>
              affectedAssignments.has(e.assignmentId) &&
              (e.review === "pending" || e.review === "returned"),
          ),
          "Resuelve las ejecuciones pendientes o devueltas de esta orden antes de cancelarla o retirarla.",
        );
        data.assignments = data.assignments.map((item) =>
          activities.has(item.activityId)
            ? { ...item, status: "cancelled", reason: command.item.reason }
            : item,
        );
        data.activities = data.activities.map((item) =>
          activities.has(item.id)
            ? { ...item, status: "cancelled", reason: command.item.reason }
            : item,
        );
      }
      break;
    }
    case "period": {
      const old = data.periods.find((item) => item.id === command.item.id);
      requireCondition(
        finance || (!command.item.approved && !old?.approved),
        "Solo Dirección u Operaciones pueden autorizar o cambiar un presupuesto autorizado.",
      );
      const lines = command.item.expenseLines;
      if (lines !== undefined) {
        requireCondition(Array.isArray(lines) && lines.every((line) =>
          line && typeof line.label === "string" && line.label.trim().length > 0 &&
          Number.isFinite(line.quantity) && line.quantity > 0 &&
          Number.isFinite(line.amount) && line.amount >= 0),
          "Revisa los conceptos, cantidades y valores de los gastos previstos.");
        const total = lines.reduce((sum, line) => sum + line.amount * line.quantity, 0);
        requireCondition(Math.abs(total - command.item.fixedCosts) <= 0.01,
          "Los costos fijos no coinciden con las partidas. Actualiza el detalle en Presupuesto y cobros.");
      } else if (old?.expenseLines?.length) {
        requireCondition(command.item.fixedCosts === old.fixedCosts,
          "Edita los gastos detallados en Presupuesto y cobros para conservar las partidas.");
      }
      const period = old?.expenseLines?.length && !lines ? { ...command.item, expenseLines: old.expenseLines } : command.item;
      data.periods = upsert(data.periods, period);
      if (command.item.approved && data.core.sourceTechnical?.operatingAmount != null) {
        const authorized = data.periods.reduce((sum,p) => sum + (p.approved ? p.authorizedAmount ?? 0 : 0), 0);
        requireCondition(authorized <= data.core.sourceTechnical.operatingAmount + 0.01, "El presupuesto mensual acumulado supera el recurso operativo recibido de la cotización.");
      }
      break;
    }
    case "activity": {
      const previousActivity = data.activities.find(
        (item) => item.id === command.item.id,
      );
      if (previousActivity) {
        if (previousActivity.orderId !== command.item.orderId) {
          const linked = new Set(data.assignments.filter(a => a.activityId === previousActivity.id).map(a => a.id));
          requireCondition(!data.finance.some(f => f.status !== "cancelled" && f.assignmentId && linked.has(f.assignmentId)),
            "La actividad tiene movimientos vinculados. Conserva la orden original o anula los movimientos en Facturación y cierre antes de cambiarla.");
        }
        const family = new Set([previousActivity.id, ...data.activities.filter(a => a.parentId === previousActivity.id).map(a => a.id)]);
        const assignments = new Set(data.assignments.filter(a => family.has(a.activityId)).map(a => a.id));
        const hasAcceptedWork = data.executions.some(e => assignments.has(e.assignmentId) && e.review === "approved");
        requireCondition(!hasAcceptedWork || (previousActivity.month === command.item.month && previousActivity.orderId === command.item.orderId),
          "La actividad tiene trabajo aceptado. Conserva su mes y orden de origen; planifica el trabajo adicional en otra actividad.");
      }
      const changedScope = previousActivity && ["title", "description", "requirement", "finding", "action", "deliverables", "plannedHours", "processes"]
        .some(key => previousActivity[key as keyof TechnicalActivity] !== command.item[key as keyof TechnicalActivity]);
      data.activities = upsert(data.activities, {
        ...command.item,
        verifiedProgress: changedScope ? null : previousActivity?.verifiedProgress ?? null,
        progressReviewerId: changedScope ? null : previousActivity?.progressReviewerId ?? null,
        progressReviewNotes: changedScope ? "" : previousActivity?.progressReviewNotes || "",
      });
      if (command.item.status === "cancelled") {
        const ids = new Set([
          command.item.id,
          ...data.activities
            .filter((item) => item.parentId === command.item.id)
            .map((item) => item.id),
        ]);
        const affectedAssignments = new Set(
          data.assignments
            .filter((item) => ids.has(item.activityId))
            .map((item) => item.id),
        );
        requireCondition(
          !data.executions.some(
            (e) =>
              affectedAssignments.has(e.assignmentId) &&
              (e.review === "pending" || e.review === "returned"),
          ),
          "Resuelve las ejecuciones pendientes o devueltas de esta actividad antes de cancelarla.",
        );
        data.activities = data.activities.map((item) =>
          ids.has(item.id)
            ? { ...item, status: "cancelled", reason: command.item.reason }
            : item,
        );
        data.assignments = data.assignments.map((item) =>
          ids.has(item.activityId)
            ? { ...item, status: "cancelled", reason: command.item.reason }
            : item,
        );
      }
      break;
    }
    case "review_activity": {
      requireCondition(
        director,
        "El avance real lo verifica el director del proyecto.",
      );
      number(command.percentage, "Avance verificado");
      requireCondition(
        command.percentage <= 100,
        "El avance debe estar entre 0 y 100.",
      );
      string(command.notes, "Resultado de verificación", 10000, true);
      requireCondition(
        data.activities.some((item) => item.id === command.id),
        "La actividad no existe.",
      );
      data.activities = data.activities.map((item) =>
        item.id === command.id
          ? {
              ...item,
              verifiedProgress: command.percentage,
              progressReviewerId: actor.id,
              progressReviewNotes: command.notes,
            }
          : item,
      );
      break;
    }
    case "assignment": {
      const old = data.assignments.find((item) => item.id === command.item.id);
      const movements = old ? data.finance.filter(f => f.status !== "cancelled" && f.assignmentId === old.id) : [];
      const hasPayments = old && movements.some(f => f.type === "consultant_payment");
      requireCondition(!hasPayments || (old.facilitatorId === command.item.facilitatorId && old.activityId === command.item.activityId),
        "La asignación tiene pagos vinculados. Conserva su consultor y actividad; cancela la asignación y crea otra para reasignar.");
      requireCondition(!old || old.activityId === command.item.activityId || !movements.length,
        "La asignación tiene movimientos vinculados. Conserva la actividad original o anula los movimientos antes de trasladarla.");
      requireCondition(!old || old.activityId === command.item.activityId || !data.executions.some(e => e.assignmentId === old.id),
        "La asignación tiene ejecuciones registradas. Conserva su actividad y crea otra asignación para el nuevo trabajo.");
      const documented = old && data.documents.some(document =>
        document.type === "weekly_report" && ["submitted", "approved"].includes(document.status) &&
        (document.assignmentId === old.id || document.coveredAssignmentIds?.includes(old.id)));
      requireCondition(
        !documented || (old.start === command.item.start && old.end === command.item.end &&
          old.facilitatorId === command.item.facilitatorId && old.activityId === command.item.activityId),
        "La visita ya está incluida en un reporte semanal presentado. Conserva sus datos y crea otra asignación para reprogramar.",
      );
      const changedSchedule = old && (old.start !== command.item.start || old.end !== command.item.end);
      requireCondition(!changedSchedule || command.item.status !== "cancelled",
        "Cancela la visita con el horario que ya tiene registrado.");
      requireCondition(!changedSchedule || !data.executions.some(item => item.assignmentId === old.id && item.review === "approved"),
        "La visita ya tiene trabajo reconocido. Conserva su horario y crea otra asignación para el trabajo adicional.");
      requireCondition(
        !old ||
          command.item.status !== "cancelled" ||
          !data.executions.some(
            (e) =>
              e.assignmentId === old.id &&
              (e.review === "pending" || e.review === "returned"),
          ),
        "Resuelve las ejecuciones pendientes o devueltas de esta asignación antes de cancelarla.",
      );
      requireCondition(
        !old ||
          old.status !== "cancelled" ||
          command.item.status === "cancelled",
        "Una asignación cancelada conserva su historial; crea otra para reprogramar.",
      );
      requireCondition(
        !old?.start || Boolean(command.item.start && command.item.end),
        "Una visita agendada conserva su horario. Cancélala con motivo si ya no se realizará.",
      );
      requireCondition(
        !old ||
          old.hourlyPay === command.item.hourlyPay ||
          old.hourlyPay === null ||
          !data.executions.some(
            (item) =>
              item.assignmentId === old.id && item.review === "approved",
          ),
        "Conserva la tarifa del trabajo ya aceptado; documenta los ajustes con su autorización.",
      );
      requireCondition(
        !old ||
          old.facilitatorId === command.item.facilitatorId ||
          !data.executions.some((item) => item.assignmentId === old.id),
        "Conserva la asignación ejecutada; cancélala y crea una nueva para reasignar.",
      );
      if (
        command.item.status !== "cancelled" &&
        command.item.start &&
        (!old ||
          old.start !== command.item.start ||
          old.end !== command.item.end)
      ) {
        const localDate = new Date(Date.parse(command.item.start) - 5 * 3600000)
            .toISOString()
            .slice(0, 10),
          today = new Date(Date.parse(now) - 5 * 3600000)
            .toISOString()
            .slice(0, 10);
        requireCondition(
          localDate >= today,
          "No puedes programar fechas anteriores a hoy.",
        );
      }
      const item = { ...command.item };
      if (item.start && !item.requiredDocumentType && !old) item.requiredDocumentType = "visit_record";
      if (item.start && item.requiredDocumentType && !item.documentDueDate) {
        const local = new Date(Date.parse(item.start) - 5 * 3600000);
        const weekday = local.getUTCDay();
        const days = item.requiredDocumentType === "weekly_report" ? (5 - weekday + 7) % 7 : 2;
        local.setUTCDate(local.getUTCDate() + days);
        item.documentDueDate = local.toISOString().slice(0, 10);
      }
      data.assignments = upsert(data.assignments, item);
      break;
    }
    case "execution": {
      date(command.item.date, "Fecha de ejecución");
      requireCondition(
        command.item.date <=
          new Date(Date.parse(now) - 5 * 3600000).toISOString().slice(0, 10),
        "No puedes registrar como realizada una ejecución futura.",
      );
      const assignment = ownedAssignment(
          data,
          command.item.assignmentId,
          actor,
        ),
        activity = data.activities.find(
          (item) => item.id === assignment.activityId,
        ),
        order = data.orders.find((item) => item.id === activity?.orderId);
      requireCondition(
        assignment.status !== "cancelled" &&
          activity?.status !== "cancelled" &&
          !order?.status.match(/^(cancelled|withdrawn)$/),
        "La asignación ya no está habilitada para ejecutar.",
      );
      const old = data.executions.find((item) => item.id === command.item.id);
      requireCondition(
        !old || old.review !== "approved",
        "La ejecución aceptada se conserva; registra un ajuste nuevo.",
      );
      requireCondition(
        !old || canManageTechnical(actor) || old.authorId === actor.id,
        "No puedes editar el reporte de otra persona.",
      );
      data.executions = upsert(data.executions, {
        ...command.item,
        authorId: old?.authorId || actor.id,
        review: "pending",
        recognizedHours: null,
        reviewNotes: "",
        reviewerId: null,
      });
      break;
    }
    case "review_execution": {
      const row = data.executions.find((item) => item.id === command.id);
      requireCondition(row, "La ejecución no existe.");
      requireCondition(canReviewTechnicalItem(actor, data, row), "La revisión corresponde a la persona asignada o al director autorizado.");
      requireCondition(
        row.review === "pending",
        "La ejecución debe estar pendiente de revisión. Una aceptación anterior se conserva.",
      );
      requireCondition(
        !command.approved ||
          row.outcome !== "cancelled" ||
          command.recognizedHours === 0,
        "La cancelación no acredita horas ejecutadas; registra cualquier cargo separado con su soporte.",
      );
      const assignment = data.assignments.find(a => a.id === row.assignmentId);
      const activity = data.activities.find(a => a.id === assignment?.activityId);
      if (command.approved && command.recognizedHours > 0 && activity?.requireApprovedDeliverable) {
        requireCondition(data.documents.some(d => d.status === "approved" && d.attachments.length > 0 &&
          (d.type === "deliverable" || d.type === "arl_attachment") &&
          (d.executionId === row.id || (!d.executionId && d.assignmentId === row.assignmentId))),
          "Aprueba el entregable de esta ejecución o asignación antes de reconocer sus horas.");
      }
      number(command.recognizedHours, "Horas reconocidas");
      string(command.notes, "Revisión", 10000, true);
      data.executions = data.executions.map((item) =>
        item.id === command.id
          ? {
              ...item,
              review: command.approved ? "approved" : "returned",
              recognizedHours: command.approved
                ? command.recognizedHours
                : null,
              reviewerId: actor.id,
              reviewNotes: command.notes,
            }
          : item,
      );
      break;
    }
    case "document": {
      const old = data.documents.find((item) => item.id === command.item.id);
      if (command.item.coveredAssignmentIds?.length) {
        const eligible = weeklyVisits(data, command.item.assignmentId || "");
        requireCondition(command.item.type === "weekly_report" && Array.isArray(command.item.coveredAssignmentIds) &&
          command.item.coveredAssignmentIds.every(id => eligible.some(v => v.id === id) || old?.coveredAssignmentIds?.includes(id) && old.assignmentId === command.item.assignmentId),
          "El reporte semanal solo cubre las visitas del mismo consultor y semana.");
      }
      requireCondition(
        !old || old.status !== "approved",
        "El documento aprobado se conserva; crea otra versión.",
      );
      requireCondition(
        !old || canManageTechnical(actor) || old.authorId === actor.id,
        "Solo puedes editar tus documentos.",
      );
      if (!canManageTechnical(actor)) {
        if (command.item.type === "visit_record" || command.item.type === "weekly_report") {
          const ownActivities = new Set(data.assignments.filter(item => item.facilitatorId === actor.facilitatorId).map(item => item.activityId));
          validateTechnicalRecordData(command.item.type, command.item.recordData, command.item.recordRows, ownActivities);
        }
        if (command.item.assignmentId)
          ownedAssignment(data, command.item.assignmentId, actor);
        if (command.item.executionId) {
          const execution = data.executions.find(
            (item) => item.id === command.item.executionId,
          );
          requireCondition(execution, "La ejecución relacionada no existe.");
          ownedAssignment(data, execution.assignmentId, actor);
        }
        requireCondition(
          command.item.activityId &&
            data.assignments.some(
              (item) =>
                item.activityId === command.item.activityId &&
                item.facilitatorId === actor.facilitatorId,
            ),
          "Relaciona el documento con una actividad asignada a ti.",
        );
      }
      if (command.item.type === "arl_attachment" && command.item.arlFormat && command.item.status === "submitted") {
        requireCondition(command.item.attachments.some(f => !f.url.startsWith("/_siggy/files/official/") && !/^GPS-FOR-\d{3}_SIGGY_/.test(f.name)), "Adjunta el archivo externo de la aseguradora antes de presentarlo.");
      }
      const previousVersion = command.item.previousVersionId
        ? data.documents.find(
            (item) => item.id === command.item.previousVersionId,
          )
        : undefined;
      requireCondition(
        !command.item.previousVersionId ||
          previousVersion?.status === "approved",
        "La versión anterior debe corresponder a un documento aprobado.",
      );
      requireCondition(
        !old ||
          (old.previousVersionId || null) ===
            (command.item.previousVersionId || null),
        "Conserva la versión anterior de este documento.",
      );
      requireCondition(
        !previousVersion ||
          (previousVersion.type === command.item.type &&
            previousVersion.activityId === command.item.activityId &&
            (previousVersion.assignmentId || null) ===
              (command.item.assignmentId || null) &&
            (canManageTechnical(actor) ||
              previousVersion.authorId === actor.id)),
        "La versión anterior debe ser del mismo tipo, actividad, asignación y autor autorizado.",
      );
      requireCondition(
        ["draft", "submitted"].includes(command.item.status),
        "La revisión se realiza mediante la acción del director.",
      );
      data.documents = upsert(data.documents, {
        ...command.item,
        version: old
          ? old.version + 1
          : previousVersion
            ? previousVersion.version + 1
            : 1,
        authorId: old?.authorId || actor.id,
        reviewerId: null,
        reviewNotes: "",
      });
      break;
    }
    case "review_document": {
      const document = data.documents.find(item => item.id === command.id && item.status === "submitted");
      requireCondition(document, "El documento debe estar presentado para revisión.");
      requireCondition(canReviewTechnicalItem(actor, data, document), "La revisión corresponde a la persona asignada o al director autorizado.");
      string(command.notes, "Revisión", 10000, true);
      data.documents = data.documents.map((item) =>
        item.id === command.id
          ? {
              ...item,
              status: command.approved ? "approved" : "returned",
              reviewerId: actor.id,
              reviewNotes: command.notes,
            }
          : item,
      );
      break;
    }
    case "issue": {
      const old = data.issues.find((item) => item.id === command.item.id);
      if (old?.sourceDocumentId) requireCondition(old.sourceDocumentId === command.item.sourceDocumentId && old.sourceRow === command.item.sourceRow, "Conserva la referencia del acta.");
      if (command.item.sourceDocumentId) {
        const source = data.documents.find(d => d.id === command.item.sourceDocumentId && d.status === "approved");
        const [key, index] = (command.item.sourceRow || "").split("/");
        requireCondition(source && /^(clientCommitments|companyCommitments|risks|commitments)$/.test(key) && /^\d+$/.test(index) && source.recordRows?.[key]?.[Number(index)], "Selecciona un compromiso o riesgo del documento aprobado.");
        requireCondition(!data.issues.some(i => i.id !== command.item.id && i.sourceDocumentId === source.id && i.sourceRow === command.item.sourceRow), "Este punto ya tiene seguimiento.");
      }
      requireCondition(
        !old || canManageTechnical(actor) || old.authorId === actor.id,
        "No puedes modificar el seguimiento registrado por otra persona.",
      );
      if (!canManageTechnical(actor))
        requireCondition(
          command.item.status !== "closed" &&
            command.item.activityId &&
            data.assignments.some(
              (item) =>
                item.activityId === command.item.activityId &&
                item.facilitatorId === actor.facilitatorId,
            ),
          "Reporta el seguimiento sobre una actividad asignada; coordinación registra el cierre.",
        );
      data.issues = upsert(data.issues, {
        ...command.item,
        authorId: old?.authorId || actor.id,
      });
      break;
    }
    case "report": {
      const old = data.reports.find((item) => item.id === command.item.id);
      requireCondition(
        !old || old.status !== "approved",
        "El informe aprobado se conserva.",
      );
      requireCondition(
        !old || (old.from === command.item.from && old.to === command.item.to) ||
          !old.contributors.some(person => person.submitted),
        "El corte tiene aportes presentados. Conserva sus fechas o crea otro informe para el nuevo período.",
      );
      for (const person of command.item.contributors)
        requireCondition(
          data.assignments.some(
            (item) => item.facilitatorId === person.facilitatorId,
          ),
          "Los aportantes deben proceder de asignaciones reales del proyecto.",
        );
      const selected = [...command.item.contributors];
      for (const member of technicalReportTeam(data, command.item.from, command.item.to)) {
        if (!selected.some(p => p.facilitatorId === member.facilitatorId)) selected.push({ facilitatorId: member.facilitatorId, name: member.personName, text: "", submitted: false, authorId: null });
      }
      const contributors = selected.map(
        (person) =>
          old?.contributors.find(
            (item) => item.facilitatorId === person.facilitatorId,
          ) || {
            ...person,
            name: data.assignments.find(
              (item) => item.facilitatorId === person.facilitatorId,
            )!.personName,
            text: "",
            submitted: false,
            authorId: null,
          },
      );
      requireCondition(
        !old ||
          old.contributors.every(
            (person) =>
              !person.submitted ||
              contributors.some(
                (item) => item.facilitatorId === person.facilitatorId,
              ),
          ),
        "No se puede eliminar un aporte ya presentado.",
      );
      data.reports = upsert(data.reports, {
        ...command.item,
        contributors,
        status: "draft",
        reviewerId: null,
        approvedSnapshot: undefined,
      });
      break;
    }
    case "contribution": {
      const report = data.reports.find((item) => item.id === command.id);
      requireCondition(
        report && report.status === "draft",
        "El informe no está abierto para aportes.",
      );
      requireCondition(
        command.facilitatorId === actor.facilitatorId || data.assignments.some(a => a.facilitatorId === command.facilitatorId && a.userId === actor.id),
        "Solo puedes presentar tu propio aporte.",
      );
      requireCondition(
        report.contributors.some(
          (item) => item.facilitatorId === command.facilitatorId,
        ),
        "No figura esa persona en el corte del informe.",
      );
      string(command.text, "Aporte");
      requireCondition(
        !command.submitted || command.text.trim(),
        "Completa el aporte antes de presentarlo.",
      );
      data.reports = data.reports.map((item) =>
        item.id === command.id
          ? {
              ...item,
              contributors: item.contributors.map((person) =>
                person.facilitatorId === command.facilitatorId
                  ? {
                      ...person,
                      text: command.text,
                      submitted: command.submitted,
                      authorId: actor.id,
                    }
                  : person,
              ),
            }
          : item,
      );
      break;
    }
    case "approve_report": {
      requireCondition(
        director,
        "La revisión corresponde al director del proyecto.",
      );
      requireCondition(
        data.reports.some(
          (item) =>
            item.id === command.id &&
            item.status === "draft" &&
            item.contributors.length > 0 &&
            item.results.trim(),
        ),
        "El informe debe estar abierto y tener resultados y aportantes definidos. Una aprobación anterior se conserva.",
      );
      const cut = data.reports.find(item => item.id === command.id)!;
      const missing = technicalReportTeam(data, cut.from, cut.to).filter(person =>
        !cut.contributors.some(c => c.facilitatorId === person.facilitatorId && c.submitted));
      requireCondition(!missing.length, "Faltan aportes del equipo del corte: " + missing.map(p => p.personName).join(", "));
      data.reports = data.reports.map((item) =>
        item.id === command.id
          ? {
              ...item,
              status: "approved",
              reviewerId: actor.id,
              approvedSnapshot: {
                sections: technicalReportSections(data, item),
                reviewerName: actor.name,
                projectTitle: data.core.title,
                company: data.core.company,
                actualHours: data.executions
                  .filter(
                    (execution) =>
                      execution.date >= item.from &&
                      execution.date <= item.to &&
                      execution.outcome !== "cancelled" &&
                      execution.review !== "returned",
                  )
                  .reduce((sum, execution) => sum + execution.actualHours, 0),
                recognizedHours: data.executions
                  .filter(
                    (execution) =>
                      execution.date >= item.from &&
                      execution.date <= item.to &&
                      execution.review === "approved",
                  )
                  .reduce(
                    (sum, execution) => sum + (execution.recognizedHours ?? 0),
                    0,
                  ),
                approvedAt: now,
                approvedBy: actor.id,
              },
            }
          : item,
      );
      break;
    }
    case "finance":
      requireCondition(
        finance,
        "Solo Dirección y Operaciones registran facturas y pagos.",
      );
      data.finance = upsert(data.finance, prepareTechnicalMovement(data, command.item));
      break;
    case "activate":
      requireCondition(
        data.core.directorId,
        "Asigna director antes de activar el proyecto.",
      );
      requireCondition(
        data.core.origin !== "arl" ||
          data.orders.some((item) =>
            ["active", "provisional"].includes(item.status),
          ),
        "Relaciona una orden real o provisional antes de activar el proyecto ARL.",
      );
      data.state = "active";
      break;
    case "close":
      requireCondition(
        director,
        "El cierre corresponde al director del proyecto.",
      );
      const blockers=technicalClosureBlockers(data,new Date(Date.parse(now)-18000000).toISOString().slice(0,10));
      requireCondition(!blockers.length,blockers.join(" "));
      string(command.notes, "Liquidación/cierre", 10000, true);
      data.state = "closed";
      data.closureNotes = command.notes;
      break;
    default:
      throw new Error("Operación técnica no admitida.");
  }
  validateTechnicalWorkspace(data);
  // Keep historical records readable and repairable, including when cancelling an order.
  if (command.type === "activity") {
    checkActivitySchedule(data, command.item);
  } else if (command.type === "order" || command.type === "details") {
    const old = command.type === "details" ? current.core : current.orders.find(o => o.id === command.item.id);
    const next = command.type === "details" ? command.core : command.item;
    if (old && (old.startDate !== next.startDate || old.endDate !== next.endDate)) {
      for (const activity of data.activities) {
        if (command.type === "details" || activity.orderId === command.item.id)
          checkActivitySchedule(data, activity);
      }
    }
  }
  if (command.type === "assignment" || command.type === "activity" || command.type === "order") {
    const activities = new Map(data.activities.map(row => [row.id, row]));
    const orders = new Map(data.orders.map(row => [row.id, row]));
    for (const visit of data.assignments) {
      if (visit.status === "cancelled" || !visit.start) continue;
      const activity = activities.get(visit.activityId);
      const order = activity?.orderId ? orders.get(activity.orderId) : undefined;
      if (!order || !(command.type === "assignment" && command.item.id === visit.id ||
          command.type === "activity" && command.item.id === activity?.id ||
          command.type === "order" && command.item.id === order.id)) continue;
      const day = new Date(Date.parse(visit.start) - 5 * 3600000).toISOString().slice(0, 10);
      requireCondition(day >= order.startDate && day <= order.endDate,
        "La fecha de la visita debe quedar dentro de la vigencia de la orden de servicio.");
    }
  }
  const itemId =
    "item" in command
      ? command.item.id
      : "id" in command
        ? command.id
        : data.core.id;
  data.history.push({
    id: crypto.randomUUID(),
    at: now,
    actorId: actor.id,
    actor: actor.name,
    action: formalizedOrder ? "order_formalized" : command.type,
    itemId,
    ...(formalizedOrder ? { detail: formalizedOrder } : {}),
  });
  return data;
}

export function weeklyVisits(data: TechnicalWorkspace, assignmentId: string) {
  const anchor = data.assignments.find(a => a.id === assignmentId);
  if (!anchor?.start) return [];
  const monday = (start: string) => {
    const d = new Date(Date.parse(start) - 5 * 3600000);
    d.setUTCDate(d.getUTCDate() - (d.getUTCDay() + 6) % 7);
    return d.toISOString().slice(0,10);
  };
  const week = monday(anchor.start);
  return data.assignments.filter(a => a.start && a.status !== "cancelled" && a.requiredDocumentType === "weekly_report" &&
    a.facilitatorId === anchor.facilitatorId && monday(a.start) === week);
}
function coversVisit(document: TechnicalDocument, assignment: TechnicalAssignment) {
  return document.type === assignment.requiredDocumentType && (document.assignmentId === assignment.id ||
    (document.type === "weekly_report" && document.coveredAssignmentIds?.includes(assignment.id)));
}

export function technicalReportTeam(data: TechnicalWorkspace, from: string, to: string) {
  const worked = new Set(data.executions.filter(e => e.date >= from && e.date <= to && e.outcome !== "cancelled").map(e => e.assignmentId));
  const months = new Map(data.activities.map(a => [a.id, a.month]));
  const team = new Map<string, TechnicalAssignment>();
  const localDate = (value: string) => new Date(Date.parse(value) - 5 * 3600000).toISOString().slice(0, 10);
  for (const a of data.assignments) {
    const month = months.get(a.activityId) || "";
    const overlaps = a.start ? localDate(a.start) <= to && localDate(a.end || a.start) >= from
      : month >= from.slice(0, 7) && month <= to.slice(0, 7);
    if (worked.has(a.id) || (a.status !== "cancelled" && overlaps)) team.set(a.facilitatorId, a);
  }
  return Array.from(team.values());
}

export function technicalOrderControl(data: TechnicalWorkspace, order: TechnicalOrder) {
  const activities = data.activities.filter(a => a.orderId === order.id);
  const ids = new Set(activities.map(a => a.id));
  const visits = data.assignments.filter(a => ids.has(a.activityId));
  const visitIds = new Set(visits.map(a => a.id));
  const work = data.executions.filter(e => visitIds.has(e.assignmentId) && e.outcome !== "cancelled" && e.review !== "returned");
  const docs = data.documents.filter(d => d.activityId && ids.has(d.activityId));
  const actual = work.reduce((s,e) => s + e.actualHours,0);
  return {
    planned: activities.filter(a => !a.parentId || !ids.has(a.parentId)).reduce((s,a) => s + plannedOrRetainedHours(data,a),0),
    assigned: visits.filter(a => a.status !== "cancelled").reduce((s,a) => s+a.hours,0), actual,
    recognized: work.reduce((s,e) => s + (e.review === "approved" ? e.recognizedHours ?? 0 : 0),0),
    pendingReview: docs.filter(d => d.status === "submitted").length,
    remaining: order.authorizedHours == null ? null : order.authorizedHours - actual
  };
}

// Existing activities already consumed their planned hours from the order.
// Multiple rows can assign that same activity, so check their combined hours.
export function directFixedProject(data: TechnicalWorkspace) {
  return data.core.kind==="project" && data.core.origin==="provisional" && !data.core.quoteId && !data.orders.length;
}

export function technicalDistributionWarning(
  data: TechnicalWorkspace, month: string, orderId: string,
  rows: {activity: string; hours: number}[],
) {
  const order = data.orders.find(o => o.id === orderId && o.status === "active");
  if (!order && (orderId || data.orders.some(o => o.status === "active")))
    return "Selecciona la orden a la que cargarás estas horas.";
  const allocated = new Map<string,number>();
  let added = 0;
  for (const row of rows) {
    if (!Number.isFinite(row.hours) || row.hours <= 0) return "Revisa las horas de cada fila.";
    if (!row.activity) added += row.hours;
    else allocated.set(row.activity,(allocated.get(row.activity) ?? 0) + row.hours);
  }
  if (order && order.authorizedHours != null &&
      technicalOrderControl(data,order).planned + added > order.authorizedHours + 0.0001)
    return "Las actividades nuevas superan las horas autorizadas de la orden.";
  for (const [id,hours] of allocated) {
    const activity = data.activities.find(a => a.id === id);
    if (!activity || activity.month !== month || activity.status !== "planned" ||
        activity.orderId !== (orderId || null) || data.activities.some(child => child.parentId === id))
      return "Revisa la actividad de origen. El plan cambió.";
    const used = data.assignments.filter(a => a.activityId === id)
      .reduce((sum,a) => sum + allocationHours(data,a),0);
    if (used + hours > activity.plannedHours + 0.0001)
      return "Las filas superan las horas disponibles de «" + activity.title + "».";
  }
  return "";
}

export function technicalMonthlyBalance(data: TechnicalWorkspace) {
  const months = new Set([...data.periods.map(p => p.month), ...data.finance.map(f => f.month), ...data.executions.filter(e => e.review === "approved").map(e => e.date.slice(0,7))]);
  let cumulative = 0;
  return Array.from(months).sort().map(month => {
    const period = data.periods.find(p => p.month === month);
    const resource = period?.approved ? period.authorizedAmount ?? 0 : 0;
    const movements = data.finance.filter(f => f.month === month && f.status === "paid");
    const amount = (type: TechnicalFinance["type"]) => movements.filter(f => f.type === type).reduce((sum, f) => sum + f.amount, 0);
    const additional = amount("additional_resource"), expenses = amount("expense") + amount("consultant_payment");
    const balance = resource + additional - expenses;
    cumulative += balance;
    const records = data.finance.filter(f => f.month === month && f.status !== "cancelled" && (f.type === "expense" || f.type === "client_invoice"));
    const verified = data.executions.filter(e => e.review === "approved" && e.outcome !== "cancelled" && e.date.slice(0,7) === month && (e.recognizedHours ?? 0) > 0);
    const rates = new Map(data.assignments.map(a => [a.id, a.hourlyPay]));
    const complete = records.every(f => f.netAmount != null) && verified.every(e => rates.get(e.assignmentId) != null);
    const earned = verified.reduce((sum,e) => sum + (e.recognizedHours ?? 0) * (rates.get(e.assignmentId) ?? 0),0);
    const netInvoiced = records.filter(f => f.type === "client_invoice").reduce((sum,f) => sum + (f.netAmount ?? 0),0);
    const netExpenses = records.filter(f => f.type === "expense").reduce((sum,f) => sum + (f.netAmount ?? 0),0);
    const operatingResult = complete ? netInvoiced - netExpenses - earned : null;
    return { month, operatingResult, resource, additional, expenses, balance, cumulative, collected: amount("client_invoice") };
  });
}

export function technicalSummary(data: TechnicalWorkspace) {
  const activeOrders = data.orders.filter(
      (item) => !["cancelled", "withdrawn"].includes(item.status),
    ),
    active = data.assignments.filter((item) => item.status !== "cancelled"),
    actual = data.executions.filter((item) => item.outcome !== "cancelled" && item.review !== "returned"),
    assignmentMap = new Map(data.assignments.map((item) => [item.id, item]));
  const resource = data.periods
    .filter((item) => item.approved)
    .reduce((sum, item) => sum + (item.authorizedAmount ?? 0), 0);
  const authorizedOrderValue = activeOrders.reduce(
      (sum, item) =>
        sum + (item.authorizedHours ?? 0) * (item.authorizedHourlyValue ?? 0),
      0,
    ),
    committed = data.assignments.reduce(
      (sum, item) => sum + allocationHours(data, item) * (item.hourlyPay ?? 0),
      0,
    ),
    recognizedPay = actual
      .filter((item) => item.review === "approved")
      .reduce((sum, item) => {
        const assignment = assignmentMap.get(item.assignmentId);
        return (
          sum + (item.recognizedHours ?? 0) * (assignment?.hourlyPay ?? 0)
        );
      }, 0),
    fixed = data.periods.reduce((sum, item) => sum + item.fixedCosts, 0),
    reserve = data.periods.reduce((sum, item) => sum + item.reserveAmount, 0);
  const consultantPaid = data.finance
      .filter(
        (item) => item.type === "consultant_payment" && item.status === "paid",
      )
      .reduce((sum, item) => sum + item.amount, 0),
    operatingExpenses = data.finance
      .filter((item) => item.type === "expense" && item.status === "paid")
      .reduce((sum, item) => sum + item.amount, 0),
    expenses = consultantPaid + operatingExpenses,
    additional = data.finance
      .filter(
        (item) => item.type === "additional_resource" && item.status === "paid",
      )
      .reduce((sum, item) => sum + item.amount, 0),
    invoicedToClient = data.finance
      .filter(
        (item) => item.type === "client_invoice" && item.status !== "cancelled",
      )
      .reduce((sum, item) => sum + item.amount, 0),
    collectedFromClient = data.finance
      .filter(
        (item) => item.type === "client_invoice" && item.status === "paid",
      )
      .reduce((sum, item) => sum + item.amount, 0);
  const consultants = technicalConsultantEconomics(data);
  const unallocatedConsultantPayments = data.finance
    .filter(item => item.type === "consultant_payment" && item.status === "paid" && !item.assignmentId)
    .reduce((sum, item) => sum + item.amount, 0);
  return {
    authorizedHours: activeOrders.reduce(
      (sum, item) => sum + (item.authorizedHours ?? 0),
      0,
    ),
    plannedHours: data.activities
      .filter((item) => item.status !== "cancelled" && !item.parentId)
      .reduce((sum, item) => sum + item.plannedHours, 0),
    assignedHours: active.reduce((sum, item) => sum + item.hours, 0),
    actualHours: actual.reduce((sum, item) => sum + item.actualHours, 0),
    recognizedHours: actual
      .filter((item) => item.review === "approved")
      .reduce((sum, item) => sum + (item.recognizedHours ?? 0), 0),
    authorizedOrderValue,
    resource,
    committed,
    recognizedPay,
    consultantPaid,
    operatingExpenses,
    consultantPendingPay: consultants.reduce((sum, item) => sum + item.pendingRecognizedPay, 0),
    committedPendingPay: consultants.reduce((sum, item) => sum + item.pendingPlannedPay, 0),
    paidAboveRecognized: consultants.reduce((sum, item) => sum + item.paidAboveRecognized, 0),
    unallocatedConsultantPayments,
    invoicedToClient,
    collectedFromClient,
    projectedMargin: authorizedOrderValue - (committed + fixed + reserve),
    fixed,
    reserve,
    expenses,
    additional,
    balance: resource + additional - expenses,
    hasBudget: data.periods.some((item) => item.approved),
    missingRates: missingRates(data),
    unassigned: data.activities.filter(
      (item) =>
        item.status !== "cancelled" &&
        !data.activities.some((child) => child.parentId === item.id) &&
        !active.some((row) => row.activityId === item.id),
    ).length,
    cancelledOrders: data.orders.filter((item) =>
      ["cancelled", "withdrawn"].includes(item.status),
    ).length,
  };
}
export interface TechnicalConsultantEconomicRow {
  facilitatorId: string;
  personName: string;
  assignmentsCount: number;
  assignedHours: number;
  actualHours: number;
  recognizedHours: number;
  plannedPay: number;
  recognizedPay: number;
  paidAmount: number;
  pendingRecognizedPay: number;
  pendingPlannedPay: number;
  paidAboveRecognized: number;
  rates: number[];
}
export function technicalConsultantEconomics(
  data: TechnicalWorkspace,
): TechnicalConsultantEconomicRow[] {
  const rows = new Map<string, TechnicalConsultantEconomicRow>();
  const balances = new Map<string, {
    entry: TechnicalConsultantEconomicRow;
    planned: number;
    recognized: number;
    paid: number;
    rate: number;
  }>();
  const ensure = (facilitatorId: string, personName: string) => {
    const existing = rows.get(facilitatorId);
    if (existing) return existing;
    const created: TechnicalConsultantEconomicRow = {
      facilitatorId,
      personName,
      assignmentsCount: 0,
      assignedHours: 0,
      actualHours: 0,
      recognizedHours: 0,
      plannedPay: 0,
      recognizedPay: 0,
      paidAmount: 0,
      pendingRecognizedPay: 0,
      pendingPlannedPay: 0,
      paidAboveRecognized: 0,
      rates: [],
    };
    rows.set(facilitatorId, created);
    return created;
  };
  for (const assignment of data.assignments) {
    const entry = ensure(assignment.facilitatorId, assignment.personName);
    const hours = allocationHours(data, assignment);
    const rate = assignment.hourlyPay ?? 0;
    balances.set(assignment.id, { entry, planned: hours * rate, recognized: 0, paid: 0, rate });
    if (assignment.status !== "cancelled") {
      entry.assignmentsCount += 1;
      entry.assignedHours += assignment.hours;
    }
    if (
      assignment.hourlyPay !== null &&
      !entry.rates.includes(assignment.hourlyPay)
    )
      entry.rates.push(assignment.hourlyPay);
  }
  for (const execution of data.executions) {
    if (execution.outcome === "cancelled" || execution.review === "returned") continue;
    const balance = balances.get(execution.assignmentId);
    if (!balance) continue;
    const { entry } = balance;
    entry.actualHours += execution.actualHours;
    if (execution.review === "approved") {
      const rec = execution.recognizedHours ?? 0;
      entry.recognizedHours += rec;
      balance.recognized += rec * balance.rate;
    }
  }
  for (const mov of data.finance) {
    if (
      mov.type !== "consultant_payment" ||
      mov.status !== "paid" ||
      !mov.assignmentId
    )
      continue;
    const balance = balances.get(mov.assignmentId);
    if (balance) balance.paid += mov.amount;
  }
  // Payments settle only their own assignment, even for the same consultant.
  for (const { entry, planned, recognized, paid } of balances.values()) {
    entry.plannedPay += planned;
    entry.recognizedPay += recognized;
    entry.paidAmount += paid;
    entry.pendingRecognizedPay += Math.max(0, recognized - paid);
    entry.pendingPlannedPay += Math.max(0, planned - paid);
    entry.paidAboveRecognized += Math.max(0, paid - recognized);
  }
  return Array.from(rows.values()).sort((a, b) => b.plannedPay - a.plannedPay);
}
export function technicalAlerts(
  data: TechnicalWorkspace,
  today = new Date(Date.now() - 5 * 3600000).toISOString().slice(0, 10),
) {
  const alerts: Array<{
    id: string;
    section: string;
    title: string;
    tone: "warning" | "danger";
  }> = [];
  const summary = technicalSummary(data);
  if (summary.unallocatedConsultantPayments > 0)
    alerts.push({
      id: "payments-unallocated",
      section: "finance",
      title: "Hay pagos históricos sin asignación de consultor. Vincúlalos para conciliar los saldos.",
      tone: "warning",
    });
  if (data.finance.some(item => technicalMovementWarning(data, item)))
    alerts.push({
      id: "movement-reconciliation",
      section: "finance",
      title: "Revisa los movimientos con diferencias de orden o importe en Facturación y cierre.",
      tone: "warning",
    });
  if (summary.assignedHours > 0 && !summary.hasBudget)
    alerts.push({
      id: "budget-pending",
      section: "budget",
      title: "Hay asignaciones sin presupuesto mensual autorizado",
      tone: "warning",
    });
  if (summary.missingRates)
    alerts.push({
      id: "rates-pending",
      section: "assignments",
      title: `${summary.missingRates} asignación(es) con tarifa pendiente`,
      tone: "warning",
    });
  if (summary.hasBudget && summary.balance < 0)
    alerts.push({
      id: "negative-balance",
      section: "finance",
      title: "Los gastos y pagos registrados superan el recurso operativo",
      tone: "danger",
    });
  for (const assignment of data.assignments) {
    if (
      assignment.status !== "cancelled" &&
      assignment.requiredDocumentType &&
      assignment.documentDueDate &&
      assignment.documentDueDate < today &&
      !data.documents.some(
        (document) =>
          coversVisit(document, assignment) &&
          ["submitted", "approved"].includes(document.status) &&
          document.attachments.length > 0,
      )
    )
      alerts.push({
        id: `expected-${assignment.id}`,
        section: "documents",
        title: `Entrega documental vencida de ${assignment.personName}`,
        tone: "danger",
      });
  }
  data.orders
    .filter((item) => item.status === "provisional")
    .forEach((item) =>
      alerts.push({
        id: item.id,
        section: "orders",
        title: `Orden provisional: ${item.reference}`,
        tone: "warning",
      }),
    );
  data.documents
    .filter(
      (item) =>
        item.dueDate &&
        item.dueDate < today &&
        !["approved"].includes(item.status),
    )
    .forEach((item) =>
      alerts.push({
        id: item.id,
        section: "documents",
        title: `Documento pendiente vencido: ${item.title}`,
        tone: "danger",
      }),
    );
  data.issues
    .filter(
      (item) =>
        item.status !== "closed" &&
        ((item.dueDate && item.dueDate < today) || item.severity === "high"),
    )
    .forEach((item) =>
      alerts.push({
        id: item.id,
        section: "issues",
        title: `${item.severity === "high" ? "Atención prioritaria" : "Seguimiento vencido"}: ${item.title}`,
        tone: "danger",
      }),
    );
  data.reports
    .filter((item) => item.status === "draft" && item.to < today)
    .forEach((item) =>
      alerts.push({
        id: item.id,
        section: "reports",
        title: `Informe pendiente: ${item.title} (${item.contributors.filter((person) => !person.submitted).length} aporte(s) sin presentar)`,
        tone: "warning",
      }),
    );
  data.executions
    .filter((item) => item.review === "pending")
    .forEach((item) =>
      alerts.push({
        id: item.id,
        section: "execution",
        title: "Ejecución pendiente de revisión del director",
        tone: "warning",
      }),
    );
  for (const hit of evaluateRules(data,today)) if(hit.rule.action!=="indicator") alerts.push({
    id:"automation-"+hit.rule.id+"-"+hit.id,section:hit.section,
    title:hit.rule.name+(hit.label?" · "+hit.label:"")+" · "+hit.value.toLocaleString("es-CO"),
    tone:hit.rule.action==="block"?"danger":"warning",
  });
  return alerts;
}
export function technicalClosureBlockers(data: TechnicalWorkspace, today=new Date(Date.now()-18000000).toISOString().slice(0,10)): string[] {
  const errors: string[] = [];
  for(const hit of evaluateRules(data,today))if(hit.rule.action==="block")
    errors.push(hit.rule.name+(hit.label?" · "+hit.label:""));
  if (data.orders.some((item) => item.status === "provisional"))
    errors.push("Hay órdenes provisionales sin formalizar.");
  if (
    data.executions.some(
      (item) => item.review === "pending" || item.review === "returned",
    )
  )
    errors.push("Hay ejecuciones pendientes de revisión.");
  if (data.documents.some((item) => item.status !== "approved"))
    errors.push("Hay documentos pendientes o sin formato oficial.");
  if (data.reports.some((item) => item.status !== "approved"))
    errors.push("Hay informes sin finalizar.");
  if (data.finance.some((item) => item.status === "pending"))
    errors.push("Hay movimientos económicos pendientes.");
  if (data.issues.some((item) => item.status !== "closed"))
    errors.push("Hay compromisos o riesgos abiertos.");
  if (
    data.activities.some(
      (item) =>
        item.status !== "cancelled" &&
        !data.activities.some((child) => child.parentId === item.id) &&
        !data.assignments.some(
          (row) => row.activityId === item.id && row.status !== "cancelled",
        ),
    )
  )
    errors.push("Hay actividades sin asignar o sin cancelar.");
  if (missingRates(data))
    errors.push("Hay asignaciones con tarifa pendiente.");
  if (
    data.assignments.some(
      (item) =>
        item.status !== "cancelled" &&
        !data.executions.some(
          (row) => row.assignmentId === item.id && row.review === "approved",
        ),
    )
  )
    errors.push("Hay asignaciones sin ejecución aceptada o cancelación.");
  if (
    data.assignments.some(
      (item) =>
        item.status !== "cancelled" &&
        item.requiredDocumentType &&
        !data.documents.some(
          (document) =>
            coversVisit(document, item) &&
            document.status === "approved",
        ),
    )
  )
    errors.push("Hay entregas documentales acordadas sin aceptación.");
  return errors;
}
export function projectTechnicalWorkspace(
  data: TechnicalWorkspace,
  actor: TechnicalActor,
): TechnicalWorkspace {
  const copy: TechnicalWorkspace = JSON.parse(JSON.stringify(data));
  if(copy.projectData && !canManageTechnical(actor)) delete copy.projectData.automations;
  if (copy.projectData?.modules) {
    if (!canManageTechnical(actor)) delete copy.projectData.modules;
    else if (!canManageTechnicalFinance(actor))
      copy.projectData.modules = copy.projectData.modules.filter(m => !m.restricted);
  }
  if (!canManageTechnicalFinance(actor)) {
    if (copy.projectData) { delete copy.projectData.control; delete copy.projectData.quotationPricing; }
    for (const period of copy.periods) {
      // Older versions embedded commercial amounts in generated operational notes.
      period.notes = period.notes.replace(/\(Base antes IVA: [^,]+, Máx\/h: ([^)]+)\)/g, "(Máx/h: $1)");
    }
  }
  if (canManageTechnical(actor)) {
    if (!canManageTechnicalFinance(actor))
      copy.finance = copy.finance.filter(
        (item) => item.type !== "client_invoice",
      );
    return copy;
  }
  const assignments = copy.assignments.filter(
      (item) => item.facilitatorId === actor.facilitatorId,
    ),
    activityIds = new Set(assignments.map((item) => item.activityId)),
    assignmentIds = new Set(assignments.map((item) => item.id));
  requireCondition(
    assignments.length,
    "No tienes asignaciones en este proyecto.",
  );
  copy.core = { ...copy.core, contactEmail: "" };
  if (copy.core.sourceTechnical) {
    delete copy.core.sourceTechnical.operatingAmount;
    delete copy.core.sourceTechnical.operatingItems;
  }
  copy.orders = [];
  copy.periods = [];
  copy.finance = [];
  copy.history = [];
  copy.activities = copy.activities
    .filter((item) => activityIds.has(item.id))
    .map((item) => ({ ...item, orderId: null, parentId: null }));
  copy.assignments = assignments.map((item) => ({ ...item, hourlyPay: null }));
  copy.executions = copy.executions.filter((item) =>
    assignmentIds.has(item.assignmentId),
  );
  copy.documents = copy.documents.filter(
    (item) =>
      item.authorId === actor.id &&
      item.activityId &&
      activityIds.has(item.activityId),
  );
  copy.issues = copy.issues.filter(
    (item) => item.activityId && activityIds.has(item.activityId),
  );
  copy.reports = copy.reports
    .filter((item) =>
      item.contributors.some(
        (person) => person.facilitatorId === actor.facilitatorId,
      ),
    )
    .map((item) => ({
      ...item,
      approvedSnapshot: undefined,
      contributors: item.contributors.filter(
        (person) => person.facilitatorId === actor.facilitatorId,
      ),
    }));
  return copy;
}
