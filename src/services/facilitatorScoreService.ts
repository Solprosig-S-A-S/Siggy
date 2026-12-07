import { appStorage } from "../lib/accountStorage";
import { getSupabaseClient, isLiveSupabaseConfigured } from "../lib/supabase";
import { bogotaDate, type LudicaCalendarEvent } from "./ludicaCalendarService";
import { hasCoordinates } from "../../supabase/functions/_shared/location.ts";
import type {
  CuentaCobroFacilitador,
  FacilitadorConPila,
} from "../types/enterprise";

export type ScoreEventType =
  | "POSITIVO"
  | "INCUMPLIMIENTO"
  | "NO_CONFORMIDAD"
  | "SATISFACCION"
  | "AJUSTE_DIRECCION";

export type ScoreEventCategory =
  | "PILA"
  | "EJECUCION"
  | "EVIDENCIAS"
  | "COBRO"
  | "SATISFACCION_CLIENTE"
  | "GESTION";

export type FacilitatorPerformanceLevel =
  | "DESTACADO"
  | "CONFIABLE"
  | "EN_DESARROLLO"
  | "EN_OBSERVACION";

export interface FacilitatorScoreLogEntry {
  id: string;
  facilitador_id: string;
  periodo: string;
  tipo: ScoreEventType;
  categoria: ScoreEventCategory;
  puntos: number;
  motivo: string;
  referencia_id?: string | null;
  registrado_por?: string | null;
  registrado_por_nombre?: string | null;
  creado_en: string;
}

export interface ScoreBreakdownItem {
  label: string;
  points: number;
  tone: "positive" | "negative" | "neutral";
  detail: string;
}

export interface FacilitatorScorecard {
  score: number;
  level: FacilitatorPerformanceLevel;
  levelLabel: string;
  levelColor: string;
  basePoints: number;
  operationalDelta: number;
  historyDelta: number;
  breakdown: ScoreBreakdownItem[];
}

const LOCAL_LOG_KEY = "siggy_v45_facilitador_evaluaciones_log";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function levelForScore(score: number): {
  level: FacilitatorPerformanceLevel;
  label: string;
  color: string;
} {
  if (score >= 90) {
    return { level: "DESTACADO", label: "Destacado", color: "#047857" };
  }
  if (score >= 75) {
    return { level: "CONFIABLE", label: "Confiable", color: "#0f766e" };
  }
  if (score >= 60) {
    return { level: "EN_DESARROLLO", label: "En desarrollo", color: "#b45309" };
  }
  return { level: "EN_OBSERVACION", label: "En observación", color: "#b91c1c" };
}

