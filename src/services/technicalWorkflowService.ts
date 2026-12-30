import { captureAccountGuard } from "../lib/accountStorage";
import { practiceServices, technicalSimulation } from "../lib/technicalSimulationMode";
import type { QuotationOperatingItem } from "../../supabase/functions/_shared/technicalQuotationSource.ts";
import {
  getRuntimeConfig,
  getSupabaseClient,
  isLiveSupabaseConfigured,
} from "../lib/supabase";
import { resolveStoredFileUrl } from "./fileUploadService";
import { materializeTechnicalDocument } from "./technicalDocumentFiles";
import { isLocalFileUrl } from "./localPersistence";
import { toStorageReference } from "../../supabase/functions/_shared/storageReferences.ts";
import {
  readLocalRecord,
  readLocalRecords,
  writeLocalRecord,
  writeLocalRecordIfRevision,
  replaceLocalRecordIfRevision,
} from "./localPersistence";
import {
  applyTechnicalCommand,
  validateTechnicalWorkspace,
} from "../../supabase/functions/_shared/technicalWorkflow.ts";
import type {
  TechnicalActor,
  TechnicalCommand,
  TechnicalConsultantPaymentProfile,
  TechnicalDirectoryPerson,
  TechnicalEnvelope,
} from "../../supabase/functions/_shared/technicalWorkflow.ts";
import { validateStandaloneObservation } from "../../supabase/functions/_shared/technicalWorkflow.ts";
import type {
  StandaloneTechnicalObservation,
  TechnicalIssue,
} from "../../supabase/functions/_shared/technicalWorkflow.ts";
import type { CotizacionGuardadaRecord } from "../types/enterprise";
import {
  technicalListQuery,
  technicalLocalPage,
  technicalMatches,
} from "../../supabase/functions/_shared/technicalCollections.ts";
import type {
  TechnicalCollection,
  TechnicalListQuery,
  TechnicalPage,
} from "../../supabase/functions/_shared/technicalCollections.ts";
export type {
  TechnicalListQuery,
  TechnicalPage,
} from "../../supabase/functions/_shared/technicalCollections.ts";
import {
  compareTechnicalChanges,
  replayTechnicalChanges,
} from "../../supabase/functions/_shared/technicalConflicts.ts";
export type { TechnicalChangeComparison } from "../../supabase/functions/_shared/technicalConflicts.ts";
export type * from "../../supabase/functions/_shared/technicalWorkflow.ts";
export {
  canManageTechnical,
  canManageTechnicalFinance,
  canReviewTechnical,
  technicalSummary,
  technicalMonthlyBalance,
  technicalMovementOrderId,
  technicalMovementWarning,
  technicalActivityDateRange,
  technicalOrderControl,
  technicalDistributionWarning,
  technicalAssignmentOrder,
  technicalReportTeam,
  weeklyVisits,
  technicalConsultantEconomics,
  technicalAlerts,
  technicalClosureBlockers,
  technicalAllocationHours,
} from "../../supabase/functions/_shared/technicalWorkflow.ts";
const PREFIX = "technical-workspace:";
export async function loadLocalTechnicalQuoteIds(): Promise<Set<string>> {
  const records = await readLocalRecords<TechnicalEnvelope>(PREFIX);
  return new Set(records.flatMap(row => row.data?.core?.quoteId ? [row.data.core.quoteId] : []));
}
const hasPending = (value: { pending: unknown }) =>
  Array.isArray(value.pending)
    ? value.pending.length > 0
    : Boolean(value.pending);
async function mergeCloudCache<
  T extends { revision: number; cloudRevision: number; pending: unknown },
