import type { LudicaCalendarEvent } from "../services/ludicaCalendarService";

export function linkedServiceVisits(
  events: readonly LudicaCalendarEvent[], quoteId: string, code: string,
): LudicaCalendarEvent[] {
  const distinct = new Map<string, LudicaCalendarEvent>();
  for (const event of events) {
    if (event.status !== "cancelled" &&
        (event.cotizacion_id ? event.cotizacion_id === quoteId : Boolean(code && event.consecutivo_siggy === code))) {
      distinct.set(event.id, event);
    }
  }
  return [...distinct.values()].sort((a, b) => a.start_time.localeCompare(b.start_time));
}

export function serviceVisitProgress(visits: readonly LudicaCalendarEvent[], audited: boolean) {
  const completed = visits.filter(visit => visit.status === "completed").length;
  return {
    completed,
    executed: visits.length ? completed === visits.length : audited,
    next: visits.find(visit => visit.status !== "completed") ?? visits[0],
  };
}
