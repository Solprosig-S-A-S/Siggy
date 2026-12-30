import {
  calendarWirePayload,
  sameCalendarIntent,
} from "./calendarWireContract";
import {
  hasCoordinates,
  normalizeMapLocation,
} from "../../supabase/functions/_shared/location.ts";
import { syncQuoteLocationFromCalendar } from "./quoteDraftService";
import { captureAccountGuard } from "../lib/accountStorage";
import { appStorage as localStorage } from "../lib/accountStorage";
import {
  getSupabaseClient,
  isLiveSupabaseConfigured,
  hasCloudSession,
} from "../lib/supabase";
import { isDemoRecord } from "../lib/demoDataCleanup";
import {
  getLocalScheduledEvents,
  removeLocalScheduledEvent,
  removeLocalBacklogOrder,
  saveLocalScheduledEvent,
  saveLocalMovementLog,
  ProgramacionEventoPayload,
} from "./calendarBridgeService";
import { getLocalBacklogOrders } from "./calendarBridgeService";
import { queuePendingAction } from "./pendingChangesService";
import { deleteLocalRecord, readLocalRecords } from "./localPersistence";
import {
  FIELD_LIMITS,
  lengthError,
} from "../../supabase/functions/_shared/inputConstraints.ts";

export interface LudicaCalendarEvent
  extends Omit<ProgramacionEventoPayload, "status"> {
  id: string;
  ludic_order_details?: {
    required_files?:string;
    intake_id?: string|null;
    source: "arl" | "direct";
    reference: string;
    budget: number | null;
    transport: number | null;
    deliverable: string;
  } | null;
  assigned_worker_id?: string | null;
  status:
    | "pending"
    | "confirmed"
    | "in_progress"
    | "on_site"
    | "completed"
    | "scheduled"
    | "cancelled";
}

