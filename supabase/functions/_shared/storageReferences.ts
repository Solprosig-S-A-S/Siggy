const BUCKETS = new Set(["auditoria-operaciones", "dinamicas-galeria", "documentos-firmados", "propuestas-pdf"]);

export function parseStorageReference(value: string, projectUrl?: string): { bucket: string; path: string } {
  let bucket: string, path: string;
  if (value.startsWith("storage://")) {
    const match = value.match(/^storage:\/\/([^/]+)\/(.+)$/s);
    if (!match) throw new Error("La referencia del archivo no es válida.");
    [, bucket, path] = match;
  } else {
    let url: URL;
    try { url = new URL(value); } catch { throw new Error("Selecciona un archivo subido a la aplicación."); }
    if (!projectUrl || url.origin !== new URL(projectUrl).origin) throw new Error("El archivo debe pertenecer al almacenamiento de esta aplicación.");
    const match = url.pathname.match(/^\/storage\/v1\/object\/(?:sign|public|authenticated)\/([^/]+)\/(.+)$/);
    if (!match) throw new Error("El archivo no tiene una referencia de almacenamiento válida.");
    bucket = match[1]; path = decodeURIComponent(match[2]);
  }
  if (!BUCKETS.has(bucket) || !path || path.startsWith("/") || path.split("/").some(part => !part || part === "." || part === "..") || /[\x00-\x1f\x7f]/.test(path)) throw new Error("La ruta del archivo no es válida.");
  return { bucket, path };
}

export function toStorageReference(value: string, projectUrl: string): string {
  const { bucket, path } = parseStorageReference(value, projectUrl);
  return `storage://${bucket}/${path}`;
}
