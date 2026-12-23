import React, { useEffect, useState } from "react";
import { captureAccountGuard } from "../lib/accountStorage";
import { getSupabaseClient } from "../lib/supabase";

type Recipient = "empresa" | "arl";
type Entry = { recipient_kind: Recipient; method: "interno" | "enlace"; evidence: string | null; accepted_at: string };
type History = { manual?:boolean; decision?:boolean; line?:string; accepted: boolean; available: boolean; responses: Entry[] };

export function QuotationAcceptances({ code, requiresArl }: { code: string; requiresArl: boolean }) {
  const [history, setHistory] = useState<History | null>(null);
  const [kind, setKind] = useState<Recipient>("empresa");
  const [evidence, setEvidence] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    let disposed = false;
    const assertAccount = captureAccountGuard();
    const client = getSupabaseClient();
    if (!client) { setError("Conecta SIGGY a Supabase para abrir el historial."); return; }
    void (async () => {
      try {
        const result = await client.rpc("quotation_acceptance_history", { p_code: code });
        if (disposed) return;
        assertAccount();
        if (result.error) throw new Error(result.error.message);
        if (!result.data || !Array.isArray(result.data.responses)) {
          throw new Error("El servidor no devolvió el historial de aceptación completo.");
        }
        setHistory(result.data);
      } catch (failure) {
        if (!disposed) setError(failure instanceof Error ? failure.message : "No se pudo consultar la aceptación.");
      }
    })();
    return () => { disposed = true; };
  }, [code, revision]);

  const recipients: Recipient[] = requiresArl ? ["empresa", "arl"] : ["empresa"];
  const recipientName = (recipient: Recipient) => recipient === "empresa" ? "Empresa" : "Gestor de la ARL";
  const waiting = recipients.filter(recipient => !history?.responses.some(response => response.recipient_kind === recipient));
  const selected = waiting.includes(kind) ? kind : waiting[0];
  return <section aria-label="Aceptación de la versión">
    <h3>Aceptación de la versión</h3>
    {history?.manual && <p>Aprobación manual registrada en el cotizador.</p>}
    {error && <p role="alert">{error}</p>}
    {!history && !error && <p role="status">Consultando aceptaciones…</p>}
    {history && <>
      <p>{history.accepted ? "Aceptada · Disponible para "+(history.line==="LUDICA_VIVENCIAL"?"Lúdica":"Técnica") : history.decision===false?"No aprobada": history.available ? "Pendiente de aceptación" : "Versión cerrada para aceptación"}</p>
      <ul>{recipients.map(recipient => {
        const entry = history.responses.find(response => response.recipient_kind === recipient);
        return <li key={recipient}>{recipientName(recipient)} · {entry
          ? <>Aceptada por {entry.method === "interno" ? "registro interno" : "enlace"} · {new Date(entry.accepted_at).toLocaleString("es-CO", { timeZone: "America/Bogota" })}
              {entry.evidence && <p>{entry.evidence}</p>}</>
          : "Pendiente"}</li>;
      })}</ul>
      {history.available && selected && <div className="quote-budget-actions">
        <label>Quién aceptó <select value={selected} onChange={event => setKind(event.target.value as Recipient)}>
          {waiting.map(recipient => <option key={recipient} value={recipient}>{recipientName(recipient)}</option>)}
        </select></label>
        <label>Referencia de respaldo <textarea maxLength={1000} value={evidence} onChange={event => setEvidence(event.target.value)} /></label>
        <button type="button" className="action-btn-outline" disabled={saving || !evidence.trim()}
          onClick={() => { setKind(selected); void recordFor(selected); }}>Registrar aceptación</button>
      </div>}
    </>}
  </section>;

  async function recordFor(recipient: Recipient) {
    const client = getSupabaseClient();
    if (!client) return;
    const assertAccount = captureAccountGuard();
    setSaving(true);
    setError("");
    try {
      const { data, error } = await client.functions.invoke("quotation-logistics-mail", {
        body: { action: "accept", code, kind: recipient, evidence },
      });
      assertAccount();
      if (error || !data?.accepted) throw new Error(data?.message || error?.message || "No se pudo registrar la aceptación.");
      setEvidence("");
      setRevision(value => value + 1);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "No se pudo registrar la aceptación.");
    } finally { setSaving(false); }
  }
}
