import React, { useState, useEffect } from "react";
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
  children: React.ReactNode;
  focusWorkspace?: {
    id: string;
    request: string;
    tab?: "operation" | "observations";
    quoteId?: string;
    observationId?: string;
    assignmentId?: string;
  } | null;
}
export function TechnicalLineModule({
  identity,
  quotes,
  facilitators,
  onOpenCalendar,
  children,
  focusWorkspace,
}: Props) {
  const [view, setView] = useState<string>(focusWorkspace?.tab || "operation");
  useEffect(() => {
    if (focusWorkspace) setView(focusWorkspace.tab || "operation");
  }, [focusWorkspace?.request]);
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
          ["catalogue", "Portafolio de servicios"],
          ["diagnostic", "Herramienta de diagnóstico"],
          ["equipment", "Equipos de medición"],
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
      </nav>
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
      ) : view === "observations" ? (
        <TechnicalObservations
          focusId={focusWorkspace?.observationId}
          identity={identity}
        />
      ) : (
        <div className="technical-tools" data-tool={view}>
          {view === "diagnostic" && (
            <p className="technical-notice">
              Esta herramienta es una simulación. El diagnóstico del proyecto
              debe registrar sus requisitos, hallazgos, acciones y evidencias en
              Planeación y PDT.
            </p>
          )}
          {children}
        </div>
      )}
    </div>
  );
}
