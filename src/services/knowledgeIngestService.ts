import { captureAccountGuard } from "../lib/accountStorage";
import { appStorage as localStorage } from "../lib/accountStorage";
// ========================================================================================
// SIGGY SST ENTERPRISE v4.5 — INGESTA DE DOCUMENTOS BASE / FEW-SHOT PARA APRENDIZAJE RAG
// Procesa ejemplos de cotizaciones previas, propuestas comerciales y fichas técnicas SST
// ========================================================================================

import { requestGeminiJson } from "./geminiClient";
import { documentParts } from "./documentVisionService";

export interface KnowledgeDocument {
  id: string;
  nombreArchivo: string;
  tipo: "PROPUESTA_HISTORICA" | "FICHA_TECNICA" | "PLANTILLA_CLIENTE";
  resumenMetodologico: string;
  textoClaveExtraido: string;
  fechaIngesta: string;
}

const STORAGE_KNOWLEDGE_KEY = "siggy_sst_knowledge_base";
const DEMO_KNOWLEDGE_IDS = new Set([
  "solprosig-fs-001",
  "solprosig-fs-002",
  "solprosig-fs-003",
  "solprosig-fs-004",
  "solprosig-fs-005",
]);

export const SOLPROSIG_FEW_SHOT_KNOWLEDGE: KnowledgeDocument[] = [];

export function getLocalKnowledgeBase(): KnowledgeDocument[] {
  try {
    const raw = localStorage.getItem(STORAGE_KNOWLEDGE_KEY);
    const parsed: KnowledgeDocument[] = raw ? JSON.parse(raw) : [];
    const clean = Array.isArray(parsed)
      ? parsed.filter((doc) => !DEMO_KNOWLEDGE_IDS.has(String(doc?.id || "")))
      : [];
    if (Array.isArray(parsed) && clean.length !== parsed.length) {
      localStorage.setItem(STORAGE_KNOWLEDGE_KEY, JSON.stringify(clean));
    }
    return clean;
  } catch {
    return [];
  }
}

export function saveLocalKnowledgeDocument(doc: KnowledgeDocument): void {
  try {
    const current = getLocalKnowledgeBase();
    const updated = [doc, ...current.filter((d) => d.id !== doc.id)];
    localStorage.setItem(STORAGE_KNOWLEDGE_KEY, JSON.stringify(updated));
  } catch {
    throw new Error("No se pudo conservar el documento en este navegador. Libera espacio y vuelve a intentarlo.");
  }
}

/**
 * Lee un archivo de ejemplo (PDF, PPTX, DOCX, imagen) y extrae sus patrones de redacción y metodología SST
 */
export async function ingestExampleDocument(
  file: File
): Promise<{ success: boolean; document?: KnowledgeDocument; error?: string }> {
  const assertAccount = captureAccountGuard();
  try {
    const parts = await documentParts(file);
    assertAccount();

    const promptText = `
Eres el Arquitecto Pedagógico SST de SIGGY Enterprise.
Analiza este documento de ejemplo real que la empresa utiliza para sus propuestas SST (Decreto 1072 de 2015, ARL SURA, etc.).

Extrae los patrones de redacción, estructura metodológica, términos clave y objetivos que usa la empresa.
Responde ÚNICAMENTE con un JSON en este formato:
{
  "tipo": "PROPUESTA_HISTORICA",
  "resumenMetodologico": "resumen en 2 o 3 líneas del estilo de dinámicas, cronogramas y vocabulario detectado",
  "textoClaveExtraido": "extracto de los mejores párrafos y frases clave del documento para usarlos como referencia directa"
}
`;

    const parsed = await requestGeminiJson("Extrae únicamente contenido presente en el documento. No inventes párrafos ni patrones ausentes.", [{ text: promptText }, ...parts]);
    assertAccount();
    if (!parsed?.resumenMetodologico?.trim() || !parsed?.textoClaveExtraido?.trim()) throw new Error("No se pudo extraer contenido útil del documento.");
    const newDoc: KnowledgeDocument = {
      id: "doc_" + Date.now(),
      nombreArchivo: file.name,
      tipo: parsed.tipo || "PROPUESTA_HISTORICA",
      resumenMetodologico: parsed.resumenMetodologico || "Estilo de propuesta SST extraído.",
      textoClaveExtraido: parsed.textoClaveExtraido || "",
      fechaIngesta: new Date().toLocaleDateString("es-CO"),
    };

    saveLocalKnowledgeDocument(newDoc);
    return { success: true, document: newDoc };
  } catch (err: unknown) {
    assertAccount();
    return {
      success: false,
      error: `Error ingiriendo archivo: ${err instanceof Error ? err.message : String(err)}`,
    };
  }
}
