import { calculateModule, type TechnicalModule } from "../../supabase/functions/_shared/technicalModules";

export function moduleCell(model: TechnicalModule, row: number, column: number, values: ReturnType<typeof calculateModule>["values"]) {
  const field = model.fields[column];
  const numeric = values[row].get(field.id) ?? null;
  const computed = field.kind === "formula" || !!model.rows[row].formulas?.[field.id];
  const raw = computed ? (numeric == null ? "" : String(numeric))
    : model.rows[row].cells[field.id] || (field.kind === "check" ? "0" : "");
  const label = (field.name || "Columna " + (column + 1)) + " · fila " + (row + 1);
  return { model, row, column, field, label, numeric, raw, computed };
}
export type ModuleCell = ReturnType<typeof moduleCell>;
export const operations = {
  add: ["+", "Sumar"], subtract: ["−", "Restar"], multiply: ["×", "Multiplicar"],
  divide: ["÷", "Dividir"], percent: ["%", "Porcentaje"], join: ["&", "Unir texto"],
  copy: ["⧉", "Copiar"], move: ["→", "Mover"], swap: ["⇄", "Intercambiar"],
} as const;
export type CellAction = keyof typeof operations;

function decimal(value: number) {
  if (!Number.isFinite(value) || Math.abs(value) > Number.MAX_SAFE_INTEGER)
    throw new Error("El resultado está fuera del rango permitido.");
  const rounded = Number(value.toFixed(8));
  if (value !== 0 && rounded === 0) throw new Error("El valor requiere más de ocho decimales.");
  return rounded.toFixed(8).replace(/\.?0+$/, "");
}

export function cellActions(source: ModuleCell, target: ModuleCell): CellAction[] {
  const same = source.model === target.model;
  if ((source.model.restricted && !target.model.restricted) || target.computed ||
    !source.raw.trim() || (same && source.row === target.row && source.column === target.column)) return [];
  const choices: CellAction[] = [];
  if (target.numeric != null && source.numeric != null && ["money", "number"].includes(target.field.kind))
    choices.push("add", "subtract", "multiply", "divide", "percent");
  if (target.field.kind === "text" && target.raw) choices.push("join");
  choices.push("copy");
  if (same && !source.computed) {
    choices.push("move");
    if (target.raw) choices.push("swap");
  }
  return choices;
}

// An operation changes only this draft. Never move a value between two independent saves.
export function applyCellAction(source: ModuleCell, target: ModuleCell, action: CellAction, reverse = false,
  modules: TechnicalModule[] = []) {
  if (!cellActions(source, target).includes(action)) throw new Error("Operación no disponible para estas celdas.");
  const left = (reverse ? source : target).numeric!;
  const right = (reverse ? target : source).numeric!;
  let result: string;
  switch (action) {
    case "copy": case "move": case "swap":
      result = source.computed ? decimal(source.numeric!) : source.raw; break;
    case "join": result = target.raw + " " + source.raw; break;
    case "add": result = decimal(left + right); break;
    case "subtract": result = decimal(left - right); break;
    case "multiply": result = decimal(left * right); break;
    case "divide":
      if (right === 0) throw new Error("No se puede dividir por cero.");
      result = decimal(left / right); break;
    case "percent": result = decimal(left * right / 100); break;
  }
  const rows = [...target.model.rows];
  function put(cell: ModuleCell, value: string) {
    const row = rows[cell.row];
    rows[cell.row] = { ...row, cells: { ...row.cells, [cell.field.id]: value } };
  }
  put(target, result);
  if (action === "move" || action === "swap") put(source, action === "move" ? "" : target.raw);
  calculateModule(target.model.fields, rows, target.model, modules);
  return { rows, result };
}
