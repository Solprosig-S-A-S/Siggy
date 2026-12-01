import React, { useEffect, useState } from "react";
import { getSupabaseClient } from "../lib/supabase";
import { captureAccountGuard } from "../lib/accountStorage";
import { supportCriteria, type SupportCheck } from "../../supabase/functions/_shared/supportScanChecks.ts";

const criteria = ["legibility", "completeness", "alterations"] as const;
type Finding = { id: string; name: string; state: "queued" | "processing" | "complete" | "manual";
  checks: Record<typeof criteria[number], SupportCheck> | null; issue: string | null };
const labels = { clear: "Sin observaciones visibles", check: "Revisar", unknown: "Sin confirmar" };

export function BillingScanSummary({ claimId }: { claimId: string }) {
  const [findings, setFindings] = useState<Finding[]>([]);
  const [error, setError] = useState("");
  useEffect(() => {
    const client = getSupabaseClient();
    if (!client) return;
    const guard = captureAccountGuard();
    let active = true;
    let timer: number | undefined;
    async function load() {
      try {
        const result = await client!.rpc("billing_scan_status", { p_claim: claimId });
        guard();
        if (!active) return;
        if (result.error) throw new Error("No se pudo consultar la revisión de escaneos.");
        const rows: Finding[] = result.data || [];
        setFindings(rows);
        setError("");
        if (rows.some(row => row.state === "queued" || row.state === "processing")) timer = window.setTimeout(load, 20000);
      } catch {
        if (active) setError("No se pudo consultar la revisión de escaneos.");
      }
    }
    void load();
    return () => { active = false; window.clearTimeout(timer); };
  }, [claimId]);

  if (!findings.length && !error) return null;
  return <section className="technical-surface" aria-label="Revisión automática de escaneos">
    <h4>Revisión automática de escaneos</h4>
    {error && <p role="alert">{error}</p>}
    {findings.map(file => <details key={file.id}>
      <summary>{file.name} · {file.state === "complete"
        ? Object.values(file.checks || {}).some(check => check.status !== "clear") ? "Con puntos por revisar" : "Sin observaciones visibles"
        : file.state === "manual" ? "Revisión manual" : "Análisis pendiente"}</summary>
      {file.state === "manual" && <p>{file.issue}</p>}
      {file.checks && <dl>{criteria.map(key => <React.Fragment key={key}>
        <dt>{supportCriteria[key]}</dt>
        <dd>{labels[file.checks![key].status]}. {file.checks![key].note}
          {file.checks![key].pages.length > 0 && ` · Páginas: ${file.checks![key].pages.join(", ")}`}</dd>
      </React.Fragment>)}</dl>}
    </details>)}
  </section>;
}
