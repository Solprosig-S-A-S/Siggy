import React, { useEffect, useRef, useState } from "react";
import { captureAccountGuard } from "../lib/accountStorage";
import { QuotationAcceptances } from "./QuotationAcceptances";
import { getSupabaseClient } from "../lib/supabase";
import type { CotizacionGuardadaRecord } from "../types/enterprise";

type Version = { code: string; version_number: number; status: CotizacionGuardadaRecord["estado"]; created_at: string };

const statusLabels: Record<Version["status"], string> = {
  BORRADOR_IA: "Borrador",
  APROBADO_LIDER: "Revisión interna",
  DESPACHADO: "Finalizada",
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
  const [comparison, setComparison] = useState<CotizacionGuardadaRecord | null>(null);
  const request = useRef(0);
  useEffect(() => () => { request.current++; }, []);

  const run = async (command: "quotation_version_history" | "open_quotation_version" | "create_quotation_version", code: string, compare = false) => {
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
      else if (compare) setComparison(data);
      else onOpen(data);
    } catch (failure) {
      if (operation === request.current) setError(failure instanceof Error ? failure.message : "No se pudo abrir la versión.");
    } finally {
      if (operation === request.current) setPending(false);
    }
  };

  return <div className="quote-budget-actions quote-version-history">
    <button type="button" className="action-btn-outline" aria-expanded={expanded}
      disabled={disabled || pending} onClick={() => {
        setExpanded(!expanded);
        if (!expanded) void run("quotation_version_history", quote.codigo_consecutivo);
        else setComparison(null);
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
        {version.code !== quote.codigo_consecutivo && <>
          <button type="button" className="action-btn-outline" disabled={disabled || pending}
            onClick={() => void run("open_quotation_version", version.code)}>Abrir versión {version.version_number}</button>
          <button type="button" className="action-btn-outline" disabled={disabled || pending}
            onClick={() => void run("open_quotation_version", version.code, true)}>Comparar versión {version.version_number}</button>
        </>}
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
    {expanded && comparison && <VersionComparison current={quote} other={comparison} />}
  </div>;
}

const currency = new Intl.NumberFormat("es-CO", { style: "currency", currency: "COP", maximumFractionDigits: 0 });

function VersionComparison({ current, other }: { current: CotizacionGuardadaRecord; other: CotizacionGuardadaRecord }) {
  const point = (quote: CotizacionGuardadaRecord) => quote.activity_location
    ? (quote.activity_location.label || quote.municipio_destino) + ` (${quote.activity_location.latitude}, ${quote.activity_location.longitude})`
    : quote.municipio_destino;
  const price = (amount?: number) => Number.isFinite(amount) ? currency.format(amount!) : "Sin valor disponible";
  const displayValue = (value: string | number | undefined) => value === "" ? "—" : value ?? "—";
  const rows = [
    ["Temática", other.tematica, current.tematica],
    ["Aforo", other.aforo, current.aforo],
    ["Duración (horas)", other.duracion_horas, current.duracion_horas],
    ["Ubicación", point(other), point(current)],
    ["Honorarios", price(other.subtotal_honorarios), price(current.subtotal_honorarios)],
    ["Insumos", price(other.subtotal_insumos), price(current.subtotal_insumos)],
    ["Transporte", price(other.costo_transporte), price(current.costo_transporte)],
    ["Total", price(other.total_propuesta), price(current.total_propuesta)],
  ].filter(([, before, after]) => before !== after);
  return <section className="surface-card panel-body" aria-label="Comparación de versiones">
    <h3>Cambios entre versiones</h3>
    {current.requires_financial_review && <p role="status">La versión abierta requiere revisión financiera antes del envío.</p>}
    {rows.length ? <div className="table-scroll"><table>
      <thead><tr><th scope="col">Concepto</th><th scope="col">{other.codigo_consecutivo}</th><th scope="col">{current.codigo_consecutivo}</th></tr></thead>
      <tbody>{rows.map(([label, before, after]) => <tr key={label}><th scope="row">{label}</th><td>{displayValue(before)}</td><td>{displayValue(after)}</td></tr>)}</tbody>
    </table></div> : <p>Estos datos coinciden en las dos versiones.</p>}
  </section>;
}
