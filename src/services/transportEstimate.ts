import type { MapLocation } from "../../supabase/functions/_shared/location.ts";

export const cartagenaTaxiDecree = "https://www.transitocartagena.gov.co/links/decretos_resoluciones/DECRETO%20%20No%200051-FEB%20%20%20-20-2026.pdf";
export const transportFareSources = {
  UberX: "https://www.uber.com/co/es/price-estimate/",
  inDrive: "https://indrive.com/es-co/cities/cartagena-de-indias",
  "DiDi Express": "https://web.didiglobal.com/co/centro-de-ayuda/pasajero/",
  "Taxi de Cartagena": cartagenaTaxiDecree,
};
export const mamonalFareReference = "https://www.eluniversal.com.co/cartagena/2022/12/22/por-las-nubes-quejas-por-costos-de-indriver-en-temporada-navidena/";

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
