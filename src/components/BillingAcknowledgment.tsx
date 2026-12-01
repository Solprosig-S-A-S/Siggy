import React, { useEffect, useState } from "react";
import { getSupabaseClient } from "../lib/supabase";
import { captureAccountGuard } from "../lib/accountStorage";

type ArchiveStatus = { state: "queued" | "processing" | "archived" | "blocked"; failure: string | null };
type Status = { version: string; acceptedAt: string | null; mayAccept: boolean };

async function acknowledgment(id: string, accept = false, version?: string): Promise<Status | null> {
  const guard = captureAccountGuard();
  const client = getSupabaseClient();
  if (!client) throw new Error("Conecta SIGGY para consultar la aceptación.");
  const result = await client.rpc("billing_acknowledgment", { p_claim: id, p_accept: accept, p_version: version });
  guard();
  if (result.error) throw new Error(result.error.message);
  return result.data;
}

export function BillingAcknowledgment({ id, state }: { id: string; state: string }) {
  const [status, setStatus] = useState<Status | null>(null);
  const [error, setError] = useState("");
  const [archive, setArchive] = useState<ArchiveStatus | null>(null);
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    let active = true;
    setStatus(null);
    void acknowledgment(id).then(value => { if (active) setStatus(value); })
      .catch(failure => { if (active) setError(failure instanceof Error ? failure.message : "No se pudo consultar la aceptación."); });
    return () => { active = false; };
  }, [id, state]);

  useEffect(() => {
    setArchive(null);
    if (!status?.acceptedAt) return;
    const client = getSupabaseClient();
    if (!client) return;
    let active = true;
    const guard = captureAccountGuard();
    void (async () => {
      try {
        const result = await client.rpc("billing_archive_status", { p_claim: id, p_version: status.version });
        guard();
        if (active && !result.error) setArchive(result.data);
      } catch {
        // The acceptance remains visible while the archive status is unavailable.
      }
    })();
    return () => { active = false; };
  }, [id, status?.version, status?.acceptedAt]);

  async function accept() {
    setBusy(true);
    setError("");
    try { setStatus(await acknowledgment(id, true, status?.version)); }
    catch (failure) { setError(failure instanceof Error ? failure.message : "No se pudo registrar la aceptación."); }
    finally { setConfirm(false); setBusy(false); }
  }

  return <section className="technical-surface" aria-label="Aceptación del titular">
    <h4>Aceptación del titular</h4>
    {error && <p role="alert">{error}</p>}
    {status?.acceptedAt ? <p>Aceptada el {new Date(status.acceptedAt).toLocaleString("es-CO", { timeZone: "America/Bogota" })}</p>
      : status && <p>{state === "PAGADA" ? "Cuenta pagada sin aceptación registrada." : "Pendiente de aceptación."}</p>}
    {status?.acceptedAt && archive && <p>
      {archive.state === "archived" ? "Archivada en Dropbox."
        : archive.state === "blocked" ? "Archivo pendiente de corrección. " + (archive.failure || "")
        : "Pendiente de archivo en Dropbox."}
    </p>}
    {status?.mayAccept && !status.acceptedAt && (confirm ? <>
      <p>Confirmas que revisaste los valores de esta versión aprobada de tu cuenta.</p>
      <button type="button" className="action-btn-primary" disabled={busy} onClick={() => void accept()}>Confirmar aceptación</button>
      <button type="button" className="action-btn-outline" disabled={busy} onClick={() => setConfirm(false)}>Volver</button>
    </> : <button type="button" className="action-btn-outline" onClick={() => setConfirm(true)}>Aceptar cuenta aprobada</button>)}
  </section>;
}
