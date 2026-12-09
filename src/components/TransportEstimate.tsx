import React, { useRef, useState } from "react";
import type { MapLocation } from "../../supabase/functions/_shared/location.ts";
import { readRoadRouteRequest, roadLeg } from "../../supabase/functions/_shared/roadRoute.ts";
import { getSupabaseClient } from "../lib/supabase";
import { budgetNumber } from "../services/quoteBudget";
import { budgetTransportCost, cartagenaTaxiDecree, cartagenaTransportRates, estimateUrbanCarFare, isMamonalRoute, mamonalFareReference, transportFareSources } from "../services/transportEstimate";
import {
  ALTO_BOSQUE_TARIFF_TABLE,
  matchAltoBosqueDestination,
  type AltoBosqueTariffEntry,
} from "../services/cartagenaTransportCalculator";
import { CoordinateLocationPicker } from "./CoordinateLocationPicker";

type EstimateMode = "tarifario" | "daily" | "route";
type FareSource = "" | "urbano" | keyof typeof transportFareSources;
type TransportBand = keyof typeof cartagenaTransportRates;
interface LegInput { km: string; minutes: string; source: FareSource; fare: string }
const emptyLeg: LegInput = { km: "", minutes: "", source: "", fare: "" };
const cop = new Intl.NumberFormat("es-CO", { style: "currency", currency: "COP", maximumFractionDigits: 0 });
const decimal = new Intl.NumberFormat("es-CO", { maximumFractionDigits: 2 });

function priceForLeg(leg: LegInput, specificRoute: boolean) {
  const km = Number(leg.km), minutes = Number(leg.minutes);
  if (!(km > 0 && km <= 1_500 && minutes > 0 && minutes <= 1_440)) return null;
  if (!leg.source || (leg.source === "urbano" && specificRoute)) return null;
  const fare = leg.source === "urbano" ? estimateUrbanCarFare(km, minutes) : budgetNumber(leg.fare);
  return fare !== null && fare > 0 ? fare : null;
}

function LegFields({ label, value, specificRoute, onChange }: { label: string; value: LegInput; specificRoute: boolean; onChange: (patch: Partial<LegInput>) => void }) {
  const source = value.source === "urbano" && specificRoute ? "" : value.source;
  return <div className="transport-estimate-leg" role="group" aria-label={label}>
    <strong>{label}</strong>
    <div className="transport-estimate-fields">
      <label>Kilómetros por carretera
        <input className="input-clean" type="number" step="0.01" min="0.01" max="1500"
          value={value.km} onChange={event => onChange({ km: event.target.value })} />
      </label>
      <label>Minutos de viaje
        <input className="input-clean" type="number" step="0.1" min="0.1" max="1440"
          value={value.minutes} onChange={event => onChange({ minutes: event.target.value })} />
      </label>
      <label>Referencia de precio
        <select className="input-clean" value={source} onChange={event => onChange({ source: event.target.value as FareSource, fare: "" })}>
          <option value="">Selecciona una referencia</option>
          {Object.keys(transportFareSources).map(source => <option key={source}>{source}</option>)}
          {!specificRoute && <option value="urbano">Aproximado urbano de SIGGY</option>}
        </select>
      </label>
      {source && source !== "urbano" && <label>Precio consultado (COP)
        <input className="input-clean" type="number" step="1" min="1" value={value.fare}
          onChange={event => onChange({ fare: event.target.value })} />
      </label>}
    </div>
    {source && source !== "urbano" && <a href={transportFareSources[source]} target="_blank" rel="noreferrer">Consultar {source}</a>}
    {source === "urbano" && (Number(value.km) > 20 || Number(value.minutes) > 60) &&
      <small>Consulta el precio del trayecto con un proveedor.</small>}
  </div>;
}

interface Props {
  destination: MapLocation | null;
  transportRows: { id: string; label: string; quantity: number | null }[];
  canAddRow: boolean;
  onApply: (details: { rowId: string; description: string; quantity: number; unitCost: number }) => void;
}

