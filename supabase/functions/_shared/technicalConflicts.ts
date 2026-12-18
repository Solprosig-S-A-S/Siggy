import { applyTechnicalCommand } from "./technicalWorkflow.ts";
import type {
  TechnicalActor,
  TechnicalCommand,
  TechnicalEnvelope,
  TechnicalWorkspace,
} from "./technicalWorkflow.ts";
export interface TechnicalChangeComparison {
  index: number;
  label: string;
  status: "safe" | "conflict" | "invalid";
  before: unknown;
  server: unknown;
  proposed: unknown;
  reason: string;
}
function stable(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stable).join(",")}]`;
  if (value && typeof value === "object")
    return `{${Object.entries(value)
      .filter(([, v]) => v !== undefined)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([k, v]) => `${JSON.stringify(k)}:${stable(v)}`)
      .join(",")}}`;
  return JSON.stringify(value) ?? "null";
}
const collections = {
  order: "orders",
  period: "periods",
  activity: "activities",
  assignment: "assignments",
  execution: "executions",
  document: "documents",
  issue: "issues",
  report: "reports",
  finance: "finance",
} as const;
const names: Record<TechnicalCommand["type"], string> = {
  planning_batch: "Planeación del proyecto",
  create: "Creación",
  project_data: "Datos operativos del proyecto",
  details: "Datos del proyecto",
  order: "Orden",
  period: "Presupuesto",
  activity: "Plan y PDT",
  assignment: "Asignación",
  visits: "Grupo de visitas",
  execution: "Ejecución",
  review_execution: "Revisión de ejecución",
  document: "Documento",
  review_document: "Revisión documental",
  issue: "Seguimiento",
  report: "Informe",
  contribution: "Aporte de informe",
  approve_report: "Aprobación de informe",
  finance: "Movimiento económico",
  review_activity: "Avance verificado",
  activate: "Activación",
  close: "Cierre",
};
function target(
  data: TechnicalWorkspace | null,
  command: TechnicalCommand,
): unknown {
  if (!data) return null;
  if (command.type === "planning_batch") return command.steps.map(step => target(data, step));
  if (command.type === "project_data") return command.field === "modules"
    ? data.projectData?.modules?.find(m => m.id === command.id) ?? null
    : data.projectData?.[command.field];
  if (command.type === "details" || command.type === "create") return data.core;
  if (command.type === "visits")
    return data.assignments.filter((item) =>
      command.items.some((row) => row.id === item.id),
    );
  if (command.type === "contribution") {
    const report = data.reports.find((row) => row.id === command.id);
    return {
      status: report?.status,
      contribution: report?.contributors.find(
        (row) => row.facilitatorId === command.facilitatorId,
      ),
    };
  }
  if (command.type === "activate" || command.type === "close")
    return { state: data.state, closureNotes: data.closureNotes };
  if (command.type === "review_activity")
    return data.activities.find((row) => row.id === command.id);
  if (command.type === "review_execution")
    return data.executions.find((row) => row.id === command.id);
  if (command.type === "review_document")
    return data.documents.find((row) => row.id === command.id);
  if (command.type === "approve_report")
    return data.reports.find((row) => row.id === command.id);
  const key = collections[command.type];
  return data[key].find((row) => row.id === command.item.id) ?? null;
}
export function compareTechnicalChanges(
  local: TechnicalEnvelope,
  remote: TechnicalEnvelope,
  actor: TechnicalActor,
  now = new Date().toISOString(),
): TechnicalChangeComparison[] {
  let base = local.baseData || null,
    candidate = remote.data;
  return local.pending.map((command, index) => {
    const before = target(base, command),
      server = target(candidate, command);
    let proposed: unknown = command,
      reason = "",
      status: TechnicalChangeComparison["status"] =
        base && stable(before) === stable(server) ? "safe" : "conflict";
    if (!base)
      reason =
        "Este borrador no conserva una base de comparación. Revisa el cambio antes de seleccionarlo.";
    else if (status === "conflict")
      reason = "El registro compartido cambió desde que comenzaste a editarlo.";
    try {
      const next = applyTechnicalCommand(candidate, command, actor, now);
      proposed = target(next, command);
      candidate = next;
    } catch (error) {
      status = "invalid";
      reason =
        error instanceof Error ? error.message : "Requiere revisión manual.";
    }
    if (base) {
      try {
        base = applyTechnicalCommand(base, command, actor, now);
      } catch {
        base = null;
      }
    }
    return {
      index,
      label: names[command.type],
      status,
      before,
      server,
      proposed,
      reason,
    };
  });
}
export function replayTechnicalChanges(
  remote: TechnicalEnvelope,
  commands: TechnicalCommand[],
  actor: TechnicalActor,
  now = new Date().toISOString(),
) {
  return commands.reduce(
    (data, command) => applyTechnicalCommand(data, command, actor, now),
    remote.data,
  );
}
