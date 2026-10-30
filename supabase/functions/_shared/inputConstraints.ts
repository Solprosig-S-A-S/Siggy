export const FIELD_LIMITS = {
  email: 150, company: 255, nit: 20, location: 100, title: 200,
  instructions: 6000, notes: 10000, participants: 2000, minHours: .5, maxHours: 40,
} as const;

/** Empty is allowed while drafting. A recipient becomes mandatory only when sending. */
export function emailError(value: string, required = false): string | null {
  const email = (value || "").trim();
  if (!email) return required ? "Indica un correo para este destinatario." : null;
  if (email.length > FIELD_LIMITS.email) return `El correo admite hasta ${FIELD_LIMITS.email} caracteres.`;
  const parts = email.split("@");
  if (parts.length !== 2) return "Usa un correo completo, por ejemplo nombre@empresa.com.";
  const [local, domain] = parts;
  const labels = domain.split(".");
  if (!local || local.length > 64 || local.startsWith(".") || local.endsWith(".") || local.includes("..") || !/^[a-zA-Z0-9.!#$%&'*+/=?^_`{|}~-]+$/.test(local) || labels.length < 2 || labels.some(label => !/^[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?$/.test(label))) return "Usa un correo completo, por ejemplo nombre@empresa.com, sin espacios.";
  return null;
}

export function lengthError(value: string, maximum: number, label: string): string | null {
  return (value || "").length > maximum ? `${label}: máximo ${maximum} caracteres.` : null;
}

export function nitError(value: string): string | null {
  const nit = (value || "").trim();
  if (!nit) return null;
  if (nit.length > FIELD_LIMITS.nit) return `El NIT admite hasta ${FIELD_LIMITS.nit} caracteres.`;
  return /^\d+(?:-\d)?$/.test(nit.replace(/[.\s]/g, "")) ? null : "El NIT admite números, puntos y un guion antes del dígito de verificación.";
}

export interface QuoteFieldValues { company?: string; nit?: string; email?: string; managerEmail?: string; location?: string; participants?: number; hours?: number; instructions?: string }
export function quoteFieldErrors(values: QuoteFieldValues, sending = false, sura = false): string[] {
  const errors = [
    lengthError(values.company || "", FIELD_LIMITS.company, "Empresa"),
    nitError(values.nit || ""),
    lengthError(values.location || "", FIELD_LIMITS.location, "Municipio"),
    lengthError(values.instructions || "", FIELD_LIMITS.instructions, "Instrucciones"),
  ];
  const contact = emailError(values.email || "", sending), manager = emailError(values.managerEmail || "", sending && sura);
  if (contact) errors.push(`Correo de la empresa: ${contact}`);
  if (manager) errors.push(`Correo del gestor: ${manager}`);
  if (values.participants !== undefined && (!Number.isInteger(values.participants) || values.participants < 1 || values.participants > FIELD_LIMITS.participants)) errors.push(`El aforo debe ser un número entero entre 1 y ${FIELD_LIMITS.participants} personas.`);
  if (values.hours !== undefined && (!Number.isFinite(values.hours) || values.hours < FIELD_LIMITS.minHours || values.hours > FIELD_LIMITS.maxHours)) errors.push(`La duración debe estar entre ${FIELD_LIMITS.minHours} y ${FIELD_LIMITS.maxHours} horas.`);
  return errors.filter((error): error is string => Boolean(error));
}

export function assertQuoteFields(values: QuoteFieldValues, sending = false, sura = false): void {
  const errors = quoteFieldErrors(values, sending, sura);
  if (errors.length) throw new Error(errors.join(" "));
}
