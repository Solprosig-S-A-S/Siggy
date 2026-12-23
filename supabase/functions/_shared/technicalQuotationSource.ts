import { normalizeMapLocation } from "./location.ts";
import type { MapLocation } from "./location.ts";
import { personnelUnitCost, quotationDurationHours } from "./quotationBudgetGate.ts";
export interface QuotationOperatingItem {
  kind: string;
  description: string;
  category: string;
  quantity: number;
  unitCost: number;
  group: string;
  shift: string;
  level: string;
  staff?: { minutes: number; hourlyRate: number };
}
export interface TechnicalQuotationSource {
  operatingItems?: QuotationOperatingItem[];
  operatingAmount?: number;
  title: string;
  objective: string;
  methodology: string;
  requirements: string[];
  deliverables: string[];
  hours: number | null;
  location: MapLocation | null;
}
export function canReceiveTechnicalQuote(quote: {
  propuesta_tecnica_payload: Record<string, unknown>;
  requires_financial_review?: boolean;
  aceptacion_confirmada?: boolean;
  linea_operativa: string;
  estado: string;
}): boolean {
  if (quote.requires_financial_review === true) return false;
  if (quote.propuesta_tecnica_payload.flujo_presupuesto === true) return quote.linea_operativa !== "LUDICA_VIVENCIAL" && quote.aceptacion_confirmada === true;
  return quote.linea_operativa === "TECNICA_HIGIENE" && ["APROBADO_LIDER", "DESPACHADO"].includes(quote.estado);
}

export function technicalQuotationSource(
  payload: Record<string, unknown>,
  hours: unknown,
  location: unknown,
  operatingAmount?: unknown,
  matrix?: unknown,
): TechnicalQuotationSource {
  const sheet =
    payload.ficha_metodologica && typeof payload.ficha_metodologica === "object"
      ? (payload.ficha_metodologica as Record<string, unknown>)
      : {};
  const text = (...values: unknown[]) =>
    values.find(
      (value): value is string =>
        typeof value === "string" && value.trim().length > 0,
    ) || "";
  const list = (value: unknown) =>
    Array.isArray(value)
      ? value.filter((item): item is string => typeof item === "string")
      : [];
  const rows = matrix && typeof matrix === "object" && "rows" in matrix && Array.isArray(matrix.rows) ? matrix.rows : [];
  const operatingItems = rows.slice(0, 100).flatMap((row: unknown): QuotationOperatingItem[] => {
    if (!row || typeof row !== "object") return [];
    const item = row as Record<string, unknown>;
    const { quantity, unitCost } = item;
    const kind = text(item.kind);
    if (!["material", "personal", "transporte", "otro"].includes(kind) || !text(item.description) ||
        typeof quantity !== "number" || !Number.isSafeInteger(quantity) || quantity <= 0 ||
        typeof unitCost !== "number" || !Number.isSafeInteger(unitCost) || unitCost < 0 ||
        !Number.isSafeInteger(unitCost * quantity) || Number(unitCost * quantity) > 1_000_000_000_000) return [];
    const staff = item.staff && typeof item.staff === "object" ? item.staff as Record<string, unknown> : null;
    return [{ kind, description: text(item.description).slice(0, 180), category: text(item.category).slice(0, 100),
      quantity, unitCost, group: text(item.group).slice(0, 100), shift: text(item.shift).slice(0, 100), level: text(item.level).slice(0, 100),
      ...(kind === "personal" && staff && typeof staff.minutes === "number" && typeof staff.hourlyRate === "number" &&
        personnelUnitCost(staff.minutes, staff.hourlyRate) === unitCost ? { staff: { minutes: staff.minutes, hourlyRate: staff.hourlyRate } } : {}) }];
  });
  return {
    ...(operatingItems.length ? { operatingItems } : {}),
    ...(typeof operatingAmount === "number" && Number.isFinite(operatingAmount) && operatingAmount >= 0 ? { operatingAmount } : {}),
    title: text(payload.titulo, sheet.titulo_intervencion),
    objective: text(
      payload.objetivo,
      sheet.objetivo_general_pedagogico,
      payload.objetivo_general,
      payload.objetivo_pedagogico,
    ),
    methodology: text(
      payload.metodologia,
      sheet.metodologia_vivencial_detalle,
      payload.descripcion_metodologica,
    ),
    requirements: list(
      payload.requerimientos_empresa || sheet.requerimientos_empresa,
    ),
    deliverables: list(payload.entregables_documentales || payload.entregables),
    hours: quotationDurationHours(hours, payload),
    location: normalizeMapLocation(location || payload.ubicacion_actividad),
  };
}
