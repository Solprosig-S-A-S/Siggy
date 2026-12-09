import { readFileSync, existsSync, mkdtempSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve, basename, sep } from "node:path";
import { spawnSync } from "node:child_process";

// Credentials stay in the environment or the temporary CLI env file, never command arguments.
const env = { ...process.env };
for (const path of [".env", ".env.local"]) if (existsSync(path)) {
  for (const line of readFileSync(path, "utf8").split(/\r?\n/)) {
    const match = line.match(/^([A-Z_][A-Z_0-9]*)\s*=\s*(.*)$/);
    if (match && !process.env[match[1]]) env[match[1]] = match[2].trim().replace(/^(['"])(.*)\1$/, "$2");
  }
}
const ref = env.SUPABASE_PROJECT_REF || (() => { try { return new URL(env.VITE_SUPABASE_URL).hostname.split(".")[0]; } catch { return ""; } })();
const required = ["SUPABASE_ACCESS_TOKEN", "SUPABASE_DB_PASSWORD", "GEMINI_API_KEY", "APP_SITE_URL"];
const missing = required.filter(name => !env[name]);
if (missing.length || !/^[a-z]{20}$/.test(ref)) {
  console.error(`Despliegue pendiente. Configura en el entorno privado: ${[...missing, ...(/^[a-z]{20}$/.test(ref) ? [] : ["SUPABASE_PROJECT_REF"])].join(", ")}. No se realizó ningún cambio remoto.`);
  process.exit(1);
}
if (!/^https:\/\/[^/]+\/?$/.test(env.APP_SITE_URL)) {
  console.error("APP_SITE_URL debe contener únicamente el dominio HTTPS de la aplicación. No se realizó ningún cambio remoto.");
  process.exit(1);
}
if (Boolean(env.RESEND_API_KEY) !== Boolean(env.RESEND_FROM)) {
  console.error("Configura juntos RESEND_API_KEY y RESEND_FROM, o deja ambos vacíos. El correo comercial es opcional para desplegar el login.");
  process.exit(1);
}
if (process.argv.includes("--check")) {
  console.log("Configuración local completa. No se hicieron llamadas ni cambios remotos. Falta comprobar permisos de Supabase, migraciones y Auth en el servidor.");
  process.exit(0);
}
function run(args) {
  let command = "npx", parameters = ["--yes", "supabase", ...args];
  let options = { env, stdio: "inherit", windowsHide: true };
  if (process.platform === "win32") {
    if (parameters.some(arg => /[&|<>%!\r\n"]/.test(arg))) throw new Error("Argumento de despliegue no válido.");
    command = env.ComSpec || "cmd.exe";
    const quoted = `npx ${parameters.map(arg => /\s/.test(arg) ? `"${arg}"` : arg).join(" ")}`;
    parameters = ["/d", "/s", "/c", `"${quoted}"`];
    options = { ...options, windowsVerbatimArguments: true };
  }
  const result = spawnSync(command, parameters, options);
  if (result.error || result.status !== 0) throw new Error("La CLI de Supabase detuvo el despliegue. Corrige el error mostrado antes de reintentar; no se repara el historial automáticamente.");
}
let directory;
try {
  run(["link", "--project-ref", ref]);
  run(["db", "push", "--remote", "--dry-run"]);
  run(["db", "push", "--remote", "--yes"]);
  directory = mkdtempSync(join(tmpdir(), "siggy-deploy-"));
  const secretFile = join(directory, "functions.env");
  writeFileSync(secretFile, ["GEMINI_API_KEY", "APP_SITE_URL", "RESEND_API_KEY", "RESEND_FROM", "LOGISTICS_CONTACT_EMAIL", "OSRM_ROUTING_URL", "BILLING_DROPBOX_APP_KEY", "BILLING_DROPBOX_APP_SECRET", "BILLING_DROPBOX_REFRESH_TOKEN", "BILLING_DROPBOX_FOLDER", "BILLING_ARCHIVE_WORKER_KEY", "BILLING_SCAN_WORKER_KEY", "DROPBOX_BACKUP_WORKER_KEY", "DROPBOX_BACKUP_FOLDER", "TEAMS_TENANT_ID", "TEAMS_CLIENT_ID", "TEAMS_CLIENT_SECRET", "TEAMS_ORGANIZER_ID"].filter(name => env[name]).map(name => `${name}=${JSON.stringify(env[name])}`).join("\n"), { mode: 0o600 });
  run(["secrets", "set", "--yes", "--project-ref", ref, "--env-file", secretFile]);
  run(["functions", "deploy", "--yes", "--project-ref", ref]);
  console.log("Migraciones, secretos privados y funciones desplegados. Usa Conexiones → Comprobar conexiones para consultar el estado de los servicios.");
  console.log("Activa el primer administrador con supabase/bootstrap-first-admin.sql. En Supabase Auth configura Site URL, redirecciones de invitación/recuperación y el correo SMTP según docs/access-control.md.");
} catch (error) { console.error(error.message); process.exitCode = 1; }
finally {
  if (directory && resolve(directory).startsWith(resolve(tmpdir()) + sep) && basename(directory).startsWith("siggy-deploy-")) rmSync(directory, { recursive: true, force: true });
}
