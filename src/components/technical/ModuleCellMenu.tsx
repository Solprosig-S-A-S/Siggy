import React, { useContext, useEffect, useLayoutEffect, useMemo, useState } from "react";
import { applyCellAction, cellActions, moduleCell, operations, type CellAction, type ModuleCell } from "../../services/moduleCells";
import { isNumericField, type calculateModule, type ModuleRow, type TechnicalModule } from "../../../supabase/functions/_shared/technicalModules";
import { address, displayFormula, linkedModules, writable,referenceName } from "../../services/moduleCellFormula";
import { CellFormulaEditor } from "./CellFormulaEditor";
import { SheetDialog } from "../SheetDialog";
import "./ModuleCellMenu.css";
import "./CellSelection.css";
import { affectedResults } from "../../services/sheetTools";
import {readActiveCells,type ActivePosition} from "../../services/technicalWorkflowService";
import {technicalSimulation} from "../../lib/technicalSimulationMode";

type Selection = { source: ModuleCell; target?: ModuleCell; dragging: boolean } | null;
type ActiveCell = {
  moduleId: string; rowId: string; fieldId: string;
  code: string; label: string; title: string; formula?: string; inputs?:string;
};

function identify(model: TechnicalModule, i: number, j: number, modules: TechnicalModule[]): ActiveCell {
  const row = model.rows[i], field = model.fields[j];
  const formula = row.formulas?.[field.id];
  return {
    moduleId: model.id, rowId: row.id, fieldId: field.id,
    code: address(i,j), label: (field.name || "Columna " + (j+1)) + " · fila " + (i+1),
    title: model.title || "Módulo nuevo",
    inputs:formula?.refs.map(ref=>referenceName(ref,linkedModules(model,modules))).join(", "),
    formula: formula ? displayFormula(formula, linkedModules(model,modules)) : field.formula,
  };
}

const CellContext = React.createContext<{
  peers:ActivePosition[];unavailable:boolean;
  picks:ActiveCell[];pick:React.Dispatch<React.SetStateAction<ActiveCell[]>>;editors:Map<string,()=>void>;
  selection: Selection;
  select: React.Dispatch<React.SetStateAction<Selection>>;
  current: ActiveCell | null;
  setCurrent: React.Dispatch<React.SetStateAction<ActiveCell | null>>;
} | null>(null);

// One scope per open project, and a separate one inside each modal editor.
export function ModuleCellScope({ children,project }: { children: React.ReactNode;project?:string }) {
  const [selection, select] = useState<Selection>(null);
  const [current, setCurrent] = useState<ActiveCell | null>(null);
  const [picks,pick]=useState<ActiveCell[]>([]);
  const [editors]=useState(()=>new Map<string,()=>void>());
  const [peers,positions]=useState<ActivePosition[]>([]);
  const [unavailable,offline]=useState(false);
  const pointer=React.useRef(current);
  pointer.current=current;
  useEffect(()=>{
    if(!project)return;
    let live=true,busy=false;
    const channel=technicalSimulation&&typeof BroadcastChannel!=="undefined"?new BroadcastChannel("technical-simulator-"+project):null;
    const tab=crypto.randomUUID();
    const seen=new Map<string,{at:number;cell:ActivePosition}>();
    if(channel)channel.onmessage=({data})=>{
      if(data?.tab && data.tab!==tab && typeof data.cell?.module==="string"){
        seen.set(data.tab,{at:Date.now(),cell:{...data.cell,name:"Otra pestaña"}});
        positions([...seen.values()].map(v=>v.cell));
      }
    };
    const beat=async()=>{
      if(!live||busy||document.hidden)return;
      busy=true;
      try{
        const cell=pointer.current;
        if(channel){
          if(cell)channel.postMessage({tab,cell:{module:cell.moduleId,row:cell.rowId,field:cell.fieldId}});
          for(const [id,v] of seen)if(Date.now()-v.at>11000)seen.delete(id);
          positions([...seen.values()].map(v=>v.cell));
        }else{
          const list=await readActiveCells(project,cell);
          if(live){positions(list);offline(false);}
        }
      }catch{if(live){positions([]);offline(true);}}
      finally{busy=false;}
    };
    void beat();
    const timer=setInterval(beat,channel?2500:6000);
    return ()=>{live=false;clearInterval(timer);channel?.close();};
  },[project]);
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
  return <CellContext.Provider value={{ selection, select, current, setCurrent,picks,pick,editors,peers,unavailable }}>{children}</CellContext.Provider>;
}

