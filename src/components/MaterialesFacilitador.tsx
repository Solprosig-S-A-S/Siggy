import { DailyHistory } from "./DailyHistory";
import React, { useEffect, useRef, useState } from "react";
import { errorMessage } from "../lib/errors";
import { bogotaDate, type LudicaCalendarEvent } from "../services/ludicaCalendarService";
import { PedidosBodegaService, type SolicitudInsumoAdicionalItem } from "../services/pedidosBodegaService";

interface Props {
  actividades: LudicaCalendarEvent[];
  actividadInicialId?: string;
  nombre: string;
}

const estados = { PENDIENTE: "Pendiente", APROBADA: "Aprobada", RECHAZADA: "Rechazada" };
type DatosMateriales = Awaited<ReturnType<typeof PedidosBodegaService.getMaterialesFacilitador>>;

export function MaterialesFacilitador({ actividades, actividadInicialId, nombre }: Props) {
  const [selectedId, setSelectedId] = useState(actividadInicialId || "");
  const activity = actividades.find(row => row.id === selectedId) ?? actividades[0];

  if (!activity) return <section className="work-panel"><div className="panel-body">
    <h2>Materiales de mis actividades</h2>
    <p>No tienes actividades asignadas disponibles para consultar o pedir materiales.</p>
  </div></section>;

  return <section className="work-panel" aria-labelledby="materiales-facilitador-title">
    <div className="panel-body">
      <h2 id="materiales-facilitador-title">Materiales de mis actividades</h2>
      <label className="field-label" htmlFor="materiales-facilitador-evento">Actividad asignada</label>
      <select id="materiales-facilitador-evento" className="input-clean" value={activity.id} onChange={event => setSelectedId(event.target.value)}>
        {actividades.map(row => <option key={row.id} value={row.id}>
          {bogotaDate(new Date(row.start_time))} · {row.company_name_snapshot} · {row.title}
        </option>)}
      </select>
      <MaterialesActividad key={activity.id} eventId={activity.id} nombre={nombre} canRequest={activity.status !== "completed"} />
    </div>
  </section>;
}

