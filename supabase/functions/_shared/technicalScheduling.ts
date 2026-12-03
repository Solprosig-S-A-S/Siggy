import type {
  TechnicalAssignment,
  TechnicalWorkspace,
  TechnicalCommand,
} from "./technicalWorkflow.ts";
import { hasCoordinates } from "./location.ts";

// Planning a person and hours does not create a dated personal calendar visit.
// Accepted historical work can continue through reporting without inventing dates.
export function pendingTechnicalCalendarAssignments(project: TechnicalWorkspace): TechnicalAssignment[] {
  return project.assignments.filter(item => item.status !== "cancelled" &&
    !project.executions.some(execution => execution.assignmentId === item.id &&
      execution.review === "approved" && execution.outcome !== "cancelled") &&
    !(item.userId && hasCoordinates(item.location) && Number.isFinite(Date.parse(item.start)) &&
      Number.isFinite(Date.parse(item.end)) && Date.parse(item.end) > Date.parse(item.start)));
}

// Includes indirect changes: cancelling a PDT parent also cancels its children's
// assignments. Metadata corrections use the current shared schedule and retain
// the calendar's operational status in the transactional SQL writer.
export function technicalCalendarChangeIds(
  project: TechnicalWorkspace,
  commands: readonly TechnicalCommand[],
): Set<string> {
  const changed = new Set<string>();
  for (const command of commands) {
    if (command.type === "assignment") changed.add(command.item.id);
    else if (command.type === "visits")
      for (const item of command.items) changed.add(item.id);
    else if (command.type === "details")
      for (const item of project.assignments) changed.add(item.id);
    else if (command.type === "order" || command.type === "activity") {
      const activities = new Set(
        project.activities
          .filter((activity) =>
            command.type === "order"
              ? activity.orderId === command.item.id
              : activity.id === command.item.id ||
                activity.parentId === command.item.id,
          )
          .map((activity) => activity.id),
      );
      for (const item of project.assignments)
        if (activities.has(item.activityId)) changed.add(item.id);
    }
  }
  return changed;
}
// A recurrence creates explicit visits. There is no hidden conversion between
// order hours, scheduled time and recognized hours.
export function buildTechnicalVisits(
  template: TechnicalAssignment,
  until: string,
  weekdays: number[],
): TechnicalAssignment[] {
  const start = Date.parse(template.start),
    end = Date.parse(template.end);
  if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start)
    throw new Error("Completa inicio y fin antes de repetir visitas.");
  if (
    !/^\d{4}-\d{2}-\d{2}$/.test(until) ||
    !weekdays.length ||
    weekdays.some((day) => !Number.isInteger(day) || day < 0 || day > 6)
  )
    throw new Error("Selecciona fecha final y días de la semana.");
  const local = new Date(start - 5 * 3600000).toISOString(),
    first = local.slice(0, 10),
    time = local.slice(11, 19),
    duration = end - start;
  if (until < first || until.slice(0, 7) !== first.slice(0, 7))
    throw new Error(
      "Repite dentro del mes de esta actividad. Distribuye los otros meses en su planeación correspondiente.",
    );
  const days = new Set(weekdays),
    visits: TechnicalAssignment[] = [];
  for (
    let cursor = new Date(first + "T12:00:00Z");
    cursor.toISOString().slice(0, 10) <= until;
    cursor.setUTCDate(cursor.getUTCDate() + 1)
  ) {
    if (!days.has(cursor.getUTCDay())) continue;
    const date = cursor.toISOString().slice(0, 10),
      visitStart = `${date}T${time}-05:00`,
      visitEnd = new Date(Date.parse(visitStart) + duration).toISOString();
    if (
      new Date(Date.parse(visitEnd) - 5 * 3600000)
        .toISOString()
        .slice(0, 10) !== date
    )
      throw new Error("Cada visita debe empezar y terminar el mismo día.");
    visits.push({
      ...template,
      id: crypto.randomUUID(),
      documentDueDate: template.documentDueDate ? new Date(Date.parse(template.documentDueDate) + Date.parse(date) - Date.parse(first)).toISOString().slice(0,10) : "",
      start: visitStart,
      end: visitEnd,
    });
  }
  if (!visits.length)
    throw new Error(
      "No hay visitas para los días seleccionados en ese período.",
    );
  return visits;
}
