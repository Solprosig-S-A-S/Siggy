import { readBudgetMarket } from "./budgetMarket.ts";

/** Shared by the local Vite server and the deployed Edge Function. Never imported by the browser. */
export interface GeminiRequest {
  operation?: "generate" | "embed" | "budget-market";
  marketLine?: string;
  marketTopic?: string;
  system?: string;
  parts?: Array<{ text?: string; inlineData?: { mimeType: string; data: string } }>;
  schema?: Record<string, unknown>;
  text?: string;
}

export class GeminiGatewayError extends Error {
  constructor(message: string, public status = 502, public code?: "incomplete_response" | "connection") { super(message); }
}

export async function executeGemini(
  input: GeminiRequest,
  key: string,
  parentSignal?: AbortSignal,
  profile?: "support-scan",
) {
  if (input?.operation === "budget-market") {
    const references = await readBudgetMarket(input.marketLine, input.marketTopic, parentSignal);
    return { model: "datos-abiertos-colombia", text: JSON.stringify(references) };
  }
  if (!key) throw new GeminiGatewayError("Gemini no está configurado en el servidor. Configura GEMINI_API_KEY.", 503, "connection");
  if (!input || ![undefined, "generate", "embed"].includes(input.operation)) throw new GeminiGatewayError("Operación de IA no válida.", 400);
  const embedding = input.operation === "embed";
  if (embedding ? !input.text?.trim() || input.text.length > 100000 : !Array.isArray(input.parts) || !input.parts.length) throw new GeminiGatewayError("La solicitud de IA no tiene contenido válido.", 400);
  const supportScan = !embedding && profile === "support-scan";
  const models = embedding ? ["gemini-embedding-001"] : ["gemini-3.5-flash-lite", "gemini-3.8-flash"];
  let firstFailure: GeminiGatewayError | undefined;
  const timeoutMs = embedding ? 8000 : supportScan ? 15000 : 45000;
  for (const [index, model] of models.entries()) {
    const controller = new AbortController();
    const abort = () => controller.abort();
    parentSignal?.addEventListener("abort", abort, { once: true });
    if (parentSignal?.aborted) controller.abort();
    const timeout = setTimeout(abort, timeoutMs);
    try {
      const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:${embedding ? "embedContent" : "generateContent"}`, {
        method: "POST", signal: controller.signal,
        headers: { "Content-Type": "application/json", "x-goog-api-key": key },
        body: JSON.stringify(embedding ? { content: { parts: [{ text: input.text }] }, outputDimensionality: 768 } : {
          ...(input.system ? { systemInstruction: { parts: [{ text: input.system }] } } : {}),
          contents: [{ role: "user", parts: input.parts }],
          generationConfig: { temperature: .2, maxOutputTokens: supportScan ? 1800 : 8192, responseMimeType: "application/json",
            ...(input.schema ? { responseJsonSchema: input.schema } : {}),
            ...(supportScan && model === "gemini-3.5-flash-lite" ? { thinkingConfig: { thinkingLevel: "minimal" } } : {}),
            ...(model === "gemini-3.8-flash" ? { thinkingConfig: { thinkingLevel: "low" } } : {}) },
        }),
      });
      const data = await response.json().catch(() => null);
      if (!response.ok) {
        if ([404, 429, 502, 503, 504].includes(response.status)) {
          const failure = new GeminiGatewayError(response.status === 404
            ? "El modelo solicitado no está disponible para este proyecto de Google. Revisa el acceso a los modelos de Gemini."
            : response.status === 429
              ? "Gemini alcanzó la cuota disponible. Revisa la cuota del proyecto de Google."
              : "El servicio de IA tiene alta demanda temporal. Intenta nuevamente en unos segundos.", response.status);
          if (index < models.length - 1) {
            firstFailure = failure;
            continue;
          }
          if (firstFailure && (response.status === 404 || firstFailure.status === 429)) throw firstFailure;
          throw failure;
        }
        const detail = String(data?.error?.message ?? "").replaceAll(key, "[clave protegida]").slice(0, 300);
        throw new GeminiGatewayError(`No se pudo procesar la solicitud con IA (HTTP ${response.status}). ${detail}`, response.status);
      }
      if (embedding) {
        const vector = data?.embedding?.values;
        if (!Array.isArray(vector) || vector.length !== 768 || vector.some(n => !Number.isFinite(n))) throw new GeminiGatewayError("Google devolvió un vector no válido.");
        return { vector, model };
      }
      const candidate = data?.candidates?.[0];
      if (data?.promptFeedback?.blockReason) throw new GeminiGatewayError(`Gemini bloqueó la solicitud: ${data.promptFeedback.blockReason}.`, 422);
      if (candidate?.finishReason === "MAX_TOKENS") throw new GeminiGatewayError("Gemini alcanzó el límite de longitud de la respuesta.", 422, "incomplete_response");
      const text = candidate?.content?.parts?.filter((part: { text?: string; thought?: boolean }) => !part.thought && typeof part.text === "string").map((part: { text: string }) => part.text).join("").trim();
      if (!text) throw new GeminiGatewayError(`Gemini respondió sin contenido. ${candidate?.finishReason ?? ""}`, 422);
      return { text, model: data.modelVersion || model };
    } catch (error) {
      if (parentSignal?.aborted) throw new GeminiGatewayError("La solicitud fue cancelada.", 499);
      if (controller.signal.aborted) {
        if (index < models.length - 1) {
          firstFailure = new GeminiGatewayError("Google no respondió dentro del tiempo de espera.", 504);
          continue;
        }
        throw new GeminiGatewayError("Google no respondió dentro del tiempo de espera. El documento anterior se conserva.", 504);
      }
      if (error instanceof TypeError) throw new GeminiGatewayError("El servidor no pudo conectar con Google.", 502, "connection");
      throw error;
    } finally { clearTimeout(timeout); parentSignal?.removeEventListener("abort", abort); }
  }
  throw new GeminiGatewayError("No hay modelos disponibles para el proyecto de Google.");
}
