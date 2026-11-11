import React, { useEffect, useState } from "react";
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
    [expiry, setExpiry] = useState(7),
    [link, setLink] = useState(""),
    [access, setAccess] = useState(""),
    [selected, setSelected] = useState(""),
    [notes, setNotes] = useState("");
  const director = canReviewTechnical(actor, data) && data.state !== "closed";
  useEffect(() => {
    let stopped = false;
    void loadTechnicalClientReviews(data.core.id)
      .then((rows) => {
        if (!stopped) setRows(rows);
      })
      .catch((error) => {
        if (!stopped)
          setError(
            error instanceof Error ? error.message : "No se pudo consultar.",
          );
      });
    return () => {
      stopped = true;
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
  return (
    <section className="technical-surface">
      <h3>Revisión del cliente</h3>
      <p className="technical-muted">
        El enlace comparte únicamente la versión y los archivos del documento
        seleccionado. La caducidad limita el acceso; no produce aprobación
        automática. Crear el enlace no envía un correo.
      </p>
      {error && (
        <p className="technical-error" role="alert">
          {error}
        </p>
      )}
      {director && (
        <form
          className="technical-client-review-controls"
          onSubmit={(event) => {
            event.preventDefault();
            void act(async () => {
              const result = await prepareTechnicalClientReview(
                data.core.id,
                documentId,
                email,
                expiry,
              );
              setLink(result.url);
              setAccess(result.access);
            });
          }}
        >
          <label>
            Documento aprobado
            <select
              required
              value={documentId}
              onChange={(event) => setDocumentId(event.target.value)}
            >
              <option value="">Seleccionar versión y sus archivos</option>
              {data.documents
                .filter(
                  (item) =>
                    item.status === "approved" && !item.officialTemplatePending,
                )
                .map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.title} · v{item.version}
                  </option>
                ))}
            </select>
          </label>
          <label>
            Correo del destinatario
            <input
              type="email"
              required
              maxLength={254}
              value={email}
              onChange={(event) => setEmail(event.target.value)}
            />
          </label>
          <label>
            Caducidad de acceso (días)
            <input
              type="number"
              required
              min={1}
              max={30}
              value={expiry}
              onChange={(event) => setExpiry(Number(event.target.value))}
            />
          </label>
          <button type="submit" disabled={busy || !documentId}>
            Preparar enlace privado
          </button>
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
                ?.title || "Documento"}{" "}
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
