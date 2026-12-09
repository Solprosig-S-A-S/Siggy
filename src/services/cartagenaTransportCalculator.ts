import { hasCoordinates, type MapLocation } from "../../supabase/functions/_shared/location.ts";

// Base operativa SOLPROSIG: Sede El Nuevo Bosque, Cartagena de Indias
export const CARTAGENA_BASE_COORDS = {
  latitude: 10.391,
  longitude: -75.5055,
  label: "Sede El Nuevo Bosque, Cartagena",
} as const;

export type TransportVehicleMode = "TAXI_APP" | "MOTO_AUXILIAR" | "VAN_EQUIPOS";

export interface CartagenaTransportEstimate {
  distanceOneWayKm: number;
  distanceRoundTripKm: number;
  mode: TransportVehicleMode;
  modeLabel: string;
  oneWayFare: number;
  returnFare: number;
  tollName: string | null;
  tollOneWay: number;
  tollRoundTrip: number;
  nightSurchargeRoundTrip: number;
  totalRoundTrip: number;
  referenceNote: string;
}

const EARTH_RADIUS_KM = 6371;
// Factor vial promedio en Cartagena (corredores de bahía, ciénaga y Mamonal)
const ROAD_FACTOR = 1.32;

function toRad(deg: number): number {
  return (deg * Math.PI) / 180;
}

export function haversineKm(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number,
): number {
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) *
      Math.cos(toRad(lat2)) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2);
  return EARTH_RADIUS_KM * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function roundTo500(value: number): number {
  return Math.round(value / 500) * 500;
}

/**
 * Detecta peajes vigentes de Bolívar (Categoría I · tarifas 2026)
 * según coordenadas o municipio destino desde El Nuevo Bosque, Cartagena.
 */
function detectBolivarToll(
  point: { latitude: number; longitude: number },
  municipalityOrLabel: string,
): { name: string | null; oneWay: number; note?: string } {
  const text = municipalityOrLabel.toLowerCase();

  // Peaje Marahuaco (Vía al Mar · Ruta Costera): $22.200 Cat I
  if (
    point.latitude >= 10.54 ||
    text.includes("marahuaco") ||
    text.includes("arroyo grande") ||
    text.includes("lomita arena") ||
    text.includes("barranquilla")
  ) {
    return { name: "Peaje Marahuaco (Vía al Mar)", oneWay: 22200 };
  }

  // Peaje Pasacaballos (hacia Barú / Isla Barú): $12.800 Cat I
  if (
    point.latitude <= 10.265 ||
    text.includes("barú") ||
    text.includes("baru") ||
    text.includes("playa blanca")
  ) {
    return { name: "Peaje Pasacaballos", oneWay: 12800 };
  }

  // Peaje Bayunca (Cordialidad): $12.600 Cat I
  if (
    (point.longitude >= -75.39 && point.latitude >= 10.42) ||
    text.includes("bayunca") ||
    text.includes("clemencia") ||
    text.includes("santa catalina")
  ) {
    return { name: "Peaje Bayunca (Cordialidad)", oneWay: 12600 };
  }

  // Peaje Gambote (Troncal de Occidente sur): $12.600 Cat I
  if (
    (point.latitude <= 10.26 && point.longitude >= -75.42) ||
    text.includes("gambote") ||
    text.includes("mahates") ||
    text.includes("san juan") ||
    text.includes("el carmen")
  ) {
    return { name: "Peaje Gambote", oneWay: 12600 };
  }

  // Peaje Turbaco: suspensión vigente Cat I/II (referencia $5.800)
  if (text.includes("turbaco") || text.includes("arjona")) {
    return {
      name: null,
      oneWay: 0,
      note: "Peaje Turbaco Cat. I/II con cobro suspendido (si se reactiva, sumar $5.800 por trayecto).",
    };
  }

  return { name: null, oneWay: 0 };
}

/**
 * Calcula el costo estimado de transporte IDA Y VUELTA desde Sede El Nuevo Bosque (Cartagena)
 * basado en distancia vial y tarifas de referencia 2026 (Decreto 0051 de 2026 DATT Cartagena).
 */
