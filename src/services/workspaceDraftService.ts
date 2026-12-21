import { z } from "zod";
import { normalizeDocumentLayout } from "../../supabase/functions/_shared/documentLayout.ts";
import { normalizeMapLocation } from "../../supabase/functions/_shared/location.ts";
import type { WorkspaceDraft } from "../types/workspace";
import { readQuoteBudget, readRequestedQuoteRows } from "./quoteBudget";
const text = z.string(), finite = z.number().finite();
const parameters = z.object({
  canal: z.enum(["ARL_SURA", "PARTICULAR"]), nombreArl: text.optional(), empresaNombre: text, empresaNit: text, contactoEmail: text, gestorSuraEmail: text,
  tipoActividad: z.enum(["LUDICA", "NO_LUDICA", "MIXTA"]), tematicaSst: text, aforoPersonas: finite, espacio: z.enum(["ABIERTO", "CERRADO", "MIXTO", "CANCHA", "AUDITORIO"]), municipioZona: text,
  activityLocation: z.unknown().transform(value => normalizeMapLocation(value)), costoTransporteCustom: finite.nullable(), duracionHoras: finite, requiereInsumos: z.boolean(),
  quoteBudget: z.unknown().transform(readQuoteBudget),
  requestedQuoteRows: z.unknown().transform(readRequestedQuoteRows),
  selectedFacilitadorId: text, consecutivoActual: text, generationOptions: z.object({
    approach: z.enum(["operativo", "liderazgo", "gamificacion", "normativo", "personalizado"]).optional(),
    instructions: text.optional(),
    sourceMode: z.enum(["nuevo", "catalogo_existente", "mejorar_actual"]).optional(),
    strictness: z.enum(["strict_params", "ai_flexible"]).optional(),
    baseDinamicaId: text.optional(),
    experienceIds: z.array(text).optional(),
  }),
});
const phase = z.object({ minuto_inicio: finite, minuto_fin: finite, fase: text, objetivo_momento: text, descripcion_vivencial: text });
const image = z.object({ id: text, name: text, src: text, pixelWidth: finite.positive(), pixelHeight: finite.positive(), anchor: z.enum(["header", "objective", "methodology", "timeline", "logistics", "compliance", "appendix"]), x: finite, y: finite, width: finite.positive() });
const proposal = z.object({
  aiSynthesizedDinamicaId: text.nullable(), aiSynthesizedTitle: text.nullable(), aiSynthesizedObjective: text.nullable(), aiSynthesizedTimeline: z.array(phase).max(100).nullable(),
  proposalImages: z.array(image).max(40), documentLayout: z.unknown().transform(normalizeDocumentLayout), proposalSpecificObjectives: z.array(text).max(100),
  proposalImpact: text, proposalLegalReference: text.nullable(), proposalRequirements: z.array(text).max(100).nullable(), customMethodologicalNotes: text,
});
export function restoreWorkspaceDraft(raw: unknown, defaults: WorkspaceDraft): WorkspaceDraft {
  if (!raw || typeof raw !== "object" || !("version" in raw) || raw.version !== 1 || !("parameters" in raw) || !("proposal" in raw) || !raw.parameters || !raw.proposal || typeof raw.parameters !== "object" || typeof raw.proposal !== "object") throw new Error("El borrador guardado no tiene un formato compatible. Se conserva sin sobrescribirlo.");
  const result = z.object({ parameters, proposal }).safeParse({ parameters: { ...defaults.parameters, ...raw.parameters }, proposal: { ...defaults.proposal, ...raw.proposal } });
  if (!result.success) throw new Error("No se pudo recuperar el borrador completo. Su copia guardada se conserva para recuperación.");
  return { version: 1, savedAt: "savedAt" in raw && typeof raw.savedAt === "string" ? raw.savedAt : "", ...result.data };
}
/** Image content is immutable per id; avoid serializing megabytes of JPEG data on every keystroke. */
export function workspaceFingerprint(value: WorkspaceDraft): string {
  return JSON.stringify(value, (key, field: unknown) => key === "src" && typeof field === "string" ? `${field.length}:${field.slice(0,40)}:${field.slice(-40)}` : field);
}
