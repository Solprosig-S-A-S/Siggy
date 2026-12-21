import { experienceGroups, experiences, type Experience } from "../data/experiences";
import type { CotizacionGuardadaRecord, FaseCronograma } from "../types/enterprise";

export const maxExperiences = 8;
const byId = new Map(experiences.map(row => [row.id, row]));
export const formatSource = (source: number) => "SOL-LUD-" + String(source).padStart(3, "0");
export const sourceActivities = experienceGroups.map(ids => ids.map(id => byId.get(id)!));

export function selectedExperiences(ids: unknown): Experience[] {
  if (!Array.isArray(ids)) return [];
  return Array.from(new Set(ids)).flatMap(id => byId.get(id) ?? []).slice(0, maxExperiences);
}

const normalize = (text: string) => text.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
// Una referencia previa indica intención de diseño. No demuestra ejecución ni resultados.
export function priorSelections(quotes: CotizacionGuardadaRecord[], nit: string, currentCode: string) {
  const company = nit.replace(/\D/g, "");
  const seen = new Set<string>();
  if (!company) return seen;
  for (const quote of quotes) {
    if (quote.linea_operativa !== "LUDICA_VIVENCIAL" || quote.codigo_consecutivo === currentCode ||
      !["APROBADO_LIDER", "DESPACHADO", "EJECUTADO_AUDITADO"].includes(quote.estado) ||
      quote.empresa_nit?.replace(/\D/g, "") !== company) continue;
    const options = quote.propuesta_tecnica_payload?.solicitud_generacion;
    if (options && typeof options === "object" && "experienceIds" in options) {
      for (const row of selectedExperiences(options.experienceIds)) seen.add(row.id);
    }
  }
  return seen;
}

export function searchExperiences(query: string, theme: string, topic: string) {
  const words = normalize(query).trim().split(/\s+/).filter(Boolean);
  const terms = normalize(topic).split(/\W+/).filter(word => word.length > 3);
  return experiences.flatMap(row => {
    if (theme && row.theme !== theme) return [];
    const title = normalize(row.name + " " + row.theme);
    const text = normalize([title, row.materials, row.method].join(" "));
    if (!words.every(word => text.includes(word))) return [];
    const score = [...words,...terms].reduce((n, word) => n + (title.includes(word) ? 3 : text.includes(word) ? 1 : 0), 0);
    return [{row,score}];
  }).sort((a,b) => b.score - a.score).map(result => result.row);
}

// Local retrieval uses only the editorial catalog. Never send the search text or a file as an example.
const generalTerms = new Set(["para","como","sobre","desde","este","esta","entre","actividad","actividades",
  "tema","temas","tematica","tematicas","idea","ideas","dinamica","dinamicas","participantes","sst",
  "una","unos","unas","los","las","con","por","que","sin","del","sus","mas","cada","ser","hacer","usar",
  "experiencia","propuesta","jornada","taller","capacitacion","ludica","trabajo","seguridad","riesgo","riesgos"]);
const terms = (text: string) => new Set(normalize(text).split(/[^a-z0-9]+/)
  .filter(term => term.length >= 3 && !generalTerms.has(term))
  .map(term => term.replace(/(al|or|on)es$/, "$1").replace(/([aeiou])s$/, "$1")));
const topics = experiences.map(row => ({
  row, title: terms(row.name), theme: terms(row.theme), method: terms(row.method),
}));

// Learn pair affinities from the curated sets. Revisions of the same set count
// once. Cosine normalization keeps popular activities from dominating every topic.
const distinctGroups = [...new Set(experienceGroups.map(group => [...group].sort().join("|")))];
const membership = new Map(experiences.map(row => [row.id, new Set<number>()]));
distinctGroups.forEach((group,index) => {
  for (const id of group.split("|")) membership.get(id)!.add(index);
});
function affinity(first: Experience, second: Experience) {
  const a = membership.get(first.id)!;
  const b = membership.get(second.id)!;
  if (!a.size || !b.size) return 0;
  const shared = Array.from(a).filter(group => b.has(group)).length;
  return shared / Math.sqrt(a.size * b.size);
}

