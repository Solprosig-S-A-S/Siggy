import type { CotizacionGuardadaRecord, InsumoHomologado, RolSistema, TipoLineaMisional, TipoEspacio } from "../types/enterprise";
import type { StructuredProposalDraft } from "../types/proposal";
import type { DualDocumentCompilerInput } from "../../supabase/functions/_shared/pdfCompiler.ts";
import { canSeeEconomics } from "../../supabase/functions/_shared/accessControl.ts";
import { transportDestinationKey } from "../../supabase/functions/_shared/location.ts";
import { updateQuoteProposal } from "./quoteDraftService";

import { budgetCosts, invalidateMovedTransport, readQuoteBudget, readRequestedQuoteRows, repriceBudgetStaff, type QuoteBudget, type RequestedQuoteRow } from "./quoteBudget";

export interface QuotationSnapshotContext {
  input: DualDocumentCompilerInput;
  budget?: QuoteBudget | null;
  role: RolSistema;
  line: TipoLineaMisional;
  topic: string;
  experienceIds?: string[];
  supplies: Array<Pick<InsumoHomologado, "sku" | "nombre_insumo" | "costo_unitario" | "proveedor_principal"> & { cantidad: number; subtotal: number }>;
}
export function budgetGenerationKey(plan: QuoteBudget, input: DualDocumentCompilerInput, topic: string, line: TipoLineaMisional): string {
  const rows = plan.rows.map(row => {
    const fields = [row.kind, row.description, row.category, row.quantity, row.unitCost, row.group, row.shift, row.level];
    if (row.staff) return [...fields, row.staff.minutes, row.staff.hourlyRate];
    return row.transportOrigin ? [...fields, transportDestinationKey(row.transportOrigin)] : fields;
  });
  const fields = [rows, ...(plan.coverage ? [plan.coverage] : []),
    input.canal, input.empresaNombre, input.empresaNit, topic, line, input.aforo, input.duracionHoras, input.espacio, input.municipioDestino,
    input.activityLocation?.latitude, input.activityLocation?.longitude];
  return JSON.stringify(plan.experience ? [...fields, plan.experience] : fields);
}

function record(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};
}

export function composeManualTechnicalQuote(stored: CotizacionGuardadaRecord | undefined, draft: StructuredProposalDraft, context: QuotationSnapshotContext): CotizacionGuardadaRecord {
  if (context.line !== "TECNICA_HIGIENE") throw new Error("Selecciona una propuesta técnica.");
  return composeBudgetedDraft(stored,draft,context);
}

export function composeBudgetedDraft(stored: CotizacionGuardadaRecord | undefined, draft: StructuredProposalDraft, context: QuotationSnapshotContext): CotizacionGuardadaRecord {
  const { input, role, line, topic } = context;
  const budget = repriceBudgetStaff(invalidateMovedTransport(context.budget ?? null, input.activityLocation ?? null), input.duracionHoras);
  if (!canSeeEconomics(role, line) || !budget?.reviewed || !budgetCosts(budget, input.canal).valid)
    throw new Error("Confirma el presupuesto antes de vincularlo al documento.");
  if (stored && (stored.estado !== "BORRADOR_IA" || stored.linea_operativa !== line)) throw new Error("Abre un borrador editable de la misma línea.");
  if (!input.empresaNombre.trim() || !input.empresaNit.trim() || !topic.trim())
    throw new Error("Completa empresa, NIT y temática para identificar la cotización.");
  if (!draft.title.trim() || !draft.objective.trim() || !draft.methodology.trim() || !draft.phases.length)
    throw new Error("Completa título, objetivo, metodología y al menos una fase del cronograma.");
  const base = stored ?? emptyQuotationDraft(context);
  const quote = composeQuotationSnapshot({
    ...base, linea_operativa: line,
    propuesta_tecnica_payload: { ...base.propuesta_tecnica_payload, flujo_presupuesto: true, linea_misional: line },
    propuesta_economica_payload: { ...base.propuesta_economica_payload, matriz_generada: budgetGenerationKey(budget, input, topic, line) },
  }, draft, context);
  if (!quote.firewall_precios_verificado) throw new Error("Revisa los importes detectados en la propuesta metodológica.");
  return quote;
}

