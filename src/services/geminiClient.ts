import { getSupabaseClient, getRuntimeConfig } from "../lib/supabase";

export interface GeminiPart { text?: string; inlineData?: { mimeType: string; data: string } }
export type GeminiProgress = (message: string) => void;

export async function requestGemini(input: { operation?: "generate" | "embed" | "budget-market"; marketLine?: string; marketTopic?: string; system?: string; parts?: GeminiPart[]; schema?: Record<string, unknown>; text?: string }, onProgress?: GeminiProgress): Promise<{ text?: string; model: string; vector?: number[] }> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), input.operation === "embed" ? 10000 : 95000);
  const slow = setTimeout(() => onProgress?.("Google todavía no ha devuelto el contenido. Esperando la respuesta; tu documento actual se conserva…"), 15000);
  try {
    onProgress?.("Solicitud enviada al servidor de Gemini. Esperando la respuesta de Google…");
    let response: Response;
    if (import.meta.env?.DEV || import.meta.env?.MODE === "review") {
      const { data } = await getSupabaseClient()?.auth.getSession() || { data: null };
      if (!data?.session?.access_token) throw new Error("Inicia sesión antes de utilizar Gemini.");
      response = await fetch("/api/gemini", { method: "POST", headers: { "Content-Type": "application/json", "x-siggy-session": data.session.access_token }, body: JSON.stringify(input), signal: controller.signal });
    } else {
      const client = getSupabaseClient();
      if (!client) throw new Error("Configura la conexión con Supabase para utilizar Gemini en esta versión.");
      const { data } = await client.auth.getSession();
      if (!data?.session?.access_token) throw new Error("La IA del servidor requiere una sesión válida de Supabase.");
      const config = getRuntimeConfig();
      response = await fetch(`${config.supabaseUrl.replace(/\/$/, "")}/functions/v1/gemini-gateway`, { method: "POST", headers: { "Content-Type": "application/json", apikey: config.supabaseAnonKey, Authorization: `Bearer ${data.session.access_token}` }, body: JSON.stringify(input), signal: controller.signal });
    }
    const data = await response.json().catch(() => null);
    if (!response.ok) throw new Error(data?.message || `El servidor de Gemini devolvió HTTP ${response.status}. Comprueba que gemini-gateway esté desplegado y configurado.`);
    if (!data?.model || (input.operation === "embed" ? !Array.isArray(data.vector) : !data.text)) throw new Error("El servidor de Gemini respondió sin contenido válido.");
    onProgress?.(`Respuesta recibida de ${data.model}. Validando el contenido…`);
    return data;
  } catch (error) {
    if (controller.signal.aborted) throw new Error("El servidor no respondió dentro del tiempo de espera. Tu documento anterior se conserva.");
    if (error instanceof TypeError) throw new Error("No se pudo conectar con el servidor de Gemini. Comprueba la conexión y vuelve a intentarlo.");
    throw error;
  } finally { clearTimeout(timeout); clearTimeout(slow); }
}

export async function requestGeminiJson(system: string, parts: GeminiPart[], schema?: Record<string, unknown>) {
  const result = await requestGemini({ system, parts, schema });
  try { return JSON.parse(result.text!.replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "")); }
  catch { throw new Error("Gemini devolvió una respuesta que no se pudo interpretar. Intenta nuevamente."); }
}
