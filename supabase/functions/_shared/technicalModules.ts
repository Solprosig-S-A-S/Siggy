/** Shared column and linked-cell expressions for the workbook and the Edge Function. */
export type ModuleFieldKind = "text" | "number" | "money" | "date" | "select" | "check" | "formula";
export type ModuleSummary = "none" | "sum" | "avg" | "min" | "max" | "count";
export interface ModuleField {
  id: string;
  name: string;
  kind: ModuleFieldKind;
  summary: ModuleSummary;
  formula?: string;
  choices?: string;
  currency?: boolean;
}
export interface CellReference { module?: string; row: string; field: string; fixedRow?:boolean; fixedColumn?:boolean }
export interface CellFormula { expression: string; refs: CellReference[] }
export interface ModuleRow { id: string; cells: Record<string, string>; formulas?: Record<string, CellFormula> }
export interface TechnicalModule {
  annotations?: Record<string,{note?:string;alias?:string;protected?:boolean}>;
  id: string;
  version: number;
  title: string;
  description: string;
  restricted: boolean;
  fields: ModuleField[];
  rows: ModuleRow[];
}
export const moduleLimits = { modules: 60, fields: 32, rows: 500, expression: 500, cell: 2000, choices: 65536 };
export const isNumericField = (f: ModuleField) => ["number", "money", "formula", "check"].includes(f.kind);
export const moduleChoices = (f: ModuleField) => (f.choices || "").split("|").map(x => x.trim()).filter(Boolean);
const normalize = (v: string) => v.trim().toLocaleLowerCase("es");
function check(ok: unknown, message: string): asserts ok {
  if (!ok) throw new Error(message);
}
const finite = (v: number) => {
  check(Number.isFinite(v) && Math.abs(v) <= Number.MAX_SAFE_INTEGER, "Resultado fuera del rango permitido.");
  return v;
};
type Value = number | null;
type Read = (id: string) => Value;
type Expr = (read: Read) => Value;
type Compiled = { dependencies: Set<string>; evaluate: Expr };

// Round the decimal representation, including negative ties, without multiplying
// a binary fraction by a power of ten (10.075 * 100 falls just below 1007.5).
const decimalFormats = new Map<number, Intl.NumberFormat>();
export function formatModuleDecimal(value: number, places: number) {
  check(Number.isInteger(places) && places >= 0 && places <= 8, "Usa entre 0 y 8 decimales.");
  let format = decimalFormats.get(places);
  if (!format) {
    format = new Intl.NumberFormat("en-US", { useGrouping: false, maximumFractionDigits: places });
    decimalFormats.set(places, format);
  }
  const text = format.format(finite(value));
  return text === "-0" ? "0" : text;
}

function arithmetic(op: string, a: number, b: number) {
  switch (op) {
    case "+": return a + b;
    case "-": return a - b;
    case "*": return a * b;
    case "/": check(b !== 0, "División por cero."); return a / b;
    case ">": return Number(a > b);
    case ">=": return Number(a >= b);
    case "<": return Number(a < b);
    case "<=": return Number(a <= b);
    case "=": return Number(a === b);
    case "<>": return Number(a !== b);
    default: throw new Error("Operador desconocido.");
  }
}
const precedence = new Map([["=", 1], ["<>", 1], ["<", 1], [">", 1], ["<=", 1], [">=", 1],
  ["+", 2], ["-", 2], ["*", 3], ["/", 3]]);
