import React, { useEffect, useRef, useState } from "react";
import { fareHistoryDays, fareHistoryMinimum, meanFare, readFareHistory, recordFare, setFareIncluded, type FareObservation, type FareRoute } from "../services/transportFareHistory";

const cop = new Intl.NumberFormat("es-CO", { style: "currency", currency: "COP", maximumFractionDigits: 0 });
const observedDate = new Intl.DateTimeFormat("es-CO", {
  dateStyle: "short", timeStyle: "short", timeZone: "America/Bogota",
});

interface Props {
  route: FareRoute;
  manualFare: number | null;
  usingAverage: boolean;
  onAverage: (amount: number | null) => void;
}

export function TransportFareHistory({ route, manualFare, usingAverage, onAverage }: Props) {
  const [open, setOpen] = useState(false);
  const [rows, setRows] = useState<FareObservation[]>([]);
  const [includeNewFare, setIncludeNewFare] = useState(true);
  const [registeredFares, setRegisteredFares] = useState(() => new Set<number>());
  const [refresh, setRefresh] = useState(0);
  const [loaded, setLoaded] = useState(false);
  const [writing, setWriting] = useState(false);
  const [feedback, setFeedback] = useState("");
  const record = useRef<{ amount: number; included: boolean; id: string } | null>(null);
  const mounted = useRef(true);
  const { count, average } = meanFare(rows);
  const alreadyRegistered = manualFare !== null && registeredFares.has(manualFare);

  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);

  useEffect(() => {
    if (!open) return;
    const request = new AbortController();
    setLoaded(false);
    void readFareHistory(route, request.signal).then(history => {
      if (request.signal.aborted) return;
      setRows(history);
      setLoaded(true);
    }).catch(() => {
      if (!request.signal.aborted) setFeedback("No se pudo consultar el historial de precios.");
    });
    return () => request.abort();
  }, [open, refresh, route.provider, route.from.latitude, route.from.longitude, route.to.latitude, route.to.longitude]);

  async function register() {
    if (manualFare === null || manualFare <= 0 || alreadyRegistered || writing) return;
    if (record.current?.amount !== manualFare || record.current.included !== includeNewFare) {
      record.current = { amount: manualFare, included: includeNewFare, id: crypto.randomUUID() };
    }
    setWriting(true);
    setFeedback("");
    try {
      await recordFare(route, record.current.id, manualFare, includeNewFare);
      if (!mounted.current) return;
      setRegisteredFares(previous => new Set(previous).add(manualFare));
      setFeedback(includeNewFare ? "Precio registrado." : "Precio registrado fuera del promedio.");
      setLoaded(false);
      setRefresh(value => value + 1);
    } catch {
      if (mounted.current) setFeedback("No se pudo confirmar el registro. Puedes reintentar.");
    } finally {
      if (mounted.current) setWriting(false);
    }
  }

  async function toggle(row: FareObservation) {
    if (writing) return;
    setWriting(true);
    setFeedback("");
    if (usingAverage) onAverage(null);
    try {
      const included = await setFareIncluded(row.id, !row.included);
      if (!mounted.current) return;
      setRows(previous => previous.map(item => item.id === row.id ? { ...item, included } : item));
      setFeedback(included ? "Precio incluido en el promedio." : "Precio excluido del promedio.");
    } catch {
      if (mounted.current) setFeedback("No se pudo confirmar el cambio. Actualiza el historial antes de reintentar.");
    } finally {
      if (mounted.current) setWriting(false);
    }
  }

  return <details className="transport-fare-history" onToggle={event => {
    setOpen(event.currentTarget.open);
    if (event.currentTarget.open) setFeedback("");
  }}>
    <summary>Historial de precios · {route.provider}</summary>
    {open && <div className="transport-fare-history-content">
      <p>Precios registrados cerca de ambos puntos, en el mismo sentido, durante los últimos {fareHistoryDays} días.</p>
      {manualFare !== null && manualFare > 0 && <div className="quote-budget-actions">
        <label className="quote-budget-market-toggle">
          <input type="checkbox" checked={includeNewFare} disabled={writing || alreadyRegistered}
            onChange={event => setIncludeNewFare(event.target.checked)} /> Incluir este precio en el promedio
        </label>
        <button type="button" className="action-btn-outline" disabled={writing || alreadyRegistered}
          onClick={() => void register()}>Registrar {cop.format(manualFare)}</button>
      </div>}
      <div className="quote-budget-actions">
        {loaded && (average === null
          ? <p>{count} precios incluidos. Se necesitan al menos {fareHistoryMinimum} para calcular un promedio.</p>
          : <>
            <p><strong>{cop.format(average)}</strong> por carrera · {count} precios incluidos</p>
            <button type="button" className="action-btn-outline" disabled={writing} onClick={() => onAverage(average)}>Usar promedio</button>
          </>)}
        <button type="button" className="action-btn-outline" disabled={writing} onClick={() => {
          setFeedback(""); setRefresh(value => value + 1);
        }}>Actualizar historial</button>
      </div>
      {loaded && rows.length > 0 && <ul>
        {rows.map(row => <li key={row.id}>
          <span>{cop.format(row.amount_cop)} · {observedDate.format(new Date(row.observed_at))}{!row.included && " · Fuera del promedio"}</span>
          <button type="button" className="action-btn-outline" disabled={writing}
            aria-label={`${row.included ? "Excluir" : "Incluir"} ${cop.format(row.amount_cop)}`}
            onClick={() => void toggle(row)}>{row.included ? "Excluir" : "Incluir"}</button>
        </li>)}
      </ul>}
      {feedback && <p role="status">{feedback}</p>}
    </div>}
  </details>;
}
