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
const { buildDocumentScene } = load("supabase/functions/_shared/documentLayout.ts");
const {documentOverlaps,markedLine,normalizeDocumentLayout}=load("supabase/functions/_shared/documentLayout.ts");
const design=normalizeDocumentLayout({technical:{pageOrder:[1,1,0,80],accent:"#005566",
  blocks:{title:{emphasis:{start:0,end:3,color:"#014526"}}},
  customTexts:[{id:"tabla",style:{graphic:"table"},text:"Uno\tDos\nTres\tCuatro"},
    {id:"pasos",style:{graphic:"flow"},text:"Primero\nSegundo"}]}});
const illustrated={...input,layout:design,notasMetodologicas:"Contenido largo y continuo. ".repeat(400)};
const composed=buildDocumentScene(illustrated,"technical");
assert.deepEqual(composed.order.slice(0,2),[1,0]);
const title=composed.blocks.find(b=>b.rootId==="title");
assert.equal(markedLine(title,title.lines[0],0).text.replace(/\s/g,""),title.lines[0].replace(/\s/g,"").slice(0,3));
assert.equal(composed.blocks.find(b=>b.rootId==="custom:tabla").art.shapes.length,4);
assert.ok(!documentOverlaps(composed).some(id=>id.startsWith("custom:")));
const designedPdf=new TextDecoder().decode(generateBinaryPdfSalida1A(illustrated));
const {styledRuns}=load("supabase/functions/_shared/documentLayout.ts");
const rich=normalizeDocumentLayout(design);
rich.technical.blocks.title.marks=[{start:0,end:3,kind:"highlight",color:"#fff1a5"},{start:2,end:5,kind:"color",color:"#ff0000"}];
const richPdf=new TextDecoder().decode(generateBinaryPdfSalida1A({...illustrated,layout:rich}));
assert.ok(richPdf.includes("1.0000 0.0000 0.0000 rg")&&richPdf.includes(" re f Q"));
const {applyDocumentTemplate}=load("src/services/documentLibraryService.ts");
const themed=applyDocumentTemplate(rich,{variant:"technical",accent:"#0c6743",blocks:{title:{bold:true}},orientation:"portrait"},"technical");
assert.equal(themed.technical.accent,"#0c6743");
assert.equal(themed.technical.blocks.title.marks.length,2);
assert.deepEqual(styledRuns("Prueba simple",{marks:[{kind:"bold",start:0,end:6,color:"#aa0000"},{kind:"color",start:6,end:12,color:"#bb0000"}]}).map(r=>r.text.trim()),["Prueba","simple"]);
assert.match(designedPdf,/\(Cuatro\) Tj/);
assert.match(designedPdf,/\(Segundo\) Tj/);
assert.ok(designedPdf.indexOf("Contenido largo")<designedPdf.indexOf("Empresa de prueba"));
const { generateBinaryPdfSalida1B } = load("src/services/pdfVectorCompiler.ts");
const reference = {...original,id:"ref-1",name:"Referencia externa · Imagen de prueba, Autor, CC BY-SA 4.0, https://commons.wikimedia.org/?curid=123"};
const mixed = {...input,images:[reference,original],liquidacion:{subtotalHonorarios:0,subtotalInsumos:0,costoTransporte:0,subtotalOperativo:0,margenPorcentaje:0,valorMargen:0,baseGravable:0,ivaPorcentaje:0,valorIva:0,totalPropuesta:0}};
for (const orientation of ["landscape","portrait"]){
  const data={...mixed,orientation,notasMetodologicas:"Texto de prueba. ".repeat(800)};
  const scene=buildDocumentScene(data,"technical");
  assert.equal(scene.blocks.find(b=>b.rootId==="section-methodology").page,scene.blocks.find(b=>b.rootId==="methodology").page);
  const credit=scene.blocks.find(b=>b.rootId==="credit-ref-1");
  const photo=scene.images.find(i=>i.id==="ref-1");
  assert.ok(credit&&photo&&credit.page===photo.page&&credit.y>photo.y+photo.height);
  assert.ok(credit.y+credit.height<scene.height-43);
  assert.ok(new TextDecoder().decode(generateBinaryPdfSalida1A(data)).includes("CC BY-SA"));
  const commercial=new TextDecoder().decode(generateBinaryPdfSalida1B(data));
  assert.equal(commercial.match(/\/Subtype \/Image/g)?.length,1);
  assert.ok(!commercial.includes("CC BY-SA")&&commercial.includes("/Im1 Do"));
}
assert.throws(()=>generateBinaryPdfSalida1A({...input,images:[{...reference,name:"Referencia propia · $450.000"}]}),/importes/);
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
