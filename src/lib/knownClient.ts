import type { CotizacionGuardadaRecord } from "../types/enterprise";
import { transportDestinationKey, type MapLocation } from "../../supabase/functions/_shared/location.ts";
import { readQuoteBudget } from "../services/quoteBudget";

function nitKey(nit: string) {
  return nit?.trim().replace(/[.\s-]/g, "") || "";
}

function nameKey(name: string) {
  return name?.trim().replace(/\s+/g, " ").toLocaleLowerCase("es-CO") || "";
}

function unique<T>(values: T[], key: (value: T) => string) {
  const distinct = new Map<string, T>();
  for (const value of values) {
    const id = key(value);
    if (id) distinct.set(id, value);
  }
  return distinct.size === 1 ? distinct.values().next().value : undefined;
}

// Reutilizar únicamente datos coincidentes de la empresa, sin escoger una sede al azar.
export function knownClient(quotes: CotizacionGuardadaRecord[], name: string, nit: string) {
  const id = nitKey(nit);
  const label = nameKey(name);
  if (!id && !label) return null;
  const matches = quotes.filter(q => id ? nitKey(q.empresa_nit) === id : nameKey(q.empresa_nombre) === label);
  const taxId = unique(matches.map(q => q.empresa_nit), nitKey);
  if (!taxId) return null;
  const rows = matches.filter(q => nitKey(q.empresa_nit) === nitKey(taxId));
  if (label && !rows.some(q => nameKey(q.empresa_nombre) === label)) return null;
  const channel = unique(rows.map(q => q.canal), String);
  const location = unique(rows.flatMap(q => q.activity_location ? [q.activity_location] : []), transportDestinationKey);
  return {
    nit: taxId,
    name: unique(rows.map(q => q.empresa_nombre), nameKey),
    email: unique(rows.map(q => q.contacto_email), nameKey),
    channel,
    manager: channel === "ARL_SURA" ? unique(rows.map(q => q.gestor_sura_email || ""), nameKey) : undefined,
    insurer: channel === "ARL_SURA" ? unique(rows.map(q => q.nombre_arl || ""), nameKey) : undefined,
    location,
  };
}

export function previousDeparture(quotes: CotizacionGuardadaRecord[], nit: string, destination: MapLocation | null) {
  const key = transportDestinationKey(destination);
  const id = nitKey(nit);
  if (!key || !id) return;
  const origins = quotes.flatMap(q => {
    if (nitKey(q.empresa_nit) !== id || transportDestinationKey(q.activity_location) !== key) return [];
    const budget = readQuoteBudget(q.propuesta_economica_payload?.matriz_presupuesto);
    if (!budget?.reviewed) return [];
    return budget.rows.flatMap(row => row.kind === "transporte" && !row.estimate &&
      row.transportDestination === key && row.transportOrigin && transportDestinationKey(row.transportOrigin) !== key
      ? [row.transportOrigin] : []);
  });
  return unique(origins, transportDestinationKey);
}
