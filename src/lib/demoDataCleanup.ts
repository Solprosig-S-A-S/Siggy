import { appStorage as localStorage } from "./accountStorage";

// Remove only the exact fixture identities shipped by earlier builds.
const DEMO_IDENTITIES = new Set([
  "11111111-1111-4111-8111-000000000001",
  "11111111-1111-4111-8111-000000000002",
  "11111111-1111-4111-8111-000000000003",
  "11111111-1111-4111-8111-000000000004",
  "22222222-2222-4222-8222-000000000001",
  "22222222-2222-4222-8222-000000000002",
  "22222222-2222-4222-8222-000000000003",
  "22222222-2222-4222-8222-000000000004",
  "22222222-2222-4222-8222-000000000005",
  "33333333-3333-4333-8333-000000000001",
  "33333333-3333-4333-8333-000000000002",
  "33333333-3333-4333-8333-000000000003",
  "33333333-3333-4333-8333-000000000004",
  "33333333-3333-4333-8333-000000000005",
  "33333333-3333-4333-8333-000000000006",
  "33333333-3333-4333-8333-000000000007",
  "44444444-4444-4444-8444-000000000001",
  "44444444-4444-4444-8444-000000000002",
  "44444444-4444-4444-8444-000000000003",
  "44444444-4444-4444-8444-000000000004",
  "55555555-5555-4555-8555-000000000001",
  "55555555-5555-4555-8555-000000000002",
  "COT-SURA-398120",
  "COT-SURA-409182",
  "MSG-SURA-OK-99812A",
  "ORD-DOM-398120",
  "PART-2026-088",
  "RAD-SURA-202610-88A91F",
  "SURA-2026-001",
  "SURA-2026-002",
  "SURA-2026-104",
  "SURA-2026-105",
  "backlog-PART-2026-088",
  "backlog-SURA-2026-104",
  "backlog-SURA-2026-105",
  "ctg-1",
  "ctg-2",
  "ctg-3",
  "ctg-4",
  "diff-001",
  "ev_seed_1",
  "ev_seed_2",
  "log_init_1",
  "log_init_2",
  "log_init_3",
  "mail-seed-01",
  "ord-seed-01",
  "cdc-demo-001",
  "cdc-demo-002",
  "CDC-2026-001",
  "CDC-2026-002",
  "fac-ludica-01",
  "fac-tecnica-02",
  "notif-01",
  "notif-02",
  "ZONA-01-CTG",
  "ZONA-02-METRO",
  "ZONA-03-INSULAR",
  "ZONA-04-BOLIVAR",
  "ZONA-05-CARIBE",
  "ZONA-01-ABURRA",
  "ZONA-02-ORIENTE",
  "ZONA-03-OCCIDENTE",
  "ZONA-04-URABA",
  "KIT-VIAL-01",
  "KIT-ERGO-01",
  "KIT-LOTO-01",
  "KIT-MENTAL-01",
  "KIT-MANOS-01",
  "KIT-CARDIO-01",
  "KIT-JENGA-01",
  "KIT-SST-GENERAL",
  "ACT-VR-QUEST3",
  "ACT-TAB-S9",
  "EQ-PRO-01",
  "EQ-SON-01",
  "EQ-LUX-01",
  "KIT-ALT-01",
  "KIT-ERG-01",
  "KIT-PRI-01",
  "KIT-EXT-01",
  "MAT-CON-01",
  "MAT-CHL-01",
  "MAT-CAS-01",
  "INS-MAR-01",
  "INS-BAL-01",
  "INS-STI-01",
  "INS-HID-01",
  "ACT-VR-01",
  "ACT-VR-02",
  "ACT-VR-03",
  "ACT-VR-04",
  "ACT-TAB-01",
  "ACT-TAB-02",
  "ACT-TAB-03",
  "INS-CUERDA-01",
  "INS-BALDE-02",
  "INS-GACHE-03",
  "INS-LIENZO-04",
  "INS-ERGO-05",
  "EQ-ONAC-01",
  "EQ-ONAC-02",
  "EQ-ONAC-03",
  "EQ-ONAC-04",
  "EQ-ONAC-05",
  "SRV-TEC-RUIDO",
  "SRV-TEC-LUX",
  "SRV-TEC-PSICO",
  "SRV-TEC-RES0312",
  "SRV-TEC-EMERG",
  "SRV-TEC-GTC45",
  "solprosig-fs-001",
  "solprosig-fs-002",
  "solprosig-fs-003",
  "solprosig-fs-004",
  "solprosig-fs-005",
  "ACT-BOT-01",
  "ACT-PEN-01",
  "ACT-AUD-01",
  "ACT-EXT-01",
  "SN-849202",
  "DS-11048",
  "LX-55201",
  "CA-90214",
  "QT-33019",
  "9dac5299-42d6-43e6-9f35-f98e5f84d027",
  "3b60d3a4-cf0f-422f-9771-807472a1c03c",
  "SOL-2026-0001",
]);

