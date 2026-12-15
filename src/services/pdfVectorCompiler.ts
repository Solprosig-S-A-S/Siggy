// Shared compiler ensures the downloaded and server-generated documents use the same layout.
export * from "../../supabase/functions/_shared/pdfCompiler.ts";

export function downloadOrOpenBinaryPdf(
  pdfBytes: Uint8Array,
  fileName: string,
  mode: "DOWNLOAD" | "OPEN_TAB" = "DOWNLOAD",
  target?: Window,
): string {
  const safeArrayBuffer = pdfBytes.buffer.slice(
    pdfBytes.byteOffset,
    pdfBytes.byteOffset + pdfBytes.byteLength,
  ) as ArrayBuffer;
  const blob = new Blob([safeArrayBuffer], { type: "application/pdf" });
  const blobUrl = URL.createObjectURL(blob);

  if (mode === "DOWNLOAD") {
    const a = document.createElement("a");
    a.href = blobUrl;
    a.download = fileName.endsWith(".pdf") ? fileName : `${fileName}.pdf`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  } else if (target) {
    target.location.replace(blobUrl);
  } else {
    window.open(blobUrl, "_blank", "noopener,noreferrer");
  }

  return blobUrl;
}
