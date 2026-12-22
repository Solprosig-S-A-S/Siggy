import React, { useRef, useState } from "react";
import { appStorage, captureAccountGuard } from "../lib/accountStorage";
import { SheetDialog } from "./SheetDialog";
import { useSheetPreferences, validOptions } from "./technical/useSheetPreferences";
import { sheetShortcut } from "./useSheetDraft";
import { protectChange,historyWarning } from "../services/moduleHistory";

type Box = { x: number; y: number; w: number; h: number };
type Layout = {
  visible: string[];
  boxes: Record<string, Box>;
  notes: Record<string, string>;
  slots?: string[];
  parked?: Record<string, Box>;
};
type Arrangement = Omit<Layout, "notes">;
type Panel = { id: string; label: string };
type Gesture = {
  id: string;
  resize: boolean;
  pointer: number;
  x: number;
  y: number;
  original: Layout;
  base: Layout;
  result: Layout;
  unit: number;
  stacked: boolean;
};

const clamp = (n: number, min: number, max: number) => Math.max(min, Math.min(n, max));
const intersects = (a: Box, b: Box) =>
  a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
const bottom = (boxes: Box[]) => Math.max(0, ...boxes.map((box) => box.y + box.h));
const rowSize = 24; // 16px track plus 8px gutter
function validBox(box: Box | undefined): box is Box {
  if (!box) return false;
  const { x, y, w, h } = box;
  return (
    [x, y, w, h].every(Number.isSafeInteger) &&
    x >= 0 &&
    y >= 0 &&
    y < 100000 &&
    w >= 3 &&
    x + w <= 12 &&
    h >= 7 &&
    h <= 64
  );
}
function arrangement({ visible, boxes, slots, parked }: Layout): Arrangement {
  return { visible, boxes, slots, parked };
}
function slotOrder(layout: Layout) {
  const visible = new Set(layout.visible);
  let index = 0;
  return (layout.slots || layout.visible).map((id) => (visible.has(id) ? layout.visible[index++] : id));
}
function move(layout: Layout, id: string, resize: boolean, dx: number, dy: number, stacked: boolean, group:string[] = []) {
  const visible = [...layout.visible];
  const boxes = { ...layout.boxes };
  const members=visible.filter(key=>group.includes(key));
  if (!resize && members.length>1 && members.includes(id)) {
    const rest=visible.filter(key=>!members.includes(key));
    if (stacked) {
      rest.splice(clamp(visible.indexOf(id)+dy-members.indexOf(id),0,rest.length),0,...members);
      if (boxes[id]) rest.forEach((key,i)=>{ boxes[key]=layout.boxes[visible[i]]; });
      return {...layout,visible:rest,boxes};
    }
    const originals=members.map(key=>boxes[key]);
    const x=clamp(dx,-Math.min(...originals.map(b=>b.x)),12-Math.max(...originals.map(b=>b.x+b.w)));
    const y=clamp(dy,-Math.min(...originals.map(b=>b.y)),bottom(Object.values(boxes)));
    for (const key of members) boxes[key]={...boxes[key],x:boxes[key].x+x,y:boxes[key].y+y};
    const placed=members.map(key=>boxes[key]);
    for(const key of rest) {
      let box=boxes[key], hit:Box|undefined;
      while ((hit=placed.find(b=>intersects(b,box)))) box={...box,y:hit.y+hit.h};
      boxes[key]=box;
      placed.push(box);
    }
    visible.sort((a,b)=>boxes[a].y-boxes[b].y || boxes[a].x-boxes[b].x);
    return {...layout,visible,boxes};
  }
  if (stacked) {
    const index = visible.indexOf(id);
    visible.splice(index, 1);
    visible.splice(clamp(index + dy, 0, visible.length), 0, id);
    // Keep the desktop slots when reordering in a narrow view.
    if (boxes[id])
      visible.forEach((key, i) => {
        boxes[key] = layout.boxes[layout.visible[i]];
      });
    return { ...layout, visible, boxes };
  }
  const old = boxes[id];
  const target = resize
    ? { ...old, w: clamp(old.w + dx, 3, 12 - old.x), h: clamp(old.h + dy, 7, 64) }
    : { ...old, x: clamp(old.x + dx, 0, 12 - old.w), y: clamp(old.y + dy, 0, bottom(Object.values(boxes))) };
  // Dropping on the centre of another tile exchanges slots, even across different row sizes.
  if (!resize) {
    const destination = visible.find((key) => {
      if (key === id) return false;
      const other = boxes[key];
      return (
        Math.abs(other.x + other.w / 2 - (old.x + old.w / 2 + dx)) <= other.w / 3 &&
        Math.abs(other.y + other.h / 2 - (old.y + old.h / 2 + dy)) <= other.h / 3
      );
    });
    if (destination) {
      boxes[id] = boxes[destination];
      boxes[destination] = old;
      const from = visible.indexOf(id),
        to = visible.indexOf(destination);
      [visible[from], visible[to]] = [destination, id];
      return { ...layout, visible, boxes };
    }
  }
  boxes[id] = target;
  const placed = [target];
  // Swap matching slots. For other collisions, move only the intersecting tiles down.
  for (const key of visible) {
    if (key === id) continue;
    let box = boxes[key];
    if (!resize && intersects(box, target) && box.w === old.w && box.h === old.h && !intersects(target, old))
      box = old;
    let hit;
    while ((hit = placed.find((other) => intersects(box, other)))) box = { ...box, y: hit.y + hit.h };
    boxes[key] = box;
    placed.push(box);
  }
  visible.sort((a, b) => boxes[a].y - boxes[b].y || boxes[a].x - boxes[b].x);
  return { ...layout, visible, boxes };
}

