import { cpSync, readFileSync } from "node:fs";
import { useLocalCanvasKit } from "./calendar-bootstrap.mjs";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { resolve } from "node:path";
import { loadEnv } from "vite";

const root = fileURLToPath(new URL("../", import.meta.url));
const env = { ...loadEnv("production", root, ""), ...process.env };
const missing = ["VITE_SUPABASE_URL", "VITE_SUPABASE_ANON_KEY"].filter(key => !env[key]);
if (missing.length) {
  console.error(`Publicación detenida: faltan ${missing.join(", ")}. Configura los valores públicos del mismo proyecto Supabase que usa SIGGY. No se publicó ningún cambio.`);
  process.exit(1);
}
try {
  const url = new URL(env.VITE_SUPABASE_URL);
  if (url.protocol !== "https:" || url.username || url.password || url.pathname !== "/" || url.search || url.hash) throw new Error();
} catch {
  console.error("VITE_SUPABASE_URL debe ser el origen HTTPS del proyecto Supabase.");
  process.exit(1);
}
const key = env.VITE_SUPABASE_ANON_KEY;
let publicKey = key.startsWith("sb_publishable_");
if (!publicKey) {
  try { publicKey = JSON.parse(Buffer.from(key.split(".")[1], "base64url").toString("utf8")).role === "anon"; }
  catch { /* A malformed key must not be embedded in a public bundle. */ }
}
if (!publicKey) {
  console.error("VITE_SUPABASE_ANON_KEY debe ser una clave pública anon/publishable. Nunca publiques claves secretas o service_role.");
  process.exit(1);
}
const args = process.argv.slice(2);
if (args.some(arg => !["--check", "--dry-run"].includes(arg))) {
  console.error("Opciones admitidas: --check o --dry-run.");
  process.exit(1);
}
if (args.includes("--check")) {
  console.log("Configuración pública disponible. Esta comprobación no verifica credenciales ni modifica Cloudflare.");
  process.exit(0);
}
function run(script, parameters) {
  // Invoke installed JS entry points directly: no shell interpolation on Windows.
  const result = spawnSync(process.execPath, [resolve(root, script), ...parameters], { cwd: root, env, stdio: "inherit", windowsHide: true });
  if (result.error) throw result.error;
  if (result.status !== 0) process.exit(result.status || 1);
}
run("node_modules/typescript/bin/tsc", []);
run("node_modules/vite/bin/vite.js", ["build", "--configLoader", "runner"]);
if (readFileSync(resolve(root, "dist/_headers"), "utf8") !== readFileSync(resolve(root, "public/_headers"), "utf8")) {
  throw new Error("Las cabeceras de seguridad no se copiaron correctamente. No se publicó ningún cambio.");
}
// Keep the calendar on the same authorized origin. Only stage compiled public assets.
const calendar = resolve(root,env.SIGGY_FLUTTER_WEB || "tmp/calendar-release");
if (!readFileSync(resolve(calendar,"index.html"),"utf8").includes('<base href="/calendario/">') ||
    !readFileSync(resolve(calendar,"main.dart.js"),"utf8").includes(new URL(env.VITE_SUPABASE_URL).hostname)) {
  throw new Error("Comprueba la ruta /calendario/ y el proyecto Supabase de Flutter Web.");
}
cpSync(calendar, resolve(root, "dist/calendario"), {
  recursive: true,
  filter(path) {
    const file = path.slice(calendar.length+1).replaceAll("\\","/");
    if (!file || /^(?:assets|canvaskit|icons)(?:\/|$)/.test(file) &&
        !/(?:^|\/)\.|\.(?:symbols|map|env|pem|key)$/.test(file)) return true;
    return /^(?:index\.html|favicon\.png|(?:manifest|version)\.json|main\.dart\.js|flutter(?:_bootstrap|_service_worker)?\.js)$/.test(file);
  },
});
useLocalCanvasKit(resolve(root, "dist/calendario"));
run("node_modules/wrangler/bin/wrangler.js", ["deploy", ...(args.includes("--dry-run") ? ["--dry-run", "--outdir", "tmp/cloudflare-dry-run"] : [])]);
