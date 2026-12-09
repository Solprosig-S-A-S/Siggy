import { hasCoordinates } from "./location.ts";

type Point = { latitude: number; longitude: number };
export interface RoadLeg { distanceMeters: number; durationSeconds: number }
export interface RoadRoute { outbound: RoadLeg; inbound?: RoadLeg }

export function roadLeg(value: unknown): RoadLeg | null {
  if (!value || typeof value !== "object") return null;
  const { distanceMeters, durationSeconds } = value as Partial<RoadLeg>;
  if (typeof distanceMeters !== "number" || !(distanceMeters > 0 && distanceMeters <= 1_500_000) ||
      typeof durationSeconds !== "number" || !(durationSeconds > 0 && durationSeconds <= 86_400)) return null;
  return { distanceMeters, durationSeconds };
}

export function readRoadRouteRequest(value: unknown) {
  if (!value || typeof value !== "object") return null;
  const { origin, destination, roundTrip } = value as Record<string, unknown>;
  if (!hasCoordinates(origin) || !hasCoordinates(destination) || typeof roundTrip !== "boolean" ||
      (origin.latitude === destination.latitude && origin.longitude === destination.longitude)) return null;
  return { origin, destination, roundTrip };
}

export function roadRouteUrl(base: string, origin: Point, destination: Point): URL {
  const url = new URL(base);
  if (url.protocol !== "https:" || url.username || url.password || url.search || url.hash) throw new Error("Proveedor de rutas inválido.");
  const coordinates = [origin, destination].map(({ longitude, latitude }) => `${longitude.toFixed(7)},${latitude.toFixed(7)}`).join(";");
  url.pathname = `${url.pathname.replace(/\/$/, "")}/route/v1/driving/${coordinates}`;
  url.search = new URLSearchParams({ overview: "false", steps: "false", radiuses: "300;300" }).toString();
  return url;
}

export async function fetchRoadLeg(base: string, origin: Point, destination: Point): Promise<RoadLeg> {
  const response = await fetch(roadRouteUrl(base, origin, destination), {
    redirect: "error", signal: AbortSignal.timeout(7_000),
  });
  if (!response.ok) throw new Error("No se encontró una ruta por carretera.");
  const { code, routes } = await response.json();
  const first = Array.isArray(routes) ? routes[0] : undefined;
  const leg = code === "Ok" && first && roadLeg({ distanceMeters: first.distance, durationSeconds: first.duration });
  if (!leg) throw new Error("No se encontró una ruta por carretera.");
  return leg;
}
