import type { FaseCronograma } from "../../../src/types/enterprise.ts";
// https://ai.google.dev/gemini-api/docs/generate-content/structured-output
export const proposalResponseSchema = {
  type: "object",
  properties: {
    titulo_intervencion: { type: "string" }, objetivo_general: { type: "string" },
    tematica_sugerida: { type: "string" },
    linea_sugerida: { type: "string" },
    duracion_horas_sugerida: { type: "number" },
    aforo_sugerido: { type: "number" },
    espacio_sugerido: { type: "string" },
    marco_normativo_sst: { type: "string" },
    requerimientos_empresa: { type: "array", items: { type: "string" } },
    objetivos_especificos: { type: "array", items: { type: "string" } },
    metodologia_vivencial: { type: "string" }, impacto_esperado: { type: "string" },
    materiales_sugeridos: {
      type: "array",
      items: {
        type: "object",
        properties: {
          nombre_insumo: { type: "string" },
          categoria: { type: "string" },
          cantidad_sugerida: { type: "number" },
          justificacion: { type: "string" },
        },
        required: ["nombre_insumo"],
      },
    },
    fases_cronograma: {
      type: "array", minItems: 2, maxItems: 32,
      items: {
        type: "object",
        properties: {
          minuto_inicio: { type: "number" }, minuto_fin: { type: "number" },
          fase: { type: "string" }, objetivo_momento: { type: "string" }, descripcion_vivencial: { type: "string" },
        },
        required: ["minuto_inicio", "minuto_fin", "fase", "objetivo_momento", "descripcion_vivencial"],
      },
    },
  },
  required: ["titulo_intervencion", "objetivo_general", "objetivos_especificos", "metodologia_vivencial", "impacto_esperado", "fases_cronograma"],
};

/** Keeps phase order and content, removing gaps/overlaps and fitting exact integer minutes. */
export function normalizeProposalTimeline(phases: FaseCronograma[], totalMinutes: number): FaseCronograma[] {
  const total = Math.round(totalMinutes);
  if (!Number.isFinite(total) || total < 1) throw new Error("La duración debe ser mayor que cero.");
  if (!phases.length || phases.length > total) throw new Error("El cronograma requiere al menos un minuto por actividad.");
  const weights = phases.map((phase) => {
    const duration = phase.minuto_fin - phase.minuto_inicio;
    if (!Number.isFinite(duration) || duration <= 0) throw new Error("Cada actividad debe tener una duración válida.");
    return Math.max(0, duration - 1);
  });
  const sum = weights.reduce((a, b) => a + b, 0);
  const remaining = total - phases.length;
  const shares = weights.map((weight) => remaining * (sum > 0 ? weight / sum : 1 / phases.length));
  const durations = shares.map((share) => 1 + Math.floor(share));
  const order = shares.map((share, index) => ({ index, fraction: share - Math.floor(share) }))
    .sort((a, b) => b.fraction - a.fraction || a.index - b.index);
  const extra = total - durations.reduce((a, b) => a + b, 0);
  for (let i = 0; i < extra; i++) durations[order[i % order.length].index]++;
  let minute = 0;
  return phases.map((phase, index) => {
    const start = minute;
    minute += durations[index];
    return { ...phase, minuto_inicio: start, minuto_fin: minute };
  });
}

export function totalProposalMinutes(phases: FaseCronograma[]): number {
  return phases.reduce((total, phase) => total + Math.max(1, Math.round(phase.minuto_fin - phase.minuto_inicio)), 0);
}
