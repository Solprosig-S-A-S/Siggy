import { createReadStream, existsSync, readFileSync, statSync } from "node:fs";
import { extname, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { createClient } from "@supabase/supabase-js";
import react from "@vitejs/plugin-react";
import { verifyGatewaySession } from "../../supabase/functions/_shared/gatewaySession.ts";

const qa = new URL("../../tmp/siggy-qa/", import.meta.url);
const localApi = "http://127.0.0.1:56321";
const site = "https://localhost:5188";
const config = JSON.parse(readFileSync(new URL("keys.json", qa), "utf8"));
const anonKey = config.ANON_KEY;
const service = config.SERVICE_ROLE_KEY;
if (!anonKey || !service) throw new Error("Supabase QA no entregó claves locales.");
const client = createClient(localApi, service, { auth: { persistSession: false, autoRefreshToken: false } });
const fixture = {
  titulo_intervencion: "PRUEBA · Pausas activas y autocuidado",
  objetivo_general: "Practicar pausas activas seguras y reconocer cuándo incorporarlas.",
  objetivos_especificos: ["Identificar señales de fatiga", "Ensayar una pausa guiada"],
  metodologia_vivencial: "Caso ficticio. El grupo reconoce señales de fatiga y practica movimientos suaves guiados.",
  impacto_esperado: "Cada participante identifica una pausa que puede incorporar en su jornada.",
  materiales_sugeridos: [],
  fases_cronograma: [
    { minuto_inicio: 0, minuto_fin: 15, fase: "Apertura", objetivo_momento: "Reconocer señales de fatiga", descripcion_vivencial: "Preguntas de apertura y conversación." },
    { minuto_inicio: 15, minuto_fin: 60, fase: "Práctica y cierre", objetivo_momento: "Ensayar una pausa guiada", descripcion_vivencial: "Práctica guiada y cierre participativo." }
  ]
};
const escape = value => String(value ?? "").replace(/[&<>"']/g, char => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]);
const json = (response, status, value) => {
  response.writeHead(status, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" });
  response.end(JSON.stringify(value));
};

export default {
  envDir: false,
  define: {
    "import.meta.env.VITE_SUPABASE_URL": JSON.stringify(site),
    "import.meta.env.VITE_SUPABASE_ANON_KEY": JSON.stringify(anonKey)
  },
  plugins: [react(), {
    name: "siggy-qa",
    transformIndexHtml(html) {
      return html.replace(/<title>[^<]+<\/title>/, "<title>SIGGY QA · Pruebas locales</title>");
    },
    configureServer(server) {
      server.middlewares.use((request, response, next) => {
        const origin = request.headers.origin;
        if (origin && origin !== site) return json(response, 403, { message: "Origen fuera del entorno de pruebas." });
        next();
      });
      const flutter = fileURLToPath(new URL("flutter", qa));
      const types = {
        ".html": "text/html", ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css",
        ".json": "application/json", ".wasm": "application/wasm", ".png": "image/png",
        ".svg": "image/svg+xml", ".ttf": "font/ttf", ".otf": "font/otf"
      };
      server.middlewares.use("/flutter", (request, response) => {
        let pathname;
        try { pathname = decodeURIComponent(new URL(request.url, site).pathname); }
        catch { return json(response, 400, {}); }
        const file = resolve(flutter, "." + (pathname === "/" ? "/index.html" : pathname));
        if (!file.startsWith(flutter + sep) || !existsSync(file) || !statSync(file).isFile()) {
          return json(response, 404, { message: "Archivo no disponible en Flutter Web QA." });
        }
        response.writeHead(200, { "Content-Type": types[extname(file)] ?? "application/octet-stream", "Cache-Control": "no-store" });
        createReadStream(file).pipe(response);
      });
      server.middlewares.use("/api/gemini", async (request, response) => {
        try {
          await verifyGatewaySession(String(request.headers["x-siggy-session"] ?? ""), localApi, anonKey);
          if (request.method === "GET") return json(response, 200, { geminiConfigured: true, mailConfigured: true });
          if (request.method !== "POST") return json(response, 405, { message: "Método no permitido." });
          let body = "";
          for await (const chunk of request) {
            body += chunk.toString();
            if (body.length > 16 * 1024 * 1024) return json(response, 413, { message: "Archivo demasiado grande." });
          }
          const input = JSON.parse(body);
          if (input.operation === "embed") return json(response, 200, { model: "simulado-qa", vector: Array.from({ length: 768 }, (_, index) => index === 0 ? 1 : 0) });
          if (input.operation === "budget-market") return json(response, 200, { model: "simulado-qa", text: "[]" });
          return json(response, 200, { model: "simulado-qa", text: JSON.stringify(fixture) });
        } catch (error) {
          return json(response, error.status ?? 400, { message: error.message });
        }
      });
      server.middlewares.use("/qa/buzon", async (request, response) => {
        const authority = request.headers[":authority"] ?? request.headers.host;
        if (request.method !== "GET" || authority !== "localhost:5188") return json(response, 404, {});
        const bucket = client.storage.from("siggy-qa-mail");
        const { data, error } = await bucket.list("", { limit: 100, sortBy: { column: "updated_at", order: "desc" } });
        if (error) return json(response, 502, { message: error.message });
        const messages = await Promise.all(data.map(async entry => {
          const { data: content } = await bucket.download(entry.name);
          if (!content) return "";
          const message = JSON.parse(await content.text());
          const links = Array.from(String(message.html).matchAll(/href="(https:\/\/localhost:5188\/[^"]+)"/g),
            match => `<li><a href="${escape(match[1].replaceAll("&amp;", "&"))}">Abrir enlace de prueba</a></li>`).join("");
          return `<li><h2>${escape(message.subject)}</h2><p>${escape(message.to.join(", "))} · ${escape(message.time)}</p><ul>${links}</ul></li>`;
        }));
        response.writeHead(200, { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" });
        response.end(`<!doctype html><html lang="es"><meta charset="utf-8"><title>Buzón SIGGY QA</title><h1>Buzón de prueba SIGGY</h1><p>Mensajes interceptados localmente.</p><ol>${messages.join("")}</ol></html>`);
      });
    }
  }],
  server: {
    host: "127.0.0.1", port: 5188, strictPort: true,
    cors: false,
    fs: { deny: ["**/.env", "**/.env.*", "**/.git/**", "**/*.{crt,pem,key}", "**/tmp/**"] },
    https: { key: readFileSync(new URL("localhost.key", qa)), cert: readFileSync(new URL("localhost.crt", qa)) },
    watch: { ignored: ["**/tmp/**"] },
    proxy: Object.fromEntries(["/auth/v1", "/rest/v1", "/storage/v1", "/functions/v1", "/realtime/v1"].map(path => [
      path, { target: localApi, ws: path === "/realtime/v1" }
    ]))
  }
};
