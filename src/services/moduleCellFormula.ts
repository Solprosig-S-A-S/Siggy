import {
  calculateModule, isNumericField, moduleLimits,
  type CellFormula, type CellReference, type ModuleRow, type TechnicalModule,
} from "../../supabase/functions/_shared/technicalModules";
import { localModuleFormula } from "./moduleFormula";
import type { ModuleCell } from "./moduleCells";

export function columnName(i: number) {
  return (i >= 26 ? "A" : "") + String.fromCharCode(65 + i % 26);
}
export const address = (i: number, j: number) => columnName(j) + (i + 1);
export const writable = (model: TechnicalModule, j: number) => ["number","money"].includes(model.fields[j]?.kind);

export function linkedModules(model: TechnicalModule, modules: TechnicalModule[]) {
  return [model, ...modules.filter(m => m.id !== model.id && m.restricted === model.restricted)];
}
export const modulePrefix = (n: number) => n ? "M" + n + "!" : "";

export function referenceName(ref: CellReference, tables: TechnicalModule[]) {
  const n = ref.module ? tables.findIndex(m => m.id === ref.module) : 0;
  const i = tables[n]?.rows.findIndex(r => r.id === ref.row) ?? -1;
  const j = tables[n]?.fields.findIndex(f => f.id === ref.field) ?? -1;
  return i < 0 || j < 0 ? "#REF" : modulePrefix(n) + address(i,j);
}

export function displayFormula(formula: CellFormula, tables: TechnicalModule[]) {
  return formula.expression.replace(/\[(\d+)\]/g, (_, n) => referenceName(formula.refs[Number(n)], tables));
}

const token = /\b(?:M[1-9]\d?!)?[A-Z]{1,2}[1-9]\d{0,2}\b/gi;
export function cellNames(text: string) {
  return [...new Set(text.toUpperCase().match(token) || [])];
}
export function resolveAddress(input: string, tables: TechnicalModule[]) {
  const match = input.toUpperCase().match(/^(?:M([1-9]\d?)!)?([A-Z]{1,2})([1-9]\d{0,2})$/);
  if (!match) throw new Error("Escribe una celda como B2.");
  const table = tables[Number(match[1] || 0)];
  const row = Number(match[3]) - 1;
  const column = table?.fields.findIndex((_, i) => columnName(i) === match[2]) ?? -1;
  if (!table?.rows[row] || column < 0 || !isNumericField(table.fields[column]))
    throw new Error(input + " no es una celda numérica disponible.");
  return { table, row, column };
}

export function bindFormula(text: string, tables: TechnicalModule[]): CellFormula {
  if (!text.trim() || text.length > moduleLimits.expression || /[\[\]]/.test(text))
    throw new Error("Usa referencias como B1 y C2, sin corchetes.");
  const refs: CellReference[] = [];
  const names = new Map<string, number>();
  const expression = text.trim().toUpperCase().replace(token, name => {
    if (!names.has(name)) {
      const { table, row, column } = resolveAddress(name, tables);
      names.set(name, refs.length);
      refs.push({ row: table.rows[row].id, field: table.fields[column].id,
        ...(table === tables[0] ? {} : { module: table.id }) });
    }
    return "[" + names.get(name) + "]";
  });
  if (!refs.length || refs.length > 64) throw new Error("Elige de 1 a 64 celdas numéricas.");
  return { expression, refs };
}

export function changeFormula(model: TechnicalModule, row: number, column: number, formula?: CellFormula, fixed = "") {
  const rows = [...model.rows];
  const field = model.fields[column].id;
  const current = rows[row];
  const cells = { ...current.cells }, formulas = { ...current.formulas };
  if (formula) {
    delete cells[field];
    formulas[field] = formula;
  } else {
    delete formulas[field];
    cells[field] = fixed;
  }
  rows[row] = { id: current.id, cells, ...(Object.keys(formulas).length ? { formulas } : {}) };
  return rows;
}

export function duplicateModuleRow(row: ModuleRow): ModuleRow {
  const id = crypto.randomUUID();
  const copy: ModuleRow = { id, cells: { ...row.cells } };
  if (row.formulas) copy.formulas = Object.fromEntries(Object.entries(row.formulas).map(([key, formula]) => [
    key, { ...formula, refs: formula.refs.map(ref => !ref.module && ref.row === row.id ? { ...ref, row:id } : ref) },
  ]));
  return copy;
}

export function formulaPreview(tables: TechnicalModule[], destination: string, text: string) {
  const { table, row, column } = resolveAddress(destination, tables);
  if (table !== tables[0] || !writable(table, column)) throw new Error("Elige un destino de número o moneda en este módulo.");
  const formula = bindFormula(text, tables);
  const rows = changeFormula(table, row, column, formula);
  const { values } = calculateModule(table.fields, rows, table, tables);
  return { rows, value: values[row].get(table.fields[column].id), row, column };
}

export function sourceName(cell: ModuleCell, tables: TechnicalModule[]) {
  return referenceName({ row: cell.model.rows[cell.row].id, field:cell.field.id,
    module: cell.model.id === tables[0].id ? undefined : cell.model.id }, tables);
}

type Request = (system: string, parts: { text: string }[], schema: Record<string, unknown>) => Promise<unknown>;
export async function suggestCellFormula(prompt: string, names: string[], tables: TechnicalModule[], destination: string,
  request?: Request) {
  if (!prompt.trim() || prompt.length > 800) throw new Error("Describe el cálculo en un máximo de 800 caracteres.");
  const addresses = [...new Set([...names, ...cellNames(prompt)])].filter(n => n !== destination);
  if (!addresses.length || addresses.length > 64) throw new Error("Indica de 1 a 64 celdas distintas del resultado.");
  const inputs = addresses.map(name => {
    const { table, column } = resolveAddress(name, tables);
    return { name, kind: table.fields[column].kind, id: name, summary: "none" as const };
  });
  let formula = "";
  if (request) {
    const response = await request(
      "Genera una fórmula de hoja de cálculo usando solo las direcciones de entrada proporcionadas, por ejemplo B1 * M1!C2. " +
      "Sin rangos ni corchetes. Usa + - * / % = <> < <= > >= y paréntesis. " +
      "Solo SUMA, PROMEDIO, MIN, MAX, ABS, REDONDEAR y SI. Separa argumentos con punto y coma, usa punto decimal. " +
      "No inventes datos ni tarifas. Si faltan datos devuelve una cadena vacía.",
      [{text: JSON.stringify({ solicitud: prompt.trim(), entradas: inputs.map(f => ({celda:f.name, tipo:f.kind})) })}],
      { type:"object", required:["formula"], properties:{ formula:{ type:"string" } } },
    );
    if (response && typeof response === "object" && "formula" in response && typeof response.formula === "string")
      formula = response.formula.trim().toUpperCase();
  } else {
    const words = prompt.trim().toLowerCase();
    const short = /^(suma|sumar|multiplica|multiplicar|promedio)( (?:las |estas |ambas )?(?:dos )?celdas(?: seleccionadas)?)?$/.exec(words);
    const instruction = short ? short[1] + " " + addresses.join(" y ") : prompt;
    formula = localModuleFormula(instruction, inputs).replace(/[\[\]]/g,"");
  }
  if (!formula) throw new Error("Indica las celdas y la operación, por ejemplo «Multiplica B1 por C1».");
  if (formula.match(token)?.some(n => !addresses.includes(n.toUpperCase())))
    throw new Error("La propuesta utiliza una celda que no elegiste.");
  formulaPreview(tables, destination, formula);
  return formula;
}