export function CellSelectionBar() {
  const { current, selection,picks,pick,editors,peers,unavailable } = useContext(CellContext)!;
  const from = selection?.source;
  const isSource = from && current?.moduleId === from.model.id && current.code === address(from.row,from.column);
  return <div className="pm-active-bar" role="status" aria-label="Celda seleccionada" aria-atomic="true">
    {current ? <>
      {from && !isSource && <span className="pm-origin-code">Origen {address(from.row,from.column)} →</span>}
      <b data-tone={isSource ? 0 : "result"}>{from && (isSource ? "Origen " : "Destino ")}{current.code}</b>
      <strong title={current.label}>{current.label}</strong>
      <span className="pm-active-module" title={current.title}>{current.title}</span>
      {current.formula && <code title={current.formula}>ƒx {current.formula}</code>}
      {current.inputs&&<small title={current.inputs}>{current.inputs.slice(0,34)}{current.inputs.length>34?"…":""} → {current.code}</small>}
      <button type="button" title="Ctrl + clic para elegir entradas separadas" onClick={()=>editors.get(current.moduleId)?.()}>ƒx Editar operación</button>
      {!!picks.length&&<button type="button" onClick={()=>pick([])}>Limpiar {picks.length} entradas</button>}
    </> : <small>Selecciona una celda para ver su referencia y su nombre.</small>}
    {unavailable&&<small>Presencia sin conexión</small>}
    {peers.map((p,i)=><span key={i} style={{borderBottom:"3px solid "+peerColor(i)}}>{p.name}{p.module===current?.moduleId&&p.row===current.rowId&&p.field===current.fieldId?" · misma celda":""}</span>)}
  </div>;
}
const peerColor=(index:number)=>["#ae4092","#c45b1d","#3254bc","#098570"][index%4];
const transferType = "application/x-siggy-module-cell";

export function useModuleCells(model: TechnicalModule, modules: TechnicalModule[], locked: boolean,
  values: ReturnType<typeof calculateModule>["values"] | undefined, replace: (rows: ModuleRow[]) => void,
  distribute:(source:ModuleCell,dest:ModuleCell)=>void) {
  const { selection, select, current, setCurrent,picks,pick:toggle,editors,peers } = useContext(CellContext)!;
  const matches=(p:ActiveCell,i:number,j:number)=>p.moduleId===model.id&&p.rowId===model.rows[i].id&&p.fieldId===model.fields[j].id;
  const tables=linkedModules(model,modules);
  const names=picks.map(p=>referenceName({row:p.rowId,field:p.fieldId,module:p.moduleId===model.id?undefined:p.moduleId},tables));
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
    const peer=peers.findIndex(p=>p.module===model.id&&p.row===model.rows[i].id&&p.field===model.fields[j].id);
    const track = { onFocusCapture: focus, onPointerDownCapture: focus, onClick: focus,
      "data-peer":peer>=0?peer%4:undefined };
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
      "aria-selected":picks.some(p=>matches(p,i,j)),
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
        if((e.ctrlKey||e.metaKey)&&isNumericField(model.fields[j])){
          e.preventDefault();e.stopPropagation();
          toggle(old=>old.some(p=>matches(p,i,j))?old.filter(p=>!matches(p,i,j)):[...old,identify(model,i,j,modules)].slice(-64));
          return;
        }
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
    cell, row, column, activate,names,
    register(fn:()=>void){editors.set(model.id,fn);return ()=>{editors.delete(model.id);};},
    picking: !!source && !target,
    hint: source && !target && !selection.dragging && <small role="status">
      Elige el destino de {source.label}. <button type="button" onClick={() => select(null)}>Cancelar selección</button>
    </small>,
    menu: enabled && source && target?.model === model && <CellMenu source={source} target={target} modules={modules}
      distribute={()=>{select(null);distribute(source,target);}}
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

function CellMenu({ source, target, dismiss, apply, modules, distribute }: {
  distribute:()=>void;
  modules: TechnicalModule[];
  source: ModuleCell; target: ModuleCell; dismiss: () => void; apply: (rows: ModuleRow[], i?:number, j?:number) => void;
}) {
  const [action, setAction] = useState<CellAction>();
  const [mode, setMode] = useState<"manual" | "ai" | "link">();
  const canLink = source.model.restricted === target.model.restricted &&
    isNumericField(source.field) && target.model.fields.some((_, i) => writable(target.model, i));
  const [reverse, setReverse] = useState(false);
  const choices = cellActions(source, target);
  const block = source.model.restricted && !target.model.restricted ? "El dato pertenece a un módulo restringido. Elige un destino con el mismo acceso."
    : !source.raw.trim() ? "La celda de origen está vacía."
    : "Esta celda se calcula con una fórmula. Elige una celda editable como destino.";
  const preview = useMemo(() => {
    if (!action) return;
    try {
      const result=applyCellAction(source,target,action,reverse,modules);
      return {...result,impact:affectedResults(target.model,result.rows,modules),error:""};
    }
    catch (e) { return { error: (e as Error).message, rows: undefined, result: "" }; }
  }, [source, target, action, reverse, modules]);
  if (mode) return <CellFormulaEditor model={target.model} modules={modules} source={source}
    row={target.row} column={target.column} startAI={mode === "ai"} link={mode==="link"} apply={apply} dismiss={dismiss}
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
        {source.numeric!=null && writable(target.model,target.column) &&
          <button type="button" onClick={distribute}>Distribuir entre celdas</button>}
        {writable(target.model,target.column) && <button type="button" onClick={()=>setMode("link")}>Vincular celdas</button>}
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
              {!!preview.impact?.length && <details><summary>Resultados afectados ({preview.impact.length})</summary>
                <div className="pm-impact">{preview.impact.map((item,i)=><div key={i}>{item}</div>)}</div>
              </details>}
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
