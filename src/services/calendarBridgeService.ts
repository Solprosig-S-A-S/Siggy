import { MapLocation, hasCoordinates } from "../../supabase/functions/_shared/location.ts";
import { captureAccountGuard } from "../lib/accountStorage";
import { appStorage as localStorage } from "../lib/accountStorage";
import { isDemoRecord } from "../lib/demoDataCleanup";
// ========================================================================================
// SIGGY SST ENTERPRISE v4.5 — SERVICIO PUENTE PARA CRONOGRAMA, BACKLOG Y AUDITORÍA EN VIVO
// Base unificada con Supabase y Trazabilidad Inmutable de Movimientos
// ========================================================================================

import { getSupabaseClient } from "../lib/supabase";

export interface BacklogOrderCard {
  quoteId?: string;
  technicalPlanning?: boolean;
  id: string; // ej: 'backlog-SURA-2026-001'
  consecutivo_siggy: string;
  title: string;
  category: "ludica_arl" | "capacitacion" | "pausa_activa" | "reunion_coordinacion" | "inspeccion" | "auditoria" | "despacho";
  company: string;
  address: string;
  activity_location?: MapLocation | null;
  durationMinutes: number;
  arl: string;
  facilitatorId?: string;
  facilitatorName?: string;
  materials?: string;
  estado_orden: "APROBADA_POR_CLIENTE" | "PENDIENTE_AGENDAMIENTO" | "AGENDADA_EN_CALENDARIO";
  created_at: string;
}

export interface ProgramacionEventoPayload {
  updated_at?: string | null;
  created_by?: string | null;
  client_id?: string | null;
  cotizacion_id?: string | null;
  arl_name?: string | null;
  location_name?: string;
  location_notes?: string | null;
  is_recurring?: boolean;
  recurrence_rule?: string | null;
  series_id?: string | null;
  cancellation_reason?: string | null;
  technical_workspace_id?:string|null;
  technical_activity_id?:string|null;
  technical_assignment_id?:string|null;
  id?: string;
  facilitador_id?: string | null;
  assigned_worker_id?: string | null;
  co_workers?: string[];
  title: string;
  description?: string;
  category: "ludica_arl" | "capacitacion" | "pausa_activa" | "reunion_coordinacion" | "inspeccion" | "auditoria" | "despacho";
  company_name_snapshot: string;
  assigned_worker_name: string;
  start_time: string; // ISO
  end_time: string;   // ISO
  location_address: string;
  activity_location?: MapLocation | null;
  latitude?: number;
  longitude?: number;
  is_locked_by_admin?: boolean;
  status?: "pending" | "confirmed" | "in_progress" | "on_site" | "completed" | "scheduled" | "cancelled";
  consecutivo_siggy?: string;
  inventory_items?: Array<{
    item_name: string;
    quantity_planned: number;
    notes?: string;
  }>;
}

export interface CalendarMovementLog {
  id: string;
  event_id: string;
  event_title: string;
  action_type: "CREACION" | "AGENDADO" | "REPROGRAMADO" | "MOVIDO_A_BANDEJA" | "CAMBIO_ESTADO" | "DESAGENDADO";
  company: string;
  facilitator_id?: string;
  facilitator_name?: string;
  previous_date?: string;       // YYYY-MM-DD
  previous_start_time?: string; // HH:MM
  previous_end_time?: string;   // HH:MM
  new_date?: string;            // YYYY-MM-DD
  new_start_time?: string;      // HH:MM
  new_end_time?: string;        // HH:MM
  rescheduled_by: string;
  reason: string;
  created_at: string;           // ISO timestamp
  details?: Record<string, unknown>;
}

const STORAGE_CALENDAR_KEY = "siggy_scheduled_calendar_events";
const STORAGE_BACKLOG_KEY = "solprosig_backlog_drawer_cards";
const STORAGE_MOVEMENT_LOGS_KEY = "solprosig_event_movement_logs";

// ----------------------------------------------------------------------------------------
// GESTIÓN DE TRAZABILIDAD Y RECORRIDO DE MOVIMIENTOS (AUDIT LOGS)
// ----------------------------------------------------------------------------------------

export function getLocalMovementLogs(): CalendarMovementLog[] {
  try {
    const raw = localStorage.getItem(STORAGE_MOVEMENT_LOGS_KEY);
    return raw ? JSON.parse(raw).filter((row: unknown) => !isDemoRecord(row)) : [];
  } catch {
    return [];
  }
}