const LEGACY_KEYS = [
  "siggy_v45_cotizaciones",
  "siggy_v45_facilitadores_pila",
  "siggy_v45_banco_rag",
  "siggy_v45_ordenes_logistica",
  "siggy_v45_ai_training_diffs",
  "siggy_v45_zonas_transporte",
  "siggy_v45_insumos_catalogo",
  "siggy_v45_bandeja_correos_operaciones",
  "siggy_v45_paquetes_auditoria_sura",
  "siggy_scheduled_calendar_events",
  "solprosig_backlog_drawer_cards",
  "solprosig_event_movement_logs",
  "solprosig_calendar_events_v4",
  "solprosig_ghost_events_v1",
  "siggy_sst_knowledge_base",
  "siggy_v45_cuentas_cobro",
  "siggy_v45_notificaciones_facilitador",
  "siggy_v45_inventario_tecnologico",
  "siggy_v45_custodia_dispositivos",
  "siggy_v45_pedidos_bodega",
  "siggy_v45_tecnica_onac_equipos",
];

export function isDemoRecord(value: unknown): boolean {
  if (!value || typeof value !== "object") return false;
  const row = value as Record<string, unknown>;
  if (!row.user_id && typeof row.nombre_completo === "string" && /^00000000-0000-4000-8000-00000000010[1-5]$/.test(String(row.id))) return true;

  if (
    ["aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa", "bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb", "cccccccc-cccc-cccc-cccc-cccccccccccc", "dddddddd-dddd-dddd-dddd-dddddddddddd"].includes(String(row.id)) &&
    ["00000000-0000-0000-0000-000000000001", "00000000-0000-0000-0000-000000000002"].includes(String(row.created_by)) &&
    !row.consecutivo_siggy
  ) return true;

  if (typeof row.id === "string") {
    if (/^sample_doc_\d+$/.test(row.id) && row.nombreArchivo === "Plantilla_Oficial_Solprosig_Alturas_2026.pdf") return true;
    if (row.id.startsWith("cdc-demo-") || row.id.startsWith("notif-0") || row.id === "fac-ludica-01" || row.id === "fac-tecnica-02") return true;
  }

  const num = String(row.numero_consecutivo || row.consecutivo || "");
  if (num.startsWith("CDC-2026-00") || num.startsWith("CDC-DEMO") || num === "CDC-2026-001" || num === "CDC-2026-002") return true;

  const doc = String(row.facilitador_documento || row.documento_titular || row.documento_identidad || "").replace(/\D/g, "");
  if (doc === "1047892411" || doc === "73189204") return true;

  const nombre = String(row.facilitador_nombre || row.titular_cuenta || row.nombre_completo || "");
  if (nombre.includes("Yair Alexander") || nombre.includes("Carlos Mendoza") || nombre.includes("Facilitador Demo")) return true;

  const emp = String(row.company_name_snapshot || row.company || row.empresa_nombre || "");
  if (emp.includes("Terminales Maritimos")) return true;

  const prov = String(row.proveedor_principal || row.proveedor_transporte_nombre || "");
  if (
    prov === "Meta Colombia Tech" ||
    prov === "Transportes Ejecutivos La Heroica S.A.S." ||
    prov === "Línea Metropolitana Bolívar S.A.S." ||
    prov === "Transporte Especial Fluvial y Terrestre Barú" ||
    prov === "Expreso Brasilia Especial Empresarial" ||
    prov === "Transporte Interdepartamental Costa Caribe"
  ) return true;

  return ["id", "codigo_consecutivo", "cotizacion_codigo", "consecutivo_siggy", "radicado", "codigo_orden", "event_id", "numero_consecutivo", "consecutivo", "sku", "codigo_zona", "codigo_activo", "codigo_dinamica", "serial"].some(
    key => typeof row[key] === "string" && DEMO_IDENTITIES.has(row[key] as string)
  );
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

  if (typeof window !== "undefined" && window.localStorage) {
    for (const key of LEGACY_KEYS) {
      try {
        const raw = window.localStorage.getItem(key);
        if (!raw) continue;
        const rows = JSON.parse(raw);
        if (!Array.isArray(rows)) continue;
        const actual = rows.filter(row => !isDemoRecord(row));
        if (actual.length !== rows.length) window.localStorage.setItem(key, JSON.stringify(actual));
      } catch {}
    }

    const planKeys: string[] = [];
    for (let i = 0; i < window.localStorage.length; i++) {
      const k = window.localStorage.key(i);
      if (k && k.includes("siggy_plan_logistico_")) {
        planKeys.push(k);
      }
    }
    for (const k of planKeys) {
      try {
        const raw = window.localStorage.getItem(k);
        if (!raw) continue;
        const text = raw.toLowerCase();
        if (
          text.includes("motor_sst_algoritmico") ||
          text.includes("papelería panamericana") ||
          text.includes("almacén éxito") ||
          text.includes("esferos negros punta fina") ||
          text.includes("alcohol glicerinado 500ml") ||
          (text.includes("empresa cliente") && text.includes("facilitador solprosig"))
        ) {
          window.localStorage.removeItem(k);
        }
      } catch {}
    }
  }
}
