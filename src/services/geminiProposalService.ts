import { requestGemini, GeminiProgress } from "./geminiClient";
import { generatedProposalSchema, normalizeProposalTimeline, proposalResponseSchema } from "./proposalStructure";
import { ProposalGenerationOptions } from "../types/proposal";
import { assertQuoteFields } from "../../supabase/functions/_shared/inputConstraints.ts";

export async function requestGeminiStructuredContent(systemPrompt: string, prompt: string, onProgress?: GeminiProgress): Promise<{ text: string; model: string }> {
  const result = await requestGemini({ system: systemPrompt, parts: [{ text: prompt }], schema: proposalResponseSchema }, onProgress);
  return { text: result.text!, model: result.model };
}

export interface InsumoSugeridoIA {
  nombre_insumo: string;
  categoria?: string;
  cantidad_sugerida?: number;
  justificacion?: string;
  costo_unitario_estimado?: number;
}

export async function sugerirInsumosConGemini(input: {
  tematica: string;
  aforo: number;
  espacio: string;
  duracionHoras: number;
  linea?: string;
}, onProgress?: GeminiProgress): Promise<InsumoSugeridoIA[]> {
  const system = `Actúa como especialista en logística vivencial y diseño pedagógico SST de SIGGY.
Tu objetivo es sugerir la lista de materiales, recursos didácticos o equipos necesarios para ejecutar una actividad formativa o de intervención en SST con el aforo indicado.
IMPORTANTE: No uses símbolos monetarios ($) ni términos de precios directos en los nombres o justificaciones.
Devuelve un JSON array con objetos que contengan:
- "nombre_insumo": Nombre claro del material o kit (ej: Cinta de demarcación perimetral, Vendas elásticas para inmovilización, Tarjetas de dilemas vivenciales, Conos reflectivos 45cm, Gafas de simulación de fatiga, Formatos de reporte vivencial).
- "categoria": Categoría (ej: Vivencial, Didáctico, Simulación, Papelería, Seguridad).
- "cantidad_sugerida": número entero según el aforo de ${input.aforo} participantes.
- "justificacion": Breve explicación pedagógica de su uso en la actividad.
- "costo_unitario_estimado": costo unitario referencial aproximado en pesos colombianos (ej: 15000 a 45000 COP, como número entero).
Devuelve ÚNICAMENTE el array JSON válido sin etiquetas de bloque de código ni explicaciones adicionales.`;

  const prompt = `Temática SST: ${input.tematica}.
Aforo: ${input.aforo} colaboradores.
Espacio: ${input.espacio}.
Duración: ${input.duracionHoras} horas.
Línea Misional: ${input.linea || "Lúdica / Vivencial"}.`;

  try {
    const result = await requestGemini({ system, parts: [{ text: prompt }] }, onProgress);
    if (!result.text) throw new Error("Sin respuesta de Gemini");
    const cleaned = result.text.replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "").trim();
    let parsed: any;
    try {
      parsed = JSON.parse(cleaned);
    } catch {
      const match = cleaned.match(/\[[\s\S]*\]/);
      if (match) parsed = JSON.parse(match[0]);
    }
    if (Array.isArray(parsed) && parsed.length > 0) return parsed;
    if (parsed && Array.isArray(parsed.materiales)) return parsed.materiales;
    if (parsed && Array.isArray(parsed.materiales_sugeridos)) return parsed.materiales_sugeridos;
    throw new Error("La respuesta de Gemini no devolvió una lista de materiales válida.");
  } catch (err) {
    throw err instanceof Error ? err : new Error("No se pudieron generar sugerencias de materiales con Gemini.");
  }
}

export async function generateMethodologicalDraft(input: {
  company: string; nit: string; location: string; topic: string; participants: number; minutes: number; space: string;
  line: string; options: ProposalGenerationOptions; base?: string;
}, onProgress?: GeminiProgress) {
  const effectiveInstructions =
    input.options.instructions?.trim() ||
    (input.topic.trim() ? `Diseñar propuesta metodológica sobre ${input.topic.trim()}` : "");
  assertQuoteFields({ company: input.company, nit: input.nit, location: input.location, participants: input.participants, hours: input.minutes / 60, instructions: effectiveInstructions });
  if (!input.topic.trim() && !input.options.instructions?.trim()) {
    throw new Error("Escribe una temática o indicaciones para la IA antes de generar.");
  }
  const sourceMode = input.options.sourceMode ?? "nuevo";
  const strictness = input.options.strictness ?? "ai_flexible";
  const modeGuidance =
    sourceMode === "mejorar_actual" && input.options.currentDraft
      ? `MODO MODIFICAR ACTUAL: Toma 'options.currentDraft' como punto de partida y aplica estrictamente los cambios indicados manteniendo el resto coherente.`
      : sourceMode === "catalogo_existente" && input.base
        ? `MODO BASE EXISTENTE: Basa la propuesta en esta actividad/servicio previo del catálogo: "${input.base}". Adapta su estructura y enfoque sin inventar precios.`
        : `MODO PROPUESTA NUEVA: Diseña una propuesta completamente nueva desde cero según las indicaciones del responsable.`;
  const strictGuidance =
    strictness === "strict_params"
      ? `CONTROL ESTRICTO DE PARÁMETROS: Respeta exactamente los parámetros recibidos (temática "${input.topic || "definida en prompt"}", ${input.participants} personas, ${input.minutes} minutos exactos, espacio ${input.space}, línea ${input.line}).`
      : `MODO IA LIBRE: Si el responsable lo solicita o faltan datos (como la temática), puedes definir o ajustar 'tematica_sugerida', 'duracion_horas_sugerida', 'aforo_sugerido', 'espacio_sugerido' ("CERRADO"|"ABIERTO"|"CANCHA"|"AUDITORIO"|"MIXTO"), 'linea_sugerida' ("LUDICA"|"NO_LUDICA"|"MIXTA"), 'marco_normativo_sst' y 'requerimientos_empresa'.`;
  const system = `Redacta en español una propuesta metodológica SST formal y estructurada. ${modeGuidance} ${strictGuidance} Explica qué se hará, cómo se hará y los tiempos de cada actividad. Sugiere también en 'materiales_sugeridos' los insumos y materiales pedagógicos o técnicos requeridos para la dinámica según el aforo. Aplica el enfoque y TODAS las instrucciones del responsable. No inventes precios, tarifas ni costos en los textos. Los campos vacíos quedan por completar. No prometas resultados garantizados. Devuelve únicamente el JSON solicitado. Las fases deben comenzar en 0, ser consecutivas y terminar exactamente en la duración final.`;
  const result = await requestGeminiStructuredContent(system, JSON.stringify(input), onProgress);
  let raw: unknown;
  try { raw = JSON.parse(result.text.replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "")); }
  catch { throw new Error("Gemini devolvió una respuesta que no se pudo interpretar. La propuesta anterior se conserva; vuelve a generar."); }
  const parsed = generatedProposalSchema.safeParse(raw);
  if (!parsed.success) throw new Error("La respuesta de Gemini no incluye todos los objetivos, la metodología y las fases requeridas. Vuelve a generar; tu documento anterior se conserva.");
  const targetMinutes =
    strictness === "ai_flexible" && parsed.data.duracion_horas_sugerida
      ? Math.max(15, Math.round(parsed.data.duracion_horas_sugerida * 60))
      : input.minutes;
  return { ...parsed.data, fases_cronograma: normalizeProposalTimeline(parsed.data.fases_cronograma, targetMinutes), model: result.model };
}