function emptyQuotationDraft({ input, line, topic }: QuotationSnapshotContext): CotizacionGuardadaRecord {
  const id = crypto.randomUUID();
  const prefix = input.canal === "PARTICULAR" ? "PART" : input.nombreArl?.replace(/^ARL[\s_]*/i, "").replace(/[^a-z0-9]/gi, "").slice(0, 4).toUpperCase() || "ARL";
  return {
    id, codigo_consecutivo: input.consecutivo || `COT-${prefix}-${id.slice(0, 8).toUpperCase()}`, creado_en: new Date().toISOString(),
    estado: "BORRADOR_IA", empresa_nombre: input.empresaNombre, empresa_nit: input.empresaNit, contacto_email: input.contactoEmail,
    canal: input.canal, linea_operativa: line, tematica: topic, espacio: input.espacio as TipoEspacio, aforo: input.aforo,
    duracion_horas: input.duracionHoras, municipio_destino: input.municipioDestino, facilitador_id: "", facilitador_nombre: "",
    propuesta_tecnica_payload: {}, propuesta_economica_payload: {}, subtotal_honorarios: 0, subtotal_insumos: 0,
    costo_transporte: 0, iva_porcentaje: 0, total_propuesta: 0, firewall_precios_verificado: false, hash_integridad_firewall: "",
  };
}