export function calculateCartagenaRoundTripTransport(
  location: MapLocation | { latitude: number; longitude: number; label?: string; municipality?: string } | null | undefined,
  options?: {
    mode?: TransportVehicleMode;
    nightSurcharge?: boolean;
  },
): CartagenaTransportEstimate | null {
  if (!hasCoordinates(location)) return null;

  const mode: TransportVehicleMode = options?.mode ?? "TAXI_APP";
  const nightSurcharge = Boolean(options?.nightSurcharge);

  const straightKm = haversineKm(
    CARTAGENA_BASE_COORDS.latitude,
    CARTAGENA_BASE_COORDS.longitude,
    location.latitude,
    location.longitude,
  );
  const distanceOneWayKm = Math.max(0.8, Number((straightKm * ROAD_FACTOR).toFixed(1)));
  const distanceRoundTripKm = Number((distanceOneWayKm * 2).toFixed(1));

  const labelText = `${location.municipality || ""} ${location.label || ""}`;
  const toll = detectBolivarToll(location, labelText);

  let oneWayFare = 0;
  let modeLabel = "Taxi / App (Auxiliar / Facilitador)";
  let nightPerTrip = 0;

  if (mode === "MOTO_AUXILIAR") {
    modeLabel = "Moto / Diligencia auxiliar";
    // Mínima $6.000 hasta 3 km + $1.300/km adicional
    const extraKm = Math.max(0, distanceOneWayKm - 3);
    oneWayFare = roundTo500(6000 + extraKm * 1300);
    nightPerTrip = nightSurcharge ? 1000 : 0;
  } else if (mode === "VAN_EQUIPOS") {
    modeLabel = "Vehículo / Van con equipos";
    // Base $22.000 hasta 3 km + $3.600/km adicional
    const extraKm = Math.max(0, distanceOneWayKm - 3);
    oneWayFare = roundTo500(22000 + extraKm * 3600);
    nightPerTrip = nightSurcharge ? 2500 : 0;
  } else {
    // TAXI_APP · Referencia Decreto 0051 de 2026 DATT Cartagena:
    // Mínima $12.250 (hasta 3 km) + $2.700/km adicional (ej. Mamonal ~13 km ≈ $39.500, Zona Norte ~16 km ≈ $47.500)
    modeLabel = "Taxi oficial / App (Auxiliar / Facilitador)";
    const extraKm = Math.max(0, distanceOneWayKm - 3);
    oneWayFare = distanceOneWayKm <= 3 ? 12250 : roundTo500(12250 + extraKm * 2700);
    // Decreto 0051 de 2026: recargo nocturno 7:00 p.m. - 5:00 a.m. = $1.100
    nightPerTrip = nightSurcharge ? 1100 : 0;
  }

  const returnFare = oneWayFare;
  // Motos no pagan peaje en Colombia
  const tollOneWay = mode === "MOTO_AUXILIAR" ? 0 : toll.oneWay;
  const tollRoundTrip = tollOneWay * 2;
  const nightSurchargeRoundTrip = nightPerTrip * 2;
  const totalRoundTrip = oneWayFare + returnFare + tollRoundTrip + nightSurchargeRoundTrip;

  const referenceNote =
    toll.note ||
    (mode === "TAXI_APP"
      ? "Referencia Decreto 0051 de 2026 DATT Cartagena (mínima $12.250 · nocturno $1.100 desde 7:00 p.m.)."
      : mode === "MOTO_AUXILIAR"
        ? "Referencia transporte ligero/auxiliar en Cartagena (sin peajes)."
        : "Referencia vehículo de carga liviana / equipos SST ida y vuelta desde El Nuevo Bosque.");

  return {
    distanceOneWayKm,
    distanceRoundTripKm,
    mode,
    modeLabel,
    oneWayFare,
    returnFare,
    tollName: tollOneWay > 0 ? toll.name : null,
    tollOneWay,
    tollRoundTrip,
    nightSurchargeRoundTrip,
    totalRoundTrip,
    referenceNote,
  };
}

export const CARTAGENA_REFERENCE_ZONES_2026 = [
  {
    codigo: "CTG-URB-CERCANO",
    nombre: "Cartagena Urbana Cercana (El Bosque, Manga, Pie de la Popa, Zaragocilla)",
    distanciaIdaKm: "2 – 5 km",
    taxiIdaVuelta: "$24.500 – $35.000",
    vanIdaVuelta: "$44.000 – $58.000",
    peajes: "Sin peaje",
  },
  {
    codigo: "CTG-CENTRO-BOCA",
    nombre: "Centro Histórico, Bocagrande, Castillogrande, Crespo, Aeropuerto",
    distanciaIdaKm: "6 – 9 km",
    taxiIdaVuelta: "$41.000 – $57.000",
    vanIdaVuelta: "$66.000 – $88.000",
    peajes: "Sin peaje",
  },
  {
    codigo: "CTG-MAMONAL",
    nombre: "Zona Industrial de Mamonal (Km 1 – Km 12) y Pasacaballos",
    distanciaIdaKm: "10 – 17 km",
    taxiIdaVuelta: "$63.000 – $96.000",
    vanIdaVuelta: "$94.000 – $145.000",
    peajes: "Sin peaje hasta Mamonal ($25.600 I/V si cruza Pasacaballos)",
  },
  {
    codigo: "CTG-ZONA-NORTE",
    nombre: "Zona Norte (Manzanillo, Serena del Mar, Terminal Norte, Zona Franca)",
    distanciaIdaKm: "14 – 22 km",
    taxiIdaVuelta: "$84.000 – $102.000",
    vanIdaVuelta: "$123.000 – $180.000",
    peajes: "$44.400 I/V si cruza Peaje Marahuaco",
  },
  {
    codigo: "BOL-TURBACO",
    nombre: "Turbaco y Conurbación (intermunicipal)",
    distanciaIdaKm: "14 – 18 km",
    taxiIdaVuelta: "$75.000 – $96.000",
    vanIdaVuelta: "$120.000 – $155.000",
    peajes: "Peaje Turbaco Cat. I/II suspendido (ref. $11.600 I/V)",
  },
  {
    codigo: "BOL-ARJONA-BAYUNCA",
    nombre: "Arjona, Bayunca, Clemencia, Gambote",
    distanciaIdaKm: "24 – 38 km",
    taxiIdaVuelta: "$135.000 – $210.000",
    vanIdaVuelta: "$195.000 – $295.000",
    peajes: "$25.200 I/V (Peaje Bayunca o Gambote)",
  },
] as const;
