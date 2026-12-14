import { copyFile, rename, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { build } from "vite";

const repo = new URL("../", import.meta.url);
const packageFolder = new URL("tmp/technical-simulation-package/", repo);
const site = new URL("sitio/", packageFolder);

await build({
  root: fileURLToPath(repo),
  configFile: fileURLToPath(new URL("./technical-simulation.vite.mjs", import.meta.url)),
  mode: "technical-simulation",
  build: { outDir: fileURLToPath(site) },
});

await rename(new URL("technical-simulation.html", site), new URL("index.html", site));
for (const name of ["solprosig-logo.svg", "local-files-sw.js"]) {
  await copyFile(new URL(`public/${name}`, repo), new URL(name, site));
}

await writeFile(new URL("Abrir simulador.cmd", packageFolder), [
  "@echo off",
  "echo Abre http://127.0.0.1:5194/ en tu navegador y deja esta ventana abierta.",
  "python -m http.server 5194 --bind 127.0.0.1 --directory \"%~dp0sitio\"",
  "pause",
  "",
].join("\r\n"));

await writeFile(new URL("LEEME.txt", packageFolder), [
  "Simulador de Línea Técnica de SIGGY",
  "",
  "En Windows con Python 3, ejecuta Abrir simulador.cmd y abre http://127.0.0.1:5194/.",
  "Mantén la ventana del servidor abierta durante la prueba. Ciérrala cuando termines.",
  "Los casos de prueba quedan en el navegador y se conservan al volver a esa dirección.",
  "",
  "Este paquete incluye Línea Técnica y sus entradas ficticias. Funciona sin el servidor web de SIGGY.",
  "Agenda y Bodega muestran vistas previas locales. Correo, revisión externa y sincronización con Supabase y Flutter pertenecen al entorno conectado.",
  "",
].join("\r\n"));

console.log(`Paquete generado en ${fileURLToPath(packageFolder)}`);
