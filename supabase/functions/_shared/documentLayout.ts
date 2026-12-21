import type { DualDocumentCompilerInput } from "./pdfCompiler.ts";
import type { DocumentLayout, DocumentTextStyle, DocumentVariant, DocumentVariantLayout } from "../../../src/types/documentLayout.ts";
import type { DocumentImage } from "../../../src/types/proposal.ts";
import { DOCUMENT_FONT_WIDTHS } from "./documentFontMetrics.ts";
import { hasCoordinates } from "./location.ts";

export const DOCUMENT_BLUE = "#193d66", DOCUMENT_INK = "#273747", DOCUMENT_MUTED = "#617181";
const TOP = 96, BOTTOM = 55, MARGIN = 42, MAX_PAGES = 60;
const wholeCop = new Intl.NumberFormat("es-CO", { style: "currency", currency: "COP", maximumFractionDigits: 0 });
const fractionalCop = new Intl.NumberFormat("es-CO", { style: "currency", currency: "COP", minimumFractionDigits: 2, maximumFractionDigits: 2 });
const money = (value: number) => (Number.isInteger(value) ? wholeCop : fractionalCop).format(value);
export interface SceneText {
  marks?:DocumentTextStyle["marks"];
  art?:GraphicArt;
  emphasis?:DocumentTextStyle["emphasis"];
  offset?:number;
  id: string; rootId: string; label: string; text: string; editKey?: string;
  page: number; x: number; y: number; width: number; height: number;
  fontSize: number; lineHeight: number; fontFamily: "sans" | "serif";
  bold: boolean; color: string; align: "left" | "center" | "right"; locked: boolean;
  lines: string[]; kind: "title" | "heading" | "body" | "meta" | "amount";
}
export interface SceneImage { id: string; image: DocumentImage; index: number; page: number; x: number; y: number; width: number; height: number; locked: boolean; }
export interface DocumentScene { width: number; height: number; pageCount: number; blocks: SceneText[]; images: SceneImage[]; variant: DocumentVariant; reference: string; order?:number[];accent?:string; }
export function pageSequence(count:number,order?:number[]){
  const pages=Array.from({length:count},(_,i)=>i);
  return [...new Set([...(order??[]).filter(n=>Number.isInteger(n)&&n>=0&&n<count),...pages])];
}
const emptyVariant = (): DocumentVariantLayout => ({ blocks: {}, customTexts: [], images: {} });
const number = (value: unknown, min: number, max: number, fallback?: number) => typeof value === "number" && Number.isFinite(value) ? Math.max(min, Math.min(max, value)) : fallback;
function cleanStyle(raw: unknown): DocumentTextStyle {
  if (!raw || typeof raw !== "object") return {};
  const s = raw as DocumentTextStyle;
  const mark=s.emphasis;
  const marks=Array.isArray(s.marks)?s.marks.slice(0,64).filter(m=>m&&Number.isSafeInteger(m.start)&&m.start>=0&&
    Number.isSafeInteger(m.end)&&m.end>m.start&&m.end<=300000&&["bold","highlight","underline","color"].includes(m.kind)&&
    typeof m.color==="string"&&/^#[0-9a-f]{6}$/i.test(m.color)).map(({start,end,kind,color})=>({start,end,kind,color})):undefined;
  return Object.fromEntries(Object.entries({
    marks:marks?.length?marks:undefined,
    graphic:["table","flow","card","arrow","metric"].includes(s.graphic??"")?s.graphic:undefined,
    emphasis:mark&&Number.isSafeInteger(mark.start)&&mark.start>=0&&Number.isSafeInteger(mark.end)&&mark.end>mark.start&&/^#[0-9a-f]{6}$/i.test(mark.color)
      ?{start:mark.start,end:mark.end,color:mark.color}:undefined,
    x: number(s.x, 0, 792), y: number(s.y, 0, 792), page: s.page === undefined ? undefined : Math.floor(number(s.page, 0, MAX_PAGES - 1, 0)!),
    width: number(s.width, 30, 760), fontSize: number(s.fontSize, 7, 42), lineHeight: number(s.lineHeight, 1.05, 2.2),
    align: ["left", "center", "right"].includes(s.align!) ? s.align : undefined,
    fontFamily: ["sans", "serif"].includes(s.fontFamily!) ? s.fontFamily : undefined,
    bold: typeof s.bold === "boolean" ? s.bold : undefined,
    hidden: typeof s.hidden === "boolean" ? s.hidden : undefined,
    locked: typeof s.locked === "boolean" ? s.locked : undefined,
    color: typeof s.color === "string" && /^#[0-9a-f]{6}$/i.test(s.color) ? s.color : undefined,
  }).filter(([, value]) => value !== undefined));
}
export function normalizeDocumentLayout(raw: unknown): DocumentLayout {
  const result: DocumentLayout = { version: 1, orientation: "portrait", technical: emptyVariant(), commercial: emptyVariant() };
  if (!raw || typeof raw !== "object") return result;
  const input = raw as DocumentLayout;
  result.orientation = input.orientation === "landscape" ? "landscape" : "portrait";
  for (const variant of ["technical", "commercial"] as const) {
    const data = input[variant]; if (!data || typeof data !== "object") continue;
    if(Array.isArray(data.pageOrder))result[variant].pageOrder=[...new Set(data.pageOrder.slice(0,60).filter(n=>Number.isInteger(n)&&n>=0&&n<60))];
    if(typeof data.accent==="string"&&/^#[0-9a-f]{6}$/i.test(data.accent))result[variant].accent=data.accent;
    if (data.detail === "summary") result[variant].detail = "summary";
    if (typeof data.publicScope === "string" && data.publicScope.trim()) result[variant].publicScope = data.publicScope.trim().slice(0, 1200);
    const entries = Object.entries(data.blocks || {});
    if (entries.length > 600 || (data.customTexts?.length || 0) > 40) throw new Error("El documento admite hasta 600 ajustes y 40 cuadros de texto adicionales por versión.");
    for (const [id, style] of entries) if (/^[\w.:-]{1,120}$/.test(id) && !["__proto__", "constructor", "prototype"].includes(id)) result[variant].blocks[id] = cleanStyle(style);
    const ids = new Set<string>();
    for (const item of data.customTexts || []) {
      if (!item || typeof item.id !== "string" || !/^[\w-]{1,100}$/.test(item.id) || ids.has(item.id)) throw new Error("Hay un cuadro de texto inválido en el documento.");
      if (typeof item.text !== "string" || item.text.length > 10000) throw new Error("Cada cuadro de texto admite hasta 10.000 caracteres.");
      ids.add(item.id); result[variant].customTexts.push({ id: item.id, text: item.text, style: cleanStyle(item.style) });
    }
    if (Object.keys(data.images || {}).length > 100) throw new Error("Hay demasiados ajustes de imágenes en el documento.");
    for (const [id, image] of Object.entries(data.images || {})) if (/^[\w-]{1,100}$/.test(id) && !["__proto__", "constructor", "prototype"].includes(id) && image) {
      result[variant].images[id] = { x: number(image.x, 0, 792, MARGIN)!, y: number(image.y, 0, 792, TOP)!, width: number(image.width, 16, 760, 180)!, page: Math.floor(number(image.page, 0, MAX_PAGES - 1, 0)!), locked: image.locked === true };
    }
  }
  return result;
}
export function documentCustomText(layout: unknown): string {
  const value = normalizeDocumentLayout(layout);
  return value.technical.customTexts.map(item => item.text).join("\n");
}
export function normalizeDocumentText(text: string): string {
  return String(text || "").normalize("NFC").replace(/\r\n?/g, "\n").replace(/[\u2010-\u2015]/g, "-").replace(/[“”]/g, '"').replace(/[‘’]/g, "'").replace(/…/g, "...").replace(/[•·]/g, " - ").replace(/[^\x20-\x7e\xa0-\xff\n]/g, " ");
}
export function sceneFont(block: Pick<SceneText, "fontFamily" | "bold">): keyof typeof DOCUMENT_FONT_WIDTHS {
  return block.fontFamily === "serif" ? (block.bold ? "Times-Bold" : "Times-Roman") : (block.bold ? "Helvetica-Bold" : "Helvetica");
}
export function measureDocumentText(text: string, fontSize: number, fontFamily: "sans" | "serif" = "sans", bold = false): number {
  const widths = DOCUMENT_FONT_WIDTHS[sceneFont({ fontFamily, bold })];
  return Array.from(normalizeDocumentText(text)).reduce((sum, char) => sum + (widths[char.charCodeAt(0)] || 278), 0) * fontSize / 1000;
}
export function wrapDocumentText(text: string, width: number, fontSize: number, fontFamily: "sans" | "serif", bold: boolean): string[] {
  const lines: string[] = [];
  for (const paragraph of normalizeDocumentText(text).split("\n")) {
    if (!paragraph.trim()) { lines.push(""); continue; }
    let line = "";
    for (let word of paragraph.trim().split(/\s+/)) {
      if (line && measureDocumentText(`${line} ${word}`, fontSize, fontFamily, bold) > width) { lines.push(line); line = ""; }
      while (measureDocumentText(word, fontSize, fontFamily, bold) > width) {
        let cut = 1; while (cut < word.length && measureDocumentText(word.slice(0, cut + 1), fontSize, fontFamily, bold) <= width) cut++;
        lines.push(word.slice(0, cut)); word = word.slice(cut);
      }
      line = line ? `${line} ${word}` : word;
    }
    if (line) lines.push(line);
  }
  return lines.length ? lines : [""];
}
export function lineDocumentX(block: SceneText, text: string): number {
  const space = Math.max(0, block.width - measureDocumentText(text, block.fontSize, block.fontFamily, block.bold));
  return block.x + (block.align === "right" ? space : block.align === "center" ? space / 2 : 0);
}

type GraphicArt={shapes:{points:number[][];fill:string}[];labels:{x:number;y:number;text:string;color:string}[];height:number};
function graphicArt(text:string,style:DocumentTextStyle,width:number,accent:string):GraphicArt{
  const shapes:GraphicArt["shapes"]=[],labels:GraphicArt["labels"]=[];
  const size=style.fontSize??11,step=size*(style.lineHeight??1.35);
  const grid=style.graphic==="table",flow=style.graphic==="flow";
  const rows=grid?text.split("\n").map(row=>row.split("\t")):flow?[text.split("\n")]:[[text]];
  const cols=Math.max(...rows.map(row=>row.length));
  if(cols>6||rows.length>16||width/cols<36)throw new Error("Amplía el cuadro o utiliza hasta 6 columnas y 16 filas.");
  const w=width/cols;
  let y=0;
  for(const [r,row] of rows.entries()){
    const cells=Array.from({length:cols},(_,i)=>wrapDocumentText(row[i]??"",Math.max(10,w-((flow||style.graphic==="arrow")?30:16)),size,style.fontFamily??"sans",!!style.bold));
    const h=16+Math.max(...cells.map(c=>c.length))*step;
    cells.forEach((lines,i)=>{
      const x=i*w,end=x+w-1,base=y+h-1;
      const dark=(grid&&r===0)||style.graphic==="metric"||style.graphic==="arrow"||(flow&&i%2===0);
      const points=flow||style.graphic==="arrow"?[[x,y],[end-10,y],[end,y+h/2],[end-10,base],[x,base],[x+(i?9:0),y+h/2]]:[[x,y],[end,y],[end,base],[x,base]];
      shapes.push({points,fill:dark?accent:r%2?"#edf3fa":"#dce8f3"});
      if(style.graphic==="card")shapes.push({points:[[x,y],[x+4,y],[x+4,base],[x,base]],fill:accent});
      lines.forEach((line,j)=>labels.push({x:x+(flow?14:8),y:y+8+step*j,text:line,color:dark?"#ffffff":DOCUMENT_INK}));
    });
    y+=h;
  }
  return {shapes,labels,height:y};
}
export function markedLine(block:SceneText,line:string,i:number){
  if(!block.emphasis)return null;
  const from=(block.offset??0)+block.lines.slice(0,i).join("").replace(/\s/g,"").length;
  const {start,end,color}=block.emphasis;
  let cursor=from,left=-1,right=0;
  for(let k=0;k<line.length;k++){
    if(/\s/.test(line[k]))continue;
    if(cursor>=start&&cursor<end){if(left<0)left=k;right=k+1;}
    cursor++;
  }
  if(left<0)return null;
  const measure=(s:string)=>measureDocumentText(s,block.fontSize,block.fontFamily,block.bold);
  const text=line.slice(left,right);
  return {text,color,x:lineDocumentX(block,line)+measure(line.slice(0,left)),width:measure(text)};
}
export function styledRuns(text:string,style:Pick<DocumentTextStyle,"marks"|"emphasis">,from=0){
  const marks=[...(style.marks??[])];
  if(style.emphasis)marks.unshift({...style.emphasis,kind:"underline"});
  const positions=[0];
  let cursor=from;
  for(let n=0;n<text.length;n++){
    const char=text[n];
    cursor+=char==="…" ?3:/\s/.test(char)?0:1;
    positions.push(cursor-from);
  }
  const range=(v:number)=>{
    if(v<=from)return 0;
    if(v>=cursor)return text.length;
    let lo=0,hi=text.length;
    while(lo<hi){const mid=(lo+hi)>>1;if(positions[mid]<v-from)lo=mid+1;else hi=mid;}
    return lo;
  };
  const cuts=[...new Set([0,text.length,...marks.flatMap(m=>[range(m.start),range(m.end)])])].sort((a,b)=>a-b);
  return cuts.slice(1).map((end,i)=>{
    const start=cuts[i],pos=from+positions[start];
    const attrs:Partial<Record<"bold"|"color"|"highlight"|"underline",string>>={};
    for(const mark of marks)if(mark.start<=pos&&pos<mark.end)attrs[mark.kind]=mark.color;
    return {text:text.slice(start,end),...attrs};
  });
}
export function styledLine(block:SceneText,line:string,index:number){
  let x=lineDocumentX(block,line);
  const from=(block.offset??0)+block.lines.slice(0,index).join("").replace(/\s/g,"").length;
  return styledRuns(line,block,from).map(run=>{
    const width=measureDocumentText(run.text,block.fontSize,block.fontFamily,block.bold);
    const result={...run,width,x,bold:block.bold||!!run.bold,color:run.color??block.color};
    x+=width;
    return result;
  });
}
export function buildDocumentScene(input: DualDocumentCompilerInput, variant: DocumentVariant): DocumentScene {
  const layout = normalizeDocumentLayout(input.layout), settings = layout[variant];
  const landscape = (input.orientation ?? layout.orientation) === "landscape";
  const width = landscape ? 792 : 612, height = landscape ? 612 : 792, contentWidth = width - MARGIN * 2;
  const spacing = landscape ? .78 : 1;
  const blocks: SceneText[] = [], images: SceneImage[] = [], anchors: Record<string, { page: number; y: number }> = {};
  let page = 0, y = TOP;
  const nextPage = () => { page++; y = TOP; if (page >= MAX_PAGES) throw new Error("El documento supera las 60 páginas. Amplía los cuadros o reduce el texto."); };
  type Options = Partial<Omit<SceneText, "id" | "rootId" | "lines" | "text" | "height" | "page" | "y">> & { gap?: number; keepNext?: number; style?: DocumentTextStyle; };
  const add = (id: string, text: string, options: Options = {}) => {
    const style = options.style ?? settings.blocks[id] ?? {};
    if (style.hidden) return;
    const fontSize = style.fontSize ?? options.fontSize ?? 10.5, lineHeight = style.lineHeight ?? options.lineHeight ?? (landscape ? 1.34 : 1.42);
    const gap = (options.gap ?? 10) * spacing;
    const fontFamily = style.fontFamily ?? options.fontFamily ?? "sans", bold = style.bold ?? options.bold ?? false;
    const w = Math.max(30, Math.min(width - 32, style.width ?? options.width ?? contentWidth));
    const x = Math.max(16, Math.min(width - 16 - w, style.x ?? options.x ?? MARGIN));
    const lines = wrapDocumentText(text, w, fontSize, fontFamily, bold), step = fontSize * lineHeight;
    // Allow long paragraphs to start under their heading and continue on the next sheet.
    const visibleLines = lines.length * step > (height - TOP - BOTTOM) / 2 ? Math.min(3,lines.length) : lines.length;
    if (y + visibleLines * step + (options.keepNext || 0) > height - BOTTOM) nextPage();
    const bottomMargin = style.y === undefined ? BOTTOM : 16;
    let targetPage = style.page ?? page, targetY = Math.max(style.y === undefined ? TOP - 6 : 16, Math.min(height - bottomMargin - step, style.y ?? y)), rest = lines;
    let fragment = 0, lastPage = targetPage, lastY = targetY;
    while (rest.length) {
      const capacity = Math.max(1, Math.floor((height - (fragment === 0 ? bottomMargin : BOTTOM) - targetY) / step));
      const chunk = rest.slice(0, capacity); rest = rest.slice(capacity);
      if (targetPage >= MAX_PAGES) throw new Error("El texto supera el límite de páginas. Amplía su ancho o reduce el tamaño.");
      blocks.push({ id: `${id}:${fragment}`, rootId: id, text, label: options.label ?? id, editKey: options.editKey, page: targetPage, x, y: targetY, width: w, height: chunk.length * step,
        marks:style.marks,emphasis:style.emphasis,offset:style.emphasis||style.marks?lines.slice(0,lines.length-rest.length-chunk.length).join("").replace(/\s/g,"").length:0,
        fontSize, lineHeight, fontFamily, bold, color: style.color ?? options.color ?? DOCUMENT_INK, align: style.align ?? options.align ?? "left", locked: style.locked === true, lines: chunk, kind: options.kind ?? "body" });
      lastPage = targetPage; lastY = targetY + chunk.length * step; fragment++;
      if (rest.length) { targetPage++; targetY = TOP; }
    }
    if (style.page === undefined && style.y === undefined) { page = lastPage; y = lastY + gap; }
    else { // Keep automatic content flowing; manual placements are never silently shifted.
      let remaining = lines.length;
      while (remaining > 0) {
        const count = Math.max(1, Math.floor((height - BOTTOM - y) / step));
        const consumed = Math.min(remaining, count); remaining -= consumed; y += consumed * step;
        if (remaining) nextPage();
      }
      y += gap;
    }
  };
  const section = (id: string, text: string, number: string, keepNext = 28) => {
    y += 9 * spacing;
    if (y + 54 > height - BOTTOM) nextPage();
    anchors[id] = { page, y };
    add(`section-${id}`, `${number}   ${text}`, { fontSize: 12, bold: true, color: DOCUMENT_BLUE, gap: 12, keepNext, kind: "heading", label: text });
  };
  const estimate = (id: string, text: string, size: number, bold: boolean, gap: number) => {
    const style = settings.blocks[id] || {}; if (style.hidden) return 0;
    const fontSize = style.fontSize ?? size, family = style.fontFamily ?? "sans", weight = style.bold ?? bold;
    const lines = wrapDocumentText(text, style.width ?? contentWidth, fontSize, family, weight).length;
    return lines * fontSize * (style.lineHeight ?? (landscape ? 1.34 : 1.42)) + gap * spacing;
  };
  const phaseHeight = (phase: DualDocumentCompilerInput["cronogramaEscalado"][number], index: number) =>
    estimate(`phase-${index}-time`, `${String(index + 1).padStart(2, "0")}  /  Minutos ${phase.minuto_inicio} - ${phase.minuto_fin}`, 8.5, true, 5) +
    estimate(`phase-${index}-title`, phase.fase, 11, true, 5) +
    (phase.objetivo_momento ? estimate(`phase-${index}-objective`, phase.objetivo_momento, 9.5, false, 5) : 0) +
    estimate(`phase-${index}-description`, phase.descripcion_vivencial, 10, false, landscape ? 12 : 17);
  add("title", variant === "technical" ? (settings.detail === "summary" ? "Propuesta de servicios SST" : input.dinamica.titulo) : "Propuesta económica", { fontSize: 23, lineHeight: 1.17, bold: true, color: DOCUMENT_BLUE, gap: 14, kind: "title", label: "Título del documento", editKey: variant === "technical" ? "title" : undefined });
  add("company", input.empresaNombre || "Empresa por completar", { fontSize: 12, bold: true, gap: 4, label: "Empresa" });
  add("company-details", `NIT ${input.empresaNit || "por completar"}  |  ${input.municipioDestino || "Municipio por completar"}`, { fontSize: 9, color: DOCUMENT_MUTED, gap: 14, kind: "meta", label: "Identificación de la empresa" });
  add("service-details", `${input.aforo} participantes    /    ${input.duracionHoras} horas    /    Espacio ${input.espacio.toLowerCase()}`, { fontSize: 10, bold: true, color: DOCUMENT_BLUE, gap: 10, kind: "meta", label: "Condiciones del servicio" });
  if (hasCoordinates(input.activityLocation)) {
    const venue = input.activityLocation.label?.trim() || input.empresaNombre?.trim();
    if (venue) add("venue", venue, { fontSize: 9, color: DOCUMENT_MUTED, gap: 10, label: "Lugar de la actividad" });
  }
  if (settings.detail === "summary") {
    if (settings.publicScope) {
      section("scope", "Alcance del servicio", "01");
      add("scope-summary", settings.publicScope, { label: "Alcance visible para el cliente" });
    }
    if (variant === "commercial") {
      section("financial", "Resumen económico", settings.publicScope ? "02" : "01");
      add("tax-base", "Base gravable " + money(input.liquidacion.baseGravable), { label: "Base gravable" });
      add("tax", "IVA (" + input.liquidacion.ivaPorcentaje + "%) " + money(input.liquidacion.valorIva), { label: "IVA" });
      add("grand-total", "Total " + money(input.liquidacion.totalPropuesta), { fontSize: 15, bold: true, color: DOCUMENT_BLUE, label: "Total" });
    }
    return { width, height, pageCount: page + 1, blocks, images, variant, reference: input.consecutivo };
  }
  if (variant === "technical") {
    section("objective", "Objetivo de la intervención", "01");
    add("objective", input.dinamica.objetivo_pedagogico, { editKey: "objective", label: "Objetivo general" });
    (input.objetivosEspecificos || []).forEach((text, index) => add(`specific-${index}`, `- ${text}`, { editKey: `specific-${index}`, label: `Objetivo específico ${index + 1}`, gap: 5 }));
    if (input.dinamica.normativa_sst_referencia) add("legal", input.dinamica.normativa_sst_referencia, { editKey: "legal", fontSize: 9, color: DOCUMENT_MUTED, label: "Marco de referencia" });
    section("methodology", "Metodología y alcance", "02");
    add("methodology", input.notasMetodologicas, { editKey: "methodology", label: "Metodología" });
    if (input.impactoEsperado) add("impact", input.impactoEsperado, { editKey: "impact", label: "Resultado esperado", color: DOCUMENT_BLUE });
    const firstPhase = input.cronogramaEscalado[0];
    const firstHeight = firstPhase ? phaseHeight(firstPhase, 0) : 28;
    section("timeline", "Plan de trabajo", "03", firstHeight < height - TOP - BOTTOM - 40 ? firstHeight : 40);
    input.cronogramaEscalado.forEach((phase, index) => {
      const groupHeight = phaseHeight(phase, index);
      if (groupHeight <= height - TOP - BOTTOM && y + groupHeight > height - BOTTOM) nextPage();
      else if (y + 66 > height - BOTTOM) nextPage();
      add(`phase-${index}-time`, `${String(index + 1).padStart(2, "0")}  /  Minutos ${phase.minuto_inicio} - ${phase.minuto_fin}`, { fontSize: 8.5, bold: true, color: DOCUMENT_MUTED, gap: 5, label: `Tiempo de la fase ${index + 1}`, keepNext: 30 });
      add(`phase-${index}-title`, phase.fase, { fontSize: 11, bold: true, editKey: `phase-${index}-title`, gap: 5, label: `Nombre de la fase ${index + 1}`, keepNext: 18 });
      if (phase.objetivo_momento) add(`phase-${index}-objective`, phase.objetivo_momento, { fontSize: 9.5, color: DOCUMENT_BLUE, editKey: `phase-${index}-objective`, gap: 5, label: `Objetivo de la fase ${index + 1}` });
      add(`phase-${index}-description`, phase.descripcion_vivencial, { fontSize: 10, editKey: `phase-${index}-description`, gap: landscape ? 12 : 17, label: `Actividad de la fase ${index + 1}` });
    });
    section("logistics", "Recursos y condiciones de ejecución", "04");
    if (input.insumosIncluidos.length) input.insumosIncluidos.forEach((item, index) => add(`supply-${index}`, `${item.cantidad} × ${item.nombre_insumo}`, { fontSize: 10, gap: 5, label: `Recurso ${index + 1}` }));
    else add("supplies-empty", "Sin insumos físicos adicionales registrados.", { fontSize: 10, color: DOCUMENT_MUTED, label: "Recursos" });
    (input.dinamica.requerimientos_empresa || []).forEach((text, index) => add(`requirement-${index}`, `- ${text}`, { editKey: `requirement-${index}`, fontSize: 10, gap: 5, label: `Requerimiento ${index + 1}` }));
    if (input.quoteFromBudget) {
      (input.equipoPrevisto ?? []).forEach((text, index) => add("team-" + index, text, { fontSize: 10, gap: 5, label: "Personal previsto" }));
    } else {
      const complianceHeight = estimate("facilitator", input.facilitador.nombre_completo || "Facilitador por asignar", 10.5, true, 4) +
        (input.facilitador.licencia_sst_numero ? estimate("license", `Licencia SST: ${input.facilitador.licencia_sst_numero}`, 9, false, 4) : 0) +
        estimate("compliance", `PILA: ${input.facilitador.numero_planilla_pila || "Por verificar"}  |  Periodo: ${input.facilitador.pila_periodo || "Por verificar"}`, 9, false, 10);
      section("compliance", "Responsable y soportes", "05", Math.min(complianceHeight, height - TOP - BOTTOM - 40));
      add("facilitator", input.facilitador.nombre_completo || "Facilitador por asignar", { bold: true, gap: 4, label: "Facilitador" });
      if (input.facilitador.licencia_sst_numero) add("license", `Licencia SST: ${input.facilitador.licencia_sst_numero}`, { fontSize: 9, color: DOCUMENT_MUTED, gap: 4, label: "Licencia SST" });
      add("compliance", `PILA: ${input.facilitador.numero_planilla_pila || "Por verificar"}  |  Periodo: ${input.facilitador.pila_periodo || "Por verificar"}`, { fontSize: 9, color: DOCUMENT_MUTED, label: "Seguridad social" });
    }
  } else {
    section("financial", "Detalle de la propuesta", "01");
    if (input.canal === "ARL_SURA") add("commercial-recipient", `Documento de gestión dirigido al gestor del convenio ${input.nombreArl || "ARL"}.`, { fontSize: 8.5, color: DOCUMENT_MUTED, label: "Destinatario de la propuesta económica" });
    if (!input.quoteFromBudget) add("financial-basis", `Honorarios: ${input.duracionHoras} horas × ${money(input.liquidacion.tarifaHora)} × factor de aforo ${input.liquidacion.factorAforo}.`, { fontSize: 9, color: DOCUMENT_MUTED, label: "Cálculo de honorarios" });
    const rows: Array<[string, string]> = [
      ["Honorarios profesionales", money(input.liquidacion.subtotalHonorarios)], [input.quoteFromBudget ? "Insumos y otros recursos" : "Insumos y materiales", money(input.liquidacion.subtotalInsumos)],
      ["Transporte", money(input.liquidacion.costoTransporte)], ["Subtotal operativo", money(input.liquidacion.subtotalOperativo)],
      [`Administración (${input.liquidacion.margenPorcentaje}%)`, money(input.liquidacion.valorMargen)], ["Base gravable", money(input.liquidacion.baseGravable)],
      [`IVA (${input.liquidacion.ivaPorcentaje}%)`, money(input.liquidacion.valorIva)], ["Total de la propuesta", money(input.liquidacion.totalPropuesta)],
    ];
    rows.forEach(([label, amount], index) => {
      if (y + 45 > height - BOTTOM) nextPage();
      const rowY = y, rowPage = page, total = index === rows.length - 1;
      add(`financial-label-${index}`, label, { width: contentWidth * .64, fontSize: total ? 13 : 10.5, bold: total, color: total ? DOCUMENT_BLUE : DOCUMENT_INK, label, gap: 13 });
      const afterY = y, afterPage = page; y = rowY; page = rowPage;
      add(`financial-amount-${index}`, amount, { x: MARGIN + contentWidth * .68, width: contentWidth * .32, fontSize: total ? 15 : 11, bold: true, align: "right", color: total ? DOCUMENT_BLUE : DOCUMENT_INK, label: `Importe: ${label}`, gap: 13, kind: "amount" });
      if (afterPage > page) { page = afterPage; y = afterY; } else if (afterPage === page) y = Math.max(y, afterY);
    });
    section("logistics", "Alcance y coordinación", "02");
    add("commercial-activity", input.dinamica.titulo, { bold: true, label: "Servicio cotizado" });
    if (input.quoteFromBudget) {
      (input.equipoPrevisto ?? []).forEach((text, index) => add("commercial-team-" + index, text, { fontSize: 10, gap: 5, label: "Personal previsto" }));
    } else {
      add("commercial-facilitator", `Facilitador: ${input.facilitador.nombre_completo || "Por asignar"}`, { label: "Facilitador" });
      add("commercial-transport", `Transporte: ${input.zonaTransporte.nombre_zona || input.municipioDestino}. ${input.zonaTransporte.proveedor_transporte_nombre || "Proveedor por asignar"}`, { label: "Coordinación de transporte" });
    }
    input.insumosIncluidos.forEach((item, index) => add(`commercial-supply-${index}`, `${item.cantidad} × ${item.nombre_insumo}${item.sku ? " (" + item.sku + ")" : ""}  /  ${money(item.subtotal)}${item.proveedor_principal ? `\nProveedor: ${item.proveedor_principal}` : ""}`, { fontSize: 9.5, gap: 6, label: `Material ${index + 1}` }));
  }
  anchors.appendix = { page, y: y + 12 };
  for(const item of settings.customTexts){
    const style=item.style,id="custom:"+item.id;
    if(style.hidden)continue;
    if(style.graphic){
      const w=Math.min(style.width??contentWidth,width-32);
      const art=graphicArt(item.text,style,w,style.color??settings.accent??DOCUMENT_BLUE);
      if(art.height>height-32)throw new Error("La figura no cabe. Reduce el tamaño del texto o divide la tabla.");
      if(style.page===undefined){
        const lastBottom=Math.max(y,...blocks.filter(b=>b.page===page).map(b=>b.y+b.height+12));
        y=lastBottom;
        while(y+art.height>height-BOTTOM){
          nextPage();
          const occupied=blocks.filter(b=>b.page===page);
          if(!occupied.length)break;
          y=Math.max(...occupied.map(b=>b.y+b.height+12));
        }
      }
      const top=Math.max(16,Math.min(style.y??y,height-art.height-16));
      blocks.push({id:id+":0",rootId:id,editKey:id,label:({table:"Tabla",flow:"Diagrama",metric:"Indicador",arrow:"Flecha",card:"Recuadro"})[style.graphic],
        text:item.text,lines:[],page:style.page??page,x:Math.max(16,Math.min(style.x??MARGIN,width-w-16)),y:top,width:w,height:art.height,art,
        color:style.color??settings.accent??DOCUMENT_BLUE,fontFamily:style.fontFamily??"sans",fontSize:style.fontSize??11,lineHeight:style.lineHeight??1.35,
        bold:!!style.bold,locked:!!style.locked,align:"left",kind:"body"});
      if(style.page===undefined)y=top+art.height+12;
    }else add(id,item.text,{label:"Texto adicional",editKey:id,style:{width:contentWidth,...style}});
  }
  (input.images || []).forEach((image, index) => {
    const override = settings.images[image.id], anchor = anchors[image.anchor] || { page: 0, y: TOP };
    if (/^Referencia (externa|propia) · /.test(image.name)) {
      if (variant!=="technical") return;
      const maxPage=Math.max(page,...blocks.map(b=>b.page),...images.map(i=>i.page));
      const refPage=override?.page??maxPage+1;
      const caption="Imagen de referencia. "+image.name.replace(/^Referencia (externa|propia) · /,"").replace(/\s+/g," ").trim();
      const captionHeight=wrapDocumentText(caption,contentWidth,9,"sans",false).length*13+20;
      const imageScale=Math.min(Math.min(width-32,override?.width??contentWidth)/image.pixelWidth,
        Math.max(1,height-TOP-BOTTOM-captionHeight)/image.pixelHeight);
      const w=imageScale*image.pixelWidth,h=imageScale*image.pixelHeight;
      const top=Math.max(TOP,Math.min(override?.y??TOP,height-BOTTOM-h-captionHeight));
      images.push({id:image.id,image,index,page:refPage,x:Math.max(16,Math.min(width-16-w,override?.x??(width-w)/2)),
        y:top,width:w,height:h,locked:override?.locked===true});
      add("credit-"+image.id,caption,{fontSize:9,label:"Crédito de imagen",style:{page:refPage,y:top+h+9,width:contentWidth,locked:true}});
      return;
    }
    let imageWidth = Math.min(width - 32, override?.width ?? image.width * contentWidth);
    let imageHeight = imageWidth * image.pixelHeight / image.pixelWidth;
    const availableHeight = override ? height - 32 : height - TOP - BOTTOM;
    if (imageHeight > availableHeight) { imageWidth *= availableHeight / imageHeight; imageHeight = availableHeight; }
    let imageY = override?.y ?? anchor.y + image.y * contentWidth, imagePage = override?.page ?? anchor.page;
    if (!override) {
      while (imageY >= height - BOTTOM) { imagePage++; imageY = TOP + imageY - (height - BOTTOM); }
      if (imageY + imageHeight > height - BOTTOM) { imagePage++; imageY = TOP; }
    }
    imageY = Math.max(override ? 16 : TOP - 6, Math.min(height - (override ? 16 : BOTTOM) - imageHeight, imageY));
    images.push({ id: image.id, image, index, page: imagePage, x: Math.max(16, Math.min(width - 16 - imageWidth, override?.x ?? MARGIN + image.x * contentWidth)), y: imageY, width: imageWidth, height: imageHeight, locked: override?.locked === true });
  });
  const pageCount = Math.max(1, ...blocks.map(block => block.page + 1), ...images.map(image => image.page + 1));
  if (pageCount > MAX_PAGES) throw new Error("El documento supera el límite de 60 páginas.");
  if(settings.accent)for(const b of blocks)if(b.color===DOCUMENT_BLUE&&!b.locked)b.color=settings.accent;
  return { width, height, pageCount, blocks, images, variant, reference: input.consecutivo,order:pageSequence(pageCount,settings.pageOrder),accent:settings.accent };
}

export function documentOverlaps(scene: DocumentScene): string[] {
  const items = [...scene.blocks, ...scene.images, ...Array.from({ length: scene.pageCount }, (_, page) => documentPageFurniture(scene, page)).flat()].sort((a,b)=>a.page-b.page || a.y-b.y), collisions = new Set<string>();
  let active: Array<SceneText | SceneImage> = [];
  for (const a of items) {
    active = active.filter(b => b.page === a.page && b.y + b.height > a.y + 1);
    for (const b of active) {
      if (a.x + a.width <= b.x + 1 || b.x + b.width <= a.x + 1 || a.y + a.height <= b.y + 1) continue;
      collisions.add("rootId" in a ? a.rootId : a.id); collisions.add("rootId" in b ? b.rootId : b.id);
    }
    active.push(a);
  }
  return [...collisions];
}

export function documentPageFurniture(scene: DocumentScene, page: number): SceneText[] {
  const text = (id: string, value: string, x: number, y: number, width: number, fontSize: number, bold = false, align: "left" | "right" = "left", color = DOCUMENT_MUTED): SceneText => ({
    id, rootId: id, label: value, text: value, page, x, y, width, height: fontSize * 1.3,
    fontSize, fontFamily: "sans", lineHeight: 1.3, bold, align, color, locked: true,
    lines: wrapDocumentText(value, width, fontSize, "sans", bold), kind: "meta",
  });
  return [
    text("brand", "SOLPROSIG", MARGIN, 28, 220, 17, true, "left", scene.accent??DOCUMENT_BLUE),
    text("document-type", scene.variant === "technical" ? "Propuesta metodológica de servicios SST" : "Propuesta económica de servicios SST", MARGIN, 52, scene.width - 84, 8.5),
    text("reference", `Ref. ${scene.reference}`, scene.width - 272, 30, 230, 8, false, "right"),
    text("footer", `SOLPROSIG  /  ${scene.reference}`, MARGIN, scene.height - 33, scene.width - 170, 7.5),
    text("page", `${String((scene.order?.indexOf(page)??page)+1).padStart(2, "0")} / ${String(scene.pageCount).padStart(2, "0")}`, scene.width - 106, scene.height - 33, 64, 8, false, "right"),
  ];
}
