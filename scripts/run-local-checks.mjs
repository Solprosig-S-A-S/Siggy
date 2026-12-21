import { spawnSync } from "node:child_process";
import { createRequire } from "node:module";
import { mkdirSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { join } from "node:path";

const root = fileURLToPath(new URL("../", import.meta.url));
const require = createRequire(import.meta.url);
const startedAt = new Date().toISOString();
const results = [];
const reportDirectory = join(root, "tmp", "verification");

function saveReport() {
  mkdirSync(reportDirectory, { recursive: true });
  writeFileSync(join(reportDirectory, "local-checks.json"), JSON.stringify({
    startedAt,
    finishedAt: new Date().toISOString(),
    scope: "Código y contratos aislados. No acredita navegador, despliegue, correo ni Flutter real.",
    passed: results.length > 0 && results.every(result => result.status === "passed"),
    results,
  }, null, 2) + "\n");
}

// Security, calendar transport and SQL checks share this isolated runtime.
// Fail explicitly instead of skipping their assertions in a fresh checkout.
try {
  require.resolve("../tmp/technical-db-runtime/node_modules/@electric-sql/pglite");
} catch {
  console.error("Falta el motor PostgreSQL aislado. Instálalo antes de ejecutar npm test:");
  console.error("npm install --prefix tmp/technical-db-runtime --no-save --ignore-scripts @electric-sql/pglite@0.5.16");
  results.push({ name: "Preparación de PostgreSQL aislado", status: "failed" });
  saveReport();
  process.exit(1);
}

const checks = [
  ["TypeScript web", process.execPath, ["node_modules/typescript/bin/tsc", "--noEmit"]],
  ["TypeScript funciones", process.execPath, ["node_modules/typescript/bin/tsc", "--project", "supabase/functions/tsconfig.json", "--noEmit"]],
  ["Secretos en fuentes", "python", ["scripts/check-source-secrets.py"]],
  ["Modelos y respaldo Gemini", process.execPath, ["scripts/check-gemini-gateway.mjs"]],
  ["Propuestas", process.execPath, ["scripts/check-proposal-flow.cjs"]],
  ["Biblioteca de experiencias", process.execPath, ["scripts/check-experience-library.mjs"]],
  ["Revisión compartida de propuestas", process.execPath, ["scripts/check-proposal-review.cjs"]],
  ["Calendario", process.execPath, ["scripts/check-calendar-data.cjs"]],
  ["Centro de trabajo", process.execPath, ["scripts/check-work-center.cjs"]],
  ["Línea técnica y exportaciones", process.execPath, ["scripts/check-technical-workflow.cjs"]],
  ["Lectura y escritura de Excel", process.execPath, ["scripts/check-technical-excel.cjs"]],
  ["Cuentas de cobro", process.execPath, ["scripts/check-cuentas-cobro-logic.cjs"]],
  ["Imágenes y PDF", process.execPath, ["scripts/check-document-images.cjs"]],
  ["Seguridad HTTP y SQL", process.execPath, ["scripts/check-security.cjs"]],
  ["Conexión de calendario aislada", process.execPath, ["scripts/check-calendar-connection.cjs"]],
  ["Cola de copias Dropbox", process.execPath, ["scripts/check-dropbox-storage-backup.cjs"]],
  ["Envío de copias Dropbox", process.execPath, ["scripts/check-dropbox-worker.cjs"]],
  ["Contratos SQL técnicos y de facilitadores", process.execPath, ["scripts/check-technical-db.cjs"]],
  ["Clientes y recursos de servicios", process.execPath, ["scripts/check-service-planning.cjs"]],
  ["Privacidad de facilitadores y evaluación", process.execPath, ["scripts/check-facilitator-profiles-db.cjs"]],
];

for (const [name, executable, args] of checks) {
  console.log(`\n>>> ${name}`);
  const start = Date.now();
  const result = spawnSync(executable, args, {
    cwd: root, stdio: "inherit", windowsHide: true,
  });
  const status = !result.error && result.status === 0 ? "passed" : "failed";
  results.push({ name, status, exitCode: result.status, signal: result.signal,
    durationMs: Date.now() - start, ...(result.error ? { errorCode: result.error.code } : {}) });
  if (result.error) console.error(`No se pudo iniciar ${name}: ${result.error.code || "error de ejecución"}.`);
  saveReport();
}

console.log("\nResultados locales:");
for (const result of results) console.log(`${result.status === "passed" ? "OK" : "ERROR"} — ${result.name}`);
console.log("Informe: tmp/verification/local-checks.json");
console.log("Siguiente comprobación independiente: npm run build.");
console.log("Pendiente: recorrido de pantallas y servicios reales según docs/plan-pruebas-siggy.md.");
process.exitCode = results.every(result => result.status === "passed") ? 0 : 1;