>(
  local: T[],
  remote: T[],
  key: (value: T) => string,
  guard: () => void,
): Promise<{ rows: T[]; warning: string }> {
  const pending = new Map(
      local.filter(hasPending).map((value) => [key(value), value]),
    ),
    cloud = new Map(remote.map((value) => [key(value), value])),
    rows: T[] = [];
  let warning = "";
  for (const recordKey of new Set([...pending.keys(), ...cloud.keys()])) {
    guard();
    const current = await readLocalRecord<T>(recordKey);
    guard();
    const incoming = cloud.get(recordKey);
    if (
      current &&
      (hasPending(current) ||
        (incoming && current.cloudRevision >= incoming.cloudRevision))
    ) {
      rows.push(current);
      continue;
    }
    if (!incoming) continue;
    try {
      await writeLocalRecordIfRevision(
        recordKey,
        incoming,
        current?.revision || 0,
      );
      guard();
      rows.push(incoming);
    } catch (error) {
      guard();
      const latest = await readLocalRecord<T>(recordKey);
      guard();
      rows.push(latest && hasPending(latest) ? latest : incoming);
      warning =
        error instanceof Error
          ? error.message
          : "No se pudo actualizar la copia del navegador.";
    }
  }
  return { rows, warning };
}
async function prepareCommands(
  commands: TechnicalCommand[],
): Promise<TechnicalCommand[]> {
  const copy: TechnicalCommand[] = JSON.parse(JSON.stringify(commands));
  for (const command of copy)
    if (command.type === "document")
      for (const file of command.item.attachments) {
        const resolved = await resolveStoredFileUrl(file.url);
        if (isLocalFileUrl(resolved))
          throw new Error(
            "Hay archivos conservados solo en este navegador. Sincroniza los archivos desde Conexiones antes de compartir el documento.",
          );
        file.url = toStorageReference(resolved, getRuntimeConfig().supabaseUrl);
      }
  return copy;
}
async function request<T>(body: Record<string, unknown>): Promise<T> {
  const client = getSupabaseClient();
  if (!client)
    throw new Error("Configura Supabase para compartir estos registros.");
  const { data, error } = await client.functions.invoke("technical-workflow", {
    body,
    timeout: 45000,
  });
  if (error) {
    let message =
      "No se pudo conectar con el módulo técnico. Comprueba que la migración y la función technical-workflow estén desplegadas.";
    try {
      const response = error.context as Response | undefined;
      const result = await response?.json();
      if (result?.message) message = result.message;
    } catch {
      /* Keep actionable connection error. */
    }
    if (message.includes("Operación técnica no admitida") && Array.isArray(body.commands) && body.commands.some((command) => command.type === "project_data"))
      message = "El servidor todavía no admite los datos nuevos del proyecto. Se necesita actualizar el módulo técnico en el servidor. El guardado compartido no se ha confirmado.";
    throw new Error(message);
  }
  if (data?.message) throw new Error(data.message);
  return data as T;
}
export type ActivePosition={name:string;module:string;row:string;field:string};
export async function readActiveCells(workspaceId:string,cell:{moduleId:string;rowId:string;fieldId:string}|null){
  if(technicalSimulation||!isLiveSupabaseConfigured())return [];
  const guard=captureAccountGuard();
  const result=await request<{cells:ActivePosition[]}>({action:"active_cells",workspaceId,
    moduleId:cell?.moduleId,rowId:cell?.rowId,fieldId:cell?.fieldId});
  guard();
  return result.cells;
}
export async function readCellActivity(workspaceId:string,moduleId:string,rowId:string,fieldId:string) {
  if (technicalSimulation) return [];
  const guard=captureAccountGuard();
  const result=await request<{entries:{actor:string;at:number;revision:number}[]}>({
    action:"cell_activity",workspaceId,moduleId,rowId,fieldId,
  });
  guard();
  return result.entries;
}
export async function readModuleHistory(workspaceId: string, entry?: string) {
  if (technicalSimulation) return [];
  const guard = captureAccountGuard();
  const result = await request<{ entries: import("./moduleHistory").HistoryEntry[] }>({
    action: "module_history", workspaceId, entry,
  });
  guard();
  return result.entries;
}

async function loadTechnicalCollection<
  T extends { revision: number; cloudRevision: number; pending: unknown },
