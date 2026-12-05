import { useEffect, useRef, useState } from "react";
import { getSupabaseClient } from "../lib/supabase";
import { errorMessage } from "../lib/errors";
import {
  getActualLocalEvents,
  loadLudicaCalendar,
  type LudicaCalendarEvent,
} from "../services/ludicaCalendarService";

export function useCalendarSync(
  identityId: string,
  onWarning?: (message: string) => void,
) {
  const [scheduledActivities, setScheduledActivities] = useState<LudicaCalendarEvent[]>(
    getActualLocalEvents,
  );
  const warningRef = useRef(onWarning);
  warningRef.current = onWarning;

  useEffect(() => {
    let stopped = false;
    let timer: ReturnType<typeof setTimeout>;
    const update = () => {
      if (!stopped) setScheduledActivities(getActualLocalEvents());
    };
    const refresh = () => {
      void loadLudicaCalendar()
        .then((result) => {
          if (!stopped) setScheduledActivities(result.events);
        })
        .catch((error) => {
          if (!stopped) {
            warningRef.current?.(errorMessage(error, "No se pudo consultar la agenda."));
          }
        });
    };
    refresh();
    window.addEventListener("siggy_technical_updated", refresh);
    window.addEventListener("online", refresh);
    window.addEventListener("siggy_calendar_updated", update);
    window.addEventListener("storage", update);
    window.addEventListener("siggy_connection_updated", refresh);
    const client = getSupabaseClient();
    const channel = client
      ?.channel(`siggy-app-calendar-${crypto.randomUUID()}`)
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "calendar_events" },
        () => {
          clearTimeout(timer);
          timer = setTimeout(() => {
            if (!stopped) refresh();
          }, 300);
        },
      )
      .subscribe();
    return () => {
      stopped = true;
      clearTimeout(timer);
      if (channel) void client?.removeChannel(channel);
      window.removeEventListener("siggy_technical_updated", refresh);
      window.removeEventListener("online", refresh);
      window.removeEventListener("siggy_calendar_updated", update);
      window.removeEventListener("storage", update);
      window.removeEventListener("siggy_connection_updated", refresh);
    };
  }, [identityId]);

  return { scheduledActivities, setScheduledActivities };
}
