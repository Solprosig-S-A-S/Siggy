import { normalizeDocumentLayout, documentCustomText } from "../../supabase/functions/_shared/documentLayout.ts";
import { appStorage as localStorage } from "../lib/accountStorage";
import { CotizacionGuardadaRecord, scanPayloadForMonetaryLeakage } from "../types/enterprise";
import { StructuredProposalDraft } from "../types/proposal";
import { MapLocation } from "../../supabase/functions/_shared/location.ts";

export function isDispatchedBudgetQuote(quote: CotizacionGuardadaRecord | undefined): boolean {
  return quote?.propuesta_tecnica_payload.flujo_presupuesto === true &&
    (quote.estado === "DESPACHADO" || quote.estado === "EJECUTADO_AUDITADO");
}

export function syncQuoteLocationFromCalendar(code: string, point: MapLocation): void {
  let cacheError = false;
  try {
    const quotes: CotizacionGuardadaRecord[] = JSON.parse(localStorage.getItem("siggy_v45_cotizaciones") || "[]");
    const quote = quotes.find(quote => quote.codigo_consecutivo === code);
    if (isDispatchedBudgetQuote(quote)) return;
    if (quote) localStorage.setItem("siggy_v45_cotizaciones", JSON.stringify(quotes.map(quote => quote.codigo_consecutivo === code ? {
      ...quote, activity_location: point, municipio_destino: point.municipality, requires_financial_review: true,
      propuesta_tecnica_payload: { ...quote.propuesta_tecnica_payload, ubicacion_actividad: point },
    } : quote)));
  } catch { cacheError = true; }
  window.dispatchEvent(new CustomEvent("siggy_quote_location_updated", { detail: { code, point, cacheError } }));
}

export function updateQuoteProposal(quote: CotizacionGuardadaRecord, draft: StructuredProposalDraft): CotizacionGuardadaRecord {
  const scan = scanPayloadForMonetaryLeakage({ title: draft.title, objective: draft.objective, methodology: draft.methodology, specificObjectives: draft.specificObjectives.join(" "), impact: draft.expectedImpact, legal: draft.legalReference, requirements: draft.requirements.join(" "), additional_text: documentCustomText(draft.layout), phases: draft.phases.map(row => `${row.fase} ${row.objetivo_momento} ${row.descripcion_vivencial}`).join(" ") });
  const previous = quote.propuesta_tecnica_payload as Record<string, any>;
  const layout = normalizeDocumentLayout(draft.layout);
  return {
    ...quote, document_images: draft.images ?? quote.document_images ?? [], firewall_precios_verificado: scan.passed, hash_integridad_firewall: scan.integrityHash,
    propuesta_economica_payload: { ...quote.propuesta_economica_payload, document_layout_commercial: layout.commercial },
    propuesta_tecnica_payload: {
      ...previous, document_layout: { ...layout, commercial: { ...layout.commercial, publicScope: undefined, customTexts: [] } }, titulo: draft.title, objetivo: draft.objective, metodologia: draft.methodology,
      cronograma: draft.phases, cronograma_minutos: draft.phases, requerimientos_empresa: draft.requirements,
      logistica_sin_compras_manuales: { ...previous.logistica_sin_compras_manuales, requerimientos_locativos_empresa_usuaria: draft.requirements },
      ficha_metodologica: {
        ...previous.ficha_metodologica, titulo_intervencion: draft.title, objetivo_general_pedagogico: draft.objective,
        objetivos_especificos: draft.specificObjectives, metodologia_vivencial_detalle: draft.methodology,
        impacto_esperado_indicadores: draft.expectedImpact, marco_normativo_sst: draft.legalReference,
        requerimientos_empresa: draft.requirements
      },
    },
  };
}

function deletedDraftCodes(): Set<string> {
  return new Set(JSON.parse(localStorage.getItem("siggy_deleted_quotation_drafts") || "[]"));
}

