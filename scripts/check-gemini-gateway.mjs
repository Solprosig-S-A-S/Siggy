import { build } from "esbuild";
import assert from "node:assert/strict";

const { outputFiles } = await build({
  entryPoints: ["supabase/functions/_shared/geminiGateway.ts"],
  bundle: true, write: false, format: "esm", platform: "node",
});
const { executeGemini } = await import("data:text/javascript;base64," + Buffer.from(outputFiles[0].contents).toString("base64"));
const requests = [];
const statuses = [];
const input = { parts: [{ text: "Prueba" }] };
const original = globalThis.fetch;
globalThis.fetch = async (url, init) => {
  requests.push({url, body:JSON.parse(init.body)});
  const status = statuses.shift();
  assert.ok(status, "Solicitud inesperada");
  return Response.json(status === 200
    ? { candidates: [{content: {parts:[{text:'{"ok":true}'}]}}] }
    : { error: { message: "Fallo simulado" } }, {status});
};
try {
  statuses.push(200);
  const first = await executeGemini(input, "test");
  assert.equal(first.model, "gemini-3.5-flash-lite");
  assert.match(requests[0].url, /gemini-3\.5-flash-lite:generateContent$/);
  statuses.push(404,200);
  const fallback = await executeGemini(input, "test", undefined, "support-scan");
  assert.equal(fallback.model, "gemini-3.8-flash");
  assert.equal(requests[1].body.generationConfig.thinkingConfig.thinkingLevel, "minimal");
  for (const [codes, expected] of [[[429,404],429], [[503,404],503], [[404,404],404], [[403],403]]) {
    statuses.push(...codes);
    await assert.rejects(executeGemini(input,"test"), error=>error.status===expected);
    assert.equal(statuses.length,0);
  }
  assert.ok(!requests.some(({url})=>url.includes("gemini-2.")));
  console.log("OK · Gemini, revisión de soportes, respaldo y errores de cuota, acceso y disponibilidad.");
} finally {
  globalThis.fetch = original;
}
