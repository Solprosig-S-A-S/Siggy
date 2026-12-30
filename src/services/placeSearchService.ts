import { hasCoordinates, MapLocation, normalizeMapLocation } from "../../supabase/functions/_shared/location.ts";

// User-triggered suggestions are debounced by the picker, cached and serialized here.
// A configurable Photon instance can replace the public demo.
const endpoint = import.meta.env?.VITE_PHOTON_URL || "https://photon.komoot.io";
export type SearchArea = [west: number, south: number, east: number, north: number];
export const cartagenaSearchArea: SearchArea = [-75.95, 10.08, -75.24, 10.71];
export const cartagenaSearchCenter = { latitude: 10.391, longitude: -75.5055 };
const cache = new Map<string, MapLocation[]>();
let nextRequest = 0;
let queue = Promise.resolve();

function fromFeature(feature: any): MapLocation | null {
  const coordinates = feature?.geometry?.coordinates;
  if (feature?.geometry?.type !== "Point" || !Array.isArray(coordinates)) return null;
  const point = { latitude: coordinates[1], longitude: coordinates[0] };
  if (!hasCoordinates(point)) return null;
  const p = feature.properties || {};
  const municipality = String(p.city || p.town || p.village || (["city", "town", "village", "municipality"].includes(p.osm_value || p.type) ? p.name : "") || p.county || "").slice(0, 100);
  const street = [p.street, p.housenumber].filter(Boolean).join(" ");
  const label = [...new Set([p.name, street, municipality, p.state, p.country].filter(value => typeof value === "string" && value.trim()))].join(", ").slice(0, 255);
  if (!label) return null;
  return normalizeMapLocation({ ...point, label, municipality, source: "search" });
}

async function request(path: string, params: URLSearchParams, signal: AbortSignal): Promise<MapLocation[]> {
  const url = new URL(path, endpoint);
  if (url.protocol !== "https:" && url.hostname !== "localhost") throw new Error("La búsqueda de lugares requiere un proveedor HTTPS.");
  url.search = params.toString();
  const key = url.toString();
  if (cache.has(key)) return cache.get(key)!;
  const previous = queue;
  let release!: () => void;
  queue = new Promise(resolve => { release = resolve; });
  await previous;
  if (signal.aborted) { release(); throw new DOMException("Cancelado", "AbortError"); }
  try {
    const pause = Math.max(0, nextRequest - Date.now());
    if (pause) await new Promise<void>((resolve, reject) => {
      const cancel = () => { clearTimeout(timer); signal.removeEventListener("abort", cancel); reject(new DOMException("Cancelado", "AbortError")); };
      const timer = setTimeout(() => { signal.removeEventListener("abort", cancel); resolve(); }, pause);
      signal.addEventListener("abort", cancel, { once: true });
    });
    if (signal.aborted) throw new DOMException("Cancelado", "AbortError");
  } catch (error) { release(); throw error; }
  nextRequest = Date.now() + 1100;
  const timeout = AbortSignal.timeout(12000);
  const controller = new AbortController();
  const cancel = () => controller.abort();
  signal.addEventListener("abort", cancel, { once: true }); timeout.addEventListener("abort", cancel, { once: true });
  try {
    if (signal.aborted) throw new DOMException("Cancelado", "AbortError");
    const response = await fetch(url, { signal: controller.signal, referrerPolicy: "strict-origin-when-cross-origin", credentials: "omit" });
    if (!response.ok) throw new Error(response.status === 429 ? "La búsqueda está ocupada. Puedes seleccionar directamente en el mapa." : "No se pudo consultar el buscador. Puedes seleccionar directamente en el mapa.");
    const data = await response.json();
    if (!Array.isArray(data.features)) throw new Error("El buscador no devolvió lugares válidos.");
    const places = data.features.map(fromFeature).filter((place: MapLocation | null): place is MapLocation => place !== null);
    if (cache.size >= 100) cache.delete(cache.keys().next().value!);
    cache.set(key, places); return places;
  } catch (error) {
    if (timeout.aborted && !signal.aborted) throw new Error("La búsqueda tardó demasiado. El mapa sigue disponible para elegir el punto.");
    if (error instanceof TypeError) throw new Error("No se pudo conectar con la búsqueda de lugares. Elige el punto directamente en el mapa.");
    throw error;
  } finally { signal.removeEventListener("abort", cancel); timeout.removeEventListener("abort", cancel); release(); }
}

export async function searchPlaces(query: string, signal: AbortSignal, area?: SearchArea): Promise<MapLocation[]> {
  const q = query.trim();
  if (q.length < 3 || q.length > 200) throw new Error("Escribe entre 3 y 200 caracteres para buscar un lugar.");
  const params = new URLSearchParams({ q, limit: "5" });
  if (!area) return request("/api/", params, signal);
  const [west, south, east, north] = area;
  params.set("bbox", area.join(","));
  const center = area === cartagenaSearchArea
    ? cartagenaSearchCenter
    : { latitude: (south + north) / 2, longitude: (west + east) / 2 };
  params.set("lon", String(center.longitude));
  params.set("lat", String(center.latitude));
  const places = await request("/api/", params, signal);
  return places.filter(({ latitude, longitude }) => longitude >= west && longitude <= east && latitude >= south && latitude <= north);
}

export function describePoint(point: MapLocation, signal: AbortSignal): Promise<MapLocation[]> {
  if (!hasCoordinates(point)) throw new Error("Selecciona primero un punto en el mapa.");
  return request("/reverse", new URLSearchParams({ lat: String(point.latitude), lon: String(point.longitude), limit: "1", radius: "0.1" }), signal);
}

// Only send the location fragment to the place provider, never the order or its contact fields.
export function orderPlaceHints(address:string){
  const cleaned=address.replace(/\S+@\S+/g," ").replace(/https?:\/\/\S+/gi," ")
    .replace(/\b(?:contacto|responsable|tel[eé]fono|tel|celular|whatsapp|correo|indicaciones|observaciones)\b.*$/is,"")
    .replace(/(?:\+?57[\s.-]*)?[36](?:[\s.-]*\d){9}\b/g," ")
    .replace(/\b(?:piso|oficina|local|apto|apartamento)\s*[:#-]?\s*\d+\w*/gi," ")
    .replace(/["“”]/g,"").replace(/\s+/g," ").trim().slice(0,200);
  if(cleaned.length<3||/^(?:pendiente|por definir|sin direcci[oó]n|no aplica|virtual|por confirmar)$/i.test(cleaned))return [];
  const zone=cleaned.match(/\b(?:Turbaco|Arjona|Turbana|Santa Rosa|Villanueva|Clemencia|Cartagena)\b/i)?.[0];
  const area=cleaned.match(/\b(?:Mamonal|Bocagrande|Manga|Getseman[ií]|Alto Bosque|El Bosque|La Boquilla|Pasacaballos|El Poz[oó]n|Bar[uú]|Centro(?: Hist[oó]rico)?)\b/i)?.[0]
    ??cleaned.match(/\bbarrio\s+([^,;]{3,45})/i)?.[1]?.trim();
  const fallback=area?[area,zone||"Cartagena"].join(", "):zone;
  return fallback&&fallback.toLowerCase()!==cleaned.toLowerCase()?[cleaned,fallback]:[cleaned];
}
