import {WorkspaceIcon} from "./WorkspaceIcon";
import {OrderCard} from "./OrderCard";
import { googleMapsDirectionsUrl, hasCoordinates } from "../../supabase/functions/_shared/location.ts";
import React, { useEffect, useRef, useState } from "react";
import { BillingReminderButton } from "./BillingReminder";
import { BacklogOrderCard } from "../services/calendarBridgeService";
import { bogotaDate, bogotaTime, calendarDays, layoutDayEvents, LudicaCalendarEvent } from "../services/ludicaCalendarService";

const STATUS = { pending: "Pendiente", confirmed: "Confirmada", scheduled: "Programada", in_progress: "En ruta", on_site: "En sitio", completed: "Completada", cancelled: "Cancelada" };
const WEEKDAYS = ["Lun", "Mar", "Mié", "Jue", "Vie", "Sáb", "Dom"];
export interface PendingVisit {
  id:string; title:string; company_name_snapshot:string; start_time:string; end_time:string;
  status:"pending"; reference:string; plan:()=>void;
}
interface Props {
  visits?:PendingVisit[];
  events: LudicaCalendarEvent[]; backlog: BacklogOrderCard[];
  focusDate: string; view: "week" | "month"; canManage: boolean; canEditEvent?: (event: LudicaCalendarEvent) => boolean; requestQuote?: string | null;
  focusedEventId?: string;
  canPlanAcceptedQuote?: boolean;
  canNotifyBilling?: boolean;
  onOpenTechnical?: (workspaceId: string, assignmentId: string) => void;
  onSelectDate: (day: string) => void;
  onCreate: (day: string, time?: string) => void;
  onEdit: (event: LudicaCalendarEvent) => void;
  onSchedule: (order: BacklogOrderCard) => void;
  onPlanLudicService?: (code: string, id?: string) => void;
  onOpenQuote?: (code: string) => void;
  onRequestBodega?: (event: LudicaCalendarEvent) => void;
}

