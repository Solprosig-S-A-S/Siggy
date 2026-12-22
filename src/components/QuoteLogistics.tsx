import { DailyHistory } from "./DailyHistory";
import React, { useEffect, useState } from "react";
import { captureAccountGuard } from "../lib/accountStorage";
import { formatCOPCurrency, getSupabaseClient } from "../lib/supabase";
import type { RolSistema } from "../types/enterprise";
import { PedidosBodegaService, type InsumoBodegaItem } from "../services/pedidosBodegaService";
import "../styles/technical-workflow.css";

interface Entry { id: string; codigo_consecutivo: string; company: string; tematica: string; venue: string; }
interface Material { id: string; name: string; needed: number; stock: number | null; unitCost: number; }
interface Commitment { id: string; task: string; owner: string; due: string; deliverable: string; }
interface Preparation {
  materials: Material[];
  commitments: Commitment[];
  meetingDate: string;
  meetingNotes: string;
  meetingReference: string;
  access: { affiliation: boolean; requirements: string; vehicle: string; epp: string; evidence: string };
}
type PurchaseStatus = "draft" | "requested" | "approved" | "paid";
type Action = "save" | "request" | "approve" | "return" | "pay";
interface ApprovedTransport {
  amount: number | null;
  items: { description: string; quantity: number; unitCost: number }[];
  needsReview?: boolean;
}
interface Plan { revision: number; purchase_status: PurchaseStatus; preparation: Preparation; payment_reference?: string; approved_transport?: ApprovedTransport; }
const labels: Record<PurchaseStatus, string> = { draft: "En preparación", requested: "Pendiente de aprobación", approved: "Compra aprobada", paid: "Pago registrado" };
const missing = (row: Material) => row.stock === null ? null : Math.max(0, row.needed - row.stock);
function normalize(plan: Plan): Plan {
  const preparation = plan.preparation;
  return { ...plan, preparation: {
    ...preparation,
    commitments: preparation.commitments ?? [],
    meetingDate: preparation.meetingDate ?? "",
    meetingNotes: preparation.meetingNotes ?? "",
    meetingReference: preparation.meetingReference ?? "",
    access: preparation.access ?? { affiliation: false, requirements: "", vehicle: "", epp: "", evidence: "" },
  } };
}
async function rpc<T>(name: string, params: Record<string, unknown> = {}): Promise<T> {
  const guard = captureAccountGuard();
  const client = getSupabaseClient();
  if (!client) throw new Error("Conecta SIGGY a Supabase para preparar la logística.");
  const result = await client.rpc(name, params);
  guard();
  if (result.error) throw new Error(result.error.message);
  return result.data;
}

