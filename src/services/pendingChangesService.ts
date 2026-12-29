import { appStorage as localStorage, captureAccountGuard } from "../lib/accountStorage";
import { getLocalBacklogOrders, removeLocalBacklogOrder } from "./calendarBridgeService";
import {
  deleteLocalRecord,
  isLocalFileUrl,
  readLocalRecords,
  writeLocalRecord,
} from "./localPersistence";
import { resolveStoredFileUrl, retryPendingFiles } from "./fileUploadService";
import { listPendingQuotes } from "./quoteDraftService";
import { getSupabaseClient } from "../lib/supabase";

export interface PendingAction {
  key: string;
  type: "pila" | "evidence" | "calendar";
  payload: any;
  actor?: string;
  pilaAction?: "presentar"|"aprobar"|"bloquear";
}
export async function queuePendingAction(action: PendingAction) {
  const assertAccount = captureAccountGuard();
  await writeLocalRecord(action.key, action);
  assertAccount();
  window.dispatchEvent(new Event("siggy_pending_files_updated"));
}

let synchronizationInProgress = false;

export async function synchronizePendingChanges(): Promise<string> {
  if (synchronizationInProgress) throw new Error("Ya hay una sincronización en curso.");
  if (!navigator.onLine) throw new Error("Restablece la conexión para sincronizar los cambios pendientes.");
  synchronizationInProgress = true;
  try {
    return await synchronizeAccountChanges();
  } finally {
    synchronizationInProgress = false;
    window.dispatchEvent(new Event("siggy_pending_files_updated"));
  }
}

