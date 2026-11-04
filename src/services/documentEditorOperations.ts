import type { DocumentLayout, DocumentTextStyle, DocumentVariant } from "../types/documentLayout";
import { normalizeDocumentLayout } from "../../supabase/functions/_shared/documentLayout.ts";
import type { DocumentScene, SceneImage, SceneText } from "../../supabase/functions/_shared/documentLayout.ts";
export interface DocumentSelection { kind: "text" | "image"; id: string; }
export type DocumentObject = SceneText | SceneImage;
export const selectionKey = (value: DocumentSelection) => `${value.kind}:${value.id}`;
export function selectionObject(scene: DocumentScene, selection: DocumentSelection): DocumentObject | undefined {
  return selection.kind === "text" ? scene.blocks.find(block => block.rootId === selection.id) : scene.images.find(image => image.id === selection.id);
}
export function setDocumentTextStyle(layout: DocumentLayout, variant: DocumentVariant, id: string, patch: DocumentTextStyle): DocumentLayout {
  const next = normalizeDocumentLayout(layout), data = next[variant];
  if (id.startsWith("custom:")) data.customTexts = data.customTexts.map(text => text.id === id.slice(7) ? { ...text, style: { ...text.style, ...patch } } : text);
  else data.blocks[id] = { ...data.blocks[id], ...patch };
  return next;
}
export function setDocumentObjectPosition(layout: DocumentLayout, variant: DocumentVariant, selection: DocumentSelection, object: DocumentObject, position: { x?: number; y?: number; page?: number; width?: number; locked?: boolean }): DocumentLayout {
  if (selection.kind === "text") return setDocumentTextStyle(layout, variant, selection.id, position);
  const next = normalizeDocumentLayout(layout);
  next[variant].images[selection.id] = { x: object.x, y: object.y, page: object.page, width: object.width, locked: object.locked, ...position };
  return next;
}
export function alignDocumentObjects(layout: DocumentLayout, variant: DocumentVariant, scene: DocumentScene, selections: DocumentSelection[], action: "left" | "center" | "right" | "top" | "middle" | "bottom" | "horizontal" | "vertical"): DocumentLayout {
  const items = selections.map(selection => ({ selection, object: selectionObject(scene, selection) })).filter((item): item is { selection: DocumentSelection; object: DocumentObject } => Boolean(item.object && !item.object.locked));
  if (items.length < 2) throw new Error("Selecciona al menos dos elementos sin bloquear usando Mayús + clic.");
  if (new Set(items.map(item => item.object.page)).size > 1) throw new Error("Alinea elementos que estén en la misma página.");
  if (["horizontal", "vertical"].includes(action) && items.length < 3) throw new Error("Selecciona al menos tres elementos para distribuirlos.");
  const left = Math.min(...items.map(item => item.object.x)), right = Math.max(...items.map(item => item.object.x + item.object.width));
  const top = Math.min(...items.map(item => item.object.y)), bottom = Math.max(...items.map(item => item.object.y + item.object.height));
  let next = normalizeDocumentLayout(layout);
  if (action === "horizontal" || action === "vertical") {
    const horizontal = action === "horizontal";
    const sorted = [...items].sort((a,b) => horizontal ? a.object.x-b.object.x : a.object.y-b.object.y);
    const total = items.reduce((sum,item) => sum+(horizontal ? item.object.width : item.object.height),0);
    const gap = ((horizontal ? right-left : bottom-top)-total)/(items.length-1);
    if (gap < 0) throw new Error("Separa los elementos antes de distribuirlos para evitar superposiciones.");
    let cursor = horizontal ? left : top;
    for (const item of sorted) { next = setDocumentObjectPosition(next,variant,item.selection,item.object,{ page:item.object.page, ...(horizontal ? { x:cursor,y:item.object.y } : { x:item.object.x,y:cursor }) }); cursor += (horizontal ? item.object.width : item.object.height)+gap; }
  } else for (const item of items) {
    const x = action === "left" ? left : action === "center" ? (left+right-item.object.width)/2 : action === "right" ? right-item.object.width : item.object.x;
    const y = action === "top" ? top : action === "middle" ? (top+bottom-item.object.height)/2 : action === "bottom" ? bottom-item.object.height : item.object.y;
    next = setDocumentObjectPosition(next,variant,item.selection,item.object,{x,y,page:item.object.page});
  }
  return next;
}

// Moving changes coordinates only. Reuse measured lines rather than wrapping the
// entire quotation on every pointer frame; final export always rebuilds the scene.
export function previewDocumentPositions(scene: DocumentScene, layout: DocumentLayout, selections: DocumentSelection[]): DocumentScene {
  const settings=layout[scene.variant], texts=new Set(selections.filter(item=>item.kind==="text").map(item=>item.id));
  const blocks=scene.blocks.filter(block=>!texts.has(block.rootId));
  for(const id of texts) {
    const fragments=scene.blocks.filter(block=>block.rootId===id), first=fragments[0];if(!first)continue;
    const style=id.startsWith("custom:")?settings.customTexts.find(item=>item.id===id.slice(7))?.style:settings.blocks[id];
    let page=style?.page??first.page,y=style?.y??first.y,lines=fragments.flatMap(block=>block.lines),fragment=0;
    const step=first.fontSize*first.lineHeight;
    y=Math.max(16,Math.min(scene.height-16-step,y));
    while(lines.length) {
      if(page>=60)throw new Error("El texto supera el límite de 60 páginas.");
      const capacity=Math.max(1,Math.floor((scene.height-(fragment?55:16)-y)/step)),chunk=lines.slice(0,capacity);lines=lines.slice(capacity);
      blocks.push({...first,id:`${id}:${fragment}`,page,x:style?.x??first.x,y,height:chunk.length*step,lines:chunk});
      fragment++;page++;y=96;
    }
  }
  const imageIds=new Set(selections.filter(item=>item.kind==="image").map(item=>item.id));
  const images=scene.images.map(image=>{const position=settings.images[image.id];return imageIds.has(image.id)&&position?{...image,...position}:image;});
  return {...scene,blocks,images,pageCount:Math.max(scene.pageCount,...blocks.map(block=>block.page+1),...images.map(image=>image.page+1))};
}