export function bogotaDate(date = new Date()): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Bogota",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);
  const get = (type: string) => parts.find((part) => part.type === type)?.value;
  return `${get("year")}-${get("month")}-${get("day")}`;
}
export function bogotaTime(iso: string): string {
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: "America/Bogota",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).format(new Date(iso));
}
export function calendarTimestamp(date: string, time: string): string {
  return `${date}T${time}:00-05:00`;
}
export function calendarDays(focus: string, view: "week" | "month"): string[] {
  const date = new Date(
    `${view === "month" ? focus.slice(0, 7) + "-01" : focus}T12:00:00-05:00`,
  );
  const offset = (date.getUTCDay() + 6) % 7;
  date.setUTCDate(date.getUTCDate() - offset);
  const count =
    view === "week"
      ? 7
      : Math.ceil(
          (offset +
            new Date(
              Number(focus.slice(0, 4)),
              Number(focus.slice(5, 7)),
              0,
            ).getDate()) /
            7,
        ) * 7;
  return Array.from({ length: count }, (_, index) => {
    const next = new Date(date);
    next.setUTCDate(next.getUTCDate() + index);
    return bogotaDate(next);
  });
}
export function validateCalendarEvent(
  event: LudicaCalendarEvent,
  existing: LudicaCalendarEvent[],
): void {
  const limitError =
    lengthError(event.title, FIELD_LIMITS.title, "Actividad") ||
    lengthError(event.company_name_snapshot, FIELD_LIMITS.company, "Empresa") ||
    lengthError(event.location_address, 255, "Dirección") ||
    lengthError(event.description || "", FIELD_LIMITS.notes, "Indicaciones");
  if (limitError) throw new Error(limitError);
  if (
    !event.title.trim() ||
    !event.company_name_snapshot.trim() ||
    !event.location_address.trim()
  )
    throw new Error("Completa actividad, empresa y dirección.");
  if (event.status !== "cancelled" && !hasCoordinates(event))
    throw new Error(
      "Elige un punto válido en el mapa antes de guardar la actividad.",
    );
  const start = Date.parse(event.start_time),
    end = Date.parse(event.end_time);
  if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start)
    throw new Error("La hora de fin debe ser posterior al inicio.");
  if (event.status === "completed" && start > Date.now())
    throw new Error("Espera a la hora de inicio para completar la visita.");
  const previous = existing.find((row) => row.id === event.id);
  if (
    bogotaDate(new Date(start)) < bogotaDate() &&
    (!previous ||
      Date.parse(previous.start_time) !== start ||
      Date.parse(previous.end_time) !== end)
  )
    throw new Error(
      "No puedes agendar una actividad en una fecha anterior a hoy.",
    );
  if (bogotaDate(new Date(start)) !== bogotaDate(new Date(end)))
    throw new Error("Programa el inicio y el fin en la misma fecha.");
  if (
    (!event.assigned_worker_id &&
      !event.facilitador_id &&
      !event.co_workers?.length) ||
    event.status === "cancelled"
  )
    return;
  const workers = new Set(
    [event.assigned_worker_id, ...(event.co_workers || [])].filter(Boolean),
  );
  const conflict = existing.find(
    (row) =>
      row.id !== event.id &&
      row.status !== "cancelled" &&
      ((event.facilitador_id && row.facilitador_id === event.facilitador_id) ||
        [row.assigned_worker_id, ...(row.co_workers || [])].some(
          (id) => id && workers.has(id),
        )) &&
      start < Date.parse(row.end_time) &&
      end > Date.parse(row.start_time),
  );
  if (conflict)
    throw new Error(
      `El facilitador ya tiene una actividad en ese horario: ${conflict.title}.`,
    );
}
/** Assign columns to entire overlap groups, including transitive overlaps. */
export function layoutDayEvents<T extends Pick<LudicaCalendarEvent,"id"|"start_time"|"end_time">>(events: T[], day: string) {
  const startOfDay = Date.parse(calendarTimestamp(day, "00:00"));
  const rows = events
    .filter(
      (event) =>
        Date.parse(event.start_time) < startOfDay + 86400000 &&
        Date.parse(event.end_time) > startOfDay,
    )
    .map((event) => ({
      event,
      start: Math.max(0, (Date.parse(event.start_time) - startOfDay) / 60000),
      end: Math.min(1440, (Date.parse(event.end_time) - startOfDay) / 60000),
      column: 0,
      columns: 1,
    }))
    .sort(
      (a, b) =>
        a.start - b.start ||
        b.end - a.end ||
        a.event.id.localeCompare(b.event.id),
    );
  let group: typeof rows = [],
    groupEnd = -1;
  const finishGroup = () => {
    const count = Math.max(1, ...group.map((row) => row.column + 1));
    group.forEach((row) => {
      row.columns = count;
    });
  };
  for (const row of rows) {
    if (row.start >= groupEnd) {
      finishGroup();
      group = [];
      groupEnd = -1;
    }
    const taken = new Set(
      group
        .filter((other) => other.end > row.start)
        .map((other) => other.column),
    );
    while (taken.has(row.column)) row.column++;
    group.push(row);
    groupEnd = Math.max(groupEnd, row.end);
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

const CLOUD_IDS_KEY = "siggy_calendar_cloud_ids";
let mutationRevision = 0;
let loadRevision = 0;
const knownCloudIds = () =>
  new Set<string>(JSON.parse(localStorage.getItem(CLOUD_IDS_KEY) || "[]"));
function rememberCloudId(id: string) {
  const ids = knownCloudIds();
  ids.add(id);
  localStorage.setItem(CLOUD_IDS_KEY, JSON.stringify([...ids]));
}
export interface CalendarSaveResult {
  source: "local" | "cloud";
  event: LudicaCalendarEvent;
  warning?: string;
}
export function getActualLocalEvents(): LudicaCalendarEvent[] {
  return getLocalScheduledEvents().filter(
    (row) =>
      !isDemoRecord(row) &&
      ALL_CALENDAR_CATEGORIES.includes(row.category as any) &&
      row.id &&
      Number.isFinite(Date.parse(row.start_time)) &&
      Number.isFinite(Date.parse(row.end_time)),
  ) as LudicaCalendarEvent[];
}
export async function loadLudicaCalendar(): Promise<{
  events: LudicaCalendarEvent[];
  source: "local" | "cloud";
  error?: string;
}> {
  const assertAccount = captureAccountGuard(),
    request = ++loadRevision;
  if (!isLiveSupabaseConfigured())
    return { events: getActualLocalEvents(), source: "local" };
  if (!(await hasCloudSession())) {
    assertAccount();
    return {
      events: getActualLocalEvents(),
      source: "local",
      error:
        "Inicia sesión para consultar los cambios compartidos con Flutter.",
    };
  }
  try {
    const client = getSupabaseClient();
    if (!client) throw new Error("No hay conexión configurada.");
    for (let attempt = 0; attempt < 3; attempt++) {
      const revision = mutationRevision,
        events: LudicaCalendarEvent[] = [];
      for (let offset = 0; ; offset += 500) {
        const { data, error } = await client
          .from("calendar_events")
          .select("*,ludic_order_details(source,reference,budget,transport,deliverable,intake_id,required_files)")
          .in("category", [...ALL_CALENDAR_CATEGORIES])
          .order("start_time")
          .order("id")
          .range(offset, offset + 499);
        assertAccount();
        if (error) throw new Error(error.message);
        events.push(
          ...((data ?? []).filter(
            (row) => !isDemoRecord(row),
          ) as LudicaCalendarEvent[]),
        );
        if (!data || data.length < 500) break;
      }
      const pending = await readLocalRecords<{
        type: string;
        payload?: { event?: LudicaCalendarEvent };
      }>("action:");
      assertAccount();
      if (request !== loadRevision)
        return { events: getActualLocalEvents(), source: "local" };
      if (revision !== mutationRevision) continue;
      const local = getActualLocalEvents();
      const pendingEvents = pending
        .filter((action) => action.type === "calendar" && action.payload?.event)
        .map((action) => action.payload!.event!);
      const ids = knownCloudIds();
      const unknownLocal = local.filter(
        (row) =>
          !ids.has(row.id) &&
          !events.some((remote) => remote.id === row.id) &&
          !pendingEvents.some((draft) => draft.id === row.id),
      );
      const merged = [
        ...events.filter(
          (row) => !pendingEvents.some((draft) => draft.id === row.id),
        ),
        ...pendingEvents,
        ...unknownLocal,
      ];
      for (const event of events) {
        const previous = local.find((row) => row.id === event.id),
          point = normalizeMapLocation(event.activity_location);
        if (
          point &&
          event.consecutivo_siggy &&
          event.status !== "cancelled" &&
          JSON.stringify(normalizeMapLocation(previous?.activity_location)) !==
            JSON.stringify(point)
        )
          syncQuoteLocationFromCalendar(event.consecutivo_siggy, point);
        ids.add(event.id);
      }
      let cacheWarning: string | undefined;
      try {
        localStorage.setItem(CLOUD_IDS_KEY, JSON.stringify([...ids]));
        const other = getLocalScheduledEvents().filter(
          (row) => !ALL_CALENDAR_CATEGORIES.includes(row.category as any),
        );
        localStorage.setItem(
          "siggy_scheduled_calendar_events",
          JSON.stringify([...merged, ...other]),
        );
      } catch {
        cacheWarning =
          "Agenda compartida consultada; no se pudo actualizar la copia del navegador.";
      }
      const localOnly = pendingEvents.length > 0 || unknownLocal.length > 0;
      return {
        events: merged,
        source: localOnly ? "local" : "cloud",
        error: localOnly
          ? "Hay borradores de agenda en este navegador. Sus cambios se revisarán contra la versión compartida antes de sincronizarlos."
          : cacheWarning,
      };
    }
    throw new Error(
      "La agenda sigue cambiando. Actualiza para consultar su versión más reciente.",
    );
  } catch (error) {
    assertAccount();
    return {
      events: getActualLocalEvents(),
      source: "local",
      error: `No se pudo consultar la agenda compartida. Se muestra la copia del navegador. ${error instanceof Error ? error.message : "Comprueba la conexión y los permisos."}`,
    };
  }
}
export async function saveLudicaCalendarEvent(
  event: LudicaCalendarEvent,
  existing: LudicaCalendarEvent[],
  actor: string,
  reason: string,
  requestQuote?: string,
  team: Array<{worker:string;minutes:number;hourly_rate:number;travel_estimate:number;instructions:string}>=[],
): Promise<CalendarSaveResult> {
  const assertAccount = captureAccountGuard();
  const previous = existing.find((row) => row.id === event.id);
  validateCalendarEvent(event, [
    ...existing,
    ...(getLocalScheduledEvents() as LudicaCalendarEvent[]),
  ]);
  const payload = calendarWirePayload(event, actor, reason);
  let saved = event,
    source: "local" | "cloud" = "local";
  if (isLiveSupabaseConfigured()) {
    if (!(await hasCloudSession()))
      throw new Error(
        "Inicia sesión para guardar cambios compartidos con Flutter.",
      );
    assertAccount();
    const client = getSupabaseClient();
    if (!client)
      throw new Error("La conexión con Supabase no está disponible.");
    if (
      event.status !== "cancelled" &&
      (event.assigned_worker_id ||
        event.facilitador_id ||
        event.co_workers?.length)
    ) {
      for (let offset = 0; ; offset += 500) {
        const { data, error } = await client
          .from("calendar_events")
          .select("*")
          .neq("status", "cancelled")
          .lt("start_time", event.end_time)
          .gt("end_time", event.start_time)
          .order("id")
          .range(offset, offset + 499);
        assertAccount();
        if (error)
          throw new Error(
            "No se pudo comprobar la disponibilidad del facilitador. Actualiza la agenda.",
          );
        validateCalendarEvent(event, (data || []) as LudicaCalendarEvent[]);
        if (!data || data.length < 500) break;
      }
    }
    if(team.length&&!previous&&!event.updated_at){
      const {data,error}=await client.rpc("schedule_ludic_team",{
        p_event:payload,p_details:event.ludic_order_details??null,p_quote:requestQuote??null,p_team:team
      });
      assertAccount();
      if(error||data?.id!==event.id)throw Error(error?.message||"No se confirmó la jornada y sus planes.");
      saved=data as LudicaCalendarEvent;
    }else if (event.ludic_order_details && !requestQuote && !event.consecutivo_siggy) {
      const { data, error } = await client.rpc("save_ludic_order", {
        p_event: payload,
        p_details: event.ludic_order_details,
        p_version: event.updated_at ?? null,
      });
      assertAccount();
      if (error || data?.id !== event.id)
        throw new Error(error?.message || "Actualiza la agenda para comprobar la orden.");
      saved = data as LudicaCalendarEvent;
    } else if (requestQuote) {
      const { data, error } = await client.rpc("schedule_calendar_request", {
        p_event: payload,
        p_quote_code: requestQuote,
      });
      assertAccount();
      if (error)
        throw new Error(
          `No se guardó la actividad en Supabase: ${error.message}`,
        );
      if (!data || data.id !== event.id)
        throw new Error(
          "La solicitud fue agendada desde otro equipo. Actualiza la agenda antes de continuar.",
        );
      saved = data as LudicaCalendarEvent;
    } else {
      const updating =
        event.updated_at !== undefined || knownCloudIds().has(event.id);
      if (updating && event.updated_at === undefined)
        throw new Error(
          "Actualiza la actividad antes de editar su versión compartida.",
        );
      const query = updating
        ? client.from("calendar_events").update(payload).eq("id", event.id)
        : client.from("calendar_events").insert(payload);
      const versioned = updating
        ? event.updated_at === null
          ? query.is("updated_at", null)
          : query.eq("updated_at", event.updated_at!)
        : query;
      const { data, error } = await versioned.select("*").single();
      assertAccount();
      if (error || !data) {
        if (!updating && error?.code === "23505") {
          const result = await client
            .from("calendar_events")
            .select("*")
            .eq("id", event.id)
            .single();
          assertAccount();
          const session = await client.auth.getSession();
          assertAccount();
          if (
            !result.error &&
            result.data?.created_by === session.data.session?.user.id &&
            sameCalendarIntent(result.data, payload)
          )
            saved = result.data as LudicaCalendarEvent;
          else
            throw new Error(
              "La actividad ya existe con otros datos. Actualiza antes de continuar.",
            );
        } else
          throw new Error(
            error?.code === "PGRST116"
              ? "La actividad cambió en Flutter u otra ventana, o ya no está disponible. Actualiza antes de guardar; se conserva tu edición."
              : `No se guardó la actividad en Supabase: ${error?.message || "El servidor no confirmó el registro."}`,
          );
      } else saved = data as LudicaCalendarEvent;
    }
    source = "cloud";
  }
  assertAccount();
  mutationRevision++;
  const actionKey = `action:calendar:${event.id}`;
  if (source === "local")
    await queuePendingAction({
      key: actionKey,
      type: "calendar",
      actor,
      payload: {
        event,
        requestQuote,
        requestCard: getLocalBacklogOrders().find(
          (row) => row.consecutivo_siggy === requestQuote,
        ),
      },
    });
  let warning: string | undefined;
  try {
    if (source === "cloud") {
      rememberCloudId(saved.id);
      await deleteLocalRecord(actionKey);
      assertAccount();
    }
    saveLocalScheduledEvent(saved);
    if (requestQuote) removeLocalBacklogOrder(`backlog-${requestQuote}`);
    if (
      saved.status !== "cancelled" &&
      saved.consecutivo_siggy &&
      saved.activity_location
    )
      syncQuoteLocationFromCalendar(
        saved.consecutivo_siggy,
        saved.activity_location,
      );
    saveLocalMovementLog({
      id: crypto.randomUUID(),
      event_id: saved.id,
      event_title: saved.title,
      company: saved.company_name_snapshot,
      action_type: (() => {
        if (!previous) return "AGENDADO";
        const changed = previous.status !== saved.status;
        if (changed && saved.status === "cancelled") return "DESAGENDADO";
        if (Date.parse(previous.start_time) !== Date.parse(saved.start_time) ||
            Date.parse(previous.end_time) !== Date.parse(saved.end_time))
          return "REPROGRAMADO";
        return changed ? "CAMBIO_ESTADO" : "ACTUALIZADO";
      })(),
      facilitator_id: saved.facilitador_id ?? undefined,
      facilitator_name: saved.assigned_worker_name,
      rescheduled_by: actor,
      reason,
      previous_date: previous
        ? bogotaDate(new Date(previous.start_time))
        : undefined,
      previous_start_time: previous
        ? bogotaTime(previous.start_time)
        : undefined,
      previous_end_time: previous ? bogotaTime(previous.end_time) : undefined,
      new_date: bogotaDate(new Date(saved.start_time)),
      new_start_time: bogotaTime(saved.start_time),
      new_end_time: bogotaTime(saved.end_time),
      created_at: new Date().toISOString(),
    });
  } catch (error) {
    assertAccount();
    if (source === "local") throw error;
    warning =
      "El servidor confirmó la actividad; no se pudo completar la copia del navegador. Actualiza para recuperarla.";
  }
  return { source, event: saved, warning };
}
export async function deleteLudicaCalendarEvent(
  id: string,
  _actor: string,
  expectedVersion?: string | null,
): Promise<"local" | "cloud"> {
  const assertAccount = captureAccountGuard();
  const previous = getActualLocalEvents().find((row) => row.id === id);
  const version =
    expectedVersion === undefined ? previous?.updated_at : expectedVersion;
  let source: "local" | "cloud" = "local";
  if (isLiveSupabaseConfigured()) {
    if (!(await hasCloudSession()))
      throw new Error("Inicia sesión para eliminar una actividad compartida.");
    assertAccount();
    const client = getSupabaseClient();
    if (!client)
      throw new Error("La conexión con Supabase no está disponible.");
    if (version === undefined)
      throw new Error(
        "Actualiza la actividad antes de eliminar su versión compartida.",
      );
    const query = client.from("calendar_events").delete().eq("id", id);
    const { error } = await (
      version === null
        ? query.is("updated_at", null)
        : query.eq("updated_at", version)
    )
      .select("id")
      .single();
    assertAccount();
    if (error)
      throw new Error(
        `No se eliminó la actividad. Puede haber cambiado en Flutter u otra ventana. Actualiza la agenda. ${error.message}`,
      );
    source = "cloud";
  } else if (knownCloudIds().has(id))
    throw new Error(
      "La eliminación compartida requiere conexión con Supabase. La actividad se conserva.",
    );
  mutationRevision++;
  try {
    removeLocalScheduledEvent(id);
    await deleteLocalRecord(`action:calendar:${id}`);
    assertAccount();
  } catch (error) {
    assertAccount();
    if (source === "local") throw error;
  }
  return source;
}
