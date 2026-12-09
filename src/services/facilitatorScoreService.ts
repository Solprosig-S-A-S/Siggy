import { appStorage, captureAccountGuard } from "../lib/accountStorage";
import { getSupabaseClient, isLiveSupabaseConfigured } from "../lib/supabase";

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
  facilitatorId: string;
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
      const guard = captureAccountGuard();
      const { data, error } = await client
        .from("facilitador_evaluaciones_log")
        .select("*")
        .order("creado_en", { ascending: false })
        .limit(200);
      guard();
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
      const guard = captureAccountGuard();
      const { data, error } = await client
        .from("facilitador_evaluaciones_log")
        .select("*")
        .eq("facilitador_id", facilitadorId)
        .order("creado_en", { ascending: false })
        .limit(100);
      guard();
      if (error || !data) return localRows;
      const remote = data as FacilitatorScoreLogEntry[];
      const allLocal = readLocalLogs().filter((r) => r.facilitador_id !== facilitadorId);
      writeLocalLogs([...remote, ...allLocal]);
      return remote;
    } catch {
      return localRows;
    }
  },

  async getScores(facilitatorId?: string): Promise<FacilitatorScorecard[]> {
    const client = getSupabaseClient();
    if (!client || !isLiveSupabaseConfigured()) throw new Error("Conecta SIGGY para consultar el desempe?o.");
    const guard = captureAccountGuard();
    const { data, error } = await client.rpc("get_facilitator_scores", { p_facilitator: facilitatorId ?? null });
    guard();
    if (error || !Array.isArray(data)) throw new Error("No se pudo consultar la puntuación de SIGGY.");
    return data.map(row => {
      const level = levelForScore(row.score);
      return { ...row, levelLabel: level.label, levelColor: level.color };
    });
  },

  async addScoreEvent(input: Pick<FacilitatorScoreLogEntry,
    "facilitador_id" | "tipo" | "categoria" | "puntos" | "motivo" | "referencia_id"
  >): Promise<FacilitatorScoreLogEntry> {
    const client = getSupabaseClient();
    if (!client || !isLiveSupabaseConfigured()) throw new Error("Conecta SIGGY para registrar la evaluación.");
    const guard = captureAccountGuard();
    const { data, error } = await client.from("facilitador_evaluaciones_log")
      .insert(input).select("*").single();
    guard();
    if (error || !data) throw new Error("No se pudo guardar la evaluación en SIGGY.");
    const saved = data as FacilitatorScoreLogEntry;
    const current = readLocalLogs().filter(row => row.id !== saved.id);
    writeLocalLogs([saved, ...current]);
    return saved;
  },
};
