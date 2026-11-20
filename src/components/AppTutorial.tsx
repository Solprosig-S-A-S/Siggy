import React, { useRef, useState } from "react";
import { canAccessModule, ROLE_LABELS } from "../../supabase/functions/_shared/accessControl";
import type { AppRole } from "../../supabase/functions/_shared/accessControl";
import { TUTORIAL_CHAPTERS } from "./tutorialContent";
import { TUTORIAL_IMAGES } from "./tutorialImages";
import "../styles/tutorial.css";

const searchable = (value: string) => value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLocaleLowerCase("es");

export function AppTutorial({ role, onNavigate }: { role: AppRole; onNavigate: (module: string) => void }) {
  const [query, setQuery] = useState("");
  const [onlyMyRole, setOnlyMyRole] = useState(true);
  const [chapterId, setChapterId] = useState("inicio");
  const heading = useRef<HTMLHeadingElement>(null);
  const chapters = TUTORIAL_CHAPTERS.filter(chapter =>
    (!onlyMyRole || !chapter.module || canAccessModule(role, chapter.module)) &&
    (!query.trim() || searchable(JSON.stringify(chapter)).includes(searchable(query.trim()))));
  const current = chapters.find(chapter => chapter.id === chapterId) || chapters[0];
  const index = chapters.findIndex(chapter => chapter.id === current?.id);
  const selectChapter = (id: string) => {
    setChapterId(id);
    heading.current?.focus();
    heading.current?.scrollIntoView({ block: "start", behavior: "smooth" });
  };

  return <main className="app-tutorial">
    <header className="tutorial-header">
      <h1>Tutorial</h1>
      <p>Instrucciones completas para trabajar en SIGGY. Selecciona un tema y sigue sus pasos en orden.</p>
      <section className="tutorial-flutter" aria-labelledby="tutorial-flutter-title">
        <h2 id="tutorial-flutter-title">SIGGY funciona junto con la app Flutter de calendario</h2>
        <p>Planifica el servicio en SIGGY y continúa el trabajo de campo en la app Flutter de calendario de SOLPROSIG. Ambas utilizan la agenda compartida y los permisos de tu cuenta.</p>
        <ol className="tutorial-shared-flow">
          <li><strong>SIGGY web</strong><span>Propuesta, proyecto, PDT y asignación.</span></li>
          <li><strong>Agenda compartida</strong><span>Visita, persona, horario, lugar y cambios confirmados.</span></li>
          <li><strong>App Flutter de calendario</strong><span>Consulta en campo, trabajo de la visita y soportes para revisión.</span></li>
        </ol>
        <p>Para trabajar entre dispositivos, utiliza las versiones actualizadas de ambas aplicaciones en el mismo entorno y comprueba que el guardado esté confirmado.</p>
        <button type="button" className="action-btn-outline" onClick={() => { setQuery(""); selectChapter("flutter-calendario"); }}>Ver cómo trabajar con SIGGY y Flutter</button>
      </section>
      <p>Tu perfil es <strong>{ROLE_LABELS[role]}</strong>. El botón de cada guía abre el módulo cuando tu cuenta tiene acceso.</p>
      <div className="tutorial-controls">
        <label htmlFor="tutorial-search">Buscar en el tutorial
          <input id="tutorial-search" type="search" value={query} onChange={event => setQuery(event.target.value)} placeholder="Acta, horas, presupuesto, cobro…" />
        </label>
        <label className="tutorial-role-filter"><input type="checkbox" checked={onlyMyRole} onChange={event => setOnlyMyRole(event.target.checked)} />Mostrar guías de mi perfil</label>
      </div>
      <p role="status">{chapters.length} {chapters.length === 1 ? "guía disponible" : "guías disponibles"}{query.trim() ? " para tu búsqueda" : ""}</p>
    </header>
    <div className="tutorial-layout">
      <nav className="tutorial-index" aria-label="Índice del tutorial">
        {chapters.map(chapter => <button key={chapter.id} type="button" aria-current={current?.id === chapter.id ? "page" : undefined} onClick={() => selectChapter(chapter.id)}>{chapter.title}</button>)}
      </nav>
      {current ? <article className="tutorial-chapter" aria-labelledby="tutorial-chapter-title">
        <h2 ref={heading} tabIndex={-1} id="tutorial-chapter-title">{current.title}</h2>
        <p className="tutorial-audience">Dirigido a {current.audience.toLocaleLowerCase("es")}</p>
        <p>{current.introduction}</p>
        {current.module && canAccessModule(role, current.module) && <button type="button" className="action-btn-primary" onClick={() => onNavigate(current.module!)}>Abrir módulo de esta guía</button>}
        {TUTORIAL_IMAGES[current.id]?.map(picture => <figure className="tutorial-screenshot" key={picture.src}>
          <a href={picture.src} target="_blank" rel="noopener noreferrer" aria-label={`Ampliar imagen. ${picture.alt}`}>
            <img src={picture.src} alt={picture.alt} loading="lazy" decoding="async" />
          </a>
          <figcaption>{picture.caption} <a href={picture.src} target="_blank" rel="noopener noreferrer">Ampliar captura de referencia</a></figcaption>
        </figure>)}
        <ol className="tutorial-steps">
          {current.steps.map(([title, detail]) => <li key={title}><h3>{title}</h3><p>{detail}</p></li>)}
        </ol>
        <section className="tutorial-verification"><h3>Qué debes comprobar al terminar</h3><p>{current.verification}</p></section>
        <section><h3>Si necesitas resolver un problema</h3><p>{current.help}</p></section>
        <footer className="tutorial-pagination">
          <button type="button" className="action-btn-outline" disabled={index <= 0} onClick={() => selectChapter(chapters[index - 1].id)}>Guía anterior</button>
          <button type="button" className="action-btn-outline" disabled={index >= chapters.length - 1} onClick={() => selectChapter(chapters[index + 1].id)}>Guía siguiente</button>
        </footer>
      </article> : <section className="tutorial-chapter"><h2>Sin coincidencias</h2><p>Prueba otra palabra o consulta las guías de toda la aplicación.</p><button type="button" className="action-btn-outline" onClick={() => { setQuery(""); setOnlyMyRole(false); }}>Mostrar todo el tutorial</button></section>}
    </div>
  </main>;
}