function compile(source: string, fields: ModuleField[], cell=false): Compiled {
  check(source.length <= (cell?6500:moduleLimits.expression), "La fórmula es demasiado larga.");
  const input = source.trim().replace(/^=/, "");
  const token = /\s*(\[[^\[\]\r\n]+\]|\d+(?:[.,]\d+)?|[a-zA-Z]+(?:\.SI)?|"(?:<=|>=|<>|[<>=])?-?\d+(?:[.,]\d+)?"|<=|>=|<>|[-+*/()%;=<>])/iy;
  const tokens: string[] = [];
  for (let pos = 0; pos < input.length;) {
    token.lastIndex = pos;
    const match = token.exec(input);
    check(match && tokens.length < (cell?2300:160), "Símbolo no permitido o fórmula demasiado compleja.");
    tokens.push(match[1]);
    pos = token.lastIndex;
  }
  const dependencies = new Set<string>();
  let i = 0;
  function accept(t: string) {
    if (tokens[i] !== t) return false;
    i++;
    return true;
  }
  function vector(): Expr[] {
    if(tokens[i]?.toUpperCase()!=="RANGO") return [parse()];
    i++;
    check(accept("("),"Revisa el rango.");
    const group = [parse()];
    while(accept(";"))group.push(parse());
    check(accept(")"),"Cierra el rango.");
    return group;
  }
  function primary(): Expr {
    if (accept("-")) {
      const operand = primary();
      return read => { const n = operand(read); return n == null ? null : -n; };
    }
    if (accept("(")) {
      const inner = parse();
      check(accept(")"), "Falta cerrar un paréntesis.");
      return inner;
    }
    const t = tokens[i++];
    check(t, "Falta un valor en la fórmula.");
    if (/^\d/.test(t)) {
      const n = finite(Number(t.replace(",", ".")));
      return () => n;
    }
    if (t.startsWith("[")) {
      const field = fields.find(f => normalize(f.name) === normalize(t.slice(1, -1)));
      check(field && isNumericField(field), "No se encontró una columna numérica llamada " + t + ".");
      dependencies.add(field.id);
      return read => read(field.id);
    }
    const fn = t.toUpperCase();
    if (["SUMAR.SI","CONTAR.SI","BUSCARX"].includes(fn)) {
      check(accept("("),"Falta abrir la función.");
      const search=fn==="BUSCARX";
      const key=search ? parse() : undefined;
      if(search)check(accept(";"),"Indica la columna de búsqueda.");
      const range=vector();
      check(accept(";"),"Falta el criterio o el resultado.");
      let op="=", criterion=key;
      if(!search){
        const literal=/^"(<=|>=|<>|[<>=])?(-?\d+(?:[.,]\d+)?)"$/.exec(tokens[i]);
        if(literal){i++;op=literal[1]||"=";const n=finite(Number(literal[2].replace(",",".")));criterion=()=>n;}
        else criterion=parse();
      }
      const result=search || (fn==="SUMAR.SI" && accept(";")) ? vector() : range;
      check(result.length===range.length && accept(")"),"Usa rangos de la misma longitud.");
      return read=>{
        const n=criterion!(read);
        if(n==null)return null;
        let sum=0;
        for(let k=0;k<range.length;k++) {
          const v=range[k](read);
          if(v==null || !arithmetic(op,v,n))continue;
          if(search)return result[k](read);
          sum+=fn==="CONTAR.SI"?1:result[k](read)??0;
        }
        if(search)throw new Error("BUSCARX no encontró el valor.");
        return finite(sum);
      };
    }
    check(["SUMA", "PROMEDIO", "MIN", "MAX", "ABS", "REDONDEAR", "SI"].includes(fn) && accept("("),
      "Usa [Nombre de columna] o una función admitida.");
    const aggregate=["SUMA","PROMEDIO","MIN","MAX"].includes(fn);
    const args = aggregate?vector():[parse()];
    while (accept(";")) args.push(...(aggregate?vector():[parse()]));
    check(accept(")"), "Separa argumentos con ; y cierra los paréntesis.");
    if (fn === "SI") {
      check(args.length === 3, "SI requiere condición, valor verdadero y valor falso.");
      return read => {
        const cond = args[0](read);
        return cond == null ? null : args[cond ? 1 : 2](read);
      };
    }
    if (fn === "ABS") check(args.length === 1, "ABS requiere un valor.");
    if (fn === "REDONDEAR") check(args.length <= 2, "REDONDEAR admite un valor y sus decimales.");
    return read => {
      const values: number[] = [];
      for (const arg of args) {
        const value = arg(read);
        if(value==null && aggregate && source.includes("RANGO(")) continue;
        if (value == null) return null;
        values.push(value);
      }
      if(!values.length)return fn==="SUMA"?0:null;
      if (fn === "MIN") return Math.min(...values);
      if (fn === "MAX") return Math.max(...values);
      if (fn === "ABS") return Math.abs(values[0]);
      if (fn === "REDONDEAR") return Number(formatModuleDecimal(values[0], values[1] ?? 0));
      return finite(values.reduce((a, b) => a + b, 0) / (fn === "PROMEDIO" ? values.length : 1));
    };
  }
  function parse(min = 1): Expr {
    let left = primary();
    if (accept("%")) {
      const base = left;
      left = read => { const n = base(read); return n == null ? null : n / 100; };
    }
    while ((precedence.get(tokens[i]) ?? 0) >= min) {
      const op = tokens[i++];
      const first = left, second = parse(precedence.get(op)! + 1);
      left = read => {
        const a = first(read), b = second(read);
        return a == null || b == null ? null : finite(arithmetic(op, a, b));
      };
    }
    return left;
  }
  const evaluate = parse();
  check(i === tokens.length, "Revisa los operadores y paréntesis.");
  return { dependencies, evaluate };
}

