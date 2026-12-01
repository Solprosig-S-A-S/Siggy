import type { DocumentImage } from "../types/proposal";

export async function prepareCatalogDocumentImage(source: string, name: string): Promise<DocumentImage> {
  const url = new URL(source);
  if (url.protocol !== "https:" || url.username || url.password) throw new Error("La foto del catálogo requiere una URL HTTPS válida.");
  const response = await fetch(url, { credentials: "omit", referrerPolicy: "no-referrer", signal: AbortSignal.timeout(10_000) });
  if (!response.ok) throw new Error("No se pudo abrir la foto del catálogo.");
  const blob = await response.blob();
  return prepareDocumentImage(new File([blob], name, { type: blob.type }));
}

export async function prepareDocumentImage(file: File): Promise<DocumentImage> {
  if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) throw new Error("Selecciona una imagen JPG, PNG o WebP.");
  if (file.size > 10 * 1024 * 1024) throw new Error("La imagen debe pesar menos de 10 MB.");
  const url = URL.createObjectURL(file);
  try {
    const image = await new Promise<HTMLImageElement>((resolve, reject) => {
      const img = new Image(); img.onload = () => resolve(img); img.onerror = () => reject(new Error("No se pudo leer la imagen.")); img.src = url;
    });
    const scale = Math.min(1, 1400 / Math.max(image.naturalWidth, image.naturalHeight));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(image.naturalWidth * scale)); canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("El navegador no pudo preparar la imagen.");
    ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, canvas.width, canvas.height); ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
    return { id: crypto.randomUUID(), name: file.name, src: canvas.toDataURL("image/jpeg", .88), pixelWidth: canvas.width, pixelHeight: canvas.height,
      anchor: "appendix", x: 0, y: .025, width: Math.min(.35, 580 / 540 * canvas.width / canvas.height) };
  } finally { URL.revokeObjectURL(url); }
}
