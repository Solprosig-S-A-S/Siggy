import React, { useEffect, useRef, useState } from "react";
import { captureAccountGuard } from "../../lib/accountStorage";
import { getSupabaseClient } from "../../lib/supabase";
import type { TechnicalDirectoryPerson } from "../../services/technicalWorkflowService";
import type { TechnicalReviewSettings } from "../../../supabase/functions/_shared/technicalReviewRouting.ts";

interface BillingReview {
  required: boolean;
  mayApprove: boolean;
  fingerprint: string | null;
  approvedAt: string | null;
  notes: string | null;
}

async function reviewRpc<T>(name: string, args: Record<string, unknown> = {}): Promise<T> {
  const client = getSupabaseClient();
  if (!client) throw new Error("Conecta SIGGY para consultar la revisión.");
  const guard = captureAccountGuard();
  const result = await client.rpc(name, args);
  guard();
  if (result.error) throw new Error(result.error.message);
  return result.data;
}

export function loadTechnicalReviewSettings(): Promise<TechnicalReviewSettings> {
  return reviewRpc("technical_review_settings");
}

const fields = { training: "Capacitaciones", consulting: "Asesorías", billing: "Visto bueno antes del cobro" } as const;

export function TechnicalReviewerSettings({ people, settings, onSave }: {
  people: TechnicalDirectoryPerson[];
  settings: TechnicalReviewSettings;
  onSave: (settings: TechnicalReviewSettings) => void;
}) {
  const [draft, setDraft] = useState(settings);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const accounts = people.filter(person => person.active && person.role !== "consultant");
  async function save() {
    setBusy(true);
    setMessage("");
    try {
      onSave(await reviewRpc("technical_review_settings", { p_settings: draft }));
      setMessage("Responsables guardados.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "No se pudieron guardar los responsables.");
    } finally { setBusy(false); }
  }
  return <details className="technical-surface">
    <summary>Responsables de revisión y cobro</summary>
    <div className="technical-form-grid">{(Object.keys(fields) as Array<keyof TechnicalReviewSettings>).map(key => <label key={key}>
      {fields[key]}
      <select value={draft[key] || ""} disabled={busy} onChange={event => setDraft(previous => ({ ...previous, [key]: event.target.value || null }))}>
        <option value="">{key === "billing" ? "Sin visto bueno configurado" : "Dirección del proyecto"}</option>
        {draft[key] && !accounts.some(person => person.id === draft[key]) && <option value={draft[key]}>Cuenta no disponible</option>}
        {accounts.map(person => <option key={person.id} value={person.id}>{person.name}</option>)}
      </select>
    </label>)}</div>
    <button type="button" disabled={busy || !accounts.length} onClick={() => void save()}>Guardar responsables</button>
    {message && <p role="status">{message}</p>}
  </details>;
}

export function TechnicalBillingApproval({ workspaceId, executionId, visible = true }: { workspaceId: string; executionId: string; visible?: boolean }) {
  const [status, setStatus] = useState<BillingReview | null>(null);
  const [notes, setNotes] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const loadedKey = useRef("");
  useEffect(() => {
    const key = `${workspaceId}/${executionId}`;
    if (!visible || loadedKey.current === key) return;
    let active = true;
    setError("");
    void reviewRpc<BillingReview>("technical_billing_review", { p_workspace: workspaceId, p_execution: executionId })
      .then(result => {
        if (!active) return;
        loadedKey.current = key;
        setStatus(result);
      })
      .catch(failure => { if (active) setError(failure instanceof Error ? failure.message : "No se pudo consultar el visto bueno."); });
    return () => { active = false; };
  }, [workspaceId, executionId, visible]);

  async function approve() {
    setBusy(true);
    setError("");
    try {
      setStatus(await reviewRpc("technical_billing_review", {
        p_workspace: workspaceId, p_execution: executionId, p_approve: true,
        p_notes: notes.trim(), p_expected: status?.fingerprint,
      }));
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "No se pudo registrar el visto bueno.");
    } finally { setBusy(false); }
  }

  if (!status?.required && !error) return null;
  return <aside className="technical-review-note">
    <h4>Visto bueno para cobro</h4>
    {error && <p role="alert">{error}</p>}
    {status?.approvedAt ? <>
      <p>Aprobado el {new Date(status.approvedAt).toLocaleString("es-CO", { timeZone: "America/Bogota" })}.</p>
      <p>{status.notes}</p>
    </> : status?.required && <p>{status.fingerprint
      ? "Pendiente de revisión antes de incluir la ejecución en la cuenta de cobro."
      : "Aprueba un soporte de esta ejecución o asignación antes del visto bueno."}</p>}
    {status?.mayApprove && status.fingerprint && !status.approvedAt && <>
      <label>Referencia de los soportes revisados <textarea maxLength={1500} value={notes} disabled={busy} onChange={event => setNotes(event.target.value)} /></label>
      <button type="button" disabled={busy || !notes.trim()} onClick={() => void approve()}>Dar visto bueno</button>
    </>}
  </aside>;
}