function MaterialesActividad({ eventId, nombre, canRequest }: { eventId: string; nombre: string; canRequest: boolean }) {
  const [data, setData] = useState<DatosMateriales | null>(null);
  const [refresh, setRefresh] = useState(0);
  const [items, setItems] = useState<SolicitudInsumoAdicionalItem[]>([]);
  const [sku, setSku] = useState("");
  const [manual, setManual] = useState("");
  const [quantity, setQuantity] = useState("1");
  const [reason, setReason] = useState("");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");
  const pending = useRef<{ id: string; body: string }>();
  const sending = useRef(false);

  useEffect(() => {
    let active = true;
    setLoading(true);
    void PedidosBodegaService.getMaterialesFacilitador(eventId)
      .then(result => { if (active) setData(result); })
      .catch(cause => { if (active) setError(errorMessage(cause)); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [eventId, refresh]);

  function addItem(event: React.FormEvent) {
    event.preventDefault();
    const count = Number(quantity);
    const existing = data?.catalogo.find(row => row.sku === sku);
    const item = existing ?? { sku: "SOL-EXT", nombre_insumo: manual.trim(), es_retornable: true };
    if (!item.nombre_insumo || !Number.isInteger(count) || count < 1 || count > 2147483647) {
      setError("Selecciona un material y escribe una cantidad entera válida.");
      return;
    }
    setItems(previous => [...previous, { ...item, cantidad: count }]);
    setError("");
    setStatus("");
    setSku("");
    setManual("");
    setQuantity("1");
  }

  async function submit() {
    if (!canRequest || !items.length || sending.current) return;
    sending.current = true;
    setBusy(true);
    setError("");
    setStatus("");
    const input = { event_id: eventId, requested_by_name: nombre, items_solicitados: items, motivo: reason.trim() };
    const body = JSON.stringify(input);
    if (pending.current?.body !== body) pending.current = { id: crypto.randomUUID(), body };
    try {
      const sent = await PedidosBodegaService.crearSolicitudAdicional({ ...input, id: pending.current.id });
      setData(previous => previous && { ...previous, solicitudes: [sent, ...previous.solicitudes.filter(row => row.id !== sent.id)] });
      setItems([]);
      setReason("");
      pending.current = undefined;
      setStatus("Solicitud registrada. Consulta su estado en esta actividad.");
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      sending.current = false;
      setBusy(false);
    }
  }

  return <>
    <button type="button" className="action-btn-outline" disabled={loading || busy} onClick={() => { setError(""); setRefresh(value => value + 1); }}>Actualizar materiales</button>
    {data && canRequest && <DailyHistory section={"supplies:" + eventId} label="Solicitud de materiales"
      title={items.length + " materiales · " + (reason || manual || "Solicitud")} disabled={busy || loading}
      hint="Revisa el borrador antes de enviar la solicitud."
      snapshot={items.length || reason || manual || sku ? {items,reason,sku,manual,quantity} : null}
      recover={copy => {
        if (copy.items.some(item => item.sku !== "SOL-EXT" && !data.catalogo.some(row => row.sku === item.sku)))
          throw new Error("Hay materiales que ya no están en el catálogo.");
        setItems(copy.items); setReason(copy.reason); setSku(copy.sku); setManual(copy.manual);
        setQuantity(copy.quantity); setStatus("");
      }} />}
    {loading && <p role="status">Consultando materiales…</p>}
    {error && <p role="alert" className="technical-error">{error}</p>}
    {status && <p role="status">{status}</p>}
    {data && <div className="grid-two-columns">
      <section>
        <h3>Material previsto</h3>
        {data.materiales.length ? <ul>{data.materiales.map(row => <li key={row.id}>
          <strong>{row.item_name}</strong> · {row.quantity_planned} previsto(s), {row.quantity_checked_out} entregado(s), {row.quantity_returned} devuelto(s)
        </li>)}</ul> : <p>Todavía no hay materiales registrados para esta actividad.</p>}
        <h3>Mis solicitudes</h3>
        {data.solicitudes.length ? <ul>{data.solicitudes.map(row => <li key={row.id}>
          <strong>{estados[row.estado]}</strong> · {row.items_solicitados.map(item => `${item.cantidad} × ${item.nombre_insumo}`).join(", ")}
          {row.respuesta_siggy && <p>{row.respuesta_siggy}</p>}
        </li>)}</ul> : <p>Todavía no has solicitado materiales adicionales.</p>}
      </section>
      {canRequest && <section>
        <h3>Pedir materiales adicionales</h3>
        <form onSubmit={addItem}>
          <fieldset disabled={busy}>
            <label className="field-label" htmlFor="extra-catalogo">Material del catálogo</label>
            <select id="extra-catalogo" className="input-clean" value={sku} onChange={event => setSku(event.target.value)}>
              <option value="">Agregar material por nombre</option>
              {data.catalogo.map(item => <option key={item.sku} value={item.sku}>{item.nombre_insumo} · {item.sku}</option>)}
            </select>
            {!sku && <label>Nombre del material <input className="input-clean" value={manual} onChange={event => setManual(event.target.value)} required /></label>}
            <label>Cantidad <input className="input-clean" type="number" min={1} max={2147483647} step={1} required value={quantity} onChange={event => setQuantity(event.target.value)} /></label>
            <button type="submit" className="action-btn-outline">Agregar material</button>
          </fieldset>
        </form>
        {items.length > 0 && <ul>{items.map((item, index) => <li key={index}>
          {item.cantidad} × {item.nombre_insumo}{" "}
          <button type="button" className="action-btn-outline" disabled={busy} aria-label={`Quitar ${item.nombre_insumo}`} onClick={() => setItems(previous => previous.filter((_, position) => position !== index))}>Quitar</button>
        </li>)}</ul>}
        <label>Motivo de la solicitud (opcional)<textarea className="input-clean" value={reason} disabled={busy} onChange={event => setReason(event.target.value)} /></label>
        <button type="button" className="action-btn-primary" disabled={busy || !items.length} onClick={() => void submit()}>{busy ? "Enviando…" : "Enviar solicitud a Operaciones"}</button>
      </section>}
    </div>}
  </>;
}
