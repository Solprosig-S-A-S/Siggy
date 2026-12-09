import { transportDestinationKey } from "./location.ts";

export const maxPersistedQuoteTotal = 9_999_999_999.99;

export function priceFromDirectCost(subtotalOperativo: number, channel: "ARL_SURA" | "PARTICULAR") {
  const margenPorcentaje = channel === "ARL_SURA" ? 18 : 28;
  const ivaPorcentaje = channel === "ARL_SURA" ? 0 : 19;
  // Calculate from whole-peso line items in cents, as PostgreSQL's numeric columns do.
  const marginCents = subtotalOperativo * margenPorcentaje;
  const baseCents = subtotalOperativo * 100 + marginCents;
  const taxCents = Math.round(baseCents * ivaPorcentaje / 100);
  return {
    margenPorcentaje, ivaPorcentaje, valorMargen: marginCents / 100, baseGravable: baseCents / 100,
    valorIva: taxCents / 100, totalPropuesta: (baseCents + taxCents) / 100,
  };
}

export function hasConfirmedQuotationBudget(quote: {
  canal?: string;
  activity_location?: unknown;
  requires_financial_review?: boolean;
  propuesta_tecnica_payload?: { flujo_presupuesto?: boolean };
  propuesta_economica_payload?: { matriz_presupuesto?: { reviewed?: boolean; rows?: unknown }; matriz_generada?: string };
  subtotal_insumos?: number;
  subtotal_honorarios?: number;
  costo_transporte?: number;
  subtotal_operativo?: number;
  total_propuesta?: number;
}): boolean {
  const economic = quote.propuesta_economica_payload;
  const matrix = economic?.matriz_presupuesto;
  if (quote.propuesta_tecnica_payload?.flujo_presupuesto !== true || quote.requires_financial_review !== false ||
    matrix?.reviewed !== true || typeof economic?.matriz_generada !== "string" || !economic.matriz_generada.length ||
    (quote.canal !== "PARTICULAR" && quote.canal !== "ARL_SURA") ||
    !Array.isArray(matrix.rows) || !matrix.rows.length || matrix.rows.length > 100) return false;

  const costs = { material: 0, otro: 0, personal: 0, transporte: 0 };
  const ids = new Set<string>();
  const destination = transportDestinationKey(quote.activity_location);
  for (const candidate of matrix.rows) {
    if (!candidate || typeof candidate !== "object") return false;
    const { id, kind, quantity, unitCost, estimate, description, level, transportDestination } = candidate;
    if (typeof id !== "string" || !id || ids.has(id) || !Object.hasOwn(costs, kind) ||
      typeof description !== "string" || !description.trim() || estimate !== false ||
      !Number.isSafeInteger(quantity) || quantity < 1 || quantity > 100_000 ||
      !Number.isSafeInteger(unitCost) || unitCost < 0 || unitCost > maxPersistedQuoteTotal ||
      (kind === "personal" && (typeof level !== "string" || !level.trim())) ||
      (transportDestination !== undefined && (kind !== "transporte" || !destination || transportDestination !== destination))) return false;
    ids.add(id);
    costs[kind as keyof typeof costs] += quantity * unitCost;
  }
  const supplies = costs.material + costs.otro;
  const direct = supplies + costs.personal + costs.transporte;
  if (direct <= 0 || direct > maxPersistedQuoteTotal) return false;
  const total = priceFromDirectCost(direct, quote.canal).totalPropuesta;
  return total <= maxPersistedQuoteTotal && Number(quote.subtotal_insumos) === supplies &&
    Number(quote.subtotal_honorarios) === costs.personal && Number(quote.costo_transporte) === costs.transporte &&
    Number(quote.subtotal_operativo) === direct && Number(quote.total_propuesta) === total;
}
