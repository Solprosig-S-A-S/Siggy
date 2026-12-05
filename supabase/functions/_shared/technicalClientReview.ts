import { parseStorageReference } from "./storageReferences.ts";

const TECHNICAL_ATTACHMENT_BUCKETS = new Set([
  "auditoria-operaciones",
  "documentos-firmados",
]);

export function parseTechnicalAttachmentStorageRef(
  value: string,
  workspaceId: string,
  projectUrl?: string,
): { bucket: string; path: string } {
  const object = parseStorageReference(value, projectUrl);
  const parts = object.path.split("/");
  if (
    !TECHNICAL_ATTACHMENT_BUCKETS.has(object.bucket) ||
    parts.length !== 4 ||
    !/^[a-f0-9-]{36}$/i.test(parts[0]) ||
    parts[1] !== "technical" ||
    parts[2] !== workspaceId
  ) {
    throw new Error("El adjunto no pertenece al expediente técnico autorizado.");
  }
  return object;
}

export async function technicalTokenHash(token: string): Promise<string> {
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(token),
  );
  return Array.from(new Uint8Array(digest), (byte) =>
    byte.toString(16).padStart(2, "0"),
  ).join("");
}
export function technicalReviewToken(): string {
  return Array.from(crypto.getRandomValues(new Uint8Array(32)), (byte) =>
    byte.toString(16).padStart(2, "0"),
  ).join("");
}
export function parseTechnicalReviewAccess(value: unknown): {
  id: string;
  token: string;
} {
  if (
    typeof value !== "string" ||
    !/^[a-f0-9-]{36}\.[a-f0-9]{64}$/i.test(value)
  )
    throw new Error("El enlace de revisión no es válido.");
  const [id, token] = value.split(".");
  return { id, token };
}