function readLayout(key: string, defaults: Layout, panels: Panel[], current?: Layout): Layout {
  try {
    const raw = current ? null : appStorage.getItem(key);
    if (!current && !raw) return defaults;
    const stored: Layout & { version?: number } = current ? { ...current, version: 2 } : JSON.parse(raw!);
    const { visible, boxes, notes, parked } = stored;
    if (!Array.isArray(visible) || !notes || new Set(visible).size !== visible.length) return defaults;
    const valid = new Set(panels.map((p) => p.id));
    for (const [id, text] of Object.entries(notes)) {
      if (!/^note-[a-f0-9-]+$/.test(id) || typeof text !== "string") return defaults;
      valid.add(id);
    }
    const order = visible.filter((id) => valid.has(id));
    const slots = Array.isArray(stored.slots) ? stored.slots.filter(id => valid.has(id)) : undefined;
    const result: Layout = { visible: order, boxes: {}, notes };
    if (
      Array.isArray(slots) &&
      new Set(slots).size === slots.length &&
      order.every((id) => slots.includes(id))
    ) {
      result.slots = slots;
      result.parked = Object.fromEntries(
        Object.entries(parked || {}).filter(
          ([id, box]) => slots.includes(id) && !order.includes(id) && validBox(box),
        ),
      );
    }
    // Existing workbooks keep their exact positions. Append the new project tables once.
    const additions = defaults.visible.filter(id => !order.includes(id) && (
      (id.startsWith("module-") && !result.slots?.includes(id)) ||
      (stored.version !== 2 && ["pdt", "distribution", "followup"].includes(id))
    ));
    result.visible = [...order, ...additions];
    if (result.slots) result.slots = [...result.slots, ...additions.filter((id) => !result.slots!.includes(id))];
    // A missing rectangle in an older layout must never hide notes or reset the order.
    if (!boxes || !Object.keys(boxes).length) return result;
    const placed: Box[] = [];
    for (const id of order) {
      const box = boxes[id];
      if (!validBox(box) || placed.some((other) => intersects(box, other))) return result;
      placed.push(box);
    }
    result.boxes = Object.fromEntries(order.map((id) => [id, boxes[id]]));
    for (const id of additions) {
      const box = { x: 0, y: bottom(placed), w: 12, h: 14 };
      result.boxes[id] = box;
      placed.push(box);
    }
    return result;
  } catch {
    return defaults;
  }
}