export function computeFacilitatorScorecard(
  person: FacilitadorConPila,
  events: LudicaCalendarEvent[],
  bills: CuentaCobroFacilitador[],
  historyLog: FacilitatorScoreLogEntry[],
): FacilitatorScorecard {
  const todayStr = bogotaDate();
  const currentPeriod = todayStr.slice(0, 7);
  const nameLow = (person.nombre_completo || "").trim().toLowerCase();

  const personEvents = events.filter((ev) => {
    if (ev.status === "cancelled") return false;
    return (
      ev.facilitador_id === person.id ||
      ev.assigned_worker_id === person.id ||
      (person.user_id && ev.assigned_worker_id === person.user_id) ||
      (nameLow && (ev.assigned_worker_name || "").trim().toLowerCase() === nameLow)
    );
  });

  const upcomingEvents = personEvents.filter((ev) => {
    const d = ev.start_time ? bogotaDate(new Date(ev.start_time)) : "";
    return !d || d >= todayStr;
  });
  const completedEvents = personEvents.filter((ev) => ev.status === "completed");
  const overdueUnclosed = personEvents.filter((ev) => {
    const d = ev.start_time ? bogotaDate(new Date(ev.start_time)) : "";
    return Boolean(d && d < todayStr && ev.status !== "completed");
  });
  const missingGpsUpcoming = upcomingEvents.filter((ev) => !hasCoordinates(ev));

  const personBills = bills.filter(
    (b) =>
      b.facilitador_id === person.id ||
      (nameLow && (b.facilitador_nombre || "").trim().toLowerCase() === nameLow),
  );
  const approvedBills = personBills.filter(
    (b) => b.estado === "APROBADA" || b.estado === "PAGADA",
  );
  const returnedBills = personBills.filter(
    (b) =>
      b.estado === "DEVUELTA" ||
      b.estado === "REQUIERE_DETALLES" ||
      b.estado === "RECHAZADA",
  );

  const basePoints = 55;
  const breakdown: ScoreBreakdownItem[] = [];

  // 1. Cuenta vinculada
  if (person.user_id) {
    breakdown.push({
      label: "Cuenta activa y app móvil vinculada",
      points: 6,
      tone: "positive",
      detail: "Sincronización habilitada para agenda y evidencias.",
    });
  } else {
    breakdown.push({
      label: "Sin cuenta de acceso vinculada",
      points: -6,
      tone: "negative",
      detail: "No sincroniza actividades ni soportes desde móvil.",
    });
  }

  // 2. PILA vigente
  const hasPlanilla = Boolean(
    person.numero_planilla_pila &&
      !person.numero_planilla_pila.toUpperCase().startsWith("PENDIENTE"),
  );
  const isCurrentPeriod = person.pila_periodo === currentPeriod;
  if (person.verificado_por_operaciones && isCurrentPeriod && hasPlanilla) {
    breakdown.push({
      label: `PILA ${currentPeriod} al día y verificada`,
      points: 12,
      tone: "positive",
      detail: `Planilla ${person.numero_planilla_pila} habilitada por Operaciones.`,
    });
  } else if (upcomingEvents.length > 0) {
    breakdown.push({
      label: `PILA ${currentPeriod} bloqueada con agenda próxima`,
      points: -12,
      tone: "negative",
      detail: `${upcomingEvents.length} servicio(s) próximo(s) en riesgo por PILA pendiente.`,
    });
  } else {
    breakdown.push({
      label: `PILA ${currentPeriod} sin habilitar`,
      points: -4,
      tone: "negative",
      detail: "Planilla o verificación del mes vigente pendiente.",
    });
  }

  // 3. Ficha bancaria / legal completa
  const profileComplete = Boolean(
    person.banco_nombre &&
      person.numero_cuenta_bancaria &&
      person.rut_numero &&
      (person.eps_nombre || person.eps_afiliada) &&
      (person.arl_nombre || person.arl_afiliada) &&
      person.afp_nombre,
  );
  if (profileComplete) {
    breakdown.push({
      label: "Ficha bancaria, RUT y seguridad social completa",
      points: 7,
      tone: "positive",
      detail: "Datos listos para liquidación sin reprocesos.",
    });
  } else {
    breakdown.push({
      label: "Ficha bancaria o legal incompleta",
      points: -3,
      tone: "negative",
      detail: "Faltan datos de pago o afiliaciones en Usuarios y accesos.",
    });
  }

  // 4. Actividades completadas (+4 c/u hasta +20)
  if (completedEvents.length > 0) {
    const pts = Math.min(20, completedEvents.length * 4);
    breakdown.push({
      label: `${completedEvents.length} actividad(es) ejecutada(s) y cerrada(s)`,
      points: pts,
      tone: "positive",
      detail: "+4 pts por cada servicio cerrado en cumplimiento (máx. +20).",
    });
  }

  // 5. Actividades pasadas sin cerrar (-10 c/u hasta -25)
  if (overdueUnclosed.length > 0) {
    const pts = -Math.min(25, overdueUnclosed.length * 10);
    breakdown.push({
      label: `${overdueUnclosed.length} actividad(es) pasada(s) sin cerrar`,
      points: pts,
      tone: "negative",
      detail: "Servicios cuya fecha ya pasó y siguen sin cierre de ejecución.",
    });
  }

  // 6. Actividades próximas sin GPS (-2 c/u hasta -6)
  if (missingGpsUpcoming.length > 0) {
    const pts = -Math.min(6, missingGpsUpcoming.length * 2);
    breakdown.push({
      label: `${missingGpsUpcoming.length} visita(s) próxima(s) sin punto GPS`,
      points: pts,
      tone: "negative",
      detail: "Falta confirmar ubicación exacta en mapa.",
    });
  }

  // 7. Cuentas de cobro aprobadas / devueltas
  if (approvedBills.length > 0) {
    const pts = Math.min(10, approvedBills.length * 5);
    breakdown.push({
      label: `${approvedBills.length} cuenta(s) de cobro aprobada(s) sin fallos`,
      points: pts,
      tone: "positive",
      detail: "+5 pts por cobro bien soportado (máx. +10).",
    });
  }
  if (returnedBills.length > 0) {
    const pts = -Math.min(24, returnedBills.length * 8);
    breakdown.push({
      label: `${returnedBills.length} cuenta(s) de cobro devuelta(s) o rechazada(s)`,
      points: pts,
      tone: "negative",
      detail: "-8 pts por cada devolución por soportes o errores.",
    });
  }

  const operationalDelta = breakdown.reduce((sum, item) => sum + item.points, 0);
  const historyDelta = historyLog.reduce((sum, entry) => sum + (Number(entry.puntos) || 0), 0);

  if (historyLog.length > 0 && historyDelta !== 0) {
    breakdown.push({
      label: `Historial de méritos y hallazgos (${historyLog.length} registro${historyLog.length === 1 ? "" : "s"})`,
      points: historyDelta,
      tone: historyDelta > 0 ? "positive" : "negative",
      detail: "Suma neta de puntos ganados y descuentos registrados por Dirección / Operaciones.",
    });
  }

  const score = Math.max(0, Math.min(100, Math.round(basePoints + operationalDelta + historyDelta)));
  const meta = levelForScore(score);

  return {
    score,
    level: meta.level,
    levelLabel: meta.label,
    levelColor: meta.color,
    basePoints,
    operationalDelta,
    historyDelta,
    breakdown,
  };
}

