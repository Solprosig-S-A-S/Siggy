import { z } from "zod";
import type { StructuredProposalDraft } from "../types/proposal";
import { normalizeDocumentLayout } from "../../supabase/functions/_shared/documentLayout.ts";
const text = z.string().max(100000);
const phase = z.object({ minuto_inicio:z.number().finite(),minuto_fin:z.number().finite(),fase:text,objetivo_momento:text.default(""),descripcion_vivencial:text });
export const documentImageSchema = z.object({ id:z.string().min(1).max(100),name:z.string().max(512),src:z.string().startsWith("data:image/jpeg;base64,"),pixelWidth:z.number().positive().finite(),pixelHeight:z.number().positive().finite(),anchor:z.enum(["header","objective","methodology","timeline","logistics","compliance","appendix"]),x:z.number().finite(),y:z.number().finite(),width:z.number().positive().finite() });
export const proposalDocumentSchema = z.object({
  title:text,objective:text,specificObjectives:z.array(text).max(200),methodology:text,expectedImpact:text,legalReference:text,requirements:z.array(text).max(200),phases:z.array(phase).max(200),images:z.array(documentImageSchema).max(40).default([]),layout:z.unknown().transform(normalizeDocumentLayout),
});
export function parseProposalDocument(value: unknown): StructuredProposalDraft {
  const parsed=proposalDocumentSchema.safeParse(value);
  if(!parsed.success) throw new Error("La versión no tiene un formato válido. Tu documento actual se conserva.");
  return parsed.data;
}
export function proposalFingerprint(value: StructuredProposalDraft): string {
  return JSON.stringify(value,(key,field:unknown)=>key==="src" && typeof field==="string" ? `${field.length}:${field.slice(0,40)}:${field.slice(-40)}` : field);
}
