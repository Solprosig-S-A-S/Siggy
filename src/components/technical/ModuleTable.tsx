import React, { useMemo, useState } from "react";
import { calculateModule, calculateModuleChange, referencingModule, moduleLimits, moduleChoices, type ModuleField, type ModuleRow, type TechnicalModule } from "../../../supabase/functions/_shared/technicalModules";
import { reorder, summaries } from "./ModuleFields";
import { useModuleCells } from "./ModuleCellMenu";
import { columnName, displayFormula, duplicateModuleRow, linkedModules, writable } from "../../services/moduleCellFormula";
import { pastedAmount } from "../../services/sheetCalculations";
import { CellFormulaEditor } from "./CellFormulaEditor";
import { useGridRange } from "./useGridRange";
import type { GridPreferences } from "./useSheetPreferences";
import "./WorkbookTools.css";

export const blankRow = (): ModuleRow => ({ id: crypto.randomUUID(), cells: {} });
const number = new Intl.NumberFormat("es-CO", { maximumFractionDigits: 8 });
const money = new Intl.NumberFormat("es-CO", { style: "currency", currency: "COP", maximumFractionDigits: 2 });
function display(value: number | null | undefined, currency = false) {
  return value == null ? "—" : (currency ? money : number).format(value);
}
function invalidCell(field: ModuleField, raw: string) {
  if (!raw.trim()) return false;
  if (field.kind === "number" || field.kind === "money") return !/^[+-]?\d+(?:[.,]\d+)?$/.test(raw.trim());
  if (field.kind === "date") {
    const time = Date.parse(raw + "T00:00:00Z");
    return !/^\d{4}-\d{2}-\d{2}$/.test(raw) || !Number.isFinite(time) || new Date(time).toISOString().slice(0, 10) !== raw;
  }
  return false;
}

