import { transportDestinationKey } from "./location.ts";
import { FIELD_LIMITS } from "./inputConstraints.ts";

export const maxPersistedQuoteTotal = 9_999_999_999.99;
export const maxPersonnelMinutes = FIELD_LIMITS.maxHours * 60;

export function quotationDurationHours(storedHours: unknown, technicalPayload: unknown): number | null {
  const hours = typeof storedHours === "number" || (typeof storedHours === "string" && /^\d+(\.\d+)?$/.test(storedHours))
    ? Number(storedHours) : NaN;
  if (!Number.isFinite(hours) || hours < 0) return null;
  const technical = technicalPayload as { flujo_presupuesto?: boolean; empresa_usuaria?: { duracion_total_horas?: number } } | null;
  const exact = technical?.empresa_usuaria?.duracion_total_horas;
  // The cotizaciones column retains tenths. The proposal also stores the original duration.
  return technical?.flujo_presupuesto === true && typeof exact === "number" && exact > 0 && Math.abs(exact - hours) <= .050000001
    ? exact : hours;
}

export function personnelUnitCost(minutes: unknown, hourlyRate: unknown): number | null {
  if (typeof minutes !== "number" || !Number.isSafeInteger(minutes) || minutes < 1 || minutes > maxPersonnelMinutes ||
      typeof hourlyRate !== "number" || !Number.isSafeInteger(hourlyRate) || hourlyRate < 1 || hourlyRate > maxPersistedQuoteTotal) return null;
  const cost = Math.round(minutes * hourlyRate / 60);
  return cost > 0 && cost <= maxPersistedQuoteTotal ? cost : null;
}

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
  duracion_horas?: unknown;
  activity_location?: unknown;
  requires_financial_review?: boolean;
  propuesta_tecnica_payload?: { flujo_presupuesto?: boolean; empresa_usuaria?: { duracion_total_horas?: number } };
  propuesta_economica_payload?: { matriz_presupuesto?: { reviewed?: boolean; rows?: unknown; personnelHourlyRate?: unknown }; matriz_generada?: string };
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
  const hours = quotationDurationHours(quote.duracion_horas, quote.propuesta_tecnica_payload);
  const durationMinutes = hours === null ? NaN : Math.round(hours * 60);
  for (const candidate of matrix.rows) {
    if (!candidate || typeof candidate !== "object") return false;
    const { id, kind, quantity, unitCost, estimate, description, level, transportDestination, transportProvisional, staff } = candidate;
    if (typeof id !== "string" || !id.trim() || id.length > 100 || ids.has(id) || !Object.hasOwn(costs, kind) ||
      typeof description !== "string" || !description.trim() || description.length > 180 || estimate !== false ||
      !Number.isSafeInteger(quantity) || quantity < 1 || quantity > 100_000 ||
      !Number.isSafeInteger(unitCost) || unitCost < 0 || unitCost > maxPersistedQuoteTotal ||
      (kind === "personal" && (typeof level !== "string" || !level.trim() || level.length > 100)) || transportProvisional !== undefined ||
      (transportDestination !== undefined && (kind !== "transporte" || !destination || transportDestination !== destination))) return false;
    if (staff !== undefined && (kind !== "personal" || !staff || typeof staff !== "object" ||
      typeof staff.useQuoteDuration !== "boolean" || typeof staff.useStandardRate !== "boolean" ||
      (staff.useQuoteDuration && staff.minutes !== durationMinutes) ||
      (staff.useStandardRate && staff.hourlyRate !== matrix.personnelHourlyRate) ||
      personnelUnitCost(staff.minutes, staff.hourlyRate) !== unitCost)) return false;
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
