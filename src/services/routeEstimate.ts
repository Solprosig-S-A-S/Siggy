import type { MapLocation } from "../../supabase/functions/_shared/location.ts";
import { roadLeg, type RoadLeg, type RoadRoute } from "../../supabase/functions/_shared/roadRoute.ts";
import { captureAccountGuard } from "../lib/accountStorage";
import { getSupabaseClient } from "../lib/supabase";
import { approximateRoadKm, estimatedCarPrice, matchAltoBosqueDestination } from "./cartagenaTransportCalculator";
import { cartagenaSearchArea } from "./placeSearchService";
import { cartagenaTransportRates, estimateUrbanCarFare, isMamonalRoute } from "./transportEstimate";
import { fareHistoryMinimum, readFareHistory, type RideApp } from "./transportFareHistory";

type Coordinates = Pick<MapLocation, "latitude" | "longitude">;

export function drivingDirections(from: Coordinates, to: Coordinates) {
  const pair = (point: Coordinates) => `${point.latitude},${point.longitude}`;
  const query = new URLSearchParams({
    api: "1", origin: pair(from), destination: pair(to), travelmode: "driving",
  });
  return "https://www.google.com/maps/dir/?" + query;
}

export const rideProviders: RideApp[] = ["UberX", "inDrive", "DiDi Express"];
export interface RidePrice { amount: number; source: string }
export interface RouteReferences {
  road: RoadRoute;
  outbound: RidePrice | null;
  inbound: RidePrice | null;
}

async function historicalFare(from: MapLocation, to: MapLocation, signal: AbortSignal) {
  const prices = await Promise.all(rideProviders.map(async provider => {
    const page = await readFareHistory({ provider, from, to }, 0, signal).catch(() => null);
    if (!page || page.count < fareHistoryMinimum || !page.average ||
        !Number.isSafeInteger(page.average) || page.average <= 0) return null;
    return { amount: page.average, source: `Promedio de ${page.count} viajes · ${provider}`, count: page.count };
  }));
  // Conservamos los promedios separados por proveedor y sentido.
  return prices.reduce((best, price) => price && (!best || price.count > best.count) ? price : best, null);
}

export async function routeReferences(from: MapLocation, to: MapLocation, roundTrip: boolean, signal: AbortSignal): Promise<RouteReferences> {
  const guard = captureAccountGuard();
  const point = ({ latitude, longitude }: MapLocation) => ({ latitude, longitude });
  const directions = async (): Promise<RoadRoute> => {
    const client = getSupabaseClient();
    if (!client) return {};
    const { data, error } = await client.functions.invoke("transport-route", {
      body: { origin: point(from), destination: point(to), roundTrip }, signal,
    });
    if (error) return {};
    return { outbound: roadLeg(data?.outbound) ?? undefined,
      inbound: roundTrip ? roadLeg(data?.inbound) ?? undefined : undefined };
  };
  const [road, outbound, inbound] = await Promise.all([
    directions().catch(() => ({})),
    historicalFare(from, to, signal),
    roundTrip ? historicalFare(to, from, signal) : null,
  ]);
  guard();
  return { road, outbound, inbound };
}

export function rideEstimate(from: MapLocation, to: MapLocation, leg?: RoadLeg, history?: RidePrice | null): RidePrice | null {
  if (history) return history;
  const [west, south, east, north] = cartagenaSearchArea;
  if ([from, to].some(p => p.latitude < south || p.latitude > north || p.longitude < west || p.longitude > east)) return null;

  const base = (point: MapLocation) => /\balto bosque\b/i.test(point.label);
  if (base(from) !== base(to)) {
    const target = base(from) ? to : from;
    const tariff = matchAltoBosqueDestination(target.label);
    if (tariff) return { amount: base(from) ? tariff.tarifaIda : tariff.tarifaVuelta, source: "Tarifario de Alto Bosque" };
  }
  if (isMamonalRoute(from, to) && !(isMamonalRoute(from) && isMamonalRoute(to))) {
    return { amount: cartagenaTransportRates.mamonal.perRide, source: "Referencia industrial" };
  }
  const km = leg ? leg.distanceMeters / 1000 : approximateRoadKm(from, to);
  const distance = km.toLocaleString("es-CO", { maximumFractionDigits: 1 });
  const urban = leg && estimateUrbanCarFare(km, leg.durationSeconds / 60);
  return { amount: urban ?? estimatedCarPrice(km), source: leg
    ? `${distance} km por carretera · ${Math.ceil(leg.durationSeconds / 60)} min`
    : `Distancia aproximada · ${distance} km` };
}
