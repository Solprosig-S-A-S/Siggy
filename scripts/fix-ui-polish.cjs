const fs = require("fs");
const root = "c:/Users/Administrator/Desktop/Desarrollo/Codigos/05_Siggy/src/";
const barPath = root + "components/AppTopCommandBar.tsx";
let bar = fs.readFileSync(barPath, "utf8");

const rep = (from, to) => {
  if (!bar.includes(from)) console.log("NO ENCONTRADO:", from);
  bar = bar.split(from).join(to);
};

// Etiquetas cortas (el nombre completo queda en el tooltip)
rep("<span>Cotizador Tri-Panel</span>", '<span title="Cotizador Tri-Panel">Cotizador</span>');
rep("<span>Operaciones & Auditoría</span>", '<span title="Operaciones & Auditoría">Operaciones</span>');
rep("<span>Logística Domicilio</span>", '<span title="Logística a Domicilio">Logística</span>');
rep("<span>8. Gobernanza IA & RAG</span>", '<span title="Gobernanza IA & RAG">Gobernanza IA</span>');
rep("<span>Gobernanza IA & RAG</span>", '<span title="Gobernanza IA & RAG">Gobernanza IA</span>');
fs.writeFileSync(barPath, bar, "utf8");
console.log("Etiquetas cortas aplicadas");
