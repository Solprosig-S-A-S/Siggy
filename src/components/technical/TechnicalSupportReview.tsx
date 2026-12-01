import React, { useState } from "react";
import { captureAccountGuard } from "../../lib/accountStorage";
import { getSupabaseClient } from "../../lib/supabase";
import type { TechnicalDocument } from "../../services/technicalWorkflowService";

import { supportCriteria, type SupportChecks } from "../../../supabase/functions/_shared/supportScanChecks.ts";
const statuses: Record<string, string> = { clear: "Sin observaciones visibles", check: "Revisar", unknown: "Sin confirmar" };

export function TechnicalSupportReview({ workspaceId, document, readOnly }: {
  workspaceId: string; document: TechnicalDocument; readOnly: boolean;
}) {
  const [selected, setSelected] = useState("");
  const [checks, setChecks] = useState<SupportChecks | null>(null);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [analyzedAt, setAnalyzedAt] = useState("");
  const [busy, setBusy] = useState(false);
  const supported = document.attachments.map((file, index) => ({ file, index })).filter(item => /\.(pdf|png|jpe?g)$/i.test(item.file.name));
  if (!supported.length) return null;

  async function inspect() {
    const attachmentIndex = Number(selected);
    const file = document.attachments[attachmentIndex];
    if (!selected || !file || busy) return;
    setChecks(null);
    setError("");
    setMessage("");
    setAnalyzedAt("");
    setBusy(true);
    try {
      const guard = captureAccountGuard();
      const client = getSupabaseClient();
      if (!client) throw new Error("Conecta SIGGY para revisar el soporte.");
      const result = await client.functions.invoke("technical-workflow", {
        body: { action: readOnly ? "saved_support_review" : "review_support", workspaceId, documentId: document.id, attachmentIndex, attachmentName: file.name },
      });
      guard();
      if (result.error) {
        const errorBody = await result.error.context?.json?.().catch(() => null);
        throw new Error(errorBody?.message || result.error.message);
      }
      if (readOnly && result.data?.checks === null) {
        setMessage("Este archivo no tiene un análisis guardado.");
        return;
      }
      if (!result.data?.checks) throw new Error("No se obtuvo un resultado.");
      setChecks(result.data.checks);
      setAnalyzedAt(result.data.analyzedAt || "");
      setMessage(result.data.warning || "");
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "No se pudo revisar el soporte.");
    } finally { setBusy(false); }
  }

  return <div className="technical-review-note">
    <h4>Chequeo preliminar de soportes</h4>
    <p>{readOnly ? "Consulta los hallazgos guardados de este archivo."
      : "Gemini señala qué corregir o comprobar. Si el archivo ya tiene un análisis guardado, SIGGY lo recupera."}</p>
    <div className="technical-actions">
      <select value={selected} aria-label="Soporte para revisar" disabled={busy} onChange={event => { setSelected(event.target.value); setChecks(null); setError(""); setMessage(""); setAnalyzedAt(""); }}>
        <option value="">Seleccionar PDF o imagen</option>
        {supported.map(({ file, index }) => <option key={index} value={index}>{file.name}</option>)}
      </select>
      <button type="button" disabled={busy || selected === ""} onClick={() => void inspect()}>{busy ? "Consultando soporte…" : readOnly ? "Consultar análisis guardado" : "Revisar escaneo con IA"}</button>
    </div>
    {error && <p role="alert">{error}</p>}
    {message && <p role="status">{message}</p>}
    {analyzedAt && <p>Analizado el {new Date(analyzedAt).toLocaleString("es-CO", { timeZone: "America/Bogota" })}</p>}
    {checks && <dl aria-live="polite">{(Object.keys(supportCriteria) as Array<keyof SupportChecks>).map(key => {
      const check = checks[key];
      const pages = check?.pages ?? [];
      return <React.Fragment key={key}>
        <dt>{supportCriteria[key]}</dt>
        <dd>{statuses[check?.status] || statuses.unknown}. {check?.note}
          {pages.length > 0 && <small> · {pages.length === 1 ? "Página indicada" : "Páginas indicadas"} {pages.join(", ")}</small>}
        </dd>
      </React.Fragment>;
    })}</dl>}
  </div>;
}
