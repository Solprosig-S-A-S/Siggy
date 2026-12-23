import { z } from "zod";
import type { CanalCliente, CotizacionGuardadaRecord } from "../types/enterprise";
import { maxPersistedQuoteTotal, maxPersonnelMinutes, personnelUnitCost, priceFromDirectCost } from "../../supabase/functions/_shared/quotationBudgetGate.ts";
import { transportDestinationKey, type MapLocation } from "../../supabase/functions/_shared/location.ts";

const maxAmount = Math.floor(maxPersistedQuoteTotal);
const positiveQuantity = z.number().int().min(1).max(100_000);
const money = z.number().int().min(0).max(maxAmount);
const staffSchema = z.object({
  minutes: z.number().int().min(1).max(maxPersonnelMinutes).nullable(),
  hourlyRate: money.min(1).nullable(),
  useQuoteDuration: z.boolean(),
  useStandardRate: z.boolean(),
});
export const budgetKinds = ["material", "personal", "transporte", "otro"] as const;
const requestedRowsSchema = z.array(z.object({
  id: z.string().regex(/^alcance-[a-f0-9-]{36}$/),
  kind: z.enum(budgetKinds),
  description: z.string().max(180),
  quantity: positiveQuantity.nullable(),
})).max(100).refine(rows => new Set(rows.map(row => row.id)).size === rows.length);
export type RequestedQuoteRow = z.infer<typeof requestedRowsSchema>[number];
const rowSchema = z.object({
  id: z.string().min(1).max(100),
  kind: z.enum(budgetKinds),
  description: z.string().max(180),
  category: z.string().max(100),
  quantity: positiveQuantity.nullable(),
  unitCost: money.nullable(),
  group: z.string().max(100),
  shift: z.string().max(100),
  level: z.string().max(100),
  estimate: z.boolean(),
  staff: staffSchema.optional(),
  transportDestination: z.string().regex(/^-?\d{1,3}\.\d{7},-?\d{1,3}\.\d{7}$/).optional(),
  transportOrigin: z.object({
    latitude: z.number().min(-90).max(90),
    longitude: z.number().min(-180).max(180),
    label: z.string().max(255),
    municipality: z.string().max(100),
    source: z.enum(["map", "search", "device"]),
  }).optional(),
  transportProvisional: z.literal(true).optional(),
});
const experienceSchema = z.object({
  title: z.string().trim().min(1),
  description: z.string().trim().min(1),
  steps: z.array(z.string().trim().min(1)).min(1),
});
export type BudgetExperience = z.infer<typeof experienceSchema>;

export const budgetSchema = z.object({
  experience: experienceSchema.optional(),
  clientAmount: money.nullable(),
  coverage: z.object({ provider:z.string().trim().min(1).max(80), transport:money.nullable(), lodging:money.nullable() }).optional(),
  personnelHourlyRate: money.min(1).nullable().optional(),
  rows: z.array(rowSchema).max(100),
  requestedRows: requestedRowsSchema.optional(),
  reviewed: z.boolean(),
}).refine(plan => new Set(plan.rows.map(row => row.id)).size === plan.rows.length);
export type QuoteBudget = z.infer<typeof budgetSchema>;
export type BudgetRow = z.infer<typeof rowSchema>;
export type BudgetStaff = z.infer<typeof staffSchema>;

export function newBudgetStaff(): BudgetStaff {
  return { minutes: null, hourlyRate: null, useQuoteDuration: true, useStandardRate: true };
}

export function repriceStaffRow(row: BudgetRow, hours: number, standardRate: number | null): BudgetRow {
  if (row.kind !== "personal" || !row.staff) return row;
  const quotedMinutes = Math.round(hours * 60);
  const { staff } = row;
  const minutes = staff.useQuoteDuration ? (quotedMinutes >= 1 && quotedMinutes <= maxPersonnelMinutes ? quotedMinutes : null) : staff.minutes;
  const hourlyRate = staff.useStandardRate ? standardRate : staff.hourlyRate;
  const unitCost = personnelUnitCost(minutes, hourlyRate);
  if (minutes === staff.minutes && hourlyRate === staff.hourlyRate && unitCost === row.unitCost) return row;
  return { ...row, unitCost, estimate: true, staff: { ...staff, minutes, hourlyRate } };
}

export function repriceBudgetStaff(plan: QuoteBudget | null, hours: number): QuoteBudget | null {
  if (!plan) return null;
  const rows = plan.rows.map(row => repriceStaffRow(row, hours, plan.personnelHourlyRate ?? null));
  return rows.some((row, index) => row !== plan.rows[index]) ? { ...plan, rows, reviewed: false } : plan;
}

