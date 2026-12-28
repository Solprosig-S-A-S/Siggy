import React, { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { MapLocation } from "../../supabase/functions/_shared/location.ts";
import { readRoadRouteRequest } from "../../supabase/functions/_shared/roadRoute.ts";
import { budgetNumber } from "../services/quoteBudget";
import { drivingDirections, rideEstimate, rideProviders, routeReferences, type RidePrice, type RouteReferences } from "../services/routeEstimate";
import { transportBudgetTotals } from "../services/transportEstimate";
import type { RideApp } from "../services/transportFareHistory";
import { CoordinateLocationPicker } from "./CoordinateLocationPicker";
import { TransportFareHistory } from "./TransportFareHistory";

interface Props {
  destination: MapLocation | null;
  destinationLocked: boolean;
  previousOrigin?: MapLocation;
  onDestinationChange: (point: MapLocation | null) => void;
  transportRows: { id: string; label: string; quantity: number | null; origin?: MapLocation; unitCost: number | null }[];
  canAddRow: boolean;
  onApply: (details: { rowId: string; description: string; quantity: number; unitCost: number; transportOrigin: MapLocation }) => string | undefined;
}
const cop = new Intl.NumberFormat("es-CO", { style: "currency", currency: "COP", maximumFractionDigits: 0 });
const pointLabel = (place: MapLocation) => place.label.slice(0, 29) || [place.latitude.toFixed(5), place.longitude.toFixed(5)].join(", ");
const noReferences: RouteReferences = { road: {}, outbound: null, inbound: null };
const automatic = { provider: "UberX" as RideApp, value: "", average: false };
type Adjustment = typeof automatic;

function price(adjustment: Adjustment, estimate: RidePrice | null): RidePrice | null {
  if (!adjustment.value) return estimate;
  const amount = budgetNumber(adjustment.value);
  return amount ? { amount, source: (adjustment.average ? "Promedio " : "Precio consultado · ") + adjustment.provider } : null;
}

function PriceHistory({ title, from, to, adjustment, onChange, onRefresh }: {
  title: string; from: MapLocation; to: MapLocation; adjustment: Adjustment;
  onChange: (next: Adjustment) => void; onRefresh: () => void;
}) {
  const amount = budgetNumber(adjustment.value);
  return <div className="transport-estimate-leg">
    <div className="transport-estimate-fields">
      <label>{title} · plataforma
        <select className="input-clean" value={adjustment.provider}
          onChange={event => onChange({ ...automatic, provider: event.target.value as RideApp })}>
          {rideProviders.map(provider => <option key={provider}>{provider}</option>)}
        </select>
      </label>
      <label>Precio consultado (COP)
        <input className="input-clean" inputMode="numeric" placeholder="Automático" value={adjustment.value}
          onChange={event => onChange({ ...adjustment, value: event.target.value, average: false })} />
      </label>
    </div>
    <TransportFareHistory key={adjustment.provider} route={{ provider: adjustment.provider, from, to }}
      manualFare={adjustment.average ? null : amount} appliedAverage={adjustment.average ? amount : null}
      onHistoryChange={onRefresh}
      onAverage={value => onChange({ ...adjustment, value: value ? String(value) : "", average: value !== null })} />
  </div>;
}

export function TransportEstimate({ destination, previousOrigin, destinationLocked, onDestinationChange, transportRows, canAddRow, onApply }: Props) {
  const initial = transportRows.length === 1 ? transportRows[0] : undefined;
  const [rowId, setRowId] = useState(initial?.id ?? "");
  const row = transportRows.find(item => item.id === rowId);
  const [chosenOrigin, setOrigin] = useState<MapLocation | null | undefined>(initial?.origin);
  const inherited = chosenOrigin === undefined && !transportRows.length && previousOrigin;
  const origin = chosenOrigin ?? (inherited || null);
  const [active, setActive] = useState<"origin" | "destination">(initial?.origin && !destination ? "destination" : "origin");
  const endpoint = destinationLocked ? "origin" : active;
  const [roundTrip, setRoundTrip] = useState(() => / · (Regreso |Ida y (regreso|vuelta))/.test(initial?.label ?? ""));
  const [vehicles, setVehicles] = useState(String(initial?.quantity ?? 1));
  const [days, setDays] = useState(initial?.label.match(/ · (\d+) días/)?.[1] ?? "1");
  const [extras, setExtras] = useState(initial?.label.match(/ · Extras (\d+)/)?.[1] ?? "0");
  const [outbound, setOutbound] = useState(automatic);
  const [inbound, setInbound] = useState(automatic);
  const [revision, setRevision] = useState(0);
  const [result, setResult] = useState<{ key: string; data: RouteReferences } | null>(null);
  const valid = readRoadRouteRequest({ origin, destination, roundTrip });
  const points = [origin?.latitude, origin?.longitude, destination?.latitude, destination?.longitude].join(",");
  const key = valid ? [points, roundTrip, revision].join(":") : "";
  const references = result?.key === key ? result.data : null;
  const busy = Boolean(key && !references);

  const previous = useRef({ points, rowId });
  useLayoutEffect(() => {
    const moved = previous.current.points !== points;
    if (moved && previous.current.rowId === rowId) setExtras("0");
    previous.current = { points, rowId };
    if (!moved) return;
    setOutbound(automatic);
    setInbound(automatic);
  }, [points, rowId]);

  useEffect(() => {
    if (rowId && !row) setRowId("");
  }, [rowId, row]);

  useEffect(() => {
    if (!key || !origin || !destination) { setResult(null); return; }
    const controller = new AbortController();
    let timeout: ReturnType<typeof setTimeout>;
    const start = setTimeout(() => {
      timeout = setTimeout(() => {
        controller.abort();
        setResult({ key, data: noReferences });
      }, 6500);
      void routeReferences(origin, destination, roundTrip, controller.signal)
        .then(data => { if (!disposed) setResult({ key, data }); })
        .catch(() => { if (!disposed) setResult({ key, data: noReferences }); })
        .finally(() => clearTimeout(timeout));
    }, 320);
    let disposed = false;
    return () => { disposed = true; clearTimeout(start); clearTimeout(timeout); controller.abort(); };
  }, [key]);

  const ida = origin && destination && references
    ? price(outbound, rideEstimate(origin, destination, references.road.outbound, references.outbound)) : null;
  const regreso = origin && destination && references && roundTrip
    ? price(inbound, rideEstimate(destination, origin, references.road.inbound, references.inbound)) : null;
  const count = budgetNumber(vehicles, true), dayCount = budgetNumber(days, true), extra = budgetNumber(extras);
  const perDay = ida && (!roundTrip || regreso) && extra !== null ? ida.amount + (regreso?.amount ?? 0) + extra : null;
  const totals = transportBudgetTotals(perDay, dayCount, count);
  const description = origin && destination && ida
    ? [ "Carro", roundTrip ? "Ida y regreso" : "Solo ida", dayCount && dayCount > 1 && dayCount + " días",
        extra && "Extras " + extra, pointLabel(origin) + " → " + pointLabel(destination),
        ida.source, regreso && regreso.source !== ida.source && regreso.source ].filter(Boolean).join(" · ").slice(0, 180)
    : "";
  const applied = row && totals && row.unitCost === totals.unitCost && row.quantity === count && row.label === description &&
    row.origin?.latitude === origin?.latitude && row.origin?.longitude === origin?.longitude;

  function apply() {
    if (!totals || !count || !origin || !destination || applied || (rowId ? !row : !canAddRow)) return;
    const id = onApply({ rowId, description, quantity: count, unitCost: totals.unitCost, transportOrigin: origin });
    if (id) { setOrigin(origin); setRowId(id); }
  }
  function selectRow(id: string) {
    const selected = transportRows.find(item => item.id === id);
    setRowId(id);
    setVehicles(String(selected?.quantity ?? 1));
    setOrigin(selected?.origin ?? null);
    setDays(selected?.label.match(/ · (\d+) días/)?.[1] ?? "1");
    setRoundTrip(/ · (Regreso |Ida y (regreso|vuelta))/.test(selected?.label ?? ""));
    setExtras(selected?.label.match(/ · Extras (\d+)/)?.[1] ?? "0");
    setOutbound(automatic);
    setInbound(automatic);
  }
  const refresh = () => setRevision(current => current + 1);
  const summary = <div className="transport-total">
    <div role="status">
      {inherited && <small>Salida sugerida por el historial de esta empresa y sede.</small>}
      {!valid ? <span>{origin && destination ? "Elige dos puntos distintos." : "Selecciona la salida y la llegada para ver el precio."}</span>
        : busy ? "Calculando el precio…"
        : totals && ida ? <>
          <strong>{cop.format(totals.total)} estimados</strong>
          <span>{regreso ? "Ida " + cop.format(ida.amount) + " · " : "Solo ida · "}{ida.source}</span>
          {regreso && <span>Regreso {cop.format(regreso.amount)} · {regreso.source}</span>}
          {(count !== 1 || dayCount !== 1 || extra !== 0) && <span>{cop.format(perDay!)} por día × {days} d × {vehicles} veh.</span>}
        </> : !ida || (roundTrip && !regreso) ? "Sin referencia para este trayecto. Indica el precio en Ajustes."
        : "Revisa las cantidades y los cargos en Ajustes."}
    </div>
    {valid && <div>
      <a target="_blank" rel="noopener noreferrer" href={drivingDirections(valid.origin,valid.destination)}>Ver ida en Google Maps ↗</a>
      {roundTrip && <a target="_blank" rel="noopener noreferrer" href={drivingDirections(valid.destination,valid.origin)}>Ver regreso en Google Maps ↗</a>}
      {references && (!references.road.outbound || (roundTrip && !references.road.inbound)) &&
        <small>Falta confirmar el recorrido por carretera. Revisa los puntos en Maps antes de usar el precio.</small>}
    </div>}
    <label><input type="checkbox" checked={roundTrip} onChange={event => setRoundTrip(event.target.checked)} /> Incluir regreso</label>
    {valid && <button type="button" className="action-btn-primary" disabled={!totals || applied || (rowId ? !row : !canAddRow)} onClick={apply}>
      {applied ? "En el presupuesto" : rowId ? "Actualizar presupuesto" : "Añadir al presupuesto"}
    </button>}
  </div>;

  return <section className="transport-estimate" aria-label="Estimación de transporte">
    <CoordinateLocationPicker value={endpoint === "origin" ? origin : destination}
      onChange={endpoint === "origin" ? setOrigin : onDestinationChange} focusCartagena
      routeMap={{ endpoint, otherPoint: endpoint === "origin" ? destination : origin, summary,
        onOtherChange: endpoint === "origin" ? onDestinationChange : setOrigin,
        selectEndpoint: setActive, destinationLocked, outbound: references?.road.outbound?.path,
        inbound: roundTrip ? references?.road.inbound?.path : undefined }} />
    {destinationLocked && <small>La llegada está agendada. Para cambiarla, usa el calendario.</small>}
    {!canAddRow && !transportRows.length && <small>El presupuesto está lleno. Libera una partida para añadir transporte.</small>}
    {!row && transportRows.length > 1 && <small>Para actualizar una partida existente, elígela en Ajustes.</small>}
    <details className="transport-adjustments">
      <summary>Ajustes e historial de precios</summary>
      <div className="transport-estimate-fields">
        {transportRows.length > 0 && <label>Partida de transporte
          <select className="input-clean" value={rowId} onChange={event => selectRow(event.target.value)}>
            <option value="" disabled={!canAddRow}>{canAddRow ? "Agregar partida nueva" : "Elige una partida"}</option>
            {transportRows.map(item => <option value={item.id} key={item.id}>{item.label}</option>)}
          </select>
        </label>}
        <label>Vehículos<input className="input-clean" type="number" min="1" value={vehicles} onChange={event => setVehicles(event.target.value)} /></label>
        <label>Días de traslado<input className="input-clean" type="number" min="1" value={days} onChange={event => setDays(event.target.value)} /></label>
        <label>Cargos diarios por vehículo (COP)<input className="input-clean" type="number" min="0" value={extras} onChange={event => setExtras(event.target.value)} /></label>
      </div>
      {origin && destination && valid && <div className="route-leg-grid" key={points}>
        <PriceHistory title="Ida" from={origin} to={destination} adjustment={outbound} onChange={setOutbound} onRefresh={refresh} />
        {roundTrip && <PriceHistory title="Regreso" from={destination} to={origin} adjustment={inbound} onChange={setInbound} onRefresh={refresh} />}
      </div>}
    </details>
  </section>;
}
