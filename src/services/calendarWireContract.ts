import { normalizeMapLocation } from "../../supabase/functions/_shared/location.ts";
import type { ProgramacionEventoPayload } from "./calendarBridgeService";

// Fields shared by the web calendar and the native model. Do not replace a
// complete row with the handful of values exposed by one platform's editor.
export function calendarWirePayload(
  event: ProgramacionEventoPayload,
  actor: string,
  reason: string,
) {
  const point =
    normalizeMapLocation(event.activity_location) ||
    normalizeMapLocation({
      latitude: event.latitude,
      longitude: event.longitude,
      label: event.location_address,
      source: "map",
    });
  return {
    id: event.id,
    title: event.title,
    description: event.description,
    category: event.category,
    activity_type: event.activity_type,
    company_name_snapshot: event.company_name_snapshot,
    location_name: event.location_name || event.company_name_snapshot,
    assigned_worker_id: event.assigned_worker_id || null,
    facilitador_id: event.facilitador_id || null,
    assigned_worker_name: event.assigned_worker_name || null,
    co_workers: event.co_workers || [],
    start_time: event.start_time,
    end_time: event.end_time,
    location_address: event.location_address,
    activity_location: point,
    latitude: point?.latitude ?? null,
    longitude: point?.longitude ?? null,
    status: event.status || "pending",
    consecutivo_siggy: event.consecutivo_siggy || null,
    // Undefined means an older client did not supply this field. Supabase omits
    // it on UPDATE instead of clearing a value saved by the other platform.
    client_id: event.client_id,
    arl_name: event.arl_name,
    cotizacion_id: event.cotizacion_id,
    location_notes: event.location_notes,
    is_recurring: event.is_recurring,
    recurrence_rule: event.recurrence_rule,
    series_id: event.series_id,
    technical_workspace_id: event.technical_workspace_id,
    technical_activity_id: event.technical_activity_id,
    technical_assignment_id: event.technical_assignment_id,
    is_locked_by_admin: event.is_locked_by_admin ?? true,
    cancellation_reason:
      event.status === "cancelled" ? reason : event.cancellation_reason,
    change_reason: reason,
    updated_by: actor,
  };
}

export function sameCalendarIntent(
  actual: Record<string, unknown>,
  expected: Record<string, unknown>,
): boolean {
  const ignored = new Set([
    "updated_at",
    "created_at",
    "created_by",
    "updated_by",
    "change_reason",
    "assigned_worker_name",
    "activity_location",
  ]);
  return Object.entries(expected).every(([key, value]) => {
    if (value === undefined || ignored.has(key)) return true;
    if (key === "start_time" || key === "end_time")
      return Date.parse(String(value)) === Date.parse(String(actual[key]));
    if (key === "co_workers")
      return (
        JSON.stringify([...(value as string[])].sort()) ===
        JSON.stringify([...((actual[key] as string[]) || [])].sort())
      );
    return (actual[key] ?? null) === value;
  });
}
