import React, { useMemo, useRef, useState } from "react";
import { canAccessModule, ROLE_LABELS, type AppRole } from "../../supabase/functions/_shared/accessControl";
import { tutorialChapters, type TutorialChapter } from "./tutorialContent";
import { TUTORIAL_IMAGES } from "./tutorialImages";
import { WorkspaceIcon } from "./WorkspaceIcon";
import "../styles/tutorial.css";

type Props = {
  role: AppRole;
  onNavigate: (module: string) => void;
  onOpenCenter: (view: "assistant" | "list") => void;
};

const normalize = (text:string) => text.normalize("NFD").replace(/\p{M}/gu,"")
  .toLocaleLowerCase("es").replace(/[^a-z0-9]+/g," ").trim();

function category(guide:TutorialChapter) {
  switch (guide.module) {
    case "COTIZADOR_TRI_PANEL": case "BATCH_MASIVO_SURA": return "Cotizaciones y propuestas";
    case "LUDICA_ESTUDIO_PEDAGOGICO": return "Línea A y agenda";
    case "TECNICA_CONSULTORIA_SST": return "Línea B · Técnica";
    case "FACILITADOR_PORTAL": case "OPERACIONES_PILA_AUDITORIA": case "LOGISTICA_TRANSPORTE": return "Campo y operaciones";
    case "USUARIOS_ACCESOS": case "DIRECCION_GOBERNANZA_RAG": return "Administración";
    default: return guide.id==="prueba-integral" ? "Pruebas" : "Primeros pasos";
  }
}

const quickTopics = [
  ["asistente", "Ayuda rápida", "team"],
  ["transporte", "Transporte", "map"],
  ["editor", "Propuestas", "pages"],
  ["hoja", "Cuadrícula técnica", "design"],
  ["portal", "Mis cobros", "tasks"],
  ["flutter-calendario", "Calendario móvil", "calendar"],
] as const;