export function compileModuleFields(fields: ModuleField[]) {
  const expressions = new Map<string, Compiled>();
  for (const f of fields) {
    if (f.kind !== "formula") continue;
    try { expressions.set(f.id, compile(f.formula || "", fields)); }
    catch (e) { throw new Error(f.name + " · " + (e as Error).message); }
  }
  const active = new Set<string>(), checked = new Set<string>();
  function visit(id: string) {
    if (checked.has(id)) return;
    check(!active.has(id), "Hay una referencia circular en " + fields.find(f => f.id === id)?.name + ".");
    active.add(id);
    expressions.get(id)?.dependencies.forEach(visit);
    active.delete(id);
    checked.add(id);
  }
  expressions.forEach((_, id) => visit(id));
  return expressions;
}

function cellValue(field: ModuleField, raw: string): Value {
  check(typeof raw === "string" && raw.length <= moduleLimits.cell, "Revisa el contenido de la celda.");
  if (field.kind === "check") {
    check(["", "1", "0"].includes(raw), "Marca o desmarca la casilla.");
    return raw === "1" ? 1 : 0;
  }
  if (!raw.trim()) return null;
  if (field.kind === "select") check(moduleChoices(field).includes(raw), "Selecciona una opción válida.");
  if (field.kind === "date") {
    const time = Date.parse(raw + "T00:00:00Z");
    check(/^\d{4}-\d{2}-\d{2}$/.test(raw) && Number.isFinite(time) &&
      new Date(time).toISOString().slice(0, 10) === raw, "Fecha inválida.");
  }
  if (!isNumericField(field)) return null;
  check(/^[+-]?\d+(?:[.,]\d+)?$/.test(raw.trim()), "Escribe el número sin separador de miles.");
  if(field.kind==="money"&&/^[+-]?[1-9]\d{0,2}\.\d{3}$/.test(raw.trim()))throw new Error("Importe ambiguo. Confirma el valor en pesos sin separadores de miles.");
  return finite(Number(raw.replace(",", ".")));
}

type CalculationInput = Pick<TechnicalModule, "fields" | "rows" | "id" | "restricted">;
function indexModule(model: CalculationInput) {
  return {
    model,
    columns: compileModuleFields(model.fields),
    byId: new Map(model.fields.map(f => [f.id, f])),
    byRow: new Map(model.rows.map(r => [r.id, r])),
    cache: new Map<string, Map<string, Value>>(),
  };
}