export function forgetQuotationDrafts(codes: string[]): void {
  if (!codes.length) return;
  const deleted = deletedDraftCodes();
  codes.forEach(code => deleted.add(code));
  localStorage.setItem("siggy_deleted_quotation_drafts", JSON.stringify([...deleted]));
  const quotes: CotizacionGuardadaRecord[] = JSON.parse(localStorage.getItem("siggy_v45_cotizaciones") || "[]");
  localStorage.setItem("siggy_v45_cotizaciones", JSON.stringify(quotes.filter(row => !deleted.has(row.codigo_consecutivo))));
  codes.forEach(code => markQuoteSynced(code));
}

export function listPendingQuotes(): CotizacionGuardadaRecord[] {
  const pending = JSON.parse(localStorage.getItem("siggy_quote_pending_sync") || "{}");
  const quotes: CotizacionGuardadaRecord[] = JSON.parse(localStorage.getItem("siggy_v45_cotizaciones") || "[]");
  return quotes.filter(quote => pending[quote.codigo_consecutivo] === true);
}

export function saveQuoteLocally(quote: CotizacionGuardadaRecord): void {
  if (deletedDraftCodes().has(quote.codigo_consecutivo)) throw new Error("Este borrador fue eliminado.");
  const raw = localStorage.getItem("siggy_v45_cotizaciones");
  const current = raw ? JSON.parse(raw) as CotizacionGuardadaRecord[] : [];
  localStorage.setItem("siggy_v45_cotizaciones", JSON.stringify([quote, ...current.filter(row => row.codigo_consecutivo !== quote.codigo_consecutivo)]));
  const pending = JSON.parse(localStorage.getItem("siggy_quote_pending_sync") || "{}");
  if (pending[quote.codigo_consecutivo] === true) return;
  pending[quote.codigo_consecutivo] = true;
  localStorage.setItem("siggy_quote_pending_sync", JSON.stringify(pending));
  globalThis.window?.dispatchEvent(new Event("siggy_pending_files_updated"));
}

export function markQuoteSynced(code: string, expected?: CotizacionGuardadaRecord, received?: CotizacionGuardadaRecord): void {
  const rows: CotizacionGuardadaRecord[] = JSON.parse(localStorage.getItem("siggy_v45_cotizaciones") || "[]");
  const current = rows.find(row => row.codigo_consecutivo === code);
  if (expected && JSON.stringify(current) !== JSON.stringify(expected)) return;
  if (received) localStorage.setItem("siggy_v45_cotizaciones", JSON.stringify(rows.map(row => row.codigo_consecutivo === code ? received : row)));
  const pending = JSON.parse(localStorage.getItem("siggy_quote_pending_sync") || "{}");
  if (!Object.hasOwn(pending, code)) return;
  delete pending[code];
  localStorage.setItem("siggy_quote_pending_sync", JSON.stringify(pending));
  globalThis.window?.dispatchEvent(new Event("siggy_pending_files_updated"));
}

export function mergeSavedQuotes(local: CotizacionGuardadaRecord[], remote: CotizacionGuardadaRecord[]): CotizacionGuardadaRecord[] {
  const pending = JSON.parse(localStorage.getItem("siggy_quote_pending_sync") || "{}");
  const deleted = deletedDraftCodes();
  return [...remote.map(row => {
    if (isDispatchedBudgetQuote(row) || !pending[row.codigo_consecutivo]) return row;
    const draft = local.find(item => item.codigo_consecutivo === row.codigo_consecutivo);
    if (draft && Array.isArray(draft.propuesta_tecnica_payload.cantidades_ludica) &&
      draft.actualizado_en !== row.actualizado_en) return row;
    return draft ?? row;
  }),
  ...local.filter(row => !remote.some(item => item.codigo_consecutivo === row.codigo_consecutivo))]
    .filter(row => !deleted.has(row.codigo_consecutivo));
}
