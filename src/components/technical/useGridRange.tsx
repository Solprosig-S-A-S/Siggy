import React, { useRef, useState } from "react";
import { type TechnicalModule, type calculateModule, isNumericField, formatModuleDecimal, moduleLimits } from "../../../supabase/functions/_shared/technicalModules";
import { address, columnName, writable } from "../../services/moduleCellFormula";
import { affectedResults, bounds, cellKey, coordinates, fillBlock, type Block, type Point } from "../../services/sheetTools";
import { pastedAmount, rangeStatistics } from "../../services/sheetCalculations";
import { SheetDialog } from "../SheetDialog";
import { CellActivity } from "./CellActivity";
import type { ModuleCell } from "../../services/moduleCells";
import type { GridPreferences } from "./useSheetPreferences";

type Operation = "clear"|"fill"|"split"|"series";
type Editor = {row:number;column:number;names?:string[];startAI?:boolean};
type Input = {
  model:TechnicalModule; modules:TechnicalModule[]; project:string; locked:boolean; prefs:GridPreferences; active?:Point; finance:boolean; filtered:boolean;
  change:(next:TechnicalModule,intent?:"restore")=>void; values?:ReturnType<typeof calculateModule>["values"];
  open:(editor:Editor)=>void; notify:(message:string)=>void;
};
const point=(i:number,j:number)=>({i,j});
const single=(p:Point)=>({start:p,end:p});
const trim=(n:number,max:number)=>Math.min(max,Math.max(0,n));

