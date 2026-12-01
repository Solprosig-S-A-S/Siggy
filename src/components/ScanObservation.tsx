import React from "react";
import type { SupportCheck } from "../../supabase/functions/_shared/supportScanChecks.ts";

const labels = { clear: "Sin observaciones visibles", check: "Revisar", unknown: "Sin confirmar" } as const;

export function ScanObservation({ check }: { check?: SupportCheck }) {
  if (!check) return <span>Sin resultado guardado.</span>;
  return <div className="scan-observation" data-result={check.status}>
    <strong>{labels[check.status]}</strong>
    <span>{check.note}</span>
    {check.field && <span><b>Dato o zona</b> {check.field}</span>}
    {check.pages?.length > 0 && <span><b>{check.pages.length === 1 ? "Página" : "Páginas"}</b> {check.pages.join(", ")}</span>}
    {check.correction && <span><b>Qué hacer</b> {check.correction}</span>}
  </div>;
}
