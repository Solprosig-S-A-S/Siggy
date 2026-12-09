import { hasCoordinates, type MapLocation } from "../../supabase/functions/_shared/location.ts";
import { cartagenaTaxiNightCop } from "./transportEstimate";

// Base operativa SOLPROSIG S.A.S.: Alto Bosque, Cartagena de Indias
export const CARTAGENA_BASE_COORDS = {
  latitude: 10.391,
  longitude: -75.5055,
  label: "Alto Bosque, Cartagena",
} as const;

export type TransportVehicleMode = "TAXI_APP" | "MOTO_AUXILIAR" | "VAN_EQUIPOS";

export interface AltoBosqueTariffEntry {
  destino: string;
  zona: string;
  tipo: string;
  tarifaIda: number;
  tarifaVuelta: number;
}

export interface CartagenaTransportEstimate {
  distanceOneWayKm: number;
  distanceRoundTripKm: number;
  mode: TransportVehicleMode;
  modeLabel: string;
  matchedTariff: AltoBosqueTariffEntry | null;
  internalSurchargePct: number;
  oneWayFare: number;
  returnFare: number;
  nightSurchargeRoundTrip: number;
  totalRoundTrip: number;
  referenceNote: string;
}

/**
 * Tarifario Interno de Transporte – SOLPROSIG S.A.S.
 * Origen / destino base: ALTO BOSQUE – Cartagena
 * Referencia: Decreto 0051 del 20 de febrero de 2026 (Cuadro I: Centro y viceversa).
 */
