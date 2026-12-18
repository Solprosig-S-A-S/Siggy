import React, { useMemo, useState } from "react";
import { calculateModule, moduleLimits, moduleChoices, type ModuleRow, type TechnicalModule } from "../../../supabase/functions/_shared/technicalModules";
import { reorder, summaries } from "./ModuleFields";
import { useModuleCells } from "./ModuleCellMenu";
import { columnName, displayFormula, duplicateModuleRow, linkedModules, writable } from "../../services/moduleCellFormula";
import { CellFormulaEditor } from "./CellFormulaEditor";

export const blankRow = (): ModuleRow => ({ id: crypto.randomUUID(), cells: {} });
const number = new Intl.NumberFormat("es-CO", { maximumFractionDigits: 8 });
const money = new Intl.NumberFormat("es-CO", { style: "currency", currency: "COP", maximumFractionDigits: 2 });
function display(value: number | null | undefined, currency = false) {
  return value == null ? "—" : (currency ? money : number).format(value);
}

export function ModuleTable({ model, change, locked, modules }: {
  modules: TechnicalModule[];
  model: TechnicalModule; change: (m: TechnicalModule) => void; locked: boolean;
}) {
  const { fields, rows } = model;
  const [moving, setMoving] = useState(-1);
  const [notice, setNotice] = useState("");
  const [editing, setEditing] = useState<{row:number; column:number}>();
  const tables = useMemo(() => linkedModules(model, modules), [model, modules]);
  const result = useMemo(() => {
    try { return { ...calculateModule(fields, rows, model, modules), error: "" }; }
    catch (e) { return { values: undefined, totals: undefined, error: (e as Error).message }; }
  }, [model, modules]);
  function replace(next: ModuleRow[]) {
    if (locked) return;
    setNotice("");
    change({ ...model, rows: next });
  }
  const cells = useModuleCells(model, modules, locked, result.values, replace);
  function fill(i: number, j: number, value: string) {
    const next = [...rows];
    next[i] = { ...rows[i], cells: { ...rows[i].cells, [fields[j].id]: value } };
    replace(next);
  }
  function paste(event: React.ClipboardEvent, i: number, j: number) {
    const text = event.clipboardData.getData("text/plain").replace(/\r\n?/g, "\n").replace(/\n$/, "");
    if (!/[\t\n]/.test(text)) return;
    event.preventDefault();
    const lines = text.split("\n");
    const next = [...rows];
    if (lines.length + i > moduleLimits.rows) return setNotice("El bloque supera el límite de filas.");
    for (const [offset, line] of lines.entries()) {
      const row = next[i + offset] || blankRow();
      const cells = { ...row.cells };
      for (const [col, raw] of line.split("\t").entries()) {
        const field = fields[j + col];
        if (!field || field.kind === "formula" || row.formulas?.[field.id] || raw.length > moduleLimits.cell)
          return setNotice("El bloque excede las columnas editables o incluye fórmulas. No se pegó ningún cambio.");
        if (field.kind === "check" && !/^(sí|si|no|1|0|true|false|x|)$/i.test(raw.trim()))
          return setNotice("Para las casillas usa Sí o No. No se pegó ningún cambio.");
        cells[field.id] = field.kind === "check" ? (/^(sí|si|true|1|x)$/i.test(raw.trim()) ? "1" : "0") : raw;
      }
      next[i + offset] = { ...row, cells };
    }
    try { calculateModule(fields, next, model, modules); }
    catch (e) { setNotice((e as Error).message + " No se pegó ningún cambio."); return; }
    replace(next);
  }

  return <>
    <div className="pm-bar pm-row-tools">
      <button type="button" disabled={locked || rows.length >= moduleLimits.rows}
        onClick={() => replace([...rows, blankRow()])}>+ Fila</button>
      {fields.some((_, j) => writable(model,j)) && <button type="button" disabled={locked}
        onClick={() => setEditing({row:-1, column:fields.findIndex((_,j) => writable(model,j))})}>
        <span aria-hidden="true">ƒx</span> Hacer operación</button>}
      <small>{rows.length} {rows.length === 1 ? "fila" : "filas"} · {fields.length} columnas</small>
      {cells.hint || (!locked && !result.error && <small>Arrastra ⠿ de una celda a otra o toca ambos controles.</small>)}
    </div>
    {notice && <p role="alert">{notice}</p>}
    {result.error && <p role="alert">{result.error}</p>}
    <div className={"pm-grid" + (cells.picking ? " pm-picking" : "")} role="region" tabIndex={0} aria-label={"Tabla de " + (model.title || "módulo nuevo")}>
      <table>
        <thead><tr><th scope="col">Fila</th>
          {fields.map((f,i) => <th key={f.id} scope="col" title={f.formula} data-current={i === cells.column || undefined}>
            <small className="pm-column-code">{columnName(i)}</small>
            {f.kind === "formula" && <span aria-hidden="true">ƒx </span>}{f.name || "Columna " + (i+1)}
          </th>)}
          <th scope="col">Acciones</th></tr></thead>
        <tbody>
          {rows.map((row,i) => (
            <tr key={row.id} className={moving === i ? "pm-moving" : ""}
              onDragOver={e => { if (moving >= 0) e.preventDefault(); }}
              onDrop={e => {
                if (moving < 0) return;
                e.preventDefault();
                replace(reorder(rows, moving, i));
                setMoving(-1);
              }}>
              <th scope="row" data-current={i === cells.row || undefined}><button type="button" disabled={locked} className="pm-handle" title="Arrastra para mover la fila"
                draggable={!locked} onDragStart={e => { e.dataTransfer.setData("application/x-siggy-row", row.id); setMoving(i); }}
                onDragEnd={() => setMoving(-1)} aria-label={"Mover fila " + (i+1)}>⠿ {i+1}</button></th>
              {fields.map((f,j) => {
                const raw = row.cells[f.id] ?? "";
                const label = (f.name || "Columna " + (j+1)) + " · fila " + (i+1);
                const { attrs, grip } = cells.cell(i,j,label);
                const formula = row.formulas?.[f.id];
                return <td key={f.id} {...attrs} onPaste={e => paste(e,i,j)} className={formula || f.kind === "formula" ? "pm-result" : ""}
                  data-current={(i === cells.row && j === cells.column) || undefined}>
                  <div className="pm-cell">{grip}
                  {formula ? <button type="button" className="pm-linked" aria-label={"Editar fórmula de " + label}
                    disabled={locked} title={displayFormula(formula, tables)} onClick={() => setEditing({row:i, column:j})}>
                    <span>ƒx</span>{display(result.values?.[i].get(f.id),f.kind === "money")}</button>
                    : f.kind === "formula" ?
                    <output tabIndex={0} title={f.formula} aria-label={label}>{display(result.values?.[i].get(f.id), f.currency)}</output> :
                    f.kind === "check" ?
                      <input type="checkbox" aria-label={label} checked={raw === "1"} disabled={locked}
                        onChange={e => fill(i,j,e.target.checked ? "1" : "0")} /> :
                    f.kind === "select" ?
                      <select value={raw} disabled={locked} aria-label={label} onChange={e => fill(i,j,e.target.value)}>
                        <option value="">—</option>
                        {raw && !moduleChoices(f).includes(raw) && <option value={raw} disabled>{raw} · revisar</option>}
                        {moduleChoices(f).map((opt,n) => <option key={n} value={opt}>{opt}</option>)}
                      </select> :
                      <input type={f.kind === "date" ? "date" : "text"} aria-label={label} disabled={locked}
                        inputMode={["number","money"].includes(f.kind) ? "decimal" : undefined}
                        placeholder={f.kind === "money" ? "COP" : undefined}
                        value={raw} maxLength={moduleLimits.cell} onChange={e => fill(i,j,e.target.value)} />}
                  </div>
                </td>;
              })}
              <td><div className="pm-bar">
                <button type="button" disabled={locked || i === 0} aria-label={"Subir fila " + (i+1)}
                  onClick={() => replace(reorder(rows,i,i-1))}>↑</button>
                <button type="button" disabled={locked || i === rows.length-1} aria-label={"Bajar fila " + (i+1)}
                  onClick={() => replace(reorder(rows,i,i+1))}>↓</button>
                <button type="button" aria-label={"Duplicar fila " + (i+1)} disabled={locked || rows.length >= moduleLimits.rows}
                  onClick={() => replace([...rows.slice(0,i+1), duplicateModuleRow(row), ...rows.slice(i+1)])}>⧉</button>
                <button type="button" aria-label={"Eliminar fila " + (i+1)} disabled={locked} onClick={() => {
                  if (rows.some(r => r.id !== row.id && Object.values(r.formulas || {}).some(
                    formula => formula.refs.some(ref => !ref.module && ref.row === row.id))))
                    return setNotice("Una fórmula utiliza esta fila. Modifica la operación antes de quitarla.");
                  if ((!Object.values(row.cells).some(Boolean) && !Object.keys(row.formulas || {}).length) ||
                    window.confirm("¿Quitar la fila " + (i+1) + " del borrador?"))
                    replace(rows.filter(r => r.id !== row.id));
                }}>×</button>
              </div></td>
            </tr>
          ))}
        </tbody>
        {fields.some(f => f.summary !== "none") && <tfoot>
          <tr><th scope="row">Total</th>
            {fields.map(f => <td key={f.id}>{f.summary !== "none" &&
              <><small>{summaries[f.summary]}</small> {display(result.totals?.get(f.id),
                f.summary !== "count" && (f.kind === "money" || f.currency))}</>}</td>)}<td />
          </tr>
        </tfoot>}
      </table>
    </div>
    {cells.menu}
    {editing && !locked && <CellFormulaEditor {...editing} model={model} modules={modules}
      dismiss={() => setEditing(undefined)} apply={(next,i,j) => {
        setEditing(undefined); replace(next); cells.activate(i,j,next);
      }} />}
  </>;
}
