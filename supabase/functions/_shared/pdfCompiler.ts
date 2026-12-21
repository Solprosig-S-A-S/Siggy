import { MapLocation } from "./location.ts";
import type { DocumentLayout } from "../../../src/types/documentLayout.ts";
import { buildDocumentScene, documentCustomText, documentPageFurniture, lineDocumentX, normalizeDocumentLayout, normalizeDocumentText, sceneFont } from "./documentLayout.ts";
import type { SceneText } from "./documentLayout.ts";
import {markedLine,styledLine,measureDocumentText} from "./documentLayout.ts";
// Vector PDF compiler. The editor reuses its line breaks, fonts and page coordinates.
import type {
  CanalCliente,
  DinamicaRagItem,
  FacilitadorConPila,
  FaseCronograma,
  ZonaTransporte,
} from "../../../src/types/enterprise.ts";
import { scanPayloadForMonetaryLeakage } from "./proposalGuard.ts";
import type { DocumentImage } from "../../../src/types/proposal.ts";
import { jpegHex, validateDocumentImages } from "./documentImages.ts";

export interface DualDocumentCompilerInput {
  consecutivo: string;
  canal: CanalCliente;
  empresaNombre: string;
  empresaNit: string;
  contactoEmail: string;
  gestorSuraEmail: string;
  nombreArl?: string;
  municipioDestino: string;
  activityLocation?: MapLocation | null;
  aforo: number;
  duracionHoras: number;
  espacio: string;
  dinamica: DinamicaRagItem;
  cronogramaEscalado: FaseCronograma[];
  notasMetodologicas: string;
  objetivosEspecificos?: string[];
  impactoEsperado?: string;
  insumosIncluidos: Array<{
    sku: string;
    nombre_insumo: string;
    cantidad: number;
    proveedor_principal: string;
    subtotal: number;
  }>;
  zonaTransporte: ZonaTransporte;
  facilitador: FacilitadorConPila;
  quoteFromBudget?: boolean;
  equipoPrevisto?: string[];
  sha256Hash?: string;
  orientation?: "portrait" | "landscape";
  images?: DocumentImage[];
  layout?: DocumentLayout;
  liquidacion: {
    tarifaHora: number;
    factorAforo: number;
    subtotalHonorarios: number;
    subtotalInsumos: number;
    costoTransporte: number;
    subtotalOperativo: number;
    margenPorcentaje: number;
    valorMargen: number;
    baseGravable: number;
    ivaPorcentaje: number;
    valorIva: number;
    totalPropuesta: number;
  };
}

function toAsciiPdfSafe(str: string): string {
  // PDF literal octal escapes keep the stream ASCII while preserving Spanish in WinAnsi.
  return Array.from((str || "").normalize("NFC")).map(char => {
    const code = char.charCodeAt(0);
    if (char === "\\" || char === "(" || char === ")") return "\\" + char;
    if (code >= 32 && code <= 126) return char;
    if (code >= 160 && code <= 255) return "\\" + code.toString(8).padStart(3, "0");
    return ({ "—": "-", "–": "-", "“": '"', "”": '"', "’": "'", "•": "-" } as Record<string, string>)[char] || " ";
  }).join("");
}

/**
 * Ensambla un archivo binario `%PDF-1.7` multipágina válido (`Uint8Array`) a partir de
 * uno o varios streams de comandos gráficos PostScript/PDF.
 */