>(
  collection: TechnicalCollection,
  prefix: string,
  localOnly: boolean,
  input: TechnicalListQuery,
  date: (row: T) => string,
  id: (row: T) => string,
  validate?: (row: T) => void,
): Promise<TechnicalPage<T>> {
  const guard = captureAccountGuard(),
    query = technicalListQuery(collection, input),
    local = await readLocalRecords<T>(prefix);
  guard();
  const valid: T[] = [],
    invalid: string[] = [];
  for (const row of local) {
    try {
      validate?.(row);
      valid.push(row);
    } catch {
      invalid.push("invalid");
    }
  }
  const localPage = (
    source: "local" | "cache",
    warning: string,
  ): TechnicalPage<T> => ({
    ...technicalLocalPage(collection, valid, query, date, id),
    source,
    warning: [
      warning,
      invalid.length
        ? `${invalid.length} registro(s) locales necesitan revisión; se conservan sin sobrescribir.`
        : "",
    ]
      .filter(Boolean)
      .join(" "),
  });
  if (localOnly || !isLiveSupabaseConfigured() || query.cursor?.local)
    return localPage(
      "local",
      "Datos de este navegador; no confirma sincronización con otros dispositivos.",
    );
  try {
    const remote = await request<{
      records: T[];
      nextCursor: TechnicalPage<T>["nextCursor"];
    }>({ action: collection === "projects" ? "list" : "observations", query });
    guard();
    const merged = await mergeCloudCache(
      query.cursor
        ? []
        : valid.filter((row) => technicalMatches(collection, row, query)),
      remote.records,
      (row) => prefix + id(row),
      guard,
    );
    return {
      records: merged.rows.filter((row) => {
        try {
          validate?.(row);
          return true;
        } catch {
          return false;
        }
      }),
      nextCursor: remote.nextCursor,
      source: "cloud",
      warning: [
        merged.warning,
        merged.rows.some(hasPending)
          ? "Hay cambios locales pendientes de compartir."
          : "",
        invalid.length
          ? "Hay registros locales por revisar; se conservan en el navegador."
          : "",
      ]
        .filter(Boolean)
        .join(" "),
    };
  } catch (error) {
    guard();
    if (query.cursor) throw error;
    return localPage(
      "cache",
      `${error instanceof Error ? error.message : "No se pudo consultar."} Se muestra la copia disponible en este navegador. Actualiza para reintentar la conexión.`,
    );
  }
}
export function loadTechnicalWorkspaces(
  localOnly = false,
  input: TechnicalListQuery = {},
): Promise<TechnicalPage<TechnicalEnvelope>> {
  return loadTechnicalCollection(
    "projects",
    PREFIX,
    localOnly,
    input,
    (row) =>
      row.data.history[row.data.history.length - 1]?.at ||
      "1970-01-01T00:00:00Z",
    (row) => row.data.core.id,
    (row) => validateTechnicalWorkspace(row.data),
  );
}
export async function technicalDirectory(): Promise<
  TechnicalDirectoryPerson[]
> {
  const guard = captureAccountGuard();
  const result = technicalSimulation
    ? { people: await (await import("../simulations/technical/directory")).loadSimulationDirectory() }
    : await request<{ people: TechnicalDirectoryPerson[] }>({ action: "directory" });
  guard();
  return result.people;
}
export interface TechnicalNotification {
  id: string;
  workspace_id: string | null;
  quote_id: string | null;
  subject_id: string;
  title: string;
  body: string;
  created_at: string;
  read_at: string | null;
  kind: string;
}
export async function loadTechnicalNotifications(): Promise<{
  notifications: TechnicalNotification[];
  unread: number;
}> {
  const guard = captureAccountGuard();
  const result = await request<{
    notifications: TechnicalNotification[];
    unread: number;
  }>({ action: "notifications" });
  guard();
  return result;
}
export async function readTechnicalNotification(id: string | null) {
  const guard = captureAccountGuard();
  await request({ action: "read_notification", id });
  guard();
}
export async function getTechnicalWorkspace(
  id: string,
): Promise<TechnicalEnvelope> {
  if (technicalSimulation) {
    const guard = captureAccountGuard();
    const saved = await readLocalRecord<TechnicalEnvelope>(PREFIX + id);
    guard();
    if (!saved) throw new Error("El proyecto de prueba ya no está disponible en este navegador.");
    validateTechnicalWorkspace(saved.data);
    return saved;
  }
  const guard = captureAccountGuard(),
    { record } = await request<{ record: TechnicalEnvelope }>({
      action: "get",
      workspaceId: id,
    });
  guard();
  const cached = await readLocalRecord<TechnicalEnvelope>(PREFIX + id);
  guard();
  const merged = await mergeCloudCache(
    cached ? [cached] : [],
    [record],
    (value) => PREFIX + value.data.core.id,
    guard,
  );
  return merged.rows[0];
}
export type TechnicalQuotationEntry = { aceptacion_confirmada?: boolean } & Pick<
  CotizacionGuardadaRecord,
  | "id"
  | "codigo_consecutivo"
  | "estado"
  | "linea_operativa"
  | "tematica"
  | "empresa_nombre"
  | "empresa_nit"
  | "contacto_email"
  | "nombre_arl"
  | "duracion_horas"
  | "activity_location"
  | "propuesta_tecnica_payload"
  | "requires_financial_review"
