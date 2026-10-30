import React, { useEffect, useLayoutEffect, useRef, useState } from "react";
import { DocumentImage, DocumentImageAnchor } from "../types/proposal";
import { ImageCanvasMetrics, maxDocumentImageWidth, imageCanvasBox, positionDocumentImage, prepareDocumentImage } from "../services/documentImageService";

interface Props { images: DocumentImage[]; onChange: (images: DocumentImage[]) => void; children: React.ReactNode; }
type Interaction = { id: string; mode: "move" | "resize"; clientX: number; clientY: number; canvasTop: number; canvasLeft: number; image: DocumentImage; box: ReturnType<typeof imageCanvasBox>; metrics: ImageCanvasMetrics; next: DocumentImage };

export function DocumentImageCanvas({ images, onChange, children }: Props) {
  const canvasRef = useRef<HTMLDivElement>(null), contentRef = useRef<HTMLDivElement>(null), inputRef = useRef<HTMLInputElement>(null);
  const interaction = useRef<Interaction | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [draft, setDraft] = useState<DocumentImage | null>(null);
  const [metrics, setMetrics] = useState<ImageCanvasMetrics>({ width: 540, height: 800, anchors: {} });
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  useLayoutEffect(() => {
    const canvas = canvasRef.current, content = contentRef.current;
    if (!canvas || !content) return;
    const measure = () => {
      const rect = canvas.getBoundingClientRect();
      const anchors: ImageCanvasMetrics["anchors"] = {};
      content.querySelectorAll<HTMLElement>("[data-image-anchor]").forEach(node => { anchors[node.dataset.imageAnchor as DocumentImageAnchor] = node.getBoundingClientRect().top - rect.top; });
      setMetrics({ width: Math.max(1, rect.width), height: Math.max(content.getBoundingClientRect().height, 300), anchors });
    };
    measure(); const observer = new ResizeObserver(measure); observer.observe(content); observer.observe(canvas);
    return () => observer.disconnect();
  }, []);
  useEffect(() => { if (selectedId && !images.some(row => row.id === selectedId)) setSelectedId(null); }, [images, selectedId]);
  useEffect(() => {
    if (!selectedId) return;
    Array.from(canvasRef.current?.querySelectorAll<HTMLElement>("[data-document-image-id]") ?? []).find(node => node.dataset.documentImageId === selectedId)?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [selectedId]);
  const replace = (image: DocumentImage) => onChange(images.map(row => row.id === image.id ? image : row));
  const remove = (id: string) => { onChange(images.filter(row => row.id !== id)); setSelectedId(null); };
  const upload = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(event.target.files ?? []); event.target.value = ""; if (!files.length) return;
    setLoading(true); setError("");
    try {
      const added = await Promise.all(files.map(prepareDocumentImage));
      let end = Math.max(0, ...images.filter(row => row.anchor === "appendix").map(row => row.y + row.width * row.pixelHeight / row.pixelWidth));
      const placed = added.map(image => { const row = { ...image, y: end + .025 }; end = row.y + row.width * row.pixelHeight / row.pixelWidth; return row; });
      onChange([...images, ...placed]); setSelectedId(placed[0].id);
    }
    catch (cause) { setError(cause instanceof Error ? cause.message : "No se pudo añadir la imagen."); }
    finally { setLoading(false); }
  };
  const start = (event: React.PointerEvent<HTMLDivElement | HTMLButtonElement>, image: DocumentImage, mode: "move" | "resize") => {
    if (event.button !== 0) return;
    event.preventDefault(); event.stopPropagation(); setSelectedId(image.id); event.currentTarget.focus(); event.currentTarget.setPointerCapture(event.pointerId);
    const currentMetrics = { ...metrics, height: Math.max(metrics.height, canvasRef.current?.getBoundingClientRect().height ?? 0) };
    const rect = canvasRef.current!.getBoundingClientRect();
    interaction.current = { id: image.id, mode, clientX: event.clientX, clientY: event.clientY, canvasTop: rect.top, canvasLeft: rect.left, image, box: imageCanvasBox(image, currentMetrics), metrics: currentMetrics, next: image };
  };
  const move = (event: React.PointerEvent) => {
    const active = interaction.current; if (!active) return;
    const rect = canvasRef.current!.getBoundingClientRect();
    const dx = event.clientX - active.clientX - (rect.left - active.canvasLeft), dy = event.clientY - active.clientY - (rect.top - active.canvasTop);
    active.next = active.mode === "move"
      ? positionDocumentImage(active.image, active.box.left + dx, active.box.top + dy, active.box.width, active.metrics)
      : positionDocumentImage(active.image, active.box.left, active.box.top, active.box.width + Math.max(dx, dy * active.image.pixelWidth / active.image.pixelHeight), active.metrics);
    setDraft(active.next);
  };
  const end = (event: React.PointerEvent) => {
    const active = interaction.current; if (!active) return;
    interaction.current = null; setDraft(null);
    if (event.type !== "pointercancel") replace(active.next);
  };
  const keyboard = (event: React.KeyboardEvent, image: DocumentImage) => {
    if (event.target !== event.currentTarget) return;
    if (["Delete", "Backspace"].includes(event.key)) { event.preventDefault(); remove(image.id); return; }
    const step = event.shiftKey ? 12 : 2;
    const offsets: Record<string, number[]> = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] };
    if (!offsets[event.key]) return;
    event.preventDefault(); const box = imageCanvasBox(image, metrics), [dx, dy] = offsets[event.key];
    replace(positionDocumentImage(image, box.left + dx, box.top + dy, box.width, metrics));
  };
  const selected = images.find(row => row.id === selectedId);
  const appendixHeight = Math.max(0, ...images.filter(row => row.anchor === "appendix").map(row => (row.y + row.width * row.pixelHeight / row.pixelWidth) * metrics.width));
  const extraHeight = Math.max(0, ...images.map(row => { const box = imageCanvasBox(draft?.id === row.id ? draft : row, metrics); return box.top + box.height + 12; }));
  return <>
    <div className="document-image-toolbar">
      <div><strong>Imágenes del documento</strong><span id="document-image-edit-help">Arrastra para mover. Usa la esquina para ajustar el tamaño.</span></div>
      <div className="document-image-actions"><button type="button" className="action-btn-outline" disabled={loading} onClick={() => inputRef.current?.click()}>{loading ? "Preparando imagen…" : "+ Agregar foto o logo"}</button>{selected && <button type="button" className="document-image-delete" onClick={() => remove(selected.id)}>Eliminar imagen</button>}</div>
      <input ref={inputRef} type="file" accept="image/jpeg,image/png,image/webp" multiple hidden onChange={upload} aria-label="Agregar imágenes al documento" />
      {selected && <div className="document-image-selection"><span>{selected.name}</span><label>Ancho <input type="range" min={Math.min(6, maxDocumentImageWidth(selected) * 100)} max={Math.min(100, maxDocumentImageWidth(selected) * 100)} step="0.1" value={selected.width * 100} onChange={event => { const box = imageCanvasBox(selected, metrics); replace(positionDocumentImage(selected, box.left, box.top, Number(event.target.value) / 100 * metrics.width, metrics)); }} /></label><small>Flechas: mover · Supr: eliminar</small><button type="button" onClick={() => setSelectedId(null)}>Terminar ajuste</button></div>}
      {error && <p role="alert">{error}</p>}
    </div>
    <div ref={canvasRef} className="document-image-canvas" style={{ minHeight: extraHeight || undefined }} onPointerDown={event => { if (!(event.target as HTMLElement).closest(".document-placed-image")) setSelectedId(null); }}>
      <div ref={contentRef} className="document-image-content">{children}<div data-image-anchor="appendix" style={{ height: appendixHeight, marginTop: appendixHeight ? 16 : 0 }} /></div>
      {images.map(original => {
        const image = draft?.id === original.id ? draft : original, box = imageCanvasBox(image, metrics);
        return <div key={image.id} data-document-image-id={image.id} className={`document-placed-image ${selectedId === image.id ? "is-selected" : ""}`} style={box} role="group" aria-label={`Imagen ${image.name}. Usa las flechas para mover o Supr para eliminar.`} aria-describedby="document-image-edit-help" tabIndex={0} onFocus={() => setSelectedId(image.id)} onKeyDown={event => keyboard(event, image)} onPointerDown={event => { if ((event.target as HTMLElement).closest("button")) return; start(event, image, "move"); }} onPointerMove={move} onPointerUp={end} onPointerCancel={end}>
          <img src={image.src} alt={image.name} draggable={false} />
          {selectedId === image.id && <><button type="button" className="document-image-remove-handle" aria-label={`Eliminar ${image.name}`} onClick={() => remove(image.id)}>×</button><button type="button" className="document-image-resize-handle" aria-label={`Cambiar tamaño de ${image.name}`} onPointerDown={event => start(event, image, "resize")} onPointerMove={move} onPointerUp={end} onPointerCancel={end}>↘</button></>}
        </div>;
      })}
    </div>
  </>;
}
