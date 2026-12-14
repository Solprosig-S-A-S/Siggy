import type { LudicaCalendarEvent } from "../services/ludicaCalendarService";
import type { CuentaCobroFacilitador, FacilitadorConPila } from "../types/enterprise";

export function personalOperationalTasks(
  identity: { id: string; facilitatorId?: string | null },
  events: readonly LudicaCalendarEvent[],
  facilitators: readonly FacilitadorConPila[],
  bills: readonly CuentaCobroFacilitador[],
  now: number,
) {
  const ownPerson = facilitators.find(person => person.id === identity.facilitatorId || person.user_id === identity.id);
  const personId = identity.facilitatorId || ownPerson?.id;
  const owns = (userId?: string | null, facilitatorId?: string | null) =>
    userId === identity.id || Boolean(personId && facilitatorId === personId);

  return {
    overdue: events.filter(event => owns(event.assigned_worker_id, event.facilitador_id)
      && event.status !== "completed" && event.status !== "cancelled"
      && Date.parse(event.end_time) < now),
    missingPila: Boolean(ownPerson && !ownPerson.soporte_pago_url),
    billsToCorrect: bills.filter(bill => (owns(bill.assigned_worker_id, bill.facilitador_id) || bill.facilitador_id === identity.id)
      && (bill.estado === "DEVUELTA" || bill.estado === "REQUIERE_DETALLES")),
  };
}
