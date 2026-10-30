import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { StructuredProposalDraft } from "../types/proposal";
import type { DocumentLayout, DocumentTextStyle, DocumentVariant } from "../types/documentLayout";
import type { DualDocumentCompilerInput } from "../../supabase/functions/_shared/pdfCompiler.ts";
import { buildDocumentScene, documentOverlaps, documentPageFurniture, lineDocumentX, measureDocumentText, normalizeDocumentLayout } from "../../supabase/functions/_shared/documentLayout.ts";
import type { SceneImage, SceneText } from "../../supabase/functions/_shared/documentLayout.ts";
import { prepareDocumentImage } from "../services/documentImageService";
import "../styles/document-layout.css";

interface Props { input: DualDocumentCompilerInput; variant: DocumentVariant; draft: StructuredProposalDraft; onChange: (patch: Partial<StructuredProposalDraft>) => void; }
type Selection = { kind: "text" | "image"; id: string };
type Drag = { selection: Selection; mode: "move" | "width" | "scale"; original: SceneText | SceneImage; clientX: number; clientY: number; grabX: number; grabY: number; pageLeft: number; pageTop: number; scale: number; layout: DocumentLayout; next: DocumentLayout; moved: boolean; };
function NumericField({ label, value, min, max, step = 1, onCommit }: { label: string; value: number; min: number; max: number; step?: number; onCommit: (value: number) => void }) {
  const [text, setText] = useState(String(Math.round(value * 10) / 10));
  useEffect(() => setText(String(Math.round(value * 10) / 10)), [value]);
  const apply = () => { const number = Number(text); if (text.trim() && Number.isFinite(number)) onCommit(Math.max(min, Math.min(max, number))); else setText(String(value)); };
  return <label>{label}<input type="number" min={min} max={max} step={step} value={text} onChange={event => setText(event.target.value)} onBlur={apply} onKeyDown={event => { if (event.key === "Enter") event.currentTarget.blur(); }} /></label>;
}
function textValue(draft: StructuredProposalDraft, key: string): string {
  if (key.startsWith("custom:")) return "";
  const match = key.match(/^phase-(\d+)-(title|objective|description)$/);
  if (match) return draft.phases[Number(match[1])]?.[({ title: "fase", objective: "objetivo_momento", description: "descripcion_vivencial" } as const)[match[2]]] || "";
  if (key.startsWith("specific-")) return draft.specificObjectives[Number(key.slice(9))] || "";
  if (key.startsWith("requirement-")) return draft.requirements[Number(key.slice(12))] || "";
  return ({ title: draft.title, objective: draft.objective, methodology: draft.methodology, impact: draft.expectedImpact, legal: draft.legalReference } as Record<string, string>)[key] || "";
}

