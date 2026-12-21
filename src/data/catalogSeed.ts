import { SOLPROSIG_BANCO_RAG } from "./solprosigBancoRag";
import type { DinamicaRagItem } from "../types/enterprise";

export const BANCO_RAG_SEED = import.meta.env?.MODE === "qa" ? [] : SOLPROSIG_BANCO_RAG;

// Sustituye solo la extracción automática antigua. Respeta las fichas del equipo y
// los recursos vinculados. Una cotización ya guardada conserva su propia copia.
export function refreshCatalogReferences(rows: DinamicaRagItem[]) {
  const references = new Map(BANCO_RAG_SEED.map(row => [row.codigo_dinamica, row]));
  return rows.map(row => {
    const reference = references.get(row.codigo_dinamica);
    if (!reference || row.linea !== reference.linea ||
      row.fases_cronograma?.[0]?.fase !== "Encuadre Pedagógico y Sensibilización" ||
      row.fases_cronograma?.[1]?.descripcion_vivencial !== row.descripcion_metodologica?.slice(0, 350).trim()) return row;
    return { ...row, ...reference, id: row.id, fases_cronograma: [], materiales_incluidos: [],
      requerimientos_empresa: [], aforo_minimo: undefined, aforo_maximo: undefined,
      duracion_sugerida_min: undefined, duracion_minutos: undefined, espacio_requerido: undefined,
      espacio_recomendado: undefined, normativa_sst_referencia: undefined, embedding: undefined };
  });
}
