import React, { useEffect, useRef, useState } from "react";
import { experiences } from "../data/experiences";
import type { FaseCronograma } from "../types/enterprise";
import { activityText, maxExperiences, searchExperiences,
  selectedExperiences, sourceActivities, suggestedTimeline } from "../services/experienceLibrary";
import "./ExperienceLibrary.css";

const themes = [...new Set(experiences.map(row => row.theme))].sort();
type Props = {
  ids?: string[]; topic: string; minutes: number; participants: number;
  disabled: boolean;
  previous?: Set<string>;
  onSelect: (ids: string[]) => void;
  onInsert: (text: string, phases?: FaseCronograma[]) => void;
};

const variants = sourceActivities.filter((rows, i) => rows.length > 1 &&
  sourceActivities.findIndex(other => other.length === rows.length && other.every((item,j) => item === rows[j])) === i);

export function ExperienceLibrary({ids, topic, minutes, participants, disabled, previous, onSelect, onInsert}: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [theme, setTheme] = useState("");
  const [focus, setFocus] = useState("");
  const [origin, setOrigin] = useState(0);
  const [schedule, setSchedule] = useState(false);
  const [fresh, setFresh] = useState(false);
  const detail = useRef<HTMLElement>(null);
  const chosen = selectedExperiences(ids);
  const selection = chosen.map(row => row.id);
  const results = open ? searchExperiences(query, theme, topic).filter(row => !fresh || !previous?.has(row.id)) : [];
  const active = results.find(row => row.id === focus) ?? results[0];
  useEffect(() => { if (detail.current) detail.current.scrollTop = 0; }, [active]);
  const combinations = variants.filter(rows => rows.includes(active));
  const group = combinations.find(rows => variants.indexOf(rows) === origin) ?? combinations[0] ?? [];
  const combined = Array.from(new Set([...selection, ...group.map(row => row.id)]));
  const timeline = suggestedTimeline(chosen, minutes);
  const text = activityText(chosen);
  const guide = ["Guía de facilitación · Borrador para revisión", topic,
    [participants > 0 && participants + " participantes", minutes > 0 && minutes + " minutos"].filter(Boolean).join(" · "),
    "Antes de iniciar, confirma los recursos, la accesibilidad, las competencias necesarias y las condiciones de seguridad.",
    ...timeline.map((phase, i) => [
      phase.minuto_inicio + "–" + phase.minuto_fin + " min · " + phase.fase,
      phase.descripcion_vivencial,
      chosen[i-1] && "Recursos por confirmar · " + chosen[i-1].materials,
    ].filter(Boolean).join("\n")),
  ].filter(Boolean).join("\n\n");
  function move(index: number, offset: number) {
    const next = [...selection];
    next.splice(index + offset, 0, ...next.splice(index, 1));
    onSelect(next);
  }
  return <div className="el-wrap">
    <button className="el-launch" type="button" disabled={disabled} onClick={() => {
      setOpen(true); dialog.current?.showModal();
    }}>
      <strong>Biblioteca de experiencias</strong>
      <span>{chosen.length ? chosen.length + " para la IA · Revisar selección" : experiences.length + " ideas · Inspiración automática"}</span>
    </button>
    <dialog ref={dialog} className="el-dialog" aria-label="Biblioteca de experiencias"
      onClose={() => {setOpen(false); setSchedule(false);}}>
      {open && <>
        <header>
          <div><small>Línea A · SOLPROSIG</small><h2>Biblioteca de experiencias</h2></div>
          <button type="button" onClick={() => dialog.current?.close()}>Cerrar</button>
        </header>
        <div className="el-body">
          <section>
            <input type="search" autoFocus value={query} placeholder="Busca por juego o recurso" aria-label="Buscar actividad"
              onChange={e => { setQuery(e.target.value); setFocus(""); setOrigin(0); }} />
            <select aria-label="Filtrar por temática" value={theme} onChange={e => { setTheme(e.target.value); setFocus(""); setOrigin(0); }}>
              <option value="">Todas las temáticas</option>
              {themes.map(name => <option key={name}>{name}</option>)}
            </select>
            {Boolean(previous?.size) && <label><input type="checkbox" checked={fresh} onChange={e => setFresh(e.target.checked)} /> Ocultar referencias previas de esta empresa</label>}
            <small aria-live="polite">{results.length} actividades · Coincidencias primero</small>
            <div className="el-results">
              {results.map(row => <button key={row.id} type="button" aria-pressed={row === active}
                onClick={() => {setFocus(row.id); setOrigin(0);}}>
                {selection.includes(row.id) && "✓ "}{row.name}<small>{row.theme}</small>
                {previous?.has(row.id) && <small>En una propuesta anterior</small>}
              </button>)}
              {!results.length && <button type="button" onClick={() => {setQuery("");setTheme("");setFresh(false);}}>Quitar filtros</button>}
            </div>
          </section>
          <section ref={detail}>
            {active ? <>
              <small>{active.theme}</small>
              <h3>{active.name}</h3>
              <p>{active.method}</p>
              <strong>Recursos por confirmar</strong>
              <p>{active.materials}</p>
              <button type="button" className="el-primary"
                disabled={disabled || (!selection.includes(active.id) && selection.length >= maxExperiences)}
                onClick={() => onSelect(selection.includes(active.id)
                  ? selection.filter(id => id !== active.id)
                  : [...selection, active.id])}>
                {selection.includes(active.id) ? "Quitar del recorrido" : "+ Agregar actividad"}
              </button>
              <hr />
              <small>Gemini puede transformar esta mecánica en una experiencia nueva para tu grupo.</small>
              {group.length > 1 && <>
                <h4>Ideas para combinar</h4>
                {combinations.length > 1 && <label>Variante
                  <select value={variants.indexOf(group)} onChange={e => setOrigin(Number(e.target.value))}>
                    {combinations.map(rows => <option key={variants.indexOf(rows)} value={variants.indexOf(rows)}>{rows.filter(row => row !== active).map(row => row.name).join(" + ")}</option>)}
                  </select>
                </label>}
                {group.map(row => <button type="button" className="el-related" key={row.id} aria-pressed={row === active}
                  onClick={() => { setQuery(""); setTheme(""); setFresh(false); setOrigin(variants.indexOf(group)); setFocus(row.id); }}>{row.name}{previous?.has(row.id) ? " · Referencia previa" : ""}</button>)}
                <button type="button" disabled={disabled || combined.length > maxExperiences || combined.length === selection.length}
                  onClick={() => onSelect(combined)}>Agregar conjunto ({group.length})</button>
                {combined.length > maxExperiences && <small>El conjunto supera el límite de ocho. Elige actividades individuales.</small>}
              </>}
            </> : <p>Prueba otro nombre, por ejemplo «Jenga».</p>}
          </section>
          <section>
            <h3>Tu recorrido · {chosen.length}/{maxExperiences}</h3>
            {chosen.length > 0 && <button type="button" disabled={disabled} onClick={() => onSelect([])}>Limpiar selección</button>}
            <p>{chosen.length ? "Gemini adaptará las mecánicas en el orden elegido." : "Gemini combina ideas según el tema aunque no elijas ninguna. Agrega actividades si quieres orientar el recorrido."}</p>
            {chosen.map((row,i) => <div className="el-step" key={row.id}>
              <strong>{i+1}. {row.name}</strong>
              {previous?.has(row.id) && <small>Referencia previa de esta empresa</small>}
              <div>
                <button type="button" aria-label={"Subir " + row.name} disabled={disabled || !i} onClick={() => move(i,-1)}>↑</button>
                <button type="button" aria-label={"Bajar " + row.name} disabled={disabled || i === chosen.length-1} onClick={() => move(i,1)}>↓</button>
                <button type="button" aria-label={"Quitar " + row.name} disabled={disabled} onClick={() => onSelect(selection.filter(id => id !== row.id))}>Quitar</button>
              </div>
            </div>)}
            {chosen.length > 0 && <>
              {timeline.length > 0 ? <>
                <details><summary>Guía y tiempos sugeridos · {minutes} min</summary><p className="el-guide">{guide}</p></details>
                <a download="Guia-facilitacion-borrador.txt" href={"data:text/plain;charset=utf-8," + encodeURIComponent("\uFEFF" + guide)}>Descargar guía para revisión</a>
              </> : <p>Ajusta la duración para distribuir las actividades y descargar la guía.</p>}
              <button type="button" className="el-primary" onClick={() => dialog.current?.close()}>Volver al cotizador</button>
              <hr />
              <strong>Edición sin IA</strong>
              <p>Añade las consignas al final de la metodología actual.</p>
              {timeline.length > 0 && <label><input type="checkbox" checked={schedule} onChange={e => setSchedule(e.target.checked)} /> Reemplazar cronograma por los tiempos sugeridos</label>}
              <button type="button" disabled={disabled} onClick={() => {
                if (schedule && timeline.length && !window.confirm("¿Reemplazar el cronograma actual por el sugerido?")) return;
                onInsert(text, schedule && timeline.length ? timeline : undefined);
                dialog.current?.close();
              }}>Añadir al borrador</button>
            </>}
          </section>
        </div>
      </>}
    </dialog>
  </div>;
}
