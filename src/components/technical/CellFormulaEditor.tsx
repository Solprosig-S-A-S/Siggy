import React, { useLayoutEffect, useMemo, useRef, useState } from "react";
import { captureAccountGuard } from "../../lib/accountStorage";
import { technicalSimulation } from "../../lib/technicalSimulationMode";
import { requestGeminiJson } from "../../services/geminiClient";
import type { ModuleCell } from "../../services/moduleCells";
import {
  address, cellNames, changeFormula, columnName, displayFormula, formulaPreview, linkedModules, modulePrefix, resolveAddress,
  sourceName, suggestCellFormula, writable,
} from "../../services/moduleCellFormula";
import {
  calculateModule, isNumericField, moduleLimits, type ModuleRow, type TechnicalModule,
} from "../../../supabase/functions/_shared/technicalModules";
import { SheetDialog } from "../SheetDialog";
import { affectedResults } from "../../services/sheetTools";
import "./CellFormulaEditor.css";

const number = new Intl.NumberFormat("es-CO", { maximumFractionDigits:8 });
const money = new Intl.NumberFormat("es-CO", { style:"currency", currency:"COP", maximumFractionDigits:2 });
const show = (n: number | null | undefined, cop: boolean) => n == null ? "—" : (cop ? money : number).format(n);

interface Props {
  model: TechnicalModule;
  modules: TechnicalModule[];
  source?: ModuleCell;
  row: number;
  column: number;
  startAI?: boolean;
  names?: string[];
  link?: boolean;
  dismiss: () => void;
  back?: () => void;
  apply: (rows: ModuleRow[], row:number, column:number) => void;
}

