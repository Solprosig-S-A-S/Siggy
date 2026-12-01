const terms = {
  LUDICA: ["marcador", "cartulina", "cinta de demarcación"],
  NO_LUDICA: ["cinta de demarcación", "chaleco reflectivo", "marcador"],
  MIXTA: ["marcador", "cartulina", "chaleco reflectivo"],
} as const;

export const budgetMarketSource = "https://www.datos.gov.co/en/Estad-sticas-Nacionales/TVEC-Compras-por-item/3hdv-smhz";
export type BudgetMarketReference = { item: string; price: number; unit: string; date: string };

const topicTerms = [
  { match: /\b(emergencia|evacuacion|simulacro|brigada|primeros auxilios)\b/, items: ["botiquín", "señal de evacuación"] },
  { match: /\b(vial|movilidad|transito|conduccion|demarcacion)\b/, items: ["chaleco reflectivo", "cono vial"] },
  { match: /\b(ergonomia|postura|pausa activa|pausas activas)\b/, items: ["banda elástica", "colchoneta"] },
  { match: /\b(psicosocial|convivencia|liderazgo|comunicacion|equipos)\b/, items: ["cartulina", "notas adhesivas"] },
  { match: /\b(higiene|biologico|bioseguridad|limpieza)\b/, items: ["guantes de nitrilo", "tapabocas"] },
] as const;

export async function readBudgetMarket(line: unknown, topic: unknown, signal?: AbortSignal): Promise<BudgetMarketReference[]> {
  const scope = line === "LUDICA" || line === "NO_LUDICA" || line === "MIXTA" ? line : "MIXTA";
  const cutoff = new Date().getUTCFullYear() - 3;
  const normalizedTopic = typeof topic === "string"
    ? topic.slice(0, 180).normalize("NFD").replace(/\p{M}/gu, "").toLowerCase() : "";
  const matchingTerms = topicTerms.filter(entry => entry.match.test(normalizedTopic)).flatMap(entry => entry.items);
  const selectedTerms = [...new Set([...matchingTerms, ...terms[scope]])].slice(0, 3);
  const results = await Promise.allSettled(selectedTerms.map(async term => {
    const url = new URL("https://www.datos.gov.co/resource/3hdv-smhz.json");
    url.searchParams.set("$select", "item,price,unidad_de_medida,fecha");
    url.searchParams.set("$where", `lower(item) like '%${term}%' AND fecha >= '${cutoff}-01-01T00:00:00' AND price > 0`);
    url.searchParams.set("$order", "fecha DESC");
    url.searchParams.set("$limit", "3");
    const deadline = AbortSignal.timeout(6500);
    const response = await fetch(url, { signal: signal ? AbortSignal.any([deadline, signal]) : deadline, redirect: "error" });
    if (!response.ok) throw new Error("Datos Abiertos respondió " + response.status);
    const rows = await response.json();
    if (!Array.isArray(rows)) return [];
    return rows.flatMap((row): BudgetMarketReference[] => {
      const price = Number(row?.price);
      if (!Number.isFinite(price) || price <= 0 || price > 1000000000 || typeof row?.item !== "string" || !row.item.trim() ||
          typeof row?.unidad_de_medida !== "string" || typeof row?.fecha !== "string" ||
          !/^\d{4}-\d{2}-\d{2}/.test(row.fecha)) return [];
      return [{ item: row.item.trim().slice(0, 180), price, unit: row.unidad_de_medida.trim().slice(0, 45), date: row.fecha.slice(0, 10) }];
    });
  }));
  if (signal?.aborted) throw signal.reason;
  const references = results.flatMap(result => result.status === "fulfilled" ? result.value : []);
  return [...new Map(references.map(row => [JSON.stringify(row), row])).values()].slice(0, 9);
}
