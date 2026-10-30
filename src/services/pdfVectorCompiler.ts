// Shared compiler ensures the downloaded and server-generated documents use the same layout.
import { generateBinaryPdfSalida1A, generateBinaryPdfSalida1B } from "../../supabase/functions/_shared/pdfCompiler.ts";
import type { DualDocumentCompilerInput } from "../../supabase/functions/_shared/pdfCompiler.ts";
export * from "../../supabase/functions/_shared/pdfCompiler.ts";

export function downloadOrOpenBinaryPdf(
  pdfBytes: Uint8Array,
  fileName: string,
  mode: "DOWNLOAD" | "OPEN_TAB" = "DOWNLOAD",
): string {
  const safeArrayBuffer = pdfBytes.buffer.slice(
    pdfBytes.byteOffset,
    pdfBytes.byteOffset + pdfBytes.byteLength,
  ) as ArrayBuffer;
  const blob = new Blob([safeArrayBuffer], { type: "application/pdf" });
  const blobUrl = URL.createObjectURL(blob);

  if (mode === "DOWNLOAD") {
    const a = document.createElement("a");
    a.href = blobUrl;
    a.download = fileName.endsWith(".pdf") ? fileName : `${fileName}.pdf`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  } else {
    window.open(blobUrl, "_blank", "noopener,noreferrer");
  }

  return blobUrl;
}

export function compileSalida1ASinPreciosHtml(
  input: DualDocumentCompilerInput,
): string {
  const bytes = generateBinaryPdfSalida1A(input);
  return downloadOrOpenBinaryPdf(
    bytes,
    `${input.consecutivo}_SALIDA_1A_EMPRESA_USUARIA_SIN_PRECIOS.pdf`,
    "OPEN_TAB",
  );
}

export function compileSalida1BFinancieraHtml(
  input: DualDocumentCompilerInput,
): string {
  const bytes = generateBinaryPdfSalida1B(input);
  return downloadOrOpenBinaryPdf(
    bytes,
    `${input.consecutivo}_SALIDA_1B_FINANCIERA_${input.canal}.pdf`,
    "OPEN_TAB",
  );
}

export function openCompiledDocumentInNewWindow(_urlOrHtml: string): void {
  // Handled directly by downloadOrOpenBinaryPdf with application/pdf Blob
}
