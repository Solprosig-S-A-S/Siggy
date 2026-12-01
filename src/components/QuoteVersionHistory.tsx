import React, { useEffect, useRef, useState } from "react";
import { captureAccountGuard } from "../lib/accountStorage";
import { QuotationAcceptances } from "./QuotationAcceptances";
import { getSupabaseClient } from "../lib/supabase";
import type { CotizacionGuardadaRecord } from "../types/enterprise";

type Version = { code: string; version_number: number; status: CotizacionGuardadaRecord["estado"]; created_at: string };

const statusLabels: Record<Version["status"], string> = {
  BORRADOR_IA: "Borrador",
  APROBADO_LIDER: "Revisión interna",
  DESPACHADO: "Enviada",
  EJECUTADO_AUDITADO: "Ejecutada",
};

export function QuoteVersionHistory({ quote, disabled, onOpen, onDeleteDraft }: {
  quote: CotizacionGuardadaRecord;
  disabled: boolean;
  onOpen: (quote: CotizacionGuardadaRecord) => void;
  onDeleteDraft: (code: string) => Promise<boolean>;
}) {
  const [expanded, setExpanded] = useState(false);
  const [versions, setVersions] = useState<Version[]>([]);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const request = useRef(0);
  useEffect(() => () => { request.current++; }, []);

  const run = async (command: "quotation_version_history" | "open_quotation_version" | "create_quotation_version", code: string) => {
    const operation = ++request.current;
    setError("");
    setPending(true);
    try {
      const assertAccount = captureAccountGuard();
      const client = getSupabaseClient();
      if (!client) throw new Error("Conecta SIGGY a Supabase para consultar las versiones.");
      const { data, error: rpcError } = await client.rpc(command, { p_code: code });
      if (operation !== request.current) return;
      assertAccount();
      if (rpcError || !data) throw new Error(rpcError?.message ?? "La versión no está disponible.");
      if (command === "quotation_version_history") setVersions(data);
      else onOpen(data);
    } catch (failure) {
      if (operation === request.current) setError(failure instanceof Error ? failure.message : "No se pudo abrir la versión.");
    } finally {
      if (operation === request.current) setPending(false);
    }
  };

  return <div className="quote-budget-actions">
    <button type="button" className="action-btn-outline" aria-expanded={expanded}
      disabled={disabled || pending} onClick={() => {
        setExpanded(!expanded);
        if (!expanded) void run("quotation_version_history", quote.codigo_consecutivo);
      }}>Historial de versiones</button>
    {quote.estado === "DESPACHADO" && <button type="button" className="action-btn-outline" disabled={disabled || pending}
      onClick={() => void run("create_quotation_version", quote.codigo_consecutivo)}>Abrir nueva versión</button>}
    {pending && <span role="status">Cargando versiones…</span>}
    {error && <span role="alert">{error}</span>}
    {expanded && ["DESPACHADO", "EJECUTADO_AUDITADO"].includes(quote.estado) &&
      <QuotationAcceptances key={quote.codigo_consecutivo} code={quote.codigo_consecutivo} requiresArl={quote.canal === "ARL_SURA"} />}
    {expanded && <ul aria-label="Versiones de la cotización">
      {versions.map(version => <li key={version.code}>
        <strong>Versión {version.version_number}</strong> · {statusLabels[version.status]} · {new Date(version.created_at).toLocaleDateString("es-CO", { timeZone: "America/Bogota" })}
        {version.code !== quote.codigo_consecutivo && <button type="button" className="action-btn-outline"
          disabled={disabled || pending} onClick={() => void run("open_quotation_version", version.code)}>Abrir versión {version.version_number}</button>}
        {version.status === "BORRADOR_IA" && <button type="button" className="action-btn-outline"
          disabled={disabled || pending} onClick={async () => {
            setPending(true);
            try {
              if (await onDeleteDraft(version.code)) setVersions(rows => rows.filter(row => row.code !== version.code));
            } finally { setPending(false); }
          }}>Eliminar borrador de la versión {version.version_number}</button>}
      </li>)}
      {!versions.length && !pending && !error && <li>Guarda la cotización en Supabase para ver su historial.</li>}
    </ul>}
  </div>;
}
