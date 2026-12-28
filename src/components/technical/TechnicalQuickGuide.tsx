import React, { useRef, useState } from "react";

type GuideArea = "operation" | "directory" | "observations";
const steps: Array<{ title: string; text: string; action?: { label: string; area: GuideArea } }> = [
  {
    title: "Revisar consultores",
    text: "En Consultores confirma que la persona esté activa y vinculada a su cuenta. Revisa su tarifa de referencia. El precio de la hora se escribe al asignar el trabajo.",
    action: { label: "Abrir Consultores", area: "directory" },
  },
  {
    title: "Crear o recibir el proyecto",
    text: "En Planeación por cliente recibe la cotización destinada a Técnica o crea un servicio directo. Confirma la empresa cliente y la usuaria. Selecciona la empresa y el servicio para trabajar en la misma hoja.",
    action: { label: "Abrir Operación y proyectos", area: "operation" },
  },
  {
    title: "Recibir la orden y revisar el presupuesto",
    text: "Las órdenes se registran en Recepción de órdenes, en el menú superior. Abre Órdenes recibidas en Técnica y vincula la orden aprobada a un servicio. En Proyecto → Control 009 revisa el cálculo y distribuye los meses. Dirección u Operaciones autorizan el recurso. Revisa reserva, fijos y saldo disponible.",
  },
  {
    title: "Diligenciar el plan de trabajo",
    text: "En Ir a cuadro → Plan de trabajo · 003 / 011 registra la información previa y los hallazgos. Crea las actividades con mes, horas, acciones, entregables y plazos. Relaciona cada actividad con la orden que la respalda.",
  },
  {
    title: "Asignar y programar visitas",
    text: "Elige consultor, horas y precio pactado en el PDT o en Seguimiento → Equipo y agenda. Programa horario y mapa. La agenda compartida se consulta desde SIGGY y la app Flutter de calendario. Reasigna conservando el trabajo anterior.",
  },
  {
    title: "Registrar y revisar la ejecución",
    text: "En Actividades y cronograma busca la fila del consultor. Registra las horas reales y el resultado. La persona autorizada revisa los soportes y define cuántas horas reconoce. Si el trabajo exige un entregable aprobado, complétalo primero.",
  },
  {
    title: "Completar actas e informes",
    text: "Crea el acta 001 desde la ejecución. En Seguimiento abre el semanal 004 y el informe 005. Pulsa Gestionar en la fila del documento para consultar el detalle y las acciones de revisión.",
  },
  {
    title: "Conciliar y cerrar",
    text: "En Facturación y cierre registra facturas, gastos y pagos vinculados al consultor. Revisa saldos, documentos y compromisos pendientes. El director registra la liquidación y el cierre cuando se resuelvan los bloqueos.",
    action: { label: "Abrir Observaciones y alertas", area: "observations" },
  },
];

export function TechnicalQuickGuide({ onNavigate, onClose, onDismiss }: {
  onNavigate: (area: GuideArea) => void;
  onClose: () => void;
  onDismiss: () => void;
}) {
  const track = useRef<HTMLOListElement>(null);
  const [active, setActive] = useState(0);
  const goTo = (index: number) => {
    const list = track.current;
    const card = list?.children[index] as HTMLElement | undefined;
    if (list && card) list.scrollTo({ left: card.offsetLeft - (list.firstElementChild as HTMLElement).offsetLeft, behavior: "smooth" });
  };

  return <section className="technical-tutorial-banner" aria-label="Guía rápida del proyecto">
    <header className="technical-tutorial-header">
      <div><h3>Guía rápida del proyecto</h3><p>Usa las flechas. En la hoja, abre Herramientas → Recorrido guiado.</p></div>
      <button type="button" onClick={onClose} aria-label="Cerrar guía rápida">×</button>
    </header>
    <ol ref={track} className="technical-tutorial-steps" tabIndex={0} aria-label="Pasos del proyecto, desliza horizontalmente" onKeyDown={(event) => {
      if (event.target !== event.currentTarget) return;
      if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
        event.preventDefault();
        goTo(Math.max(0, Math.min(steps.length - 1, active + (event.key === "ArrowRight" ? 1 : -1))));
      }
    }} onScroll={() => {
      const list = track.current;
      if (!list) return;
      const first = list.firstElementChild as HTMLElement;
      const index = Array.from(list.children).findIndex((card, i, cards) => {
        const next = cards[i + 1] as HTMLElement | undefined;
        return !next || list.scrollLeft < ((card as HTMLElement).offsetLeft + next.offsetLeft) / 2 - first.offsetLeft;
      });
      setActive(index);
    }}>
      {steps.map((step, index) => <li key={step.title} aria-label={`Paso ${index + 1} de ${steps.length}`}>
        <h4>{step.title}</h4>
        <div className="technical-tutorial-step-body"><p>{step.text}</p>
          {step.action && <button type="button" onClick={() => onNavigate(step.action!.area)}>{step.action.label} →</button>}
        </div>
      </li>)}
    </ol>
    <footer className="technical-tutorial-actions">
      <div className="technical-tutorial-pagination">
        <button type="button" disabled={active === 0} onClick={() => goTo(active - 1)} aria-label="Paso anterior">←</button>
        <span role="status">Paso {active + 1} de {steps.length}</span>
        <button type="button" disabled={active === steps.length - 1} onClick={() => goTo(active + 1)} aria-label="Paso siguiente">→</button>
      </div>
      <button type="button" className="technical-tutorial-dismiss" onClick={onDismiss}>No abrir al entrar</button>
    </footer>
  </section>;
}