export const ALTO_BOSQUE_TARIFF_TABLE: AltoBosqueTariffEntry[] = [
  // Zona 1 · $14.000
  ...[
    "Lo Amador", "El Espinal", "El Cabrero", "Canapote", "Pedro Salazar",
    "Pablo VI", "Santa Rita", "Torices", "Bocagrande", "Castillogrande",
    "El Laguito", "Marbella", "Manga", "Mercado Turístico Barrio Chino",
    "Terminal Marítimo (Manga)", "Crespo", "Pie de la Popa", "Pie del Cerro",
  ].map((destino) => ({ destino, zona: "Zona 1", tipo: "Barrio / sector", tarifaIda: 14000, tarifaVuelta: 14000 })),

  // Zona 2 · $16.000
  ...[
    "Daniel Le Maitre", "Alcibia", "Bruselas", "Amberes", "Esperanza",
    "La María", "Martínez Martelo", "El Prado", "Club Suboficiales",
    "Siete de Agosto", "Santa María", "San Francisco",
  ].map((destino) => ({ destino, zona: "Zona 2", tipo: "Barrio / sector", tarifaIda: 16000, tarifaVuelta: 16000 })),

  // Zona 3 · $18.000
  ...[
    "Armenia", "Boston", "Olaya Sector Rafael Núñez", "El Bosque", "Tesca",
    "República del Líbano", "Piedra de Bolívar", "Junín", "Juan XXIII",
    "España", "Amberes hasta los 4 Vientos", "Andalucía",
    "Manzanillo (El Bosque)", "Alto Bosque", "Cartagenita",
  ].map((destino) => ({ destino, zona: "Zona 3", tipo: "Barrio / sector", tarifaIda: 18000, tarifaVuelta: 18000 })),

  // Zona 4 · $17.000
  ...[
    "Escallón Villa", "Unidad Deportiva (Estadio - Plaza de Toros)",
    "Hospital Universitario", "Los Cerros", "República de Chile", "El Cairo",
    "Las Brisas", "Zaragocilla", "Castillito", "José Antonio Galán",
    "San Isidro", "Chiquinquirá", "República de Venezuela", "Cielo Mar",
  ].map((destino) => ({ destino, zona: "Zona 4", tipo: "Barrio / sector", tarifaIda: 17000, tarifaVuelta: 17000 })),

  // Zona 5 · $13.000 y $18.500
  ...[
    "Nuevo Bosque", "El Country (Clínica del Bosque, Univ. Sinú)", "Camagüey",
    "Tacarigua", "La Floresta", "Chipre", "Contadora", "Calamares",
    "La Campiña", "El Carmen",
  ].map((destino) => ({ destino, zona: "Zona 5", tipo: "Barrio / sector", tarifaIda: 13000, tarifaVuelta: 13000 })),
  ...[
    "Olaya Herrera (hasta sector central)", "El Edén", "Las Gaviotas", "Ceballos",
  ].map((destino) => ({ destino, zona: "Zona 5", tipo: "Barrio / sector", tarifaIda: 18500, tarifaVuelta: 18500 })),

  // Zona 6 · $14.000, $18.000, $18.500
  ...[
    "Santa Clara", "Bomba del Amparo",
  ].map((destino) => ({ destino, zona: "Zona 6", tipo: "Barrio / sector", tarifaIda: 14000, tarifaVuelta: 14000 })),
  ...[
    "El Milagro", "La Central", "San Pedro", "Santa Lucía",
    "Blas de Lezo", "Almirante Colón", "La Fragata", "Los Alpes",
  ].map((destino) => ({ destino, zona: "Zona 6", tipo: "Barrio / sector", tarifaIda: 18000, tarifaVuelta: 18000 })),
  ...[
    "Vista Hermosa", "Los Calamares", "Los Ángeles", "El Golf", "El Rubí",
    "Los Almendros", "Villa Sandra", "La Castellana",
  ].map((destino) => ({ destino, zona: "Zona 6", tipo: "Barrio / sector", tarifaIda: 18500, tarifaVuelta: 18500 })),
  { destino: "Trece de Junio", zona: "Zona 6", tipo: "Barrio / sector", tarifaIda: 18500, tarifaVuelta: 23500 },

  // Zona 7 · $20.000
  ...[
    "El Carmelo", "Plan 400", "Urbanización El Jardín", "Ciudad Sevilla",
    "Univ. San Buenaventura", "El Educador", "Los Jardines", "La Consolata",
    "Villa Rubia", "La Concepción", "San Fernando", "Ternera", "La Plazuela",
    "El Recreo", "Urbanización Anita", "La Magdalena", "El Gallo",
    "Las Palmeras", "Fredonia", "El Socorro", "La Princesa",
  ].map((destino) => ({ destino, zona: "Zona 7", tipo: "Barrio / sector", tarifaIda: 20000, tarifaVuelta: 20000 })),

  // Zona 8 · $20.000 y $30.000
  { destino: "San José de los Campanos", zona: "Zona 8", tipo: "Barrio / sector", tarifaIda: 20000, tarifaVuelta: 20000 },
  ...[
    "Universidad Tecnológica - Ternera", "Cervecería Águila - Zona de Conurbación",
    "Ciudadela Once de Noviembre", "Urb. Simón Bolívar", "María Cano",
    "Camilo Torres", "Nazareno", "La Sierrita", "Veinte de Julio",
    "El Reposo", "Las Reinas", "San Pedro Mártir", "Villa Rosa",
    "Luis Carlos Galán", "Las Américas", "La Boquilla", "El Pozón",
  ].map((destino) => ({ destino, zona: "Zona 8", tipo: "Barrio / sector", tarifaIda: 30000, tarifaVuelta: 30000 })),

  // Zona 9 · $35.000
  ...[
    "Flor del Campo", "Villa de Aranjuez", "Bicentenario", "Colombiatón",
    "Unidad Deportiva Rocky Valdez", "Urbanización India Catalina",
  ].map((destino) => ({ destino, zona: "Zona 9", tipo: "Barrio / sector", tarifaIda: 35000, tarifaVuelta: 35000 })),
  { destino: "Mamonal - Zona Industrial", zona: "Zona 9", tipo: "Zona industrial / sector especial", tarifaIda: 35000, tarifaVuelta: 35000 },
  { destino: "Pasacaballos", zona: "Zona 9", tipo: "Zona industrial / sector especial", tarifaIda: 35000, tarifaVuelta: 35000 },

  // Zona 10 · $40.000
  ...[
    "Conjunto Residencial Barcelona / Barceloneta", "Zona Franca",
    "Terminal de Transporte Norte", "Pontezuela", "Laguna Club Terranova",
    "Colegio George Washington", "Universidad Tadeo Lozano",
    "Manzanillo del Mar (casco urbano)", "Punta Canoa",
    "Comfenalco - Takurika", "Hotel Paradise", "Bayunca",
    "Hoteles Spa Karimari, Estelar, Karibana", "Arroyo de Piedra",
    "Arroyo de las Canoas",
  ].map((destino) => ({ destino, zona: "Zona 10", tipo: "Barrio / sector", tarifaIda: 40000, tarifaVuelta: 40000 })),
  { destino: "Arroyo Grande", zona: "Zona 10", tipo: "Incluye peaje Marahuaco", tarifaIda: 40000, tarifaVuelta: 40000 },

  // Zona 11 · Barú y corregimientos
  { destino: "Puente Barú", zona: "Zona 11", tipo: "Barrio / sector", tarifaIda: 50000, tarifaVuelta: 50000 },
  { destino: "Ararca", zona: "Zona 11", tipo: "Barrio / sector", tarifaIda: 60000, tarifaVuelta: 60000 },
  { destino: "Santa Ana", zona: "Zona 11", tipo: "Barrio / sector", tarifaIda: 65000, tarifaVuelta: 65000 },
  { destino: "Playa Blanca", zona: "Zona 11", tipo: "Barrio / sector", tarifaIda: 70000, tarifaVuelta: 70000 },
  { destino: "Aviario", zona: "Zona 11", tipo: "Barrio / sector", tarifaIda: 70000, tarifaVuelta: 70000 },
  { destino: "Punta Iguana", zona: "Zona 11", tipo: "Barrio / sector", tarifaIda: 70000, tarifaVuelta: 70000 },
  { destino: "Corregimiento de Barú (población)", zona: "Zona 11", tipo: "Barrio / sector", tarifaIda: 120000, tarifaVuelta: 120000 },
];