export function CellFormulaEditor({ model, modules, source, row, column, startAI, names:selectionNames, link, dismiss, back, apply }: Props) {
  const { fields, rows } = model;
  const [blank] = useState<ModuleRow>(() => ({ id: crypto.randomUUID(), cells:{} }));
  const [tables] = useState(() => linkedModules(model, modules));
  const first = writable(model, column) ? column : fields.findIndex((_,j) => writable(model,j));
  const original = rows[row]?.formulas?.[fields[column]?.id];
  const from = source ? sourceName(source,tables) : "";
  const unsaved = source && source.model !== model && source.model !== tables.find(t => t.id === source.model.id);
  const occupied = (i:number,j:number) => !!(rows[i]?.cells[fields[j].id]?.trim() || rows[i]?.formulas?.[fields[j].id]);
  const [destColumn, setDestColumn] = useState(first);
  const [destRow, setDestRow] = useState(() => {
    if (row >= 0 && (link || !source || original || !occupied(row,first))) return row;
    const empty = rows.findIndex((_,i) => !occupied(i,first) && address(i,first) !== from && !selectionNames?.includes(address(i,first)));
    return empty !== -1 ? empty : rows.length < moduleLimits.rows ? rows.length : Math.max(0,row);
  });
  const destination = address(destRow,destColumn);
  const isNew = destRow === rows.length;
  const editing = !!original && destRow === row && destColumn === column;
  const available = useMemo(() => isNew ? [{ ...model, rows:[...rows,blank] }, ...tables.slice(1)] : tables,
    [isNew, tables, model, rows, blank]);
  const pair = (selectionNames || [from, row >= 0 && isNumericField(fields[column]) ? address(row,column) : ""])
    .filter(n => n && n !== "#REF" && n !== destination);
  const [ai, setAI] = useState(!!startAI);
  const [prompt,setPrompt] = useState("");
  const [formula,setFormula] = useState(() => link ? from : original ? displayFormula(original,tables) : pair.join(" + "));
  const [pending,setPending] = useState(false);
  const [error,setError] = useState("");
  const [generated,setGenerated] = useState(false);
  const [tableIndex,setTableIndex] = useState(0);
  const table = tables[tableIndex];
  const expression = useRef<HTMLInputElement>(null);
  const instruction = useRef<HTMLTextAreaElement>(null);
  const forPrompt = ai && !generated;
  const [picked, setPicked] = useState("");
  const references = cellNames(forPrompt ? prompt : formula);
  const names = forPrompt ? [...new Set([...pair, ...references])] : references;
  const selected = names.includes(picked) ? picked : names[names.length - 1];
  const strip = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const container = strip.current;
    const chip = container?.querySelector<HTMLElement>("[data-selected]");
    if (container && chip) {
      const rect = chip.getBoundingClientRect(), bounds = container.getBoundingClientRect();
      if (rect.right > bounds.right) container.scrollLeft += rect.right - bounds.right;
      else if (rect.left < bounds.left) container.scrollLeft -= bounds.left - rect.left;
    }
  }, [selected, names.length]);
  const inputs = <div className="pm-formula-refs" role="status" aria-label="Celdas de la operación" aria-atomic="true">
    <div ref={strip}>
      {names.map((name,i) => {
        try {
          const ref = resolveAddress(name,available);
          const field = ref.table.fields[ref.column].name || "Columna " + (ref.column + 1);
          const label = field + " · fila " + (ref.row + 1);
          return <span key={name} data-tone={i % 5} data-selected={name === selected || undefined}
            title={name + " · " + label + " · " + ref.table.title}>
            <b>{name}</b><span>{label}</span>
          </span>;
        } catch { return <span key={name} data-tone="error"><b>{name}</b> Revisar</span>; }
      })}
      {!names.length && <small>Selecciona las celdas de entrada.</small>}
    </div>
    <span data-tone="result" title={"Resultado · " + fields[destColumn].name + " · fila " + (destRow+1)}>
      <b>→ {destination}</b><span>{fields[destColumn].name || "Resultado"}</span>
    </span>
  </div>;
  const values = useMemo(() => {
    try { return calculateModule(table.fields,table.rows,table,tables).values; }
    catch { return []; }
  }, [table,tables]);
  const preview = useMemo(() => {
    if (!formula.trim() || forPrompt) return;
    try {
      const result=formulaPreview(available,destination,formula);
      return {...result,impact:affectedResults(available[0],result.rows,available),error:""};
    }
    catch (e) { return { error:(e as Error).message, rows:undefined, value:undefined }; }
  }, [available, destination, formula, forPrompt]);
  const changed = model !== tables[0] || tables.slice(1).some(t => modules.find(m => m.id === t.id)?.version !== t.version);
  function insert(value: string) {
    const input = forPrompt ? instruction.current : expression.current;
    if (!input || pending) return;
    if (/^[A-Z]/.test(value)) setPicked(value);
    const start = input.selectionStart ?? input.value.length;
    const end = input.selectionEnd ?? start;
    const before = input.value.slice(0,start);
    const separator = forPrompt && before && !/\s$/.test(before) ? " " :
      !forPrompt && /^[A-Z]/.test(value) && /[0-9)%]\s*$/.test(before) ? " + " : "";
    const next = before + separator + value;
    (forPrompt ? setPrompt : setFormula)(next + input.value.slice(end));
    setError("");
    requestAnimationFrame(() => {
      input.focus();
      input.setSelectionRange(next.length,next.length);
    });
  }
  async function generate() {
    if (pending) return;
    setPending(true);
    setGenerated(false);
    setError("");
    const guard = captureAccountGuard();
    try {
      const suggestion = await suggestCellFormula(prompt, pair, available, destination, technicalSimulation ? undefined : requestGeminiJson);
      guard();
      setFormula(suggestion);
      setGenerated(true);
    } catch (e) { setError((e as Error).message); }
    finally { setPending(false); }
  }
  function save() {
    if (!preview?.rows || pending || changed || unsaved) return;
    if (!editing && occupied(destRow,destColumn) &&
      !window.confirm("¿Reemplazar el contenido de " + destination + " por la operación?")) return;
    apply(preview.rows,destRow,destColumn);
  }
  const message = changed ? "Cambió un módulo vinculado. Cierra y vuelve a abrir la operación." :
    unsaved ? "Guarda los cambios del módulo de origen antes de vincular sus celdas." : error || preview?.error;
  return <SheetDialog title={ai ? "Hacerlo con IA" : "Hacer operación"} onDismiss={dismiss} headerDetail={inputs}>
    <div className="pm-cell-menu pm-equation">
      <div className="pm-formula-modes">
        <button type="button" aria-pressed={!ai} disabled={pending} onClick={() => { setAI(false); setError(""); }}>
          <span aria-hidden="true">ƒx</span> Hacer operación</button>
        <button type="button" aria-pressed={ai} disabled={pending} onClick={() => { setAI(true); setError(""); }}>
          <span aria-hidden="true">✦</span> Hacerlo con IA</button>
      </div>
      <fieldset disabled={pending}>
        <div className="pm-destination">
          <strong>Resultado en {destination}</strong>
          <select aria-label="Columna de resultado" value={destColumn} onChange={e => {setDestColumn(Number(e.target.value));setError("");}}>
            {fields.map((f,j) => writable(model,j) && <option key={f.id} value={j}>{columnName(j)} · {f.name}</option>)}
          </select>
          <select aria-label="Fila de resultado" value={destRow} onChange={e => {setDestRow(Number(e.target.value));setError("");}}>
            {rows.map((r,i) => <option key={r.id} value={i}>Fila {i+1}</option>)}
            {rows.length < moduleLimits.rows && <option value={rows.length}>+ Nueva fila {rows.length+1}</option>}
          </select>
        </div>
        {ai && generated && <button type="button" className="pm-edit-prompt" onClick={() => setGenerated(false)}>
          Editar instrucción · {prompt}
        </button>}
        {forPrompt && <div className="pm-ai-box">
          <label>Describe la operación
            <textarea ref={instruction} rows={2} value={prompt} maxLength={800}
              placeholder={pair.length === 2 ? "Multiplica " + pair[0] + " por " + pair[1] : "Ejemplo · Suma B1 y B2"}
              onChange={e => { setPrompt(e.target.value); setPicked(""); setError(""); setGenerated(false); }} />
          </label>
          <small>{technicalSimulation ? "Simulador · ayuda local para operaciones sencillas, sin conexión a Gemini." :
            "Gemini recibirá tu instrucción, las referencias y sus tipos. Evita escribir datos sensibles."}</small>
          <button type="button" disabled={!prompt.trim()} onClick={generate}>
            {pending ? "Calculando…" : technicalSimulation ? "Proponer fórmula local" : "Generar fórmula con IA"}</button>
        </div>}
        {!forPrompt && <>
          <label>{ai ? "Fórmula propuesta" : "Fórmula de la celda"}
            <input ref={expression} spellCheck={false} list="pm-expressions" placeholder="B1 * C1" maxLength={moduleLimits.expression}
              value={formula} onChange={e => { setFormula(e.target.value); setPicked(""); setError(""); }} />
          </label>
          <datalist id="pm-expressions">
            {["SUMA(","PROMEDIO(","SI(","SUMAR.SI(","CONTAR.SI(","BUSCARX(","MAX(","MIN(","REDONDEAR("].map(s=><option key={s} value={s}/>)}
            {Object.values(model.annotations??{}).filter(a=>a.alias).map(a=><option key={a.alias} value={"@"+a.alias}/>)}
          </datalist>
          <small>SUMA(B1:B5) · CONTAR.SI(B1:B5;"&gt;0") · SUMAR.SI(B1:B5;"&gt;0";C1:C5) · BUSCARX(B1;C1:C5;D1:D5) · $A$1 fija una referencia. Usa @nombre para una celda con nombre.</small>
          <div className="pm-symbols">
            {["+","-","*","/","%","(",")",";"].map(op => <button type="button" key={op} onClick={() => insert(op)}>{op}</button>)}
            <button type="button" onClick={() => { setFormula(""); expression.current?.focus(); }}>Limpiar</button>
          </div>
        </>}
        <div className="pm-pick-title">
          <small>{forPrompt ? "Pulsa una celda para incluirla en la instrucción." : "Pulsa las celdas que quieras usar en la fórmula."}</small>
          {tables.length > 1 && <select aria-label="Módulo de origen" value={tableIndex} onChange={e => setTableIndex(Number(e.target.value))}>
            {tables.map((t,i) => <option key={t.id} value={i}>{i ? "M"+i : "Actual"} · {t.title}</option>)}
          </select>}
        </div>
        <div className="pm-picker">
          <table><thead><tr><th>Fila</th>{table.fields.map((f,j) => isNumericField(f) &&
            <th key={f.id} scope="col">{columnName(j)} · {f.name}</th>)}</tr></thead>
            <tbody>{table.rows.map((r,i) => <tr key={r.id}><th scope="row">{i+1}</th>
              {table.fields.map((f,j) => {
                if (!isNumericField(f)) return null;
                const name = modulePrefix(tableIndex) + address(i,j);
                const index = names.indexOf(name);
                return <td key={f.id}><button type="button" disabled={name === destination}
                  aria-label={"Usar " + name} aria-pressed={index >= 0} data-selected={name === selected || undefined}
                  data-tone={name === destination ? "result" : index >= 0 ? index % 5 : undefined}
                  onClick={() => insert(name)}>
                  <small>{name}</small>{show(values[i]?.get(f.id), f.kind === "money" || !!f.currency)}</button></td>;
              })}
            </tr>)}</tbody>
          </table>
        </div>
      </fieldset>
      <div className="pm-equation-footer">
      <div role="status" className="pm-formula-total">
        {message ? <span role="alert">{message}</span> : preview?.rows ? <>
          <strong>{destination} = {show(preview.value, fields[destColumn].kind === "money")}</strong>
          {!!preview.impact?.length&&<details><summary>Resultados afectados ({preview.impact.length})</summary>
            <div className="pm-impact">{preview.impact.map((item,i)=><div key={i}>{item}</div>)}</div></details>}
          <small>{preview.value == null ? "Faltan datos. " : ""}{isNew ? "Se añadirá una fila. " : ""}
            Se recalcula al cambiar las entradas.{fields[destColumn].summary === "sum" && " Este valor también suma al total de la columna."}</small>
        </> : <small>{pair.length ? "Entradas sugeridas · " + pair.join(", ") : "Selecciona al menos una celda de entrada."}</small>}
      </div>
      <div className="pm-cell-footer">
        {original && <button type="button" disabled={pending || changed} onClick={() => {
          if (window.confirm("¿Quitar la fórmula y dejar vacía la celda " + address(row,column) + "?"))
            apply(changeFormula(model,row,column),row,column);
        }}>Quitar fórmula</button>}
        <button type="button" onClick={back || dismiss}>{back ? "Volver" : "Cancelar"}</button>
        <button type="button" className="sheet-primary" disabled={!preview?.rows || pending || !!message} onClick={save}>Aplicar fórmula</button>
      </div>
      </div>
    </div>
  </SheetDialog>;
}
