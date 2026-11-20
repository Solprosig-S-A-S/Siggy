import { normalizeMapLocation } from "./location.ts";
import type { MapLocation } from "./location.ts";
export interface TechnicalQuotationSource {
  operatingAmount?: number;
  title: string;
  objective: string;
  methodology: string;
  requirements: string[];
  deliverables: string[];
  hours: number | null;
  location: MapLocation | null;
}
export function technicalQuotationSource(
  payload: Record<string, unknown>,
  hours: unknown,
  location: unknown,
  operatingAmount?: unknown,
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
  return {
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
    hours:
      typeof hours === "number" && Number.isFinite(hours) && hours >= 0
        ? hours
        : null,
    location: normalizeMapLocation(location || payload.ubicacion_actividad),
  };
}
