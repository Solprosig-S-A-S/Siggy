import { captureAccountGuard } from "../lib/accountStorage";
import {
  getSupabaseClient,
  isLiveSupabaseConfigured,
  hasCloudSession,
} from "../lib/supabase";
import { isDemoRecord } from "../lib/demoDataCleanup";
import {
  BacklogOrderCard,
  buildQuoteSchedulingRequest,
  getLocalBacklogOrders,
  getLocalScheduledEvents,
  QuoteSchedulingInput,
  removeLocalBacklogOrder,
  saveLocalBacklogOrder,
} from "./calendarBridgeService";

export async function enqueueSchedulingRequest(input: QuoteSchedulingInput) {
  const assertAccount = captureAccountGuard();
  const card = buildQuoteSchedulingRequest(input);
  if (
    getLocalScheduledEvents().some(
      (row) =>
        row.consecutivo_siggy === card.consecutivo_siggy &&
        row.status !== "cancelled",
    )
  )
    throw new Error(
      "La propuesta ya tiene una actividad agendada. Edítala desde el calendario.",
    );
  let source: "local" | "cloud" = "local";
  if (isLiveSupabaseConfigured() && (await hasCloudSession())) {
    assertAccount();
    const client = getSupabaseClient();
    if (!client) throw new Error("No hay conexión con Supabase.");
    const { data: existing, error: readError } = await client
      .from("activity_scheduling_requests")
      .select("state")
      .eq("quote_code", card.consecutivo_siggy)
      .maybeSingle();
    assertAccount();
    if (readError)
      throw new Error(
        "No se pudo consultar la bandeja compartida. Comprueba la conexión y las migraciones de agenda.",
      );
    if (existing?.state === "scheduled")
      throw new Error(
        "La propuesta ya tiene una actividad agendada. Edítala desde el calendario.",
      );
    const { error } = await client
      .from("activity_scheduling_requests")
      .upsert(
        { quote_code: card.consecutivo_siggy, payload: card, state: "pending" },
        { onConflict: "quote_code" },
      );
    assertAccount();
    if (error)
      throw new Error(
        `No se guardó la solicitud en Supabase: ${error.message}`,
      );
    source = "cloud";
  }
  saveLocalBacklogOrder(card);
  return { card, source };
}

export async function loadSchedulingRequests(): Promise<{
  orders: BacklogOrderCard[];
  error?: string;
}> {
  const assertAccount = captureAccountGuard();
  const local = getLocalBacklogOrders();
  if (!isLiveSupabaseConfigured() || !(await hasCloudSession()))
    return { orders: local };
  try {
    assertAccount();
    const client = getSupabaseClient();
    if (!client) throw new Error("Sin conexión");
    const rows: Array<{
      quote_code: string;
      payload: BacklogOrderCard;
      state: string;
    }> = [];
    for (let offset = 0; ; offset += 500) {
      const { data, error } = await client
        .from("activity_scheduling_requests")
        .select("quote_code, payload, state")
        .order("id")
        .range(offset, offset + 499);
      assertAccount();
      if (error) throw error;
      rows.push(...(data ?? []));
      if (!data || data.length < 500) break;
    }
    const completed = new Set(
      rows
        .filter((row) => row.state === "scheduled")
        .map((row) => row.quote_code),
    );
    local
      .filter((row) => completed.has(row.consecutivo_siggy))
      .forEach((row) => removeLocalBacklogOrder(row.id));
    const pending = rows
      .filter(
        (row) =>
          row.state === "pending" && row.payload && !isDemoRecord(row.payload),
      )
      .map((row) => row.payload as BacklogOrderCard);
    pending.forEach(saveLocalBacklogOrder);
    return {
      orders: [
        ...pending,
        ...getLocalBacklogOrders().filter(
          (row) =>
            !pending.some(
              (remote) => remote.consecutivo_siggy === row.consecutivo_siggy,
            ),
        ),
      ],
    };
  } catch {
    assertAccount();
    return {
      orders: local,
      error:
        "No se pudo consultar la bandeja compartida. Se conservan las solicitudes de este navegador.",
    };
  }
}