export const ALTO_BOSQUE_ZONE_SUMMARY = [
  { zona: "Zona 1", tarifaMinima: 14000, nota: "Bocagrande, Castillogrande, Manga, Crespo, Cabrero, Torices, Pie de la Popa" },
  { zona: "Zona 2", tarifaMinima: 16000, nota: "Alcibia, Bruselas, Amberes, El Prado, La María, Daniel Le Maitre, San Francisco" },
  { zona: "Zona 3", tarifaMinima: 18000, nota: "Alto Bosque, El Bosque, Boston, Armenia, España, Piedra de Bolívar, Tesca" },
  { zona: "Zona 4", tarifaMinima: 17000, nota: "Escallón Villa, Zaragocilla, Hospital Univ., Estadio, Chiquinquirá, Cielo Mar" },
  { zona: "Zona 5", tarifaMinima: 13000, nota: "Nuevo Bosque, El Country, Calamares, Tacarigua ($13.000) · Gaviotas, Ceballos ($18.500)" },
  { zona: "Zona 6", tarifaMinima: 14000, nota: "Santa Clara, Amparo ($14.000) · Blas de Lezo, Los Alpes ($18.000) · Castellana ($18.500)" },
  { zona: "Zona 7", tarifaMinima: 20000, nota: "Ternera, San Fernando, La Plazuela, El Socorro, El Recreo, Fredonia, Las Palmeras" },
  { zona: "Zona 8", tarifaMinima: 30000, nota: "La Boquilla, El Pozón, UTB Ternera, Conurbación, Simón Bolívar ($30.000)" },
  { zona: "Zona 9", tarifaMinima: 35000, nota: "Mamonal Zona Industrial, Pasacaballos, Bicentenario, Flor del Campo, Colombiatón" },
  { zona: "Zona 10", tarifaMinima: 40000, nota: "Zona Franca, Terminal Norte, Manzanillo del Mar, Barcelona, Bayunca, Karibana, Arroyo Grande" },
  { zona: "Zona 11", tarifaMinima: 50000, nota: "Puente Barú ($50.000), Ararca ($60.000), Santa Ana ($65.000), Playa Blanca ($70.000), Barú ($120.000)" },
] as const;

function normalizeText(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
}

export function matchAltoBosqueDestination(text: string): AltoBosqueTariffEntry | null {
  const norm = normalizeText(text);
  if (!norm) return null;

  // 1. Coincidencia exacta por destino
  const exact = ALTO_BOSQUE_TARIFF_TABLE.find((row) => normalizeText(row.destino) === norm);
  if (exact) return exact;
  // 2. Coincidencia por inclusión (priorizando nombres más largos para evitar falsos positivos)
  const words = ` ${norm.replace(/[^a-z0-9]+/g, " ")} `;
  // La dirección del aeropuerto incluye «Crespo», pero el barrio tiene otro precio.
  if (/\baeropuerto\b|\brafael nunez\b/.test(words)) return null;
  const sorted = [...ALTO_BOSQUE_TARIFF_TABLE].sort((a, b) => b.destino.length - a.destino.length);
  const full = sorted.find(row => words.includes(` ${normalizeText(row.destino).replace(/[^a-z0-9]+/g, " ")} `));
  if (full) return full;
  for (const row of sorted) {
    const destNorm = normalizeText(row.destino);
    const shortName = destNorm.split("(")[0].split("-")[0].trim();
    if (shortName.length >= 4 && !["mamonal", "manzanillo"].includes(shortName) && words.includes(` ${shortName.replace(/[^a-z0-9]+/g, " ")} `)) {
      return row;
    }
  }
  return /\bmamonal\b(?!\s+plaza\b)/.test(words)
    ? ALTO_BOSQUE_TARIFF_TABLE.find((row) => row.destino === "Mamonal - Zona Industrial") ?? null
    : null;
}

const EARTH_RADIUS_KM = 6371;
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
 * Referencia histórica: tabla interna o aproximación a partir de la distancia en línea recta.
 */
