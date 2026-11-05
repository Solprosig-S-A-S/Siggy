import { hasCoordinates, normalizeMapLocation } from "../../supabase/functions/_shared/location.ts";
import { syncQuoteLocationFromCalendar } from "./quoteDraftService";
import { captureAccountGuard } from "../lib/accountStorage";
import { appStorage as localStorage } from "../lib/accountStorage";
import { getSupabaseClient, isLiveSupabaseConfigured, hasCloudSession } from "../lib/supabase";
import { isDemoRecord } from "../lib/demoDataCleanup";
import { getLocalScheduledEvents, removeLocalScheduledEvent, removeLocalBacklogOrder, saveLocalScheduledEvent, saveLocalMovementLog, ProgramacionEventoPayload } from "./calendarBridgeService";
import { getLocalBacklogOrders } from "./calendarBridgeService";
import { queuePendingAction } from "./pendingChangesService";
import { deleteLocalRecord, readLocalRecords } from "./localPersistence";
import { FIELD_LIMITS, lengthError } from "../../supabase/functions/_shared/inputConstraints.ts";

export interface LudicaCalendarEvent extends Omit<ProgramacionEventoPayload, "status"> {
  id: string;
  assigned_worker_id?: string | null;
  status: "pending" | "confirmed" | "in_progress" | "on_site" | "completed" | "scheduled" | "cancelled";
}