export function TransportEstimate({ destination, transportRows, canAddRow, onApply }: Props) {
  const initialMatchedTariff = matchAltoBosqueDestination(
    `${destination?.label || ""} ${destination?.municipality || ""}`,
  );
  const [mode, setMode] = useState<EstimateMode>("tarifario");
  const [barrioQuery, setBarrioQuery] = useState(initialMatchedTariff?.destino ?? "");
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
  const [origin, setOrigin] = useState<MapLocation | null>(null);
  const [showOriginMap, setShowOriginMap] = useState(false);
  const [outbound, setOutbound] = useState(emptyLeg);
  const [inbound, setInbound] = useState(emptyLeg);
  const [roundTrip, setRoundTrip] = useState(false);
  const [vehicles, setVehicles] = useState(String((transportRows.length === 1 ? transportRows[0].quantity : null) ?? 1));
  const [extras, setExtras] = useState("0");
  const [special, setSpecial] = useState(false);
  const [rowId, setRowId] = useState(transportRows.length === 1 ? transportRows[0].id : "");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const revision = useRef(0);
  const route = readRoadRouteRequest({ origin, destination, roundTrip });
  const mamonal = isMamonalRoute(origin, destination);
  const specificRoute = mamonal || special;
  const selectedBand = band ?? (isMamonalRoute(destination) ? "mamonal" : "urbano");
  const rate = cartagenaTransportRates[selectedBand];
  const matchedTariff: AltoBosqueTariffEntry | null = matchAltoBosqueDestination(barrioQuery);
  const surchargeNum = Math.max(0, Math.min(100, Number(internalSurchargePct) || 0));
  const surchargeFactor = 1 + surchargeNum / 100;
  const suggestedTariffIda = matchedTariff
    ? Math.round((matchedTariff.tarifaIda * surchargeFactor) / 500) * 500 + (tariffNightIda ? 1100 : 0)
    : null;
  const suggestedTariffVuelta = !tariffIncludeReturn
    ? 0
    : matchedTariff
      ? Math.round((matchedTariff.tarifaVuelta * surchargeFactor) / 500) * 500 + (tariffNightVuelta ? 1100 : 0)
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

  const updateOrigin = (point: MapLocation | null) => {
    if (point?.latitude !== origin?.latitude || point?.longitude !== origin?.longitude) {
      revision.current++;
      setBusy(false);
      setOutbound(emptyLeg);
      setInbound(emptyLeg);
      setMessage("");
    }
    setOrigin(point);
  };

  const calculateRoute = async () => {
    const client = getSupabaseClient();
    if (!route || !client || busy) return;
    const request = ++revision.current;
    setMessage("");
    setBusy(true);
    try {
      const points = [route.origin, route.destination].map(({ latitude, longitude }) => ({ latitude, longitude }));
      const { data, error } = await client.functions.invoke("transport-route", {
        body: { origin: points[0], destination: points[1], roundTrip },
      });
      const ida = roadLeg(data?.outbound), vuelta = roadLeg(data?.inbound);
      if (error || !ida || (roundTrip && !vuelta)) throw new Error();
      if (request !== revision.current) return;
      setOutbound(value => ({ ...value, km: Math.max(.01, ida.distanceMeters / 1_000).toFixed(2), minutes: Math.max(.1, ida.durationSeconds / 60).toFixed(1) }));
      if (vuelta) setInbound(value => ({ ...value, km: Math.max(.01, vuelta.distanceMeters / 1_000).toFixed(2), minutes: Math.max(.1, vuelta.durationSeconds / 60).toFixed(1) }));
      setMessage("Distancia y duración estimadas por carretera.");
    } catch {
      if (request === revision.current) setMessage("La ruta automática no está disponible. Abre Google Maps e introduce la distancia y la duración en carro.");
    } finally {
      if (request === revision.current) setBusy(false);
    }
  };

  const outboundPrice = priceForLeg(outbound, specificRoute), inboundPrice = roundTrip ? priceForLeg(inbound, specificRoute) : 0;
  const count = budgetNumber(vehicles, true), additional = budgetNumber(extras);
  const dayCount = budgetNumber(days, true), tripCount = budgetNumber(trips, true), dayExtras = budgetNumber(dailyExtras);
  const costPerDay = tripCount === null || dayExtras === null ? null : rate.perRide * tripCount + dayExtras;
  const unitCost = mode === "tarifario"
    ? (tariffDayCount === null || tariffPerDay === null ? null : budgetNumber(String(tariffPerDay * tariffDayCount)))
    : mode === "daily"
      ? (dayCount === null || costPerDay === null ? null : budgetNumber(String(costPerDay * dayCount)))
      : (outboundPrice === null || inboundPrice === null || additional === null ? null : budgetTransportCost(outboundPrice, inboundPrice, additional));
  const total = unitCost && count ? budgetNumber(String(unitCost * count)) : null;
  const validRow = rowId ? transportRows.some(row => row.id === rowId) : canAddRow;
  return <section className="transport-estimate" aria-label="Estimar transporte en Cartagena">
    <h3>Transporte en carro · Cartagena</h3>
    <div className="quote-budget-actions">
      <button type="button" className="action-btn-outline" aria-pressed={mode === "tarifario"} onClick={() => setMode("tarifario")}>Tarifario Alto Bosque</button>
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
              setBarrioQuery(event.target.value);
              setTariffCustomIda(null);
              setTariffCustomVuelta(null);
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
        <label>Recargo interno (%)
          <input className="input-clean" type="number" min="0" max="100" step="1"
            value={internalSurchargePct} onChange={event => {
              setInternalSurchargePct(event.target.value);
              setTariffCustomIda(null);
              setTariffCustomVuelta(null);
            }} />
        </label>
        <label>Días de traslado
          <input className="input-clean" type="number" min="1" step="1"
            value={tariffDays} onChange={event => setTariffDays(event.target.value)} />
        </label>
        <label>Cargos adicionales por día (COP)
          <input className="input-clean" type="number" min="0" step="500"
            value={tariffExtras} onChange={event => setTariffExtras(event.target.value)} />
        </label>
      </div>
      {matchedTariff && (
        <p style={{ margin: "4px 0" }}>
          <strong>{matchedTariff.zona} · {matchedTariff.destino}</strong>
          {surchargeNum > 0 ? ` (+${surchargeNum}% recargo interno)` : ""}
        </p>
      )}
      <div className="transport-estimate-leg" role="group" aria-label="Trayecto de ida">
        <strong>1. Ida (Alto Bosque → Destino)</strong>
        <div className="transport-estimate-fields">
          <label>Valor ida (COP)
            <input className="input-clean" type="number" min="0" step="500"
              value={tariffCustomIda ?? (suggestedTariffIda !== null ? String(suggestedTariffIda) : "")}
              onChange={event => setTariffCustomIda(event.target.value)} />
          </label>
          <label className="quote-budget-market-toggle">
            <input type="checkbox" checked={tariffNightIda} onChange={event => {
              setTariffNightIda(event.target.checked);
              setTariffCustomIda(null);
            }} />
            Nocturno ida (+$1.100)
          </label>
        </div>
      </div>
      <div className="transport-estimate-leg" role="group" aria-label="Trayecto de vuelta">
        <strong>2. Vuelta (Destino → Alto Bosque)</strong>
        <div className="transport-estimate-fields">
          <label className="quote-budget-market-toggle">
            <input type="checkbox" checked={tariffIncludeReturn} onChange={event => {
              setTariffIncludeReturn(event.target.checked);
              setTariffCustomVuelta(null);
            }} />
            Incluir vuelta
          </label>
          <label>Valor vuelta (COP)
            <input className="input-clean" type="number" min="0" step="500"
              disabled={!tariffIncludeReturn}
              value={!tariffIncludeReturn ? "0" : (tariffCustomVuelta ?? (suggestedTariffVuelta !== null ? String(suggestedTariffVuelta) : ""))}
              onChange={event => setTariffCustomVuelta(event.target.value)} />
          </label>
          <label className="quote-budget-market-toggle">
            <input type="checkbox" disabled={!tariffIncludeReturn} checked={tariffNightVuelta} onChange={event => {
              setTariffNightVuelta(event.target.checked);
              setTariffCustomVuelta(null);
            }} />
            Nocturno vuelta (+$1.100)
          </label>
        </div>
      </div>
      {tariffPerDay !== null && (
        <p>
          <strong>{cop.format(tariffPerDay)} por vehículo al día</strong>{" "}
          (Ida {cop.format(effectiveTariffIda ?? 0)} + Vuelta {cop.format(effectiveTariffVuelta ?? 0)}
          {(tariffExtraVal ?? 0) > 0 ? ` + Extras ${cop.format(tariffExtraVal ?? 0)}` : ""})
        </p>
      )}
      <small>
        Tarifario interno SOLPROSIG (Base Alto Bosque · referencia Decreto 0051 del 20/02/2026 Cuadro I Centro).{" "}
        <a href={cartagenaTaxiDecree} target="_blank" rel="noreferrer">Ver Decreto 0051 de 2026</a>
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
    </> : !destination ? <p role="status">Selecciona el lugar de la actividad en el mapa para cotizar por ruta.</p> : <>
    <p>Destino de la actividad <strong>{destination.label || destination.municipality || transportPointLabel(destination)}</strong></p>
    <details onToggle={event => setShowOriginMap(event.currentTarget.open)}>
      <summary>{origin ? `Salida · ${origin.label || transportPointLabel(origin)}` : "Elegir punto de salida"}</summary>
      {showOriginMap && <CoordinateLocationPicker value={origin} onChange={updateOrigin} focusCartagena departure />}
    </details>
    <label className="quote-budget-market-toggle">
      <input type="checkbox" checked={roundTrip} disabled={busy} onChange={event => setRoundTrip(event.target.checked)} />
      Incluir regreso al punto de salida
    </label>
    <div className="quote-budget-actions">
      <button type="button" className="action-btn-outline" disabled={!route || busy} onClick={() => void calculateRoute()}>
        {busy ? "Calculando…" : "Calcular ruta por carretera"}
      </button>
      {route && <a href={mapsLink(false)} target="_blank" rel="noreferrer">Ver ida en Google Maps</a>}
      {route && roundTrip && <a href={mapsLink(true)} target="_blank" rel="noreferrer">Ver regreso en Google Maps</a>}
    </div>
    {message && <p role="status">{message}</p>}
    <fieldset disabled={!route || busy} className="transport-estimate-inputs">
      {mamonal ? <p>En Mamonal, consulta el precio para la portería y el horario de cada tramo. El Universal documentó carreras de inDrive hacia la zona de $30.000 a $40.000 COP en 2022. <a href={mamonalFareReference} target="_blank" rel="noreferrer">Ver referencia histórica</a></p>
        : <label className="quote-budget-market-toggle"><input type="checkbox" checked={special} onChange={event => setSpecial(event.target.checked)} />
          Zona industrial, aeropuerto o viaje fuera de la ciudad
        </label>}
      <LegFields label="Ida" value={outbound} specificRoute={specificRoute} onChange={patch => setOutbound(value => ({ ...value, ...patch }))} />
      {roundTrip && <LegFields label="Regreso" value={inbound} specificRoute={specificRoute} onChange={patch => setInbound(value => ({ ...value, ...patch }))} />}
      <small>Consulta cada carrera para el punto y la hora previstos. Registra solamente los cargos adicionales que queden por pagar.</small>
    </fieldset>
    </>}
    <fieldset disabled={mode === "route" && (!route || busy)} className="transport-estimate-inputs">
      <div className="transport-estimate-fields">
        <label>Vehículos<input className="input-clean" type="number" min="1" step="1" value={vehicles} onChange={event => setVehicles(event.target.value)} /></label>
        {mode === "route" && <label>Cargos adicionales por vehículo (COP)<input className="input-clean" type="number" min="0" step="1" value={extras} onChange={event => setExtras(event.target.value)} /></label>}
        {transportRows.length > 0 && <label>Partida de transporte
          <select className="input-clean" value={rowId} onChange={event => {
            const id = event.target.value;
            setRowId(id);
            setVehicles(String(transportRows.find(row => row.id === id)?.quantity ?? 1));
          }}>
            {canAddRow && <option value="">Agregar partida nueva</option>}
            {!canAddRow && !rowId && <option value="" disabled>Selecciona una partida</option>}
            {transportRows.map(row => <option value={row.id} key={row.id}>Reemplazar · {row.label}</option>)}
          </select>
        </label>}
      </div>
      <div className="quote-budget-actions">
        {total !== null && unitCost !== null && <p><strong>{cop.format(total)} total estimado</strong> · {cop.format(unitCost)} por vehículo</p>}
        <button type="button" className="action-btn-primary" disabled={total === null || !validRow} onClick={() => {
          if (count === null || unitCost === null || !validRow) return;
          const describeLeg = (leg: LegInput) => `${decimal.format(Number(leg.km))} km / ${decimal.format(Number(leg.minutes))} min (${leg.source === "urbano" ? "estim. SIGGY" : leg.source})`;
          const tariffLabel = matchedTariff
            ? `${matchedTariff.destino} (${matchedTariff.zona})`
            : (barrioQuery.trim() || "Cartagena");
          const tariffDesc = `Transporte Alto Bosque ↔ ${tariffLabel} · Ida ${cop.format(effectiveTariffIda ?? 0)}${tariffIncludeReturn ? ` · Vuelta ${cop.format(effectiveTariffVuelta ?? 0)}` : " (solo ida)"}${tariffDayCount && tariffDayCount > 1 ? ` · ${tariffDayCount} días` : ""}${surchargeNum > 0 ? ` · +${surchargeNum}%` : ""}`;
          onApply({ rowId, quantity: count, unitCost,
            description: mode === "tarifario"
              ? tariffDesc.slice(0, 180)
              : mode === "daily"
                ? `Transporte diario · ${rate.label} · ${dayCount} ${dayCount === 1 ? "día" : "días"} · ${tripCount} ${tripCount === 1 ? "trayecto" : "trayectos"} por día`
                : `Carro · Ida ${describeLeg(outbound)}${roundTrip ? ` · Regreso ${describeLeg(inbound)}` : ""}`,
          });
        }}>{rowId ? "Reemplazar partida con el estimado" : "Agregar estimado al presupuesto"}</button>
      </div>
    </fieldset>
  </section>;
}

function transportPointLabel(point: MapLocation) {
  return `${point.latitude.toFixed(5)}, ${point.longitude.toFixed(5)}`;
}