export function calculateCartagenaRoundTripTransport(
  location: MapLocation | { latitude: number; longitude: number; label?: string; municipality?: string } | null | undefined,
  options?: {
    mode?: TransportVehicleMode;
    nightSurcharge?: boolean;
    destinoNombre?: string;
    internalSurchargePct?: number;
  },
): CartagenaTransportEstimate | null {
  const hasCoords = hasCoordinates(location);
  const labelText = [
    options?.destinoNombre || "",
    location?.label || "",
    location?.municipality || "",
  ]
    .filter(Boolean)
    .join(" ");

  const matched = matchAltoBosqueDestination(labelText);
  if (!hasCoords && !matched) return null;

  const mode: TransportVehicleMode = options?.mode ?? "TAXI_APP";
  const nightSurcharge = Boolean(options?.nightSurcharge);
  const internalSurchargePct = Math.max(0, Number(options?.internalSurchargePct) || 0);
  const surchargeFactor = 1 + internalSurchargePct / 100;

  let distanceOneWayKm = 0;
  if (hasCoords) {
    const straightKm = haversineKm(
      CARTAGENA_BASE_COORDS.latitude,
      CARTAGENA_BASE_COORDS.longitude,
      location.latitude,
      location.longitude,
    );
    distanceOneWayKm = Math.max(0.8, Number((straightKm * ROAD_FACTOR).toFixed(1)));
  }
  const distanceRoundTripKm = Number((distanceOneWayKm * 2).toFixed(1));

  let baseIda = 0;
  let baseVuelta = 0;
  let modeLabel = "Taxi / App (Tarifario Alto Bosque)";
  let nightPerTrip = 0;

  if (matched) {
    // Escala la referencia interna según la modalidad del vehículo.
    const modeMultiplier =
      mode === "MOTO_AUXILIAR" ? 0.55 : mode === "VAN_EQUIPOS" ? 1.45 : 1;
    baseIda = roundTo500(matched.tarifaIda * modeMultiplier * surchargeFactor);
    baseVuelta = roundTo500(matched.tarifaVuelta * modeMultiplier * surchargeFactor);
    modeLabel =
      mode === "MOTO_AUXILIAR"
        ? "Moto / Diligencia auxiliar"
        : mode === "VAN_EQUIPOS"
          ? "Vehículo / Van con equipos SST"
          : "Taxi / App (Tarifario Alto Bosque)";
    nightPerTrip = nightSurcharge
      ? mode === "VAN_EQUIPOS"
        ? 2500
        : mode === "MOTO_AUXILIAR"
          ? 1000
          : cartagenaTaxiNightCop
      : 0;
  } else {
    const extraKm = Math.max(0, distanceOneWayKm - 3);
    if (mode === "MOTO_AUXILIAR") {
      modeLabel = "Moto / Diligencia auxiliar";
      baseIda = roundTo500((6000 + extraKm * 1300) * surchargeFactor);
      nightPerTrip = nightSurcharge ? 1000 : 0;
    } else if (mode === "VAN_EQUIPOS") {
      modeLabel = "Vehículo / Van con equipos SST";
      baseIda = roundTo500((22000 + extraKm * 3600) * surchargeFactor);
      nightPerTrip = nightSurcharge ? 2500 : 0;
    } else {
      modeLabel = "Taxi / App (Auxiliar / Facilitador)";
      baseIda = roundTo500((distanceOneWayKm <= 3 ? 12250 : 12250 + extraKm * 2700) * surchargeFactor);
      nightPerTrip = nightSurcharge ? cartagenaTaxiNightCop : 0;
    }
    baseVuelta = baseIda;
  }

  const nightSurchargeRoundTrip = nightPerTrip * 2;
  const totalRoundTrip = baseIda + baseVuelta + nightSurchargeRoundTrip;

  const referenceNote = matched
    ? `Tarifario interno Alto Bosque · ${matched.zona} · ${matched.destino}. ${matched.tipo.startsWith("Incluye peaje") ? matched.tipo : "Confirma los peajes del recorrido."}`
    : "Estimación interna por proximidad. Para confirmar el costo, consulta la ruta por carretera y sus peajes.";

  return {
    distanceOneWayKm,
    distanceRoundTripKm,
    mode,
    modeLabel,
    matchedTariff: matched,
    internalSurchargePct,
    oneWayFare: baseIda,
    returnFare: baseVuelta,
    nightSurchargeRoundTrip,
    totalRoundTrip,
    referenceNote,
  };
}

export const CARTAGENA_REFERENCE_ZONES_2026 = ALTO_BOSQUE_ZONE_SUMMARY;