export function buildIso32000BinaryPdf(
  pageStreamsInput: string | string[],
  orientation: "portrait" | "landscape" = "portrait",
  images: DocumentImage[] = [],
): Uint8Array {
  validateDocumentImages(images);
  const pageStreams = Array.isArray(pageStreamsInput)
    ? pageStreamsInput
    : [pageStreamsInput];
  const baseStreams = pageStreams.length > 0 ? pageStreams : [""];
  const safeStreams = baseStreams;

  // Estructura de IDs de objetos PDF:
  // 1: Catalog
  // 2: Pages
  // 3: Font Helvetica (/F1)
  // 4: Font Helvetica-Bold (/F2)
  // Por cada página i (0..N-1):
  //   pageObjId = 7 + i * 2
  //   contentObjId = 8 + i * 2
  const objects: string[] = [];
  const kidsRefs: string[] = [];

  for (let i = 0; i < safeStreams.length; i++) {
    kidsRefs.push(`${7 + i * 2} 0 R`);
  }

  const mediaBox = orientation === "landscape" ? "[0 0 792 612]" : "[0 0 612 792]";

  // Obj 1: Catalog
  objects.push(`1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n`);
  // Obj 2: Pages
  objects.push(
    `2 0 obj\n<< /Type /Pages /Kids [${kidsRefs.join(" ")}] /Count ${
      safeStreams.length
    } /MediaBox ${mediaBox} >>\nendobj\n`,
  );
  // Obj 3: Helvetica Regular
  objects.push(
    `3 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>\nendobj\n`,
  );
  // Obj 4: Helvetica Bold
  objects.push(
    `4 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>\nendobj\n`,
  );

  objects.push(`5 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Times-Roman /Encoding /WinAnsiEncoding >>\nendobj\n`);
  objects.push(`6 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Times-Bold /Encoding /WinAnsiEncoding >>\nendobj\n`);
  const encoder = new TextEncoder();
  const imageResources = images.map((_, index) => `/Im${index + 1} ${7 + safeStreams.length * 2 + index} 0 R`).join(" ");
  for (let i = 0; i < safeStreams.length; i++) {
    const pageObjId = 7 + i * 2;
    const contentObjId = 8 + i * 2;
    const streamCmds = safeStreams[i];
    const streamBytes = encoder.encode(streamCmds);

    objects.push(
      `${pageObjId} 0 obj\n<< /Type /Page /Parent 2 0 R /Resources << /Font << /F1 3 0 R /F2 4 0 R /F3 5 0 R /F4 6 0 R >> /XObject << ${imageResources} >> >> /Contents ${contentObjId} 0 R >>\nendobj\n`,
    );
    objects.push(
      `${contentObjId} 0 obj\n<< /Length ${streamBytes.byteLength} >>\nstream\n${streamCmds}\nendstream\nendobj\n`,
    );
  }
  images.forEach((image, index) => {
    const hex = jpegHex(image), id = 7 + safeStreams.length * 2 + index;
    objects.push(`${id} 0 obj\n<< /Type /XObject /Subtype /Image /Width ${image.pixelWidth} /Height ${image.pixelHeight} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter [/ASCIIHexDecode /DCTDecode] /Length ${hex.length} >>\nstream\n${hex}\nendstream\nendobj\n`);
  });

  let pdfText = `%PDF-1.7\n`;
  const offsets: number[] = [0];
  let byteOffset = encoder.encode(pdfText).byteLength;

  for (const obj of objects) {
    offsets.push(byteOffset);
    pdfText += obj;
    byteOffset += encoder.encode(obj).byteLength;
  }

  const xrefOffset = byteOffset;
  pdfText += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (let i = 1; i < offsets.length; i++) {
    pdfText += `${offsets[i].toString().padStart(10, "0")} 00000 n \n`;
  }

  pdfText += `trailer\n<< /Size ${
    objects.length + 1
  } /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF`;

  return encoder.encode(pdfText);
}

