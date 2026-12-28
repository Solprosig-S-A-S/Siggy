import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react";
import { executeGemini, GeminiGatewayError } from "./supabase/functions/_shared/geminiGateway";
import { verifyGatewaySession, GatewaySessionError } from "./supabase/functions/_shared/gatewaySession";

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, (globalThis as unknown as { process: { cwd(): string } }).process.cwd(), "");
  return {
  // Only public connection settings may enter the browser bundle.
  envPrefix: ["VITE_SUPABASE_", "VITE_EMPRESA_", "VITE_PHOTON_", "VITE_MAP_"],
  define: { __SIGGY_TECHNICAL_SIMULATION__: "false" },
  plugins: [react(), {
    name: "siggy-private-gemini",
    configureServer(server) {
      server.middlewares.use("/api/gemini", async (req, res) => {
        res.setHeader("Content-Type", "application/json; charset=utf-8");
        res.setHeader("Cache-Control", "no-store");
        if (!["GET", "POST"].includes(req.method || "")) { res.statusCode = 405; res.end(JSON.stringify({ message: "Método no permitido." })); return; }
        // Do not let another website use the local developer's credentials.
        const origin = req.headers.origin;
        if (origin && new URL(origin).host !== req.headers.host) { res.statusCode = 403; res.end(JSON.stringify({ message: "Origen no permitido." })); return; }
        const controller = new AbortController();
        res.on("close", () => { if (!res.writableEnded) controller.abort(); });
        try {
          await verifyGatewaySession(String(req.headers["x-siggy-session"] || ""), env.VITE_SUPABASE_URL || "", env.VITE_SUPABASE_ANON_KEY || "");
          if (req.method === "GET") { res.end(JSON.stringify({ geminiConfigured: !!env.GEMINI_API_KEY, mailConfigured: !!(env.RESEND_API_KEY && env.RESEND_FROM) })); return; }
          let raw = "";
          for await (const chunk of req) {
            raw += chunk.toString();
            if (raw.length > 16 * 1024 * 1024) throw new GeminiGatewayError("El archivo es demasiado grande. Máximo 10 MB.", 413);
          }
          const result = await executeGemini(JSON.parse(raw), env.GEMINI_API_KEY || "", controller.signal);
          res.end(JSON.stringify(result));
        } catch (error) {
          res.statusCode = error instanceof GeminiGatewayError || error instanceof GatewaySessionError ? error.status : 400;
          res.end(JSON.stringify({ code: error instanceof GeminiGatewayError ? error.code : undefined, message: error instanceof Error ? error.message : "No se pudo completar la solicitud." }));
        }
      });
    },
  }],
  server: {
    port: 5173,
    strictPort: true,
    host: "127.0.0.1",
    watch: {
      ignored: ["**/Linea tecnica docs/**", "**/docs/**", "**/tmp/**"],
    },
  },
  build: { rollupOptions: { output: { manualChunks(id) {
    if (id.includes("node_modules")) {
      if (id.includes("/pdfjs-dist/")) return "arl-pdf";
      if (id.includes("/xlsx/")) return "excel";
      if (id.includes("/docx/")) return "word-export";
      if (id.includes("/pptxgenjs/")) return "powerpoint-export";
      if (id.includes("/jsqr/")) return "qr-reader";
      if (id.includes("@supabase")) return "supabase";
      if (id.includes("zod")) return "validation";
      return "vendor";
    }
  } } } },
};
});