function readLocalLogs(): FacilitatorScoreLogEntry[] {
  try {
    const raw = appStorage.getItem(LOCAL_LOG_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as FacilitatorScoreLogEntry[]) : [];
  } catch {
    return [];
  }
}

function writeLocalLogs(rows: FacilitatorScoreLogEntry[]) {
  try {
    appStorage.setItem(LOCAL_LOG_KEY, JSON.stringify(rows.slice(0, 500)));
  } catch {}
}

export const FacilitatorScoreService = {
  async getAllScoreHistory(): Promise<FacilitatorScoreLogEntry[]> {
    const localRows = readLocalLogs();
    if (!isLiveSupabaseConfigured()) {
      return localRows.sort((a, b) => b.creado_en.localeCompare(a.creado_en));
    }
    try {
      const client = getSupabaseClient();
      if (!client) return localRows;
      const { data, error } = await client
        .from("facilitador_evaluaciones_log")
        .select("*")
        .order("creado_en", { ascending: false })
        .limit(200);
      if (error || !data) return localRows;
      const remote = data as FacilitatorScoreLogEntry[];
      writeLocalLogs(remote);
      return remote;
    } catch {
      return localRows;
    }
  },

  async getScoreHistory(facilitadorId: string): Promise<FacilitatorScoreLogEntry[]> {
    const localRows = readLocalLogs().filter((r) => r.facilitador_id === facilitadorId);
    if (!isLiveSupabaseConfigured() || !UUID_RE.test(facilitadorId)) {
      return localRows.sort((a, b) => b.creado_en.localeCompare(a.creado_en));
    }
    try {
      const client = getSupabaseClient();
      if (!client) return localRows;
      const { data, error } = await client
        .from("facilitador_evaluaciones_log")
        .select("*")
        .eq("facilitador_id", facilitadorId)
        .order("creado_en", { ascending: false })
        .limit(100);
      if (error || !data) return localRows;
      const remote = data as FacilitatorScoreLogEntry[];
      const allLocal = readLocalLogs().filter((r) => r.facilitador_id !== facilitadorId);
      writeLocalLogs([...remote, ...allLocal]);
      return remote;
    } catch {
      return localRows;
    }
  },

  async addScoreEvent(input: {
    facilitador_id: string;
    tipo: ScoreEventType;
    categoria: ScoreEventCategory;
    puntos: number;
    motivo: string;
    referencia_id?: string | null;
    registrado_por?: string | null;
    registrado_por_nombre?: string | null;
  }): Promise<FacilitatorScoreLogEntry> {
    const periodo = bogotaDate().slice(0, 7);
    const clampedPoints = Math.max(-50, Math.min(50, Math.round(input.puntos)));
    const entry: FacilitatorScoreLogEntry = {
      id: typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
        ? crypto.randomUUID()
        : `eval-${Date.now().toString(36)}`,
      facilitador_id: input.facilitador_id,
      periodo,
      tipo: input.tipo,
      categoria: input.categoria,
      puntos: clampedPoints,
      motivo: input.motivo.trim().slice(0, 600),
      referencia_id: input.referencia_id ?? null,
      registrado_por: input.registrado_por ?? null,
      registrado_por_nombre: input.registrado_por_nombre ?? null,
      creado_en: new Date().toISOString(),
    };

    if (isLiveSupabaseConfigured() && UUID_RE.test(input.facilitador_id)) {
      const client = getSupabaseClient();
      if (client) {
        const { data, error } = await client
          .from("facilitador_evaluaciones_log")
          .insert({
            facilitador_id: entry.facilitador_id,
            periodo: entry.periodo,
            tipo: entry.tipo,
            categoria: entry.categoria,
            puntos: entry.puntos,
            motivo: entry.motivo,
            referencia_id: entry.referencia_id,
            registrado_por: entry.registrado_por && UUID_RE.test(entry.registrado_por) ? entry.registrado_por : null,
            registrado_por_nombre: entry.registrado_por_nombre,
          })
          .select("*")
          .single();
        if (error) {
          throw new Error("No se pudo grabar la evaluación en Supabase.");
        }
        const saved = data as FacilitatorScoreLogEntry;
        const current = readLocalLogs().filter((r) => r.id !== saved.id);
        writeLocalLogs([saved, ...current]);
        return saved;
      }
    }

    const current = readLocalLogs();
    writeLocalLogs([entry, ...current]);
    return entry;
  },

  async persistScoreSnapshot(
    facilitadorId: string,
    score: number,
    level: FacilitatorPerformanceLevel,
  ): Promise<void> {
    if (!isLiveSupabaseConfigured() || !UUID_RE.test(facilitadorId)) return;
    try {
      const client = getSupabaseClient();
      if (!client) return;
      await client.rpc("update_facilitator_score_snapshot", {
        p_facilitador_id: facilitadorId,
        p_score: Math.max(0, Math.min(100, Math.round(score))),
        p_level: level,
      });
    } catch {
      // Ignore snapshot sync error when offline or read-only role
    }
  },
};
