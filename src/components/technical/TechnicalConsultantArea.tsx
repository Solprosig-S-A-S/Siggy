import React, { useEffect, useState } from "react";
import type { AuthenticatedIdentity } from "../../services/authService";
import type { FacilitadorConPila } from "../../types/enterprise";
import { TechnicalWorkspace } from "./TechnicalWorkspace";
import { TechnicalObservations } from "./TechnicalObservations";
interface Focus {
  id: string;
  request: string;
  tab?: "operation" | "observations";
  observationId?: string;
    assignmentId?: string;
  quoteId?: string;
}
export function TechnicalConsultantArea({
  identity,
  facilitators,
  focusWorkspace,
}: {
  identity: AuthenticatedIdentity;
  facilitators: FacilitadorConPila[];
  focusWorkspace?: Focus | null;
}) {
  const [view, setView] = useState<"operation" | "observations">(
    focusWorkspace?.tab || "operation",
  );
  useEffect(() => {
    if (focusWorkspace) setView(focusWorkspace.tab || "operation");
  }, [focusWorkspace?.request]);
  return (
    <div className="technical-line-module">
      <nav
        className="technical-line-nav"
        aria-label="Trabajo técnico del consultor"
      >
        <button
          type="button"
          aria-current={view === "operation" ? "page" : undefined}
          onClick={() => setView("operation")}
        >
          Mis proyectos y entregas
        </button>
        <button
          type="button"
          aria-current={view === "observations" ? "page" : undefined}
          onClick={() => setView("observations")}
        >
          Observaciones y compromisos
        </button>
      </nav>
      {view === "operation" ? (
        <TechnicalWorkspace
          identity={identity}
          facilitators={facilitators}
          focusWorkspace={focusWorkspace}
        />
      ) : (
        <TechnicalObservations
          identity={identity}
          focusId={focusWorkspace?.observationId}
        />
      )}
    </div>
  );
}
