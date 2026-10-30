const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const Module = require("node:module");
const esbuild = require("esbuild");
const React = require("react");
const cache = new Map();
function load(relative) {
  const filename = path.resolve(relative);
  if (cache.has(filename)) return cache.get(filename).exports;
  const compiled = new Module(filename); compiled.paths = Module._nodeModulePaths(process.cwd()); cache.set(filename, compiled);
  const nativeRequire = compiled.require.bind(compiled);
  compiled.require = name => {
    if (name.endsWith("/lib/supabase")) return { formatCOPCurrency: value => String(value) };
    if (name.startsWith(".")) {
      const resolved = path.resolve(path.dirname(filename), name);
      if (fs.existsSync(resolved) && /\.tsx?$/.test(resolved)) return load(resolved);
      for (const extension of [".ts", ".tsx"]) if (fs.existsSync(resolved + extension)) return load(resolved + extension);
    }
    return nativeRequire(name);
  };
  compiled._compile(esbuild.transformSync(fs.readFileSync(filename, "utf8"), { loader: filename.endsWith("tsx") ? "tsx" : "ts", format: "cjs" }).code, filename);
  return compiled.exports;
}
function find(node, predicate) {
  if (!node || typeof node !== "object") return null;
  if (Array.isArray(node)) { for (const child of node) { const match = find(child, predicate); if (match) return match; } return null; }
  return predicate(node) ? node : find(node.props?.children, predicate);
}
(async () => {
const jpeg = fs.readFileSync("tests/fixtures/document-image.jpg").toString("base64");
const original = { id: "photo-a", name: "Foto de prueba", src: `data:image/jpeg;base64,${jpeg}`, pixelWidth: 400, pixelHeight: 200, anchor: "appendix", x: .6, y: .025, width: .3 };
const second = { ...original, id: "photo-b", name: "Otra foto" };
const { imageCanvasBox, positionDocumentImage, prepareDocumentImage } = load("src/services/documentImageService.ts");
await assert.rejects(prepareDocumentImage({ type: "text/plain", size: 1 }), /JPG/);
await assert.rejects(prepareDocumentImage({ type: "image/jpeg", size: 11 * 1024 * 1024 }), /10 MB/);
const browser = { Image: global.Image, document: global.document, create: URL.createObjectURL, revoke: URL.revokeObjectURL };
let revoked = false, canvas;
try {
  URL.createObjectURL = () => "blob:test"; URL.revokeObjectURL = () => { revoked = true; };
  global.Image = class { naturalWidth = 4000; naturalHeight = 2000; set src(value) { queueMicrotask(() => this.onload()); } };
  global.document = { createElement: () => { canvas = { getContext: () => ({ fillRect() {}, drawImage() {} }), toDataURL: () => `data:image/jpeg;base64,${jpeg}` }; return canvas; } };
  const prepared = await prepareDocumentImage({ name: "Photo.jpg", type: "image/jpeg", size: 2048 });
  assert.equal(prepared.pixelWidth, 1400); assert.equal(prepared.pixelHeight, 700);
  assert.equal(prepared.anchor, "appendix"); assert.ok(revoked);
} finally { global.Image = browser.Image; global.document = browser.document; URL.createObjectURL = browser.create; URL.revokeObjectURL = browser.revoke; }
const metrics = { width: 800, height: 1400, anchors: { header: 0, objective: 100, methodology: 400, timeline: 700, logistics: 1000, compliance: 1200 } };
const moved = positionDocumentImage(original, 200, 550, 240, metrics);
assert.equal(moved.anchor, "methodology");
assert.deepEqual(imageCanvasBox(moved, metrics), { left: 200, top: 550, width: 240, height: 120 });
const clamped = positionDocumentImage(original, 900, 1800, 400, metrics);
assert.deepEqual(imageCanvasBox(clamped, metrics), { left: 400, top: 1200, width: 400, height: 200 });
assert.equal(positionDocumentImage(original, -100, -100, 1, metrics).x, 0);
assert.equal(positionDocumentImage(original, -100, -100, 1, metrics).y, 0);
const { documentImagePdfPlacement } = load("supabase/functions/_shared/documentImages.ts");
const overflow = documentImagePdfPlacement({ ...original, anchor: "compliance", y: 0, width: 1, pixelHeight: 800 }, { compliance: { page: 0, top: 700 } });
assert.equal(overflow.page, 1); assert.equal(overflow.height, 580); assert.ok(overflow.y >= 65);

// Exercise actual drag, resize, cancellation, keyboard and individual deletion handlers.
const saved = { useState: React.useState, useRef: React.useRef, useEffect: React.useEffect, useLayoutEffect: React.useLayoutEffect };
const slots = []; let cursor = 0, images = [original, second];
React.useState = initial => { const index = cursor++; if (!(index in slots)) slots[index] = typeof initial === "function" ? initial() : initial; return [slots[index], update => { slots[index] = typeof update === "function" ? update(slots[index]) : update; }]; };
React.useRef = initial => { const index = cursor++; if (!(index in slots)) slots[index] = { current: initial }; return slots[index]; };
React.useEffect = React.useLayoutEffect = () => {};
try {
  const { DocumentImageCanvas } = load("src/components/DocumentImageCanvas.tsx");
  const render = () => { cursor = 0; const tree = DocumentImageCanvas({ images, onChange: next => { images = next; }, children: "Documento" }); find(tree, node => node.props?.className === "document-image-canvas").ref.current = { getBoundingClientRect: () => ({ width: 540, height: 800, top: 0, left: 0 }) }; return tree; };
  const photo = () => find(render(), node => node.key === "photo-a");
  const target = { closest: () => null, focus() {}, setPointerCapture() {} };
  const pointer = (type, x, y) => ({ type, button: 0, pointerId: 1, clientX: x, clientY: y, target, currentTarget: target, preventDefault() {}, stopPropagation() {} });
  photo().props.onPointerDown(pointer("pointerdown", 300, 100));
  photo().props.onPointerMove(pointer("pointermove", 180, 200));
  assert.equal(images[0], original, "Dragging should not persist every animation frame");
  photo().props.onPointerUp(pointer("pointerup", 180, 200));
  assert.notEqual(images[0].x, original.x); assert.equal(images[0].anchor, "header");
  const widthBefore = images[0].width;
  const handle = () => find(render(), node => node.props?.["aria-label"] === "Cambiar tamaño de Foto de prueba");
  handle().props.onPointerDown(pointer("pointerdown", 0, 0)); handle().props.onPointerMove(pointer("pointermove", 54, 27)); handle().props.onPointerUp(pointer("pointerup", 54, 27));
  assert.ok(images[0].width > widthBefore); assert.equal(images[0].pixelWidth / images[0].pixelHeight, 2);
  const beforeCancel = images[0];
  photo().props.onPointerDown(pointer("pointerdown", 0, 0)); photo().props.onPointerMove(pointer("pointermove", 60, 60)); photo().props.onPointerCancel(pointer("pointercancel", 60, 60));
  assert.equal(images[0], beforeCancel);
  const focus = {};
  photo().props.onKeyDown({ key: "ArrowLeft", shiftKey: false, target: focus, currentTarget: focus, preventDefault() {} });
  assert.ok(images[0].x < beforeCancel.x);
  find(render(), node => node.props?.["aria-label"] === "Eliminar Foto de prueba").props.onClick();
  assert.deepEqual(images, [second], "Deleting the selected photo must preserve other images");
  const other = find(render(), node => node.key === "photo-b");
  other.props.onKeyDown({ key: "Delete", target: focus, currentTarget: focus, preventDefault() {} });
  assert.deepEqual(images, []);
} finally { Object.assign(React, saved); }

const storage = new Map();
global.localStorage = { getItem: key => storage.get(key) ?? null, setItem: (key, value) => storage.set(key, value) };
const { updateQuoteProposal, saveQuoteLocally } = load("src/services/quoteDraftService.ts");
const draft = { title: "Documento de prueba", objective: "Objetivo registrado", specificObjectives: [], methodology: "Metodología registrada", expectedImpact: "", legalReference: "Referencia registrada", requirements: [], phases: [], images: [moved] };
const quote = { codigo_consecutivo: "IMAGE-TEST", propuesta_tecnica_payload: {} };
saveQuoteLocally(updateQuoteProposal(quote, draft));
assert.equal(JSON.parse(storage.get("siggy_v45_cotizaciones"))[0].document_images[0].anchor, "methodology");
saveQuoteLocally(updateQuoteProposal(quote, { ...draft, images: [] }));
assert.deepEqual(JSON.parse(storage.get("siggy_v45_cotizaciones"))[0].document_images, []);

const fixture = load("tests/fixtures/enterprise.ts");
const { generateBinaryPdfSalida1A } = load("src/services/pdfVectorCompiler.ts");
const input = { consecutivo: "IMAGE-TEST", canal: "ARL_SURA", empresaNombre: "Empresa de prueba", empresaNit: "TEST", municipioDestino: "Lugar registrado", aforo: 10, duracionHoras: 2, espacio: "ABIERTO", dinamica: fixture.BANCO_RAG_SEED[0], cronogramaEscalado: fixture.BANCO_RAG_SEED[0].fases_cronograma, notasMetodologicas: "Metodologia de prueba para comprobar la imagen.", insumosIncluidos: [], zonaTransporte: fixture.ZONAS_TRANSPORTE_SEED[0], facilitador: fixture.FACILITADORES_PILA_SEED[0] };
const initialPdf = generateBinaryPdfSalida1A({ ...input, images: [original] });
const movedForPdf = { ...moved, anchor: "appendix", x: .1, y: .025, width: .4 };
const movedPdf = generateBinaryPdfSalida1A({ ...input, images: [movedForPdf] });
const removedPdf = generateBinaryPdfSalida1A({ ...input, images: [] });
const landscapePdf = generateBinaryPdfSalida1A({ ...input, images: [movedForPdf], orientation: "landscape" });
const text = new TextDecoder().decode(initialPdf), changed = new TextDecoder().decode(movedPdf);
assert.ok(text.includes("/Subtype /Image")); assert.ok(text.includes("/Im1 Do"));
assert.ok(!new TextDecoder().decode(removedPdf).includes("/Subtype /Image"));
assert.notEqual(text.match(/q [^\n]+\/Im1 Do Q/)[0], changed.match(/q [^\n]+\/Im1 Do Q/)[0]);
assert.ok(new TextDecoder().decode(landscapePdf).includes("/MediaBox [0 0 792 612]"));
for (const bytes of [initialPdf, movedPdf, removedPdf, landscapePdf]) {
  const pdf = new TextDecoder().decode(bytes), xref = Number(pdf.match(/startxref\n(\d+)/)[1]);
  assert.equal(Buffer.from(bytes).subarray(xref, xref + 4).toString(), "xref");
  for (const entry of pdf.matchAll(/(\d{10}) 00000 n /g)) assert.ok(/\d+ 0 obj/.test(Buffer.from(bytes).subarray(Number(entry[1]), Number(entry[1]) + 12).toString()));
}
if (process.argv.includes("--write-pdfs")) {
  fs.mkdirSync("tmp/pdfs", { recursive: true });
  for (const [name, bytes] of [["image-initial", initialPdf], ["image-moved", movedPdf], ["image-removed", removedPdf], ["image-landscape", landscapePdf]]) fs.writeFileSync(`tmp/pdfs/${name}.pdf`, bytes);
}
console.log("Document image checks passed: free dragging, resizing, bounds, cancellation, keyboard controls, individual deletion, persistence, JPEG embedding and PDF positions.");
})().catch(error => { console.error(error); process.exitCode = 1; });
