import {
  readLocalRecord,
  readLocalRecords,
  writeLocalRecord,
  deleteLocalRecord,
} from "./localPersistence";
export interface TechnicalFormDraft {
  schemaVersion: 1;
  savedAt: string;
  sourceFingerprint: string;
  draftId?: string;
  item: Record<string, unknown>;
  repeatUntil: string;
  weekdays: number[];
}
const queues = new Map<string, Promise<unknown>>();
async function ordered<T>(
  key: string,
  guard: () => void,
  action: () => Promise<T>,
): Promise<T> {
  const previous = queues.get(key) || Promise.resolve();
  const next = previous
    .catch(() => {})
    .then(() => {
      guard();
      return action();
    });
  queues.set(key, next);
  try {
    return await next;
  } finally {
    if (queues.get(key) === next) queues.delete(key);
  }
}
export function readTechnicalFormDraft(key: string, guard: () => void) {
  return ordered(key, guard, async () => {
    const draft = await readLocalRecord<TechnicalFormDraft>(key);
    guard();
    if (
      draft &&
      (draft.schemaVersion !== 1 ||
        !draft.item ||
        !Array.isArray(draft.weekdays))
    )
      throw new Error(
        "El borrador guardado necesita revisión. No se ha sobrescrito.",
      );
    return draft;
  });
}
export function saveTechnicalFormDraft(
  key: string,
  draft: TechnicalFormDraft,
  guard: () => void,
) {
  return ordered(key, guard, () => writeLocalRecord(key, draft));
}
export function deleteTechnicalFormDraft(key: string, guard: () => void) {
  return ordered(key, guard, () => deleteLocalRecord(key));
}
export async function listTechnicalFormDrafts(
  prefix: string,
  guard: () => void,
) {
  guard();
  const rows = await readLocalRecords<TechnicalFormDraft>(prefix + ":draft:");
  guard();
  const legacy = await readTechnicalFormDraft(prefix, guard);
  guard();
  return [
    ...rows
      .filter(
        (row) =>
          row.schemaVersion === 1 &&
          row.item &&
          row.draftId &&
          /^[a-f0-9-]{36}$/i.test(row.draftId),
      )
      .map((value) => ({ key: prefix + ":draft:" + value.draftId, value })),
    ...(legacy ? [{ key: prefix, value: legacy }] : []),
  ].sort((a, b) => Date.parse(b.value.savedAt) - Date.parse(a.value.savedAt));
}
