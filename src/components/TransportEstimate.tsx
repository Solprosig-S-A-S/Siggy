import React, { useLayoutEffect, useRef, useState } from "react";
import type { MapLocation } from "../../supabase/functions/_shared/location.ts";
import { readRoadRouteRequest, roadLeg, type RoadLeg, type RoadRoute } from "../../supabase/functions/_shared/roadRoute.ts";
import { getSupabaseClient } from "../lib/supabase";
import { captureAccountGuard } from "../lib/accountStorage";
import { budgetNumber } from "../services/quoteBudget";
import { isRideApp } from "../services/transportFareHistory";
import { budgetTransportCost, canUseOfficialTaxiRoute, cartagenaOfficialTaxiRoutes, cartagenaTaxiDecree, cartagenaTaxiNightCop, cartagenaTransportRates, estimateUrbanCarFare, isCartagenaMunicipality, isMamonalRoute, mamonalFareReference, officialTaxiFare, transportBudgetTotals, transportFareSources, type OfficialTaxiRoute } from "../services/transportEstimate";
import {
  ALTO_BOSQUE_TARIFF_TABLE,
  matchAltoBosqueDestination,
  type AltoBosqueTariffEntry,
} from "../services/cartagenaTransportCalculator";
import { CoordinateLocationPicker } from "./CoordinateLocationPicker";
import { TransportFareHistory } from "./TransportFareHistory";

export type EstimateMode = "tarifario" | "daily" | "route";
type FareSource = "" | "urbano" | keyof typeof transportFareSources;
type TransportBand = keyof typeof cartagenaTransportRates;
interface LegInput {
  km: string; minutes: string; measuredKm?: number; measuredMinutes?: number;
  source: FareSource; fare: string; historicalFare?: boolean; officialRoute: OfficialTaxiRoute | ""; officialRouteConfirmed: boolean; night: boolean;
}
const emptyLeg: LegInput = { km: "", minutes: "", source: "", fare: "", officialRoute: "", officialRouteConfirmed: false, night: false };
const cop = new Intl.NumberFormat("es-CO", { style: "currency", currency: "COP", maximumFractionDigits: 0 });
const decimal = new Intl.NumberFormat("es-CO", { maximumFractionDigits: 2 });

function priceForLeg(leg: LegInput, specificRoute: boolean, routeMatches: boolean) {
  const km = Number(leg.km), minutes = Number(leg.minutes);
  if (!(km > 0 && km <= 1_500 && minutes > 0 && minutes <= 1_440)) return null;
  if (!leg.source || (leg.source === "urbano" && specificRoute)) return null;
  if (leg.officialRoute && (!leg.officialRouteConfirmed || !routeMatches)) return null;
  const fare = leg.source === "urbano"
    ? estimateUrbanCarFare(leg.measuredKm ?? km, leg.measuredMinutes ?? minutes)
    : leg.source === "Taxi de Cartagena" && leg.officialRoute ? officialTaxiFare(leg.officialRoute, leg.night)
    : budgetNumber(leg.fare);
  return fare !== null && fare > 0 ? fare : null;
}

function measuredLeg(previous: LegInput, measured: RoadLeg, canSuggestUrban: boolean): LegInput {
  const km = measured.distanceMeters / 1_000;
  const minutes = measured.durationSeconds / 60;
  const source = previous.source || (canSuggestUrban && estimateUrbanCarFare(km, minutes) !== null ? "urbano" : "");
  return { ...previous, measuredKm: km, measuredMinutes: minutes, source, km: Math.max(.01, km).toFixed(2), minutes: Math.max(.1, minutes).toFixed(1) };
}

function discardMeasuredLeg(leg: LegInput): LegInput {
  return { ...leg, km: leg.measuredKm === undefined ? leg.km : "", minutes: leg.measuredMinutes === undefined ? leg.minutes : "",
    measuredKm: undefined, measuredMinutes: undefined };
}