// Resolve immutable IDs, never the current position of a row or a column. The same
// evaluator handles column formulas, cell formulas and references to other modules.
function calculator(modules: CalculationInput[]) {
  const indices = new Map<string, ReturnType<typeof indexModule>>();
  const active = new Set<string>();
  function index(model: CalculationInput) {
    if (!indices.has(model.id)) indices.set(model.id, indexModule(model));
    return indices.get(model.id)!;
  }
  function read(model: CalculationInput, row: ModuleRow, id: string): Value {
    const table = index(model);
    if (!table.cache.has(row.id)) table.cache.set(row.id, new Map());
    const result = table.cache.get(row.id)!;
    if (result.has(id)) return result.get(id)!;
    const key = [model.id, row.id, id].join("/");
    const field = table.byId.get(id)!;
    check(!active.has(key), "Referencia circular en " + field.name + ".");
    check(active.size < 96, "La cadena de operaciones es demasiado larga.");
    active.add(key);
    try {
      const cell = row.formulas?.[id];
      const column = table.columns.get(id);
      let value: Value;
      if (cell) {
        check(["number", "money"].includes(field.kind), "El resultado necesita una columna numérica o de moneda.");
        const inputs = cell.refs.map((ref, i) => {
          const linked = ref.module ? modules.find(m => m.id === ref.module) : model;
          check(linked && linked.restricted === model.restricted,
            "La fórmula requiere un módulo del mismo proyecto y con el mismo acceso.");
          const other = index(linked);
          const input = other.byId.get(ref.field);
          const from = other.byRow.get(ref.row);
          check(input && isNumericField(input) && from, "Falta una celda vinculada. Revisa la operación antes de quitar filas o columnas.");
          return { ...input, id: String(i), name: String(i), linked, from, input };
        });
        const expression = compile(cell.expression, inputs, true);
        check(inputs.length > 0 && expression.dependencies.size === inputs.length, "Revisa las celdas de la operación.");
        // Visit even inactive SI branches so a later edit cannot reveal a hidden cycle.
        const values = inputs.map(ref => read(ref.linked, ref.from, ref.input.id));
        value = expression.evaluate(n => values[Number(n)]);
      } else {
        if (column) {
          column.dependencies.forEach(other => read(model, row, other));
          value = column.evaluate(other => read(model, row, other));
        } else value = cellValue(field, row.cells[id] ?? "");
      }
      result.set(id, value);
      return value;
    } catch (e) {
      const error = (e as Error).message;
      if (active.size > 1) throw e;
      throw new Error("Fila " + (model.rows.indexOf(row) + 1) + " · " + field.name + " · " + error);
    } finally { active.delete(key); }
  }
  return (model: CalculationInput) => {
    const table = index(model);
    const values = model.rows.map(row => {
      model.fields.forEach(f => read(model, row, f.id));
      return table.cache.get(row.id)!;
    });
    return summarize(model.fields, model.rows, values);
  };
}

export function calculateModule(fields: ModuleField[], rows: ModuleRow[], scope?: Pick<TechnicalModule, "id" | "restricted">,
  modules: TechnicalModule[] = []) {
  const model = { id: scope?.id ?? "", restricted: scope?.restricted ?? false, fields, rows };
  return calculator([model, ...modules])(model);
}

export function referencingModule(modules: TechnicalModule[], id: string, cell: Partial<Pick<CellReference, "row" | "field">> = {}) {
  return modules.find(m => m.id !== id && m.rows.some(row => Object.values(row.formulas ?? {}).some(
    formula => formula.refs.some(ref => ref.module === id && (!cell.row || cell.row === ref.row) &&
      (!cell.field || cell.field === ref.field)))));
}

// Preview the entire effect of one edit, including indirect dependants. Use the
// proposed rows everywhere, even when the saved version is still in modules.
export function calculateModuleChange(model: TechnicalModule, modules: TechnicalModule[]) {
  const others = modules.filter(m => m.id !== model.id);
  const evaluate = calculator([model, ...others]);
  const result = evaluate(model);
  const dependants = new Map<string, Set<TechnicalModule>>();
  for (const table of others) {
    for (const row of table.rows) {
      if (!row.formulas) continue;
      for (const formula of Object.values(row.formulas)) {
        for (const ref of formula.refs) {
          if (!ref.module) continue;
          if (!dependants.has(ref.module)) dependants.set(ref.module, new Set());
          dependants.get(ref.module)!.add(table);
        }
      }
    }
  }
  const affected = new Set([model]);
  for (const table of affected) {
    for (const next of dependants.get(table.id) ?? []) {
      if (affected.has(next)) continue;
      affected.add(next);
      try { evaluate(next); }
      catch (error) { throw new Error("Módulo «" + next.title + "» · " + (error as Error).message); }
    }
  }
  return result;
}

