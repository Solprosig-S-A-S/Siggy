import { accessSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";

// The calendar CSP only permits scripts from this origin, including CanvasKit.
export function useLocalCanvasKit(directory) {
  for (const variant of ["", "chromium/"]) {
    for (const ext of ["js", "wasm"]) {
      accessSync(resolve(directory, "canvaskit", variant, "canvaskit." + ext));
    }
  }
  const path = resolve(directory, "flutter_bootstrap.js");
  const source = readFileSync(path, "utf8");
  const start = "_flutter.loader.load({";
  const config = 'config:{canvasKitBaseUrl:"/calendario/canvaskit/"},';
  if (source.includes(start + config)) return;
  if (source.split(start).length !== 2 || /\bconfig\s*:/.test(source.split(start)[1])) {
    throw new Error("Revisa cómo se carga CanvasKit en el nuevo arranque de Flutter.");
  }
  writeFileSync(path, source.replace(start, start + config));
}
