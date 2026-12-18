import React, { useContext, useEffect, useLayoutEffect, useMemo, useState } from "react";
import { applyCellAction, cellActions, moduleCell, operations, type CellAction, type ModuleCell } from "../../services/moduleCells";
import { isNumericField, type calculateModule, type ModuleRow, type TechnicalModule } from "../../../supabase/functions/_shared/technicalModules";
import { address, displayFormula, linkedModules, writable } from "../../services/moduleCellFormula";
import { CellFormulaEditor } from "./CellFormulaEditor";
import { SheetDialog } from "../SheetDialog";
import "./ModuleCellMenu.css";
import "./CellSelection.css";

type Selection = { source: ModuleCell; target?: ModuleCell; dragging: boolean } | null;
type ActiveCell = {
  moduleId: string; rowId: string; fieldId: string;
  code: string; label: string; title: string; formula?: string;
};

function identify(model: TechnicalModule, i: number, j: number, modules: TechnicalModule[]): ActiveCell {
  const row = model.rows[i], field = model.fields[j];
  const formula = row.formulas?.[field.id];
  return {
    moduleId: model.id, rowId: row.id, fieldId: field.id,
    code: address(i,j), label: (field.name || "Columna " + (j+1)) + " · fila " + (i+1),
    title: model.title || "Módulo nuevo",
    formula: formula ? displayFormula(formula, linkedModules(model,modules)) : field.formula,
  };
}

const CellContext = React.createContext<{
  selection: Selection;
  select: React.Dispatch<React.SetStateAction<Selection>>;
  current: ActiveCell | null;
  setCurrent: React.Dispatch<React.SetStateAction<ActiveCell | null>>;
} | null>(null);

// One scope per open project, and a separate one inside each modal editor.
export function ModuleCellScope({ children }: { children: React.ReactNode }) {
  const [selection, select] = useState<Selection>(null);
  const [current, setCurrent] = useState<ActiveCell | null>(null);
  useEffect(() => {
    if (!selection || selection.target || selection.dragging) return;
    function escape(e: KeyboardEvent) {
      if (e.key === "Escape") {
        e.stopPropagation();
        e.preventDefault();
        select(null);
      }
    }
    document.addEventListener("keydown", escape, true);
    return () => document.removeEventListener("keydown", escape, true);
  }, [selection]);
  return <CellContext.Provider value={{ selection, select, current, setCurrent }}>{children}</CellContext.Provider>;
}

export function CellSelectionBar() {
  const { current, selection } = useContext(CellContext)!;
  const from = selection?.source;
  const isSource = from && current?.moduleId === from.model.id && current.code === address(from.row,from.column);
  return <div className="pm-active-bar" role="status" aria-label="Celda seleccionada" aria-atomic="true">
    {current ? <>
      {from && !isSource && <span className="pm-origin-code">Origen {address(from.row,from.column)} →</span>}
      <b data-tone={isSource ? 0 : "result"}>{from && (isSource ? "Origen " : "Destino ")}{current.code}</b>
      <strong title={current.label}>{current.label}</strong>
      <span className="pm-active-module" title={current.title}>{current.title}</span>
      {current.formula && <code title={current.formula}>ƒx {current.formula}</code>}
    </> : <small>Selecciona una celda para ver su referencia y su nombre.</small>}
  </div>;
}

const transferType = "application/x-siggy-module-cell";