export function ModuleTable({ model, change, locked, modules, project, prefs,finance }: {
  finance:boolean;
  project:string; prefs:GridPreferences;
  modules: TechnicalModule[];
  model: TechnicalModule; change: (m: TechnicalModule, intent?: "restore") => void; locked: boolean;
}) {
  const { fields, rows } = model;
  const [option, setOption] = useState<{rowId:string; fieldId:string; text:string}>();
  const choices = useMemo(() => fields.map(f => moduleChoices(f)), [fields]);
  function addOption() {
    if (!option || locked) return;
    const i = rows.findIndex(r => r.id === option.rowId);
    const j = fields.findIndex(f => f.id === option.fieldId && f.kind === "select");
    const name = option.text.trim();
    if (i < 0 || j < 0 || rows[i].formulas?.[option.fieldId]) {
      setOption(undefined);
      return setNotice("La celda cambió. Vuelve a seleccionarla.");
    }
    if (!name || name.includes("|")) return setNotice("Escribe una opción sin el separador |.");
    const exists = choices[j].find(s => s.toLocaleLowerCase("es") === name.toLocaleLowerCase("es"));
    const list = [...choices[j],name].join("|");
    if (!exists && list.length > moduleLimits.choices) return setNotice("La lista supera el tamaño admitido por el módulo.");
    const nextRows = [...rows];
    nextRows[i] = { ...rows[i], cells: {...rows[i].cells, [option.fieldId]:exists || name} };
    change({...model, rows:nextRows, fields: exists ? fields : fields.map((f,k) => k === j ? {...f,choices:list} : f)});
    setOption(undefined);
    setNotice("");
  }
  const [moving, setMoving] = useState(-1);
  const [notice, setNotice] = useState("");
  const [query,filter]=useState(""),[by,choose]=useState(""),[sort,order]=useState(0);
  const searchField=fields.find(f=>f.id===by);
  const filtered=!!query.trim()||!!(sort&&searchField);
  const [editing, setEditing] = useState<{row:number; column:number;names?:string[];startAI?:boolean}>();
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
  const cells = useModuleCells(model, modules, locked, result.values, replace, (from,to)=>{range.distribute(from,to);});
  const range=useGridRange({model,modules,project,locked,prefs,finance,filtered,change,values:result.values,open:setEditing,notify:setNotice,
    active:cells.row>=0 && cells.column>=0 ? {i:cells.row,j:cells.column} : undefined});
  const visible=rows.map((row,i)=>({row,i})).filter(({row,i})=>!query.trim()||(searchField?[searchField]:fields)
    .some(f=>String(result.values?.[i].get(f.id)??row.cells[f.id]??"").toLowerCase().includes(query.trim().toLowerCase())));
  if(sort && searchField)visible.sort((a,b)=>{
    const value=(r:typeof a)=>result.values?.[r.i].get(searchField.id)??r.row.cells[searchField.id]??"";
    const x=value(a),y=value(b);
    return sort*(typeof x==="number"&&typeof y==="number"?x-y:String(x).localeCompare(String(y),"es",{numeric:true}));
  });
  React.useLayoutEffect(()=>cells.register(()=>{
    if(locked||cells.column<0||cells.row<0)return;
    if(!visible.some(r=>r.i===cells.row))return setNotice("La celda seleccionada está oculta. Revisa el filtro.");
    const manual=writable(model,cells.column);
    const col=manual?cells.column:fields.findIndex((_,j)=>writable(model,j));
    if(col<0)return setNotice("Añade una columna de número o moneda para el resultado.");
    setEditing({row:cells.names.length||!manual?-1:cells.row,column:col,names:cells.names.length?cells.names:undefined});
  }));
  function fill(i: number, j: number, value: string) {
    const next = [...rows];
    next[i] = { ...rows[i], cells: { ...rows[i].cells, [fields[j].id]: value } };
    replace(next);
  }
  function paste(event: React.ClipboardEvent, i: number, j: number) {
    const text = event.clipboardData.getData("text/plain").replace(/\r\n?/g, "\n").replace(/\n$/, "");
    if (!/[\t\n]/.test(text)) {
      const field = fields[j];
      if (!field || (field.kind !== "money" && field.kind !== "number") || !(event.target instanceof HTMLInputElement)) return;
      const cleaned = pastedAmount(text, field.kind === "money");
      if (cleaned === text) return;
      event.preventDefault();
      const input = event.target;
      const start = input.selectionStart ?? 0;
      const end = input.selectionEnd ?? input.value.length;
      const nextValue = (input.value.slice(0, start) + cleaned + input.value.slice(end)).slice(0, moduleLimits.cell);
      fill(i, j, nextValue);
      const caret = Math.min(nextValue.length, start + cleaned.length);
      requestAnimationFrame(() => {
        if (input.isConnected && document.activeElement === input) input.setSelectionRange(caret, caret);
      });
      return;
    }
    event.preventDefault();
    if(filtered)return setNotice("Quita el filtro y el orden visual para pegar un bloque.");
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
        cells[field.id] = field.kind === "check"
          ? (/^(sí|si|true|1|x)$/i.test(raw.trim()) ? "1" : "0")
          : field.kind === "money" || field.kind === "number"
            ? pastedAmount(raw, field.kind === "money")
            : raw;
      }
      next[i + offset] = { ...row, cells };
    }
    try { calculateModuleChange({ ...model, rows: next }, modules); }
    catch (e) { setNotice((e as Error).message + " No se pegó ningún cambio."); return; }
    replace(next);
  }

  return <>
    <div className="pm-bar pm-row-tools">
      {range.toolbar}
      <details className="pm-filter"><summary>Filtrar y ordenar{filtered?" · "+visible.length+" visibles":""}</summary>
        <div className="wb-row">
          <select aria-label="Columna para filtrar" value={searchField?.id||""} onChange={e=>{choose(e.target.value);order(0);}}>
            <option value="">Todas las columnas</option>{fields.map(f=><option key={f.id} value={f.id}>{f.name}</option>)}
          </select>
          <input type="search" aria-label="Buscar en la tabla" value={query} onChange={e=>filter(e.target.value)}/>
          <button type="button" disabled={!searchField} onClick={()=>order(1)}>Ascendente</button>
          <button type="button" disabled={!searchField} onClick={()=>order(-1)}>Descendente</button>
          <button type="button" onClick={()=>{filter("");order(0);choose("");}}>Ver todas las filas</button>
        </div>
        <small>Se conservan las referencias y los totales de la tabla completa. Quita el filtro para pegar o mover bloques.</small>
      </details>
      <button type="button" disabled={locked || rows.length >= moduleLimits.rows}
        onClick={() => replace([...rows, blankRow()])}>+ Fila</button>
      {fields.some((_, j) => writable(model,j)) && <button type="button" disabled={locked}
        onClick={() => setEditing({row:-1, column:fields.findIndex((_,j) => writable(model,j)),names:cells.names.length?cells.names:undefined})}>
        <span aria-hidden="true">ƒx</span> Hacer operación</button>}
      <small>{rows.length} {rows.length === 1 ? "fila" : "filas"} · {fields.length} columnas</small>
      {cells.hint || (!locked && !result.error && <small>Arrastra ⠿ de una celda a otra o toca ambos controles.</small>)}
    </div>
    {option && !locked && <div className="pm-bar" role="group" aria-label="Nueva opción de columna">
      <label>Nueva opción para {fields.find(f => f.id === option.fieldId)?.name}
        <input autoFocus maxLength={moduleLimits.cell} value={option.text}
          onChange={e => setOption({...option,text:e.target.value})}
          onKeyDown={e => {
            if (e.key === "Enter" || e.key === "Escape") {
              e.preventDefault(); e.stopPropagation();
              if (e.key === "Enter") addOption(); else setOption(undefined);
            }
          }} />
      </label>
      <button type="button" onClick={addOption}>Añadir y usar</button>
      <button type="button" onClick={() => {setOption(undefined); setNotice("");}}>Cancelar</button>
    </div>}
    {notice && <p role="alert">{notice}</p>}
    {result.error && <p role="alert">{result.error}</p>}
    <div {...range.gridProps} onKeyDown={e=>{
      if(e.defaultPrevented || e.altKey || locked)return;
      const td=(e.target as Element).closest("td[data-point]");
      if(!td)return;
      const [i,j]=td.getAttribute("data-point")!.split("-").map(Number);
      if(!e.shiftKey && (e.ctrlKey||e.metaKey) && e.key.toLowerCase()==="d" && rows.length<moduleLimits.rows){
        e.preventDefault();replace([...rows.slice(0,i+1),duplicateModuleRow(rows[i]),...rows.slice(i+1)]);
      }
      if(e.key==="Enter" && e.target instanceof HTMLInputElement) {
        const next=visible[visible.findIndex(r=>r.i===i)+(e.shiftKey?-1:1)];
        if(next){
          e.preventDefault();
          e.currentTarget.querySelector<HTMLElement>('[data-point="'+next.i+'-'+j+'"] :is(input,select,output,.pm-linked)')?.focus();
        }
      }
    }} className={"pm-grid" + (cells.picking ? " pm-picking" : "")} role="region" tabIndex={0} aria-label={"Tabla de " + (model.title || "módulo nuevo")}>
      <table style={{tableLayout:"fixed",width:range.tableWidth}}>
        <colgroup>
          <col style={{width:64}}/>
          {fields.map((f,c)=><col key={f.id} style={{width:range.width(c)}}/>)}
          <col style={{width:156}}/>
        </colgroup>
        <thead><tr><th scope="col">Fila</th>
          {fields.map((f,i) => <th key={f.id} scope="col" style={range.style(i)} data-pinned={i<=range.pinned||undefined} title={f.formula} data-current={i === cells.column || undefined}>
            {range.resize(i)}
            <small className="pm-column-code">{columnName(i)}</small>
            {f.kind === "formula" && <span aria-hidden="true">ƒx </span>}{f.name || "Columna " + (i+1)}
          </th>)}
          <th scope="col">Acciones</th></tr></thead>
        <tbody>
          {visible.map(({row,i}) => (
            <tr key={row.id} style={{height:prefs.value.heights[row.id]}} className={moving === i ? "pm-moving" : ""}
              onDragOver={e => { if (moving >= 0) e.preventDefault(); }}
              onDrop={e => {
                if (moving < 0) return;
                e.preventDefault();
                replace(reorder(rows, moving, i));
                setMoving(-1);
              }}>
              <th scope="row" data-current={i === cells.row || undefined}><button type="button" disabled={locked||filtered} className="pm-handle" title="Arrastra para mover la fila"
                draggable={!locked&&!filtered} onDragStart={e => { e.dataTransfer.setData("application/x-siggy-row", row.id); setMoving(i); }}
                onDragEnd={() => setMoving(-1)} aria-label={"Mover fila " + (i+1)}>⠿ {i+1}</button>{range.resize(i,true)}</th>
              {fields.map((f,j) => {
                const span=range.span(i,j);
                if(!span)return null;
                const raw = row.cells[f.id] ?? "";
                const label = (f.name || "Columna " + (j+1)) + " · fila " + (i+1);
                const { attrs, grip } = cells.cell(i,j,label);
                const formula = row.formulas?.[f.id];
                const invalid = !formula && f.kind !== "formula" && invalidCell(f, raw);
                return <td key={f.id} colSpan={span} {...attrs} {...range.cell(i,j)} onPaste={e => paste(e,i,j)} className={formula || f.kind === "formula" ? "pm-result" : ""}
                  data-invalid={invalid || undefined}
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
                      <select value={raw} disabled={locked} aria-label={label} onChange={e => {
                        if (e.target.selectedOptions[0]?.hasAttribute("data-create")) {
                          setNotice("");
                          setOption({rowId:row.id,fieldId:f.id,text:""});
                        } else fill(i,j,e.target.value);
                      }}>
                        <option value="">—</option>
                        <option data-create value="|">+ Crear opción…</option>
                        {raw && !choices[j].includes(raw) && <option value={raw} disabled>{raw} · revisar</option>}
                        {choices[j].map((opt,n) => <option key={n} value={opt}>{opt}</option>)}
                      </select> :
                      <input type={f.kind === "date" ? "date" : "text"} aria-label={label} aria-invalid={invalid || undefined} disabled={locked}
                        inputMode={["number","money"].includes(f.kind) ? "decimal" : undefined}
                        placeholder={f.kind === "money" ? "COP" : undefined}
                        value={raw} maxLength={moduleLimits.cell} onChange={e => fill(i,j,e.target.value)}
                        onBlur={e=>{if(f.kind==="money"){
                          const normalized=pastedAmount(e.currentTarget.value,true);
                          if(normalized!==e.currentTarget.value)fill(i,j,normalized);
                        }}} />}
                  {range.fillHandle(i,j)}</div>
                </td>;
              })}
              <td><div className="pm-bar">
                <button type="button" disabled={locked || filtered || i === 0} aria-label={"Subir fila " + (i+1)}
                  onClick={() => replace(reorder(rows,i,i-1))}>↑</button>
                <button type="button" disabled={locked || filtered || i === rows.length-1} aria-label={"Bajar fila " + (i+1)}
                  onClick={() => replace(reorder(rows,i,i+1))}>↓</button>
                <button type="button" aria-label={"Duplicar fila " + (i+1)} disabled={locked || rows.length >= moduleLimits.rows}
                  onClick={() => replace([...rows.slice(0,i+1), duplicateModuleRow(row), ...rows.slice(i+1)])}>⧉</button>
                <button type="button" aria-label={"Eliminar fila " + (i+1)} disabled={locked} onClick={() => {
                  const linked = referencingModule(modules, model.id, { row: row.id });
                  if (linked) return setNotice("El módulo «" + linked.title + "» utiliza esta fila. Modifica su fórmula antes de quitarla.");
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
            {fields.map((f,j) => <td key={f.id} style={range.style(j)} data-pinned={j<=range.pinned||undefined}>{f.summary !== "none" &&
              <><small>{summaries[f.summary]}</small> {display(result.totals?.get(f.id),
                f.summary !== "count" && (f.kind === "money" || f.currency))}</>}</td>)}<td />
          </tr>
        </tfoot>}
      </table>
    </div>
    {cells.menu}
    {range.dialog}
    {editing && !locked && <CellFormulaEditor {...editing} model={model} modules={modules}
      dismiss={() => setEditing(undefined)} apply={(next,i,j) => {
        setEditing(undefined); replace(next); cells.activate(i,j,next);
      }} />}
  </>;
}
