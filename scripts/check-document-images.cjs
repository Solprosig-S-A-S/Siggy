const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const Module = require("node:module");
const esbuild = require("esbuild");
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
const { prepareDocumentImage } = load("src/services/documentImageService.ts");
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
const moved = { ...original, anchor: "methodology", x: .25, y: .1, width: .3 };

const storage = new Map();
global.localStorage = { getItem: key => storage.get(key) ?? null, setItem: (key, value) => storage.set(key, value), removeItem: key => storage.delete(key) };
const { setAccountScope, appStorage } = load("src/lib/accountStorage.ts");
setAccountScope("test-account", "admin_operaciones");
const { updateQuoteProposal, saveQuoteLocally } = load("src/services/quoteDraftService.ts");
const draft = { title: "Documento de prueba", objective: "Objetivo registrado", specificObjectives: [], methodology: "Metodología registrada", expectedImpact: "", legalReference: "Referencia registrada", requirements: [], phases: [], images: [moved] };
const quote = { codigo_consecutivo: "IMAGE-TEST", propuesta_tecnica_payload: {} };
saveQuoteLocally(updateQuoteProposal(quote, draft));
assert.equal(JSON.parse(appStorage.getItem("siggy_v45_cotizaciones"))[0].document_images[0].anchor, "methodology");
saveQuoteLocally(updateQuoteProposal(quote, { ...draft, images: [] }));
assert.deepEqual(JSON.parse(appStorage.getItem("siggy_v45_cotizaciones"))[0].document_images, []);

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
console.log("Document image checks passed: upload validation, JPEG preparation, persistence, removal, PDF coordinates and binary cross-references.");
})().catch(error => { console.error(error); process.exitCode = 1; });