> & { creado_en?: string; subtotal_operativo?: number | null; matriz_operativa?: { rows: QuotationOperatingItem[] } };
export async function loadTechnicalEntries(
  input: TechnicalListQuery = {},
): Promise<TechnicalPage<TechnicalQuotationEntry>> {
  if (technicalSimulation) {
    const guard = captureAccountGuard();
    const [entries, received] = await Promise.all([practiceServices().simulationEntries(), loadLocalTechnicalQuoteIds()]);
    guard();
    return {
      ...technicalLocalPage("entries", entries.filter((entry) => !received.has(entry.id)), input,
        (entry) => entry.creado_en || "1970-01-01T00:00:00Z", (entry) => entry.id),
      warning: "", source: "local",
    };
  }
  const guard = captureAccountGuard(),
    query = technicalListQuery("entries", input),
    result = await request<{
      records: TechnicalQuotationEntry[];
      nextCursor: TechnicalPage<TechnicalQuotationEntry>["nextCursor"];
    }>({ action: "commercial_entries", query });
  guard();
  if (!Array.isArray(result?.records)) {
    throw new Error("La bandeja técnica recibió una respuesta incompleta. Actualiza para reintentar.");
  }
  return { ...result, warning: "", source: "cloud" };
}
export const loadTechnicalBackups = (id: string) =>
  readLocalRecords<TechnicalEnvelope>(`technical-conflict-backup:${id}:`);