export function useModuleCells(model: TechnicalModule, modules: TechnicalModule[], locked: boolean,
  values: ReturnType<typeof calculateModule>["values"] | undefined, replace: (rows: ModuleRow[]) => void) {
  const { selection, select, current, setCurrent } = useContext(CellContext)!;
  const source = selection?.source;
  const target = selection?.target;
  const enabled = !locked && !!values;
  const here = current?.moduleId === model.id ? current : null;
  const row = here ? model.rows.findIndex(r => r.id === here.rowId) : -1;
  const column = here ? model.fields.findIndex(f => f.id === here.fieldId) : -1;
  function activate(i: number, j: number, rows = model.rows) {
    if (here && here.rowId === rows[i].id && here.fieldId === model.fields[j].id) return;
    setCurrent(identify({ ...model, rows },i,j,modules));
  }
  // Follow the selected record after a reorder or a rename, never its old position.
  useLayoutEffect(() => {
    if (!here) return;
    if (row < 0 || column < 0) { setCurrent(null); return; }
    const next = identify(model,row,column,modules);
    if (next.code !== here.code || next.label !== here.label || next.title !== here.title || next.formula !== here.formula)
      setCurrent(next);
  }, [model, modules, here, row, column, setCurrent]);
  useLayoutEffect(() => () => {
    setCurrent(c => c?.moduleId === model.id ? null : c);
  }, [model.id, setCurrent]);
  useLayoutEffect(() => () => {
    select(s => s?.source.model === model || s?.target?.model === model ? null : s);
  }, [model, enabled, select]);

  function cell(i: number, j: number, label: string) {
    const focus = () => activate(i,j);
    const track = { onFocusCapture: focus, onPointerDownCapture: focus, onClick: focus };
    if (!enabled) return { attrs:track };
    const active = source?.model === model && source.row === i && source.column === j;
    const pick = () => moduleCell(model, i, j, values!);
    function choose() {
      if (active) select(null);
      else if (source) select({ source, target: pick(), dragging: false });
      else select({ source: pick(), dragging: false });
    }
    const attrs: React.TdHTMLAttributes<HTMLTableCellElement> = {
      ...track,
      onDragEnter() { if (selection?.dragging) focus(); },
      onDragOver(e) {
        if (!selection?.dragging || !e.dataTransfer.types.includes(transferType)) return;
        e.preventDefault();
        e.dataTransfer.dropEffect = active ? "none" : "copy";
        if (!active) e.currentTarget.classList.add("pm-drop");
      },
      onDragLeave(e) {
        if (!(e.relatedTarget instanceof Node) || !e.currentTarget.contains(e.relatedTarget))
          e.currentTarget.classList.remove("pm-drop");
      },
      onDrop(e) {
        e.currentTarget.classList.remove("pm-drop");
        if (!selection?.dragging || !e.dataTransfer.types.includes(transferType)) return;
        e.preventDefault();
        e.stopPropagation();
        choose();
      },
      onMouseDown(e) { if (source && !target && !active) e.preventDefault(); },
      onClickCapture(e) {
        if (source && !target && !selection.dragging) {
          e.stopPropagation();
          e.preventDefault();
          choose();
        }
      },
    };
    const grip = <button type="button" className="pm-cell-grip" draggable
      aria-label={"Operar con " + label} aria-pressed={active}
      title="Arrastra a otra celda o pulsa para elegir el origen y el destino"
      onClick={choose}
      onDragStart={e => {
        // Only the in-memory selection contains the data. Nothing sensitive goes to the clipboard.
        e.dataTransfer.effectAllowed = "copy";
        e.dataTransfer.setData(transferType, "cell");
        select({ source: pick(), dragging: true });
      }}
      onDragEnd={() => select(s => s?.dragging ? null : s)}>
      <svg viewBox="0 0 16 20" width="14" height="18" fill="currentColor" aria-hidden="true">
        <path d="M4 3h3v3H4zm5 0h3v3H9zM4 9h3v3H4zm5 0h3v3H9zM4 15h3v3H4zm5 0h3v3H9z" />
      </svg>
    </button>;
    return { attrs, grip };
  }
  return {
    cell, row, column, activate,
    picking: !!source && !target,
    hint: source && !target && !selection.dragging && <small role="status">
      Elige el destino de {source.label}. <button type="button" onClick={() => select(null)}>Cancelar selección</button>
    </small>,
    menu: enabled && source && target?.model === model && <CellMenu source={source} target={target} modules={modules}
      dismiss={() => select(null)} apply={(rows, i = target.row, j = target.column) => {
        select(null); replace(rows); activate(i,j,rows);
      }} />,
  };
}

const number = new Intl.NumberFormat("es-CO", { maximumFractionDigits: 8 });
function labelValue(cell: ModuleCell, value = cell.raw) {
  if (cell.field.kind === "check") return value === "1" ? "Sí" : "No";
  if (!value) return "Vacía";
  if (["number", "money","formula"].includes(cell.field.kind)) {
    const n = Number(value.replace(",", "."));
    return (cell.field.currency || cell.field.kind === "money" ? "$ " : "") + (n && Math.abs(n) < 1e-8 ? value : number.format(n));
  }
  return value;
}

