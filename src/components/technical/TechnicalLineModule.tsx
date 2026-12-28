import React, { useState, useEffect } from "react";
import { appStorage as localStorage } from "../../lib/accountStorage";
import type { AuthenticatedIdentity } from "../../services/authService";
import type { FacilitadorConPila } from "../../types/enterprise";
import type { TechnicalQuotationEntry } from "../../services/technicalWorkflowService";
import { TechnicalWorkspace, type TechnicalWorkspaceFocus } from "./TechnicalWorkspace";
import { TechnicalDirectory } from "./TechnicalDirectory";
import { TechnicalObservations } from "./TechnicalObservations";
import { canLeaveLinePlan } from "../../services/linePlanning";
import type { LudicaCalendar } from "../LudicaCalendar";
const Agenda = React.lazy(()=>import("../LudicaCalendar").then(m=>({default:m.LudicaCalendar})));
import { TechnicalQuickGuide } from "./TechnicalQuickGuide";

interface Props {
  calendar?: Pick<React.ComponentProps<typeof LudicaCalendar>, "actorName"|"catalogoDinamicas"|"logisticsOrders"|"onOpenTechnical"|"onPlanAcceptedQuote"|"onOpenQuote"|"onRequestBodega">;
  identity: AuthenticatedIdentity;
  quotes: TechnicalQuotationEntry[];
  facilitators?: FacilitadorConPila[];
  onOpenCalendar?: (id: string) => void;
  onRequestBodega?: (target: {
    consecutivoSiggy?: string;
    empresaNombre?: string;
    actividadTitulo?: string;
    facilitadorNombre?: string;
  }) => void;
  initialEntry?: TechnicalQuotationEntry;
  focusWorkspace?: TechnicalWorkspaceFocus | null;
}
const TECHNICAL_TUTORIAL_SEEN_KEY = "siggy_technical_tutorial_seen";
const TECHNICAL_TUTORIAL_DISMISSED_KEY = "siggy_technical_tutorial_dismissed";

export function TechnicalLineModule({
  identity,
  calendar,
  quotes,
  facilitators,
  onOpenCalendar,
  onRequestBodega,
  initialEntry,
  focusWorkspace,
}: Props) {
  const [view, setView] = useState<string>(focusWorkspace?.tab || "operation");
  const [plannedOrder,planOrder]=useState<TechnicalWorkspaceFocus>();
  const [activity,focusActivity]=useState<string>();
  const [tutorialOpen, setTutorialOpen] = useState(false);
  useEffect(() => {
    planOrder(undefined);
    if (focusWorkspace) setView(focusWorkspace.tab || "operation");
    else if (initialEntry) setView("operation");
  }, [focusWorkspace?.request, initialEntry?.id]);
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
    <div className="technical-line-module" data-view={view}>
      <nav
        className="technical-line-nav"
        aria-label="Áreas de la línea técnica"
      >
        {[
          ["operation", "Órdenes, asignaciones y proyectos"],
          ...(calendar?[["calendar","Agenda técnica"]]:[]),
          ["observations", "Observaciones y alertas"],
          ["directory", "Consultores"],
        ].map(([id, label]) => (
          <button
            type="button"
            key={id}
            aria-current={view === id ? "page" : undefined}
            onClick={() => { if(id==="calendar")focusActivity(undefined);setView(id); }}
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
          {tutorialOpen ? "Ocultar guía" : "Guía operativa"}
        </button>
      </nav>
      {tutorialOpen && <TechnicalQuickGuide
        onNavigate={setView}
        onClose={() => setTutorialOpen(false)}
        onDismiss={handleDismissForever}
      />}
      <div hidden={view !== "operation"}>
        <TechnicalWorkspace
          integrated
          directoryOpen={view === "directory"}
          initialEntry={initialEntry}
          focusWorkspace={plannedOrder??focusWorkspace}
          identity={identity}
          quotes={quotes}
          facilitators={facilitators}
          onOpenCalendar={calendar ? (id, related) => {
            if(related){onOpenCalendar?.(id);return;}
            focusActivity(id);setView("calendar");
          } : onOpenCalendar}
          onRequestBodega={onRequestBodega}
        />
      </div>
      {view==="calendar" && calendar && <React.Suspense fallback={<p role="status">Consultando agenda…</p>}>
        <Agenda {...calendar} scope="technical" currentRole={identity.role} facilitadores={facilitators}
          focusActivityId={activity} quotes={quotes} visibleQuoteCodes={quotes.map(q=>q.codigo_consecutivo)}
          onOpenTechnical={(id,assignment)=>{if(canLeaveLinePlan())calendar.onOpenTechnical?.(id,assignment);}}
          onPlanArl={row=>{
            if(!canLeaveLinePlan())return;
            planOrder({id:row.project_id||"",arl:row,request:crypto.randomUUID()});
            setView("operation");
          }}
          onPlanAcceptedQuote={id=>{if(canLeaveLinePlan())calendar.onPlanAcceptedQuote?.(id);}}/>
      </React.Suspense>}
      {view === "directory" ? (
        <TechnicalDirectory identity={identity} />
      ) : view === "observations" && (
        <TechnicalObservations
          focusId={focusWorkspace?.observationId}
          identity={identity}
        />
      )}
    </div>
  );
}
