import React from "react";
import { canReviewTechnicalItem } from "../../../supabase/functions/_shared/technicalReviewRouting.ts";
import { pendingTechnicalCalendarAssignments } from "../../../supabase/functions/_shared/technicalScheduling.ts";
import { canManageTechnical, technicalAlerts, technicalSummary } from "../../services/technicalWorkflowService";
import type { TechnicalActor, TechnicalWorkspace } from "../../services/technicalWorkflowService";
import type { TechnicalSection } from "./forms/formModel";

export interface TechnicalProjectDestination {
  section: TechnicalSection;
  recordId?: string;
}

interface PendingItem extends TechnicalProjectDestination {
  moduleId?: string;
  key: string;
  title: string;
  tone: "warning" | "danger";
}

const visibleLimit = 4;

function projectPending(data: TechnicalWorkspace, actor: TechnicalActor): PendingItem[] {
  const manage = canManageTechnical(actor);
  const entries = new Map<string, PendingItem>();
  const assignments = new Map(data.assignments.map(item => [item.id, item]));
  const reportedAssignments = new Set(data.executions.map(item => item.assignmentId));
  const add = (section: TechnicalSection, key: string, title: string, recordId?: string, tone: PendingItem["tone"] = "warning") => {
    const identity = `${section}:${key}`;
    entries.set(identity, { key: identity, title, section, recordId, tone });
  };

  for (const item of data.executions) {
    const assignment = assignments.get(item.assignmentId);
    const person = assignment ? ` de ${assignment.personName}` : "";
    if (item.review === "pending" && canReviewTechnicalItem(actor, data, item)) {
      add("execution", item.id, `Revisar ejecución${person} · ${item.date}`, item.id);
    } else if (item.review === "returned" && (manage || item.authorId === actor.id)) {
      add("execution", item.id, `Corregir ejecución devuelta${person} · ${item.date}`, item.id);
    }
  }
  for (const document of data.documents) {
    if (document.status === "submitted" && canReviewTechnicalItem(actor, data, document)) {
      add("documents", document.id, `Revisar ${document.title}`, document.id);
    } else if (document.status === "returned" && (manage || document.authorId === actor.id)) {
      add("documents", document.id, `Corregir documento devuelto · ${document.title}`, document.id);
    }
  }
  const now = Date.now();
  for (const assignment of data.assignments) {
    if (assignment.status === "cancelled" || (!manage && assignment.facilitatorId !== actor.facilitatorId)) continue;
    if (Date.parse(assignment.end) <= now && !reportedAssignments.has(assignment.id)) {
      add("assignments", assignment.id, `Registrar ejecución de ${assignment.personName}`, assignment.id);
    }
  }
  for (const alert of technicalAlerts(data)) {
    const automation=alert.id.startsWith("automation-");
    if (automation && !manage) continue;
    if (alert.section === "execution" && !automation) continue;
    if (automation && alert.section.startsWith("module-")) {
      entries.set(alert.id,{key:alert.id,title:alert.title,tone:alert.tone,section:"overview",moduleId:alert.section});
      continue;
    }
    if (!manage && (["orders", "finance", "budget"].includes(alert.section) || alert.id === "rates-pending")) continue;
    const section = alert.section as TechnicalSection;
    const recordId = !automation && ["documents", "issues", "orders", "reports"].includes(section) && !alert.id.startsWith("expected-") ? alert.id : undefined;
    const existing = entries.get(`${section}:${alert.id}`);
    if (existing) existing.tone = alert.tone;
    else add(section, alert.id, alert.title, recordId, alert.tone);
  }

  if (manage) {
    if (data.core.origin === "arl" && !data.orders.some(order => order.status === "active" || order.status === "provisional")) {
      add("orders", "start", "Registrar una orden de servicio");
    } else if (!data.activities.some(item => item.status !== "cancelled")) {
      add("plan", "start", "Crear una actividad en el plan de trabajo");
    }
    const unassigned = technicalSummary(data).unassigned;
    if (unassigned > 0) add("assignments", "unassigned", `${unassigned} ${unassigned === 1 ? "actividad sin asignar" : "actividades sin asignar"}`);
    const unscheduled = pendingTechnicalCalendarAssignments(data);
    if (unscheduled.length > 0) {
      add("assignments", "calendar", `Completar la agenda de ${unscheduled.length} ${unscheduled.length === 1 ? "visita" : "visitas"}`, unscheduled.length === 1 ? unscheduled[0].id : undefined);
    }
  }

  return [...entries.values()].sort((a, b) => Number(b.tone === "danger") - Number(a.tone === "danger"));
}

export function TechnicalProjectPending({ data, actor, busy, onOpen, onModule }: {
  data: TechnicalWorkspace;
  actor: TechnicalActor;
  busy: boolean;
  onOpen: (destination: TechnicalProjectDestination) => void;
  onModule?: (id:string) => void;
}) {
  if (data.state === "closed") return null;
  const items = projectPending(data, actor);
  const renderItem = (item: PendingItem) => (
    <li key={item.key}>
      {item.moduleId && !onModule ? <span>{item.title} · Consulta el cuadro en Planeación por cliente.</span> :
      <button type="button" className="technical-alert" data-tone={item.tone} disabled={busy} onClick={() => item.moduleId ? onModule?.(item.moduleId) : onOpen(item)}>
        {item.title}
        <span>Ir {item.moduleId ? "al cuadro" : item.recordId ? "al registro" : "a la sección"} →</span>
      </button>}
    </li>
  );
  return (
    <section className="technical-surface technical-project-pending">
      <h4>Requiere atención</h4>
      {items.length ? <ul>{items.slice(0, visibleLimit).map(renderItem)}</ul> : <p className="technical-muted">No hay pendientes señalados en tu vista del proyecto.</p>}
      {items.length > visibleLimit && (
        <details>
          <summary>Ver {items.length - visibleLimit} {items.length - visibleLimit === 1 ? "pendiente más" : "pendientes más"}</summary>
          <ul>{items.slice(visibleLimit).map(renderItem)}</ul>
        </details>
      )}
    </section>
  );
}
