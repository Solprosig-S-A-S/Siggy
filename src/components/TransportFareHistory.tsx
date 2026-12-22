import React, { useEffect, useRef, useState } from "react";
import { fareHistoryDays, fareHistoryMinimum, readFareHistory, recordFare, setFareIncluded, type FareHistoryPage, type FareObservation, type FareRoute } from "../services/transportFareHistory";

const cop = new Intl.NumberFormat("es-CO", { style: "currency", currency: "COP", maximumFractionDigits: 0 });
const observedDate = new Intl.DateTimeFormat("es-CO", {
  dateStyle: "short", timeStyle: "short", timeZone: "America/Bogota",
});

interface Props {
  route: FareRoute;
  manualFare: number | null;
  appliedAverage: number | null;
  onHistoryChange: () => void;
  onAverage: (amount: number | null) => void;
}

export function TransportFareHistory({ route, manualFare, appliedAverage, onAverage, onHistoryChange }: Props) {
  const [open, setOpen] = useState(false);
  const [history, setHistory] = useState<FareHistoryPage | null>(null);
  const [page, setPage] = useState(0);
  const [includeNewFare, setIncludeNewFare] = useState(true);
  const [refresh, setRefresh] = useState(0);
  const [writing, setWriting] = useState(false);
  const [feedback, setFeedback] = useState("");
  const mounted = useRef(true);
  const applied = useRef({ appliedAverage, onAverage });
  applied.current = { appliedAverage, onAverage };
  const count = history?.count ?? 0;
  const average = count >= fareHistoryMinimum ? history?.average ?? null : null;

  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);

  useEffect(() => {
    if (!open) return;
    const request = new AbortController();
    setHistory(null);
    void readFareHistory(route, page, request.signal).then(result => {
      if (request.signal.aborted) return;
      setHistory(result);
      if (applied.current.appliedAverage !== null &&
        (result.count < fareHistoryMinimum || applied.current.appliedAverage !== result.average)) {
        applied.current.onAverage(null);
        setFeedback("Cambió el promedio. Revisa el nuevo valor antes de aplicarlo.");
      }
    }).catch(() => {
      if (!request.signal.aborted) setFeedback("No se pudo consultar el historial de precios.");
    });
    return () => request.abort();
  }, [open, page, refresh, route.provider, route.from.latitude, route.from.longitude, route.to.latitude, route.to.longitude]);

  async function register() {
    if (manualFare === null || manualFare <= 0 || writing) return;
    setWriting(true);
    setFeedback("");
    try {
      const inserted = await recordFare(route, manualFare, includeNewFare);
      if (!mounted.current) return;
      setFeedback(!inserted ? "Ya registraste este precio hoy. Puedes revisar su inclusión en el historial."
        : includeNewFare ? "Precio registrado." : "Precio registrado fuera del promedio.");
      if (inserted) onHistoryChange();
      setPage(0);
      setHistory(null);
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
    if (appliedAverage !== null) onAverage(null);
    try {
      const included = await setFareIncluded(row.id, !row.included);
      if (!mounted.current) return;
      onHistoryChange();
      setFeedback(included ? "Precio incluido en el promedio." : "Precio excluido del promedio.");
      setHistory(null);
      setRefresh(value => value + 1);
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
          <input type="checkbox" checked={includeNewFare} disabled={writing}
            onChange={event => setIncludeNewFare(event.target.checked)} /> Incluir este precio en el promedio
        </label>
        <button type="button" className="action-btn-outline" disabled={writing}
          onClick={() => void register()}>Registrar {cop.format(manualFare)}</button>
      </div>}
      <div className="quote-budget-actions">
        {history && (average === null
          ? <p>{count} precios incluidos. Se necesitan al menos {fareHistoryMinimum} para calcular un promedio.</p>
          : <>
            <p><strong>{cop.format(average)}</strong> por carrera · {count} precios incluidos</p>
            <button type="button" className="action-btn-outline" disabled={writing} onClick={() => onAverage(average)}>Usar promedio</button>
          </>)}
        <button type="button" className="action-btn-outline" disabled={writing} onClick={() => {
          setFeedback(""); setRefresh(value => value + 1);
        }}>Actualizar historial</button>
      </div>
      {history && history.rows.length > 0 && <ul>
        {history.rows.map(row => <li key={row.id}>
          <span>{cop.format(row.amount_cop)} · {observedDate.format(new Date(row.observed_at))}{!row.included && " · Fuera del promedio"}</span>
          <button type="button" className="action-btn-outline" disabled={writing}
            aria-label={`${row.included ? "Excluir" : "Incluir"} ${cop.format(row.amount_cop)}`}
            onClick={() => void toggle(row)}>{row.included ? "Excluir" : "Incluir"}</button>
        </li>)}
      </ul>}
      {history && (page > 0 || history.hasMore) && <div className="quote-budget-actions">
        <button type="button" className="action-btn-outline" disabled={writing || page === 0} onClick={() => {
          setHistory(null); setPage(value => value - 1);
        }}>Precios más recientes</button>
        <button type="button" className="action-btn-outline" disabled={writing || !history.hasMore} onClick={() => {
          setHistory(null); setPage(value => value + 1);
        }}>Precios anteriores</button>
      </div>}
      {feedback && <p role="status">{feedback}</p>}
    </div>}
  </details>;
}
