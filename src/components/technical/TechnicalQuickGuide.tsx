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
    text: "En Operación y proyectos recibe una cotización aprobada o crea el servicio desde una orden ARL. Completa cliente, contacto, alcance, fechas y director. Abre el expediente para continuar.",
    action: { label: "Abrir Operación y proyectos", area: "operation" },
  },
  {
    title: "Registrar orden y presupuesto",
    text: "Relaciona la orden con sus horas y condiciones. En Control del proyecto · 009 completa el cálculo y distribuye los meses. Dirección u Operaciones autorizan el recurso. Revisa reserva, fijos y saldo disponible.",
  },
  {
    title: "Diligenciar el plan de trabajo",
    text: "En Plan de trabajo · 003 / 011 registra la información previa y los hallazgos. Crea las actividades con mes, horas, acciones, entregables y plazos. Relaciona cada actividad con la orden que la respalda.",
  },
  {
    title: "Asignar y programar visitas",
    text: "Elige consultor, horas y precio pactado en el PDT o en Equipo y agenda. Programa horario y mapa. La agenda compartida se consulta desde SIGGY y la app Flutter de calendario. Reasigna conservando el trabajo anterior.",
  },
  {
    title: "Registrar y revisar la ejecución",
    text: "El consultor registra fecha, horas reales, resultados y diferencias frente al plan. El director revisa los soportes y reconoce las horas. Si se exige un entregable aprobado, complétalo antes de reconocer el trabajo.",
  },
  {
    title: "Completar actas e informes",
    text: "Diligencia el acta 001 o el semanal 004 desde la visita o el expediente. Adjunta evidencias y presenta a revisión. En Avance del proyecto · 005 reúne los aportes del equipo y solicita la aprobación del director.",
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
      <div><h3>Guía rápida del proyecto</h3><p>Desliza para cambiar de paso. El tutorial completo está en Mi cuenta.</p></div>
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