function LegFields({ label, value, price, specificRoute, routeMatches, from, to, onChange }: {
  label: string;
  value: LegInput;
  price: number | null;
  specificRoute: boolean;
  routeMatches: boolean;
  from: MapLocation | null;
  to: MapLocation | null;
  onChange: (patch: Partial<LegInput>) => void;
}) {
  const source = value.source === "urbano" && specificRoute ? "" : value.source;
  return <div className="transport-estimate-leg" role="group" aria-label={label}>
    <strong>{label}</strong>
    <div className="transport-estimate-fields">
      <label>Kilómetros por carretera
        <input className="input-clean" type="number" step="0.01" min="0.01" max="1500"
          value={value.km} onChange={event => onChange({ km: event.target.value, measuredKm: undefined })} />
      </label>
      <label>Minutos de viaje
        <input className="input-clean" type="number" step="0.1" min="0.1" max="1440"
          value={value.minutes} onChange={event => onChange({ minutes: event.target.value, measuredMinutes: undefined })} />
      </label>
      <label>Referencia de precio
        <select className="input-clean" value={source} onChange={event => onChange({ source: event.target.value as FareSource, fare: "", historicalFare: false, officialRoute: "", officialRouteConfirmed: false, night: false })}>
          <option value="">Selecciona una referencia</option>
          {Object.keys(transportFareSources).map(source => <option key={source}>{source}</option>)}
          {!specificRoute && <option value="urbano">Aproximado urbano de SIGGY</option>}
        </select>
      </label>
      {source && source !== "urbano" && !value.officialRoute && <label>{value.historicalFare ? "Promedio histórico (COP)" : "Precio consultado (COP)"}
        <input className="input-clean" type="number" step="1" min="1" value={value.fare}
          onChange={event => onChange({ fare: event.target.value, historicalFare: false })} />
      </label>}
    </div>
    {source === "Taxi de Cartagena" && <div className="transport-estimate-fields">
      <label>Ruta oficial de taxi (2026)
        <select className="input-clean" value={value.officialRoute} onChange={event => onChange({ officialRoute: event.target.value as LegInput["officialRoute"], fare: "", officialRouteConfirmed: false, night: false })}>
          <option value="">Ingresar el precio consultado</option>
          {Object.entries(cartagenaOfficialTaxiRoutes).map(([key, route]) => <option key={key} value={key}>{route.label} · {cop.format(route.fare)}</option>)}
        </select>
        <small>Elige solo si coinciden exactamente la salida y el destino.</small>
      </label>
      {value.officialRoute && !routeMatches && <p role="status">Los sectores del mapa difieren de la ruta oficial seleccionada.</p>}
      {value.officialRoute && routeMatches && <>
        <label className="quote-budget-market-toggle">
          <input type="checkbox" checked={value.officialRouteConfirmed} onChange={event => onChange({ officialRouteConfirmed: event.target.checked })} />
          Confirmo que ambos puntos corresponden a la ruta oficial
        </label>
        <label className="quote-budget-market-toggle">
          <input type="checkbox" checked={value.night} onChange={event => onChange({ night: event.target.checked })} />
          Nocturno, de 7 p. m. a 5 a. m. (+{cop.format(cartagenaTaxiNightCop)})
        </label>
      </>}
    </div>}
    {source && source !== "urbano" && <a href={transportFareSources[source]} target="_blank" rel="noreferrer">Consultar {source}</a>}
    {isRideApp(source) && from && to && (from.latitude !== to.latitude || from.longitude !== to.longitude) &&
      <TransportFareHistory key={`${source}:${from.latitude},${from.longitude}:${to.latitude},${to.longitude}`}
        route={{ provider: source, from, to }} manualFare={value.historicalFare ? null : budgetNumber(value.fare)}
        appliedAverage={value.historicalFare ? budgetNumber(value.fare) : null} onAverage={amount =>
          onChange({ fare: amount === null ? "" : String(amount), historicalFare: amount !== null })} />}
    {source === "urbano" && Number(value.km) > 0 && Number(value.minutes) > 0 && price === null &&
      <small>Consulta el precio del trayecto con un proveedor.</small>}
    {price !== null && <p><strong>{cop.format(price)}</strong> por carrera{source === "urbano" && " · estimado SIGGY"}{value.historicalFare && " · promedio registrado"}</p>}
  </div>;
}

interface Props {
  destination: MapLocation | null;
  destinationLocked: boolean;
  onDestinationChange: (point: MapLocation | null) => void;
  mode: EstimateMode;
  setMode: (mode: EstimateMode) => void;
  transportRows: { id: string; label: string; quantity: number | null; origin?: MapLocation }[];
  canAddRow: boolean;
  onApply: (details: { rowId: string; description: string; quantity: number; unitCost: number; transportOrigin?: MapLocation }) => void;
}

