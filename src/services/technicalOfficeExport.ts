const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[i] = c >>> 0;
  }
  return table;
})();

function crc32(bytes: Uint8Array): number {
  let crc = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) {
    crc = CRC_TABLE[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

const textEncoder = new TextEncoder();

export function createStoredZip(
  entries: Array<{ name: string; content: string | Uint8Array }>,
): Uint8Array {
  const localParts: Uint8Array[] = [];
  const centralParts: Uint8Array[] = [];
  let offset = 0;

  for (const entry of entries) {
    const nameBytes = textEncoder.encode(entry.name);
    const dataBytes =
      typeof entry.content === "string"
        ? textEncoder.encode(entry.content)
        : entry.content;
    const crc = crc32(dataBytes);
    const size = dataBytes.length;

    const localHeader = new Uint8Array(30 + nameBytes.length);
    const lv = new DataView(localHeader.buffer);
    lv.setUint32(0, 0x04034b50, true);
    lv.setUint16(4, 20, true);
    lv.setUint16(6, 0x0800, true); // UTF-8
    lv.setUint16(8, 0, true); // STORE
    lv.setUint16(10, 0, true);
    lv.setUint16(12, 0x5421, true);
    lv.setUint32(14, crc, true);
    lv.setUint32(18, size, true);
    lv.setUint32(22, size, true);
    lv.setUint16(26, nameBytes.length, true);
    lv.setUint16(28, 0, true);
    localHeader.set(nameBytes, 30);

    localParts.push(localHeader, dataBytes);

    const centralHeader = new Uint8Array(46 + nameBytes.length);
    const cv = new DataView(centralHeader.buffer);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(4, 20, true);
    cv.setUint16(6, 20, true);
    cv.setUint16(8, 0x0800, true);
    cv.setUint16(10, 0, true);
    cv.setUint16(12, 0, true);
    cv.setUint16(14, 0x5421, true);
    cv.setUint32(16, crc, true);
    cv.setUint32(20, size, true);
    cv.setUint32(24, size, true);
    cv.setUint16(28, nameBytes.length, true);
    cv.setUint16(30, 0, true);
    cv.setUint16(32, 0, true);
    cv.setUint16(34, 0, true);
    cv.setUint16(36, 0, true);
    cv.setUint32(38, 0, true);
    cv.setUint32(42, offset, true);
    centralHeader.set(nameBytes, 46);
    centralParts.push(centralHeader);

    offset += localHeader.length + dataBytes.length;
  }

  const centralSize = centralParts.reduce((s, p) => s + p.length, 0);
  const eocd = new Uint8Array(22);
  const ev = new DataView(eocd.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(4, 0, true);
  ev.setUint16(6, 0, true);
  ev.setUint16(8, entries.length, true);
  ev.setUint16(10, entries.length, true);
  ev.setUint32(12, centralSize, true);
  ev.setUint32(16, offset, true);
  ev.setUint16(20, 0, true);

  const totalSize = offset + centralSize + eocd.length;
  const out = new Uint8Array(totalSize);
  let pos = 0;
  for (const part of localParts) {
    out.set(part, pos);
    pos += part.length;
  }
  for (const part of centralParts) {
    out.set(part, pos);
    pos += part.length;
  }
  out.set(eocd, pos);
  return out;
}

const xmlEscape = (v: unknown): string =>
  String(v ?? "")
    .replace(/[\x00-\x08\x0B\x0C\x0E-\x1F]/g, " ")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");

function colLetter(index: number): string {
  let n = index + 1;
  let s = "";
  while (n > 0) {
    const rem = (n - 1) % 26;
    s = String.fromCharCode(65 + rem) + s;
    n = Math.floor((n - 1) / 26);
  }
  return s;
}

export interface XlsxCellInput {
  value?: string | number | null;
  formula?: string;
  header?: boolean;
  bold?: boolean;
  currency?: boolean;
  percent?: boolean;
}

export interface XlsxSheetInput {
  name: string;
  freezeRows?: number;
  freezeColumns?: number;
  filterRange?: string;
  rows: Array<Array<XlsxCellInput | string | number | null | undefined>>;
}

function normalizeCell(
  raw: XlsxCellInput | string | number | null | undefined,
): XlsxCellInput {
  if (raw === null || raw === undefined) return { value: "" };
  if (typeof raw === "string" || typeof raw === "number") return { value: raw };
  return raw;
}

export function buildXlsxBytes(sheets: XlsxSheetInput[]): Uint8Array {
  const safeSheets = sheets.map((s, idx) => ({
    name:
      (s.name || `Hoja${idx + 1}`)
        .replace(/[\\/?*[\]:]/g, " ")
        .trim()
        .slice(0, 31) || `Hoja${idx + 1}`,
    rows: s.rows,
    freezeRows: s.freezeRows ?? 0,
    freezeColumns: s.freezeColumns ?? 0,
    filterRange: s.filterRange,
  }));

  const files: Array<{ name: string; content: string }> = [
    {
      name: "[Content_Types].xml",
      content: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
  <Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>
  ${safeSheets
    .map(
      (_, i) =>
        `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`,
    )
    .join("")}
</Types>`,
    },
    {
      name: "_rels/.rels",
      content: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>
</Relationships>`,
    },
    {
      name: "xl/workbook.xml",
      content: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <sheets>
    ${safeSheets
      .map(
        (s, i) =>
          `<sheet name="${xmlEscape(s.name)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`,
      )
      .join("")}
  </sheets>
</workbook>`,
    },
    {
      name: "xl/_rels/workbook.xml.rels",
      content: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  ${safeSheets
    .map(
      (_, i) =>
        `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`,
    )
    .join("")}
  <Relationship Id="rId${safeSheets.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>
</Relationships>`,
    },
    {
      name: "xl/styles.xml",
      content: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <numFmts count="2">
    <numFmt numFmtId="164" formatCode="$#,##0"/>
    <numFmt numFmtId="165" formatCode="0.0%"/>
  </numFmts>
  <fonts count="3">
    <font><sz val="10"/><name val="Calibri"/><color rgb="FF1E293B"/></font>
    <font><b/><sz val="10"/><name val="Calibri"/><color rgb="FF0B1F3A"/></font>
    <font><b/><sz val="10"/><name val="Calibri"/><color rgb="FFFFFFFF"/></font>
  </fonts>
  <fills count="4">
    <fill><patternFill patternType="none"/></fill>
    <fill><patternFill patternType="gray125"/></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FF0B1F3A"/></patternFill></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FFF1F5F9"/></patternFill></fill>
  </fills>
  <borders count="2">
    <border><left/><right/><top/><bottom/><diagonal/></border>
    <border>
      <left style="thin"><color rgb="FFCBD5E1"/></left>
      <right style="thin"><color rgb="FFCBD5E1"/></right>
      <top style="thin"><color rgb="FFCBD5E1"/></top>
      <bottom style="thin"><color rgb="FFCBD5E1"/></bottom>
      <diagonal/>
    </border>
  </borders>
  <cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
  <cellXfs count="6">
    <xf numFmtId="0" fontId="0" fillId="0" borderId="1" applyBorder="1" applyAlignment="1"><alignment wrapText="1" vertical="top"/></xf>
    <xf numFmtId="0" fontId="2" fillId="2" borderId="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment wrapText="1" vertical="center"/></xf>
    <xf numFmtId="0" fontId="1" fillId="3" borderId="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment wrapText="1" vertical="center"/></xf>
    <xf numFmtId="164" fontId="0" fillId="0" borderId="1" applyNumberFormat="1" applyBorder="1"/>
    <xf numFmtId="164" fontId="1" fillId="3" borderId="1" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1"/>
    <xf numFmtId="165" fontId="1" fillId="0" borderId="1" applyNumberFormat="1" applyFont="1" applyBorder="1"/>
  </cellXfs>
</styleSheet>`,
    },
  ];

  safeSheets.forEach((sheet, idx) => {
    const maxCols = Math.max(
      1,
      ...sheet.rows.map((r) => (r ? r.length : 0)),
    );
    const colWidths = Array.from({ length: maxCols }, (_, c) => {
      let longest = 14;
      for (const r of sheet.rows) {
        const cell = normalizeCell(r[c]);
        const len = String(cell.value ?? "").length;
        if (len > longest) longest = len;
      }
      return Math.min(48, Math.max(12, longest + 3));
    });

    const rowsXml = sheet.rows
      .map((row, rIdx) => {
        const rNum = rIdx + 1;
        const cellsXml = row
          .map((raw, cIdx) => {
            const cell = normalizeCell(raw);
            const ref = `${colLetter(cIdx)}${rNum}`;
            let style = 0;
            if (cell.header) style = 1;
            else if (cell.currency && cell.bold) style = 4;
            else if (cell.currency) style = 3;
            else if (cell.percent) style = 5;
            else if (cell.bold) style = 2;

            if (cell.formula) {
              const cached =
                typeof cell.value === "number" && Number.isFinite(cell.value)
                  ? `<v>${cell.value}</v>`
                  : "";
              return `<c r="${ref}" s="${style}"><f>${xmlEscape(cell.formula.replace(/^=/, ""))}</f>${cached}</c>`;
            }
            if (typeof cell.value === "number" && Number.isFinite(cell.value)) {
              return `<c r="${ref}" s="${style}"><v>${cell.value}</v></c>`;
            }
            const strVal = String(cell.value ?? "");
            return `<c r="${ref}" t="inlineStr" s="${style}"><is><t xml:space="preserve">${xmlEscape(strVal)}</t></is></c>`;
          })
          .join("");
        return `<row r="${rNum}">${cellsXml}</row>`;
      })
      .join("");

    files.push({
      name: `xl/worksheets/sheet${idx + 1}.xml`,
      content: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  ${sheet.freezeRows ? `<sheetViews><sheetView workbookViewId="0"><pane xSplit="${sheet.freezeColumns}" ySplit="${sheet.freezeRows}" topLeftCell="${colLetter(sheet.freezeColumns)}${sheet.freezeRows + 1}" activePane="bottomRight" state="frozen"/></sheetView></sheetViews>` : ""}
  <cols>
    ${colWidths
      .map(
        (w, i) =>
          `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`,
      )
      .join("")}
  </cols>
  <sheetData>${rowsXml}</sheetData>
  ${sheet.filterRange ? `<autoFilter ref="${xmlEscape(sheet.filterRange)}"/>` : ""}
</worksheet>`,
    });
  });

  return createStoredZip(files);
}

export interface DocxSection {
  heading: string;
  paragraphs?: string[];
  table?: {
    headers: string[];
    rows: string[][];
  };
}

export interface DocxOfficialInput {
  code: string;
  version: string;
  validity: string;
  title: string;
  metaRows: Array<[string, string, string?, string?]>;
  sections: DocxSection[];
  signLeftTitle?: string;
  signLeftBody?: string;
  signRightTitle?: string;
  signRightBody?: string;
}

function wParagraph(
  text: string,
  opts?: { bold?: boolean; sizeHalfPt?: number; color?: string; align?: string },
): string {
  const lines = String(text ?? "").split(/\r?\n/);
  const runs = lines
    .map(
      (line, i) =>
        `${i > 0 ? "<w:br/>" : ""}<w:t xml:space="preserve">${xmlEscape(line)}</w:t>`,
    )
    .join("");
  const rPr = [
    opts?.bold ? "<w:b/>" : "",
    opts?.sizeHalfPt ? `<w:sz w:val="${opts.sizeHalfPt}"/><w:szCs w:val="${opts.sizeHalfPt}"/>` : "<w:sz w:val=\"20\"/><w:szCs w:val=\"20\"/>",
    opts?.color ? `<w:color w:val="${opts.color}"/>` : "<w:color w:val=\"1E293B\"/>",
  ].join("");
  const pPr = opts?.align ? `<w:pPr><w:jc w:val="${opts.align}"/><w:spacing w:after="60"/></w:pPr>` : "<w:pPr><w:spacing w:after=\"60\"/></w:pPr>";
  return `<w:p>${pPr}<w:r><w:rPr>${rPr}</w:rPr>${runs}</w:r></w:p>`;
}

function wTable(
  rows: Array<Array<{ text: string; bold?: boolean; fill?: string; color?: string; align?: string }>>,
  colWidthsTwips: number[],
  repeatHeader = false,
): string {
  const borders = `<w:tblBorders>
    <w:top w:val="single" w:sz="6" w:space="0" w:color="0B1F3A"/>
    <w:left w:val="single" w:sz="6" w:space="0" w:color="0B1F3A"/>
    <w:bottom w:val="single" w:sz="6" w:space="0" w:color="0B1F3A"/>
    <w:right w:val="single" w:sz="6" w:space="0" w:color="0B1F3A"/>
    <w:insideH w:val="single" w:sz="4" w:space="0" w:color="CBD5E1"/>
    <w:insideV w:val="single" w:sz="4" w:space="0" w:color="CBD5E1"/>
  </w:tblBorders>`;
  const grid = `<w:tblGrid>${colWidthsTwips.map((w) => `<w:gridCol w:w="${w}"/>`).join("")}</w:tblGrid>`;
  const trs = rows
    .map(
      (row, index) => `<w:tr>${repeatHeader && index === 0 ? "<w:trPr><w:tblHeader/></w:trPr>" : ""}${row
        .map((cell, idx) => {
          const w = colWidthsTwips[idx] || 2200;
          const shd = cell.fill ? `<w:shd w:val="clear" w:color="auto" w:fill="${cell.fill}"/>` : "";
          return `<w:tc><w:tcPr><w:tcW w:w="${w}" w:type="dxa"/>${shd}<w:tcMar><w:top w:w="80" w:type="dxa"/><w:left w:w="100" w:type="dxa"/><w:bottom w:w="80" w:type="dxa"/><w:right w:w="100" w:type="dxa"/></w:tcMar></w:tcPr>${wParagraph(
            cell.text,
            {
              bold: cell.bold,
              color: cell.color || (cell.fill === "0B1F3A" ? "FFFFFF" : "1E293B"),
              align: cell.align,
              sizeHalfPt: 19,
            },
          )}</w:tc>`;
        })
        .join("")}</w:tr>`,
    )
    .join("");
  return `<w:tbl><w:tblPr><w:tblW w:w="${colWidthsTwips.reduce((a, b) => a + b, 0)}" w:type="dxa"/><w:tblLayout w:type="fixed"/>${borders}</w:tblPr>${grid}${trs}</w:tbl>`;
}

export function buildDocxBytes(input: DocxOfficialInput): Uint8Array {
  const landscape = input.sections.some((section) => (section.table?.headers.length || 0) > 6);
  const totalWidth = landscape ? 13840 : 9600;
  const quarter = Math.floor(totalWidth / 4);
  const headerTable = wTable(
    [
      [
        { text: "SOLPROSIG S.A.S.\nSistema Integrado de Gestión", bold: true, align: "center" },
        { text: input.title, bold: true, align: "center" },
        {
          text: `CÓDIGO: ${input.code}\nVERSIÓN: ${input.version}\nVIGENCIA: ${input.validity}`,
          bold: true,
        },
      ],
    ],
    [quarter, totalWidth - quarter * 2, quarter],
  );

  const metaTableRows = input.metaRows.map((row) =>
    row.length === 4 && row[2] !== undefined
      ? [
          { text: row[0], bold: true, fill: "F1F5F9" },
          { text: row[1] },
          { text: row[2] || "", bold: true, fill: "F1F5F9" },
          { text: row[3] || "" },
        ]
      : [
          { text: row[0], bold: true, fill: "F1F5F9" },
          { text: row[1] },
        ],
  );
  const metaTable =
    metaTableRows.length > 0
      ? wTable(
          metaTableRows,
          metaTableRows[0].length === 4 ? [quarter, quarter, quarter, totalWidth - quarter * 3] : [quarter, totalWidth - quarter],
        )
      : "";

  const sectionXml = input.sections
    .map((sec) => {
      const head = wParagraph(sec.heading.toUpperCase(), {
        bold: true,
        sizeHalfPt: 22,
        color: "0B1F3A",
      });
      const paras = (sec.paragraphs || []).map((p) => wParagraph(p)).join("");
      let tbl = "";
      if (sec.table && sec.table.headers.length > 0) {
        const colCount = sec.table.headers.length;
        const wEach = Math.floor(totalWidth / colCount);
        const widths = Array.from({ length: colCount }, () => wEach);
        const tRows = [
          sec.table.headers.map((h) => ({
            text: h,
            bold: true,
            fill: "0B1F3A",
            color: "FFFFFF",
          })),
          ...sec.table.rows.map((r) =>
            r.map((val) => ({ text: val })),
          ),
        ];
        tbl = wTable(tRows, widths, true);
      }
      return `${wParagraph("")}${head}${paras}${tbl}`;
    })
    .join("");

  const signTable =
    input.signLeftTitle || input.signRightTitle
      ? `${wParagraph("")}${wTable(
          [
            [
              {
                text: `${input.signLeftTitle || "FIRMA CLIENTE / EMPRESA USUARIA"}\n\n${input.signLeftBody || "Nombre / Cargo: ________________________"}`,
              },
              {
                text: `${input.signRightTitle || "FIRMA SOLPROSIG S.A.S."}\n\n${input.signRightBody || "Consultor / Director: ____________________"}`,
              },
            ],
          ],
          [totalWidth / 2, totalWidth / 2],
        )}`
      : "";

  const documentXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:body>
    ${headerTable}
    ${wParagraph("")}
    ${metaTable}
    ${sectionXml}
    ${signTable}
    <w:sectPr>
      <w:pgSz w:w="${landscape ? 15840 : 12240}" w:h="${landscape ? 12240 : 15840}"${landscape ? ' w:orient="landscape"' : ""}/>
      <w:pgMar w:top="1000" w:right="1000" w:bottom="1000" w:left="1000" w:header="700" w:footer="700" w:gutter="0"/>
    </w:sectPr>
  </w:body>
</w:document>`;

  return createStoredZip([
    {
      name: "[Content_Types].xml",
      content: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
</Types>`,
    },
    {
      name: "_rels/.rels",
      content: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
</Relationships>`,
    },
    {
      name: "word/_rels/document.xml.rels",
      content: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"></Relationships>`,
    },
    { name: "word/document.xml", content: documentXml },
  ]);
}
