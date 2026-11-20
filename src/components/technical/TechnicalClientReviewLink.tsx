import React, { useState } from "react";
import { TechnicalRequiredMark } from "./TechnicalRequiredMark";
import { prepareTechnicalClientReview, sendTechnicalClientReview } from "../../services/technicalWorkflowService";

export function TechnicalClientReviewLink({ workspaceId, documentId, recipientEmail, disabled, sourceKind = "document" }: {
  workspaceId: string; documentId: string; recipientEmail: string; disabled: boolean; sourceKind?: "report" | "document" | "activities";
}) {
  const [open, setOpen] = useState(false);
  const [email, setEmail] = useState(recipientEmail);
  const [days, setDays] = useState(7);
  const [busy, setBusy] = useState(false);
  const [link, setLink] = useState("");
  const [error, setError] = useState("");
  const [byDeadline, setByDeadline] = useState(false);
  const [access, setAccess] = useState("");
  const [sent, setSent] = useState(false);
  const [copied, setCopied] = useState(false);
  return (
    <div className="technical-document-review-link">
      <button type="button" disabled={disabled || busy} aria-expanded={open} onClick={() => setOpen((v) => !v)}>Generar / copiar enlace de revisión</button>
      {open && <div className="technical-contribution">
        <p className="technical-muted">Comparte esta versión aprobada y sus archivos. Crear el enlace no envía un correo.</p>
        <form className="technical-client-review-controls" onSubmit={(event) => {
          event.preventDefault();
          setAccess(""); setSent(false); setBusy(true); setError(""); setCopied(false); setLink("");
          void prepareTechnicalClientReview(workspaceId, documentId, email, days, sourceKind, byDeadline)
            .then((result) => {
              setLink(result.url); setAccess(result.access);
              window.dispatchEvent(new Event("siggy_technical_client_reviews_updated"));
            })
            .catch((e) => setError(e instanceof Error ? e.message : "No se pudo crear el enlace."))
            .finally(() => setBusy(false));
        }}>
          <label><span>Correo del destinatario<TechnicalRequiredMark /></span><input type="email" required maxLength={254} value={email} disabled={busy || disabled} onChange={(e) => setEmail(e.target.value)} /></label>
          <label><span>Caducidad de acceso (días)<TechnicalRequiredMark /></span><input type="number" min={byDeadline ? 3 : 1} max={30} required value={days} disabled={busy || disabled} onChange={(e) => setDays(e.target.valueAsNumber)} /></label>
          <label className="technical-check"><input type="checkbox" checked={byDeadline} onChange={e => { setByDeadline(e.target.checked); if (e.target.checked) setDays(Math.max(3, days)); }} />Aplicar aceptación por plazo tras 72 horas desde el envío registrado</label>
          <button type="submit" disabled={busy || disabled}>{busy ? "Preparando enlace…" : "Crear enlace privado para esta versión"}</button>
        </form>
        {link && <div className="technical-notice">
          <label>Enlace privado de esta versión<input readOnly value={link} onFocus={(e) => e.target.select()} /></label>
          <button type="button" onClick={() => {
            setError("");
            void navigator.clipboard.writeText(link).then(() => setCopied(true)).catch(() => setError("Selecciona y copia el enlace del campo; el navegador no permitió copiarlo automáticamente."));
          }}>Copiar enlace</button>
          <button type="button" disabled={busy || sent || !access} onClick={async () => {
            setBusy(true); setError("");
            try { await sendTechnicalClientReview(workspaceId, access); setSent(true); window.dispatchEvent(new Event("siggy_technical_client_reviews_updated")); }
            catch (e) { setError(e instanceof Error ? e.message : "No se pudo enviar el enlace."); }
            finally { setBusy(false); }
          }}>{sent ? "Envío confirmado" : "Enviar enlace por correo"}</button>
          {copied && <span role="status">Enlace copiado.</span>}
        </div>}
        {error && <p className="technical-error" role="alert">{error}</p>}
      </div>}
    </div>
  );
}
