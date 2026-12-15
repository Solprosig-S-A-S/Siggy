import { hasCoordinates } from "../../supabase/functions/_shared/location.ts";
import { downloadOrOpenBinaryPdf, generateBinaryPdfSalida1A, generateBinaryPdfSalida1B } from "./pdfVectorCompiler";
import type { DualDocumentCompilerInput } from "./pdfVectorCompiler";
export function exportQuotationDocument(input: DualDocumentCompilerInput, variant: "1A" | "1B", mode: "DOWNLOAD" | "OPEN" | "OPEN_TAB", target?: Window) {
  if (!hasCoordinates(input.activityLocation)) throw new Error("Selecciona el lugar de la actividad en el mapa antes de emitir el documento.");
  const bytes = variant === "1A" ? generateBinaryPdfSalida1A(input) : generateBinaryPdfSalida1B(input);
  const name = input.consecutivo.replace(/[\\/:*?"<>|]/g, "-");
  const url = downloadOrOpenBinaryPdf(bytes, `${name}_${variant === "1A" ? "PROPUESTA_METODOLOGICA" : "PROPUESTA_ECONOMICA"}.pdf`, mode === "OPEN" ? "OPEN_TAB" : mode, target);
  return { url, byteLength: bytes.byteLength };
}