function CellMenu({ source, target, dismiss, apply, modules }: {
  modules: TechnicalModule[];
  source: ModuleCell; target: ModuleCell; dismiss: () => void; apply: (rows: ModuleRow[], i?:number, j?:number) => void;
}) {
  const [action, setAction] = useState<CellAction>();
  const [mode, setMode] = useState<"manual" | "ai">();
  const canLink = source.model.restricted === target.model.restricted &&
    isNumericField(source.field) && target.model.fields.some((_, i) => writable(target.model, i));
  const [reverse, setReverse] = useState(false);
  const choices = cellActions(source, target);
  const block = source.model.restricted && !target.model.restricted ? "El dato pertenece a un módulo restringido. Elige un destino con el mismo acceso."
    : !source.raw.trim() ? "La celda de origen está vacía."
    : "Esta celda se calcula con una fórmula. Elige una celda editable como destino.";
  const preview = useMemo(() => {
    if (!action) return;
    try { return { ...applyCellAction(source, target, action, reverse, modules), error: "" }; }
    catch (e) { return { error: (e as Error).message, rows: undefined, result: "" }; }
  }, [source, target, action, reverse, modules]);
  if (mode) return <CellFormulaEditor model={target.model} modules={modules} source={source}
    row={target.row} column={target.column} startAI={mode === "ai"} apply={apply} dismiss={dismiss}
    back={() => setMode(undefined)} />;
  const [left, right] = reverse ? [source, target] : [target, source];
  const transfer = action === "move" || action === "copy" || action === "swap";
  function card(cell: ModuleCell, title: string) {
    return <div>
      <small>{title} · {address(cell.row,cell.column)}</small>
      <strong>{labelValue(cell)}</strong>
      {source.model !== target.model && <span>{cell.model.title}</span>}
      <span>{cell.label}</span>
    </div>;
  }
  return <SheetDialog title="¿Qué operación quieres hacer?" onDismiss={dismiss}>
    <div className="pm-cell-menu">
      <div className="pm-cell-pair">
        {card(source, "Origen")}
        <svg width="32" height="24" viewBox="0 0 32 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M3 12h24m-7-7 7 7-7 7" />
        </svg>
        {card(target, "Destino")}
      </div>
      {canLink && <div className="pm-formula-modes">
        <button type="button" onClick={() => setMode("manual")}><span aria-hidden="true">ƒx</span> Hacer operación</button>
        <button type="button" onClick={() => setMode("ai")}><span aria-hidden="true">✦</span> Hacerlo con IA</button>
      </div>}
      {choices.length ? <>
        <div className="pm-cell-options" role="group" aria-label="Operaciones disponibles">
          {choices.map((key,i) => <button type="button" key={key} aria-pressed={action === key}
            style={{ animationDelay: i * 22 + "ms" }}
            onClick={() => { setAction(key); setReverse(false); }}>
            <span aria-hidden="true">{operations[key][0]}</span>{operations[key][1]}
          </button>)}
        </div>
        <div className="pm-cell-preview" aria-live="polite" aria-atomic="true">
          {!action ? <span>Elige una operación para ver el resultado.</span> : <>
            {!transfer && <div>
              {action === "percent" ? number.format(source.numeric!) + " % de " + labelValue(target)
                : action === "join" ? labelValue(left) + " & " + labelValue(right)
                : number.format(left.numeric!) + " " + operations[action][0] + " " + number.format(right.numeric!)}
              {(action === "subtract" || action === "divide") &&
                <button type="button" onClick={() => setReverse(!reverse)}>Invertir orden</button>}
            </div>}
            {preview?.error ? <p role="alert">{preview.error}</p> : preview?.rows && <>
              <strong key={action + String(reverse)}>Destino · {labelValue(target, preview.result)}</strong>
              <small>{action === "move" ? "El origen quedará vacío." :
                action === "swap" ? "El origen recibirá el valor del destino." :
                "Se conserva el origen. El resultado se guarda como valor fijo."}</small>
            </>}
          </>}
        </div>
      </> : canLink ? <small>Elige dónde guardar el resultado en el siguiente paso.</small> : <p role="alert">{block}</p>}
      <div className="pm-cell-footer">
        <button type="button" onClick={dismiss}>Cancelar</button>
        {choices.length > 0 && <button type="button" className="sheet-primary" disabled={!preview?.rows}
          onClick={() => { if (preview?.rows) apply(preview.rows); }}>Aplicar al borrador</button>}
      </div>
    </div>
  </SheetDialog>;
}