export function DocumentLayoutEditor({ input, variant, draft, onChange }: Props) {
  const container = useRef<HTMLDivElement>(null), viewport = useRef<HTMLDivElement>(null), fileInput = useRef<HTMLInputElement>(null);
  const drag = useRef<Drag | null>(null), undo = useRef<StructuredProposalDraft[]>([]), redo = useRef<StructuredProposalDraft[]>([]);
  const [, setHistoryVersion] = useState(0);
  const [selection, setSelection] = useState<Selection | null>(null), [working, setWorking] = useState<DocumentLayout | null>(null);
  const [zoom, setZoom] = useState(0), [fit, setFit] = useState(.8), [guides, setGuides] = useState(true), [snap, setSnap] = useState(true), [expanded, setExpanded] = useState(false);
  const [currentPage, setCurrentPage] = useState(0), [message, setMessage] = useState(""), [uploading, setUploading] = useState(false), [editing, setEditing] = useState<string | null>(null);
  const layout = normalizeDocumentLayout(draft.layout), activeLayout = working || layout;
  const result = useMemo(() => {
    try { return { scene: buildDocumentScene({ ...input, images: draft.images || [], layout: activeLayout }, variant), error: "" }; }
    catch (error) { return { scene: null, error: error instanceof Error ? error.message : "No se pudo preparar la página." }; }
  }, [input, draft.images, JSON.stringify(activeLayout), variant]);
  const scene = result.scene, scale = zoom || fit;
  const selectedText = scene?.blocks.find(block => selection?.kind === "text" && block.rootId === selection.id);
  const selectedImage = scene?.images.find(image => selection?.kind === "image" && image.id === selection.id);
  const selected = selectedText || selectedImage;
  const overlaps = scene ? documentOverlaps(scene) : [];
  useLayoutEffect(() => {
    if (!viewport.current) return;
    const measure = () => setFit(Math.min(1.25, Math.max(.25, (viewport.current!.clientWidth - 40) / (scene?.width || 612))));
    measure(); const observer = new ResizeObserver(measure); observer.observe(viewport.current);
    return () => observer.disconnect();
  }, [scene?.width, expanded]);
  useEffect(() => { if (scene && currentPage >= scene.pageCount) setCurrentPage(scene.pageCount - 1); }, [scene?.pageCount]);
  useEffect(() => { if (!expanded) return; const previous = document.body.style.overflow; document.body.style.overflow = "hidden"; return () => { document.body.style.overflow = previous; }; }, [expanded]);
  useEffect(() => { setSelection(null); undo.current = []; redo.current = []; setWorking(null); setEditing(null); }, [input.consecutivo, variant]);
  const snapshot = () => ({ ...draft, images: draft.images || [], layout });
  const commit = (patch: Partial<StructuredProposalDraft>) => {
    const previous = snapshot();
    if (Object.keys(patch).every(key => JSON.stringify(previous[key]) === JSON.stringify(patch[key]))) return;
    undo.current = [...undo.current.slice(-19), previous]; redo.current = [];
    setHistoryVersion(version => version + 1); onChange(patch);
  };
  const history = (back: boolean) => {
    const source = back ? undo : redo, destination = back ? redo : undo, entry = source.current.pop();
    if (!entry) return; destination.current.push(snapshot()); setHistoryVersion(version => version + 1); setWorking(null); setEditing(null); onChange(entry);
  };
  const styled = (base: DocumentLayout, id: string, patch: DocumentTextStyle) => {
    const next = normalizeDocumentLayout(base), settings = next[variant];
    if (id.startsWith("custom:")) settings.customTexts = settings.customTexts.map(text => text.id === id.slice(7) ? { ...text, style: { ...text.style, ...patch } } : text);
    else settings.blocks[id] = { ...settings.blocks[id], ...patch };
    return next;
  };
  const styleSelection = (patch: DocumentTextStyle) => { if (selectedText) commit({ layout: styled(layout, selectedText.rootId, patch) }); };
  const imageSelection = (patch: Partial<SceneImage>) => {
    if (!selectedImage) return;
    const next = normalizeDocumentLayout(layout);
    next[variant].images[selectedImage.id] = { page: selectedImage.page, x: selectedImage.x, y: selectedImage.y, width: selectedImage.width, ...patch };
    commit({ layout: next });
  };
  const positionSelection = (patch: { page?: number; x?: number; y?: number; width?: number }) => selectedText ? styleSelection(patch) : imageSelection(patch);
  const remove = () => {
    if (!selection) return;
    if (selection.kind === "image") {
      const next = normalizeDocumentLayout(layout);
      delete next.technical.images[selection.id]; delete next.commercial.images[selection.id];
      commit({ layout: next, images: (draft.images || []).filter(image => image.id !== selection.id) });
    } else if (selection.id.startsWith("custom:")) {
      const next = normalizeDocumentLayout(layout); next[variant].customTexts = next[variant].customTexts.filter(item => item.id !== selection.id.slice(7)); commit({ layout: next });
    } else styleSelection({ hidden: true });
    setSelection(null); setEditing(null);
  };
  const openText = (block: SceneText) => {
    if (!block.editKey) { setMessage("Este dato se cambia en la configuración del servicio. Aquí puedes ajustar su diseño."); return; }
    setSelection({ kind: "text", id: block.rootId });
    setEditing(block.editKey.startsWith("custom:") ? layout[variant].customTexts.find(item => item.id === block.editKey!.slice(7))?.text || "" : textValue(draft, block.editKey));
  };
  const saveText = () => {
    if (!selectedText?.editKey || editing === null) return;
    const key = selectedText.editKey;
    if (key.startsWith("custom:")) { const next = normalizeDocumentLayout(layout); next[variant].customTexts = next[variant].customTexts.map(text => text.id === key.slice(7) ? { ...text, text: editing } : text); commit({ layout: next }); }
    else if (key.startsWith("specific-")) commit({ specificObjectives: draft.specificObjectives.map((text, index) => index === Number(key.slice(9)) ? editing : text) });
    else if (key.startsWith("requirement-")) commit({ requirements: draft.requirements.map((text, index) => index === Number(key.slice(12)) ? editing : text) });
    else if (key.startsWith("phase-")) {
      const [, index, field] = key.match(/^phase-(\d+)-(title|objective|description)$/)!;
      commit({ phases: draft.phases.map((phase, i) => i === Number(index) ? { ...phase, [({ title: "fase", objective: "objetivo_momento", description: "descripcion_vivencial" } as const)[field]]: editing } : phase) });
    } else commit({ [({ title: "title", objective: "objective", methodology: "methodology", impact: "expectedImpact", legal: "legalReference" } as const)[key]]: editing });
    setEditing(null);
  };
  const addText = (newPage = false) => {
    if (layout[variant].customTexts.length >= 40) { setMessage("Puedes añadir hasta 40 cuadros de texto por versión."); return; }
    const id = crypto.randomUUID(), next = normalizeDocumentLayout(layout), page = newPage ? scene?.pageCount || 0 : currentPage;
    if (page > 59) { setMessage("El documento admite hasta 60 páginas."); return; }
    next[variant].customTexts.push({ id, text: "", style: { page, x: 42, y: 110, width: 260, fontSize: 11 } });
    commit({ layout: next }); setSelection({ kind: "text", id: `custom:${id}` }); setCurrentPage(page); setEditing("");
    requestAnimationFrame(() => viewport.current?.querySelector<HTMLElement>(`[data-document-page="${page}"]`)?.scrollIntoView({ block: "nearest" }));
  };
  const upload = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(event.target.files || []); event.target.value = ""; if (!files.length) return;
    if ((draft.images?.length || 0) + files.length > 40) { setMessage("El documento admite hasta 40 imágenes."); return; }
    setUploading(true); setMessage("");
    try {
      const images = await Promise.all(files.map(prepareDocumentImage)), next = normalizeDocumentLayout(layout);
      images.forEach((image, index) => {
        for (const target of ["technical", "commercial"] as const) next[target].images[image.id] = { page: currentPage, x: 84 + index * 18, y: 150 + index * 18, width: Math.min(240, (scene?.height || 792) * .45 * image.pixelWidth / image.pixelHeight) };
      });
      commit({ images: [...(draft.images || []), ...images], layout: next }); setSelection({ kind: "image", id: images[0].id });
    } catch (error) { setMessage(error instanceof Error ? error.message : "No se pudo incorporar la imagen."); }
    finally { setUploading(false); }
  };
  const start = (event: React.PointerEvent<HTMLElement>, object: SceneText | SceneImage, kind: Selection["kind"], mode: Drag["mode"]) => {
    if (event.button !== 0) return;
    if (editing !== null) { setMessage("Aplica o cancela el texto antes de mover o seleccionar otro elemento."); return; }
    event.preventDefault(); event.stopPropagation(); container.current!.setPointerCapture(event.pointerId); event.currentTarget.focus();
    const paper = event.currentTarget.closest<HTMLElement>("[data-document-page]")!, rect = paper.getBoundingClientRect();
    const choice: Selection = { kind, id: "rootId" in object ? object.rootId : object.id };
    setSelection(choice); setCurrentPage(object.page);
    drag.current = { selection: choice, mode, original: object, clientX: event.clientX, clientY: event.clientY, grabX: (event.clientX - rect.left) / scale - object.x, grabY: (event.clientY - rect.top) / scale - object.y,
      pageLeft: rect.left, pageTop: rect.top, scale, layout, next: layout, moved: false };
  };
  const move = (event: React.PointerEvent<HTMLElement>) => {
    const active = drag.current; if (!active || !scene) return;
    const original = active.original, dx = (event.clientX - active.clientX) / active.scale, dy = (event.clientY - active.clientY) / active.scale;
    if (!active.moved && Math.hypot(event.clientX - active.clientX, event.clientY - active.clientY) < 3) return;
    active.moved = true;
    let page = original.page, x = original.x, y = original.y, width = original.width;
    let fontSize = "fontSize" in original ? original.fontSize : undefined;
    if (active.mode === "move") {
      const papers = Array.from(viewport.current!.querySelectorAll<HTMLElement>("[data-document-page]"));
      const target = papers.find(paper => { const rect = paper.getBoundingClientRect(); return event.clientY >= rect.top && event.clientY <= rect.bottom && event.clientX >= rect.left && event.clientX <= rect.right; }) || papers.find(paper => Number(paper.dataset.documentPage) === original.page)!;
      const rect = target.getBoundingClientRect(); page = Number(target.dataset.documentPage);
      x = (event.clientX - rect.left) / active.scale - active.grabX; y = (event.clientY - rect.top) / active.scale - active.grabY;
      if (snap) { x = Math.round(x / 3) * 3; y = Math.round(y / 3) * 3; if (Math.abs(x + width / 2 - scene.width / 2) < 5) x = (scene.width - width) / 2; }
      x = Math.max(16, Math.min(scene.width - width - 16, x)); y = Math.max(16, Math.min(scene.height - 16 - Math.min(original.height, scene.height - 32), y));
    } else {
      const verticalDelta = dy * original.width / Math.max(1, original.height);
      const delta = active.mode === "scale" && Math.abs(verticalDelta) > Math.abs(dx) ? verticalDelta : dx;
      width = Math.max(active.selection.kind === "text" ? 30 : 16, Math.min(scene.width - x - 16, original.width + delta));
      if (active.mode === "scale" && fontSize) fontSize = Math.max(7, Math.min(42, Math.round(fontSize * width / original.width * 10) / 10));
    }
    const next = normalizeDocumentLayout(active.layout);
    if (active.selection.kind === "text") active.next = styled(next, active.selection.id, { x, y, page, width, ...(fontSize === undefined ? {} : { fontSize }) });
    else { next[variant].images[active.selection.id] = { x, y, page, width }; active.next = next; }
    setWorking(active.next);
  };
  const end = (event: React.PointerEvent<HTMLElement>) => {
    const active = drag.current; if (!active) return; drag.current = null; setWorking(null);
    if (event.type !== "pointercancel" && active.moved) commit({ layout: active.next });
  };
  const keyboard = (event: React.KeyboardEvent) => {
    if ((event.target as HTMLElement).closest("input, textarea, select, [contenteditable]")) return;
    if (event.key === "Escape") { drag.current = null; setWorking(null); setEditing(null); setSelection(null); return; }
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "z") { event.preventDefault(); history(!event.shiftKey); return; }
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "y") { event.preventDefault(); history(false); return; }
    if (!selected) return;
    if (["Delete", "Backspace"].includes(event.key)) { event.preventDefault(); remove(); return; }
    if (event.key === "F2" && selectedText) { event.preventDefault(); openText(selectedText); return; }
    const step = event.shiftKey ? 10 : 1, offsets = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }[event.key];
    if (offsets) { event.preventDefault(); positionSelection({ x: Math.max(16, selected.x + offsets[0]), y: Math.max(16, selected.y + offsets[1]) }); }
  };
  const reset = () => {
    if (!selection) return; const next = normalizeDocumentLayout(layout);
    if (selection.kind === "image") delete next[variant].images[selection.id];
    else if (selection.id.startsWith("custom:")) next[variant].customTexts = next[variant].customTexts.map(item => item.id === selection.id.slice(7) ? { ...item, style: {} } : item);
    else delete next[variant].blocks[selection.id];
    commit({ layout: next });
  };
  const renderText = (block: SceneText) => block.lines.map((line, index) => <text key={`${block.id}-${index}`} x={lineDocumentX(block, line)} y={block.y + block.fontSize * .93 + index * block.fontSize * block.lineHeight} fill={block.color}
    fontFamily={block.fontFamily === "serif" ? '"Times New Roman", Times, serif' : 'Arial, Helvetica, sans-serif'} fontWeight={block.bold ? 700 : 400} fontSize={block.fontSize}
    textLength={line ? measureDocumentText(line, block.fontSize, block.fontFamily, block.bold) : undefined} lengthAdjust="spacingAndGlyphs">{line}</text>);
  return <div ref={container} className={`pdf-layout-editor ${expanded ? "is-expanded" : ""}`} onKeyDown={keyboard} onPointerMove={move} onPointerUp={end} onPointerCancel={end}
    onLostPointerCapture={() => { if (drag.current) { drag.current = null; setWorking(null); } }}>
    <div className="pdf-editor-topbar">
      <div><strong>Diseño del documento</strong><span>Selecciona un texto para moverlo o cambiar su tamaño. Doble clic para editar.</span></div>
      <div className="pdf-editor-tools">
        <button type="button" disabled={!undo.current.length} onClick={() => history(true)} title="Deshacer (Ctrl+Z)">↶ Deshacer</button><button type="button" disabled={!redo.current.length} onClick={() => history(false)} title="Rehacer (Ctrl+Mayús+Z)">↷ Rehacer</button>
        <button type="button" disabled={editing !== null} onClick={() => addText()}>+ Texto</button><button type="button" disabled={editing !== null} onClick={() => addText(true)}>+ Página</button>
        <button type="button" onClick={() => { const next = normalizeDocumentLayout(layout); next[variant] = { blocks: {}, images: {}, customTexts: next[variant].customTexts.map(text => ({ ...text, style: {} })) }; commit({ layout: next }); }}>Restaurar diseño</button>
        <button type="button" disabled={uploading || editing !== null} onClick={() => fileInput.current?.click()}>{uploading ? "Preparando…" : "+ Imagen"}</button>
        <button type="button" onClick={() => setExpanded(value => !value)}>{expanded ? "Cerrar vista amplia" : "Ampliar editor"}</button>
        <input ref={fileInput} type="file" accept="image/jpeg,image/png,image/webp" multiple hidden onChange={upload} aria-label="Agregar imagen al documento" />
      </div>
    </div>
    <div className="pdf-editor-viewbar">
      <label>Elemento <select aria-label="Seleccionar texto o imagen, incluso si está cubierto" disabled={editing !== null} value={selection ? `${selection.kind}:${selection.id}` : ""} onChange={event => {
        const value = event.target.value;
        if (!value) { setSelection(null); return; }
        const separator = value.indexOf(":"), kind = value.slice(0, separator) as Selection["kind"], id = value.slice(separator + 1);
        setSelection({ kind, id });
        const object = kind === "text" ? scene?.blocks.find(block => block.rootId === id) : scene?.images.find(image => image.id === id);
        if (object) { setCurrentPage(object.page); viewport.current?.querySelector<HTMLElement>(`[data-document-page="${object.page}"]`)?.scrollIntoView({ block: "nearest" }); }
      }}><option value="">Selecciona en la hoja</option>{scene?.blocks.filter((block, index, blocks) => blocks.findIndex(other => other.rootId === block.rootId) === index).map(block => <option key={block.rootId} value={`text:${block.rootId}`}>Pág. {block.page + 1} · {block.label}</option>)}{scene?.images.map(image => <option key={image.id} value={`image:${image.id}`}>Pág. {image.page + 1} · {image.image.name}</option>)}</select></label>
      <label>Zoom <select value={zoom} onChange={event => setZoom(Number(event.target.value))}><option value={0}>Ajustar al ancho</option>{[.5, .75, 1, 1.25, 1.5].map(value => <option key={value} value={value}>{Math.round(value * 100)}%</option>)}</select></label>
      <label>Ir a página <select value={currentPage} onChange={event => { const page = Number(event.target.value); setCurrentPage(page); viewport.current?.querySelector<HTMLElement>(`[data-document-page="${page}"]`)?.scrollIntoView({ block: "start", behavior: "smooth" }); }}>{Array.from({ length: scene?.pageCount || 1 }, (_, page) => <option key={page} value={page}>{page + 1}</option>)}</select></label>
      <label className="pdf-editor-check"><input type="checkbox" checked={guides} onChange={event => setGuides(event.target.checked)} />Guías</label><label className="pdf-editor-check"><input type="checkbox" checked={snap} onChange={event => setSnap(event.target.checked)} />Ajustar al mover</label>
      <button type="button" onClick={() => { const next = normalizeDocumentLayout(layout); Object.values(next[variant].blocks).forEach(style => delete style.hidden); commit({ layout: next }); }}>Mostrar textos ocultos</button>
    </div>
    {message && <div className="pdf-editor-message" role="status"><span>{message}</span><button type="button" onClick={() => setMessage("")} aria-label="Cerrar aviso">×</button></div>}
    {overlaps.length > 0 && <p className="pdf-editor-overlap" role="status">Hay elementos superpuestos. Revisa su posición antes de exportar.</p>}
    <div className="pdf-editor-workspace">
      <div ref={viewport} className="pdf-editor-viewport" aria-label="Páginas del documento">
        {result.error && <div className="pdf-editor-empty" role="alert"><p>{result.error}</p><button type="button" onClick={() => commit({ layout: normalizeDocumentLayout(null) })}>Restaurar diseño</button></div>}
        {scene && Array.from({ length: scene.pageCount }, (_, page) => <div key={page} className="pdf-editor-page-wrap" style={{ width: scene.width * scale, height: scene.height * scale }}>
          <div data-document-page={page} className="pdf-editor-paper" style={{ width: scene.width, height: scene.height, transform: `scale(${scale})` }} onPointerDown={event => { if ((event.target as HTMLElement).closest(".pdf-editor-object")) return; setSelection(null); setEditing(null); setCurrentPage(page); }}>
            <svg width={scene.width} height={scene.height} viewBox={`0 0 ${scene.width} ${scene.height}`} aria-label={`Página ${page + 1}`}>
              <line x1={42} x2={scene.width - 42} y1={76} y2={76} stroke="#c9d4df" strokeWidth={.6} /><line x1={42} x2={scene.width - 42} y1={scene.height - 43} y2={scene.height - 43} stroke="#d4dce3" strokeWidth={.5} />
              {documentPageFurniture(scene, page).map(block => <g key={block.id}>{renderText(block)}</g>)}
              {scene.blocks.filter(block => block.page === page).map(block => <g key={block.id}>{renderText(block)}</g>)}
              {scene.images.filter(image => image.page === page).map(image => <image key={image.id} href={image.image.src} x={image.x} y={image.y} width={image.width} height={image.height} />)}
              {guides && <g className="pdf-editor-guides" stroke="#5194cf" strokeWidth={.5} strokeDasharray="3 5" opacity={.3}><line x1={42} x2={42} y1={90} y2={scene.height - 55} /><line x1={scene.width - 42} x2={scene.width - 42} y1={90} y2={scene.height - 55} /><line x1={scene.width / 2} x2={scene.width / 2} y1={90} y2={scene.height - 55} /></g>}
            </svg>
            {[...scene.blocks.filter(block => block.page === page), ...scene.images.filter(image => image.page === page)].map(object => {
              const isText = "rootId" in object, id = isText ? object.rootId : object.id, active = selection?.id === id && selection?.kind === (isText ? "text" : "image");
              return <div key={object.id} className={`pdf-editor-object ${active ? "is-selected" : ""} ${overlaps.includes(id) ? "has-overlap" : ""}`} style={{ left: object.x, top: object.y, width: object.width, height: object.height }}
                role="button" tabIndex={0} aria-label={isText ? `${object.label}. Arrastra para mover. Doble clic o F2 para editar.` : `Imagen ${object.image.name}. Arrastra para mover.`}
                onFocus={() => { if (editing !== null) return; setSelection({ kind: isText ? "text" : "image", id }); setCurrentPage(page); }} onDoubleClick={() => { if (isText && editing === null) openText(object); }}
                onPointerDown={event => start(event, object, isText ? "text" : "image", "move")} onPointerMove={move} onPointerUp={end} onPointerCancel={end}>
                {active && <><span className="pdf-editor-object-label">{isText ? object.label : "Imagen"}</span>
                  {isText && <button type="button" className="pdf-editor-width-handle" aria-label="Cambiar ancho del cuadro de texto" onPointerDown={event => start(event, object, "text", "width")} onPointerMove={move} onPointerUp={end} onPointerCancel={end} />}
                  <button type="button" className="pdf-editor-scale-handle" aria-label={isText ? "Ampliar o reducir texto" : "Cambiar tamaño de imagen"} onPointerDown={event => start(event, object, isText ? "text" : "image", "scale")} onPointerMove={move} onPointerUp={end} onPointerCancel={end}>↘</button>
                </>}
              </div>;
            })}
          </div>
          <span className="pdf-editor-page-caption">Página {page + 1} de {scene.pageCount}</span>
        </div>)}
      </div>
      <aside className="pdf-editor-inspector" aria-label="Propiedades del elemento seleccionado">
        {!selected && <div className="pdf-editor-help"><strong>Tu documento, a tu medida</strong><p>Selecciona un texto o una imagen en la hoja.</p><p>Arrastra para mover, incluso entre páginas. Usa la esquina para ampliar o reducir y el lateral para cambiar el ancho del texto.</p><p>Flechas: mover · Mayús: mover más rápido · Supr: eliminar · Ctrl+Z: deshacer.</p><p>Los ajustes se guardan con esta propuesta y se aplican al PDF.</p></div>}
        {selected && <>
          <div className="pdf-editor-inspector-title"><strong>{selectedText?.label || "Imagen"}</strong><button type="button" onClick={() => { setSelection(null); setEditing(null); }} aria-label="Deseleccionar elemento">×</button></div>
          <label>Página <select value={selected.page} onChange={event => { const page = Number(event.target.value); positionSelection({ page, x: selected.x, y: selected.y }); setCurrentPage(page); }}>{Array.from({ length: Math.min(60, (scene?.pageCount || 1) + 1) }, (_, page) => <option key={page} value={page}>{page + 1}{page === scene?.pageCount ? " · nueva" : ""}</option>)}</select></label>
          {selectedText && <>
            <label>Fuente <select value={selectedText.fontFamily} onChange={event => styleSelection({ fontFamily: event.target.value as "sans" | "serif" })}><option value="sans">Sans serif</option><option value="serif">Serif clásica</option></select></label>
            <div className="pdf-editor-font-size"><button type="button" aria-label="Reducir letra" onClick={() => styleSelection({ fontSize: Math.max(7, selectedText.fontSize - 1) })}>A−</button><NumericField label="Tamaño (pt)" value={selectedText.fontSize} min={7} max={42} step={.5} onCommit={fontSize => styleSelection({ fontSize })} /><button type="button" aria-label="Ampliar letra" onClick={() => styleSelection({ fontSize: Math.min(42, selectedText.fontSize + 1) })}>A+</button></div>
            <div className="pdf-editor-format-buttons"><button type="button" aria-pressed={selectedText.bold} onClick={() => styleSelection({ bold: !selectedText.bold })}><strong>Negrita</strong></button>{(["left", "center", "right"] as const).map((align, index) => <button type="button" key={align} aria-label={["Alinear a la izquierda", "Centrar", "Alinear a la derecha"][index]} aria-pressed={selectedText.align === align} onClick={() => styleSelection({ align })}>{["Izq.", "Centro", "Der."][index]}</button>)}</div>
            <div className="pdf-editor-position-fields"><NumericField label="Interlineado" value={selectedText.lineHeight} min={1.05} max={2.2} step={.05} onCommit={lineHeight => styleSelection({ lineHeight })} /><label>Color<input type="color" value={selectedText.color} onChange={event => styleSelection({ color: event.target.value })} /></label></div>
          </>}
          <div className="pdf-editor-position-fields"><NumericField label="X (pt)" value={selected.x} min={16} max={(scene?.width || 612) - selected.width - 16} onCommit={x => positionSelection({ x })} /><NumericField label="Y (pt)" value={selected.y} min={16} max={(scene?.height || 792) - 32} onCommit={y => positionSelection({ y })} /><NumericField label="Ancho (pt)" value={selected.width} min={selectedText ? 30 : 16} max={(scene?.width || 612) - selected.x - 16} onCommit={width => positionSelection({ width })} /></div>
          <div className="pdf-editor-inspector-actions">{selectedText?.editKey && <button type="button" onClick={() => openText(selectedText)}>Editar texto</button>}<button type="button" onClick={() => positionSelection({ x: ((scene?.width || 612) - selected.width) / 2 })}>Centrar cuadro</button><button type="button" onClick={reset}>Restaurar elemento</button><button type="button" className="pdf-editor-delete" onClick={remove}>{selection?.kind === "text" && !selection.id.startsWith("custom:") ? "Ocultar texto" : "Eliminar"}</button></div>
          {selectedText && !selectedText.editKey && <p className="pdf-editor-field-hint">El contenido de este dato se cambia en la configuración del servicio.</p>}
          {editing !== null && selectedText?.editKey && <div className="pdf-editor-text-edit"><label>Contenido<textarea autoFocus rows={7} maxLength={10000} value={editing} onChange={event => setEditing(event.target.value)} /></label><div><button type="button" onClick={() => setEditing(null)}>Cancelar</button><button type="button" className="action-btn-primary" onClick={saveText}>Aplicar texto</button></div></div>}
        </>}
      </aside>
    </div>
  </div>;
}
