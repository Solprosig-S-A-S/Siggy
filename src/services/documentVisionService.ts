// ========================================================================================
// SIGGY SST ENTERPRISE v4.5 — SERVICIO MULTIMODAL DE ANÁLISIS DE ARCHIVOS REALES (AI VISION)
// Procesa: Planillas PILA (PDF/Imágenes), Fotos de Inspección en Campo y Documentos SST
// ========================================================================================

import { requestGeminiJson, GeminiPart } from "./geminiClient";
import { z } from "zod";

export interface AnalyzedPilaDocument {
  tipoDocumento: "PLANILLA_PILA" | "CERTIFICADO_ARL" | "INSPECCION_CAMPO" | "DOCUMENTO_SST";
  numeroPlanilla?: string;
  nombreCotizante?: string;
  documentoIdentidad?: string;
  periodoLiquidado?: string;
  epsReportada?: string;
  arlReportada?: string;
  claseRiesgo?: string;
  diasCotizados?: number;
  ibcReportado?: number;
  totalPagado?: number;
  fechaPago?: string;
  estadoPagoDetectado: "PAGADA" | "MORA" | "DESCONOCIDO";
  esValidaSST: boolean;
  observacionesAuditoria: string;
  confianzaAnalisis: number; // 0 - 100%
}

export interface AnalyzedFieldPhoto {
  tipo: "INSPECCION_CAMPO" | "EVIDENCIA_EPP" | "CONDICION_INSEGURA";
  descripcionVisual: string;
  hallazgosSST: string[];
  nivelRiesgo: "BAJO" | "MEDIO" | "ALTO" | "CRITICO";
  cumpleNorma: boolean;
  recomendacionesInmediatas: string[];
}

/**
 * Convierte un File a Base64 puro para enviar al modelo de visión
 */
export async function fileToBase64(file: File): Promise<string> {
  if (!file.size || file.size > 10 * 1024 * 1024) throw new Error("Selecciona un archivo válido de hasta 10 MB para el análisis con IA.");
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = reader.result as string;
      const base64 = result.includes(",") ? result.split(",")[1] : result;
      resolve(base64);
    };
    reader.onerror = (err) => reject(err);
    reader.readAsDataURL(file);
  });
}

export async function documentParts(file: File): Promise<GeminiPart[]> {
  if (!file.size || file.size > 10 * 1024 * 1024) throw new Error("Selecciona un archivo válido de hasta 10 MB.");
  if (file.type === "text/plain" || file.name.toLowerCase().endsWith(".txt")) return [{ text: await file.text() }];
  const mimeType = file.type || (file.name.toLowerCase().endsWith(".pdf") ? "application/pdf" : "");
  if (!["application/pdf", "image/png", "image/jpeg", "image/webp"].includes(mimeType)) throw new Error("Este análisis admite PDF, JPG, PNG, WebP o TXT. Si tienes un documento o una presentación, conviértelo a PDF.");
  return [{ inlineData: { mimeType, data: await fileToBase64(file) } }];
}

const optionalText = z.string().optional();
const documentAnalysisSchema = z.object({
  tipoDocumento: z.enum(["PLANILLA_PILA", "CERTIFICADO_ARL", "INSPECCION_CAMPO", "DOCUMENTO_SST"]),
  numeroPlanilla: optionalText, nombreCotizante: optionalText, documentoIdentidad: optionalText, periodoLiquidado: optionalText,
  epsReportada: optionalText, arlReportada: optionalText, claseRiesgo: optionalText, fechaPago: optionalText,
  diasCotizados: z.number().finite().nonnegative().optional(), ibcReportado: z.number().finite().nonnegative().optional(), totalPagado: z.number().finite().nonnegative().optional(),
  estadoPagoDetectado: z.enum(["PAGADA", "MORA", "DESCONOCIDO"]), esValidaSST: z.boolean(), observacionesAuditoria: z.string().min(1), confianzaAnalisis: z.number().min(0).max(100),
});
const photoAnalysisSchema = z.object({ tipo: z.enum(["INSPECCION_CAMPO", "EVIDENCIA_EPP", "CONDICION_INSEGURA"]), descripcionVisual: z.string().min(1), hallazgosSST: z.array(z.string()), nivelRiesgo: z.enum(["BAJO", "MEDIO", "ALTO", "CRITICO"]), cumpleNorma: z.boolean(), recomendacionesInmediatas: z.array(z.string()) });

