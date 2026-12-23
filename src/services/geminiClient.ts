import { getSupabaseClient, getRuntimeConfig } from "../lib/supabase";

export interface GeminiPart { text?: string; inlineData?: { mimeType: string; data: string } }
export type GeminiProgress = (message: string) => void;

export class GeminiRequestError extends Error {
  constructor(message: string, public readonly reason: "connection" | "quota" | "incomplete" | "request") { super(message); }
}

export async function requestGemini(input: { operation?: "generate" | "embed" | "budget-market" | "assistant-search" | "assistant-status"; marketLine?: string; marketTopic?: string; system?: string; parts?: GeminiPart[]; schema?: Record<string, unknown>; text?: string }, onProgress?: GeminiProgress): Promise<{ text?: string; model: string; vector?: number[]; assistantRemaining?:number }> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), input.operation === "embed" ? 10000 : 95000);
  const slow = setTimeout(() => onProgress?.("Google todavía no ha devuelto el contenido. Esperando la respuesta; tu documento actual se conserva…"), 15000);
  try {
    onProgress?.("Solicitud enviada al servidor de Gemini. Esperando la respuesta de Google…");
    const started = Date.now();
    let endpoint: string;
    let headers: Record<string,string>;
    const assistant=input.operation==="assistant-search" || input.operation==="assistant-status";
    if (!assistant && (import.meta.env?.DEV || import.meta.env?.MODE === "review")) {
      const { data } = await getSupabaseClient()?.auth.getSession() || { data: null };
      if (!data?.session?.access_token) throw new Error("Inicia sesión antes de utilizar Gemini.");
      endpoint = "/api/gemini";
      headers = { "Content-Type": "application/json", "x-siggy-session": data.session.access_token };
    } else {
      const client = getSupabaseClient();
      if (!client) throw new GeminiRequestError("Configura la conexión con Supabase para utilizar Gemini en esta versión.", "connection");
      const { data } = await client.auth.getSession();
      if (!data?.session?.access_token) throw new Error("La IA del servidor requiere una sesión válida de Supabase.");
      const config = getRuntimeConfig();
      endpoint = `${config.supabaseUrl.replace(/\/$/, "")}/functions/v1/gemini-gateway`;
      headers = { "Content-Type": "application/json", apikey: config.supabaseAnonKey, Authorization: `Bearer ${data.session.access_token}` };
    }
    const body = JSON.stringify(input);
    const send = () => fetch(endpoint, { method: "POST", headers, body, signal: controller.signal });
    let response = await send();
    let data = await response.json().catch(() => null);
    // Only retry text generation. Keep the original deadline and never replay a metered chat.
    if ((input.operation ?? "generate") === "generate" && input.parts?.length &&
        input.parts.every(part => part.text && !part.inlineData) &&
        [502,503,504].includes(response.status) && !data?.code) {
      const after = response.headers?.get("retry-after");
      const wait = after ? (/^\d+$/.test(after) ? Number(after)*1000 : Date.parse(after)-Date.now()) : 1200;
      if (Number.isFinite(wait) && wait <= 5000 && Date.now()-started+Math.max(1200,wait) < 75000) {
        onProgress?.("La IA está ocupada. Reintentando una vez sin cambiar tu propuesta…");
        await new Promise(resolve => setTimeout(resolve, Math.max(1200,wait)));
        response = await send();
        data = await response.json().catch(() => null);
      }
    }
    if (!response.ok) {
      const reason = response.status === 429 ? "quota"
        : data?.code === "incomplete_response" ? "incomplete"
        : data?.code === "connection" || response.status === 504 ? "connection" : "request";
      throw new GeminiRequestError(data?.message || "El servidor de Gemini devolvió HTTP " + response.status + ".", reason);
    }
    if (assistant && Number.isInteger(data?.assistantRemaining) && !data.text)
      return { model:"local",assistantRemaining:data.assistantRemaining };
    if (!data?.model || (input.operation === "embed" ? !Array.isArray(data.vector) : !data.text)) throw new GeminiRequestError("El servidor de Gemini respondió sin contenido válido.", input.schema ? "incomplete" : "request");
    onProgress?.(`Respuesta recibida de ${data.model}. Validando el contenido…`);
    return data;
  } catch (error) {
    if (controller.signal.aborted) throw new GeminiRequestError("El servidor no respondió dentro del tiempo de espera.", "connection");
    if (error instanceof TypeError) throw new GeminiRequestError("No se pudo conectar con el servidor de Gemini.", "connection");
    throw error;
  } finally { clearTimeout(timeout); clearTimeout(slow); }
}

export async function requestGeminiJson(system: string, parts: GeminiPart[], schema?: Record<string, unknown>) {
  const result = await requestGemini({ system, parts, schema });
  try { return JSON.parse(result.text!.replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "")); }
  catch { throw new Error("Gemini devolvió una respuesta que no se pudo interpretar. Intenta nuevamente."); }
}
