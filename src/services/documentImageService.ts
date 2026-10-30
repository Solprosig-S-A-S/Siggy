import { DocumentImage, DocumentImageAnchor } from "../types/proposal";

export interface ImageCanvasMetrics {
  width: number;
  height: number;
  anchors: Partial<Record<DocumentImageAnchor, number>>;
}

export function maxDocumentImageWidth(image: Pick<DocumentImage, "pixelWidth" | "pixelHeight">) {
  return Math.min(1, 580 / 540 * image.pixelWidth / image.pixelHeight);
}

export function imageCanvasBox(image: DocumentImage, canvas: ImageCanvasMetrics) {
  const width = image.width * canvas.width;
  return { left: image.x * canvas.width, top: (canvas.anchors[image.anchor] ?? 0) + image.y * canvas.width,
    width, height: width * image.pixelHeight / image.pixelWidth };
}

export function positionDocumentImage(image: DocumentImage, left: number, top: number, width: number, canvas: ImageCanvasMetrics): DocumentImage {
  const maxWidth = maxDocumentImageWidth(image);
  const nextWidth = Math.max(Math.min(.06, maxWidth), Math.min(maxWidth, width / canvas.width));
  const height = nextWidth * canvas.width * image.pixelHeight / image.pixelWidth;
  const nextTop = Math.max(0, Math.min(Math.max(0, canvas.height - height), top));
  const anchors = Object.entries(canvas.anchors).sort((a, b) => b[1] - a[1]);
  const anchor = (anchors.find(([, y]) => y <= nextTop)?.[0] ?? "header") as DocumentImageAnchor;
  return { ...image, anchor, x: Math.max(0, Math.min(1 - nextWidth, left / canvas.width)),
    y: (nextTop - (canvas.anchors[anchor] ?? 0)) / canvas.width, width: nextWidth };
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
