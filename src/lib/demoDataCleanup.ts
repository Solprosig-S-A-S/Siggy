import { appStorage as localStorage } from "./accountStorage";
// Remove only the exact fixture identities shipped by earlier builds.
const DEMO_IDENTITIES = new Set(["11111111-1111-4111-8111-000000000001", "11111111-1111-4111-8111-000000000002", "11111111-1111-4111-8111-000000000003", "11111111-1111-4111-8111-000000000004", "22222222-2222-4222-8222-000000000001", "22222222-2222-4222-8222-000000000002", "22222222-2222-4222-8222-000000000003", "22222222-2222-4222-8222-000000000004", "22222222-2222-4222-8222-000000000005", "33333333-3333-4333-8333-000000000001", "33333333-3333-4333-8333-000000000002", "33333333-3333-4333-8333-000000000003", "33333333-3333-4333-8333-000000000004", "33333333-3333-4333-8333-000000000005", "33333333-3333-4333-8333-000000000006", "33333333-3333-4333-8333-000000000007", "44444444-4444-4444-8444-000000000001", "44444444-4444-4444-8444-000000000002", "44444444-4444-4444-8444-000000000003", "44444444-4444-4444-8444-000000000004", "55555555-5555-4555-8555-000000000001", "55555555-5555-4555-8555-000000000002", "COT-SURA-398120", "COT-SURA-409182", "MSG-SURA-OK-99812A", "ORD-DOM-398120", "PART-2026-088", "RAD-SURA-202610-88A91F", "SURA-2026-001", "SURA-2026-002", "SURA-2026-104", "SURA-2026-105", "backlog-PART-2026-088", "backlog-SURA-2026-104", "backlog-SURA-2026-105", "ctg-1", "ctg-2", "ctg-3", "ctg-4", "diff-001", "ev_seed_1", "ev_seed_2", "log_init_1", "log_init_2", "log_init_3", "mail-seed-01", "ord-seed-01"]);
const LEGACY_KEYS = ["siggy_v45_cotizaciones", "siggy_v45_facilitadores_pila", "siggy_v45_banco_rag", "siggy_v45_ordenes_logistica", "siggy_v45_ai_training_diffs", "siggy_v45_zonas_transporte", "siggy_v45_insumos_catalogo", "siggy_v45_bandeja_correos_operaciones", "siggy_v45_paquetes_auditoria_sura", "siggy_scheduled_calendar_events", "solprosig_backlog_drawer_cards", "solprosig_event_movement_logs", "solprosig_calendar_events_v4", "solprosig_ghost_events_v1", "siggy_sst_knowledge_base"];
export function isDemoRecord(value: unknown): boolean {
  if (!value || typeof value !== "object") return false;
  const row = value as Record<string, unknown>;
  if (["aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa", "bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb", "cccccccc-cccc-cccc-cccc-cccccccccccc", "dddddddd-dddd-dddd-dddd-dddddddddddd"].includes(String(row.id)) &&
    ["00000000-0000-0000-0000-000000000001", "00000000-0000-0000-0000-000000000002"].includes(String(row.created_by)) && !row.consecutivo_siggy) return true;
  if (typeof row.id === "string" && /^sample_doc_\d+$/.test(row.id) && row.nombreArchivo === "Plantilla_Oficial_Solprosig_Alturas_2026.pdf") return true;
  return ["id", "codigo_consecutivo", "cotizacion_codigo", "consecutivo_siggy", "radicado", "codigo_orden", "event_id"].some(key => typeof row[key] === "string" && DEMO_IDENTITIES.has(row[key] as string));
}
export function removeLegacyDemoData(): void {
  for (const key of LEGACY_KEYS) {
    try {
      const raw = localStorage.getItem(key);
      if (!raw) continue;
      const rows = JSON.parse(raw);
      if (!Array.isArray(rows)) continue;
      const actual = rows.filter(row => !isDemoRecord(row));
      if (actual.length !== rows.length) localStorage.setItem(key, JSON.stringify(actual));
    } catch { /* A malformed or inaccessible key is not modified. */ }
  }
}