export function TransportEstimate({ destination, destinationLocked, onDestinationChange, mode, setMode, transportRows, canAddRow, onApply }: Props) {
  const initialMatchedTariff = matchAltoBosqueDestination(
    `${destination?.label || ""} ${destination?.municipality || ""}`,
  );
  const [customBarrio, setCustomBarrio] = useState<string | null>(null);
  const barrioQuery = customBarrio ?? initialMatchedTariff?.destino ?? "";
  const [internalSurchargePct, setInternalSurchargePct] = useState("0");
  const [tariffDays, setTariffDays] = useState("1");
  const [tariffIncludeReturn, setTariffIncludeReturn] = useState(true);
  const [tariffNightIda, setTariffNightIda] = useState(false);
  const [tariffNightVuelta, setTariffNightVuelta] = useState(false);
  const [tariffCustomIda, setTariffCustomIda] = useState<string | null>(null);
  const [tariffCustomVuelta, setTariffCustomVuelta] = useState<string | null>(null);
  const [tariffExtras, setTariffExtras] = useState("0");
  const [band, setBand] = useState<TransportBand | null>(null);
  const [days, setDays] = useState("1");
  const [trips, setTrips] = useState("2");
  const [dailyExtras, setDailyExtras] = useState("0");
  const [origin, setOrigin] = useState<MapLocation | null>(transportRows.length === 1 ? transportRows[0].origin ?? null : null);
  const [selectedEndpoint, setSelectedEndpoint] = useState<"origin" | "destination">("origin");
  const endpoint = destinationLocked ? "origin" : selectedEndpoint;
  const [road, setRoad] = useState<RoadRoute | null>(null);
  const [outbound, setOutbound] = useState(emptyLeg);
  const [inbound, setInbound] = useState(emptyLeg);
  const [roundTrip, setRoundTrip] = useState(false);
  const [routeDays, setRouteDays] = useState("1");
  const [vehicles, setVehicles] = useState(String((transportRows.length === 1 ? transportRows[0].quantity : null) ?? 1));
  const [extras, setExtras] = useState("0");
  const [special, setSpecial] = useState(false);
  const [rowId, setRowId] = useState(transportRows.length === 1 ? transportRows[0].id : "");
  const [busy, setBusy] = useState(false);
  const [editRoute, setEditRoute] = useState(false);
  const [message, setMessage] = useState("");
  const revision = useRef(0);
  const route = readRoadRouteRequest({ origin, destination, roundTrip });
  const mamonal = isMamonalRoute(origin, destination);
  const places = [origin, destination].flatMap(point => point ? [point.label, point.municipality] : [])
    .join(" ").normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
  const outsideCartagena = [origin, destination].some(point => point?.municipality.trim() && !isCartagenaMunicipality(point.municipality));
  const specificRoute = mamonal || special || outsideCartagena || /\b(?:aeropuerto|baru|manzanillo|turbaco|zona industrial)\b/.test(places);
  const canSuggestUrban = !specificRoute && Boolean(origin && destination &&
    isCartagenaMunicipality(origin.municipality) && isCartagenaMunicipality(destination.municipality));
  const selectedBand = band ?? (isMamonalRoute(destination) ? "mamonal" : "urbano");
  const rate = cartagenaTransportRates[selectedBand];
  const matchedTariff: AltoBosqueTariffEntry | null = matchAltoBosqueDestination(barrioQuery);
  const surchargeNum = budgetNumber(internalSurchargePct || "0");
  const validSurcharge = surchargeNum !== null && surchargeNum <= 100;
  const surchargeFactor = 1 + (surchargeNum ?? 0) / 100;
  const suggestedTariffIda = matchedTariff
    ? Math.round((matchedTariff.tarifaIda * surchargeFactor) / 500) * 500 + (tariffNightIda ? cartagenaTaxiNightCop : 0)
    : null;
  const suggestedTariffVuelta = !tariffIncludeReturn
    ? 0
    : matchedTariff
      ? Math.round((matchedTariff.tarifaVuelta * surchargeFactor) / 500) * 500 + (tariffNightVuelta ? cartagenaTaxiNightCop : 0)
      : null;
  const effectiveTariffIda = tariffCustomIda !== null
    ? budgetNumber(tariffCustomIda)
    : suggestedTariffIda;
  const effectiveTariffVuelta = !tariffIncludeReturn
    ? 0
    : tariffCustomVuelta !== null
      ? budgetNumber(tariffCustomVuelta)
      : suggestedTariffVuelta;
  const tariffDayCount = budgetNumber(tariffDays, true);
  const tariffExtraVal = budgetNumber(tariffExtras);
  const tariffPerDay = effectiveTariffIda !== null && effectiveTariffVuelta !== null && tariffExtraVal !== null
    ? effectiveTariffIda + effectiveTariffVuelta + tariffExtraVal
    : null;
  const mapsLink = (reverse: boolean) => {
    if (!route) return undefined;
    const points = reverse ? [route.destination, route.origin] : [route.origin, route.destination];
    const params = new URLSearchParams({ api: "1", origin: `${points[0].latitude},${points[0].longitude}`,
      destination: `${points[1].latitude},${points[1].longitude}`, travelmode: "driving" });
    return `https://www.google.com/maps/dir/?${params}`;
  };

  useLayoutEffect(() => {
    setBusy(false);
    setEditRoute(false);
    setOutbound(emptyLeg);
    setInbound(emptyLeg);
    setMessage("");
    setRoad(null);
    setExtras("0");
    setSpecial(false);
    return () => { revision.current++; };
  }, [origin?.latitude, origin?.longitude, destination?.latitude, destination?.longitude]);
  useLayoutEffect(() => {
    setCustomBarrio(null);
    setTariffCustomIda(null);
    setTariffCustomVuelta(null);
    setTariffExtras("0");
    setBand(null);
    setDailyExtras("0");
  }, [destination?.latitude, destination?.longitude]);

  const calculateRoute = async () => {
    if (!route || busy) return;
    const request = ++revision.current;
    setMessage("");
    setBusy(true);
    try {
      const guard = captureAccountGuard();
      const client = getSupabaseClient();
      if (!client) throw new Error("Sin conexión con SIGGY.");
      const points = [route.origin, route.destination].map(({ latitude, longitude }) => ({ latitude, longitude }));
      const { data, error } = await client.functions.invoke("transport-route", {
        body: { origin: points[0], destination: points[1], roundTrip },
      });
      guard();
      const ida = roadLeg(data?.outbound), vuelta = roundTrip ? roadLeg(data?.inbound) : null;
      if (error || (!ida && !vuelta)) throw new Error();
      if (request !== revision.current) return;
      setRoad(previous => ({ outbound: ida ?? undefined, inbound: roundTrip ? vuelta ?? undefined : previous?.inbound }));
      setOutbound(value => ida ? measuredLeg(value, ida, canSuggestUrban) : discardMeasuredLeg(value));
      if (roundTrip) setInbound(value => vuelta ? measuredLeg(value, vuelta, canSuggestUrban) : discardMeasuredLeg(value));
      setMessage(ida && (!roundTrip || vuelta) ? "Distancia y duración estimadas por carretera."
        : `Consulta ${ida ? "el regreso" : "la ida"} en Google Maps e introduce su distancia y duración.`);
    } catch {
      if (request !== revision.current) return;
      setRoad(previous => roundTrip ? null : { inbound: previous?.inbound });
      const manualLeg = (leg: LegInput): LegInput => ({
        ...discardMeasuredLeg(leg), source: leg.source || (canSuggestUrban ? "urbano" : ""),
      });
      setOutbound(manualLeg);
      if (roundTrip) setInbound(manualLeg);
      setMessage("No pudimos consultar la ruta por carretera.");
    } finally {
      if (request === revision.current) setBusy(false);
    }
  };

  const outboundMatches = !outbound.officialRoute || canUseOfficialTaxiRoute(outbound.officialRoute, origin, destination);
  const inboundMatches = !inbound.officialRoute || canUseOfficialTaxiRoute(inbound.officialRoute, destination, origin);
  const outboundPrice = priceForLeg(outbound, specificRoute, outboundMatches);
  const inboundPrice = roundTrip ? priceForLeg(inbound, specificRoute, inboundMatches) : 0;
  const count = budgetNumber(vehicles, true), additional = budgetNumber(extras);
  const dayCount = budgetNumber(days, true), tripCount = budgetNumber(trips, true), dayExtras = budgetNumber(dailyExtras);
  const routeDayCount = budgetNumber(routeDays, true);
  const costPerDay = tripCount === null || dayExtras === null ? null : rate.perRide * tripCount + dayExtras;
  const routeCost = !route || outboundPrice === null || inboundPrice === null || additional === null
    ? null : budgetTransportCost(outboundPrice, inboundPrice, additional);
  const totals = mode === "tarifario" ? transportBudgetTotals(validSurcharge ? tariffPerDay : null, tariffDayCount, count)
    : mode === "daily" ? transportBudgetTotals(costPerDay, dayCount, count)
    : transportBudgetTotals(routeCost, routeDayCount, count);
  const missingRoad = !road?.outbound || (roundTrip && !road.inbound);
  const showLegs = editRoute || outboundPrice === null || inboundPrice === null;
  const routeStarted = Boolean(message || road || editRoute);
  const needsFallback = routeStarted && !editRoute && !road?.outbound &&
    !(roundTrip && road?.inbound) && outboundPrice === null;
  function useDailyFallback() {
    setDays(routeDays);
    setTrips(roundTrip ? "2" : "1");
    setDailyExtras(extras);
    setMode("daily");
  }
  function selectTrip(both: boolean) {
    if (both === roundTrip) return;
    setRoundTrip(both);
    if (!both && road?.outbound) setMessage("");
    if (both && !road?.inbound && road?.outbound) setMessage("Calcula el regreso o introduce sus datos.");
  }
  const validRow = rowId ? transportRows.some(row => row.id === rowId) : canAddRow;
  return <section className="transport-estimate" aria-label="Estimar transporte en Cartagena">
    <h3>Transporte en carro · Cartagena</h3>
    <div className="quote-budget-actions transport-estimate-modes" role="group" aria-label="Modalidad de transporte">
      <button type="button" className="action-btn-outline" aria-label="Tarifario Alto Bosque" aria-pressed={mode === "tarifario"} onClick={() => setMode("tarifario")}>Alto Bosque</button>
      <button type="button" className="action-btn-outline" aria-pressed={mode === "daily"} onClick={() => setMode("daily")}>Cuota diaria</button>
      <button type="button" className="action-btn-outline" aria-pressed={mode === "route"} onClick={() => setMode("route")}>Por ruta</button>
    </div>
    {mode === "tarifario" ? <>
      <div className="transport-estimate-fields">
        <label>Barrio / sector (Zonas 1–11)
          <input
            className="input-clean"
            type="text"
            list="budget-alto-bosque-destinos"
            placeholder="Ej. Mamonal, Manga, Bocagrande, Trece de Junio..."
            value={barrioQuery}
            onChange={event => {
              setCustomBarrio(event.target.value);
              setTariffCustomIda(null);
              setTariffCustomVuelta(null);
              setTariffExtras("0");
            }}
          />
          <datalist id="budget-alto-bosque-destinos">
            {ALTO_BOSQUE_TARIFF_TABLE.map(row => (
              <option key={`${row.zona}-${row.destino}`} value={row.destino}>
                {row.zona} · Ida {cop.format(row.tarifaIda)} / Vuelta {cop.format(row.tarifaVuelta)}
              </option>
            ))}
          </datalist>
        </label>
        <label>Ajuste interno opcional (%)
          <input className="input-clean" type="number" min="0" max="100" step="1"
            aria-invalid={!validSurcharge} value={internalSurchargePct} onChange={event => setInternalSurchargePct(event.target.value)} />
          {!validSurcharge && <small>Ingresa un porcentaje entero entre 0 y 100.</small>}
        </label>
        <label>Días de traslado
          <input className="input-clean" type="number" min="1" step="1"
            value={tariffDays} onChange={event => setTariffDays(event.target.value)} />
        </label>
        <label>Cargos adicionales por día (COP)
          <input className="input-clean" type="number" min="0" step="1"
            value={tariffExtras} onChange={event => setTariffExtras(event.target.value)} />
        </label>
      </div>
      {matchedTariff && (
        <p style={{ margin: "4px 0" }}>
          <strong>{matchedTariff.zona} · {matchedTariff.destino}</strong>
          {validSurcharge && surchargeNum > 0 ? ` (+${surchargeNum}% recargo interno)` : ""}
        </p>
      )}
      <div className="transport-estimate-leg" role="group" aria-label="Trayecto de ida">
        <strong>1. Ida (Alto Bosque → Destino)</strong>
        <div className="transport-estimate-fields">
          <label>Valor ida (COP)
            <input className="input-clean" type="number" min="0" step="1"
              value={tariffCustomIda ?? (suggestedTariffIda !== null ? String(suggestedTariffIda) : "")}
              onChange={event => setTariffCustomIda(event.target.value)} />
          </label>
          {tariffCustomIda === null ? <label className="quote-budget-market-toggle">
            <input type="checkbox" checked={tariffNightIda} onChange={event => setTariffNightIda(event.target.checked)} />
            Nocturno ida (+{cop.format(cartagenaTaxiNightCop)})
          </label> : <button type="button" className="action-btn-outline" disabled={!matchedTariff} onClick={() => setTariffCustomIda(null)}>Usar valor del tarifario para ida</button>}
        </div>
      </div>
      <div className="transport-estimate-leg" role="group" aria-label="Trayecto de vuelta">
        <strong>2. Vuelta (Destino → Alto Bosque)</strong>
        <div className="transport-estimate-fields">
          <label className="quote-budget-market-toggle">
            <input type="checkbox" checked={tariffIncludeReturn} onChange={event => setTariffIncludeReturn(event.target.checked)} />
            Incluir vuelta
          </label>
          <label>Valor vuelta (COP)
            <input className="input-clean" type="number" min="0" step="1"
              disabled={!tariffIncludeReturn}
              value={!tariffIncludeReturn ? "0" : (tariffCustomVuelta ?? (suggestedTariffVuelta !== null ? String(suggestedTariffVuelta) : ""))}
              onChange={event => setTariffCustomVuelta(event.target.value)} />
          </label>
          {tariffCustomVuelta === null ? <label className="quote-budget-market-toggle">
            <input type="checkbox" disabled={!tariffIncludeReturn} checked={tariffNightVuelta} onChange={event => setTariffNightVuelta(event.target.checked)} />
            Nocturno vuelta (+{cop.format(cartagenaTaxiNightCop)})
          </label> : <button type="button" className="action-btn-outline" disabled={!matchedTariff || !tariffIncludeReturn} onClick={() => setTariffCustomVuelta(null)}>Usar valor del tarifario para vuelta</button>}
        </div>
      </div>
      {validSurcharge && tariffPerDay !== null && (
        <p>
          <strong>{cop.format(tariffPerDay)} por vehículo al día</strong>{" "}
          (Ida {cop.format(effectiveTariffIda ?? 0)} + Vuelta {cop.format(effectiveTariffVuelta ?? 0)}
          {(tariffExtraVal ?? 0) > 0 ? ` + Extras ${cop.format(tariffExtraVal ?? 0)}` : ""})
        </p>
      )}
      <small>
        Valores internos desde Alto Bosque. Para una carrera de taxi publicada en el Decreto 0051 o un precio de app, usa «Por ruta».
        {matchedTariff?.tipo.startsWith("Incluye peaje") && ` ${matchedTariff.tipo}.`}
      </small>
    </> : mode === "daily" ? <>
      <div className="transport-estimate-fields">
        <label>Tipo de recorrido<select className="input-clean" value={selectedBand} onChange={event => setBand(event.target.value as TransportBand)}>
          {Object.entries(cartagenaTransportRates).map(([key, option]) => <option key={key} value={key}>{option.label} · {cop.format(option.perRide)} por trayecto</option>)}
        </select></label>
        <label>Días de traslado<input className="input-clean" type="number" min="1" step="1" value={days} onChange={event => setDays(event.target.value)} /></label>
        <label>Trayectos diarios por vehículo<input className="input-clean" type="number" min="1" step="1" value={trips} onChange={event => setTrips(event.target.value)} /></label>
        <label>Cargos diarios por vehículo (COP)<input className="input-clean" type="number" min="0" step="1" value={dailyExtras} onChange={event => setDailyExtras(event.target.value)} /></label>
      </div>
      {costPerDay !== null && <p><strong>{cop.format(costPerDay)} por vehículo al día</strong></p>}
      <small>Referencia de presupuesto de diciembre de 2026. Para aeropuerto, traslados fuera de la ciudad o una tarifa consultada, usa «Por ruta». <a href={cartagenaTaxiDecree} target="_blank" rel="noreferrer">Ver tarifario de taxis de Cartagena</a></small>
    </> : <>
    <div className="transport-route-endpoints" role="group" aria-label="Puntos del recorrido">
      <button type="button" className="action-btn-outline" aria-pressed={endpoint === "origin"} onClick={() => setSelectedEndpoint("origin")}>
        A · Salida<span>{origin ? transportPointLabel(origin) : "Seleccionar punto de recogida"}</span>
      </button>
      <button type="button" className="action-btn-outline" aria-pressed={endpoint === "destination"} disabled={destinationLocked} onClick={() => setSelectedEndpoint("destination")}>
        B · Llegada<span>{destination ? transportPointLabel(destination) : "Seleccionar ubicación de la actividad"}</span>
      </button>
    </div>
    <CoordinateLocationPicker value={endpoint === "origin" ? origin : destination}
      onChange={endpoint === "origin" ? setOrigin : onDestinationChange} focusCartagena
      routeMap={{ endpoint, otherPoint: endpoint === "origin" ? destination : origin,
        outbound: road?.outbound?.path, inbound: roundTrip ? road?.inbound?.path : undefined }} />
    {destinationLocked && <p className="text-muted">Esta propuesta ya está agendada. Modifica el lugar desde el calendario.</p>}
    {!route && <p role="status">{origin && destination ? "La salida y la llegada deben ser puntos distintos." : "Selecciona ambos puntos para consultar el recorrido."}</p>}
    <div className="quote-budget-actions">
    <div className="route-choice" role="group" aria-label="Trayectos por día">
      <button type="button" aria-pressed={!roundTrip} disabled={busy} onClick={() => selectTrip(false)}>Solo ida</button>
      <button type="button" aria-pressed={roundTrip} disabled={busy} onClick={() => selectTrip(true)}>Ida y regreso</button>
    </div>
    <button type="button" className="action-btn-primary" disabled={!route || busy}
      onClick={() => void calculateRoute()}>
      {busy ? "Calculando…" : !routeStarted ? "Calcular ruta por carretera" : "Recalcular ruta"}
    </button>
    {route && !busy && !routeStarted && <button type="button" className="action-btn-outline"
      onClick={() => setEditRoute(true)}>Ingresar datos a mano</button>}
    </div>
    {route && !busy && routeStarted && <>
      {missingRoad && message && (outboundPrice === null || inboundPrice === null) && <div className="route-warning">
        <span role="status">{message}</span>
        {needsFallback && <button type="button" className="action-btn-outline" onClick={() => setEditRoute(true)}>
          Ingresar datos de Google Maps
        </button>}
        {(!specificRoute || mamonal) && <button type="button" className="action-btn-outline" onClick={useDailyFallback}>Usar cuota diaria</button>}
      </div>}
      {outboundPrice !== null && inboundPrice !== null && <div className="route-breakdown">
        <div><strong>Ida · {cop.format(outboundPrice)}</strong>
          <span>{decimal.format(Number(outbound.km))} km · {decimal.format(Number(outbound.minutes))} min · {fareOriginLabel(outbound)}</span></div>
        {roundTrip && <div><strong>Regreso · {cop.format(inboundPrice)}</strong>
          <span>{decimal.format(Number(inbound.km))} km · {decimal.format(Number(inbound.minutes))} min · {fareOriginLabel(inbound)}</span></div>}
        <button type="button" className="action-btn-outline" aria-expanded={showLegs} onClick={() => setEditRoute(!editRoute)}>
          {editRoute ? "Listo" : "Ajustar tarifas y ruta"}
        </button>
      </div>}
      {road?.outbound?.path && roundTrip && road.inbound?.path && <small>Ida en azul · Regreso en línea punteada</small>}
      {showLegs && !needsFallback && <fieldset className="transport-estimate-inputs">
        <div className="quote-budget-actions">
          <a href={mapsLink(false)} target="_blank" rel="noreferrer">Ver ida en Google Maps</a>
          {roundTrip && <a href={mapsLink(true)} target="_blank" rel="noreferrer">Ver regreso en Google Maps</a>}
        </div>
      {mamonal ? <p>En Mamonal, consulta el precio para la portería y el horario de cada tramo. El Universal documentó carreras de inDrive hacia la zona de $30.000 a $40.000 COP en 2022. <a href={mamonalFareReference} target="_blank" rel="noreferrer">Ver referencia histórica</a></p>
        : <label className="quote-budget-market-toggle"><input type="checkbox" checked={special} onChange={event => setSpecial(event.target.checked)} />
          Zona industrial, aeropuerto o viaje fuera de la ciudad
        </label>}
      <div className="route-leg-grid">
      <LegFields label="Ida" value={outbound} price={outboundPrice} specificRoute={specificRoute} routeMatches={outboundMatches}
        from={origin} to={destination} onChange={patch => { setEditRoute(true); setOutbound(value => ({ ...value, ...patch })); }} />
      {roundTrip && <LegFields label="Regreso" value={inbound} price={inboundPrice} specificRoute={specificRoute} routeMatches={inboundMatches}
        from={destination} to={origin} onChange={patch => { setEditRoute(true); setInbound(value => ({ ...value, ...patch })); }} />}
      </div>
      <small>Revisa el precio de cada trayecto según el horario previsto.</small>
      </fieldset>}
    </>}
    </>}
    {(mode !== "route" || (route && !busy && routeStarted && !needsFallback)) && <fieldset className="transport-estimate-inputs">
      <div className="transport-estimate-fields">
        <label>Vehículos<input className="input-clean" type="number" min="1" step="1" value={vehicles} onChange={event => setVehicles(event.target.value)} /></label>
        {mode === "route" && <>
          <label>Días de traslado<input className="input-clean" type="number" min="1" step="1" value={routeDays} onChange={event => setRouteDays(event.target.value)} /></label>
          <label>Cargos diarios por vehículo (COP)<input className="input-clean" type="number" min="0" step="1" value={extras} onChange={event => setExtras(event.target.value)} /></label>
        </>}
        {transportRows.length > 0 && <label>Partida de transporte
          <select className="input-clean" value={rowId} onChange={event => {
            const id = event.target.value;
            const selected = transportRows.find(row => row.id === id);
            setRowId(id);
            setVehicles(String(selected?.quantity ?? 1));
            if (selected?.origin) setOrigin(selected.origin);
          }}>
            {canAddRow && <option value="">Agregar partida nueva</option>}
            {!canAddRow && !rowId && <option value="" disabled>Selecciona una partida</option>}
            {transportRows.map(row => <option value={row.id} key={row.id}>Reemplazar · {row.label}</option>)}
          </select>
        </label>}
      </div>
      <div className="quote-budget-actions transport-total">
        <div role="status">
          {totals ? <>
            <strong>{cop.format(totals.total)} total estimado</strong>
            <span>{mode === "route" && routeCost !== null
              ? cop.format(routeCost) + " por vehículo al día × " + routeDayCount + (routeDayCount === 1 ? " día" : " días") + " × " + count + (count === 1 ? " vehículo" : " vehículos")
              : cop.format(totals.unitCost) + " por vehículo"}</span>
          </> : <span>{mode === "route" && (outboundPrice === null || inboundPrice === null)
            ? "Completa " + (outboundPrice === null ? "la ida" : "el regreso") + " para calcular el total."
            : "Revisa los valores para calcular el total."}</span>}
        </div>
        <button type="button" className="action-btn-primary" disabled={!totals || !validRow} onClick={() => {
          if (count === null || !totals || !validRow) return;
          const describeLeg = (leg: LegInput) => {
            const source = leg.officialRoute ? "Taxi DATT 2026" : leg.source === "urbano" ? "estim. SIGGY" : leg.source;
            return `${decimal.format(Number(leg.km))} km / ${decimal.format(Number(leg.minutes))} min (${leg.historicalFare ? "prom. " : ""}${source})`;
          };
          const tariffLabel = matchedTariff
            ? `${matchedTariff.destino} (${matchedTariff.zona})`
            : (barrioQuery.trim() || "Cartagena");
          const tariffDesc = `Transporte Alto Bosque · ${tariffLabel} · ${tariffIncludeReturn ? "Ida y vuelta" : "Solo ida"}${tariffDayCount && tariffDayCount > 1 ? ` · ${tariffDayCount} días` : ""}`;
          const routeDescription = route && origin && destination
            ? `Carro${routeDayCount && routeDayCount > 1 ? ` · ${routeDayCount} días` : ""} · ${transportPointLabel(origin).slice(0, 30)} → ${transportPointLabel(destination).slice(0, 30)} · Ida ${describeLeg(outbound)}${roundTrip ? ` · Regreso ${describeLeg(inbound)}` : ""}`
            : "";
          onApply({ rowId, quantity: count, unitCost: totals.unitCost, transportOrigin: mode === "route" ? origin ?? undefined : undefined,
            description: mode === "tarifario"
              ? tariffDesc.slice(0, 180)
              : mode === "daily"
                ? `Transporte diario · ${rate.label} · ${dayCount} ${dayCount === 1 ? "día" : "días"} · ${tripCount} ${tripCount === 1 ? "trayecto" : "trayectos"} por día`
                : routeDescription.slice(0, 180),
          });
        }}>{rowId ? "Reemplazar partida con el estimado" : "Agregar estimado al presupuesto"}</button>
      </div>
    </fieldset>}
  </section>;
}

function fareOriginLabel(leg: LegInput) {
  if (leg.officialRoute) return "Tarifario oficial de taxi";
  if (leg.historicalFare) return `Promedio registrado · ${leg.source}`;
  if (leg.source === "urbano") return "Estimación de SIGGY";
  return `Precio consultado · ${leg.source}`;
}

function transportPointLabel(point: MapLocation) {
  return point.label || `${point.latitude.toFixed(5)}, ${point.longitude.toFixed(5)}`;
}
