import http from "node:http";
import { randomBytes, timingSafeEqual } from "node:crypto";
import { existsSync, readFileSync, mkdirSync, writeFileSync, statSync, createReadStream } from "node:fs";
import { resolve, relative, extname, sep } from "node:path";
import { loadEnv } from "vite";
import ts from "typescript";

const root = resolve("dist-review");
if (!existsSync(resolve(root, "index.html"))) throw new Error("Genera primero la vista con npm run build:review.");
const env = { ...loadEnv("review", process.cwd(), ""), ...process.env };
const port = Number(env.REVIEW_PORT || 4173);
if (!Number.isInteger(port) || port < 1024 || port > 65535) throw new Error("REVIEW_PORT debe estar entre 1024 y 65535.");
const username = env.REVIEW_USERNAME || "revision";
const password = env.REVIEW_PASSWORD || randomBytes(18).toString("base64url");
if (username.includes(":") || /[\r\n]/.test(username + password) || password.length < 16) throw new Error("Usa una contraseña de revisión de al menos 16 caracteres y un usuario sin dos puntos.");
const expectedAuthorization = Buffer.from(`Basic ${Buffer.from(`${username}:${password}`).toString("base64")}`);
const source = readFileSync("supabase/functions/_shared/geminiGateway.ts", "utf8");
const compiled = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext } }).outputText;
const { executeGemini, GeminiGatewayError } = await import(`data:text/javascript;base64,${Buffer.from(compiled).toString("base64")}`);
const sessionSource = ts.transpileModule(readFileSync("supabase/functions/_shared/gatewaySession.ts", "utf8"), { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext } }).outputText;
const { verifyGatewaySession, GatewaySessionError } = await import(`data:text/javascript;base64,${Buffer.from(sessionSource).toString("base64")}`);
const mime = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".json": "application/json", ".svg": "image/svg+xml", ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".webp": "image/webp", ".ico": "image/x-icon", ".woff": "font/woff", ".woff2": "font/woff2", ".txt": "text/plain; charset=utf-8", ".webmanifest": "application/manifest+json" };
let activeGenerations = 0;
const server = http.createServer(async (req, res) => {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("X-Frame-Options", "DENY");
  const supplied = Buffer.from(req.headers.authorization || "");
  if (supplied.length !== expectedAuthorization.length || !timingSafeEqual(supplied, expectedAuthorization)) {
    res.writeHead(401, { "WWW-Authenticate": 'Basic realm="Revision SIGGY", charset="UTF-8"', "Content-Type": "text/plain; charset=utf-8" });
    res.end("Introduce el usuario y la contraseña de revisión."); return;
  }
  let pathname;
  try { pathname = decodeURIComponent(new URL(req.url || "/", "http://localhost").pathname); }
  catch { res.writeHead(400); res.end("Ruta no válida."); return; }
  if (pathname === "/api/gemini") {
    res.setHeader("Content-Type", "application/json; charset=utf-8");
    try { await verifyGatewaySession(String(req.headers["x-siggy-session"] || ""), env.VITE_SUPABASE_URL || "", env.VITE_SUPABASE_ANON_KEY || ""); }
    catch (error) { res.statusCode = error instanceof GatewaySessionError ? error.status : 503; res.end(JSON.stringify({ message: error.message })); return; }
    if (req.method === "GET") { res.end(JSON.stringify({ geminiConfigured: !!env.GEMINI_API_KEY, mailConfigured: !!(env.RESEND_API_KEY && env.RESEND_FROM) })); return; }
    if (req.method !== "POST") { res.writeHead(405); res.end(JSON.stringify({ message: "Método no permitido." })); return; }
    if (activeGenerations >= 2) { res.writeHead(429); res.end(JSON.stringify({ message: "Ya hay dos solicitudes de IA en curso. Espera a que terminen." })); return; }
    if (req.headers.origin) {
      let originHost;
      try { originHost = new URL(req.headers.origin).host; } catch { /* Reject malformed origins. */ }
      const forwardedHost = String(req.headers["x-forwarded-host"] || "").split(",")[0].trim();
      if (![req.headers.host, forwardedHost].includes(originHost)) { res.writeHead(403); res.end(JSON.stringify({ message: "Origen de solicitud no permitido." })); return; }
    }
    const controller = new AbortController();
    res.on("close", () => { if (!res.writableEnded) controller.abort(); });
    activeGenerations++;
    try {
      let length = 0; const chunks = [];
      for await (const chunk of req) { length += chunk.length; if (length > 16 * 1024 * 1024) throw new GeminiGatewayError("El archivo es demasiado grande. Máximo 10 MB.", 413); chunks.push(chunk); }
      res.end(JSON.stringify(await executeGemini(JSON.parse(Buffer.concat(chunks).toString("utf8")), env.GEMINI_API_KEY || "", controller.signal)));
    } catch (error) { res.statusCode = error instanceof GeminiGatewayError ? error.status : 400; res.end(JSON.stringify({ message: error instanceof Error ? error.message : "No se pudo completar la solicitud." })); }
    finally { activeGenerations--; }
    return;
  }
  if (!["GET", "HEAD"].includes(req.method || "")) { res.writeHead(405); res.end(); return; }
  if (pathname.split(/[\\/]/).some(part => part.startsWith("."))) { res.writeHead(404); res.end(); return; }
  let file = resolve(root, `.${pathname === "/" ? "/index.html" : pathname}`);
  const rel = relative(root, file);
  if (rel.startsWith(`..${sep}`) || rel === ".." || resolve(file) === root) { res.writeHead(404); res.end(); return; }
  if (!existsSync(file) || !statSync(file).isFile()) {
    if (!extname(pathname) && req.headers.accept?.includes("text/html")) file = resolve(root, "index.html");
    else { res.writeHead(404); res.end(); return; }
  }
  const contentType = mime[extname(file).toLowerCase()];
  if (!contentType) { res.writeHead(404); res.end(); return; }
  res.setHeader("Content-Type", contentType);
  if (req.method === "HEAD") { res.end(); return; }
  const stream = createReadStream(file); stream.on("error", () => res.destroy()); stream.pipe(res);
});
server.on("error", error => { console.error(error.code === "EADDRINUSE" ? `El puerto ${port} ya está en uso. Cierra la revisión anterior o configura REVIEW_PORT.` : "No se pudo iniciar el servidor de revisión."); process.exitCode = 1; });
server.listen(port, "127.0.0.1", () => {
  mkdirSync("tmp", { recursive: true });
  writeFileSync("tmp/review-access.txt", `URL local: http://127.0.0.1:${port}\nUsuario: ${username}\nContraseña: ${password}\n\nComparte estos datos solo con la persona que revisa la web. Cambian al reiniciar, salvo que configures REVIEW_USERNAME y REVIEW_PASSWORD.\n`, { mode: 0o600 });
  console.log(`Vista de revisión: http://127.0.0.1:${port}\nAcceso protegido guardado en tmp/review-access.txt\nPara crear el enlace, abre otra terminal y ejecuta: ngrok http ${port}\nMantén esta terminal y la de ngrok abiertas. Ctrl+C cierra la revisión.`);
});
process.on("SIGINT", () => { server.close(); process.exit(0); });
process.on("SIGTERM", () => { server.close(); process.exit(0); });
