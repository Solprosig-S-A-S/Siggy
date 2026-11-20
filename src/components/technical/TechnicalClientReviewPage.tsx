import React, { useEffect, useState } from "react";
import type { TechnicalRecordSection } from "../../../supabase/functions/_shared/technicalRecordData";
import { getRuntimeConfig } from "../../lib/supabase";
import "../../styles/technical-workflow.css";
interface Snapshot {
  acceptAfter72Hours?: boolean;
  sections?: TechnicalRecordSection[];
  project: string;
  company: string;
  title: string;
  version: number;
  period: string;
  template: string;
  summary: string;
  results: string;
  commitments: string;
  attachments: Array<{ name: string; url: string }>;
}
interface Review {
  snapshot: Snapshot;
  status: string;
  notes: string;
  respondedAt: string | null;
  expiresAt: string;
  deadline?: string | null;
  expired: boolean;
  recipient: string;
}
export function TechnicalClientReviewPage() {
  const [review, setReview] = useState<Review | null>(null),
    [error, setError] = useState(""),
    [notes, setNotes] = useState(""),
    [busy, setBusy] = useState(false),
    [confirmed, setConfirmed] = useState(false);
  const access = window.location.hash.replace(/^#revision-tecnica=/, "");
  const request = async (body: Record<string, unknown>) => {
    const config = getRuntimeConfig();
    if (!config.supabaseUrl || !config.supabaseAnonKey)
      throw new Error(
        "La aplicación aún no tiene configurado el servicio de revisión del cliente.",
      );
    const response = await fetch(
      `${config.supabaseUrl}/functions/v1/technical-client-review`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          apikey: config.supabaseAnonKey,
        },
        body: JSON.stringify({ ...body, access }),
        signal: AbortSignal.timeout(20000),
        referrerPolicy: "no-referrer",
        cache: "no-store",
      },
    );
    const result = await response.json();
    if (!response.ok)
      throw new Error(result.message || "No se pudo consultar el enlace.");
    return result;
  };
  useEffect(() => {
    let stopped = false;
    void request({ action: "view" })
      .then((result) => {
        if (!stopped) setReview(result);
      })
      .catch((error) => {
        if (!stopped)
          setError(
            error instanceof Error
              ? error.message
              : "No se pudo abrir el documento.",
          );
      });
    return () => {
      stopped = true;
    };
  }, [access]);
  const respond = async (response: "approved" | "rejected") => {
    setBusy(true);
    setError("");
    try {
      const result = await request({ action: "respond", response, notes });
      setReview((previous) =>
        previous
          ? {
              ...previous,
              status: result.status,
              notes: result.notes,
              respondedAt: result.respondedAt,
            }
          : previous,
      );
    } catch (error) {
      setError(
        error instanceof Error
          ? error.message
          : "No se pudo guardar tu respuesta.",
      );
    } finally {
      setBusy(false);
    }
  };
  return (
    <main className="technical-workspace technical-public-review">
      <header>
        <span className="technical-eyebrow">
          SOLPROSIG · Revisión documental
        </span>
        <h1>{review?.snapshot.title || "Consultar documento"}</h1>
        <p>
          Esta revisión corresponde a una versión concreta del documento
          recibido.
        </p>
      </header>
      {error && (
        <p className="technical-error" role="alert">
          {error}
        </p>
      )}
      {!review && !error && <p role="status">Consultando el enlace privado…</p>}
      {review && (
        <>
          <section className="technical-surface">
            <h2>{review.snapshot.company}</h2>
            <p>
              {review.snapshot.project} · Versión {review.snapshot.version} ·{" "}
              {review.snapshot.period}
            </p>
            {review.snapshot.acceptAfter72Hours && <p>Se aplica aceptación por plazo tras 72 horas desde el envío registrado. {review.deadline && "Fecha límite: " + new Date(review.deadline).toLocaleString("es-CO", { timeZone: "America/Bogota" })}</p>}
            <small>Formato: {review.snapshot.template}</small>
            {review.snapshot.sections?.map((section, index) => <section key={index}><h3>{section.heading}</h3>{section.table && <div className="technical-table-scroll"><table className="technical-matrix-table"><thead><tr>{section.table.headers.map((h, i) => <th key={i}>{h}</th>)}</tr></thead><tbody>{section.table.rows.map((row, i) => <tr key={i}>{row.map((v, j) => <td key={j}>{v}</td>)}</tr>)}</tbody></table></div>}</section>)}
            <h3>Trabajo registrado</h3>
            <p className="technical-prose">{review.snapshot.summary}</p>
            <h3>Resultados</h3>
            <p className="technical-prose">{review.snapshot.results}</p>
            <h3>Compromisos y observaciones</h3>
            <p className="technical-prose">{review.snapshot.commitments}</p>
            <div className="technical-actions">
              {review.snapshot.attachments.map((file, index) => (
                <a
                  key={index}
                  href={file.url}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  {file.name} ↗
                </a>
              ))}
            </div>
          </section>
          {review.status === "pending" && !review.expired ? (
            <section className="technical-surface">
              <h2>Tu respuesta</h2>
              <p className="technical-muted">
                Destinatario registrado: {review.recipient}. Este enlace es
                privado. La respuesta quedará asociada a la versión mostrada.
              </p>
              <label>
                Observaciones
                <textarea
                  rows={5}
                  maxLength={10000}
                  value={notes}
                  onChange={(event) => setNotes(event.target.value)}
                />
              </label>
              <label className="technical-check">
                <input
                  type="checkbox"
                  checked={confirmed}
                  onChange={(event) => setConfirmed(event.target.checked)}
                />
                He revisado el documento y estoy autorizado para responder por
                el destinatario.
              </label>
              <div className="technical-actions">
                <button
                  type="button"
                  className="action-btn-primary"
                  disabled={busy || !confirmed}
                  onClick={() => void respond("approved")}
                >
                  Aprobar esta versión
                </button>
                <button
                  type="button"
                  disabled={busy || !confirmed || !notes.trim()}
                  onClick={() => void respond("rejected")}
                >
                  No aprobar y enviar observaciones
                </button>
              </div>
            </section>
          ) : (
            <section className="technical-surface" role="status">
              <h2>
                {review.status === "approved"
                  ? "Aprobación registrada"
                  : review.status === "rejected"
                    ? "No aprobación registrada"
                    : "El enlace ha caducado"}
              </h2>
              <p className="technical-prose">{review.notes}</p>
              {review.expired && review.status === "pending" && (
                <p>
                  La falta de respuesta no se ha tomado como aprobación.
                  Solicita un nuevo enlace al responsable.
                </p>
              )}
            </section>
          )}
        </>
      )}
    </main>
  );
}