export function useGridRange({model,modules,project,locked,prefs,change,values,open,notify,active,finance,filtered}:Input) {
  const {fields,rows}=model, {widths,heights,locks,frozen}=prefs.value;
  const [selection,select]=useState<Block>();
  const [menu,show]=useState(false), [history,inspect]=useState(false);
  const [op,propose]=useState<Operation>();
  const [amount,setAmount]=useState("");
  const [spread,setSpread]=useState<{row:number;column:number;exclude?:number}>();
  const [message,setMessage]=useState("");
  const drag=useRef<{start:Point; fill:boolean}>();
  const grid=useRef<HTMLDivElement>(null);
  const [room,setRoom]=useState(0);
  React.useLayoutEffect(()=>{
    const el=grid.current;
    if(!el || typeof ResizeObserver==="undefined")return;
    const measure=()=>setRoom(el.clientWidth);
    const observer=new ResizeObserver(measure);
    observer.observe(el);
    measure();
    return ()=>observer.disconnect();
  },[]);
  // Ranges use positions. After a structural edit, follow only the record identified by the active bar.
  const order=JSON.stringify([rows.map(r=>r.id),fields.map(f=>f.id)]);
  React.useLayoutEffect(()=>{
    select(undefined);
    show(false);
    inspect(false);
    drag.current=undefined;
  },[order,filtered]);
  const block=selection && [selection.start,selection.end].every(p=>rows[p.i] && fields[p.j])
    ? selection : active && single(active);
  const chosen=block ? coordinates(block) : [];
  const area=block && bounds(block);
  const contains=(i:number,j:number)=>!!area && area.top<=i && area.left<=j && i<=area.bottom && j<=area.right;
  React.useLayoutEffect(()=>{
    if (selection && !menu && !history && (!active || !contains(active.i,active.j))) select(undefined);
  },[active?.i,active?.j,selection,menu,history]);
  const first=block?.start ?? point(0,0);
  const {i,j}=first;
  const names=chosen.filter(p=>isNumericField(fields[p.j])).map(p=>address(p.i,p.j));
  const keys=chosen.map(p=>cellKey(rows[p.i],fields[p.j]));
  const protectedKeys=new Set(locks);
  const protectedRange=keys.some(k=>protectedKeys.has(k));
  const [note,write]=useState(""),[alias,rename]=useState(""),[threshold,limit]=useState("");
  const shared=keys.some(k=>model.annotations?.[k]?.protected);
  const {styles}=prefs.value;
  function format(patch:Partial<typeof styles[string]>|null){
    const next={...styles};
    for(const key of keys)if(patch)next[key]={...next[key],...patch};else delete next[key];
    if(prefs.update({styles:next}))show(false);
  }
  function annotate(protect:boolean){
    const annotations={...model.annotations};
    for(const key of keys) {
      const next={...annotations[key],...(protect?{protected:!shared}:{note:note.trim(),alias:alias.trim()})};
      if(!next.alias&&!next.note&&!next.protected)delete annotations[key];else annotations[key]=next;
    }
    change({...model,annotations},"restore");show(false);
  }
  function mergeSize(r:number,c:number){
    if(filtered)return 1;
    const ids=styles[cellKey(rows[r],fields[c])]?.merge;
    if(!ids?.length || c<=pinned || !ids.every((id,n)=>fields[c+n]?.id===id && (!n ||
      (fields[c+n].kind==="text" && !rows[r].cells[id]&&!model.annotations?.[rows[r].id+"/"+id]))))return 1;
    return ids.length;
  }
  function span(r:number,c:number){
    for(let a=0;a<c;a++)if(a+mergeSize(r,a)>c)return 0;
    return mergeSize(r,c);
  }
  const rangeName=area ? address(area.top,area.left)+(chosen.length>1?" – "+address(area.bottom,area.right):"") : "";
  const selectionSummary=rangeStatistics(chosen,fields,values);
  const auto=fields.filter(f=>!widths[f.id]);
  const free=room-220-fields.reduce((n,f)=>n+(widths[f.id]??0),0);
  const autoWidth=Math.max(178,Math.floor(free/Math.max(1,auto.length)));
  const width=(c:number)=>widths[fields[c].id] ?? autoWidth;
  const pinned=fields.findIndex(f=>f.id===frozen);
  function style(c:number):React.CSSProperties {
    return { width:width(c),minWidth:width(c),...(c<=pinned?{
      position:"sticky",left:64+fields.slice(0,c).reduce((n,_,k)=>n+width(k),0),
    }:{}) };
  }
  function start(next:Block,action?:Operation) {
    const key=cellKey(rows[next.start.i],fields[next.start.j]);
    write(model.annotations?.[key]?.note??"");rename(model.annotations?.[key]?.alias??"");
    limit(String(styles[key]?.under??""));
    select(next); setMessage(""); propose(action); setAmount(""); setSpread(undefined); show(true);
  }
  function copyText() {
    if (!area) return "";
    return rows.slice(area.top,area.bottom+1).map((row,r)=>fields.slice(area.left,area.right+1).map(f=>{
      const computed=f.kind==="formula" || row.formulas?.[f.id];
      const n=values?.[area.top+r].get(f.id);
      if ((computed || isNumericField(f)) && !values) throw new Error("Corrige los errores antes de copiar los resultados.");
      if (computed) return n==null ? "" : formatModuleDecimal(n,8).replace(".",",");
      const raw=row.cells[f.id] ?? "";
      if (f.kind==="check") return raw==="1"?"Sí":"No";
      if (isNumericField(f)) return raw.trim().replace(".",",");
      const safe=raw.replace(/[\t\r\n]+/g," ");
      return /^\s*[=+@-]/.test(safe) ? "'"+safe : safe;
    }).join("\t")).join("\n");
  }
  function moveSelection(p:Point) {
    if(filtered)return;
    select({start:first,end:p});
    grid.current?.querySelector<HTMLElement>('[data-point="'+p.i+'-'+p.j+'"]')?.scrollIntoView({block:"nearest",inline:"nearest"});
  }
  function cell(r:number,c:number) {
    const here=point(r,c);
    const key=cellKey(rows[r],fields[c]), marks=styles[key],meta=model.annotations?.[key];
    const value=values?.[r].get(fields[c].id);
    const highlight=marks?.under!=null && value!=null && value<marks.under;
    return {
      title:[meta?.alias&&"@"+meta.alias,meta?.note].filter(Boolean).join(" · ")||undefined,
      "data-comment":meta?.note?true:undefined,
      "data-point":r+"-"+c,
      "data-mark":contains(r,c) || undefined,
      "data-pinned":c<=pinned || undefined,
      "data-locked":protectedKeys.has(key) || meta?.protected || undefined,
      style:{...style(c),...(marks?.align?{textAlign:marks.align}:{}),...(highlight||marks?.tone?{backgroundColor:highlight?"#ffd4be":marks?.tone}: {})},
      onContextMenu(e:React.MouseEvent) {
        e.preventDefault();
        start(contains(r,c) && block ? block : single(here));
      },
      onFocus(e:React.FocusEvent) {
        if (!drag.current && !contains(r,c) && !(e.target as HTMLElement).closest(".pm-cell-grip")) select(single(here));
      },
      onPointerDown(e:React.PointerEvent) {
        if (e.button!==0 || (e.target as Element).closest("button,select,input[type=checkbox]")) return;
        if (e.shiftKey && block) { e.preventDefault(); moveSelection(here); return; }
        select(single(here));
        if (!filtered && e.pointerType==="mouse") drag.current={start:here,fill:false};
      },
      onPointerEnter(e:React.PointerEvent) {
        if (!drag.current || e.buttons!==1) return;
        select({start:drag.current.start,end:drag.current.fill ? point(r,drag.current.start.j) : here});
      },
      onPointerUp() {
        if (drag.current?.fill && !locked && r!==drag.current.start.i)
          start({start:drag.current.start,end:point(r,drag.current.start.j)},"fill");
        drag.current=undefined;
      },
      onKeyDown(e:React.KeyboardEvent) {
        if (e.key==="ContextMenu" || e.key==="F10" && e.shiftKey) { e.preventDefault(); start(block ?? single(here)); return; }
        if (!block) return;
        if (e.key==="Escape") { select(single(here)); return; }
        if (!locked && e.key==="Delete" && chosen.length>1) {e.preventDefault(); start(block,"clear"); return;}
        const di=Number(e.key==="ArrowDown")-Number(e.key==="ArrowUp");
        const dj=Number(e.key==="ArrowRight")-Number(e.key==="ArrowLeft");
        if (e.shiftKey && (di || dj)) {
          e.preventDefault();
          moveSelection(point(trim(block.end.i+di,rows.length-1),trim(block.end.j+dj,fields.length-1)));
        }
      },
    };
  }
  React.useEffect(()=>{
    const clear=()=>{drag.current=undefined;};
    window.addEventListener("pointerup",clear);
    window.addEventListener("pointercancel",clear);
    return ()=>{ window.removeEventListener("pointerup",clear); window.removeEventListener("pointercancel",clear); };
  },[]);
  const size=useRef<{start:number;size:number;scale:number}>();
  function resize(index:number,vertical=false) {
    const key=vertical?rows[index].id:fields[index].id;
    const prop=vertical?"heights":"widths";
    const original=vertical ? heights[key]??34 : width(index);
    const label=vertical ? "Altura de fila "+(index+1) : "Ancho de columna "+columnName(index);
    const setSize=(n:number)=>prefs.update({[prop]:{...prefs.value[prop],[key]:Math.max(vertical?34:150,Math.min(vertical?340:720,Math.round(n)))}});
    return <button type="button" aria-label={label} title={label+" · arrastra o usa las flechas"}
      className={"pm-size "+(vertical?"pm-height":"pm-width")}
      onPointerDown={e=>{
        const th=e.currentTarget.closest("th")!;
        size.current={start:vertical?e.clientY:e.clientX,size:original,scale:th.getBoundingClientRect().width/th.offsetWidth||1};
        e.currentTarget.setPointerCapture(e.pointerId);
      }}
      onPointerUp={e=>{
        const s=size.current;
        if (s) setSize(s.size+((vertical?e.clientY:e.clientX)-s.start)/s.scale);
        size.current=undefined;
      }}
      onPointerCancel={()=>{size.current=undefined;}}
      onKeyDown={e=>{
        if (e.key.startsWith("Arrow")) {e.preventDefault();setSize(original+(/Right|Down/.test(e.key)?12:-12));}
      }}/>;
  }
  function fillHandle(r:number,c:number) {
    if (locked || filtered || i!==r || j!==c || !block || fields[c].kind==="formula" ||
        !(rows[r].formulas?.[fields[c].id] || rows[r].cells[fields[c].id])) return;
    return <button type="button" className="pm-fill" draggable={false} title="Arrastra hacia otra fila para extender"
      aria-label={"Extender "+address(r,c)}
      onPointerDown={e=>{e.preventDefault();drag.current={start:point(r,c),fill:true};}}
      onKeyDown={e=>{ if(e.key==="Enter" && block) start(block,"fill"); }}/>;
  }
  const preview=React.useMemo(()=>{
    if (!op || !block || !menu || protectedRange) return;
    try {
      if (op==="split" && spread?.exclude!=null && chosen.some(p=>p.i===spread.exclude))
        throw new Error("El reparto debe conservar el origen. Selecciona otro destino.");
      const splitText=op==="split" ? pastedAmount(amount,chosen.some(p=>fields[p.j].kind==="money")) : amount;
      if (op==="split" && !/^[+-]?\d+([.,]\d+)?$/.test(splitText.trim())) throw new Error("Escribe el total a repartir.");
      const result=fillBlock(model,modules,block,op,Number(splitText.replace(",",".")));
      return {...result,impact:affectedResults(model,result.rows,modules),error:""};
    } catch(e) {return {error:(e as Error).message,rows:undefined,values:undefined};}
  },[op,block,model,modules,menu,amount,protectedRange,spread]);
  function formula(ai:boolean) {
    const dest=chosen.length===1 && writable(model,j) && !ai ? j : fields.findIndex((_,k)=>writable(model,k));
    if (dest<0) return;
    show(false);
    open({row:chosen.length===1 && !ai && dest===j ? i : -1,column:dest,names:chosen.length>1 || ai ? names : undefined,startAI:ai});
  }
  function insert(column:boolean,after:boolean) {
    const index=(column?j:i)+Number(after);
    if (column) {
      const next=fields.slice();
      let n=1;
      while (fields.some(f=>f.name.toLowerCase()==="columna "+n)) n++;
      next.splice(index,0,{id:crypto.randomUUID(),name:"Columna "+n,kind:"text",summary:"none"});
      change({...model,fields:next});
    } else {
      const next=rows.slice();
      next.splice(index,0,{id:crypto.randomUUID(),cells:{}});
      change({...model,rows:next});
    }
    show(false); select(undefined);
  }
  const canEdit=!locked && !protectedRange && !shared;
  return {
    distribute(source:ModuleCell,dest:ModuleCell) {
      const from=point(dest.row,dest.column);
      start(single(from),"split");
      setAmount(String(source.numeric));
      setSpread({row:dest.row,column:dest.column,exclude:source.model===dest.model && source.column===dest.column ? source.row : undefined});
    },
    cell,resize,fillHandle,style,pinned,width,span,
    gridProps:{ref:grid,onCopy(e:React.ClipboardEvent) {
      if (!block || chosen.length===1 && e.target instanceof HTMLInputElement && e.target.selectionStart!==e.target.selectionEnd) return;
      e.preventDefault();
      try { e.clipboardData.setData("text/plain",copyText()); }
      catch (error) {notify((error as Error).message);}
    }},
    tableWidth:64+fields.reduce((n,_,c)=>n+width(c),0)+156,
    toolbar:<>
      <button type="button" disabled={!block} onClick={()=>block && start(block)}>Acciones de celda</button>
      <button type="button" onClick={()=>formula(true)} disabled={!block || !names.length || !canEdit || !fields.some((_,c)=>writable(model,c))}>Calcular con IA</button>
      <button type="button" onClick={()=>block && start(block,"split")} disabled={!block || !names.length || !canEdit || chosen.length<2}>Distribuir importe</button>
      <small className="pm-range-info">{block ? <>{rangeName}{chosen.length>1 && " · "+chosen.length+" celdas · "+selectionSummary}</> : "Selecciona celdas para operar o ver totales."}</small>
    </>,
    dialog:block && (history ? <CellActivity project={project} model={model} modules={modules} i={i} j={j}
      locked={!canEdit} close={()=>inspect(false)} change={next=>change(next,"restore")}/> : menu && <SheetDialog title={"Selección · "+rangeName} onDismiss={()=>show(false)}>
      <div className="pm-range-menu">
        <strong>{chosen.length} {chosen.length===1?"celda":"celdas"} · {selectionSummary}</strong>
        <div className="pm-range-options">
          <button type="button" onClick={async()=>{
            let text:string;
            try { text=copyText(); }
            catch (error) {setMessage((error as Error).message);return;}
            try { await navigator.clipboard.writeText(text);show(false); }
            catch {setMessage("Usa Ctrl + C sobre la selección y Ctrl + V para pegar.");}
          }}>Copiar celdas</button>
          <button type="button" onClick={()=>{if(prefs.update({frozen:pinned===j?"":fields[j].id})) show(false);}}>
            {pinned===j ? "Liberar columnas" : "Inmovilizar hasta "+columnName(j)}</button>
          <button type="button" onClick={()=>{
            const next=protectedRange ? locks.filter(k=>!keys.includes(k)) : [...new Set([...locks,...keys])];
            if(prefs.update({locks:next})) show(false);
          }}>{protectedRange ? "Desbloquear selección" : "Bloquear selección"}</button>
          <button type="button" disabled={chosen.length!==1} onClick={()=>{show(false);inspect(true);}}>Historial de la celda</button>
          <button type="button" disabled={!canEdit || !fields.some((_,c)=>writable(model,c))} onClick={()=>formula(false)}>Crear fórmula</button>
          <button type="button" disabled={!canEdit || !names.length || !fields.some((_,c)=>writable(model,c))} onClick={()=>formula(true)}>Calcular con IA</button>
          <button type="button" disabled={!canEdit} onClick={()=>propose("split")}>Distribuir importe</button>
          <button type="button" disabled={!canEdit} onClick={()=>propose("fill")}>Extender desde {address(i,j)}</button>
          <button type="button" disabled={!canEdit||filtered||chosen.length<2} onClick={()=>propose("series")}>Continuar serie</button>
          <button type="button" disabled={!canEdit} onClick={()=>propose("clear")}>Vaciar selección</button>
          <button type="button" onClick={()=>{if(prefs.update({widths:{},heights:{},frozen:""})) show(false);}}>Restablecer tamaños</button>
          {[false,true].map(after=><React.Fragment key={String(after)}>
            <button type="button" disabled={locked || rows.length>=moduleLimits.rows} onClick={()=>insert(false,after)}>Insertar fila {after?"debajo":"encima"}</button>
            <button type="button" disabled={locked || fields.length>=moduleLimits.fields} onClick={()=>insert(true,after)}>Insertar columna {after?"a la derecha":"a la izquierda"}</button>
          </React.Fragment>)}
        </div>
        <details><summary>Formato, color y alineación</summary>
          <div className="wb-row">
            {["#fff2b9","#d2f1e0","#d9e9ff","#fddcde"].map((tone,k)=><button key={tone} type="button" style={{background:tone,color:"#123"}} onClick={()=>format({tone})}>{["Amarillo","Verde","Azul","Rosa"][k]}</button>)}
            {(["left","center","right"] as const).map((align,k)=><button key={align} type="button" onClick={()=>format({align})}>{["Izquierda","Centrar","Derecha"][k]}</button>)}
            <button type="button" onClick={()=>format(null)}>Quitar formato</button>
            <label>Resaltar si es menor que<input type="number" step="any" value={threshold} onChange={e=>limit(e.target.value)}/></label>
            <button type="button" disabled={!threshold} onClick={()=>format({under:Number(threshold)})}>Aplicar condición</button>
            {area && area.top===area.bottom && area.left>pinned && chosen.length>1 &&
              chosen.every((p,n)=>fields[p.j].kind==="text" && (!n||!rows[p.i].cells[fields[p.j].id]&&!model.annotations?.[keys[n]]))&&
              <button type="button" onClick={()=>{if(prefs.update({styles:{...styles,[keys[0]]:{...styles[keys[0]],merge:chosen.map(p=>fields[p.j].id)}}}))show(false);}}>Combinar horizontalmente</button>}
          </div>
          <small>Solo se combinan celdas de texto contiguas sin datos a la derecha. Quitar formato las separa.</small>
        </details>
        {chosen.length===1 && <details><summary>Nombre y comentario compartido</summary>
          <label>Nombre para fórmulas<input maxLength={40} value={alias} onChange={e=>rename(e.target.value)} placeholder="Ej. TarifaBase"/></label>
          <label>Comentario de celda<textarea value={note} maxLength={1000} placeholder="@Nombre · Indica qué falta" onChange={e=>write(e.target.value)}/></label>
          <button type="button" disabled={!canEdit} onClick={()=>annotate(false)}>Aplicar comentario y nombre</button>
        </details>}
        {finance && <button type="button" disabled={locked} onClick={()=>annotate(true)}>{shared?"Quitar protección del equipo":"Proteger para el equipo"}</button>}
        <small>El formato y el bloqueo personal quedan en el navegador. Los comentarios, nombres y protecciones del equipo se comparten al guardar el módulo.</small>
        {shared&&<small>Protegida por Dirección u Operaciones.</small>}
        {op==="split" && <label>Total a repartir<input inputMode="decimal" value={amount} onChange={e=>setAmount(e.target.value)}/></label>}
        {op==="split" && spread && <label>Última fila de destino · el origen se conserva
          <select value={block.end.i} onChange={e=>select({...block,end:point(Number(e.target.value),spread.column)})}>
            {rows.map((row,n)=><option key={row.id} value={n}>{address(n,spread.column)}</option>)}
          </select>
        </label>}
        {protectedRange && <small>Desbloquea la selección para modificarla.</small>}
        {(message || prefs.warning || preview?.error) && <p role="alert">{message || prefs.warning || preview?.error}</p>}
        {preview?.rows && <div className="pm-impact">
          <strong>Vista previa · {chosen.length} celdas</strong>
          {!!preview.impact?.length&&<details><summary>Resultados afectados ({preview.impact.length})</summary>
            {preview.impact.map((item,n)=><div key={n}>{item}</div>)}</details>}
          {chosen.map(p=>{
            const field=fields[p.j];
            const value=(set:typeof values,list:typeof rows)=>set?.[p.i].get(field.id) ?? (list[p.i].cells[field.id] || "Vacía");
            return <div key={address(p.i,p.j)}>{address(p.i,p.j)} · {value(values,rows)} → {value(preview.values,preview.rows)}</div>;
          })}
        </div>}
        <div className="pm-bar">
          <button type="button" onClick={()=>show(false)}>Cancelar</button>
          {op && <button type="button" className="sheet-primary" disabled={!canEdit || !preview?.rows}
            onClick={()=>{if(preview?.rows){change({...model,rows:preview.rows});show(false);}}}>Aplicar a la selección</button>}
        </div>
      </div>
    </SheetDialog>),
  };
}