export function applyStaffEstimate(row: BudgetRow, hours: number, hourlyRate: number | null): BudgetRow {
  return row.kind === "personal" ? repriceStaffRow({ ...row, staff: newBudgetStaff() }, hours, hourlyRate) : row;
}

export function formatPersonnelDuration(minutes: number) {
  const hours = Math.floor(minutes / 60);
  const remainder = minutes % 60;
  return [hours ? `${hours} h` : "", remainder ? `${remainder} min` : ""].filter(Boolean).join(" ") || "0 h";
}

export function budgetRowsWithPersonnel(rows: BudgetRow[]): BudgetRow[] {
  return rows.some(row => row.kind === "personal") ? rows : [
    ...rows, { ...newBudgetRow("personal"), description: "Personal por definir", quantity: null, estimate: true },
  ];
}

export function readRequestedQuoteRows(value: unknown): RequestedQuoteRow[] {
  const parsed = requestedRowsSchema.safeParse(value);
  return parsed.success ? parsed.data : [];
}

export function budgetFromRequestedRows(value: unknown, stored: unknown): QuoteBudget | null {
  const plan = readQuoteBudget(stored);
  if (value === undefined) return plan;
  const requestedRows = readRequestedQuoteRows(value);
  if (!plan && !requestedRows.length) return null;
  if (plan && JSON.stringify(plan.requestedRows) === JSON.stringify(requestedRows)) return plan;
  const previousRows = new Map(plan?.requestedRows?.map(row => [row.id, row]));
  const existing = new Map(plan?.rows.map(row => [row.id, row]));
  const imported = requestedRows.map(row => {
    const priced = existing.get(row.id);
    const previous = previousRows.get(row.id);
    return priced && previous && previous.kind === row.kind && previous.description === row.description
      ? { ...priced, quantity: row.quantity }
      : { ...row, unitCost: null, category: "", group: "", shift: "", level: "", estimate: false,
          staff: row.kind === "personal" ? newBudgetStaff() : undefined };
  });
  const additions = plan?.rows.filter(row => !previousRows.has(row.id) && !requestedRows.some(item => item.id === row.id)) ?? [];
  return { ...plan, clientAmount: plan?.clientAmount ?? null, rows: [...imported, ...additions], requestedRows, reviewed: false };
}

export function readQuoteBudget(value: unknown): QuoteBudget | null {
  const parsed = budgetSchema.safeParse(value);
  return parsed.success ? parsed.data : null;
}

export function invalidateMovedTransport(plan: QuoteBudget | null, destination: MapLocation | null): QuoteBudget | null {
  const key = transportDestinationKey(destination);
  const stale = (row: BudgetRow) => row.kind === "transporte" &&
    ((row.transportProvisional && Boolean(key)) || (row.transportDestination !== undefined && row.transportDestination !== key));
  if (!plan?.rows.some(stale)) return plan;
  return { ...plan, reviewed: false, rows: plan.rows.map(row => stale(row) ? {
    ...row, description: "Transporte pendiente por cambio de destino", category: "", unitCost: null,
    estimate: true, transportDestination: key || undefined, transportProvisional: key ? undefined : true,
  } : row) };
}

export const isLodging = (row: BudgetRow) => row.kind === "otro" && /^(hospedaje|alojamiento)$/i.test(row.category.trim());
export function travelEstimate(plan: QuoteBudget | null, provider: string) {
  const coverage = provider && plan?.coverage?.provider === provider.trim() ? plan.coverage : undefined;
  const expenses = (plan?.rows ?? []).filter(row => row.kind === "transporte" || isLodging(row));
  const cost = (lodging: boolean) => expenses.filter(row=>isLodging(row)===lodging)
    .reduce((sum,row)=>sum+(row.quantity ?? 0)*(row.unitCost ?? 0),0);
  const transport=cost(false), lodging=cost(true);
  const coveredTransport=coverage?.transport ?? 0, coveredLodging=coverage?.lodging ?? 0;
  return { transport, lodging, coverage, hasLodging: expenses.some(isLodging),
    incomplete:expenses.some(row=>row.unitCost===null||row.quantity===null),
    excess:coveredTransport>transport || coveredLodging>lodging,
    projectedRecovery: Math.min(transport,coveredTransport)+Math.min(lodging,coveredLodging) };
}

export function newBudgetRow(kind: BudgetRow["kind"] = "material"): BudgetRow {
  return { id: crypto.randomUUID(), kind, description: "", category: "", quantity: 1, unitCost: null, group: "", shift: "", level: "", estimate: false };
}

