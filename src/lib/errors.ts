const FRIENDLY_ERROR_RULES: Array<[RegExp, string]> = [
  [/failed to fetch|networkerror|network request failed|load failed|err_internet_disconnected|offline/i, "No se pudo conectar con el servidor. Verifica tu conexión a internet e intenta nuevamente."],
  [/aborted|aborterror|timeout|timed out|deadline exceeded/i, "La solicitud tardó demasiado en responder. Intenta nuevamente en unos segundos."],
  [/jwt expired|invalid jwt|token has expired|session_not_found|refresh_token_not_found/i, "Tu sesión venció. Inicia sesión nuevamente para continuar."],
  [/invalid login credentials/i, "Correo o contraseña incorrectos. Verifica tus datos e intenta nuevamente."],
  [/email not confirmed/i, "Tu cuenta aún no ha confirmado el correo electrónico."],
  [/user already registered|already been registered/i, "Ya existe una cuenta registrada con ese correo electrónico."],
  [/row-level security|violates row-level security|permission denied|insufficient_privilege|not authorized|unauthorized|\b401\b|\b403\b/i, "Tu cuenta no tiene permisos para realizar esta acción."],
  [/duplicate key value|unique constraint|already exists/i, "Ya existe un registro con esos mismos datos."],
  [/foreign key constraint|violates foreign key/i, "No se puede completar el cambio porque el registro está vinculado a otra información activa."],
  [/not-null constraint|violates not-null/i, "Faltan datos obligatorios para guardar este registro."],
  [/too many requests|rate limit|\b429\b/i, "Se realizaron demasiadas solicitudes seguidas. Espera un momento antes de volver a intentar."],
  [/functionshttperror|edge function returned a non-2xx|failed to send a request to the edge function/i, "El servicio no respondió correctamente. Intenta nuevamente o verifica tu conexión."],
  [/pgrst\d+|postgrest|internal server error|\b500\b|\b502\b|\b503\b|\b504\b/i, "Ocurrió un inconveniente temporal en el servidor. Intenta nuevamente en unos segundos."],
  [/storageapierror|bucket not found|object not found/i, "No se encontró el archivo solicitado o no fue posible cargarlo."],
  [/quotaexceedederror|quota exceeded/i, "El almacenamiento local del navegador está lleno. Libera espacio o sincroniza tus cambios pendientes."],
];

function extractRawMessage(error: unknown): string {
  if (typeof error === "string") return error.trim();
  if (error instanceof Error) return (error.message || "").trim();
  if (error && typeof error === "object" && "message" in error && typeof error.message === "string") {
    return error.message.trim();
  }
  return "";
}

// Older server validations still refer to the form by its internal name.
export function socialSecurityMessage(text: string): string {
  return text.replace(/\b(planilla|soporte|período|validación|pago|comprobante|número de planilla) PILA\b/gi, "$1 de seguridad social")
    .replace(/\bPILA\b/g, "seguridad social");
}

export function errorMessage(error: unknown, fallback = "No se pudo completar la operación."): string {
  const raw = extractRawMessage(error);
  if (!raw) return fallback;
  for (const [pattern, friendly] of FRIENDLY_ERROR_RULES) {
    if (pattern.test(raw)) return friendly;
  }
  return socialSecurityMessage(raw);
}
