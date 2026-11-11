import type { BatchRowItem } from "../components/ModuloBatchSura";
import { CotizacionGuardadaRecord, DinamicaRagItem } from "../types/enterprise";
import { normalizeProposalTimeline } from "./proposalStructure";
import { updateQuoteProposal } from "./quoteDraftService";

export function batchRowToQuote(row: BatchRowItem, catalog: DinamicaRagItem[]): CotizacionGuardadaRecord {
  const activity = catalog.find(item => item.id === row.dinamicaId);
  if (!activity) throw new Error(`La experiencia de ${row.consecutivo} ya no está en el catálogo. Revisa la fila.`);
  const subtotalOperativo = row.honorarios + row.insumosDomicilio + row.transporteFijo;
  const margenPorcentaje = row.canal === "ARL_SURA" ? 18 : 28;
  const valorMargen = Math.round(subtotalOperativo * margenPorcentaje / 100);
  const baseGravable = subtotalOperativo + valorMargen;
  const valorIva = Math.round(baseGravable * row.ivaPct / 100);
  const quote: CotizacionGuardadaRecord = {
    id: crypto.randomUUID(), codigo_consecutivo: row.consecutivo, empresa_nombre: row.empresaNombre, empresa_nit: row.nit,
    contacto_email: row.emailEmpresa, gestor_sura_email: "", canal: row.canal,
    nombre_arl: row.nombreArl || (row.canal === "ARL_SURA" ? "ARL SURA" : undefined),
    linea_operativa: row.linea === "NO_LUDICA" ? "TECNICA_HIGIENE" : "LUDICA_VIVENCIAL",
    tematica: row.tematica, espacio: row.espacio, aforo: row.aforo, duracion_horas: row.horas, municipio_destino: row.municipio,
    facilitador_id: "", facilitador_nombre: "",
    propuesta_tecnica_payload: { dinamica_origen_id: activity.id, empresa_usuaria: { razon_social: row.empresaNombre, nit: row.nit, municipio_ejecucion: row.municipio, aforo_estimado: row.aforo, espacio_intervenido: row.espacio, duracion_total_horas: row.horas } },
    propuesta_economica_payload: { tarifaHora: row.canal === "ARL_SURA" ? activity.tarifa_hora_sura : activity.tarifa_hora_particular,
      subtotalHonorarios: row.honorarios, subtotalInsumos: row.insumosDomicilio, costoTransporte: row.transporteFijo,
      subtotalOperativo, margenPorcentaje, valorMargen, baseGravable, ivaPorcentaje: row.ivaPct, valorIva, totalPropuesta: row.totalPropuesta },
    subtotal_honorarios: row.honorarios, subtotal_insumos: row.insumosDomicilio, costo_transporte: row.transporteFijo,
    iva_porcentaje: row.ivaPct, total_propuesta: row.totalPropuesta, firewall_precios_verificado: false, hash_integridad_firewall: "",
    estado: "BORRADOR_IA", creado_en: new Date().toISOString(),
  };
  return updateQuoteProposal(quote, { title: activity.titulo, objective: activity.objetivo_pedagogico, specificObjectives: [], methodology: activity.descripcion_metodologica,
    expectedImpact: "", legalReference: activity.normativa_sst_referencia ?? "", requirements: activity.requerimientos_empresa ?? [],
    phases: activity.fases_cronograma?.length ? normalizeProposalTimeline(activity.fases_cronograma, Math.round(row.horas * 60)) : [] });
}