export function AppTutorial({role,onNavigate,onOpenCenter}:Props) {
  const [query,setQuery] = useState("");
  const [onlyMyRole,setOnlyMyRole] = useState(true);
  const [chapterId,setChapterId] = useState("inicio");
  const heading = useRef<HTMLHeadingElement>(null);
  const search = useRef<HTMLInputElement>(null);
  const all = useMemo(()=>tutorialChapters(role),[role]);
  const permitted = (c:TutorialChapter) => !c.module || canAccessModule(role,c.module);
  const words = normalize(query).split(" ");
  const chapters = all.filter(c=>{
    if (onlyMyRole && !permitted(c)) return false;
    const text=normalize([category(c),c.title,c.audience,c.introduction,...c.steps.flat(),c.verification,c.help,...(c.cards??[]).flatMap(card=>[card.title,card.answer])].join(" "));
    return words.every(word=>text.includes(word));
  });
  const current = chapters.find(c=>c.id===chapterId) ?? chapters[0];
  const index = chapters.indexOf(current);
  const pictures = current && !(role==="facilitador_externo" && ["asistente","inicio","flutter-calendario"].includes(current.id))
    ? TUTORIAL_IMAGES[current.id] : undefined;

  function choose(id:string,clear=false) {
    if (clear) setQuery("");
    setChapterId(id);
    requestAnimationFrame(()=>{
      const title = heading.current;
      if (!title) return;
      title.focus({preventScroll:true});
      const selected = title.closest(".app-tutorial")?.querySelector<HTMLElement>(".tutorial-index [aria-current]");
      const list = selected?.closest<HTMLElement>(".tutorial-index");
      if (list && selected) {
        const top = selected.getBoundingClientRect().top-list.getBoundingClientRect().top;
        if (top<0 || top+selected.offsetHeight>list.clientHeight) list.scrollTop+=top-36;
      }
      const top=title.getBoundingClientRect().top;
      const headerHeight=document.querySelector(".top-command-bar")?.getBoundingClientRect().height ?? 0;
      if (top<headerHeight || top>window.innerHeight*0.5) title.scrollIntoView({block:"start"});
    });
  }
  return <main className="app-tutorial">
    <header className="tutorial-header">
      <div className="tutorial-title">
        <h1>Tutorial</h1>
        <span>{ROLE_LABELS[role]}</span>
      </div>
      <div className="tutorial-search">
        <WorkspaceIcon name="search"/>
        <input type="search" ref={search} aria-label="Buscar en el tutorial" placeholder="Buscar una tarea o pregunta…"
          value={query} onChange={e=>setQuery(e.target.value)}
          onKeyDown={e=>{if(e.key==="Enter" && current) choose(current.id);}}/>
      </div>
      <label className="tutorial-role-filter"><input type="checkbox" checked={onlyMyRole} onChange={e=>setOnlyMyRole(e.target.checked)}/>Mostrar guías de mi perfil</label>
      <nav className="tutorial-shortcuts" aria-label="Temas frecuentes">
        {quickTopics.map(([id,label,icon])=>all.some(c=>c.id===id && permitted(c)) &&
          <button type="button" key={id} aria-pressed={current?.id===id} onClick={()=>choose(id,true)}>
            <WorkspaceIcon name={icon}/>{label}
          </button>)}
      </nav>
    </header>
    <div className="tutorial-layout">
      <nav className="tutorial-index" aria-label="Índice del tutorial">
        <div className="tutorial-count" role="status">{chapters.length} {chapters.length===1?"guía":"guías"}{query.trim()?" para tu búsqueda":""}</div>
        {chapters.length>0 && <select aria-label="Elegir guía" value={current.id} onChange={e=>choose(e.target.value)}>
          {chapters.map(c=><option value={c.id} key={c.id}>{c.title}</option>)}
        </select>}
        {chapters.map((c,i)=><React.Fragment key={c.id}>
          {(i===0||category(chapters[i-1])!==category(c))&&<h2>{category(c)}</h2>}
          <button type="button" aria-current={c===current?"page":undefined} onClick={()=>choose(c.id)}>
            {c.title.replace(/^Línea B · /,"")}
          </button>
        </React.Fragment>)}
      </nav>
      {current ? <article key={current.id} className="tutorial-chapter" aria-labelledby="tutorial-chapter-title">
        <div className="tutorial-heading">
          <div>
            <p className="tutorial-audience">{current.audience}</p>
            <h2 ref={heading} tabIndex={-1} id="tutorial-chapter-title">{current.title}</h2>
          </div>
          {current.id==="asistente" ?
            <button type="button" className="action-btn-primary" onClick={()=>onOpenCenter("assistant")}>Abrir asistente</button> :
            current.id==="centro" ? <button type="button" className="action-btn-primary" onClick={()=>onOpenCenter("list")}>Abrir Mi centro</button> :
            current.module && (permitted(current) ?
              <button type="button" className="action-btn-primary" onClick={()=>onNavigate(current.module!)}>Abrir módulo <WorkspaceIcon name="right"/></button> :
              <span>Solo lectura para tu perfil</span>)}
        </div>
        <p>{current.introduction}</p>
        {!!pictures?.length && <details className="tutorial-pictures">
          <summary>Ver captura de referencia</summary>
          {pictures.map(picture=><figure key={picture.src}>
            <a href={picture.src} target="_blank" rel="noopener noreferrer" aria-label={`Ampliar imagen. ${picture.alt}`}>
              <img src={picture.src} alt={picture.alt} loading="lazy" decoding="async"/>
            </a>
            <figcaption>{picture.caption} <a href={picture.src} target="_blank" rel="noopener noreferrer">Ampliar</a></figcaption>
          </figure>)}
        </details>}
        {current.cards && <section className="tutorial-faq" aria-label="Respuestas automáticas">
          <h3>Respuestas sin gastar IA</h3>
          <div>{current.cards.map(card=><details key={card.title}>
            <summary>{card.title}</summary><p>{card.answer}</p>
          </details>)}</div>
        </section>}
        <ol className="tutorial-steps">
          {current.steps.map(([title,detail])=><li key={title}><h3>{title}</h3><p>{detail}</p></li>)}
        </ol>
        <section className="tutorial-verification"><h3>Comprueba el resultado</h3><p>{current.verification}</p></section>
        <details className="tutorial-help"><summary>Si algo no funciona</summary><p>{current.help}</p></details>
        <footer className="tutorial-pagination">
          <button type="button" className="action-btn-outline" disabled={index<=0} onClick={()=>choose(chapters[index-1].id)}>Guía anterior</button>
          <span>{index+1} de {chapters.length}</span>
          <button type="button" className="action-btn-outline" disabled={index>=chapters.length-1} onClick={()=>choose(chapters[index+1].id)}>Guía siguiente</button>
        </footer>
      </article> : <section className="tutorial-chapter">
        <h2>Sin coincidencias</h2>
        <p>Prueba con otra palabra o desactiva el filtro de perfil para consultar guías de otras áreas.</p>
        <button type="button" className="action-btn-outline" onClick={()=>{setQuery("");search.current?.focus();}}>Limpiar búsqueda</button>
      </section>}
    </div>
  </main>;
}
