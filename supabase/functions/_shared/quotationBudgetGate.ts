import { transportDestinationKey } from "./location.ts";

export const maxPersistedQuoteTotal = 9_999_999_999.99;

// PostgREST may return numeric columns as numbers or decimal strings.
function matchesAmount(value: unknown, expected: number): boolean {
  if (typeof value === "number") return value === expected;
  return typeof value === "string" && /^\d+(\.\d{1,2})?$/.test(value) && Number(value) === expected;
}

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
  subtotal_insumos?: unknown;
  subtotal_honorarios?: unknown;
  costo_transporte?: unknown;
  subtotal_operativo?: unknown;
  margen_comercial_porcentaje?: unknown;
  valor_margen_comercial?: unknown;
  base_gravable?: unknown;
  iva_porcentaje?: unknown;
  valor_iva?: unknown;
  total_propuesta?: unknown;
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
    const { id, kind, quantity, unitCost, estimate, description, level, transportDestination, transportProvisional } = candidate;
    if (typeof id !== "string" || !id.trim() || id.length > 100 || ids.has(id) || !Object.hasOwn(costs, kind) ||
      typeof description !== "string" || !description.trim() || description.length > 180 || estimate !== false ||
      !Number.isSafeInteger(quantity) || quantity < 1 || quantity > 100_000 ||
      !Number.isSafeInteger(unitCost) || unitCost < 0 || unitCost > maxPersistedQuoteTotal ||
      (kind === "personal" && (typeof level !== "string" || !level.trim() || level.length > 100)) || transportProvisional !== undefined ||
      (transportDestination !== undefined && (kind !== "transporte" || !destination || transportDestination !== destination))) return false;
    const lineTotal = quantity * unitCost;
    if (!Number.isSafeInteger(lineTotal) || lineTotal > maxPersistedQuoteTotal) return false;
    ids.add(id);
    costs[kind as keyof typeof costs] += lineTotal;
  }
  const supplies = costs.material + costs.otro;
  const direct = supplies + costs.personal + costs.transporte;
  if (direct <= 0 || direct > maxPersistedQuoteTotal) return false;
  const price = priceFromDirectCost(direct, quote.canal);
  return price.totalPropuesta <= maxPersistedQuoteTotal && matchesAmount(quote.subtotal_insumos, supplies) &&
    matchesAmount(quote.subtotal_honorarios, costs.personal) && matchesAmount(quote.costo_transporte, costs.transporte) &&
    matchesAmount(quote.subtotal_operativo, direct) && matchesAmount(quote.total_propuesta, price.totalPropuesta) &&
    matchesAmount(quote.margen_comercial_porcentaje, price.margenPorcentaje) && matchesAmount(quote.valor_margen_comercial, price.valorMargen) &&
    matchesAmount(quote.base_gravable, price.baseGravable) && matchesAmount(quote.iva_porcentaje, price.ivaPorcentaje) &&
    matchesAmount(quote.valor_iva, price.valorIva);
}
