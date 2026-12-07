import React, { useEffect, useState } from "react";
import { TechnicalRequiredMark } from "./TechnicalRequiredMark";
import {
  canReviewTechnical,
  loadTechnicalClientReviews,
  prepareTechnicalClientReview,
  updateTechnicalClientReview,
  sendTechnicalClientReview,
} from "../../services/technicalWorkflowService";
import type {
  TechnicalActor,
  TechnicalClientReviewRow,
  TechnicalWorkspace,
} from "../../services/technicalWorkflowService";
import { TechnicalStatus } from "./TechnicalSections";
export function TechnicalClientReviews({
  data,
  actor,
}: {
  data: TechnicalWorkspace;
  actor: TechnicalActor;
}) {
  const [rows, setRows] = useState<TechnicalClientReviewRow[]>([]),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false),
    [documentId, setDocumentId] = useState(""),
    [email, setEmail] = useState(data.core.contactEmail),
    [byDeadline, setByDeadline] = useState(false),
    [expiry, setExpiry] = useState(7),
    [link, setLink] = useState(""),
    [access, setAccess] = useState(""),
    [selected, setSelected] = useState(""),
    [notes, setNotes] = useState("");
  const director = canReviewTechnical(actor, data) && data.state !== "closed";
  useEffect(() => {
    let stopped = false;
    const refresh = () => { void loadTechnicalClientReviews(data.core.id)
      .then((rows) => {
        if (!stopped) setRows(rows);
      })
      .catch((error) => {
        if (!stopped)
          setError(
            error instanceof Error ? error.message : "No se pudo consultar.",
          );
      }); };
    refresh();
    window.addEventListener("siggy_technical_client_reviews_updated", refresh);
    return () => {
      stopped = true;
      window.removeEventListener("siggy_technical_client_reviews_updated", refresh);
    };
  }, [data.core.id]);
  const act = async (operation: () => Promise<void>) => {
    setBusy(true);
    setError("");
    try {
      await operation();
      setRows(await loadTechnicalClientReviews(data.core.id));
    } catch (error) {
      setError(
        error instanceof Error
          ? error.message
          : "No se pudo registrar la operación.",
      );
    } finally {
      setBusy(false);
    }
  };
  const approvedDocs = data.documents.filter(
    (item) => item.status === "approved" && !item.officialTemplatePending,
  );
  const approvedReports = data.reports.filter((r) => r.status === "approved");
  const hasApprovedItems = approvedDocs.length > 0 || approvedReports.length > 0;

  return (
    <section className="technical-surface" style={{ marginTop: 14 }}>
      <header style={{ alignItems: "center", gap: 10, flexWrap: "wrap" }}>
        <div>
          <small>ENTREGA EXTERNA AL CLIENTE</small>
          <h3 style={{ marginTop: 2 }}>Revisión del cliente (enlace privado)</h3>
        </div>
      </header>
      <p className="technical-muted" style={{ marginTop: 4 }}>
        Comparte únicamente la versión aprobada y los archivos del documento seleccionado.
      </p>
      {error && (
        <p className="technical-error" role="alert">
          {error}
        </p>
      )}
      {director && !hasApprovedItems && (
        <div
          style={{
            marginTop: 10,
            padding: "12px 14px",
            borderRadius: 8,
            border: "1px dashed var(--technical-line)",
            background: "var(--bg-subtle, rgba(15, 23, 42, 0.02))",
            fontSize: 13,
            color: "var(--ink-secondary)",
          }}
        >
          Aún no hay documentos ni informes aprobados en este proyecto. Registra y aprueba un acta (001), reporte semanal (004) o informe (005) para generar un enlace de revisión al cliente.
        </div>
      )}
      {director && hasApprovedItems && (
        <form
          style={{ display: "grid", gap: 12, marginTop: 12 }}
          onSubmit={(event) => {
            event.preventDefault();
            void act(async () => {
              const result = await prepareTechnicalClientReview(
                data.core.id,
                documentId,
                email,
                expiry,
                data.reports.some(r => r.id === documentId) ? "report" : "document",
                byDeadline,
              );
              setLink(result.url);
              setAccess(result.access);
            });
          }}
        >
          <div className="technical-inline-grid" style={{ margin: 0 }}>
            <label>
              <span>Documento aprobado<TechnicalRequiredMark /></span>
              <select
                required
                value={documentId}
                onChange={(event) => setDocumentId(event.target.value)}
              >
                <option value="">Seleccionar versión aprobada…</option>
                {approvedDocs.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.title} · v{item.version}
                  </option>
                ))}
                {approvedReports.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.title} · informe aprobado
                  </option>
                ))}
              </select>
            </label>
            <label>
              <span>Correo del destinatario<TechnicalRequiredMark /></span>
              <input
                type="email"
                required
                maxLength={254}
                placeholder="cliente@empresa.com"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
              />
            </label>
            <label>
              <span>Caducidad de acceso (días)<TechnicalRequiredMark /></span>
              <input
                type="number"
                required
                min={byDeadline ? 3 : 1}
                max={30}
                value={expiry}
                onChange={(event) => setExpiry(Number(event.target.value))}
              />
            </label>
          </div>
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              flexWrap: "wrap",
              gap: 10,
              paddingTop: 8,
              borderTop: "1px solid var(--technical-line)",
            }}
          >
            <label className="technical-check" style={{ margin: 0 }}>
              <input
                type="checkbox"
                checked={byDeadline}
                onChange={(e) => {
                  setByDeadline(e.target.checked);
                  if (e.target.checked) setExpiry(Math.max(3, expiry));
                }}
              />
              Aplicar aceptación por plazo tras 72 horas desde el envío registrado
            </label>
            <button
              type="submit"
              className="action-btn-primary"
              disabled={busy || !documentId}
            >
              Preparar enlace privado
            </button>
          </div>
        </form>
      )}
      {link && (
        <div className="technical-notice">
          <label>
            Enlace privado listo para compartir
            <input
              readOnly
              value={link}
              onFocus={(event) => event.target.select()}
            />
          </label>
          <small>
            Solo se muestra al crear el enlace. Quien lo reciba podrá consultar
            y responder por esta versión.
          </small>
          <div className="technical-actions">
            <button
              type="button"
              disabled={busy || !access}
              onClick={() =>
                void act(async () => {
                  await sendTechnicalClientReview(data.core.id, access);
                  setAccess("");
                })
              }
            >
              Enviar enlace por correo al destinatario
            </button>
          </div>
        </div>
      )}
      {rows.map((row) => (
        <article className="technical-client-review-row" key={row.id}>
          <div>
            <strong>
              {data.documents.find((item) => item.id === row.document_id)
                ?.title || data.reports.find(r => r.id === row.document_id)?.title || (data.core.id === row.document_id ? "Gestión de actividades · GPS-FOR-011" : "Documento")}{" "}
              · v{row.document_version}
            </strong>
            <p>{row.recipient_email}</p>
            <small>
              {row.sent_at
                ? `${row.delivery_channel === "email" ? "Envío confirmado por proveedor" : "Envío registrado manualmente"}: ${new Date(row.sent_at).toLocaleString("es-CO", { timeZone: "America/Bogota" })}`
                : "No hay constancia de envío registrada"}
            </small>
            {row.status === "pending" &&
              Date.parse(row.expires_at) < Date.now() && (
                <p className="technical-muted">
                  Enlace caducado, sin aprobación registrada.
                </p>
              )}
            {row.decision_deadline && <p>Plazo de respuesta: {new Date(row.decision_deadline).toLocaleString("es-CO", { timeZone: "America/Bogota" })}</p>}
            {row.response_notes && (
              <p className="technical-prose">{row.response_notes}</p>
            )}
            {row.delivery_note && (
              <p className="technical-muted">Constancia: {row.delivery_note}</p>
            )}
          </div>
          <TechnicalStatus value={row.status} />
          {director && row.status === "pending" && (
            <button
              type="button"
              disabled={busy}
              onClick={() => {
                setSelected(row.id);
                setNotes("");
              }}
            >
              Registrar envío o revocar
            </button>
          )}
        </article>
      ))}
      {selected && director && (
        <div className="technical-contribution">
          <label>
            Constancia del envío realizado o motivo de revocación
            <textarea
              rows={3}
              maxLength={10000}
              value={notes}
              onChange={(event) => setNotes(event.target.value)}
            />
          </label>
          <div className="technical-actions">
            <button
              type="button"
              disabled={busy || !notes.trim()}
              onClick={() =>
                void act(async () => {
                  await updateTechnicalClientReview(
                    data.core.id,
                    selected,
                    "record_client_delivery",
                    notes,
                  );
                  setSelected("");
                })
              }
            >
              Registrar envío manual realizado
            </button>
            <button
              type="button"
              disabled={busy || !notes.trim()}
              onClick={() =>
                void act(async () => {
                  await updateTechnicalClientReview(
                    data.core.id,
                    selected,
                    "revoke_client_review",
                    notes,
                  );
                  setSelected("");
                })
              }
            >
              Revocar con motivo
            </button>
            <button type="button" onClick={() => setSelected("")}>
              Cancelar
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