function examplesFor(topic: string, instructions: string) {
  const keywords = terms(topic);
  const extra = terms(instructions);
  const matches = topics.map(({row,title,theme,method}) => {
    const weight = (term: string) => (title.has(term) ? 5 : 0) + (theme.has(term) ? 3 : 0) + (method.has(term) ? 1 : 0);
    const score = [...keywords].reduce((sum,key) => sum + 2 * weight(key), 0) +
      [...extra].reduce((sum,key) => sum + weight(key), 0);
    return { row, score };
  }).filter(item => item.score > 0).sort((a,b) => b.score - a.score);
  const first = matches[0]?.row;
  if (!first) return [];
  const complement = matches.slice(1)
    .filter(({row}) => row.name.split(" ")[0] !== first.name.split(" ")[0])
    .map(({row,score}) => ({row, score: score * (1 + affinity(first, row))}))
    .sort((a,b) => b.score - a.score)[0]?.row;
  return complement ? [first, complement] : [first];
}

// Abstract patterns from the activities, usable even for themes without a close match.
const patterns = [
  "Repartir información incompleta entre equipos. La última pista solo cobra sentido al reunir lo que cada uno observó.",
  "Mostrar el desenlace antes del incidente ficticio. Reconstruir la cadena de decisiones, cambiar una y comprobar la diferencia.",
  "Repetir la escena desde otro rol con una condición inesperada. El grupo contrasta las dos respuestas con un criterio observable.",
  "Convertir un objeto cotidiano en una pista que cambia de significado entre la apertura y el cierre. La solución exige probar una conducta.",
];

export function experienceGuidance(line: string, ids: unknown, topic = "", instructions = "") {
  if (line !== "LUDICA" && line !== "LUDICA_VIVENCIAL") return "";
  const manual = selectedExperiences(ids);
  const examples = manual.length
    ? manual.map(({name, method, materials}) => ({actividad:name, mecanica:method, recursosPorVerificar:materials}))
    : examplesFor(topic, instructions).map(row => ({mecanica:row.method}));
  return [
    "Laboratorio creativo SOLPROSIG. Usa las mecánicas como inspiración y escribe contenido original.",
    manual.length ? "Respeta las actividades elegidas y su orden. Renueva las escenas, consignas y decisiones." :
      "Extrae el principio de juego que mejor sirva al objetivo. Inventa otra situación, otros roles y reglas. Descarta cualquier ejemplo que no encaje.",
    "Si el encargo es ampliar una idea, conserva su intención y desarrolla un conflicto concreto, una decisión con consecuencias visibles y un giro que obligue a reconsiderarla.",
    "Cada reto debe cambiar lo que sucede después. Al desarrollar la metodología, incluye un ejemplo de diálogo del facilitador y una pregunta final que se responda con una acción del próximo turno.",
    "Para varias opciones cambia la forma de participar y de resolver el reto en cada una. No te limites a cambiar el título.",
    "Respeta el formato solicitado, la duración, el aforo, el espacio y los recursos confirmados. Ofrece una variante accesible sin compras adicionales. No copies textos ni agregues compromisos.",
    "Escoge una estrategia que enriquezca la idea sin imponer las demás. Si hay una idea o alcance aprobado, consérvalo.",
    JSON.stringify({ejemplos:examples, estrategias:patterns}),
  ].join(" ");
}

export function activityText(rows: Experience[]) {
  return rows.map(row => row.name + ". " + row.method).join("\n\n");
}

export function suggestedTimeline(rows: Experience[], minutes: number): FaseCronograma[] {
  if (!rows.length || !Number.isSafeInteger(minutes) || minutes < rows.length + 2) return [];
  const edge = Math.max(1, Math.min(Math.round(minutes / 10), Math.floor((minutes - rows.length) / 2)));
  const boundary = (index: number) => edge + Math.round((minutes - 2 * edge) * index / rows.length);
  return [
    { fase:"Apertura", minuto_inicio:0, minuto_fin:edge, objetivo_momento:"Acordar cómo participar.",
      descripcion_vivencial:"Presentar el propósito, comprobar las condiciones del espacio y ofrecer alternativas de participación." },
    ...rows.map((row,i) => ({ fase:row.name, minuto_inicio:boundary(i), minuto_fin:boundary(i+1),
      objetivo_momento:"Aplicar lo aprendido sobre " + row.theme.toLowerCase() + " a una situación del trabajo.", descripcion_vivencial:row.method })),
    { fase:"Cierre", minuto_inicio:minutes-edge, minuto_fin:minutes, objetivo_momento:"Trasladar una decisión a la jornada.",
      descripcion_vivencial:"Pedir al grupo que identifique qué decisión cambiaría mañana y cómo comprobaría el cambio." },
  ];
}
