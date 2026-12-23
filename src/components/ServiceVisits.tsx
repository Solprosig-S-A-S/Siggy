import React from "react";
import type { BacklogOrderCard } from "../services/calendarBridgeService";
import { bogotaDate, bogotaTime, type LudicaCalendarEvent } from "../services/ludicaCalendarService";
import { serviceAgenda } from "../services/lineAgenda";
import type { PlanSource } from "../services/linePlanning";
import { BillingReminderButton } from "./BillingReminder";

export interface ServiceAgenda {
  events: LudicaCalendarEvent[];
  requests: BacklogOrderCard[];
  loading: boolean;
  online: boolean;
  refresh: () => void;
  schedule: (order: BacklogOrderCard) => void;
  edit: (event: LudicaCalendarEvent) => void;
  supplies?: (event: LudicaCalendarEvent) => void;
}
export function ServiceVisits({source, sources, agenda, dirty, busy}: {
  source: PlanSource; sources: PlanSource[]; agenda: ServiceAgenda; dirty: boolean; busy: boolean;
}) {
  const {visits, order, ambiguous} = serviceAgenda(source, sources, agenda.events, agenda.requests);
  const locked = busy || agenda.loading || dirty;
  const cancelled = visits.filter(event => event.status === "cancelled");
  const visible = visits.filter(event => event.status !== "cancelled");
  const card = (event: LudicaCalendarEvent) => (
    <li key={event.id}>
      <div><strong>{bogotaDate(new Date(event.start_time))} · {bogotaTime(event.start_time)} – {bogotaTime(event.end_time)}</strong>
        <span>{event.title} · {event.assigned_worker_name || "Sin responsable"}</span>
        {event.location_address && <span>{event.location_address}</span>}
      </div>
      <div className="service-visit-actions">
        <button type="button" disabled={locked} className="action-btn-outline" onClick={() => agenda.edit(event)}>
          {event.status === "completed" ? "Revisar actividad" : event.status === "cancelled" ? "Ver cancelación" : "Editar visita"}
        </button>
        {event.status === "completed" && <BillingReminderButton disabled={locked || !agenda.online} source={{eventId:event.id}}/>}
        {agenda.supplies && event.status !== "cancelled" &&
          <button type="button" disabled={locked} className="action-btn-outline" onClick={() => agenda.supplies?.(event)}>Pedir materiales</button>}
      </div>
    </li>
  );
  return <section className="service-visits" aria-label="Agenda del servicio">
    <div className="plan-bar">
      <strong>Agenda del servicio</strong>
      {order && <button type="button" disabled={locked} className="action-btn-primary"
        onClick={() => agenda.schedule(order)}>Elegir fecha y hora</button>}
    </div>
    {agenda.loading ? <p role="status">Consultando visitas…</p> : <>
      {!agenda.online && <p role="status">Agenda local. Actualiza la conexión antes de confirmar el estado compartido.</p>}
      {ambiguous && <p role="alert">Hay más de una solicitud para este servicio. Revisa la agenda antes de programar.</p>}
      {dirty && <p>Guarda los cambios del equipo antes de modificar la agenda.</p>}
      {order && <p>{order.company} · {order.durationMinutes} min{order.address ? " · "+order.address : ""}</p>}
      {!visible.length && !order && !ambiguous && <p>Sin visitas activas ni solicitud pendiente para este servicio.</p>}
      {visible.length>0 && <ul>{visible.map(card)}</ul>}
      {cancelled.length>0 && <details><summary>Visitas canceladas ({cancelled.length})</summary><ul>{cancelled.map(card)}</ul></details>}
    </>}
  </section>;
}