function summarize(fields: ModuleField[], rows: ModuleRow[], values: Map<string, Value>[]) {
  const totals = new Map<string, Value>();
  fields.forEach(f => {
    if (f.summary === "none") return;
    const ns = values.map(v => v.get(f.id)).filter((n): n is number => n != null);
    if (f.summary === "count") {
      totals.set(f.id, f.kind === "check" ? ns.filter(Boolean).length :
        isNumericField(f) ? ns.length : rows.filter(r => r.cells[f.id]?.trim()).length);
    } else if (!ns.length) totals.set(f.id, null);
    else if (f.summary === "max") totals.set(f.id, Math.max(...ns));
    else if (f.summary === "min") totals.set(f.id, Math.min(...ns));
    else totals.set(f.id, finite(ns.reduce((a,b) => a + b, 0) / (f.summary === "avg" ? ns.length : 1)));
  });
  return { values, totals };
}

const validId = (id: string) => typeof id === "string" && /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(id);
const only = (obj: object, keys: string[]) => obj && typeof obj === "object" && !Array.isArray(obj) &&
  Object.keys(obj).every(k => keys.includes(k));
function validateShape(m: TechnicalModule) {
  check(only(m, ["id", "version", "title", "description", "restricted", "fields", "rows","annotations"]) && validId(m.id) &&
    Number.isSafeInteger(m.version) && m.version >= 1 && typeof m.restricted === "boolean", "Revisa la identidad del módulo.");
  check(typeof m.title === "string" && !!m.title.trim() && m.title.length <= 100, "Escribe el nombre del módulo.");
  check(typeof m.description === "string" && m.description.length <= 2000, "Revisa la descripción del módulo.");
  check(Array.isArray(m.fields) && m.fields.length > 0 && m.fields.length <= moduleLimits.fields, "Revisa el número de columnas.");
  check(Array.isArray(m.rows) && m.rows.length <= moduleLimits.rows, "Revisa el número de filas.");
  const ids = new Set<string>(), names = new Set<string>();
  for (const f of m.fields) {
    check(only(f, ["id", "name", "kind", "formula", "summary", "choices", "currency"]) &&
      validId(f.id) && !ids.has(f.id), "Hay una columna inválida o repetida.");
    ids.add(f.id);
    check(typeof f.name === "string" && f.name.trim() && f.name.length <= 70 && !/[\[\]\r\n]/.test(f.name) &&
      !names.has(normalize(f.name)), "Cada columna necesita un nombre distinto, sin corchetes.");
    names.add(normalize(f.name));
    check(["number","money","text","check","date","formula","select"].includes(f.kind), "Tipo de columna inválido.");
    check(["none","sum","avg","min","max","count"].includes(f.summary) &&
      (isNumericField(f) || ["none","count"].includes(f.summary)), "El resumen no corresponde a la columna.");
    check(f.formula === undefined || (f.kind === "formula" && typeof f.formula === "string"), "Fórmula inválida.");
    check(f.currency === undefined || (f.kind === "formula" && typeof f.currency === "boolean"), "Formato inválido.");
    check(f.choices === undefined || (f.kind === "select" && typeof f.choices === "string" && f.choices.length <= moduleLimits.choices),
      "Opciones de lista inválidas.");
    if (f.kind === "select") {
      const choices = moduleChoices(f);
      check(choices.length > 0 && choices.every(option => option.length <= moduleLimits.cell) && new Set(choices).size === choices.length,
        "Incluye opciones distintas separadas por |. Cada opción debe caber en una celda.");
    }
  }
  const editable = new Set(m.fields.filter(f => f.kind !== "formula").map(f => f.id));
  const rowIds = new Set<string>();
  for (const row of m.rows) {
    check(only(row, ["id","cells","formulas"]) && validId(row.id) && !rowIds.has(row.id) &&
      only(row.cells, [...editable]) && Object.values(row.cells).every(v => typeof v === "string"),
      "Revisa las filas. Los resultados de fórmulas se calculan automáticamente.");
    rowIds.add(row.id);
    if (row.formulas !== undefined) {
      check(only(row.formulas, [...editable]), "Destino de fórmula inválido.");
      for (const [field, cell] of Object.entries(row.formulas)) {
        check(!(field in row.cells) && only(cell, ["expression", "refs"]) && typeof cell.expression === "string" &&
          Array.isArray(cell.refs) && cell.refs.length > 0 && cell.refs.length <= 1024 &&
          cell.refs.every(ref => only(ref, ["module", "row", "field","fixedRow","fixedColumn"]) &&
            (ref.fixedRow===undefined || typeof ref.fixedRow==="boolean") && (ref.fixedColumn===undefined || typeof ref.fixedColumn==="boolean") &&
            validId(ref.row) && validId(ref.field) &&
            (ref.module === undefined || (validId(ref.module) && ref.module !== m.id))),
          "Revisa las referencias y el destino de la operación.");
      }
    }
  }
  if(m.annotations!==undefined){
    check(m.annotations && typeof m.annotations==="object" && !Array.isArray(m.annotations),"Revisa los comentarios.");
    const used=new Set<string>();
    for(const [key,value] of Object.entries(m.annotations)){
      const [row,field]=key.split("/");
      check(key===row+"/"+field && rowIds.has(row) && ids.has(field) && only(value,["note","alias","protected"]) &&
        (value.note===undefined || typeof value.note==="string" && value.note.length<=1000) &&
        (value.protected===undefined || typeof value.protected==="boolean"),"Revisa las notas o la protección de la celda.");
      if(value.alias){
        check(typeof value.alias==="string" && /^[a-z][a-z0-9_]{0,39}$/i.test(value.alias) && !used.has(normalize(value.alias)),
          "Usa nombres únicos de hasta 40 letras, números o guiones bajos.");
        used.add(normalize(value.alias));
      }else check(value.alias==null || value.alias==="","Nombre de celda no válido.");
    }
  }
}
export function validateModule(m: TechnicalModule, modules: TechnicalModule[] = []) {
  validateShape(m);
  calculateModuleChange(m, modules);
}
export function validateModules(modules: TechnicalModule[]) {
  check(Array.isArray(modules) && modules.length <= moduleLimits.modules, "Se alcanzó el límite de módulos del proyecto.");
  const ids = new Set<string>();
  for (const m of modules) {
    validateShape(m);
    check(!ids.has(m.id), "Identificador de módulo repetido.");
    ids.add(m.id);
  }
  const evaluate = calculator(modules);
  for (const module of modules) evaluate(module);
}
export type ModuleChange = { field: "modules"; id: string; expectedVersion: number; value: TechnicalModule | null };
export function updateModules(modules: TechnicalModule[], command: ModuleChange, finance: boolean) {
  const previous = modules.find(m => m.id === command.id);
  const next = command.value;
  check(finance || (!previous?.restricted && !next?.restricted), "Este módulo corresponde a Dirección y Operaciones.");
  check(validId(command.id) && command.expectedVersion === (previous?.version ?? 0),
    "El módulo cambió en otra sesión. Actualiza la hoja y revisa tu borrador.");
  if(!finance) {
    for(const [key,info] of Object.entries(next?.annotations??{}))
      if(info.protected)check(previous?.annotations?.[key]?.protected,"Solo Dirección u Operaciones pueden proteger celdas para el equipo.");
    for(const [key,info] of Object.entries(previous?.annotations??{}))if(info.protected) {
      const [row,field]=key.split("/");
      const snapshot=(m?:TechnicalModule|null)=>{
        const r=m?.rows.find(x=>x.id===row),f=m?.fields.find(x=>x.id===field);
        const fx=r?.formulas?.[field];
        return r && f && JSON.stringify([f.kind,f.formula,r.cells[field]??"",m?.annotations?.[key]?.alias,fx?.expression,
          fx?.refs.map(ref=>[ref.module,ref.row,ref.field,ref.fixedRow,ref.fixedColumn])]);
      };
      check(next?.annotations?.[key]?.protected && snapshot(previous)===snapshot(next),"La celda está protegida por Dirección u Operaciones.");
    }
  }
  if (next === null) {
    check(previous, "El módulo ya no está disponible.");
    return modules.filter(m => m.id !== command.id);
  }
  check(next && next.id === command.id && next.version === command.expectedVersion + 1,
    "Versión de módulo inválida.");
  return previous ? modules.map(m => m.id === command.id ? next : m) : [...modules, next];
}
