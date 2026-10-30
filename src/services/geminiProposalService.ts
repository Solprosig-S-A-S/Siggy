import { requestGemini, GeminiProgress } from "./geminiClient";
import { generatedProposalSchema, normalizeProposalTimeline, proposalResponseSchema } from "./proposalStructure";
import { ProposalGenerationOptions } from "../types/proposal";
import { assertQuoteFields } from "../../supabase/functions/_shared/inputConstraints.ts";

export async function requestGeminiStructuredContent(systemPrompt: string, prompt: string, onProgress?: GeminiProgress): Promise<{ text: string; model: string }> {
  const result = await requestGemini({ system: systemPrompt, parts: [{ text: prompt }], schema: proposalResponseSchema }, onProgress);
  return { text: result.text!, model: result.model };
}

export async function generateMethodologicalDraft(input: {
  company: string; nit: string; location: string; topic: string; participants: number; minutes: number; space: string;
  line: string; options: ProposalGenerationOptions; base?: string;
}, onProgress?: GeminiProgress) {
  assertQuoteFields({ company: input.company, nit: input.nit, location: input.location, participants: input.participants, hours: input.minutes / 60, instructions: input.options.instructions });
  if (input.options.approach === "personalizado" && !input.options.instructions?.trim()) throw new Error("Escribe las instrucciones de la propuesta personalizada antes de generar.");
  const system = `Redacta en español una propuesta metodológica SST formal y estructurada. Explica qué se hará, cómo se hará y los tiempos de cada actividad. Aplica el enfoque y TODAS las instrucciones del responsable. No inventes empresas, facilitadores, precios, certificaciones ni datos de logística. Los campos vacíos quedan por completar. No incluyas importes ni términos financieros. No prometas resultados garantizados. Devuelve únicamente el JSON solicitado. Las fases deben comenzar en 0, ser consecutivas y terminar exactamente en la duración solicitada.`;
  const result = await requestGeminiStructuredContent(system, JSON.stringify(input), onProgress);
  let raw: unknown;
  try { raw = JSON.parse(result.text.replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "")); }
  catch { throw new Error("Gemini devolvió una respuesta que no se pudo interpretar. La propuesta anterior se conserva; vuelve a generar."); }
  const parsed = generatedProposalSchema.safeParse(raw);
  if (!parsed.success) throw new Error("La respuesta de Gemini no incluye todos los objetivos, la metodología y las fases requeridas. Vuelve a generar; tu documento anterior se conserva.");
  return { ...parsed.data, fases_cronograma: normalizeProposalTimeline(parsed.data.fases_cronograma, input.minutes), model: result.model };
}
