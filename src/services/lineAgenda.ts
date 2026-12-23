import type { BacklogOrderCard } from "./calendarBridgeService";
import type { LudicaCalendarEvent } from "./ludicaCalendarService";
import type { PlanSource } from "./linePlanning";

export type AgendaScope = "ludic" | "technical" | "all";
export function isLudicCategory(category: string) {
  return category === "ludica_arl" || category === "pausa_activa";
}

export function agendaLine(item: Pick<LudicaCalendarEvent, "category" | "technical_workspace_id"> | BacklogOrderCard) {
  if ("technical_workspace_id" in item && item.technical_workspace_id) return "technical";
  if ("technicalPlanning" in item && item.technicalPlanning) return "technical";
  return isLudicCategory(item.category) ? "ludic" : "technical";
}

// Prefer immutable identifiers. A legacy code may only select a unique service.
export function serviceAgenda(source: PlanSource, sources: PlanSource[], events: LudicaCalendarEvent[], orders: BacklogOrderCard[]) {
  const unique = !!source.code?.trim() && sources.filter(row => row.code === source.code).length === 1;
  const matches = (id?: string | null, code?: string) => id ? id === source.id : unique && code === source.code;
  const visits = events.filter(event => agendaLine(event) === "ludic" && matches(event.cotizacion_id, event.consecutivo_siggy))
    .sort((a, b) => Date.parse(a.start_time) - Date.parse(b.start_time));
  const active = visits.filter(event => event.status !== "cancelled");
  const requests = orders.filter(order => agendaLine(order) === "ludic" && matches(order.quoteId, order.consecutivo_siggy));
  const order = !active.length && requests.length === 1 ? requests[0] : undefined;
  return { visits, active, order, ambiguous: requests.length > 1 };
}