/** Shared scene: identical line breaks, dimensions and page positions in the editor and PDF. */
function renderDocumentPdf(input: DualDocumentCompilerInput, variant: "technical" | "commercial"): Uint8Array {
  const scene = buildDocumentScene(input, variant);
  const pages: string[][] = Array.from({ length: scene.pageCount }, () => []);
  const color = (hex: string) => [1, 3, 5].map(start => (parseInt(hex.slice(start, start + 2), 16) / 255).toFixed(4)).join(" ");
  const drawText = (block: SceneText) => {
    const font = ({ "Helvetica": "/F1", "Helvetica-Bold": "/F2", "Times-Roman": "/F3", "Times-Bold": "/F4" } as const)[sceneFont(block)];
    const commands=pages[block.page];
    for(const shape of block.art?.shapes??[]){
      const path=shape.points.map(([x,y],i)=>(block.x+x).toFixed(2)+" "+(scene.height-block.y-y).toFixed(2)+(i?" l":" m")).join(" ");
      commands.push("q "+color(shape.fill)+" rg "+path+" h f Q");
    }
    for(const label of block.art?.labels??[]){
      commands.push("BT "+font+" "+block.fontSize.toFixed(2)+" Tf "+color(label.color)+" rg "+(block.x+label.x).toFixed(2)+" "+
        (scene.height-block.y-label.y-block.fontSize*.93).toFixed(2)+" Td ("+toAsciiPdfSafe(label.text)+") Tj ET");
    }
    block.lines.forEach((line, index) => {
      if (!line) return;
      const baseline = scene.height - block.y - block.fontSize * .93 - index * block.fontSize * block.lineHeight;
      if(block.marks?.length){
        for(const run of styledLine(block,line,index)){
          const x=run.x.toFixed(3),w=run.width.toFixed(3);
          if(run.highlight)commands.push("q "+color(run.highlight)+" rg "+x+" "+(baseline-2).toFixed(3)+" "+w+" "+(block.fontSize+3).toFixed(3)+" re f Q");
          if(run.underline)commands.push("q "+color(run.underline)+" rg "+x+" "+(baseline-2).toFixed(3)+" "+w+" 1.6 re f Q");
          const face=run.bold?(block.fontFamily==="serif"?"/F4":"/F2"):font;
          const natural=measureDocumentText(run.text,block.fontSize,block.fontFamily,run.bold);
          const ratio=natural>0?run.width/natural:1;
          commands.push("BT "+face+" "+block.fontSize.toFixed(3)+" Tf "+color(run.color)+" rg "+ratio.toFixed(5)+" 0 0 1 "+x+" "+baseline.toFixed(3)+" Tm ("+toAsciiPdfSafe(run.text)+") Tj ET");
        }
        return;
      }
      const mark=markedLine(block,line,index);
      if(mark)commands.push("q "+color(mark.color)+" rg "+mark.x.toFixed(2)+" "+(baseline-2).toFixed(2)+" "+mark.width.toFixed(2)+" 1.6 re f Q");
      pages[block.page].push(`BT ${font} ${block.fontSize.toFixed(3)} Tf ${color(block.color)} rg ${lineDocumentX(block,line).toFixed(3)} ${baseline.toFixed(3)} Td (${toAsciiPdfSafe(normalizeDocumentText(line))}) Tj ET`);
    });
  };
  pages.forEach((commands, page) => {
    commands.push(`0.79 0.83 0.87 RG 0.6 w 42 ${scene.height - 76} m ${scene.width - 42} ${scene.height - 76} l S`);
    commands.push(`0.83 0.86 0.89 RG 0.5 w 42 43 m ${scene.width - 42} 43 l S`);
    documentPageFurniture(scene,page).forEach(drawText);
  });
  [...scene.blocks].sort((a,b) => a.page-b.page || a.y-b.y || a.x-b.x).forEach(drawText);
  scene.images.forEach((image,index) => {
    pages[image.page].push(`q ${image.width.toFixed(3)} 0 0 ${image.height.toFixed(3)} ${image.x.toFixed(3)} ${(scene.height-image.y-image.height).toFixed(3)} cm /Im${index+1} Do Q`);
  });
  const ordered=scene.order?.map(i=>pages[i])??pages;
  return buildIso32000BinaryPdf(ordered.map(page => page.join("\n")), input.orientation ?? normalizeDocumentLayout(input.layout).orientation, scene.images.map(item=>item.image));
}

export function generateBinaryPdfSalida1A(input: DualDocumentCompilerInput): Uint8Array {
  const technical = normalizeDocumentLayout(input.layout).technical;
  const scan = scanPayloadForMonetaryLeakage(technical.detail === "summary" ? {
    alcance: technical.publicScope || "", empresa: input.empresaNombre, lugar: input.activityLocation?.label || "",
  } : {
    titulo: input.dinamica.titulo, objetivo: input.dinamica.objetivo_pedagogico,
    notas: input.notasMetodologicas, objetivos: (input.objetivosEspecificos || []).join(" | "),
    impacto: input.impactoEsperado || "", marco: input.dinamica.normativa_sst_referencia || "",
    cronograma: input.cronogramaEscalado.map(phase => `${phase.fase} ${phase.objetivo_momento} ${phase.descripcion_vivencial}`).join(" | "),
    requerimientos: (input.dinamica.requerimientos_empresa || []).join(" | "),
    textos_adicionales: documentCustomText(input.layout),
    creditos: (input.images??[]).filter(i=>/^Referencia (externa|propia) · /.test(i.name)).map(i=>i.name).join(" | "),
    materiales: input.insumosIncluidos.map(row => row.nombre_insumo).join(" | "),
    equipo: input.equipoPrevisto?.join(" | ") ?? "",
  });
  if (!scan.passed) throw new Error("La propuesta metodológica contiene importes o precios. Revisa también los cuadros de texto añadidos antes de emitirla.");
  return renderDocumentPdf(input,"technical");
}

export function generateBinaryPdfSalida1B(input: DualDocumentCompilerInput): Uint8Array {
  return renderDocumentPdf(input,"commercial");
}
