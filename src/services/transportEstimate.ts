import type { MapLocation } from "../../supabase/functions/_shared/location.ts";
import { maxPersistedQuoteTotal } from "../../supabase/functions/_shared/quotationBudgetGate.ts";

export const cartagenaTaxiDecree = "https://www.transitocartagena.gov.co/links/decretos_resoluciones/DECRETO%20%20No%200051-FEB%20%20%20-20-2026.pdf";
export const cartagenaTaxiNightCop = 1100;
// Decreto 0051 de 2026, págs. 3, 4, 6–12 y 20. Selección explícita de ambos extremos.
export const cartagenaOfficialTaxiRoutes = {
  centroBocagrande: { label: "Centro ↔ Bocagrande", fare: 12250, sectors: ["centro", "bocagrande"] },
  centroManga: { label: "Centro ↔ Manga", fare: 12250, sectors: ["centro", "manga"] },
  centroNuevoBosque: { label: "Centro ↔ Nuevo Bosque", fare: 18250, sectors: ["centro", "nuevoBosque"] },
  centroLosAlpes: { label: "Centro ↔ Los Alpes", fare: 23500, sectors: ["centro", "losAlpes"] },
  centroElRecreo: { label: "Centro ↔ El Recreo", fare: 25500, sectors: ["centro", "elRecreo"] },
  centroLaBoquilla: { label: "Centro ↔ La Boquilla", fare: 30600, sectors: ["centro", "laBoquilla"] },
  centroMamonal: { label: "Centro ↔ Mamonal (zona industrial)", fare: 47300, sectors: ["centro", "mamonal"] },
  terminalMamonal: { label: "Terminal de Transporte ↔ Mamonal (zona industrial)", fare: 51600, sectors: ["terminal", "mamonal"] },
  aeropuertoCentro: { label: "Aeropuerto ↔ Centro / Getsemaní", fare: 20200, sectors: ["aeropuerto", "centro"] },
  aeropuertoCentroHotelero: { label: "Aeropuerto ↔ Zona hotelera del Centro Histórico", fare: 24300, sectors: ["aeropuerto", "centro"] },
  aeropuertoManga: { label: "Aeropuerto ↔ Manga", fare: 28500, sectors: ["aeropuerto", "manga"] },
  aeropuertoBocagrande: { label: "Aeropuerto ↔ Bocagrande", fare: 34400, sectors: ["aeropuerto", "bocagrande"] },
} as const;
export type OfficialTaxiRoute = keyof typeof cartagenaOfficialTaxiRoutes;

export function officialTaxiFare(route: OfficialTaxiRoute, night: boolean): number {
  return cartagenaOfficialTaxiRoutes[route].fare + (night ? cartagenaTaxiNightCop : 0);
}

const taxiSectorNames = {
  aeropuerto: /\b(?:aeropuerto|rafael nunez)\b/,
  terminalNorte: /\bterminal de transportes?\s+norte\b/,
  terminal: /\bterminal de transportes?\b/,
  mamonalPlaza: /\bmamonal\s+plaza\b/,
  mamonal: /\bmamonal\b|\breficar\b/,
  altoBosque: /\balto bosque\b/,
  nuevoBosque: /\bnuevo bosque\b/,
  elBosque: /\bel bosque\b/,
  bocagrande: /\bbocagrande\b/,
  manga: /\bmanga\b/,
  losAlpes: /\blos alpes\b/,
  elRecreo: /\bel recreo\b/,
  laBoquilla: /\bla boquilla\b/,
  centro: /\b(?:centro historico|ciudad amurallada|getsemani|san diego|la matuna)\b|(?:^|,\s*)(?:barrio\s+)?centro(?=\s*(?:,|$))/,
};

export function canUseOfficialTaxiRoute(route: OfficialTaxiRoute, origin: MapLocation | null, destination: MapLocation | null): boolean {
  if ([origin, destination].some(point => point?.municipality.trim() && !isCartagenaMunicipality(point.municipality))) return false;
  const detect = (point: MapLocation | null) => {
    const name = (point?.label || point?.municipality || "").normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
    return Object.entries(taxiSectorNames).find(([, pattern]) => pattern.test(name))?.[0];
  };
  const from = detect(origin), to = detect(destination);
  const [first, second] = cartagenaOfficialTaxiRoutes[route].sectors;
  return ((!from || from === first) && (!to || to === second)) ||
    ((!from || from === second) && (!to || to === first));
}
export const transportFareSources = {
  UberX: "https://www.uber.com/co/es/price-estimate/",
  inDrive: "https://indrive.com/es-co/cities/cartagena-de-indias",
  "DiDi Express": "https://web.didiglobal.com/co/centro-de-ayuda/pasajero/",
  "Taxi de Cartagena": cartagenaTaxiDecree,
};
export const mamonalFareReference = "https://www.eluniversal.com.co/cartagena/2022/12/22/por-las-nubes-quejas-por-costos-de-indriver-en-temporada-navidena/";

export function isCartagenaMunicipality(municipality: string): boolean {
  return /^(?:distrito (?:de )?)?cartagena(?: de indias)?$/i.test(municipality.trim());
}

// Referencias de presupuesto de diciembre de 2026, sustentadas en docs/map-locations.md.
export const cartagenaTransportRates = {
  corto: { label: "Urbano corto", perRide: 15_000 },
  urbano: { label: "Urbano habitual", perRide: 25_000 },
  extendido: { label: "Urbano extendido", perRide: 35_000 },
  mamonal: { label: "Mamonal o Pasacaballos", perRide: 50_000 },
};

export function isMamonalRoute(...points: (MapLocation | null)[]): boolean {
  return points.some(point => point && /\b(?:mamonal(?!\s+plaza\b)|pasacaballos?|reficar|zona franca (?:de )?la candelaria)\b/i.test(`${point.label} ${point.municipality}`));
}

export function estimateUrbanCarFare(km: number, minutes: number): number | null {
  if (!(km > 0 && minutes > 0)) return null;
  if (km <= 5 && minutes <= 20) return cartagenaTransportRates.corto.perRide;
  if (km <= 10 && minutes <= 35) return cartagenaTransportRates.urbano.perRide;
  if (km <= 20 && minutes <= 60) return cartagenaTransportRates.extendido.perRide;
  return null;
}

export function budgetTransportCost(outbound: number, inbound: number, extras: number): number {
  return outbound + inbound + extras;
}

export function transportBudgetTotals(perDay: number | null, days: number | null, vehicles: number | null) {
  if (perDay === null || days === null || vehicles === null ||
      !Number.isSafeInteger(perDay) || perDay <= 0 ||
      !Number.isSafeInteger(days) || days <= 0 ||
      !Number.isSafeInteger(vehicles) || vehicles <= 0) return null;
  const unitCost = perDay * days;
  const total = unitCost * vehicles;
  return total <= maxPersistedQuoteTotal ? { unitCost, total } : null;
}