export function LudicaCalendarView({ events:confirmed, visits=[], backlog, focusDate, view, canManage, canEditEvent, requestQuote, focusedEventId, canPlanAcceptedQuote, canNotifyBilling, onOpenTechnical, onSelectDate, onCreate, onEdit, onSchedule, onPlanLudicService, onOpenQuote, onRequestBodega }: Props) {
  const events=[...confirmed,...visits];
  const label=(event:LudicaCalendarEvent|PendingVisit)=>"plan" in event
    ? bogotaTime(event.start_time)+" · Por asignar"
    : bogotaTime(event.start_time)+"–"+bogotaTime(event.end_time);
  const [panel, setPanel] = useState<"day" | "pending">(requestQuote ? "pending" : "day");
  const [selectedEvent,highlight]=useState(focusedEventId);
  const focusedCard = useRef<HTMLElement>(null);
  const scrolledEventId = useRef<string>();
  useEffect(() => {
    highlight(focusedEventId);
    if (focusedEventId) setPanel("day");
    else if (requestQuote) setPanel("pending");
  }, [requestQuote, focusedEventId]);
  const days = calendarDays(focusDate, view);
  const today = bogotaDate();
  const dayRows = layoutDayEvents(events, focusDate);
  const showsFocusedEvent = panel === "day" && dayRows.some(({ event }) => event.id === selectedEvent);
  useEffect(() => {
    if (!showsFocusedEvent || !focusedCard.current || scrolledEventId.current === selectedEvent) return;
    scrolledEventId.current = selectedEvent;
    focusedCard.current.focus({ preventScroll: true });
    focusedCard.current.scrollIntoView({ block: "nearest" });
  }, [selectedEvent, showsFocusedEvent]);
  const segments = days.flatMap(day => layoutDayEvents(events, day));
  const startHour = Math.min(7, ...segments.map(row => Math.floor(row.start / 60)));
  const endHour = Math.max(20, ...segments.map(row => Math.ceil(row.end / 60)));
  const hours = Array.from({ length: endHour - startHour }, (_, index) => startHour + index);
  const selectDate = (day:string,id?:string) => {
    scrolledEventId.current=undefined;
    if(id&&id===selectedEvent&&day===focusDate&&panel==="day"){
      focusedCard.current?.focus({preventScroll:true});
      focusedCard.current?.scrollIntoView({block:"nearest"});
    }
    highlight(id);onSelectDate(day);setPanel("day");
  };
  const dayLabel = new Date(`${focusDate}T12:00:00-05:00`).toLocaleDateString("es-CO", { timeZone: "America/Bogota", weekday: "long", day: "numeric", month: "long" });

  return <div className="ludica-calendar-layout">
    <div className={`ludica-calendar-scroll ${view === "month" ? "is-month" : "is-week"}`} tabIndex={0} role="region" aria-label={view === "month" ? "Calendario mensual" : "Calendario semanal"}>
      {view === "month" ? <div className="ludica-month-grid">
        {WEEKDAYS.map(day => <div className="ludica-month-label" key={day}>{day}</div>)}
        {days.map(day => {
          const rows = layoutDayEvents(events, day);
          return <div key={day} className={`ludica-month-day ${day === today ? "is-today" : ""} ${day === focusDate ? "is-selected" : ""} ${day.slice(0, 7) !== focusDate.slice(0, 7) ? "outside-month" : ""}`}>
            <button type="button" className="ludica-month-date" aria-pressed={day === focusDate} aria-label={`Ver agenda del ${day}`} onClick={() => selectDate(day)}>
              <span>{Number(day.slice(-2))}</span>{rows.length > 0 && <small>{rows.length}</small>}
            </button>
            <div className="ludica-month-items">{rows.slice(0, 2).map(({ event }) => <button type="button" key={event.id} className={`ludica-month-item ${event.status === "cancelled" ? "is-cancelled" : ""}`} aria-label={`${event.title} · ${bogotaTime(event.start_time)}`} title={`${event.title} · ${event.company_name_snapshot} · ${bogotaTime(event.start_time)}`} data-status={event.status} onClick={() => selectDate(day,event.id)}>
              <time>{bogotaTime(event.start_time)}</time><span>{event.title}</span>
            </button>)}</div>
            {rows.length > 2 && <button type="button" className="ludica-month-more" onClick={() => selectDate(day)}>+{rows.length - 2} actividades</button>}
          </div>;
        })}
      </div> : <div className="ludica-week-grid">
        <div className="ludica-time-column"><span className="ludica-day-heading">Hora</span><div style={{ height: hours.length * 64 }}>{hours.map(hour => <span key={hour} style={{ top: (hour - startHour) * 64 }}>{String(hour).padStart(2, "0")}:00</span>)}</div></div>
        {days.map((day, index) => <div className="ludica-day-column" key={day}>
          <button type="button" className={`ludica-day-heading ${day === today ? "is-today" : ""} ${day === focusDate ? "is-selected" : ""}`} onClick={() => selectDate(day)}><span>{WEEKDAYS[index]}</span><strong>{Number(day.slice(-2))}</strong></button>
          <div className="ludica-day-track" style={{ height: hours.length * 64 }}>
            {hours.map(hour => <button type="button" key={hour} className="ludica-hour-line" disabled={!canManage || day < today} aria-label={`Agendar el ${day} a las ${hour}:00`} onClick={() => onCreate(day, `${String(hour).padStart(2, "0")}:00`)} />)}
            {layoutDayEvents(events, day).map(({ event, start, end, column, columns }) => <button type="button" key={event.id} className={`ludica-calendar-event ${end - start < 40 ? "is-compact" : ""} ${event.status === "cancelled" ? "is-cancelled" : ""}`} style={{ top: (start - startHour * 60) / 60 * 64, height: Math.max(16, (end - start) / 60 * 64 - 2), left: `calc(${column * 100 / columns}% + 3px)`, width: `calc(${100 / columns}% - 6px)` }} title={`${event.title} · ${event.company_name_snapshot} · ${label(event)}`} data-status={event.status} onClick={() => selectDate(day,event.id)}>
              <span>{label(event)}</span><strong>{event.title}</strong><small>{event.company_name_snapshot}</small>
            </button>)}
          </div>
        </div>)}
      </div>}
    </div>
    <aside className="ludica-agenda-panel" aria-label="Detalle y solicitudes de agenda">
      <div className="ludica-panel-tabs"><button type="button" aria-pressed={panel === "day"} onClick={() => setPanel("day")}>Agenda del día</button><button type="button" aria-pressed={panel === "pending"} onClick={() => setPanel("pending")}>Por agendar <span>{backlog.length}</span></button></div>
      {panel === "day" ? <div className="ludica-panel-content">
        <p className="ludica-selected-date">{dayLabel} <span>{dayRows.length}</span></p>
        {dayRows.length === 0 ? <div className="ludica-day-empty"><span aria-hidden="true"><WorkspaceIcon name="calendar"/></span><h3>Día disponible</h3><p>No hay actividades registradas para esta fecha.</p>{canManage && focusDate >= today && <button type="button" className="action-btn-outline" onClick={() => onCreate(focusDate)}>Agendar en este día</button>}</div> : dayRows.map(({ event }) => "plan" in event ? <article className={event.id===selectedEvent?"ludica-agenda-card is-highlighted":"ludica-agenda-card"} key={event.id}
          tabIndex={event.id===selectedEvent?-1:undefined} ref={event.id===selectedEvent?focusedCard:undefined}>
          <div className="ludica-agenda-time"><time>{bogotaTime(event.start_time)}</time><span data-status="pending">Por asignar</span></div>
          <h3>{event.company_name_snapshot}</h3><p>{event.reference}</p>
          <button type="button" className="action-btn-primary" onClick={event.plan}>Asignar equipo</button>
        </article> : <article key={event.id}
          className={`ludica-agenda-card${event.id === selectedEvent ? " is-highlighted" : ""}`}
          tabIndex={event.id === selectedEvent ? -1 : undefined} ref={event.id === selectedEvent ? focusedCard : undefined}>
          <div className="ludica-agenda-time"><time>{bogotaTime(event.start_time)}–{bogotaTime(event.end_time)}</time><span data-status={event.status}>{STATUS[event.status]}</span></div>
          <h3>{event.company_name_snapshot||event.title}</h3>{event.company_name_snapshot&&<p>{event.title}</p>}{event.activity_type && <p>{event.activity_type}</p>}<dl>{event.arl_name && <div><dt>ARL</dt><dd>{event.arl_name}</dd></div>}<div><dt>Facilitador</dt><dd>{event.assigned_worker_name || "Pendiente de asignar"}</dd></div><div><dt>Lugar</dt><dd>{event.location_address}</dd></div></dl>
          {canManage && <OrderCard kind="event" id={event.id}/>}
          <div className="ludica-agenda-card-actions">
            {hasCoordinates(event) && <a className="ludica-text-button" href={googleMapsDirectionsUrl(event)} target="_blank" rel="noopener noreferrer">Cómo llegar (Google Maps) ↗</a>}
            {event.technical_workspace_id ? (event.technical_assignment_id && onOpenTechnical &&
              <button type="button" className="action-btn-outline"
                onClick={() => onOpenTechnical(event.technical_workspace_id!, event.technical_assignment_id!)}>Ver asignación técnica</button>
            ) : ((canEditEvent ? canEditEvent(event) : canManage) &&
              <button type="button" className="action-btn-outline" onClick={() => onEdit(event)}>Editar actividad</button>)}
            {canNotifyBilling && !event.technical_workspace_id && event.status === "completed" &&
              (event.category === "ludica_arl" || event.category === "pausa_activa") &&
              <BillingReminderButton source={{ eventId: event.id }}/>}
            {event.consecutivo_siggy && !event.technical_workspace_id && onPlanLudicService &&
              (event.category==="ludica_arl" || event.category==="pausa_activa") &&
              <button type="button" className="action-btn-outline" onClick={()=>onPlanLudicService(event.consecutivo_siggy!,event.cotizacion_id??undefined)}>Presupuesto y equipo</button>}
            {event.consecutivo_siggy && onOpenQuote && <button type="button" className="ludica-text-button" onClick={() => onOpenQuote(event.consecutivo_siggy!)}>Ver propuesta ↗</button>}
            {onRequestBodega && event.status !== "cancelled" && <button type="button" className="ludica-text-button" onClick={() => onRequestBodega(event)}>Solicitar kit en Bodega ↗</button>}
          </div>
        </article>)}
      </div> : <div className="ludica-panel-content"><p className="ludica-selected-date">Solicitudes del cotizador</p>{backlog.length === 0 ? <div className="ludica-day-empty"><h3>Todo al día</h3><p>No hay solicitudes pendientes de programación.</p></div> : backlog.map(order => <article className={`ludica-agenda-card ${order.consecutivo_siggy === requestQuote ? "is-highlighted" : ""}`} key={order.id}>
        <OrderCard kind="quote" id={order.quoteId}/><small>{order.consecutivo_siggy} {order.visitAt?.replace("T"," · ")}</small><h3>{order.company||order.title}</h3>{order.company&&<p>{order.title}</p>}<dl>{order.arl && <div><dt>ARL</dt><dd>{order.arl}</dd></div>}<div><dt>Duración</dt><dd>{order.durationMinutes} minutos</dd></div><div><dt>Facilitador</dt><dd>{order.facilitatorName || "Pendiente de asignar"}</dd></div></dl>
        <div className="ludica-agenda-card-actions">
          {order.technicalPlanning && !canPlanAcceptedQuote ? <small>Pendiente de asignación en Técnica</small> : canManage &&
            <button type="button" className="action-btn-primary" onClick={() => onSchedule(order)}>
              {order.technicalPlanning ? "Asignar desde Técnica" : "Elegir fecha y hora"}
            </button>}
          {!order.technicalPlanning && order.quoteId && onPlanLudicService &&
            <button type="button" className="action-btn-outline"
              onClick={() => onPlanLudicService(order.consecutivo_siggy,order.quoteId)}>Presupuesto y equipo</button>}
          {onOpenQuote && <button type="button" className="ludica-text-button" onClick={() => onOpenQuote(order.consecutivo_siggy)}>Ver propuesta ↗</button>}
        </div>
      </article>)}</div>}
    </aside>
  </div>;
}
