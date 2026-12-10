export interface MapLocation {
  latitude: number;
  longitude: number;
  label: string;
  municipality: string;
  source: "map" | "search" | "device";
}

export function hasCoordinates(point: unknown): point is { latitude: number; longitude: number } {
  if (!point || typeof point !== "object") return false;
  const value = point as Record<string, unknown>;
  return typeof value.latitude === "number" && Number.isFinite(value.latitude) && Math.abs(value.latitude) <= 90 &&
    typeof value.longitude === "number" && Number.isFinite(value.longitude) && Math.abs(value.longitude) <= 180;
}

export function transportDestinationKey(point: unknown): string {
  return hasCoordinates(point) ? `${point.latitude.toFixed(7)},${point.longitude.toFixed(7)}` : "";
}

export function haversineKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const radians = Math.PI / 180;
  const latDelta = (lat2 - lat1) * radians;
  const lonDelta = (lon2 - lon1) * radians;
  const chord = Math.sin(latDelta / 2) ** 2 +
    Math.cos(lat1 * radians) * Math.cos(lat2 * radians) * Math.sin(lonDelta / 2) ** 2;
  return 6371 * 2 * Math.asin(Math.min(1, Math.sqrt(chord)));
}

export function normalizeMapLocation(value: unknown): MapLocation | null {
  if (!hasCoordinates(value)) return null;
  const raw = value as unknown as Record<string, unknown>;
  if (typeof raw.label !== "string" || typeof raw.municipality !== "string") return null;
  const source = ["map", "search", "device"].includes(String(raw.source)) ? raw.source as MapLocation["source"] : "map";
  return { latitude: Number(value.latitude.toFixed(7)), longitude: Number(value.longitude.toFixed(7)), label: raw.label.trim().slice(0, 255), municipality: raw.municipality.trim().slice(0, 100), source };
}

export function openStreetMapUrl(point: { latitude: number; longitude: number }): string {
  if (!hasCoordinates(point)) throw new Error("Selecciona un punto válido en el mapa.");
  return `https://www.openstreetmap.org/?mlat=${point.latitude}&mlon=${point.longitude}#map=18/${point.latitude}/${point.longitude}`;
}

export function googleMapsDirectionsUrl(point: { latitude: number; longitude: number }): string {
  if (!hasCoordinates(point)) throw new Error("Selecciona un punto válido en el mapa.");
  return `https://www.google.com/maps/dir/?api=1&destination=${point.latitude},${point.longitude}&travelmode=driving`;
}
