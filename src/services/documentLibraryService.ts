import type { DocumentImage, StructuredProposalDraft } from "../types/proposal";
import type { DocumentLayout, DocumentTextStyle, DocumentVariant } from "../types/documentLayout";
import { captureAccountGuard, getAccountStorageScope } from "../lib/accountStorage";
import { readLocalRecord, readLocalRecords, writeLocalRecord, deleteLocalRecord } from "./localPersistence";
import { normalizeDocumentLayout } from "../../supabase/functions/_shared/documentLayout.ts";
import { parseProposalDocument } from "./proposalDocumentService";

interface StoredImage extends Omit<DocumentImage,"src"> { assetKey:string; }
interface StoredVersion { version:1;id:string;reference:string;createdAt:string;label:string;kind:"manual"|"automatic";fingerprint:string;draft:Omit<StructuredProposalDraft,"images">;images:StoredImage[]; }
export type DocumentVersionSummary=Pick<StoredVersion,"id"|"reference"|"createdAt"|"label"|"kind">;
export interface DocumentTemplate { version:1;id:string;name:string;variant:DocumentVariant;orientation:"portrait"|"landscape";accent?:string;blocks:Record<string,DocumentTextStyle>;createdAt:string;archivedAt?:string; }
const queues=new Map<string,Promise<unknown>>();
const prefix=(reference:string)=>`document-version:${encodeURIComponent(reference||"borrador-actual")}:`;
async function digest(text:string) { const bytes=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(text));return Array.from(new Uint8Array(bytes),byte=>byte.toString(16).padStart(2,"0")).join(""); }
function enqueue<T>(operation:()=>Promise<T>):Promise<T> {
  const scope=getAccountStorageScope(),guard=captureAccountGuard();
  const pending=(queues.get(scope)||Promise.resolve()).catch(()=>{}).then(()=>{guard();return operation();});
  queues.set(scope,pending);void pending.finally(()=>{if(queues.get(scope)===pending)queues.delete(scope);}).catch(()=>{});return pending;
}
export async function listDocumentVersions(reference:string):Promise<DocumentVersionSummary[]> {
  const guard=captureAccountGuard(),rows=await readLocalRecords<StoredVersion>(prefix(reference));guard();
  return rows.filter(row=>row.version===1).sort((a,b)=>b.createdAt.localeCompare(a.createdAt)).map(({id,reference,createdAt,label,kind})=>({id,reference,createdAt,label,kind}));
}
export async function saveDocumentVersion(reference:string,input:StructuredProposalDraft,label:string,kind:"manual"|"automatic"="manual"):Promise<DocumentVersionSummary> {
  const guard=captureAccountGuard(),draft=parseProposalDocument(input),referenceKey=reference||"borrador-actual";
  return enqueue(async()=>{
    guard(); const fingerprint=await digest(JSON.stringify(draft));guard();
    const existing=(await readLocalRecords<StoredVersion>(prefix(reference))).sort((a,b)=>b.createdAt.localeCompare(a.createdAt));guard();
    const previous=existing[0];if(kind==="automatic" && previous?.fingerprint===fingerprint)return previous;
    const images:StoredImage[]=[];
    for(const image of draft.images||[]) {
      const {src,...metadata}=image,assetKey=`document-asset:${await digest(src)}`;guard();
      if(!await readLocalRecord(assetKey)){guard();await writeLocalRecord(assetKey,{src});} guard();images.push({...metadata,assetKey});
    }
    const {images:_images,...content}=draft;
    const row:StoredVersion={version:1,id:crypto.randomUUID(),reference:referenceKey,createdAt:new Date().toISOString(),label:label.trim().slice(0,80)||(kind==="automatic"?"Autoguardado":"Versión guardada"),kind,fingerprint,draft:content,images};
    await writeLocalRecord(`${prefix(reference)}${row.id}`,row);guard();
    // Keep 20 deliberate checkpoints and 20 automatic checkpoints per quotation.
    const old=[row,...existing].filter(version=>version.kind===kind).slice(20),candidates=new Set<string>();
    for(const item of old){for(const image of item.images)candidates.add(image.assetKey);await deleteLocalRecord(`${prefix(reference)}${item.id}`);guard();}
    if(candidates.size){
      const retained=await readLocalRecords<StoredVersion>("document-version:");guard();
      const used=new Set(retained.flatMap(version=>version.images.map(image=>image.assetKey)));
      for(const asset of candidates)if(/^document-asset:[a-f0-9]{64}$/.test(asset)&&!used.has(asset)){await deleteLocalRecord(asset);guard();}
    }
    return {id:row.id,reference:row.reference,createdAt:row.createdAt,label:row.label,kind:row.kind};
  });
}
export async function restoreDocumentVersion(reference:string,id:string):Promise<StructuredProposalDraft> {
  const guard=captureAccountGuard();
  const row=await readLocalRecord<StoredVersion>(`${prefix(reference)}${id}`);guard();
  if(!row||row.version!==1)throw new Error("La versión ya no está disponible en este navegador.");
  const images:DocumentImage[]=[];
  for(const image of row.images){
    if(!/^document-asset:[a-f0-9]{64}$/.test(image.assetKey))throw new Error("La versión contiene una referencia de imagen inválida.");
    const asset=await readLocalRecord<{src:string}>(image.assetKey);guard();
    if(!asset?.src)throw new Error("Falta una imagen de esa versión. Tu documento actual se conserva.");
    const {assetKey:_asset,...metadata}=image;images.push({...metadata,src:asset.src});
  }
  return parseProposalDocument({...row.draft,images});
}
export async function listDocumentTemplates(variant:DocumentVariant):Promise<DocumentTemplate[]> {
  const guard=captureAccountGuard(),rows=await readLocalRecords<DocumentTemplate>("document-template:");guard();
  return rows.filter(row=>row.version===1&&row.variant===variant&&!row.archivedAt).sort((a,b)=>a.name.localeCompare(b.name,"es"));
}
export async function saveDocumentTemplate(name:string,layout:DocumentLayout,variant:DocumentVariant):Promise<DocumentTemplate> {
  const guard=captureAccountGuard();
  return enqueue(async()=>{
    const clean=normalizeDocumentLayout(layout),templates=await listDocumentTemplates(variant);guard();
    if(templates.length>=30)throw new Error("Puedes conservar hasta 30 plantillas por versión documental.");
    const trimmed=name.trim();if(!trimmed||trimmed.length>80)throw new Error("Escribe un nombre de plantilla de hasta 80 caracteres.");
    const {blocks,accent}=clean[variant];
    // A selection belongs to the original words, not to the template.
    for(const style of Object.values(blocks)){delete style.marks;delete style.emphasis;}
    const row:DocumentTemplate={version:1,id:crypto.randomUUID(),name:trimmed,variant,orientation:clean.orientation,blocks,accent,createdAt:new Date().toISOString()};
    await writeLocalRecord(`document-template:${row.id}`,row);guard();return row;
  });
}
export async function archiveDocumentTemplate(id:string):Promise<void> {
  const guard=captureAccountGuard(),row=await readLocalRecord<DocumentTemplate>(`document-template:${id}`);guard();
  if(row){await writeLocalRecord(`document-template:${id}`,{...row,archivedAt:new Date().toISOString()});guard();}
}
export function applyDocumentTemplate(layout:DocumentLayout,template:DocumentTemplate,variant:DocumentVariant):DocumentLayout {
  if(template.variant!==variant)throw new Error("Esta plantilla corresponde a otra versión del documento.");
  const clean=normalizeDocumentLayout({version:1,orientation:template.orientation,[variant]:{blocks:template.blocks,accent:template.accent,images:{},customTexts:[]}});
  const next=normalizeDocumentLayout(layout);next.orientation=clean.orientation;
  const incoming=clean[variant].blocks;
  for(const style of Object.values(incoming)){delete style.marks;delete style.emphasis;}
  for(const [id,style] of Object.entries(next[variant].blocks)){
    if(style.locked)incoming[id]=style;
    else if(style.marks||style.emphasis)incoming[id]={...incoming[id],marks:style.marks,emphasis:style.emphasis};
  }
  next[variant].blocks=incoming;
  if(clean[variant].accent)next[variant].accent=clean[variant].accent;
  // Layout-only templates never replace client content, free text or photographs.
  return next;
}