export function saveLocalMovementLog(log: CalendarMovementLog): CalendarMovementLog[] {
  try {
    const current = getLocalMovementLogs();
    const updated = [log, ...current.filter((l) => l.id !== log.id)].slice(0, 500);
    localStorage.setItem(STORAGE_MOVEMENT_LOGS_KEY, JSON.stringify(updated));
    if (typeof window !== "undefined") {
      window.dispatchEvent(new CustomEvent("siggy_movement_logged", { detail: updated }));
    }
    return updated;
  } catch {
    return [];
  }
}

/**
 * Registra un movimiento o huella de cambio en el cronograma (local y Supabase)
 */
export async function recordCalendarMovement(
  logData: Omit<CalendarMovementLog, "id" | "created_at"> & { id?: string; created_at?: string }
): Promise<CalendarMovementLog> {
  const log: CalendarMovementLog = {
    ...logData,
    id: logData.id || `log-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`,
    created_at: logData.created_at || new Date().toISOString(),
  };

  // 1. Guardar localmente y emitir evento DOM inmediato
  saveLocalMovementLog(log);

  return log;
}

export async function fetchMovementLogsFromSupabase(): Promise<CalendarMovementLog[]> {
  const assertAccount = captureAccountGuard();
  const supabase = getSupabaseClient();
  if (!supabase) return getLocalMovementLogs();

  try {
    const { data, error } = await supabase
      .from("event_reschedule_logs")
      .select("*")
      .order("created_at", { ascending: false })
      .limit(100);
    assertAccount();

    if (error || !data || data.length === 0) {
      return getLocalMovementLogs();
    }

    const mapped: CalendarMovementLog[] = data.map((row) => ({
      id: row.id,
      event_id: row.event_id,
      event_title: row.event_title,
      action_type: (row.action_type as CalendarMovementLog["action_type"]) || "REPROGRAMADO",
      company: row.company,
      facilitator_id: row.facilitator_id,
      facilitator_name: row.facilitator_name,
      previous_date: row.previous_date,
      previous_start_time: row.previous_start_time?.slice(0, 5),
      previous_end_time: row.previous_end_time?.slice(0, 5),
      new_date: row.new_date,
      new_start_time: row.new_start_time?.slice(0, 5),
      new_end_time: row.new_end_time?.slice(0, 5),
      rescheduled_by: row.rescheduled_by,
      reason: row.reason,
      created_at: row.created_at,
      details: row.details,
    }));

    const local = getLocalMovementLogs();
    const merged = [...mapped, ...local.filter((l) => !mapped.some((m) => m.id === l.id))];
    localStorage.setItem(STORAGE_MOVEMENT_LOGS_KEY, JSON.stringify(merged));
    return merged;
  } catch {
    assertAccount();
    return getLocalMovementLogs();
  }
}

// ----------------------------------------------------------------------------------------
// GESTIÓN DEL BACKLOG DE ÓRDENES APROBADAS POR AGENDAR
// ----------------------------------------------------------------------------------------

export function getLocalBacklogOrders(): BacklogOrderCard[] {
  try {
    const raw = localStorage.getItem(STORAGE_BACKLOG_KEY);
    return raw ? JSON.parse(raw).filter((row: unknown) => !isDemoRecord(row)) : [];
  } catch {
    return [];
  }
}

export function saveLocalBacklogOrder(order: BacklogOrderCard): BacklogOrderCard[] {
  const current = getLocalBacklogOrders();
  const updated = [order, ...current.filter((o) => o.id !== order.id)];
  localStorage.setItem(STORAGE_BACKLOG_KEY, JSON.stringify(updated));
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent("siggy_backlog_updated", { detail: updated }));
  }
  return updated;
}

export function removeLocalBacklogOrder(orderId: string): BacklogOrderCard[] {
  try {
    const current = getLocalBacklogOrders();
    const updated = current.filter((o) => o.id !== orderId);
    localStorage.setItem(STORAGE_BACKLOG_KEY, JSON.stringify(updated));
    if (typeof window !== "undefined") {
      window.dispatchEvent(new CustomEvent("siggy_backlog_updated", { detail: updated }));
    }
    return updated;
  } catch {
    return [];
  }
}

