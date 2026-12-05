import { parseStorageReference } from "./storageReferences.ts";

export function quotationPdfPath(
  reference: string,
  projectUrl: string,
  quoteId: string,
  type: "technical" | "economic",
  quoteCode?: string,
): string {
  const { bucket, path } = parseStorageReference(reference, projectUrl);
  const parts = path.split("/");
  const expected = type === "technical" ? "PROPUESTA_METODOLOGICA.pdf" : "PROPUESTA_ECONOMICA.pdf";
  const versionedMatch =
    parts.length === 3 &&
    parts[0] === quoteId &&
    /^[a-f0-9]{64}$/.test(parts[1] ?? "") &&
    parts[2] === expected;
  const legacyMatch =
    Boolean(quoteCode) &&
    parts.length === 2 &&
    parts[0] === quoteCode &&
    parts[1] === expected;
  if (bucket !== "propuestas-pdf" || (!versionedMatch && !legacyMatch)) {
    throw new Error("El PDF no pertenece a esta versión de la cotización.");
  }
  return path;
}

export async function quotationAcceptanceHash(token: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
  return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, "0")).join("");
}

export function quotationDocumentHash(quote: Record<string, unknown>, company: Record<string, unknown>): Promise<string> {
  const fields = [
    "id", "codigo_consecutivo", "canal", "nombre_arl", "linea_operativa", "aforo", "duracion_horas", "espacio",
    "municipio_destino", "activity_location", "propuesta_tecnica_payload", "propuesta_economica_payload",
    "document_images", "subtotal_honorarios", "subtotal_insumos", "costo_transporte", "subtotal_operativo",
    "margen_comercial_porcentaje", "valor_margen_comercial", "base_gravable", "iva_porcentaje", "valor_iva", "total_propuesta",
  ];
  return quotationAcceptanceHash(JSON.stringify([fields.map(field => quote[field]), company.nombre_razon_social, company.nit]));
}

export async function quotationAcceptanceToken(secret: string, quoteId: string, version: string, kind: string): Promise<string> {
  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey("raw", encoder.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const token = await crypto.subtle.sign("HMAC", key, encoder.encode(JSON.stringify(["siggy/quotation-acceptance/v1", quoteId, version, kind])));
  return Array.from(new Uint8Array(token), byte => byte.toString(16).padStart(2, "0")).join("");
}