export function bogotaDate(date = new Date()): string {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Bogota", year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(date);
  const get = (type: string) => parts.find(part => part.type === type)?.value;
  return `${get("year")}-${get("month")}-${get("day")}`;
}
export function bogotaTime(iso: string): string {
  return new Intl.DateTimeFormat("en-GB", { timeZone: "America/Bogota", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(new Date(iso));
}
export function calendarTimestamp(date: string, time: string): string {
  return `${date}T${time}:00-05:00`;
}
export function validateCalendarEvent(event: LudicaCalendarEvent, existing: LudicaCalendarEvent[]): void {
  const limitError = lengthError(event.title, FIELD_LIMITS.title, "Actividad") || lengthError(event.company_name_snapshot, FIELD_LIMITS.company, "Empresa") || lengthError(event.location_address, 255, "Dirección") || lengthError(event.description || "", FIELD_LIMITS.notes, "Indicaciones");
  if (limitError) throw new Error(limitError);
  if (!event.title.trim() || !event.company_name_snapshot.trim() || !event.location_address.trim()) throw new Error("Completa actividad, empresa y dirección.");
  if (event.status !== "cancelled" && !hasCoordinates(event)) throw new Error("Elige un punto válido en el mapa antes de guardar la actividad.");
  const start = Date.parse(event.start_time), end = Date.parse(event.end_time);
  if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) throw new Error("La hora de fin debe ser posterior al inicio.");
  if (bogotaDate(new Date(start)) < bogotaDate()) throw new Error("No puedes agendar una actividad en una fecha anterior a hoy.");
  if (bogotaDate(new Date(start)) !== bogotaDate(new Date(end))) throw new Error("Programa el inicio y el fin en la misma fecha.");
  if ((!event.assigned_worker_id && !event.facilitador_id) || event.status === "cancelled") return;
  const workers = new Set([event.assigned_worker_id, ...(event.co_workers || [])].filter(Boolean));
  const conflict = existing.find(row => row.id !== event.id && row.status !== "cancelled" &&
    ((event.facilitador_id && row.facilitador_id === event.facilitador_id) || [row.assigned_worker_id, ...(row.co_workers || [])].some(id => id && workers.has(id))) &&
    start < Date.parse(row.end_time) && end > Date.parse(row.start_time));
  if (conflict) throw new Error(`El facilitador ya tiene una actividad en ese horario: ${conflict.title}.`);
}
/** Assign columns to entire overlap groups, including transitive overlaps. */
export function layoutDayEvents(events: LudicaCalendarEvent[], day: string) {
  const startOfDay = Date.parse(calendarTimestamp(day, "00:00"));
  const rows = events.filter(event => Date.parse(event.start_time) < startOfDay + 86400000 && Date.parse(event.end_time) > startOfDay)
    .map(event => ({ event, start: Math.max(0, (Date.parse(event.start_time) - startOfDay) / 60000), end: Math.min(1440, (Date.parse(event.end_time) - startOfDay) / 60000), column: 0, columns: 1 }))
    .sort((a, b) => a.start - b.start || b.end - a.end || a.event.id.localeCompare(b.event.id));
  let group: typeof rows = [], groupEnd = -1;
  const finishGroup = () => { const count = Math.max(1, ...group.map(row => row.column + 1)); group.forEach(row => { row.columns = count; }); };
  for (const row of rows) {
    if (row.start >= groupEnd) { finishGroup(); group = []; groupEnd = -1; }
    const taken = new Set(group.filter(other => other.end > row.start).map(other => other.column));
    while (taken.has(row.column)) row.column++;
    group.push(row); groupEnd = Math.max(groupEnd, row.end);
  }
  finishGroup();
  return rows;
}
export const ALL_CALENDAR_CATEGORIES = [
  "ludica_arl",
  "pausa_activa",
  "capacitacion",
  "inspeccion",
  "auditoria",
  "reunion_coordinacion",
  "despacho",
] as const;

export function getActualLocalEvents(): LudicaCalendarEvent[] {
  return getLocalScheduledEvents().filter(row => !isDemoRecord(row) && ALL_CALENDAR_CATEGORIES.includes(row.category as any) && row.id && Number.isFinite(Date.parse(row.start_time)) && Number.isFinite(Date.parse(row.end_time))) as LudicaCalendarEvent[];
}
export async function loadLudicaCalendar(): Promise<{ events: LudicaCalendarEvent[]; source: "local" | "cloud"; error?: string }> {
  const assertAccount = captureAccountGuard();
  const local = getActualLocalEvents();
  if (!isLiveSupabaseConfigured() || !await hasCloudSession()) return { events: local, source: "local" };
  try {
    assertAccount();
    const client = getSupabaseClient();
    if (!client) return { events: local, source: "local" };
    const { data, error } = await client.from("calendar_events").select("*").in("category", ALL_CALENDAR_CATEGORIES as unknown as string[]).order("start_time");
    assertAccount();
    if (error) throw error;
    const events = (data ?? []).filter(row => !isDemoRecord(row)) as LudicaCalendarEvent[];
    for (const event of events) {
      const previous = local.find(row => row.id === event.id);
      const point = normalizeMapLocation(event.activity_location);
      if (point && previous && event.consecutivo_siggy && event.status !== "cancelled" && JSON.stringify(normalizeMapLocation(previous.activity_location)) !== JSON.stringify(point)) {
        syncQuoteLocationFromCalendar(event.consecutivo_siggy, point);
      }
    }
    // A remote deletion must disappear here too. Retain only changes actually waiting for upload.
    const pending = await readLocalRecords<{ type: string; payload?: { event?: LudicaCalendarEvent } }>("action:");
    assertAccount();
    const pendingEvents = pending.filter(action => action.type === "calendar" && action.payload?.event).map(action => action.payload!.event!);
    const knownCloudIds = new Set<string>(JSON.parse(localStorage.getItem("siggy_calendar_cloud_ids") || "[]"));
    // Preserve older, unsent browser drafts until their owner reviews/saves them.
    const unknownLocal = local.filter(row => !knownCloudIds.has(row.id) && !events.some(remote => remote.id === row.id) && !pendingEvents.some(pending => pending.id === row.id));
    const merged = [...events.filter(row => !pendingEvents.some(pending => pending.id === row.id)), ...pendingEvents, ...unknownLocal];
    events.forEach(row => knownCloudIds.add(row.id));
    localStorage.setItem("siggy_calendar_cloud_ids", JSON.stringify([...knownCloudIds]));
    const otherCategories = getLocalScheduledEvents().filter(row => !ALL_CALENDAR_CATEGORIES.includes(row.category as any));
    localStorage.setItem("siggy_scheduled_calendar_events", JSON.stringify([...merged, ...otherCategories]));
    const hasLocalOnly = pendingEvents.length > 0 || unknownLocal.length > 0;
    return { events: merged, source: hasLocalOnly ? "local" : "cloud", ...(hasLocalOnly ? { error: "Hay actividades guardadas solo en este navegador. Ábrelas y guarda para enviarlas a Supabase." } : {}) };
  } catch {
    assertAccount();
    return { events: local, source: "local", error: "No se pudo consultar Supabase. Se muestran solo los registros guardados en este navegador." };
  }
}
export async function saveLudicaCalendarEvent(event: LudicaCalendarEvent, existing: LudicaCalendarEvent[], actor: string, reason: string, requestQuote?: string): Promise<"local" | "cloud"> {
  const assertAccount = captureAccountGuard();
  validateCalendarEvent(event, [...existing, ...getLocalScheduledEvents() as LudicaCalendarEvent[]]);
  const previous = existing.find(row => row.id === event.id);
  let source: "local" | "cloud" = "local";
  if (isLiveSupabaseConfigured() && await hasCloudSession()) {
    assertAccount();
    const client = getSupabaseClient();
    if (!client) throw new Error("La conexión con Supabase no está disponible.");
    if ((event.assigned_worker_id || event.facilitador_id) && event.status !== "cancelled") {
      const { data, error } = await client.from("calendar_events").select("*")
        .neq("status", "cancelled")
        .lt("start_time", event.end_time).gt("end_time", event.start_time);
      assertAccount();
      if (error) throw new Error("No se pudo comprobar la disponibilidad del facilitador. Intenta actualizar la agenda.");
      validateCalendarEvent(event, (data ?? []) as LudicaCalendarEvent[]);
    }
    const payload = {
      id: event.id,
      title: event.title,
      description: event.description,
      category: event.category,
      company_name_snapshot: event.company_name_snapshot,
      location_name: event.company_name_snapshot,
      assigned_worker_id: event.assigned_worker_id || null,
      facilitador_id: event.facilitador_id || null,
      co_workers: event.co_workers || [],
      assigned_worker_name: event.assigned_worker_name || null,
      start_time: event.start_time,
      end_time: event.end_time,
      activity_location: event.activity_location || null,
      location_address: event.location_address,
      latitude: event.latitude ?? null,
      longitude: event.longitude ?? null,
      status: event.status,
      consecutivo_siggy: event.consecutivo_siggy || null,
      is_locked_by_admin: true,
      change_reason: reason,
      cancellation_reason: event.status === "cancelled" ? reason : undefined,
      updated_by: actor,
      updated_at: new Date().toISOString(),
    };
    let saveError: { message: string } | null = null;
    if (requestQuote) {
      const res = await client.rpc("schedule_ludica_activity", { p_event: payload, p_quote_code: requestQuote });
      saveError = res.error;
      if (saveError && (saveError.message?.includes("ya fue agendada") || saveError.message?.includes("no está disponible"))) {
        const directRes = await client.from("calendar_events").upsert(payload);
        saveError = directRes.error;
      }
    } else {
      const directRes = await client.from("calendar_events").upsert(payload);
      saveError = directRes.error;
    }
    assertAccount();
    if (saveError) throw new Error(`No se guardó la actividad en Supabase: ${saveError.message}`);
    source = "cloud";
  }
  const actionKey = `action:calendar:${event.id}`;
  if (source === "local") {
    await queuePendingAction({ key: actionKey, type: "calendar", actor, payload: { event, requestQuote, requestCard: getLocalBacklogOrders().find(row => row.consecutivo_siggy === requestQuote) } });
  } else {
    await deleteLocalRecord(actionKey);
  }
  assertAccount();
  saveLocalScheduledEvent(event as ProgramacionEventoPayload);
  if (event.status !== "cancelled" && event.consecutivo_siggy && event.activity_location) syncQuoteLocationFromCalendar(event.consecutivo_siggy, event.activity_location);
  if (requestQuote) removeLocalBacklogOrder(`backlog-${requestQuote}`);
  saveLocalMovementLog({
    id: crypto.randomUUID(), event_id: event.id, event_title: event.title, company: event.company_name_snapshot,
    action_type: event.status === "cancelled" ? "DESAGENDADO" : previous ? "REPROGRAMADO" : "AGENDADO", facilitator_id: event.facilitador_id ?? undefined,
    facilitator_name: event.assigned_worker_name, rescheduled_by: actor, reason,
    previous_date: previous ? bogotaDate(new Date(previous.start_time)) : undefined,
    previous_start_time: previous ? bogotaTime(previous.start_time) : undefined,
    previous_end_time: previous ? bogotaTime(previous.end_time) : undefined,
    new_date: bogotaDate(new Date(event.start_time)), new_start_time: bogotaTime(event.start_time), new_end_time: bogotaTime(event.end_time),
    created_at: new Date().toISOString(),
  });
  return source;
}

export async function deleteLudicaCalendarEvent(id: string, actor: string): Promise<"local" | "cloud"> {
  const assertAccount = captureAccountGuard();
  let source: "local" | "cloud" = "local";
  if (isLiveSupabaseConfigured() && await hasCloudSession()) {
    assertAccount();
    const client = getSupabaseClient();
    if (!client) throw new Error("La conexión con Supabase no está disponible.");
    const { error } = await client.from("calendar_events").delete().eq("id", id);
    assertAccount();
    if (error) throw new Error(`No se pudo eliminar la actividad de Supabase: ${error.message}`);
    source = "cloud";
  }
  removeLocalScheduledEvent(id);
  const actionKey = `action:calendar:${id}`;
  await deleteLocalRecord(actionKey);
  saveLocalMovementLog({
    id: crypto.randomUUID(),
    event_id: id,
    event_title: "Actividad eliminada",
    company: "Operaciones",
    action_type: "DESAGENDADO",
    rescheduled_by: actor,
    reason: "Eliminada permanentemente del calendario",
    created_at: new Date().toISOString(),
  });
  return source;
}