export function QuoteLogistics({
  role,
  initialQuote,
  onOpenBodega,
}: {
  role: RolSistema;
  initialQuote?: string;
  onOpenBodega?: (entry: { codigo_consecutivo: string; company: string; tematica: string }) => void;
}) {
  const [entries, setEntries] = useState<Entry[]>([]);
  const [selected, setSelected] = useState(initialQuote || "");
  const [plan, setPlan] = useState<Plan | null>(null);
  const [busy, setBusy] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [payment, setPayment] = useState("");
  const [sendingNotice, setSendingNotice] = useState(false);
  const [recipient, setRecipient] = useState("");
  const [warehouse, setWarehouse] = useState<InsumoBodegaItem[] | null>(null);
  const [loadingWarehouse, setLoadingWarehouse] = useState(false);
  const [warehouseSearch, setWarehouseSearch] = useState("");
  const [attachments, setAttachments] = useState<File[]>([]);
  const [refresh, setRefresh] = useState(0);
  useEffect(() => { setRecipient(""); setAttachments([]); }, [selected, plan?.revision, refresh]);
  const entry = entries.find(row => row.id === selected);
  useEffect(() => {
    let active = true;
    void rpc<Entry[]>("quotation_logistics_inbox").then(rows => {
      if (active) setEntries(rows);
    }).catch(failure => { if (active) setError(failure.message); });
    return () => { active = false; };
  }, [refresh]);
  useEffect(() => {
    let active = true;
    setPlan(null);
    setDirty(false);
    setNotice("");
    setError("");
    setPayment("");
    if (selected) {
      setBusy(true);
      void rpc<Plan>("open_quotation_logistics", { p_quote: selected }).then(row => {
        if (active) setPlan(normalize(row));
      }).catch(failure => { if (active) setError(failure.message); }).finally(() => { if (active) setBusy(false); });
    }
    return () => { active = false; };
  }, [selected, refresh]);

  const prep = plan?.preparation;
  const update = (patch: Partial<Preparation>) => {
    if (!plan) return;
    setPlan({ ...plan, preparation: { ...plan.preparation, ...patch } });
    setDirty(true);
  };
  const save = async (action: Action) => {
    if (!plan) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const result = await rpc<Plan>("save_quotation_logistics", {
        p_quote: selected, p_revision: plan.revision, p_preparation: plan.preparation, p_action: action, p_reference: payment,
      });
      setPlan(normalize({ ...result, approved_transport: plan.approved_transport }));
      setDirty(false);
      setNotice(action === "save" ? "Preparación guardada." : labels[result.purchase_status]);
    } catch (failure) { setError(failure instanceof Error ? failure.message : "No se pudo guardar."); }
    finally { setBusy(false); }
  };
  const exportMinutes = () => {
    if (!prep || !entry) return;
    const lines = ["ACTA DE COORDINACIÓN", entry.codigo_consecutivo + " · " + entry.company,
      "Fecha: " + prep.meetingDate, "Referencia: " + prep.meetingReference, "", prep.meetingNotes, "", "COMPROMISOS",
      ...prep.commitments.map(item => [item.task, item.owner, item.due, item.deliverable].join(" | "))];
    const link = document.createElement("a");
    const url = URL.createObjectURL(new Blob(["\ufeff", lines.join("\r\n")], { type: "text/plain;charset=utf-8" }));
    link.href = url;
    link.download = "Acta-" + entry.codigo_consecutivo + ".txt";
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  const readyToRequest = prep && prep.materials.every(row => row.stock !== null) && prep.materials.some(row => (missing(row) ?? 0) > 0);
  async function readWarehouse() {
    setLoadingWarehouse(true);
    try {
      const guard = captureAccountGuard();
      const items = await PedidosBodegaService.getCatalogoInsumos();
      guard();
      setWarehouse(items.filter(item => item.activo !== false));
    } catch {
      setError("No se pudo consultar el catálogo de bodega.");
    } finally { setLoadingWarehouse(false); }
  }
  const simplify = (name: string) => name.normalize("NFD").replace(/\p{M}/gu, "").trim().toLocaleLowerCase("es-CO");
  const warehouseMatches = warehouse?.filter(item => {
    const search = simplify(warehouseSearch);
    return search ? simplify(item.nombre_insumo + " " + item.sku).includes(search)
      : prep?.materials.some(row => simplify(row.name) === simplify(item.nombre_insumo));
  });

  async function importTeamsMinutes() {
    if (!plan || !prep || dirty || busy) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const client = getSupabaseClient();
      if (!client) throw new Error("Conecta SIGGY para importar el acta.");
      const guard = captureAccountGuard();
      const result = await client.functions.invoke("quotation-logistics-mail", {
        body: { action: "teams_minutes", quoteId: selected, revision: plan.revision },
      });
      guard();
      if (result.error || !result.data?.draft) throw new Error(result.data?.message || "No se pudo importar el acta de Teams.");
      const draft = result.data.draft as { notes: string; commitments: Omit<Commitment, "id">[] };
      const notes = [prep.meetingNotes, draft.notes].filter(Boolean).join("\n\n");
      if (notes.length > 4000 || prep.commitments.length + draft.commitments.length > 100) {
        throw new Error("El acta supera el espacio disponible. Reduce las notas o los compromisos antes de importar.");
      }
      update({ meetingNotes: notes, commitments: [
        ...prep.commitments,
        ...draft.commitments.map(row => ({ ...row, id: crypto.randomUUID() })),
      ] });
      setNotice("Borrador agregado al acta. Revisa los acuerdos y completa los datos pendientes antes de guardarlo.");
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "No se pudo importar el acta de Teams.");
    } finally { setBusy(false); }
  }

  async function accessMail(action: "preview_access" | "send_access") {
    if (!plan || dirty || busy) return;
    setBusy(true);
    setNotice("");
    setError("");
    try {
      const guard = captureAccountGuard();
      const client = getSupabaseClient();
      if (!client) throw new Error("Conecta SIGGY a Supabase para preparar el correo.");
      const files = action === "send_access" ? await Promise.all(attachments.map(async file => {
        const bytes = new Uint8Array(await file.arrayBuffer());
        let binary = "";
        for (let start = 0; start < bytes.length; start += 8192) {
          binary += String.fromCharCode(...bytes.subarray(start, start + 8192));
        }
        return { filename: file.name, content: btoa(binary) };
      })) : [];
      guard();
      const { data, error } = await client.functions.invoke("quotation-logistics-mail", {
        body: { action, quoteId: selected, revision: plan.revision, recipient, attachments: files },
      });
      guard();
      if (error || data?.message) throw new Error(data?.message || "No se pudo confirmar el correo.");
      if (data?.recipient) setRecipient(data.recipient);
      if (data?.sent) {
        setRecipient("");
        setAttachments([]);
        setNotice(data.alreadyRecorded ? "Esta versión del correo ya estaba registrada." : "El proveedor aceptó el correo para envío.");
      }
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "No se pudo procesar el correo.");
    } finally { setBusy(false); }
  }

  async function retryNotice() {
    setSendingNotice(true);
    setNotice("");
    setError("");
    try {
      const guard = captureAccountGuard();
      const client = getSupabaseClient();
      if (!client) throw new Error("Conecta SIGGY a Supabase para solicitar el aviso.");
      const { data, error } = await client.functions.invoke("quotation-logistics-mail", { body: { action: "notify", quoteId: selected } });
      guard();
      if (error || !data) throw new Error("No se pudo solicitar el aviso a Logística.");
      const messages: Record<string, string> = {
        sent: "Aviso enviado al correo de Logística.",
        not_due: "El aviso ya se envió o hay un intento reciente en curso.",
        unconfigured: "Falta configurar el correo de Logística y el servicio de envío.",
        failed: "No se pudo confirmar el envío. Puedes reintentar en unos momentos.",
      };
      setNotice(messages[data.status] || messages.failed);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "No se pudo solicitar el aviso a Logística.");
    } finally { setSendingNotice(false); }
  }
  return <section className="technical-surface quotation-logistics" aria-label="Preparación logística">
    <h2>Preparación de cotizaciones aceptadas</h2>
    <div className="technical-actions quotation-logistics-toolbar">
      <label>Cotización <select className="input-clean" value={selected} disabled={busy || dirty} onChange={event => {
        // Clear the old form in the same render as the selection, before history can switch sections.
        setPlan(null);
        setSelected(event.target.value);
      }}>
        <option value="">Seleccionar</option>
        {entries.map(row => <option key={row.id} value={row.id}>{row.codigo_consecutivo} · {row.company} · {row.tematica}</option>)}
      </select></label>
      <button type="button" className="action-btn-outline" disabled={busy || dirty} onClick={() => setRefresh(value => value + 1)}>Actualizar</button>
      {entry && prep && plan && <DailyHistory section={"logistics:" + entry.id} label="Preparación logística"
        title={entry.codigo_consecutivo + " · " + prep.commitments.length + " compromisos"}
        snapshot={prep} disabled={busy} hint="Revisa y guarda la preparación. No modifica aprobaciones ni pagos."
        recover={copy => {
          if (plan.purchase_status === "draft") update(copy);
          else update({...copy,materials:prep.materials});
        }} />}
      {dirty && <button type="button" className="action-btn-outline" disabled={busy} onClick={() => setRefresh(value => value + 1)}>Descartar cambios locales</button>}
      {entry && ["admin_operaciones", "gerencia_general"].includes(role) && <button type="button"
        className="action-btn-outline" disabled={sendingNotice} onClick={() => void retryNotice()}>Reintentar aviso a Logística</button>}
    </div>
    {error && <p role="alert">{error}</p>}
    {notice && <p role="status">{notice}</p>}
    {plan && prep && <fieldset disabled={busy}>
      {entry?.venue && <p>Lugar confirmado · {entry.venue}</p>}
      {plan.approved_transport && <section className="technical-surface quotation-transport" aria-label="Transporte de la cotización aceptada">
        <h3>Transporte de la cotización aceptada</h3>
        {plan.approved_transport.amount !== null && <p>Costo presupuestado <strong>{formatCOPCurrency(plan.approved_transport.amount)}</strong></p>}
        {plan.approved_transport.items.length > 0 && <ul className="quotation-transport-items" aria-label="Partidas de transporte">
          {plan.approved_transport.items.map((item, index) => <li key={index}>
            <strong>{item.description}</strong>
            <dl>
              <div className="technical-detail"><dt>Cantidad</dt><dd>{item.quantity}</dd></div>
              <div className="technical-detail"><dt>Costo unitario</dt><dd>{formatCOPCurrency(item.unitCost)}</dd></div>
              <div className="technical-detail"><dt>Subtotal</dt><dd>{formatCOPCurrency(item.quantity * item.unitCost)}</dd></div>
            </dl>
          </li>)}
        </ul>}
        {plan.approved_transport.needsReview
          ? <p role="alert">Revisa el costo, el destino y las partidas de transporte de la cotización aceptada antes de pactar el traslado.</p>
          : plan.approved_transport.amount === null && plan.approved_transport.items.length === 0 && <p>El presupuesto aceptado carece de un costo de transporte registrado.</p>}
      </section>}
      <h3>Acta y compromisos</h3>
      <div className="technical-form-grid">
        <label>Fecha de reunión <input type="date" value={prep.meetingDate} onChange={event => update({ meetingDate: event.target.value })} /></label>
        <label>Referencia o enlace de Teams <input maxLength={500} value={prep.meetingReference} onChange={event => update({ meetingReference: event.target.value })} /></label>
        <label className="technical-field-wide">Decisiones y acuerdos <textarea maxLength={4000} value={prep.meetingNotes} onChange={event => update({ meetingNotes: event.target.value })} /></label>
      </div>
      {prep.commitments.map(item => <div key={item.id} className="technical-form-grid">
        {([["task", "Compromiso"], ["owner", "Responsable"], ["due", "Fecha límite"], ["deliverable", "Entregable"]] as const).map(([field, label]) =>
          <label key={field}>{label} <input type={field === "due" ? "date" : "text"} maxLength={180} value={item[field]}
            onChange={event => update({ commitments: prep.commitments.map(row => row.id === item.id ? { ...row, [field]: event.target.value } : row) })} /></label>)}
        <button type="button" className="action-btn-outline" onClick={() => update({ commitments: prep.commitments.filter(row => row.id !== item.id) })}>Quitar compromiso</button>
      </div>)}
      <div className="technical-actions">
        <button type="button" className="action-btn-outline" disabled={prep.commitments.length >= 100}
          onClick={() => update({ commitments: [...prep.commitments, { id: crypto.randomUUID(), task: "", owner: "", due: "", deliverable: "" }] })}>Agregar compromiso</button>
        <button type="button" className="action-btn-outline" disabled={!prep.meetingDate} onClick={exportMinutes}>Descargar acta</button>
        <button type="button" className="action-btn-outline" disabled={dirty || !plan.revision || !prep.meetingReference}
          title="Gemini prepara un borrador a partir de la transcripción guardada en Teams."
          onClick={() => void importTeamsMinutes()}>Importar borrador desde Teams con IA</button>
      </div>
      <h3>Inventario y compras</h3>
      <div className="technical-actions">
        <button type="button" className="action-btn-outline" disabled={loadingWarehouse} onClick={() => void readWarehouse()}>
          {loadingWarehouse ? "Consultando bodega…" : "Consultar catálogo de bodega"}
        </button>
        {entry && onOpenBodega && (
          <button
            type="button"
            className="action-btn-outline"
            onClick={() => onOpenBodega({ codigo_consecutivo: entry.codigo_consecutivo, company: entry.company, tematica: entry.tematica })}
          >
            Solicitar en Bodega ↗
          </button>
        )}
      </div>
      {warehouse && <div className="technical-surface">
        <p>Compara las unidades y registra el conteo físico en la tabla antes de solicitar una compra.</p>
        <label>Buscar insumo por nombre o referencia <input value={warehouseSearch} onChange={event => setWarehouseSearch(event.target.value)} /></label>
        {warehouseMatches?.length ? <ul style={{maxHeight:320,overflowY:"auto"}}>{warehouseMatches.map(item => <li key={item.sku}>
          {item.nombre_insumo} · {item.sku} · Existencia registrada {item.stock_actual} {item.unidad_medida}
          {item.ubicacion_bodega ? " · " + item.ubicacion_bodega : ""}
        </li>)}</ul> : <p>No hay coincidencias registradas. Puedes verificar el insumo directamente en bodega.</p>}
      </div>}

      <p>{labels[plan.purchase_status]}{plan.payment_reference && " · " + plan.payment_reference}</p>
      <div className="technical-table-scroll"><table className="technical-matrix-table">
        <thead><tr><th>Insumo</th><th>Necesarios</th><th>Disponibles verificados</th><th>Faltan</th><th>Compra estimada</th></tr></thead>
        <tbody>{prep.materials.map(row => <tr key={row.id}>
          <th scope="row">{row.name}</th><td>{row.needed}</td><td><input aria-label={"Existencias de " + row.name} type="number" min={0} max={999999} step={1}
            value={row.stock ?? ""} disabled={plan.purchase_status !== "draft"} onChange={event => {
              const value = event.target.value;
              const stock = /^[0-9]{1,6}$/.test(value) ? Number(value) : null;
              update({ materials: prep.materials.map(item => item.id === row.id ? { ...item, stock } : item) });
            }} /></td>
          <td>{missing(row) ?? "Pendiente"}</td><td>{row.stock === null ? "Pendiente" : formatCOPCurrency((missing(row) ?? 0) * row.unitCost)}</td>
        </tr>)}</tbody>
      </table></div>
      {prep.materials.length > 0 && <p>Total estimado de faltantes verificados <strong>{formatCOPCurrency(prep.materials.reduce((sum, row) => sum + (missing(row) ?? 0) * row.unitCost, 0))}</strong></p>}
      <div className="technical-actions">
        {plan.purchase_status === "draft" && <button type="button" className="action-btn-outline" disabled={dirty || !plan.revision || !readyToRequest} onClick={() => void save("request")}>Solicitar aprobación de compra</button>}
        {plan.purchase_status === "requested" && role === "gerencia_general" && <>
          <button type="button" className="action-btn-outline" disabled={dirty} onClick={() => void save("approve")}>Aprobar compra</button>
          <button type="button" className="action-btn-outline" disabled={dirty} onClick={() => void save("return")}>Devolver para ajustes</button>
        </>}
        {plan.purchase_status === "approved" && <>
          <label>Referencia del pago <input value={payment} maxLength={180} onChange={event => setPayment(event.target.value)} /></label>
          <button type="button" className="action-btn-outline" disabled={dirty || !payment.trim()} onClick={() => void save("pay")}>Registrar pago</button>
        </>}
      </div>
      <h3>Autorización de ingreso</h3>
      <div className="technical-form-grid">
        <label><input type="checkbox" checked={prep.access.affiliation} onChange={event => update({ access: { ...prep.access, affiliation: event.target.checked } })} /> Afiliación o cobertura ARL verificada</label>
        {([["requirements", "Requisitos del cliente"], ["vehicle", "Datos del vehículo"], ["epp", "Elementos de protección"], ["evidence", "Referencias de los soportes"]] as const).map(([field, label]) =>
          <label key={field}>{label} <textarea maxLength={2000} value={prep.access[field]} onChange={event => update({ access: { ...prep.access, [field]: event.target.value } })} /></label>)}
      </div>
      {["admin_operaciones", "gerencia_general"].includes(role) && <div className="technical-actions">
        <button type="button" className="action-btn-outline" disabled={dirty || !plan.revision || !prep.access.requirements.trim()}
          onClick={() => void accessMail("preview_access")}>Preparar correo de ingreso</button>
        {recipient && !dirty && <>
          <p>Destinatario confirmado en la cotización <strong>{recipient}</strong></p>
          <label>Adjuntar soportes (PDF, PNG o JPEG, hasta 5 MB en total)
            <input type="file" multiple accept=".pdf,.png,.jpg,.jpeg" onChange={event => {
              const files = Array.from(event.target.files ?? []);
              if (files.length > 5 || files.reduce((total, file) => total + file.size, 0) > 5_000_000) {
                event.target.value = "";
                setAttachments([]);
                setError("Selecciona hasta cinco archivos con un máximo de 5 MB en total.");
                return;
              }
              setError("");
              setAttachments(files);
            }} />
          </label>
          <button type="button" className="action-btn-outline" onClick={() => { setRecipient(""); setAttachments([]); }}>Cancelar correo</button>
          <button type="button" className="action-btn-primary" onClick={() => void accessMail("send_access")}>Confirmar envío al cliente</button>
        </>}
      </div>}
      <button type="button" className="action-btn-primary" disabled={!dirty && plan.revision > 0} onClick={() => void save("save")}>Guardar preparación</button>
    </fieldset>}
  </section>;
}
