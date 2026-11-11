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
