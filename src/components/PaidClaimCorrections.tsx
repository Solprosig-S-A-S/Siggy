import React, { useEffect, useRef, useState } from "react";
import { captureAccountGuard } from "../lib/accountStorage";
import { getSupabaseClient } from "../lib/supabase";

type Entry = { id: string; date: string; author: string; reason: string };

export function PaidClaimCorrections({ id }: { id: string }) {
  const [entries, setEntries] = useState<Entry[]>([]);
  const [reason, setReason] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const request = useRef<string>();
  const active = useRef(true);
  const pending = useRef(false);
  useEffect(() => {
    active.current = true;
    return () => { active.current = false; };
  }, []);

  async function sync(save: boolean) {
    if (pending.current) return;
    pending.current = true;
    setBusy(true);
    setError("");
    try {
      const guard = captureAccountGuard();
      const client = getSupabaseClient();
      if (!client) throw new Error("Conecta SIGGY para revisar el historial.");
      const args = save
        ? { p_claim: id, p_request: request.current ??= crypto.randomUUID(), p_reason: reason.trim() }
        : { p_claim: id };
      const result = await client.rpc("paid_claim_history", args);
      guard();
      if (!active.current) return;
      if (result.error) throw new Error(result.error.message);
      setEntries(result.data);
      if (save) {
        request.current = undefined;
        setReason("");
      }
    } catch (e) {
      if (active.current) setError(e instanceof Error ? e.message : "No se pudo consultar el historial.");
    } finally {
      pending.current = false;
      if (active.current) setBusy(false);
    }
  }

  return <details onToggle={e => { if (e.currentTarget.open) void sync(false); }}>
    <summary>Correcciones de la cuenta pagada</summary>
    <p>Registra qué dato se debe corregir y por qué. La nota conserva el pago y las visitas originales. Cualquier ajuste de dinero se tramita por separado.</p>
    <label>Motivo de la corrección
      <textarea style={{ width: "100%" }} rows={3} maxLength={1500} disabled={busy}
        value={reason} onChange={e => { request.current = undefined; setReason(e.target.value); }} />
    </label>
    <button type="button" disabled={busy || reason.trim().length < 5} onClick={() => void sync(true)}>
      Guardar nota permanente
    </button>
    {busy && <p role="status">Sincronizando…</p>}
    {error && <p role="alert">{error}</p>}
    <ol aria-live="polite">{entries.map(entry => <li key={entry.id}>
      <strong>{entry.author}</strong> · {new Date(entry.date).toLocaleString("es-CO", { timeZone: "America/Bogota" })}
      <p style={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>{entry.reason}</p>
    </li>)}</ol>
  </details>;
}
