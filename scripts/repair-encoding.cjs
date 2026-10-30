// Repara doble codificación UTF-8/cp1252 causada por Set-Content de PowerShell 5
const fs = require("fs");
const file = process.argv[2];
let buf = fs.readFileSync(file);
if (buf[0] === 0xef && buf[1] === 0xbb && buf[2] === 0xbf) buf = buf.subarray(3);
const text = buf.toString("utf8");

// Mapa inverso windows-1252: caracter -> byte
const dec = new TextDecoder("windows-1252");
const rev = new Map();
for (let b = 0; b < 256; b++) rev.set(dec.decode(Uint8Array.of(b)), b);

const bytes = [];
let unmapped = 0;
for (const ch of text) {
  if (rev.has(ch)) bytes.push(rev.get(ch));
  else {
    unmapped++;
    for (const x of Buffer.from(ch, "utf8")) bytes.push(x);
  }
}
const fixed = Buffer.from(bytes).toString("utf8");
const bad = (fixed.match(/\uFFFD/g) || []).length;
console.log("chars sin mapa:", unmapped, "| caracteres de reemplazo:", bad, "| Ã restantes:", (fixed.match(/Ã/g) || []).length);
if (bad === 0) {
  fs.writeFileSync(file, fixed, "utf8");
  console.log("Archivo reparado:", file);
} else {
  console.log("NO se escribió: reparación incompleta");
}