/**
 * Invoca el motor de visión y análisis de documentos usando la API Key configurada
 */
export async function analyzeDocumentWithAI(
  file: File,
  tipoAnalisis: "PILA" | "INSPECCION" | "AUTO" = "AUTO"
): Promise<{ success: boolean; data?: AnalyzedPilaDocument | AnalyzedFieldPhoto; rawText?: string; error?: string }> {
  try {
    const parts = await documentParts(file);

    const promptText = `
Eres el Auditor Experto SST del Sistema SIGGY Enterprise en Colombia (Decreto 1072 de 2015, Resolución 0312 de 2019, PILA Decreto 1990 de 2016).
Analiza este documento o fotografía que te adjunto.

Si es una PLANILLA DE SEGURIDAD SOCIAL (PILA / SOI / MiPlanilla / Aportes en Línea / Asopagos):
Extrae en formato JSON estricto:
{
  "tipoDocumento": "PLANILLA_PILA",
  "numeroPlanilla": "número de planilla o comprobante",
  "nombreCotizante": "nombre completo del facilitador o trabajador",
  "documentoIdentidad": "cédula o NIT",
  "periodoLiquidado": "mes y año de cotización",
  "epsReportada": "nombre de la EPS",
  "arlReportada": "nombre de la ARL (ej. ARL SURA)",
  "claseRiesgo": "Riesgo I, II, III, IV o V",
  "diasCotizados": 30,
  "ibcReportado": valor numérico,
  "totalPagado": valor numérico total,
  "fechaPago": "fecha en que se pagó la planilla",
  "estadoPagoDetectado": "PAGADA" | "MORA" | "DESCONOCIDO",
  "esValidaSST": true | false,
  "observacionesAuditoria": "resumen técnico del cumplimiento legal y vigencia para trabajar en sede",
  "confianzaAnalisis": 95
}

Si es una FOTO DE INSPECCIÓN DE CAMPO, EPP O DINÁMICA VIVENCIAL:
Extrae en formato JSON estricto:
{
  "tipo": "INSPECCION_CAMPO",
  "descripcionVisual": "descripción de lo que se observa en la imagen",
  "hallazgosSST": ["hallazgo 1", "hallazgo 2"],
  "nivelRiesgo": "BAJO" | "MEDIO" | "ALTO" | "CRITICO",
  "cumpleNorma": true | false,
  "recomendacionesInmediatas": ["recomendación técnica 1", "recomendación 2"]
}

Responde ÚNICAMENTE con el bloque JSON parseable, sin introducciones ni markdown extra.
`;

    const raw = await requestGeminiJson("Analiza solo lo visible en el archivo. No inventes datos. Si algo no consta, omítelo. Usa DESCONOCIDO para pagos que no puedas confirmar. El análisis es una ayuda y no acredita cumplimiento legal.", [{ text: `${promptText}\nTipo de análisis solicitado: ${tipoAnalisis}` }, ...parts]);
    const parsed = (tipoAnalisis === "PILA" || raw?.tipoDocumento ? documentAnalysisSchema : photoAnalysisSchema).safeParse(raw);
    if (!parsed.success) throw new Error("La IA no devolvió todos los datos requeridos o devolvió tipos incorrectos. Revisa el archivo y vuelve a analizarlo.");
    return { success: true, data: parsed.data, rawText: JSON.stringify(parsed.data) };
  } catch (err: unknown) {
    return {
      success: false,
      error: `Excepción procesando archivo: ${err instanceof Error ? err.message : String(err)}`,
    };
  }
}

