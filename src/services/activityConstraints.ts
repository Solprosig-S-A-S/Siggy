import type { TipoEspacio } from "../types/enterprise";

const plain = (text: string) => text.normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase();
const outside = /\b(?:al aire libre|a cielo abierto|en (?:un |el )?(?:patio|parque|campo abierto|espacio abierto|exterior|cancha al aire libre)|salir (?:del salon|al exterior))\b/;
const inside = /\b(?:salon|aula|sala de (?:juntas|reuniones|capacitacion)|espacio cerrado|en interiores)\b/;

function affirmed(text: string) {
  return plain(text).replace(/\b(?:sin|evitar?|no (?:usar|utilizar|incluir|hacer|salir|se permite))\b[^.,;:\n]{0,64}?(?=[.,;:\n]|$|\b(?:pero|sino)\b)/g, "");
}

export function requestedSpace(text: string): TipoEspacio | undefined {
  const value = affirmed(text);
  const indoor = inside.test(value) || /\bauditorio\b/.test(value);
  const outdoor = outside.test(value) || /\b(?:aire libre|espacio abierto)\b/.test(value);
  if (/\bespacio mixto\b/.test(value) || (indoor && outdoor)) return "MIXTO";
  if (/\bauditorio\b/.test(value)) return "AUDITORIO";
  if (indoor) return "CERRADO";
  if (/\bcancha\b/.test(value)) return "CANCHA";
  if (outdoor) return "ABIERTO";
}

export function activityRules(space: string, instructions = "") {
  const specified = requestedSpace(instructions);
  if (specified && specified !== space && !(specified === "CERRADO" && space === "AUDITORIO")) {
    throw new Error("El espacio seleccionado y las indicaciones no coinciden. Ajusta el espacio o el texto antes de generar.");
  }
  const indoors = space === "CERRADO" || space === "AUDITORIO";
  const noShopping = /\b(?:sin (?:realizar |hacer )?(?:compras?|comprar|adquisiciones)|no (?:comprar|se (?:puede|permite) comprar))\b/.test(plain(instructions));
  const guidance = [
    "Condiciones obligatorias para todas las alternativas, por encima de los ejemplos. No propongas vendas en los ojos, recorridos a ciegas ni desplazamientos con los ojos cerrados.",
    indoors && "Toda la actividad se realiza dentro del recinto indicado. Sin salidas al exterior ni circuitos al aire libre.",
    noShopping && "No se permiten compras. Usa recursos disponibles confirmados o dinámicas verbales sin materiales. No añadas partidas de materiales de pago. Conserva los honorarios y el transporte.",
  ].filter(Boolean).join(" ");

  function accepts(output: unknown) {
    const text = affirmed(JSON.stringify(output));
    if (/\b(?:antifaces?|antifaz|ojos vendados|vendar(?:se)? los ojos|vendas? (?:en|para) los ojos|(?:caminar|recorrido|moverse|avanzar|desplazarse)\b[^.,;]{0,40}\b(?:a ciegas|ojos cerrados))\b/.test(text)) return false;
    if (indoors && outside.test(text)) return false;
    return !(noShopping && /\b(?:comprar|adquirir|compra de|se compran|comprar[ae]mos)\b/.test(text));
  }
  function requireValid(valid: boolean) {
    if (!valid) throw new Error("La IA propuso una actividad incompatible con el espacio, la seguridad o las compras indicadas. Vuelve a generar para obtener otra opción.");
  }
  return { guidance, accepts, requireValid, noShopping, specified };
}
