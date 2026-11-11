import { z } from "zod";
import { FaseCronograma } from "../types/enterprise";

const text = z.string().trim().min(1);

export const materialSugeridoSchema = z.object({
  nombre_insumo: text,
  categoria: z.string().optional(),
  cantidad_sugerida: z.number().optional(),
  justificacion: z.string().optional(),
  costo_unitario_estimado: z.number().optional(),
});

export const generatedProposalSchema = z.object({
  titulo_intervencion: text,
  objetivo_general: text,
  objetivos_especificos: z.array(text).min(1).max(12),
  metodologia_vivencial: text,
  impacto_esperado: text,
  materiales_sugeridos: z.array(materialSugeridoSchema).optional().default([]),
  fases_cronograma: z.array(z.object({
    minuto_inicio: z.number().finite().nonnegative(),
    minuto_fin: z.number().finite().positive(),
    fase: text,
    objetivo_momento: text,
    descripcion_vivencial: text,
  }).refine((phase) => phase.minuto_fin > phase.minuto_inicio)).min(2).max(32),
});

export { proposalResponseSchema, normalizeProposalTimeline, totalProposalMinutes } from "../../supabase/functions/_shared/proposalStructure.ts";