/**
 * Convierte una cotización aprobada en Siggy en una tarjeta de orden para la bandeja por agendar
 * y registra la huella en el historial de trazabilidad.
 */
export interface QuoteSchedulingInput {
  consecutivo: string;
  empresaNombre: string;
  municipioZona: string;
  activityLocation?: MapLocation | null;
  tematicaSst: string;
  duracionHoras: number;
  canal: string;
  nombreArl?: string;
  tipoActividad?: "LUDICA" | "NO_LUDICA" | "MIXTA";
  facilitadorNombre: string;
  facilitadorId?: string;
  tituloActividad?: string;
  descripcion?: string;
  actor?: string;
  insumosResumen?: string;
}

export function buildQuoteSchedulingRequest(params: QuoteSchedulingInput): BacklogOrderCard {
  if (!params.consecutivo || !params.empresaNombre.trim() || !(params.duracionHoras > 0)) throw new Error("Completa la propuesta antes de enviarla a la agenda.");
  const arlLabel = params.nombreArl || (params.canal === "ARL_SURA" ? "ARL SURA" : "Particular");
  const card: BacklogOrderCard = {
    id: `backlog-${params.consecutivo}`,
    consecutivo_siggy: params.consecutivo,
    title: params.tituloActividad || params.tematicaSst,
    category: params.tipoActividad === "NO_LUDICA" ? "capacitacion" : "ludica_arl",
    company: params.empresaNombre,
    address: params.activityLocation?.label || (hasCoordinates(params.activityLocation) ? `${params.activityLocation.latitude}, ${params.activityLocation.longitude}` : params.municipioZona),
    activity_location: params.activityLocation || null,
    durationMinutes: Math.round(params.duracionHoras * 60),
    arl: arlLabel,
    facilitatorName: params.facilitadorNombre,
    facilitatorId: params.facilitadorId || undefined,
    materials: [params.descripcion, params.insumosResumen].filter(Boolean).join("\n\n"),
    estado_orden: "PENDIENTE_AGENDAMIENTO",
    created_at: new Date().toISOString(),
  };
  return card;
}

export function enqueueApprovedQuoteToBacklog(params: QuoteSchedulingInput): BacklogOrderCard {
  const card = buildQuoteSchedulingRequest(params);

  saveLocalBacklogOrder(card);

  // Registro de trazabilidad inmutable
  recordCalendarMovement({
    event_id: card.id,
    event_title: card.title,
    action_type: "CREACION",
    company: card.company,
    facilitator_name: card.facilitatorName,
    new_date: new Date().toISOString().split("T")[0],
    rescheduled_by: params.actor || "Gestión comercial",
    reason: `Solicitud ${card.consecutivo_siggy} enviada a la bandeja por agendar`,
    details: {
      consecutivo_siggy: card.consecutivo_siggy,
      durationMinutes: card.durationMinutes,
      arl: card.arl,
    },
  });

  return card;
}

// ----------------------------------------------------------------------------------------
// GESTIÓN DE EVENTOS AGENDADOS EN EL CALENDARIO
// ----------------------------------------------------------------------------------------

export function getLocalScheduledEvents(): ProgramacionEventoPayload[] {
  try {
    const raw = localStorage.getItem(STORAGE_CALENDAR_KEY);
    return raw ? JSON.parse(raw).filter((row: unknown) => !isDemoRecord(row)) : [];
  } catch {
    return [];
  }
}

export function saveLocalScheduledEvent(event: ProgramacionEventoPayload): ProgramacionEventoPayload[] {
  const current = getLocalScheduledEvents();
  const eventId = event.id || "ev_" + Date.now();
  const updated = [{ ...event, id: eventId }, ...current.filter((e) => e.id !== eventId)];
  localStorage.setItem(STORAGE_CALENDAR_KEY, JSON.stringify(updated));
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent("siggy_calendar_updated", { detail: updated }));
  }
  return updated;
}

export function removeLocalScheduledEvent(id: string): ProgramacionEventoPayload[] {
  const current = getLocalScheduledEvents();
  const updated = current.filter((e) => e.id !== id);
  localStorage.setItem(STORAGE_CALENDAR_KEY, JSON.stringify(updated));
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent("siggy_calendar_updated", { detail: updated }));
  }
  return updated;
}