export function composeLudicaDraft(stored: CotizacionGuardadaRecord | undefined, draft: StructuredProposalDraft, context: QuotationSnapshotContext, quantities: RequestedQuoteRow[], ludicAccess=false): CotizacionGuardadaRecord {
  const { input, line, role, topic } = context;
  if ((role !== "ludica_vivencial" && !(role==="admin_operaciones" && ludicAccess)) || line !== "LUDICA_VIVENCIAL" ||
      (stored && (stored.estado !== "BORRADOR_IA" || stored.linea_operativa !== line))) {
    throw new Error("Abre un borrador editable de Línea A antes de guardar.");
  }
  if (!input.empresaNombre.trim() || !input.empresaNit.trim() || !topic.trim()) {
    throw new Error("Completa empresa, NIT y temática para guardar el borrador.");
  }
  const cleaned = readRequestedQuoteRows(quantities).map(row => ({ ...row, description: row.description.trim() }));
  if (cleaned.length !== quantities.length || cleaned.some(row => !row.description || row.quantity === null)) {
    throw new Error("Completa la descripción y la cantidad de cada recurso.");
  }
  const base = stored ?? emptyQuotationDraft(context);
  const quote = composeQuotationSnapshot({
    ...base,
    propuesta_tecnica_payload: { ...base.propuesta_tecnica_payload, flujo_presupuesto: true, linea_misional: line, cantidades_ludica: cleaned },
  }, draft, { ...context, supplies: [], budget: null });
  if (!quote.firewall_precios_verificado) throw new Error("Revisa los importes detectados en la propuesta metodológica.");
  // Quantities are a request for review, never a replacement for the priced matrix.
  return {
    ...quote, quantitiesOnly: true, requires_financial_review: true,
    facilitador_id: base.facilitador_id, facilitador_nombre: base.facilitador_nombre,
    propuesta_economica_payload: base.propuesta_economica_payload,
  };
}
/** Pure composition. Storage, access checks and user notifications stay at their boundaries. */
export function composeQuotationSnapshot(stored: CotizacionGuardadaRecord, draft: StructuredProposalDraft, context: QuotationSnapshotContext): CotizacionGuardadaRecord {
  const storedBudget = readQuoteBudget(stored.propuesta_economica_payload?.matriz_presupuesto);
  const planningDraft = stored.propuesta_tecnica_payload.flujo_presupuesto === true;
  if ((storedBudget || planningDraft) && (stored.estado === "DESPACHADO" || stored.estado === "EJECUTADO_AUDITADO")) return stored;
  const updated = updateQuoteProposal(stored, draft), { input, role, line, topic, supplies } = context;
  const technical = updated.propuesta_tecnica_payload, economic = updated.propuesta_economica_payload;
  const resolvedArl = input.canal === "ARL_SURA" ? (input.nombreArl || stored.nombre_arl || "ARL") : undefined;
  const budget = canSeeEconomics(role, line) ? repriceBudgetStaff(invalidateMovedTransport(context.budget ?? null, input.activityLocation ?? null), input.duracionHoras) : null;
  const pricedBudget = budget ? budgetCosts(budget, input.canal) : null;
  const financial = pricedBudget?.financial ?? input.liquidacion;
  const canRecalculate = budget ? true : !storedBudget && !planningDraft && Boolean(input.dinamica.id && input.zonaTransporte.id && financial.tarifaHora > 0 && Number.isFinite(financial.totalPropuesta));
  return {
    ...updated, quantitiesOnly: undefined, activity_location: input.activityLocation, empresa_nombre: input.empresaNombre, empresa_nit: input.empresaNit,
    contacto_email: input.contactoEmail, gestor_sura_email: input.gestorSuraEmail,
    nombre_arl: resolvedArl,
    canal: input.canal, linea_operativa: line, tematica: topic,
    espacio: input.espacio as TipoEspacio, aforo: input.aforo, duracion_horas: input.duracionHoras, municipio_destino: input.municipioDestino,
    facilitador_id: planningDraft ? "" : input.facilitador.id, facilitador_nombre: planningDraft ? "" : input.facilitador.nombre_completo,
    propuesta_tecnica_payload: { ...technical, linea_misional: line, ...(budget ? { equipo_previsto: input.equipoPrevisto ?? [] } : {}), nombre_arl: resolvedArl, ubicacion_actividad: input.activityLocation, dinamica_origen_id: input.dinamica.id,
      ...(line === "LUDICA_VIVENCIAL" && stored.estado === "BORRADOR_IA" && context.experienceIds !== undefined
        ? { solicitud_generacion: { ...record(technical.solicitud_generacion), experienceIds: context.experienceIds } } : {}),
      empresa_usuaria: { ...record(technical.empresa_usuaria), razon_social: input.empresaNombre, nit: input.empresaNit, municipio_ejecucion: input.municipioDestino,
        espacio_intervenido: input.espacio, aforo_estimado: input.aforo, duracion_total_horas: input.duracionHoras } },
    ...(canRecalculate ? {
      requires_financial_review: budget ? !budget.reviewed || !pricedBudget?.valid || economic.matriz_generada !== budgetGenerationKey(budget, input, topic, line) : !canSeeEconomics(role, line),
      propuesta_economica_payload: { ...economic, ...financial, ...(budget ? { matriz_presupuesto: budget } : {}), canal_comercial: input.canal, nombre_arl: resolvedArl,
        desglose_honorarios: { ...record(economic.desglose_honorarios), horas_cotizadas: input.duracionHoras, tarifa_hora_aplicada: financial.tarifaHora, factor_aforo_aplicado: financial.factorAforo,
          ...(budget ? { partidas: budget.rows.filter(row => row.kind === "personal").map(row => ({
            rol: row.description, cantidad: row.quantity, minutos_por_persona: row.staff?.minutes ?? null, tarifa_por_hora: row.staff?.hourlyRate ?? null,
            costo_por_persona: row.unitCost, subtotal: row.quantity !== null && row.unitCost !== null ? row.quantity * row.unitCost : null,
          })) } : {}), subtotal_honorarios: financial.subtotalHonorarios },
        desglose_insumos_domicilio: { ...record(economic.desglose_insumos_domicilio), items_valorizados: supplies.map(item => ({ sku: item.sku, nombre_insumo: item.nombre_insumo, cantidad: item.cantidad, costo_unitario: item.costo_unitario, subtotal_item: item.subtotal, proveedor_principal: item.proveedor_principal })), subtotal_insumos: financial.subtotalInsumos },
        desglose_transporte_parametrico: { ...record(economic.desglose_transporte_parametrico), municipio_destino: input.municipioDestino, codigo_zona: input.zonaTransporte.codigo_zona, proveedor_transporte: input.zonaTransporte.proveedor_transporte_nombre, costo_total_transporte: financial.costoTransporte },
        liquidacion_final: { subtotal_operativo: financial.subtotalOperativo, margen_comercial_porcentaje: financial.margenPorcentaje, valor_margen_comercial: financial.valorMargen, base_gravable: financial.baseGravable, iva_porcentaje: financial.ivaPorcentaje, valor_iva: financial.valorIva, total_neto_pagar: financial.totalPropuesta },
      },
      subtotal_honorarios: financial.subtotalHonorarios, subtotal_insumos: financial.subtotalInsumos, costo_transporte: financial.costoTransporte,
      iva_porcentaje: financial.ivaPorcentaje, total_propuesta: financial.totalPropuesta,
    } : planningDraft ? { requires_financial_review: true } : {}),
  };
}
