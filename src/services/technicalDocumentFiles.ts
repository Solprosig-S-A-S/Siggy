import { captureAccountGuard } from "../lib/accountStorage";
import { storeAndUploadFile } from "./fileUploadService";
import { buildOfficialDocumentPayload } from "./technicalExportService";
import type { TechnicalDocument, TechnicalWorkspace } from "./technicalWorkflowService";

export function isGeneratedTechnicalAttachment(file: { name: string; url: string }): boolean {
  return file.url.startsWith("/_siggy/files/official/") || /^GPS-FOR-\d{3}_SIGGY_/.test(file.name);
}

/** Materialize generated forms using the same private, versioned storage as uploaded evidence. */
export async function materializeTechnicalDocument(data: TechnicalWorkspace, doc: TechnicalDocument, localOnly: boolean): Promise<TechnicalDocument> {
  if (doc.type === "arl_attachment" && doc.arlFormat) return doc;
  if (!doc.attachments.some(isGeneratedTechnicalAttachment) && !doc.recordData && !doc.recordRows) return doc;
  const guard = captureAccountGuard();
  const payload = buildOfficialDocumentPayload(data, doc, "docx");
  const name = `${payload.fileName.slice(0, 11)}_SIGGY_${doc.id}_v${doc.version}.docx`;
  const bytes = typeof payload.bytes === "string" ? payload.bytes : new Uint8Array(payload.bytes).buffer;
  const saved = await storeAndUploadFile("auditoria-operaciones", `technical/${data.core.id}/${crypto.randomUUID()}-${name}`, new File([bytes], name, { type: payload.mimeType }), localOnly);
  guard();
  return { ...doc, attachments: [
    ...doc.attachments.filter((file) => !isGeneratedTechnicalAttachment(file)),
    { name, url: saved.url },
  ] };
}
