import type { DinamicaRagItem } from "../types/enterprise";
import { activityText, formatSource, sourceActivities } from "../services/experienceLibrary";

// Los originales no confirman aforo, tarifas, materiales incluidos ni tiempos de otra jornada.
export const SOLPROSIG_BANCO_RAG: DinamicaRagItem[] = sourceActivities.map((rows, i) => {
  const theme = [...new Set(rows.map(row => row.theme))].join(" · ");
  return {
    id: "rag-solprosig-" + String(i + 1).padStart(3, "0"),
    codigo_dinamica: formatSource(i + 1),
    linea: "LUDICA_VIVENCIAL",
    titulo: rows.map(row => row.name).join(" + "),
    tematica: theme,
    tematica_sst: theme,
    descripcion_metodologica: activityText(rows),
    objetivo_pedagogico: "Aplicar decisiones preventivas en situaciones de " + theme.toLowerCase() + ".",
  };
});
