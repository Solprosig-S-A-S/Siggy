import { priceFromDirectCost } from "../../supabase/functions/_shared/quotationBudgetGate.ts";
import type { BatchRowItem } from "../components/ModuloBatchSura";
import { CotizacionGuardadaRecord, DinamicaRagItem } from "../types/enterprise";
import { normalizeProposalTimeline } from "./proposalStructure";
import { updateQuoteProposal } from "./quoteDraftService";

export function batchRowToQuote(row: BatchRowItem, catalog: DinamicaRagItem[]): CotizacionGuardadaRecord {
  const activity = catalog.find(item => item.id === row.dinamicaId);
  if (!activity) throw new Error(`La experiencia de ${row.consecutivo} ya no está en el catálogo. Revisa la fila.`);
  const subtotalOperativo = row.honorarios + row.insumosDomicilio + row.transporteFijo;
  const { margenPorcentaje, valorMargen, baseGravable, ivaPorcentaje, valorIva, totalPropuesta } =
    priceFromDirectCost(subtotalOperativo, row.canal);
  const quote: CotizacionGuardadaRecord = {
    id: crypto.randomUUID(), codigo_consecutivo: row.consecutivo, empresa_nombre: row.empresaNombre, empresa_nit: row.nit,
    contacto_email: row.emailEmpresa, gestor_sura_email: "", canal: row.canal,
    nombre_arl: row.nombreArl || (row.canal === "ARL_SURA" ? "ARL" : undefined),
    linea_operativa: row.linea === "NO_LUDICA" ? "TECNICA_HIGIENE" : "LUDICA_VIVENCIAL",
    tematica: row.tematica, espacio: row.espacio, aforo: row.aforo, duracion_horas: row.horas, municipio_destino: row.municipio,
    facilitador_id: "", facilitador_nombre: "",
    propuesta_tecnica_payload: { ...(row.route?{ubicacion_actividad:row.route.destination,origen_transporte:row.route.origin}:{}),dinamica_origen_id: activity.id, empresa_usuaria: { razon_social: row.empresaNombre, nit: row.nit, municipio_ejecucion: row.municipio, aforo_estimado: row.aforo, espacio_intervenido: row.espacio, duracion_total_horas: row.horas } },
    propuesta_economica_payload: { tarifaHora: row.canal === "ARL_SURA" ? activity.tarifa_hora_sura : activity.tarifa_hora_particular,
      subtotalHonorarios: row.honorarios, subtotalInsumos: row.insumosDomicilio, costoTransporte: row.transporteFijo,
      subtotalOperativo, margenPorcentaje, valorMargen, baseGravable, ivaPorcentaje, valorIva, totalPropuesta },
    subtotal_honorarios: row.honorarios, subtotal_insumos: row.insumosDomicilio, costo_transporte: row.transporteFijo,
    iva_porcentaje: ivaPorcentaje, total_propuesta: totalPropuesta, firewall_precios_verificado: false, hash_integridad_firewall: "",
    estado: "BORRADOR_IA", creado_en: new Date().toISOString(),
  };
  return updateQuoteProposal(quote, { title: activity.titulo, objective: activity.objetivo_pedagogico, specificObjectives: [], methodology: activity.descripcion_metodologica,
    expectedImpact: "", legalReference: activity.normativa_sst_referencia ?? "", requirements: activity.requerimientos_empresa ?? [],
    phases: activity.fases_cronograma?.length ? normalizeProposalTimeline(activity.fases_cronograma, Math.round(row.horas * 60)) : [] });
}
