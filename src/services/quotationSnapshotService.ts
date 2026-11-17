import type { CotizacionGuardadaRecord, InsumoHomologado, RolSistema, TipoLineaMisional, TipoEspacio } from "../types/enterprise";
import type { StructuredProposalDraft } from "../types/proposal";
import type { DualDocumentCompilerInput } from "../../supabase/functions/_shared/pdfCompiler.ts";
import { canSeeEconomics } from "../../supabase/functions/_shared/accessControl.ts";
import { updateQuoteProposal } from "./quoteDraftService";

export interface QuotationSnapshotContext {
  input: DualDocumentCompilerInput;
  role: RolSistema;
  line: TipoLineaMisional;
  topic: string;
  supplies: Array<InsumoHomologado & { cantidad: number; subtotal: number }>;
}
function record(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};
}
/** Pure composition. Storage, access checks and user notifications stay at their boundaries. */
export function composeQuotationSnapshot(stored: CotizacionGuardadaRecord, draft: StructuredProposalDraft, context: QuotationSnapshotContext): CotizacionGuardadaRecord {
  const updated = updateQuoteProposal(stored, draft), { input, role, line, topic, supplies } = context;
  const technical = updated.propuesta_tecnica_payload, economic = updated.propuesta_economica_payload, financial = input.liquidacion;
  const resolvedArl = input.canal === "ARL_SURA" ? (input.nombreArl || stored.nombre_arl || "ARL SURA") : undefined;
  const canRecalculate = Boolean(input.dinamica.id && input.zonaTransporte.id && financial.tarifaHora > 0 && Number.isFinite(financial.totalPropuesta));
  return {
    ...updated, activity_location: input.activityLocation, empresa_nombre: input.empresaNombre, empresa_nit: input.empresaNit,
    contacto_email: input.contactoEmail, gestor_sura_email: input.gestorSuraEmail,
    nombre_arl: resolvedArl,
    canal: input.canal, tematica: topic,
    espacio: input.espacio as TipoEspacio, aforo: input.aforo, duracion_horas: input.duracionHoras, municipio_destino: input.municipioDestino,
    facilitador_id: input.facilitador.id, facilitador_nombre: input.facilitador.nombre_completo,
    propuesta_tecnica_payload: { ...technical, nombre_arl: resolvedArl, ubicacion_actividad: input.activityLocation, dinamica_origen_id: input.dinamica.id,
      empresa_usuaria: { ...record(technical.empresa_usuaria), razon_social: input.empresaNombre, nit: input.empresaNit, municipio_ejecucion: input.municipioDestino,
        espacio_intervenido: input.espacio, aforo_estimado: input.aforo, duracion_total_horas: input.duracionHoras } },
    ...(canRecalculate ? {
      requires_financial_review: !canSeeEconomics(role, line),
      propuesta_economica_payload: { ...economic, ...financial, canal_comercial: input.canal, nombre_arl: resolvedArl,
        desglose_honorarios: { ...record(economic.desglose_honorarios), horas_cotizadas: input.duracionHoras, tarifa_hora_aplicada: financial.tarifaHora, factor_aforo_aplicado: financial.factorAforo, subtotal_honorarios: financial.subtotalHonorarios },
        desglose_insumos_domicilio: { ...record(economic.desglose_insumos_domicilio), items_valorizados: supplies.map(item => ({ sku: item.sku, nombre_insumo: item.nombre_insumo, cantidad: item.cantidad, costo_unitario: item.costo_unitario, subtotal_item: item.subtotal })), subtotal_insumos: financial.subtotalInsumos },
        desglose_transporte_parametrico: { ...record(economic.desglose_transporte_parametrico), municipio_destino: input.municipioDestino, codigo_zona: input.zonaTransporte.codigo_zona, proveedor_transporte: input.zonaTransporte.proveedor_transporte_nombre, costo_total_transporte: financial.costoTransporte },
        liquidacion_final: { subtotal_operativo: financial.subtotalOperativo, margen_comercial_porcentaje: financial.margenPorcentaje, valor_margen_comercial: financial.valorMargen, base_gravable: financial.baseGravable, iva_porcentaje: financial.ivaPorcentaje, valor_iva: financial.valorIva, total_neto_pagar: financial.totalPropuesta },
      },
      subtotal_honorarios: financial.subtotalHonorarios, subtotal_insumos: financial.subtotalInsumos, costo_transporte: financial.costoTransporte,
      iva_porcentaje: financial.ivaPorcentaje, total_propuesta: financial.totalPropuesta,
    } : {}),
  };
}