export function useSheetBoard(
  project: string,
  prefix: string,
  primary: readonly Panel[],
  extras: Panel[],
  touring: boolean,
  modules: Panel[],
  createModule?: () => void,
) {
  const key = "technical-board:v1:" + project;
  const defaults: Layout = { visible: [...primary, ...modules].map((p) => p.id), boxes: {}, notes: {} };
  const available = [...primary, ...extras, ...modules];
  const ids = modules.map(m => m.id).join(",");
  const [known, setKnown] = useState(ids);
  const [guard] = useState(() => captureAccountGuard());
  const noteStarted = useRef("");
  const [deletingNote,setDeletingNote] = useState("");
  const [stored, setLayout] = useState(() => readLayout(key, defaults, available));
  const layout = known === ids ? stored : readLayout(key, defaults, available, stored);
  const persisted = useRef<string | null | undefined>(undefined);
  if (persisted.current === undefined) {
    try {
      persisted.current = appStorage.getItem(key);
    } catch {
      persisted.current = null;
    }
  }
  const undo = useRef<Arrangement[]>([]);
  const redo = useRef<Arrangement[]>([]);
  const [complete, setComplete] = useState(false);
  const [editing, setEditing] = useState(false);
  const [adding, setAdding] = useState(false);
  const [manager,manage]=useState(false);
  const [group,groupBy]=useState<string[]>([]);
  const [focus,focusOn]=useState("");
  const [query,search]=useState("");
  const [name,setName]=useState("");
  type Settings={colors:Record<string,string>; minimized:string[]; layouts:{name:string;layout:Arrangement;colors:Record<string,string>;minimized:string[]}[]};
  const validColors=(items:Settings["colors"])=>validOptions(items) &&
    Object.values(items).every(color=>typeof color==="string" && /^#[a-f0-9]{6}$/i.test(color));
  const validIds=(ids:string[])=>Array.isArray(ids) && ids.every(id=>typeof id==="string");
  const options=useSheetPreferences<Settings>("layout:"+project,{colors:{},minimized:[],layouts:[]},{
    colors:validColors, minimized:validIds,
    layouts:items=>Array.isArray(items) && items.every(view=>view && typeof view.name==="string" &&
      validColors(view.colors) && validIds(view.minimized) && validIds(view.layout?.visible)),
  });
  const {colors,minimized,layouts}=options.value;
  const [warning, setWarning] = useState("");
  const matrix = useRef<HTMLDivElement>(null);
  const gesture = useRef<Gesture | null>(null);
  // A project update can add/remove panels independently of the personal layout.
  if (known !== ids) {
    setKnown(ids);
    setLayout(layout);
    undo.current = [];
    redo.current = [];
    gesture.current = null;
  }
  const panels = [
    ...available,
    ...Object.keys(layout.notes).map((id, i) => ({ id, label: "Nota " + (i + 1) })),
  ];
  const shown = touring ? primary.map(p => p.id) : layout.visible;
  const isolated=!touring && !editing && shown.includes(focus) ? focus : "";
  function navigate(id:string) {
    if (minimized.includes(id)) options.update({minimized:minimized.filter(k=>k!==id)});
    if(focus && focus!==id) focusOn("");
    if(!shown.includes(id) && !add(id)) return;
    manage(false);
    requestAnimationFrame(()=>{
      const element=document.getElementById(prefix+id);
      element?.focus({preventScroll:true});
      element?.scrollIntoView({block:"start"});
    });
  }
  React.useEffect(()=>{
    function shortcut(e:KeyboardEvent) {
      if(touring || document.querySelector("dialog[open]")) return;
      if(e.key==="Escape") focusOn("");
      if((e.metaKey||e.ctrlKey)&&e.shiftKey&&e.key.toLowerCase()==="f") { e.preventDefault(); manage(true); }
    }
    window.addEventListener("keydown",shortcut);
    return ()=>window.removeEventListener("keydown",shortcut);
  },[touring]);
  const full = complete && !touring && !editing;
  const positioned = Object.keys(layout.boxes).length > 0;
  const custom = !touring && !full && positioned;
  const isEditing = editing && !touring;
  const stacked = () =>
    Boolean(matrix.current?.closest(".is-stacked")) || (matrix.current?.clientWidth || 0) < 940;
  function save(next: Layout, previous: Layout | null = layout) {
    try {
      guard();
      if (appStorage.getItem(key) !== persisted.current) {
        setWarning(
          "La distribución cambió en otra pestaña. Copia tus notas y recarga antes de continuar.",
        );
        return false;
      }
      const serialized = JSON.stringify({ ...next, version: 2 });
      appStorage.setItem(key, serialized);
      persisted.current = serialized;
      setWarning("");
    } catch {
      setWarning(
        "No se pudo guardar esta distribución o nota en el navegador. Conserva una copia antes de salir.",
      );
      return false;
    }
    if (previous && (previous.visible !== next.visible || previous.boxes !== next.boxes)) {
      undo.current = [...undo.current.slice(-29), arrangement(previous)];
      redo.current = [];
    }
    setLayout(next);
    return true;
  }
  function restore(from: Arrangement[], to: Arrangement[]) {
    const prior = from[from.length - 1];
    if (!prior || !save({ ...layout, ...prior }, null)) return;
    from.pop();
    to.push(arrangement(layout));
  }
  function place(id: string, position: number) {
    if (!save(move(layout, id, false, 0, position - layout.visible.indexOf(id), true, group))) return;
    requestAnimationFrame(() => document.getElementById(prefix + id)?.scrollIntoView({ block: "start" }));
  }
  function snapshot() {
    if (custom || stacked() || !matrix.current) return layout;
    const parent = matrix.current.getBoundingClientRect();
    const unit = (parent.width + 8) / 12;
    const boxes: Layout["boxes"] = {};
    for (const tile of matrix.current.querySelectorAll<HTMLElement>(".board-tile:not([hidden])")) {
      const rect = tile.getBoundingClientRect();
      boxes[tile.dataset.tile!] = {
        x: Math.round((rect.left - parent.left) / unit),
        y: Math.round((rect.top - parent.top) / rowSize),
        w: Math.round((rect.width + 8) / unit),
        h: clamp(
          Math.round((rect.bottom - parent.top + 8) / rowSize) -
            Math.round((rect.top - parent.top) / rowSize),
          7,
          64,
        ),
      };
    }
    return { ...layout, boxes };
  }
  function add(id: string, text = "") {
    const notes = { ...layout.notes };
    if (id === "note") {
      id = "note-" + crypto.randomUUID();
      notes[id] = text;
    }
    const slots = slotOrder(layout);
    if (!slots.includes(id)) slots.push(id);
    const visible = slots.filter((key) => key === id || layout.visible.includes(key));
    const parked = { ...layout.parked };
    const previous = parked[id];
    delete parked[id];
    const boxes = { ...layout.boxes };
    if (positioned) {
      const occupied = Object.values(boxes);
      if (previous && !occupied.some((box) => intersects(box, previous))) {
        boxes[id] = previous;
      } else {
        boxes[id] = { x: 0, y: bottom(occupied), w: 6, h: 12 };
      }
      const positions = Object.values(boxes).sort((a, b) => a.y - b.y || a.x - b.x);
      visible.forEach((key, i) => {
        boxes[key] = positions[i];
      });
    }
    if (!save({ visible, boxes, notes, slots, parked })) return false;
    setAdding(false);
    setComplete(false);
    setEditing(true);
    requestAnimationFrame(() => document.getElementById(prefix + id)?.scrollIntoView({ block: "center" }));
    return true;
  }
  async function remove(id: string, erase = false) {
    const boxes = { ...layout.boxes };
    const notes = { ...layout.notes };
    const slots = slotOrder(layout).filter((key) => !erase || key !== id);
    const parked = { ...layout.parked };
    if (!erase && boxes[id]) parked[id] = boxes[id];
    if (erase) {
      if (notes[id]) {
        if (deletingNote || !window.confirm("¿Eliminar esta nota? Podrás recuperarla en Historial de hoy hasta medianoche en Cartagena.")) return;
        const version = persisted.current;
        setDeletingNote(id);
        try {
          await protectChange(project,"Nota eliminada",notes[id]);
          guard();
          if (version !== persisted.current || appStorage.getItem(key) !== version) {
            setWarning("La hoja cambió. Revisa la nota antes de volver a eliminarla.");
            return;
          }
        } catch { setWarning(historyWarning + " La nota se conserva."); return; }
        finally { setDeletingNote(""); }
      }
      delete notes[id];
    }
    delete boxes[id];
    const saved = save(
      { visible: layout.visible.filter((key) => key !== id), boxes, notes, slots, parked },
      erase ? null : layout,
    );
    if (saved && erase) {
      undo.current = [];
      redo.current = [];
    }
  }
  function handle(id: string, resize: boolean) {
    return {
      onPointerDown(event: React.PointerEvent<HTMLButtonElement>) {
        if (event.button !== 0 || gesture.current || !matrix.current) return;
        event.currentTarget.setPointerCapture(event.pointerId);
        gesture.current = {
          id,
          resize,
          pointer: event.pointerId,
          x: event.clientX,
          y: event.clientY,
          original: layout,
          base: snapshot(),
          result: layout,
          unit: (matrix.current.clientWidth + 8) / 12,
          stacked: stacked(),
        };
      },
      onPointerMove(event: React.PointerEvent<HTMLButtonElement>) {
        const g = gesture.current;
        if (!g || g.pointer !== event.pointerId) return;
        const dx = Math.round((event.clientX - g.x) / g.unit);
        const dy = Math.round((event.clientY - g.y) / (g.stacked ? 90 : rowSize));
        g.result = dx || dy ? move(g.base, g.id, g.resize, dx, dy, g.stacked,group) : g.original;
        setLayout(g.result);
      },
      onPointerUp(event: React.PointerEvent<HTMLButtonElement>) {
        const g = gesture.current;
        if (g?.pointer !== event.pointerId) return;
        gesture.current = null;
        if (g.result !== g.original && !save(g.result, g.original)) setLayout(g.original);
      },
      onLostPointerCapture() {
        if (gesture.current) setLayout(gesture.current.original);
        gesture.current = null;
      },
      onKeyDown(event: React.KeyboardEvent<HTMLButtonElement>) {
        const dx = Number(event.key === "ArrowRight") - Number(event.key === "ArrowLeft");
        const dy = Number(event.key === "ArrowDown") - Number(event.key === "ArrowUp");
        if (!dx && !dy) return;
        event.preventDefault();
        save(move(snapshot(), id, resize, dx, dy, stacked(),group));
      },
    };
  }
  const hidden = panels.filter((p) => !layout.visible.includes(p.id));
  const fold=(s:string)=>s.normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase();
  function matches(p:Panel) {
    const term=fold(query.trim());
    if(!term || fold(p.label).includes(term))return true;
    const el=document.getElementById(prefix+p.id);
    return el && (fold(el.textContent || "").includes(term) ||
      Array.from(el.querySelectorAll<HTMLInputElement|HTMLTextAreaElement>("input,textarea")).some(node=>fold(node.value).includes(term)));
  }
  return {
    navigate,
    restoreNote: (text:string) => {
      guard();
      if (appStorage.getItem(key) !== persisted.current) throw new Error("Recarga la hoja antes de recuperar la nota.");
      if (!add("note",text)) throw new Error("No se pudo guardar la nota. Libera espacio y vuelve a intentarlo.");
    },
    sections: shown.map((id) => panels.find((panel) => panel.id === id)!),
    viewActions: !touring && (
      <>
        <button type="button" onClick={()=>{search("");manage(true);}} title="Ctrl + Mayús + F">Mapa y vistas</button>
        {!editing && (
          <button type="button" aria-pressed={full} onClick={() => setComplete(!full)}>
            {full ? "Volver a mi distribución" : "Tablas completas"}
          </button>
        )}
      </>
    ),
    actions: !touring && (
      <>
        <button
          type="button"
          aria-pressed={editing}
          onClick={() => {
            setComplete(false);
            groupBy([]); focusOn(""); setEditing(!editing);
          }}
        >
          {editing ? "Listo" : "Organizar"}
        </button>
        {isolated && <button type="button" onClick={()=>focusOn("")}>Salir del enfoque</button>}
        <button type="button" className="sheet-primary" onClick={() => setAdding(true)}>
          + Cuadro
        </button>
        {editing && (
          <>
            <button
              type="button"
              disabled={!undo.current.length}
              onClick={() => restore(undo.current, redo.current)}
            >
              Deshacer
            </button>
            <button
              type="button"
              disabled={!redo.current.length}
              onClick={() => restore(redo.current, undo.current)}
            >
              Rehacer
            </button>
          </>
        )}
      </>
    ),
    render(children: React.ReactElement<{ children: React.ReactNode }>) {
      const content = React.Children.toArray(children.props.children);
      return (
        <>
          {manager && <SheetDialog title="Mapa del proyecto y vistas" onDismiss={()=>manage(false)} wide>
            <div className="sheet-toolbox">
              <label>Buscar en el proyecto<input type="search" autoFocus placeholder="Cuadro, empresa, actividad o valor" value={query} onChange={e=>search(e.target.value)}/></label>
              <div className="board-mini">
                {[...shown,...hidden.map(p=>p.id)].map(id=>{
                  const p=panels.find(p=>p.id===id)!;
                  if(!matches(p))return null;
                  const b=layout.boxes[id];
                  return <button type="button" key={id} style={{borderLeftColor:colors[id]||"#078377",
                    gridColumn:"span "+(b?.w||4)}} onClick={()=>navigate(id)}>
                    <small>{shown.includes(id)?String(shown.indexOf(id)+1).padStart(2,"0"):"Oculto"}</small> {p.label}
                  </button>;
                })}
              </div>
              <strong>Distribuciones personales</strong>
              <div className="sheet-tools">
                <input aria-label="Nombre de la vista" value={name} maxLength={60} onChange={e=>setName(e.target.value)} placeholder="Nombre de la vista"/>
                <button type="button" disabled={!name.trim() || layouts.some(l=>l.name===name.trim())} onClick={()=>{
                  if(options.update({layouts:[...layouts,{name:name.trim(),layout:arrangement(layout),colors,minimized}]}))setName("");
                }}>Guardar vista</button>
              </div>
              {layouts.map(view=><div key={view.name} className="sheet-tools">
                <button type="button" onClick={()=>{
                  const next=readLayout(key,defaults,available,{...view.layout,notes:layout.notes});
                  if(save(next)&&options.update({colors:view.colors,minimized:view.minimized})) {
                    focusOn("");setComplete(false);groupBy([]);manage(false);
                  }
                }}>Usar {view.name}</button>
                <button type="button" aria-label={"Eliminar vista "+view.name} onClick={()=>{
                  if(window.confirm("¿Quitar esta vista personal?"))options.update({layouts:layouts.filter(v=>v!==view)});
                }}>Eliminar</button>
              </div>)}
              <small>Selecciona un cuadro para ir a él. En Organizar puedes cambiar colores o seleccionar varios cuadros para moverlos juntos.</small>
              {(options.warning||warning)&&<p role="alert">{options.warning||warning}</p>}
            </div>
          </SheetDialog>}
          {adding && (
            <SheetDialog title="Añadir cuadro" onDismiss={() => setAdding(false)}>
              {warning && <p role="alert">{warning}</p>}
              <p>
                Elige un cuadro para esta hoja. Los datos del proyecto se actualizan con el mes seleccionado.
              </p>
              <div className="sheet-tools">
                {createModule && (
                  <button type="button" className="sheet-primary" onClick={() => {
                    setAdding(false);
                    createModule();
                  }}>Crear módulo personalizado</button>
                )}
                {hidden.map(({ id, label }) => (
                  <button type="button" key={id} onClick={() => add(id)}>
                    {label}
                  </button>
                ))}
                <button type="button" onClick={() => add("note")}>
                  + Nota personal
                </button>
              </div>
              <p>La distribución y las notas son privadas de tu perfil en este navegador.</p>
            </SheetDialog>
          )}
          {(options.warning||warning) && <p role="alert">{options.warning||warning}</p>}
          {isEditing && (
            <div className="board-help">
              {group.length>0 && <button type="button" onClick={()=>groupBy([])}>Separar grupo ({group.length})</button>}
              <span>
                Elige el número de posición o arrastra Mover al centro de otro cuadro para intercambiarlos.
                Usa Tamaño o las flechas del teclado para ajustar el espacio.
              </span>
              <button type="button" onClick={() => save({ ...layout, boxes: {}, parked: {} })}>
                Alinear cuadros
              </button>
              <button type="button" onClick={() => save({ ...defaults, notes: layout.notes })}>
                Restablecer distribución
              </button>
            </div>
          )}
          {!shown.length && (
            <p>Usa + Cuadro para recuperar secciones. Los registros del proyecto se conservan.</p>
          )}
          <div className="board-frame">
            <div
              ref={matrix}
              data-focus={isolated || undefined}
              onKeyDown={e=>{
                if(!isEditing || (e.target as HTMLElement).closest("input,select,textarea,dialog,.project-module"))return;
                sheetShortcut(e,forward=>forward ? restore(redo.current,undo.current):restore(undo.current,redo.current));
              }}
              className={`service-matrix${custom ? " board-custom" : ""}${isEditing ? " board-edit" : ""}${full ? " board-full" : ""}`}
            >
              {panels.map(({ id, label }, i) => {
                const order = shown.indexOf(id);
                if (order < 0 && i >= primary.length) return null;
                const box = custom && layout.boxes[id];
                const standard = primary.every((panel, n) => shown[n] === panel.id) &&
                  shown.slice(primary.length).every(key => key.startsWith("module-"));
                const remaining = shown.length - order;
                const pairs = shown.length % 3 === 1 ? 4 : shown.length % 3;
                const span = standard ? (id === "pdt" || id.startsWith("module-") ? 12 : order <= 2 ? 4 : 6) : remaining <= pairs ? 6 : 4;
                const style = {
                  order,
                  "--tile-accent":colors[id]||"#137c77",
                  "--span": full || shown.length === 1 ? 12 : span,
                  "--col": box ? box.x + 1 + " / span " + box.w : undefined,
                  "--row": box ? box.y + 1 + " / span " + box.h : undefined,
                } as React.CSSProperties;
                return (
                  <div key={id} hidden={order < 0} data-tile={id} className="board-tile" style={style}
                    data-isolated={isolated===id || undefined} data-group={isEditing && group.includes(id) || undefined}
                    data-fold={!touring && !editing && !isolated && minimized.includes(id) || undefined}>
                    {!touring && !editing && <div className="tile-controls">
                      {!isolated && <button type="button" aria-label={(minimized.includes(id)?"Expandir ":"Minimizar ")+label}
                        onClick={()=>options.update({minimized:minimized.includes(id)?minimized.filter(k=>k!==id):[...minimized,id]})}>
                        {minimized.includes(id)?"＋ "+label:"−"}</button>}
                      <button type="button" aria-label={(isolated?"Salir del enfoque de ":"Enfocar ")+label}
                        onClick={()=>{focusOn(isolated?"":id);requestAnimationFrame(()=>document.getElementById(prefix+id)?.scrollIntoView({block:"start"}));}}>⛶</button>
                    </div>}
                    {isEditing && (
                      <div className="board-handles">
                        <input type="checkbox" aria-label={"Agrupar "+label} checked={group.includes(id)}
                          onChange={e=>groupBy(e.target.checked?[...group,id]:group.filter(k=>k!==id))}/>
                        <input type="color" aria-label={"Color de "+label} value={colors[id]||"#137c77"}
                          onChange={e=>options.update({colors:{...colors,[id]:e.target.value}})}/>
                        <select
                          aria-label={"Posición de " + label}
                          value={order}
                          onChange={(event) => place(id, Number(event.target.value))}
                        >
                          {shown.map((key, index) => (
                            <option key={key} value={index}>
                              {index + 1}
                            </option>
                          ))}
                        </select>
                        <button
                          type="button"
                          aria-label={"Mover " + label}
                          className="board-move"
                          {...handle(id, false)}
                        >
                          ↕ Mover
                        </button>
                        <button
                          type="button"
                          aria-label={(id.startsWith("module-") ? "Ocultar " : "Quitar ") + label}
                          title="Quitar de la vista"
                          onClick={() => remove(id)}
                        >
                          {id.startsWith("module-") ? "Ocultar" : "Quitar"}
                        </button>
                        <button
                          type="button"
                          aria-label={"Redimensionar " + label}
                          className="board-resize"
                          {...handle(id, true)}
                        >
                          ◢ Tamaño
                        </button>
                      </div>
                    )}
                    {content[i] ?? (
                      <section className="client-sheet-panel" id={prefix + id} aria-label={label}>
                        <h3>{label} · Solo en este navegador</h3>
                        <textarea
                          aria-label={label}
                          value={layout.notes[id]}
                          disabled={deletingNote === id}
                          onFocus={() => { noteStarted.current = layout.notes[id]; }}
                          maxLength={4000}
                          onChange={(e) => {
                            const previous = noteStarted.current || (!e.target.value ? layout.notes[id] : "");
                            if (previous) {
                              noteStarted.current = "";
                              void protectChange(project,"Texto de nota anterior",previous).catch(() => setWarning(historyWarning));
                            }
                            const next = { ...layout, notes: { ...layout.notes, [id]: e.target.value } };
                            // Retain typed text for copying or retry even if storage is full.
                            if (!save(next)) setLayout(next);
                          }}
                        />
                        <button type="button" disabled={!!deletingNote} onClick={() => remove(id, true)}>
                          Eliminar nota
                        </button>
                      </section>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </>
      );
    },
  };
}