export function budgetNumber(value: string, quantity = false): number | null {
  if (!/^\d+$/.test(value)) return null;
  const parsed = (quantity ? positiveQuantity : money).safeParse(Number(value));
  return parsed.success ? parsed.data : null;
}

export function maximumDirectCost(clientAmount: number, channel: CanalCliente): number {
  const ceiling = Math.floor(Math.min(clientAmount, maxPersistedQuoteTotal));
  let low = 0, high = ceiling;
  while (low < high) {
    const trial = Math.ceil((low + high) / 2);
    if (priceFromDirectCost(trial, channel).totalPropuesta <= ceiling) low = trial;
    else high = trial - 1;
  }
  return low;
}

export function budgetRowReview(row: BudgetRow) {
  const staff = row.kind === "personal" ? row.staff : undefined;
  const consistent = !row.staff || Boolean(staff && personnelUnitCost(staff.minutes, staff.hourlyRate) === row.unitCost);
  const priced = consistent && row.quantity !== null && row.unitCost !== null;
  const missing: string[] = [];
  if (row.staff && !staff) missing.push("tipo");
  if (row.transportProvisional) missing.push("destino del transporte");
  if (!row.description.trim()) missing.push("descripción");
  if (row.quantity === null) missing.push(row.kind === "personal" ? "cantidad de personas" : "cantidad");
  if (row.kind === "personal" && !row.level.trim()) missing.push("nivel");
  if (staff) {
    if (!staff.minutes) missing.push(staff.useQuoteDuration ? "duración de la cotización" : "minutos por persona");
    if (!staff.hourlyRate) missing.push(staff.useStandardRate ? "tarifa estándar" : "tarifa por hora");
    if (staff.minutes && staff.hourlyRate && (!consistent || row.unitCost === null)) missing.push(staff.useStandardRate ? "tarifa estándar" : "tarifa por hora");
  } else if (row.unitCost === null && !row.transportProvisional) missing.push("costo unitario");
  return { missing, priced, pending: Boolean(missing.length || row.estimate || !consistent) };
}

export function budgetCosts(plan: QuoteBudget, channel: CanalCliente) {
  const costs = { material: 0, personal: 0, transporte: 0, otro: 0 };
  let pending = 0;
  let overflow = false;
  for (const row of plan.rows) {
    const review = budgetRowReview(row);
    if (review.pending) pending++;
    if (review.priced && row.quantity !== null && row.unitCost !== null) {
      const lineTotal = row.quantity * row.unitCost;
      if (!Number.isSafeInteger(lineTotal) || lineTotal > maxPersistedQuoteTotal) overflow = true;
      costs[row.kind] += lineTotal;
    }
  }
  const subtotalOperativo = costs.material + costs.personal + costs.transporte + costs.otro;
  const price = priceFromDirectCost(subtotalOperativo, channel);
  const { totalPropuesta } = price;
  const valid = !overflow && Number.isSafeInteger(subtotalOperativo) && plan.rows.length > 0 && plan.rows.length <= 100 && pending === 0 && totalPropuesta > 0 && totalPropuesta <= maxPersistedQuoteTotal;
  return {
    pending, valid,
    financial: {
      tarifaHora: 0, factorAforo: 1, subtotalHonorarios: costs.personal,
      subtotalInsumos: costs.material + costs.otro, costoTransporte: costs.transporte,
      subtotalOperativo, ...price,
    },
  };
}

const historicalWords = (value: string) => value.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase()
  .split(/[^a-z0-9]+/).filter(word => word.length > 2 && !["para", "por", "con", "del", "las", "los", "una"].includes(word));

export function budgetHistory(quotes: CotizacionGuardadaRecord[], scope: {
  topic: string; channel: CanalCliente; line: string; participants: number; activeCode: string;
}) {
  const topic = historicalWords(scope.topic).join(" ");
  if (!topic) return [];
  const words = new Set(topic.split(" "));
  const seen = new Set<string>();
  return quotes.flatMap(quote => {
    if (quote.codigo_consecutivo === scope.activeCode || quote.canal !== scope.channel || quote.linea_operativa !== scope.line ||
        !["DESPACHADO", "EJECUTADO_AUDITADO"].includes(quote.estado)) return [];
    const plan = readQuoteBudget(quote.propuesta_economica_payload?.matriz_presupuesto);
    if (!plan?.reviewed || !budgetCosts(plan, quote.canal).valid) return [];
    const quoteWords = historicalWords(quote.tematica);
    const relevance = quoteWords.join(" ") === topic ? 2 : [...new Set(quoteWords)].some(word => words.has(word)) ? 1 : 0;
    if (!relevance) return [];
    const safeText = (value: string) => {
      const normalized = historicalWords(value).join(" ");
      const company = historicalWords(quote.empresa_nombre || "").join(" ");
      return /@|https?:|\d{5,}/i.test(value) || (company && normalized.includes(company)) ? "" : value.trim();
    };
    const rows = plan.rows.slice(0, 16).flatMap(({ kind, description, category, quantity, unitCost }) => {
      // Routes can identify the customer or a facilitator's home. Travel is quoted separately.
      if(kind==="transporte")return [];
      const resource = kind === "personal" ? "Personal" : safeText(description);
      return resource ? [{ kind, description: resource, category: kind==="personal"?"Personal":safeText(category), quantity, unitCost }] : [];
    });
    if (!rows.length) return [];
    return [{ relevance, distance: Math.abs(quote.aforo - scope.participants), date: quote.creado_en,
      example: { participants: quote.aforo, hours: quote.duracion_horas, rows } }];
  }).sort((a, b) => b.relevance - a.relevance || a.distance - b.distance || b.date.localeCompare(a.date))
    .flatMap(({ example }) => {
      const key = JSON.stringify(example);
      if (seen.has(key)) return [];
      seen.add(key);
      return [example];
    }).slice(0, 4);
}

