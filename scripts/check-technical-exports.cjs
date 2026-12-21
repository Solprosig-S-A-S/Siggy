const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

// Exercises downloaded bytes, official form persistence and document versioning.
// All fixtures and generated files are isolated from operational data and Supabase.
module.exports = async function checkTechnicalExports({ load, data, apply, actor }) {
  const formats = load("src/services/technicalOfficialFormats.ts");
  const exporter = load("src/services/technicalExportService.ts");
  const base = data.documents[0];
  const values = { ...formats.defaultGps003PreviaState(), audInternaRev: "", audInternaCom: "Hallazgo A\nHallazgo B | <texto>", audInternaAcc: "Acción uno\nAcción dos", accidDetalle: "Sin eventos\nVerificación específica" };
  const encoded = formats.serializeGps003PreviaText(values);
  const previa = { ...base, id: crypto.randomUUID(), status: "draft", previousVersionId: null, type: "arl_attachment", title: `${formats.GPS_003_PREVIA_DOC_PREFIX} Prueba aislada`, summary: encoded.summary, results: encoded.results, templateName: formats.OFFICIAL_TECHNICAL_FORMATS["GPS-FOR-003"].fullLabel };
  assert.deepEqual(formats.parseGps003PreviaFromDocuments([previa]).state, values, "Text drafts preserve empty and multiline values");
  previa.officialFormData = { format: "GPS-FOR-003", values };
  const rows = formats.GPS_FOR_009_OFFER_CHARACTERISTICS_DEFAULT.map((r, index) => ({ ...r, monthlyQuantity: index + 2.5, totalQuantity: index + 18, observation: "Dato | con separador\ny salto de línea" }));
  const offer = { ...previa, id: crypto.randomUUID(), title: `${formats.GPS_009_OFFER_DOC_PREFIX} Prueba aislada`, templateName: formats.OFFICIAL_TECHNICAL_FORMATS["GPS-FOR-009"].fullLabel, results: formats.serializeGps009OfferRows(rows), officialFormData: { format: "GPS-FOR-009", rows } };
  assert.deepEqual(formats.parseGps009OfferFromDocuments([offer]).rows, rows);
  assert.deepEqual(formats.parseGps009OfferFromDocuments([{ ...offer, officialFormData: undefined }]).rows, rows);
  let saved = apply(data, { type: "document", item: previa }, actor);
  saved = apply(saved, { type: "document", item: offer }, actor);
  saved = apply(saved, { type: "document", item: { ...previa, officialFormData: { format: "GPS-FOR-003", values: { ...values, audInternaRev: "Revisión recuperada" } } } }, actor);
  assert.equal(saved.documents.filter((d) => d.id === previa.id).length, 1, "Re-saving updates the draft instead of duplicating documents");
  assert.equal(formats.parseGps003PreviaFromDocuments(saved.documents).state.audInternaRev, "Revisión recuperada");
  assert.throws(() => apply(saved, { type: "document", item: { ...offer, officialFormData: { format: "GPS-FOR-009", rows: [{ ...rows[0], monthlyQuantity: -1 }] } } }, actor), /Cantidad mensual/);
  const older = { ...previa, version: 9, officialFormData: { format: "GPS-FOR-003", values: { ...values, audInternaRev: "Versión anterior aprobada" } } };
  const newer = { ...previa, id: crypto.randomUUID(), previousVersionId: older.id, version: 10 };
  assert.equal(formats.parseGps003PreviaFromDocuments([older, newer]).doc.id, newer.id);
  const legacy = { ...previa, officialFormData: undefined, summary: "1. ÚLTIMA AUDITORÍA INTERNA (Sí): Hallazgo histórico\n2. ÚLTIMA AUDITORÍA EXTERNA (No): Sin auditoría\n3. ACCIDENTALIDAD (Sede): Sin accidentes", results: "ACCIONES DE CUIDADO — AUDITORÍA INTERNA:\n• Revisar\n\nACCIONES DE CUIDADO — AUDITORÍA EXTERNA:\n• Programar\n\nDETALLE DE ACCIDENTALIDAD Y CENTROS DE TRABAJO:\n• Verificar\n\nRESUMEN PDT: PROG 1 h" };
  assert.equal(formats.parseGps003PreviaFromDocuments([legacy]).state.audInternaCom, "Hallazgo histórico");
  assert.equal(formats.parseGps003PreviaFromDocuments([legacy]).state.accidDetalle, "Verificar");

  const downloads = [];
  const originalDocument = globalThis.document;
  const originalURL = globalThis.URL;
  let lastBlob;
  globalThis.document = { createElement: () => ({ download: "", click() { downloads.push({ name: this.download, blob: lastBlob }); } }) };
  globalThis.URL = { createObjectURL(blob) { lastBlob = blob; return "blob:isolated-export"; }, revokeObjectURL() {} };
  const output = path.resolve("tmp/technical-export-checks");
  fs.mkdirSync(output, { recursive: true });
  try {
    const report = { id: crypto.randomUUID(), title: "Corte de prueba", cadence: "monthly", from: "2027-01-01", to: "2027-01-31", scope: "Alcance de prueba", results: "Resultados de prueba", obstacles: "Obstáculos de prueba", contributors: [], status: "draft" };
    for (const format of ["html", "xlsx", "docx"]) {
      exporter.exportTechnicalPdtCronogramaGps003(saved, format);
      exporter.exportTechnicalActivityManagementGps011(saved, format);
      exporter.exportTechnicalFinancialControlGps009(saved, { valorAntesIva: 12345678, numeroMeses: 3, horasMesOperativa: 21, horasAdministrativasMes: 4, suveniresComisiones: 10000 }, format);
      exporter.exportTechnicalReport(saved, report, format);
      for (const type of ["visit_record", "weekly_report", "deliverable", "final_report", "arl_attachment"]) {
        const template = formats.buildOfficialDocumentTemplateContent(type);
        exporter.exportTechnicalDocumentOfficial(saved, { ...base, type, ...template }, format);
      }
      exporter.exportTechnicalDocumentOfficial(saved, offer, format);
    }
    for (let index = 0; index < downloads.length; index++) {
      const item = downloads[index];
      const bytes = Buffer.from(await item.blob.arrayBuffer());
      fs.writeFileSync(path.join(output, `${index}-${item.name}`), bytes);
      if (item.name.endsWith(".html")) {
        assert.ok(bytes.toString().includes("<!doctype html>"));
        continue;
      }
      const entries = readStoredZip(bytes);
      assert.ok(entries.has("[Content_Types].xml"));
      assert.ok(entries.has("_rels/.rels"));
      if (item.name.endsWith(".xlsx")) {
        assert.ok(entries.has("xl/workbook.xml"));
        assert.ok(entries.has("xl/worksheets/sheet1.xml"));
      } else assert.ok(entries.has("word/document.xml"));
      if (/^GPS-FOR-003_/.test(item.name) && !/Oficial/.test(item.name)) {
        const content = [...entries.values()].join("");
        if (item.name === "GPS-FOR-003_" + saved.core.company.replace(/[^\w-]+/g, "_") + "." + item.name.split(".").at(-1))
          assert.ok(content.includes("Revisión recuperada"));
      }
      if (/^GPS-FOR-009_/.test(item.name)) {
        assert.ok([...entries.values()].join("").includes("2.5"), "Exports use saved offer quantities");
        if (item.name.endsWith(".xlsx") && entries.has("xl/worksheets/sheet5.xml")) {
          assert.ok(entries.get("xl/worksheets/sheet1.xml").includes("12345678"));
          assert.ok(entries.get("xl/worksheets/sheet1.xml").includes("<f>ROUND(B3*B4/100,0)</f>"));
        }
      }
    }
    assert.equal(downloads.length, 30);
    for (const [index, sheet, col] of [[10, 2, "F"], [11, 1, "D"]]) {
      const zip = readStoredZip(Buffer.from(await downloads[index].blob.arrayBuffer()));
      const xml = zip.get("xl/worksheets/sheet" + sheet + ".xml");
      assert.ok(xml.includes("<f>SUMIFS(" + col + "10:"));
      assert.ok(xml.includes("MAX(0,A8-B8)") && xml.includes("IF(A8&gt;0,ROUND("));
      assert.ok(xml.includes('<autoFilter ref=') && xml.includes('state="frozen"'));
      assert.ok(!xml.includes("#REF!") && !xml.includes("#DIV/0!"));
      assert.ok(![...zip.keys()].some((key) => key.includes("externalLinks")));
    }
    const pass = formats.authorizedBudget({ base: 1250000, vat: 62500, withholding_pct: 4, hours: 8, resource: 1000000 });
    const withExpenses = { ...saved, periods: [{
      ...saved.periods[0], month: "2027-01", approved: true, authorizedAmount: pass.resource, reserveAmount: 50000,
      fixedCosts: 150000, expenseLines: [{ label: "0012", quantity: 2, amount: 75000 }],
    }] };
    exporter.exportTechnicalFinancialControlGps009(withExpenses, {
      valorAntesIva: 1, retencionPct: 99, numeroMeses: 3, horasMesOperativa: 20, imprevistoPct: 5,
    }, "xlsx", pass);
    const passBytes = Buffer.from(await downloads.at(-1).blob.arrayBuffer());
    fs.writeFileSync(path.join(output, "pass-009.xlsx"), passBytes);
    const zip = readStoredZip(passBytes);
    const xml = zip.get("xl/worksheets/sheet1.xml");
    const consultants = zip.get("xl/worksheets/sheet2.xml");
    assert.ok(consultants.includes("PAGADO SOBRE LO APROBADO POR ASIGNACIÓN"));
    assert.match(consultants, /r="I3" s="0"><v>\d/);
    for (const [address, expected] of [["B3",1250000], ["B5",62500], ["B7",4], ["B14",1000000], ["B24",8]]) {
      assert.ok(xml.includes(`r="${address}" s="0"><v>${expected}</v>`));
    }
    assert.ok(xml.includes("IF(B19&gt;0,B24/B19,0)"));
    assert.ok(xml.includes("ROUNDDOWN(B18/B24,0)"));
    assert.ok(zip.get("xl/worksheets/sheet6.xml").includes("SUM(E$3:E3)"));
    assert.ok(zip.get("xl/worksheets/sheet5.xml").includes("SUMIF(&apos;Gastos previstos&apos;!"));
    assert.ok(zip.get("xl/worksheets/sheet6.xml").includes("SUMIFS(&apos;Recurso mensual&apos;!"));
    assert.ok(zip.get("xl/worksheets/sheet7.xml").includes("0012"));
    assert.ok(zip.get("xl/worksheets/sheet7.xml").includes("<f>C3*D3</f>"));
    const empty = { ...saved, assignments: [], activities: [], executions: [] };
    exporter.exportTechnicalPdtCronogramaGps003(empty, "xlsx");
    exporter.exportTechnicalActivityManagementGps011(empty, "xlsx");
    for (const [index, sheet] of [[31, 2], [32, 1]]) {
      const bytes = Buffer.from(await downloads[index].blob.arrayBuffer());
      const xml = readStoredZip(bytes).get("xl/worksheets/sheet" + sheet + ".xml");
      assert.ok(xml.includes("<f>0</f><v>0</v>") && !xml.includes("10:"));
      fs.writeFileSync(path.join(output, "empty-" + sheet + ".xlsx"), bytes);
    }
    assert.equal(downloads.length, 33);
  } finally {
    globalThis.document = originalDocument;
    globalThis.URL = originalURL;
  }
  const service = load("src/services/technicalWorkflowService.ts");
  const originalFile = globalThis.File;
  globalThis.File ||= require("node:buffer").File;
  try {
    const initial = { data: saved, revision: 0, cloudRevision: 0, pending: [], source: "local" };
    const committed = await service.commitTechnicalCommand(initial, { type: "document", item: { ...previa, id: crypto.randomUUID(), attachments: [{ name: "GPS-FOR-003.html", url: "/_siggy/files/official/gps-for-003-generated.html" }] } }, actor, true);
    const document = committed.data.documents.at(-1);
    assert.ok(document.attachments[0].url.includes("/_siggy/files/"));
    assert.ok(!document.attachments[0].url.includes("/official/"), "Generated attachments are real persisted files");
    assert.ok(document.attachments[0].name.startsWith("GPS-FOR-003_SIGGY_"));
    const updated = await service.commitTechnicalCommand(committed, { type: "document", item: { ...document, summary: "Contenido corregido" } }, actor, true);
    assert.notEqual(updated.data.documents.at(-1).attachments[0].url, document.attachments[0].url, "Editing generated content creates a new file rather than overwriting evidence");
  } finally { globalThis.File = originalFile; }
  console.log("Native exports passed: 33 HTML/XLSX/DOCX downloads, valid ZIP parts, editable financial formulas, saved quantities, previous-information recovery and document drafts. Fixtures in tmp/technical-export-checks.");
};

function readStoredZip(bytes) {
  const entries = new Map();
  let offset = 0;
  while (offset + 30 <= bytes.length && bytes.readUInt32LE(offset) === 0x04034b50) {
    assert.equal(bytes.readUInt16LE(offset + 8), 0);
    const size = bytes.readUInt32LE(offset + 18), nameLength = bytes.readUInt16LE(offset + 26), extra = bytes.readUInt16LE(offset + 28);
    const start = offset + 30 + nameLength + extra;
    entries.set(bytes.subarray(offset + 30, offset + 30 + nameLength).toString(), bytes.subarray(start, start + size).toString());
    offset = start + size;
  }
  assert.equal(bytes.readUInt32LE(offset), 0x02014b50, "ZIP central directory exists");
  return entries;
}