async function synchronizeAccountChanges(): Promise<string> {
  const assertAccount = captureAccountGuard();
  const client = getSupabaseClient();
  if (!client) throw new Error("Configura Supabase antes de sincronizar.");
  const { data } = await client.auth.getSession();
  assertAccount();
  if (!data?.session)
    throw new Error(
      "La sincronización compartida requiere una sesión válida de Supabase. Tus borradores y archivos siguen guardados en este navegador.",
    );
  const files = await retryPendingFiles();
  assertAccount();
  const errors = [...files.errors];
  const { SupabaseEnterpriseRepository: repository } = await import(
    "./supabaseRepository"
  );
  assertAccount();
  let records = 0;
  const quoteCodes = listPendingQuotes().map(quote => quote.codigo_consecutivo);
  for (const code of quoteCodes) {
    assertAccount();
    const quote = listPendingQuotes().find(row => row.codigo_consecutivo === code);
    if (!quote) continue;
    try {
      const saved = await repository.saveCurrentQuote(quote);
      assertAccount();
      if (!saved.savedInCloud) throw new Error("Supabase no confirmó la propuesta " + code + ".");
      records++;
    } catch (error) {
      assertAccount();
      errors.push(
        error instanceof Error
          ? error.message
          : "No se pudo sincronizar una propuesta.",
      );
    }
  }
  assertAccount();
  for (const card of getLocalBacklogOrders()) {
    try {
      const { data, error } = await client
        .from("activity_scheduling_requests")
        .select("state")
        .eq("quote_code", card.consecutivo_siggy)
        .maybeSingle();
      assertAccount();
      if (error)
        throw new Error(
          "No se pudo consultar la bandeja compartida. Comprueba las migraciones de agenda.",
        );
      if (!data) {
        const { error } = await client
          .from("activity_scheduling_requests")
          .insert({
            quote_code: card.consecutivo_siggy,
            payload: card,
            state: "pending",
          });
        assertAccount();
        if (error)
          throw new Error(
            `No se pudo sincronizar la solicitud ${card.consecutivo_siggy}.`,
          );
        records++;
      }
      removeLocalBacklogOrder(card.id);
    } catch (error) {
      assertAccount();
      errors.push(
        error instanceof Error
          ? error.message
          : "Solicitud de agenda pendiente de sincronizar.",
      );
    }
  }
  for (const action of await readLocalRecords<PendingAction>("action:")) {
    assertAccount();
    try {
      if (action.type === "pila") {
        if(!action.pilaAction && action.actor!=="facilitador_externo" && !action.payload.verificado_por_operaciones)
          throw new Error("Revisa la acción anterior de seguridad social en Operaciones antes de volver a guardarla.");
        const person = {
          ...action.payload,
          soporte_pago_url: await resolveStoredFileUrl(
            action.payload.soporte_pago_url,
          ),
        };
        assertAccount();
        if (isLocalFileUrl(person.soporte_pago_url))
          throw new Error("El soporte de seguridad social todavía está pendiente de subida.");
        const storedPeople: any[] = JSON.parse(
          localStorage.getItem("siggy_v45_facilitadores_pila") || "[]",
        );
        const people = storedPeople.some((row: any) => row.id === person.id)
          ? storedPeople.map((row: any) => (row.id === person.id ? person : row))
          : [...storedPeople, person];
        const result = await repository.saveFacilitadoresPilaState(
          people,
          person,
          action.actor as any,
          undefined,
          action.pilaAction ?? (person.verificado_por_operaciones?"aprobar":"presentar"),
        );
        assertAccount();
        if (!result.syncedToCloud)
          throw new Error(
            result.error || "Supabase no confirmó el registro de seguridad social.",
          );
      } else if (action.type === "evidence") {
        const payload = {
          ...action.payload,
          actaUrl: await resolveStoredFileUrl(action.payload.actaUrl),
          fotoUrl: await resolveStoredFileUrl(action.payload.fotoUrl),
        };
        assertAccount();
        if (isLocalFileUrl(payload.actaUrl) || isLocalFileUrl(payload.fotoUrl))
          throw new Error("Las evidencias todavía están pendientes de subida.");
        const delivered=await repository.registrarEvidenciaCampoFacilitador(payload,action.key);
        if(!delivered.syncedInCloud)throw new Error(delivered.reason||"Supabase no confirmó el registro de evidencias.");
      } else {
        const { event, requestQuote, requestCard } = action.payload;
        if (requestQuote) {
          const { data: existing, error } = await client
            .from("activity_scheduling_requests")
            .select("state,scheduled_event_id")
            .eq("quote_code", requestQuote)
            .maybeSingle();
          assertAccount();
          if (error)
            throw new Error(
              "No se pudo consultar la solicitud compartida de la actividad.",
            );
          if (
            existing?.state === "scheduled" &&
            existing.scheduled_event_id !== event.id
          )
            throw new Error(
              `La propuesta ${requestQuote} ya fue agendada desde otro equipo. Revisa la agenda antes de sincronizar.`,
            );
          if (!existing && requestCard) {
            const { error } = await client
              .from("activity_scheduling_requests")
              .insert({
                quote_code: requestQuote,
                payload: requestCard,
                state: "pending",
              });
            assertAccount();
            if (error)
              throw new Error(
                "No se pudo conservar la solicitud de agenda en Supabase.",
              );
          }
          const { saveLudicaCalendarEvent } = await import(
            "./ludicaCalendarService"
          );
          assertAccount();
          const saved = await saveLudicaCalendarEvent(
            event,
            [],
            action.actor || "Sincronización",
            "Actividad conservada previamente en este navegador",
            existing?.state === "scheduled" ? undefined : requestQuote,
          );
          if (saved.source !== "cloud")
            throw new Error(
              "La agenda sigue pendiente de confirmación del servidor.",
            );
          assertAccount();
        } else {
          const { saveLudicaCalendarEvent } = await import(
            "./ludicaCalendarService"
          );
          assertAccount();
          const saved = await saveLudicaCalendarEvent(
            event,
            [],
            action.actor || "Sincronización",
            "Actividad conservada previamente en este navegador",
          );
          if (saved.source !== "cloud")
            throw new Error(
              "La agenda sigue pendiente de confirmación del servidor.",
            );
          assertAccount();
        }
      }
      await deleteLocalRecord(action.key);
      assertAccount();
      records++;
    } catch (error) {
      assertAccount();
      errors.push(
        error instanceof Error
          ? error.message
          : "No se pudo sincronizar un registro.",
      );
    }
  }
  assertAccount();
  window.dispatchEvent(new Event("siggy_files_synced"));
  if (errors.length)
    return `${files.uploaded} archivo(s) y ${records} registro(s) sincronizados. Pendientes: ${errors.join(" ")}`;
  return `${files.uploaded} archivo(s) y ${records} registro(s) sincronizados con Supabase.`;
}