export async function previewTechnicalReconciliation(
  original: TechnicalEnvelope,
  actor: TechnicalActor,
) {
  const guard = captureAccountGuard(),
    { record: remote } = await request<{ record: TechnicalEnvelope }>({
      action: "get",
      workspaceId: original.data.core.id,
      quoteId: original.data.core.quoteId,
    });
  guard();
  return { remote, changes: compareTechnicalChanges(original, remote, actor) };
}
export async function prepareTechnicalReconciliation(
  original: TechnicalEnvelope,
  remote: TechnicalEnvelope,
  selected: number[],
  actor: TechnicalActor,
) {
  const guard = captureAccountGuard();
  if (remote.data.core.id !== original.data.core.id && selected.length)
    throw new Error(
      "La cotización ya tiene otro expediente. Conserva la copia y revisa el traspaso manualmente.",
    );
  const { record: fresh } = await request<{ record: TechnicalEnvelope }>({
    action: "get",
    workspaceId: remote.data.core.id,
  });
  guard();
  if (fresh.cloudRevision !== remote.cloudRevision)
    throw new Error(
      "El servidor volvió a cambiar. Actualiza la comparación antes de continuar.",
    );
  const commands = original.pending.filter((_, index) =>
      selected.includes(index),
    ),
    data = replayTechnicalChanges(fresh, commands, actor);
  const next: TechnicalEnvelope = {
    ...fresh,
    data,
    baseData: commands.length ? fresh.data : undefined,
    pending: commands,
    source: commands.length ? "local" : "cloud",
    revision: original.revision + 1,
  };
  await writeLocalRecord(
    `technical-conflict-backup:${fresh.data.core.id}:${new Date().toISOString()}:${crypto.randomUUID()}`,
    original,
  );
  guard();
  await replaceLocalRecordIfRevision(
    PREFIX + original.data.core.id,
    PREFIX + fresh.data.core.id,
    next,
    original.revision,
  );
  guard();
  return next;
}
export async function saveTechnicalConsultant(
  id: string,
  active: boolean,
  level: string,
  hourlyRate: number | null,
  reason: string,
  paymentProfile?: TechnicalConsultantPaymentProfile,
) {
  const guard = captureAccountGuard();
  if (technicalSimulation) {
    const { saveSimulationConsultant } = await import("../simulations/technical/directory");
    guard();
    return saveSimulationConsultant(id, { active, level, hourlyRate, paymentProfile }, reason);
  }
  await request({
    action: "consultant",
    id,
    active,
    level,
    hourlyRate,
    reason,
    paymentProfile,
  });
  guard();
}
export interface TechnicalClientReviewRow {
  id: string;
  document_id: string;
  document_version: number;
  recipient_email: string;
  status: "pending" | "approved" | "rejected" | "revoked";
  response_notes: string;
  responded_at: string | null;
  created_at: string;
  expires_at: string;
  decision_deadline?: string | null;
  accepted_by_deadline?: boolean;
  delivery_note: string;
  delivery_channel: string | null;
  sent_at: string | null;
}
export async function loadTechnicalClientReviews(
  workspaceId: string,
): Promise<TechnicalClientReviewRow[]> {
  const guard = captureAccountGuard();
  const result = await request<{ reviews: TechnicalClientReviewRow[] }>({
    action: "client_reviews",
    workspaceId,
  });
  guard();
  return result.reviews;
}
export async function prepareTechnicalClientReview(
  workspaceId: string,
  documentId: string,
  email: string,
  expiryDays: number,
  sourceKind: "report" | "document" | "activities" = "document",
  acceptAfter72Hours = false,
) {
  const guard = captureAccountGuard();
  const result = await request<{ access: string; expiresAt: string }>({
    action: "prepare_client_review",
    workspaceId,
    documentId,
    email,
    expiryDays,
    sourceKind,
    acceptAfter72Hours,
  });
  guard();
  return {
    ...result,
    url: `${window.location.origin}/#revision-tecnica=${encodeURIComponent(result.access)}`,
  };
}
export async function updateTechnicalClientReview(
  workspaceId: string,
  reviewId: string,
  action: "revoke_client_review" | "record_client_delivery",
  notes: string,
) {
  const guard = captureAccountGuard();
  await request({ action, workspaceId, reviewId, notes });
  guard();
}
export async function sendTechnicalClientReview(
  workspaceId: string,
  access: string,
) {
  const guard = captureAccountGuard();
  await request({ action: "send_client_review", workspaceId, access });
  guard();
}
export function loadStandaloneObservations(
  localOnly = false,
  input: TechnicalListQuery = {},
): Promise<TechnicalPage<StandaloneTechnicalObservation>> {
  return loadTechnicalCollection(
    "observations",
    "technical-observation:",
    localOnly,
    input,
    (row) => row.updatedAt,
    (row) => row.id,
    validateStandaloneObservation,
  );
}
export async function getStandaloneObservation(id: string) {
  const guard = captureAccountGuard(),
    result = await request<{ records: StandaloneTechnicalObservation[] }>({
      action: "observations",
      query: { id, pageSize: 1 },
    });
  guard();
  if (!result.records[0])
    throw new Error("El seguimiento no está disponible para tu cuenta.");
  const cached = await readLocalRecord<StandaloneTechnicalObservation>(
    "technical-observation:" + id,
  );
  guard();
  const merged = await mergeCloudCache(
    cached ? [cached] : [],
    result.records,
    (row) => "technical-observation:" + row.id,
    guard,
  );
  return merged.rows[0];
}
export async function getTechnicalWorkspaceForQuote(quoteId: string) {
  const guard = captureAccountGuard(),
    { record } = await request<{ record: TechnicalEnvelope }>({
      action: "get",
      workspaceId: "00000000-0000-0000-0000-000000000000",
      quoteId,
    });
  guard();
  return getTechnicalWorkspace(record.data.core.id);
}
export async function saveStandaloneObservation(
  old: StandaloneTechnicalObservation | null,
  issue: TechnicalIssue,
  company: string,
  actor: TechnicalActor,
  localOnly = false,
): Promise<StandaloneTechnicalObservation> {
  const guard = captureAccountGuard(),
    record: StandaloneTechnicalObservation = {
      id: issue.id,
      company,
      issue,
      authorId: old?.authorId || actor.id,
      updatedAt: new Date().toISOString(),
      revision: (old?.revision || 0) + 1,
      cloudRevision: old?.cloudRevision || 0,
      source: "local",
      pending: true,
    };
  validateStandaloneObservation(record);
  const stored = await readLocalRecord<StandaloneTechnicalObservation>(
    "technical-observation:" + record.id,
  );
  guard();
  if (old && stored && old.revision !== stored.revision)
    throw new Error(
      "La observación cambió en otra ventana. Recarga antes de guardar.",
    );
  let saved = record;
  if (!localOnly && isLiveSupabaseConfigured()) {
    saved = (
      await request<{ record: StandaloneTechnicalObservation }>({
        action: "save_observation",
        record,
        expectedRevision: old?.cloudRevision || 0,
      })
    ).record;
    guard();
  }
  await writeLocalRecordIfRevision(
    "technical-observation:" + saved.id,
    saved,
    old?.revision || 0,
  );
  guard();
  return saved;
}
async function pushTechnicalCommandChunks(
  original: TechnicalEnvelope,
  commands: TechnicalCommand[],
  pendingData: TechnicalEnvelope["data"],
  guard: () => void,
): Promise<TechnicalEnvelope> {
  let last = original,
    remaining = [...commands],
    confirmed = 0;
  try {
    while (remaining.length) {
      guard();
      const chunk = remaining.slice(0, 50),
        { record: remote } = await request<{ record: TechnicalEnvelope }>({
          action: "commit",
          id: original.data.core.id,
          expectedRevision: last.cloudRevision,
          commands: await prepareCommands(chunk),
        });
      guard();
      remaining = remaining.slice(chunk.length);
      const next: TechnicalEnvelope = {
        ...remote,
        baseData: remaining.length ? remote.data : undefined,
        data: remaining.length ? pendingData : remote.data,
        revision: last.revision + 1,
        pending: remaining,
        source: remaining.length ? "local" : "cloud",
      };
      await writeLocalRecordIfRevision(
        PREFIX + original.data.core.id,
        next,
        last.revision,
      );
      guard();
      last = next;
      confirmed += chunk.length;
    }
    return last;
  } catch (error) {
    guard();
    throw new Error(
      `${confirmed ? `Se confirmaron ${confirmed} cambio(s); los restantes se conservaron pendientes. Actualiza el proyecto antes de continuar. ` : ""}${error instanceof Error ? error.message : "No se pudo sincronizar."}`,
    );
  }
}
const queues = new Map<string, Promise<unknown>>();
export async function commitTechnicalCommand(
  original: TechnicalEnvelope | null,
  command: TechnicalCommand,
  actor: TechnicalActor,
  localOnly = false,
  intakeSteps: Extract<TechnicalCommand,{type:"order"|"planning_batch"}>[] = [],
): Promise<TechnicalEnvelope> {
  if(intakeSteps.length&&(localOnly||technicalSimulation||!isLiveSupabaseConfigured()||original?.pending.length))
    throw Error("Sincroniza el proyecto antes de asignar la orden.");
  const simulatedQuoteId = technicalSimulation && command.type === "create" && command.core.origin === "quotation"
    ? command.core.quoteId : null;
  if (simulatedQuoteId && command.type === "create") {
    // The quotation ID gives all browser tabs the same key for this one simulated project.
    command = { ...command, core: { ...command.core, id: simulatedQuoteId } };
  }
  const alreadyReceived = "Esta cotización ya se recibió en Línea Técnica.";
  const guard = captureAccountGuard(),
    id =
      original?.data.core.id ||
      (command.type === "create" ? command.core.id : "");
  const previous = queues.get(id) || Promise.resolve();
  const result = previous
    .catch(() => {})
    .then(async () => {
      guard();
      const stored = await readLocalRecord<TechnicalEnvelope>(PREFIX + id);
      if (simulatedQuoteId && (stored || (await loadLocalTechnicalQuoteIds()).has(simulatedQuoteId))) {
        guard();
        throw new Error(alreadyReceived);
      }
      guard();
      if (original && stored && stored.revision !== original.revision)
        throw new Error(
          "Este proyecto cambió en otra ventana. Recarga antes de guardar; tu formulario se conserva.",
        );
      let data = applyTechnicalCommand(
          original?.data || null,
          command,
          actor,
        );
      if (command.type === "document") {
        const documentId = command.item.id;
        const applied = data.documents.find((doc) => doc.id === documentId)!;
        const materialized = await materializeTechnicalDocument(data, applied, localOnly || !isLiveSupabaseConfigured());
        guard();
        if (materialized !== applied) {
          command = { type: "document", item: materialized };
          data = applyTechnicalCommand(original?.data || null, command, actor);
        }
      }
      if (technicalSimulation) {
        await practiceServices().validateSimulatedService(data);
        guard();
      }
      for(const step of intakeSteps)data=applyTechnicalCommand(data,step,actor);
      const commands = [...(original?.pending || []), command,...intakeSteps];
      let record: TechnicalEnvelope;
      if (!localOnly && isLiveSupabaseConfigured()) {
        if (commands.length > 100 && original)
          return pushTechnicalCommandChunks(original, commands, data, guard);
        record = (
          await request<{ record: TechnicalEnvelope }>({
            action: "commit",
            id,
            expectedRevision: original?.cloudRevision || 0,
            commands: await prepareCommands(commands),
          })
        ).record;
        guard();
      } else
        record = {
          data,
          baseData: original?.pending.length
            ? original.baseData
            : original?.data,
          revision: (original?.revision || 0) + 1,
          cloudRevision: original?.cloudRevision || 0,
          pending: commands,
          source: "local",
        };
      try {
        await writeLocalRecordIfRevision(PREFIX + id, record, original?.revision || 0);
      } catch (error) {
        guard();
        if (simulatedQuoteId && await readLocalRecord<TechnicalEnvelope>(PREFIX + id)) {
          guard();
          throw new Error(alreadyReceived);
        }
        throw error;
      }
      guard();
      return record;
    });
  queues.set(id, result);
  try {
    return await result;
  } finally {
    if (queues.get(id) === result) queues.delete(id);
  }
}
export async function synchronizeTechnicalWorkspace(
  original: TechnicalEnvelope,
): Promise<TechnicalEnvelope> {
  const guard = captureAccountGuard();
  if (!original.pending.length) return original;
  const stored = await readLocalRecord<TechnicalEnvelope>(
    PREFIX + original.data.core.id,
  );
  guard();
  if (stored && stored.revision !== original.revision)
    throw new Error("Recarga el proyecto antes de sincronizar.");
  if (original.pending.length > 100)
    return pushTechnicalCommandChunks(
      original,
      original.pending,
      original.data,
      guard,
    );
  const { record } = await request<{ record: TechnicalEnvelope }>({
    action: "commit",
    id: original.data.core.id,
    expectedRevision: original.cloudRevision,
    commands: await prepareCommands(original.pending),
  });
  guard();
  await writeLocalRecordIfRevision(
    PREFIX + record.data.core.id,
    record,
    original.revision,
  );
  guard();
  return record;
}
export function exportTechnicalWorkspace(record: TechnicalEnvelope) {
  const url = URL.createObjectURL(
    new Blob(
      [
        JSON.stringify(
          { exportedAt: new Date().toISOString(), ...record },
          null,
          2,
        ),
      ],
      { type: "application/json" },
    ),
  );
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = `proyecto-${record.data.core.id}.json`;
  anchor.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