const optionRows = rowSchema.omit({ id: true, estimate: true, staff: true, transportDestination: true, transportOrigin: true, transportProvisional: true }).extend({ description: z.string().trim().min(1).max(180) });
const budgetOptionsSchema = z.object({ options: z.array(experienceSchema.extend({
  tradeoff: z.string().trim().min(1),
  assumptions: z.string().trim().min(1),
  rows: z.array(optionRows).min(1).max(20),
})).min(1) });
export interface BudgetOption extends BudgetExperience { tradeoff: string; assumptions: string; rows: BudgetRow[] }

export function budgetRowHasPendingPrice(row: BudgetRow): boolean {
  return row.quantity === null || row.unitCost === null || row.transportProvisional === true ||
    (row.kind === "personal" && !row.level.trim());
}

export function evaluateBudgetOption(option: BudgetOption, channel: CanalCliente, clientAmount: number | null) {
  const { financial } = budgetCosts({ rows: option.rows, clientAmount, reviewed: false }, channel);
  const incomplete = option.rows.some(budgetRowHasPendingPrice);
  const balance = clientAmount === null || incomplete ? null : clientAmount - financial.totalPropuesta;
  const knownOverage = clientAmount === null ? 0 : Math.max(0, financial.totalPropuesta - clientAmount);
  return { financial, incomplete, balance, knownOverage };
}

export function readBudgetOptions(value: unknown): BudgetOption[] {
  const result = budgetOptionsSchema.safeParse(value);
  if (!result.success) throw new Error("La IA no devolvió presupuestos válidos.");
  const options = result.data.options.map(option => ({ ...option, rows: option.rows.filter(row => row.kind !== "transporte") }));
  const distinct = new Set(options.map(option => JSON.stringify(option.rows.map(row => JSON.stringify(row)).sort())));
  if (options.length > 1 && distinct.size !== options.length) throw new Error("La IA devolvió presupuestos repetidos. Vuelve a solicitar opciones.");
  return options.map(option => ({
    ...option, rows: budgetRowsWithPersonnel(option.rows.map(row => ({ ...row, id: crypto.randomUUID(), estimate: true }))),
  }));
}

export function budgetSuggestions(input: unknown[]): BudgetRow[] {
  return input.slice(0, 25).flatMap(candidate => {
    if (!candidate || typeof candidate !== "object" || !("nombre_insumo" in candidate) || typeof candidate.nombre_insumo !== "string") return [];
    const description = candidate.nombre_insumo.trim().slice(0, 180);
    if (!description) return [];
    const kind = z.enum(budgetKinds).safeParse("tipo_gasto" in candidate ? candidate.tipo_gasto : undefined);
    const field = (key: string) => {
      const value = (candidate as Record<string, unknown>)[key];
      return typeof value === "string" ? value.trim().slice(0, 100) : "";
    };
    return [{
      ...newBudgetRow(kind.success ? kind.data : "material"), description, estimate: true,
      level: field("nivel"), shift: field("turno"), group: field("grupo"),
      category: "categoria" in candidate && typeof candidate.categoria === "string" ? candidate.categoria.trim().slice(0, 100) : "",
      quantity: "cantidad_sugerida" in candidate && typeof candidate.cantidad_sugerida === "number" ? budgetNumber(String(candidate.cantidad_sugerida), true) : null,
      unitCost: "costo_unitario_estimado" in candidate && typeof candidate.costo_unitario_estimado === "number" ? budgetNumber(String(candidate.costo_unitario_estimado)) : null,
    }];
  });
}
