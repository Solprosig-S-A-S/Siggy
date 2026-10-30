export interface PdfDocumentImage {
  id: string; name: string; src: string; pixelWidth: number; pixelHeight: number;
  anchor: "header" | "objective" | "methodology" | "timeline" | "logistics" | "compliance" | "appendix";
  x: number; y: number; width: number;
}
export type PdfImageAnchors = Partial<Record<PdfDocumentImage["anchor"], { page: number; top: number }>>;

export function validateDocumentImages(images: PdfDocumentImage[]): void {
  for (const image of images) {
    if (!image.src?.startsWith("data:image/jpeg;base64,") || !(image.pixelWidth > 0) || !(image.pixelHeight > 0)
      || !Number.isFinite(image.x) || !Number.isFinite(image.y) || !Number.isFinite(image.width)
      || image.width <= 0 || image.width > 1 || image.x < 0 || image.x > 1 || image.y < 0 || image.y > 100) throw new Error("Hay una imagen inválida en la propuesta. Elimínala y vuelve a agregarla.");
  }
}

export function documentImagePdfPlacement(image: PdfDocumentImage, anchors: PdfImageAnchors) {
  const anchor = anchors[image.anchor] ?? anchors.header ?? { page: 0, top: 140 };
  let width = image.width * 540, height = width * image.pixelHeight / image.pixelWidth;
  if (height > 580) { width *= 580 / height; height = 580; }
  let top = anchor.top + image.y * 540, page = anchor.page;
  while (top >= 727) { top = 138 + top - 727; page++; }
  if (top + height > 727) { page++; top = 138; }
  return { page, x: 36 + Math.max(0, Math.min(540 - width, image.x * 540)), y: 792 - top - height, width, height };
}

export function jpegHex(image: PdfDocumentImage): string {
  const raw = atob(image.src.slice("data:image/jpeg;base64,".length));
  if (raw.charCodeAt(0) !== 255 || raw.charCodeAt(1) !== 216) throw new Error("El archivo de imagen no es un JPEG válido.");
  return Array.from(raw, byte => byte.charCodeAt(0).toString(16).padStart(2, "0")).join("") + ">";
}
