import React, { useState, useEffect } from "react";
import { appStorage as localStorage } from "../../lib/accountStorage";
import type { AuthenticatedIdentity } from "../../services/authService";
import type {
  CotizacionGuardadaRecord,
  FacilitadorConPila,
} from "../../types/enterprise";
import { TechnicalWorkspace } from "./TechnicalWorkspace";
import { TechnicalDirectory } from "./TechnicalDirectory";
import { TechnicalObservations } from "./TechnicalObservations";
interface Props {
  identity: AuthenticatedIdentity;
  quotes: CotizacionGuardadaRecord[];
  facilitators: FacilitadorConPila[];
  onOpenCalendar: (id: string) => void;
  focusWorkspace?: {
    id: string;
    request: string;
    tab?: "operation" | "observations";
    quoteId?: string;
    observationId?: string;
    assignmentId?: string;
  } | null;
}
const TECHNICAL_TUTORIAL_SEEN_KEY = "siggy_technical_tutorial_seen";
const TECHNICAL_TUTORIAL_DISMISSED_KEY = "siggy_technical_tutorial_dismissed";

export function TechnicalLineModule({
  identity,
  quotes,
  facilitators,
  onOpenCalendar,
  focusWorkspace,
}: Props) {
  const [view, setView] = useState<string>(focusWorkspace?.tab || "operation");
  const [tutorialOpen, setTutorialOpen] = useState(false);
  useEffect(() => {
    if (focusWorkspace) setView(focusWorkspace.tab || "operation");
  }, [focusWorkspace?.request]);
  useEffect(() => {
    const dismissed =
      localStorage.getItem(TECHNICAL_TUTORIAL_DISMISSED_KEY) === "1";
    const seen = localStorage.getItem(TECHNICAL_TUTORIAL_SEEN_KEY) === "1";
    if (!dismissed && !seen) {
      setTutorialOpen(true);
      localStorage.setItem(TECHNICAL_TUTORIAL_SEEN_KEY, "1");
    } else {
      setTutorialOpen(false);
    }
  }, [identity.id]);
  const handleDismissForever = () => {
    localStorage.setItem(TECHNICAL_TUTORIAL_DISMISSED_KEY, "1");
    setTutorialOpen(false);
  };
  return (
    <div className="technical-line-module">
      <nav
        className="technical-line-nav"
        aria-label="Áreas de la línea técnica"
      >
        {[
          ["operation", "Operación y proyectos"],
          ["observations", "Observaciones y alertas"],
          ["directory", "Consultores"],
        ].map(([id, label]) => (
          <button
            type="button"
            key={id}
            aria-current={view === id ? "page" : undefined}
            onClick={() => setView(id)}
          >
            {label}
          </button>
        ))}
        <button
          type="button"
          className="technical-tutorial-toggle"
          aria-expanded={tutorialOpen}
          onClick={() => setTutorialOpen((prev) => !prev)}
        >
          {tutorialOpen ? "Ocultar guía" : "Guía rápida"}
        </button>
      </nav>
      {tutorialOpen && (
        <section
          className="technical-tutorial-banner"
          aria-label="Guía rápida de la Línea Técnica"
        >
          <header className="technical-tutorial-header">
            <div>
              <span className="technical-eyebrow">Guía rápida · Primer uso</span>
              <h3>Cómo gestionar actividades y pagos en la Línea Técnica</h3>
              <p className="technical-muted" style={{ margin: "4px 0 0", fontSize: 12.5 }}>
                <strong>Flujo general:</strong> Propuesta → Aceptación → Proyecto
                → Presupuesto → Compras, pagos y operación
              </p>
            </div>
            <button
              type="button"
              aria-label="Cerrar guía rápida"
              onClick={() => setTutorialOpen(false)}
            >
              ×
            </button>
          </header>
          <ol className="technical-tutorial-steps">
            <li>
              <strong>1. Propuesta aceptada → Proyecto:</strong> recibe la
              cotización aprobada desde <em>Entradas comerciales por recibir</em>{" "}
              para crear el proyecto y su orden de servicio.
            </li>
            <li>
              <strong>2. Presupuesto del proyecto:</strong> define el recurso
              operativo mensual, costos fijos y reserva en <em>Presupuesto</em>.
            </li>
            <li>
              <strong>3. Compras, gastos y equipo:</strong> registra gastos y
              compras en <em>Facturación y cierre</em> (o en Logística/Bodega),
              planifica en <em>Planeación y PDT</em> y asigna consultores con su
              tarifa/hora en <em>Equipo y agenda</em>.
            </li>
            <li>
              <strong>4. Ejecución y pagos:</strong> aprueba horas reales en{" "}
              <em>Ejecución</em> y controla cuánto se debe pagar, lo pagado y el
              saldo por consultor en <em>Facturación y cierre</em>.
            </li>
          </ol>
          <footer className="technical-tutorial-actions">
            <button type="button" onClick={() => setTutorialOpen(false)}>
              Cerrar
            </button>
            <button
              type="button"
              className="technical-tutorial-dismiss"
              onClick={handleDismissForever}
            >
              No volver a mostrar
            </button>
          </footer>
        </section>
      )}
      {view === "operation" ? (
        <TechnicalWorkspace
          focusWorkspace={focusWorkspace}
          identity={identity}
          quotes={quotes}
          facilitators={facilitators}
          onOpenCalendar={onOpenCalendar}
        />
      ) : view === "directory" ? (
        <TechnicalDirectory identity={identity} />
      ) : (
        <TechnicalObservations
          focusId={focusWorkspace?.observationId}
          identity={identity}
        />
      )}
    </div>
  );
}
