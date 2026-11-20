import React from "react";
import type { TechnicalExportFormat } from "../../services/technicalExportService";

export function TechnicalExportMenu({ label, onExport, disabled = false }: {
  label: string;
  onExport: (format: TechnicalExportFormat) => void;
  disabled?: boolean;
}) {
  return (
    <details className="technical-export-menu">
      <summary>{label}</summary>
      <div className="technical-actions" role="group" aria-label={label}>
        {([
          ["html", "HTML / imprimir PDF"],
          ["xlsx", "Excel (.xlsx)"],
          ["docx", "Word (.docx)"],
        ] as const).map(([format, text]) => (
          <button key={format} type="button" disabled={disabled} aria-label={`${label}: ${text}`} onClick={() => onExport(format)}>{text}</button>
        ))}
      </div>
    </details>
  );
}
