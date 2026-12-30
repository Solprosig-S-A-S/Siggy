import {experienceBrief} from "./services/experienceDesign";
import { WorkspaceIcon } from "./components/WorkspaceIcon";
import React, { useEffect, useMemo, useRef, useState } from "react";
import { selectedExperiences } from "./services/experienceLibrary";
import { DailyHistory } from "./components/DailyHistory";
import { protectEditor } from "./services/moduleHistory";
import { SuggestionChat } from "./components/SuggestionChat";
import { QuoteDecision } from "./components/QuoteDecision";
import { getSupabaseClient } from "./lib/supabase";
import { proposalFingerprint } from "./services/proposalDocumentService";
import { hasCoordinates, MapLocation, normalizeMapLocation } from "../supabase/functions/_shared/location.ts";
import { AuthenticatedIdentity } from "./services/authService";
import { canAccessModule, canUseLine, canSeeEconomics, hasPermission, normalizeRole, ROLE_LABELS, Permission } from "../supabase/functions/_shared/accessControl.ts";
import { getAccountScope, captureAccountGuard } from "./lib/accountStorage";
import { assertQuoteFields } from "../supabase/functions/_shared/inputConstraints.ts";
import { quotationDurationHours } from "../supabase/functions/_shared/quotationBudgetGate.ts";
import type { WorkspaceDraft } from "./types/workspace";
import { useWorkspaceDraft } from "./hooks/useWorkspaceDraft";
import { useThemePreference } from "./hooks/useThemePreference";
import { useCalendarSync } from "./hooks/useCalendarSync";
import { useEnterpriseState } from "./hooks/useEnterpriseState";
import { errorMessage } from "./lib/errors";
import { budgetGenerationKey, composeLudicaDraft, composeBudgetedDraft, composeQuotationSnapshot } from "./services/quotationSnapshotService";
import { prepareCatalogDocumentImage } from "./services/documentImageService";
import {
  CanalCliente,
  DinamicaRagItem,
  FacilitadorConPila,
  scanPayloadForMonetaryLeakage,
  TipoActividad,
  TipoEspacio,
  TipoLineaMisional,
  TipoTecnologia,
  ZonaTransporte,
} from "./types/enterprise";
import { InventarioTechService } from "./services/inventarioTechService";
import {
  getRuntimeConfig,
  saveRuntimeConfig,
} from "./lib/supabase";
import {
  AgentExecutionStepLog,
  runMultiAgentCognitivePipeline,
  sanitizeMonetaryLeakageFromText,
} from "./services/geminiMultiAgentEngine";
import {
  CotizacionGuardadaRecord,
  OrdenLogisticaRecord,
  SupabaseEnterpriseRepository,
} from "./services/supabaseRepository";

// Subcomponentes modulares especializados
import {OrderReception} from "./components/OrderReception";
import { AppTopCommandBar } from "./components/AppTopCommandBar";
import { ModuleHeading } from "./components/ModuleHeading";
import { EMPTY_DINAMICA, EMPTY_FACILITADOR, EMPTY_ZONA } from "./lib/emptyEnterpriseData";
import type { DocumentLayout } from "./types/documentLayout";
import { normalizeDocumentLayout, documentCustomText } from "../supabase/functions/_shared/documentLayout.ts";
import { DocumentImage, ProposalGenerationFeedback, ProposalGenerationOptions, StructuredProposalDraft } from "./types/proposal";
import {canLeaveLinePlan} from "./services/linePlanning";
import { quoteScope, scaleQuotePhases } from "./services/quoteScope";
import { normalizeProposalTimeline, totalProposalMinutes } from "./services/proposalStructure";
import { hasLineAccess } from "./services/authService";
import { AccountProfile } from "./components/AccountProfile";
import { ModuleQuickGuideBanner } from "./components/ModuleQuickGuideBanner";
import type { ServicioTecnicoHigiene } from "./types/enterprise";
const AppTutorial = React.lazy(() => import("./components/AppTutorial").then(module => ({ default: module.AppTutorial })));
const TechnicalLineModule=React.lazy(()=>import("./components/technical/TechnicalLineModule").then(module=>({default:module.TechnicalLineModule})));
const TechnicalInbox=React.lazy(()=>import("./components/technical/TechnicalInbox").then(module=>({default:module.TechnicalInbox})));
const GlobalQuickSearch = React.lazy(() => import("./components/GlobalQuickSearch").then(module => ({ default: module.GlobalQuickSearch })));
const PersonWorkloadModal = React.lazy(() => import("./components/PersonWorkloadModal").then(module => ({ default: module.PersonWorkloadModal })));
const OperationalAlertsPopover = React.lazy(() => import("./components/OperationalAlertsPopover").then(module => ({ default: module.OperationalAlertsPopover })));
const OperationalHealthSummary = React.lazy(() => import("./components/OperationalHealthSummary").then(module => ({ default: module.OperationalHealthSummary })));
import { bogotaDate } from "./services/ludicaCalendarService";
import { budgetCosts, budgetFromRequestedRows, budgetHistory, formatPersonnelDuration, invalidateMovedTransport, readQuoteBudget, readRequestedQuoteRows, repriceBudgetStaff, type QuoteBudget, type RequestedQuoteRow } from "./services/quoteBudget";
import { GeminiRequestError } from "./services/geminiClient";
import { generateMethodologicalDraft, IncompleteProposalError } from "./services/geminiProposalService";
import { batchRowToQuote } from "./services/batchQuoteRecordService";
import { enqueueSchedulingRequest } from "./services/schedulingRequestService";
import { isDispatchedBudgetQuote, mergeSavedQuotes, saveQuoteLocally } from "./services/quoteDraftService";
import { calculateCartagenaRoundTripTransport } from "./services/cartagenaTransportCalculator";
import { ConnectionStatusPanel } from "./components/ConnectionStatusPanel";

import { useAssistantSync } from "./services/assistantSync";
import { learnArea, moduleArea } from "./services/assistantPreferences";
import { moduleFromSearch, modulePath, type ActiveModule } from "./lib/moduleNavigation";
import { useTechnicalDialog } from "./components/technical/useTechnicalDialog";

import type { TechnicalNotification } from "./services/technicalWorkflowService";
import type { TechnicalWorkspaceFocus } from "./components/technical/TechnicalWorkspace";
import type { HomeSectionRequest } from "./components/WebHomeQueue";
import type { Item as WorkItem } from "./services/workCenter";
const WorkCenter = React.lazy(()=>import("./components/WorkCenter"));
const HomeWorkSignals=React.lazy(()=>import("./components/HomeWorkSignals"));

const QuoteLogistics = React.lazy(() => import("./components/QuoteLogistics").then(module => ({ default: module.QuoteLogistics })));
const QuoteVersionHistory = React.lazy(() => import("./components/QuoteVersionHistory").then(module => ({ default: module.QuoteVersionHistory })));
const UserAccessPanel = React.lazy(() => import("./components/UserAccessPanel").then(module => ({ default: module.UserAccessPanel })));
const MapaProcesosSolprosig = React.lazy(() => import("./components/MapaProcesosSolprosig").then(module => ({ default: module.MapaProcesosSolprosig })));
const CotizadorTriPanel = React.lazy(() => import("./components/CotizadorTriPanel").then(module => ({ default: module.CotizadorTriPanel })));
const ModuloBatchSura = React.lazy(() => import("./components/ModuloBatchSura").then(module => ({ default: module.ModuloBatchSura })));
const LineaLudicaStudio = React.lazy(() => import("./components/LineaLudicaStudio").then(module => ({ default: module.LineaLudicaStudio })));
const ModuloOperacionesAuditoria = React.lazy(() => import("./components/ModuloOperacionesAuditoria").then(module => ({ default: module.ModuloOperacionesAuditoria })));
const ModuloLogisticaTransporte = React.lazy(() => import("./components/ModuloLogisticaTransporte").then(module => ({ default: module.ModuloLogisticaTransporte })));
const PortalFacilitadorExterno = React.lazy(() => import("./components/PortalFacilitadorExterno").then(module => ({ default: module.PortalFacilitadorExterno })));
const ModuloGobernanzaRag = React.lazy(() => import("./components/ModuloGobernanzaRag").then(module => ({ default: module.ModuloGobernanzaRag })));
const WebHomeQueue = React.lazy(() => import("./components/WebHomeQueue").then(module => ({ default: module.WebHomeQueue })));
const ServiceLifecycleTracker = React.lazy(() => import("./components/ServiceLifecycleTracker").then(module => ({ default: module.ServiceLifecycleTracker })));

const TEMATICAS_SST_CHIPS = [
  "Trabajo en Equipo y Prevención de Accidentes",
  "Riesgo Psicosocial y Clima Laboral Seguro",
  "Ergonomía, Higiene Postural y Seguridad Vial",
  "Consultoría Técnica SG-SST, Órdenes de Servicio y Proyectos Específicos",
];

const ESPACIOS_CHIPS: TipoEspacio[] = [
  "ABIERTO",
  "CERRADO",
  "MIXTO",
  "CANCHA",
  "AUDITORIO",
];



export function App({ identity, onSignOut, onProfileName }: { identity: AuthenticatedIdentity; onProfileName?: (name:string)=>void; onSignOut: () => Promise<void> }) {
  const assertAccount = useMemo(captureAccountGuard, [identity.id, identity.role]);
  const currentRole = identity.role;
  const ludicAccess = hasLineAccess(identity,"ludica_vivencial");
  useAssistantSync(identity);
  const authenticatedEmail = identity.email;
  const [showAuthModal, setShowAuthModal] = useState<boolean>(false);

  const receptionGuard = useRef<(() => boolean) | null>(null);
  const [activeModule, updateActiveModule] = useState<ActiveModule>(() => moduleFromSearch(window.location.search, currentRole));
  const [isMobileSheetOpen, setIsMobileSheetOpen] = useState(false);
  const [suggestionRequest, openSuggestions] = useState(0);
  const navigationDialog = useTechnicalDialog(() => setIsMobileSheetOpen(false), isMobileSheetOpen);
  const [offline, setOffline] = useState(() => !navigator.onLine);
  useEffect(() => {
    const restoreModule = () => {
      const next = moduleFromSearch(window.location.search, currentRole);
      if (next !== "RECEPCION_ORDENES" && receptionGuard.current?.() === false) {
        window.history.pushState(window.history.state, "", modulePath("RECEPCION_ORDENES", new URL(window.location.href)));
        return;
      }
      updateActiveModule(next);
      setIsMobileSheetOpen(false);
    };
    const updateConnection = () => setOffline(!navigator.onLine);
    window.addEventListener("popstate", restoreModule);
    window.addEventListener("online", updateConnection);
    window.addEventListener("offline", updateConnection);
    return () => {
      window.removeEventListener("popstate", restoreModule);
      window.removeEventListener("online", updateConnection);
      window.removeEventListener("offline", updateConnection);
    };
  }, [currentRole]);
  const [homeSection, setHomeSection] = useState<HomeSectionRequest>();
  const [agendaRequestCode, setAgendaRequestCode] = useState<string | null>(null);
  const [ludicPlanFocus, setLudicPlanFocus] = useState<{ orderId?:string; code: string; quoteId?: string; request: string } | null>(null);
  const [technicalFocus, setTechnicalFocus] = useState<TechnicalWorkspaceFocus | null>(null);
  const [agendaFocusId, setAgendaFocusId] = useState<string | null>(null);
  const [bodegaTarget, setBodegaTarget] = useState<{
    eventId?: string;
    consecutivoSiggy?: string;
    empresaNombre?: string;
    actividadTitulo?: string;
    facilitadorNombre?: string;
    requestKey?: string;
  } | null>(null);
  const [showQuickSearch, setShowQuickSearch] = useState(false);
  const [center,setCenter]=useState<"list"|"assistant"|"clients"|"rules"|"report"|"today"|"sales"|"alerts"|"messages"|"field">();
  const [selectedWorkloadPerson, setSelectedWorkloadPerson] = useState<FacilitadorConPila | null>(null);

  useEffect(() => {
    const onGlobalKey = (e: KeyboardEvent) => {
      if(document.querySelector("dialog[open]"))return;
      if((e.ctrlKey||e.metaKey)&&e.shiftKey&&e.key.toLowerCase()==="k"){
        e.preventDefault();setShowQuickSearch(false);setCenter("list");return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setShowQuickSearch((prev) => !prev);
      }
    };
    window.addEventListener("keydown", onGlobalKey);
    return () => window.removeEventListener("keydown", onGlobalKey);
  }, []);

  const setActiveModule = (module: ActiveModule) => {
    if (!canAccessModule(currentRole, module)) {
      setOperationBanner({ tone: "warning", text: "Tu perfil no tiene acceso a este módulo." });
      return;
    }
    if (module !== activeModule && (!canLeaveLinePlan() || receptionGuard.current?.() === false)) return;
    const path = modulePath(module, new URL(window.location.href));
    if (path !== window.location.pathname + window.location.search + window.location.hash) {
      window.history.pushState(window.history.state, "", path);
    }
    if (module !== "LUDICA_ESTUDIO_PEDAGOGICO") {
      setLudicPlanFocus(null);
      setAgendaRequestCode(null);
      setAgendaFocusId(null);
    }
    updateActiveModule(module);
    if (module !== activeModule) {
      learnArea(moduleArea(module));
      window.scrollTo(0, 0);
    }
  };
  const requirePermission = (permission: Permission) => {
    assertAccount();
    if (getAccountScope() !== identity.id || (!hasPermission(currentRole, permission) && !(permission==="ludica_catalog" && ludicAccess))) throw new Error("Tu cuenta no tiene permiso para esta operación.");
  };

  const requireLine = (line: string) => {
    assertAccount();
    if (getAccountScope() !== identity.id || !canUseLine(currentRole, line)) throw new Error("Tu perfil no permite modificar propuestas de esta línea.");
  };

  // Estado hidratado desde Supabase / Persistencia Local
  const {
    enterpriseWarning,enterpriseLoaded,
    bancoRag,
    setBancoRag,
    facilitadores,
    setFacilitadores,
    zonasTransporte,
    setZonasTransporte,
    catalogoInsumos,
    cotizacionesGuardadas,
    setCotizacionesGuardadas,
    ordenesLogistica,
    setOrdenesLogistica,
    bandejaOperaciones,
    setBandejaOperaciones,
    paquetesRadicadosSura,
    setPaquetesRadicadosSura,
    facilitatorAgenda,
    trainingDiffs,
    refreshEnterpriseState,
  } = useEnterpriseState(identity);

  // Configuración Cloud (Supabase + Gemini API Key)
  const [showCloudModal, setShowCloudModal] = useState<boolean>(false);
  const [cfgSupabaseUrl, setCfgSupabaseUrl] = useState<string>("");
  const [cfgSupabaseKey, setCfgSupabaseKey] = useState<string>("");

  // Parámetros del Panel 1 (Matriz de Entrada del Cotizador)
  const [canal, setCanal] = useState<CanalCliente>("ARL_SURA");
  const [nombreArl, setNombreArl] = useState<string>("");
  const [empresaNombre, setEmpresaNombre] = useState<string>(
    "",
  );
  const [empresaNit, setEmpresaNit] = useState<string>("");
  const [contactoEmail, setContactoEmail] = useState<string>(
    "",
  );
  const [gestorSuraEmail, setGestorSuraEmail] = useState<string>(
    "",
  );

  const [tipoActividad, setTipoActividad] = useState<TipoActividad>(currentRole === "tecnica_higiene" ? "NO_LUDICA" : "LUDICA");
  const currentLine = tipoActividad === "LUDICA" ? "LUDICA_VIVENCIAL" : tipoActividad === "NO_LUDICA" ? "TECNICA_HIGIENE" : "MIXTA";
  const [tematicaSst, setTematicaSst] = useState<string>(TEMATICAS_SST_CHIPS[0]);
  const [aforoPersonas, setAforoPersonas] = useState<number>(35);
  const [espacio, setEspacio] = useState<TipoEspacio>("ABIERTO");
  const [municipioZona, setMunicipioZona] = useState<string>("");
  const [activityLocation, setActivityLocation] = useState<MapLocation | null>(null);
  const [savedQuoteBudget, setQuoteBudget] = useState<QuoteBudget | null>(null);
  const [requestedQuoteRows, setRequestedQuoteRows] = useState<RequestedQuoteRow[]>([]);
  const [costoTransporteCustom, setCostoTransporteCustom] = useState<number | null>(null);
  const [duracionHoras, setDuracionHoras] = useState<number>(2);
  const quoteBudget = useMemo(() => repriceBudgetStaff(invalidateMovedTransport(savedQuoteBudget, activityLocation), duracionHoras),
    [savedQuoteBudget, activityLocation, duracionHoras]);
  const [requiereInsumos, setRequiereInsumos] = useState<boolean>(true);
  const [requiereEquiposTech, setRequiereEquiposTech] = useState<boolean>(false);
  const [tipoEquipoTech, setTipoEquipoTech] = useState<TipoTecnologia>("REALIDAD_VIRTUAL");
  const [cantidadEquiposTech, setCantidadEquiposTech] = useState<number>(2);
  const [selectedFacilitadorId, setSelectedFacilitadorId] = useState<string>(
    "",
  );

  // Estado de salida del Motor Cognitivo Multi-Agente
  const [isRunningPipeline, setIsRunningPipeline] = useState<boolean>(false);
  const [generationFeedback, setGenerationFeedback] = useState<ProposalGenerationFeedback | null>(null);
  const [isReindexingRag, setIsReindexingRag] = useState<boolean>(false);
  const [sha256FirewallHash, setSha256FirewallHash] = useState<string>(
    "",
  );
  const [agentTraceLogs, setAgentTraceLogs] = useState<AgentExecutionStepLog[]>([]);
  const [aiSynthesizedDinamicaId, setAiSynthesizedDinamicaId] = useState<string | null>(
    null,
  );
  const [aiSynthesizedTitle, setAiSynthesizedTitle] = useState<string | null>(null);
  const [aiSynthesizedObjective, setAiSynthesizedObjective] = useState<string | null>(
    null,
  );
  const [proposalImages, setProposalImages] = useState<DocumentImage[]>([]);
  const [logisticsFocus, setLogisticsFocus] = useState<{ id: string; request: string } | null>(null);
  const [catalogImagesLoading, setCatalogImagesLoading] = useState(false);
  useEffect(() => {
    const open = () => setActiveModule("RECEPCION_ORDENES");
    window.addEventListener("siggy-open-reception", open);
    return () => window.removeEventListener("siggy-open-reception", open);
  }, [activeModule, currentRole]);

  const quoteImageContext = useRef({});
  const [documentLayout, setDocumentLayout] = useState<DocumentLayout>(() => normalizeDocumentLayout(null));
  const [proposalSpecificObjectives, setProposalSpecificObjectives] = useState<string[]>([]);
  const [proposalImpact, setProposalImpact] = useState("");
  const [proposalLegalReference, setProposalLegalReference] = useState<string | null>(null);
  const [proposalRequirements, setProposalRequirements] = useState<string[] | null>(null);
  const [generationOptions, setGenerationOptions] = useState<ProposalGenerationOptions>({ approach: "operativo", instructions: "" });
  const [aiSynthesizedTimeline, setAiSynthesizedTimeline] = useState<
    NonNullable<DinamicaRagItem["fases_cronograma"]> | null
  >(null);
  const [aiSynthesizedMateriales, setAiSynthesizedMateriales] = useState<any[]>([]);

  const [customMethodologicalNotes, setCustomMethodologicalNotes] = useState<string>(
    "",
  );

  const [previewTab, setPreviewTab] = useState<
    "SALIDA_1A_SIN_PRECIOS" | "SALIDA_1B_FINANCIERA" | "PRESUPUESTO_GASTOS" | "TRAZA_MULTI_AGENTE" | "PAYLOAD_JSON"
  >("SALIDA_1A_SIN_PRECIOS");

  const [clientSession, setClientSession] = useState(0);
  const [consecutivoActual, setConsecutivoActual] = useState<string>(
    "",
  );
  const [, setCotizacionEstado] = useState<
    "BORRADOR_IA" | "APROBADO_LIDER" | "DESPACHADO" | "EJECUTADO_AUDITADO"
  >("BORRADOR_IA");
  const [operationBanner, setOperationBanner] = useState<{
    tone: "safe" | "warning" | "danger";
    text: string;
  } | null>(null);

  const { themeMode, handleToggleTheme } = useThemePreference();
  const showWorkShortcuts = activeModule === "MAPA_PROCESOS" ||
    (currentRole === "facilitador_externo" && activeModule === "FACILITADOR_PORTAL");
  const { scheduledActivities } = useCalendarSync(identity.id, (message) =>
    setOperationBanner({ tone: "warning", text: message }),
  );
  const workspaceSnapshot: WorkspaceDraft = { version: 1, savedAt: "", parameters: {
    canal, nombreArl, empresaNombre, empresaNit, contactoEmail, gestorSuraEmail, tipoActividad, tematicaSst, aforoPersonas, espacio,
    municipioZona, activityLocation, costoTransporteCustom, duracionHoras, requiereInsumos, selectedFacilitadorId, consecutivoActual, generationOptions, quoteBudget, requestedQuoteRows,
  }, proposal: { aiSynthesizedDinamicaId, aiSynthesizedTitle, aiSynthesizedObjective, aiSynthesizedTimeline, proposalImages, documentLayout,
    proposalSpecificObjectives, proposalImpact, proposalLegalReference, proposalRequirements, customMethodologicalNotes } };
  const applyWorkspace = (saved:WorkspaceDraft) => {
        const p = saved.parameters, d = saved.proposal;
        setCanal(p.canal); setNombreArl(p.nombreArl || ""); setEmpresaNombre(p.empresaNombre); setEmpresaNit(p.empresaNit);
        setContactoEmail(p.contactoEmail); setGestorSuraEmail(p.gestorSuraEmail);
        setTipoActividad(p.tipoActividad); setTematicaSst(p.tematicaSst); setAforoPersonas(p.aforoPersonas);
        setEspacio(p.espacio); setMunicipioZona(p.municipioZona); setActivityLocation(normalizeMapLocation(p.activityLocation)); setCostoTransporteCustom(p.costoTransporteCustom);
        setDuracionHoras(p.duracionHoras); setRequiereInsumos(p.requiereInsumos); setSelectedFacilitadorId(p.selectedFacilitadorId);
        const line = p.tipoActividad === "LUDICA" ? "LUDICA_VIVENCIAL" : p.tipoActividad === "NO_LUDICA" ? "TECNICA_HIGIENE" : "MIXTA";
        setQuoteBudget(canSeeEconomics(currentRole, line) ? p.quoteBudget ?? null : null);
        setRequestedQuoteRows(p.requestedQuoteRows ?? []);
        setConsecutivoActual(p.consecutivoActual); setGenerationOptions(p.generationOptions);
        setAiSynthesizedDinamicaId(d.aiSynthesizedDinamicaId); setAiSynthesizedTitle(d.aiSynthesizedTitle);
        setAiSynthesizedObjective(d.aiSynthesizedObjective); setAiSynthesizedTimeline(d.aiSynthesizedTimeline);
        setDocumentLayout(normalizeDocumentLayout(d.documentLayout));
        setProposalImages(d.proposalImages || []); setProposalSpecificObjectives(d.proposalSpecificObjectives || []);
        setProposalImpact(d.proposalImpact || ""); setProposalLegalReference(d.proposalLegalReference);
        setProposalRequirements(d.proposalRequirements); setCustomMethodologicalNotes(d.customMethodologicalNotes || "");
  };
  const { ready: workspaceReady, status: draftSaveStatus } = useWorkspaceDraft(workspaceSnapshot, applyWorkspace, assertAccount);

  useEffect(() => {
    const cfg = getRuntimeConfig();
    setCfgSupabaseUrl(cfg.supabaseUrl);
    setCfgSupabaseKey(cfg.supabaseAnonKey);

    void refreshEnterpriseState().catch((error) =>
      setOperationBanner({
        tone: "danger",
        text: errorMessage(error, "No se pudieron cargar los datos de tu cuenta."),
      }),
    );
  }, []);

  const activeQuoteHasFinalLocation = isDispatchedBudgetQuote(cotizacionesGuardadas.find(quote => quote.codigo_consecutivo === consecutivoActual));
  useEffect(() => {
    const updateLocation = (event: Event) => {
      assertAccount();
      const { code, point, cacheError } = (event as CustomEvent<{ code: string; point: MapLocation; cacheError: boolean }>).detail;
      setCotizacionesGuardadas(previous => previous.map(quote => quote.codigo_consecutivo === code && !isDispatchedBudgetQuote(quote) ? { ...quote, activity_location: point, municipio_destino: point.municipality, requires_financial_review: true, propuesta_tecnica_payload: { ...quote.propuesta_tecnica_payload, ubicacion_actividad: point } } : quote));
      if (consecutivoActual === code && !activeQuoteHasFinalLocation) { setActivityLocation(point); setMunicipioZona(point.municipality); }
      if (cacheError) setOperationBanner({ tone: "warning", text: "El punto se conservó en la agenda, pero no se pudo actualizar la copia local de la propuesta. Revisa el almacenamiento del navegador." });
    };
    window.addEventListener("siggy_quote_location_updated", updateLocation);
    return () => window.removeEventListener("siggy_quote_location_updated", updateLocation);
  }, [consecutivoActual, activeQuoteHasFinalLocation]);

  // Sincronización estricta de aislamiento y línea operativa según el Rol RBAC activo
  useEffect(() => {
    if (currentRole === "ludica_vivencial") {
      setTipoActividad("LUDICA");
      setPreviewTab((prev) =>
        prev === "SALIDA_1B_FINANCIERA" ? "SALIDA_1A_SIN_PRECIOS" : prev,
      );
    } else if (currentRole === "tecnica_higiene") {
      setTipoActividad("NO_LUDICA");
    }
  }, [currentRole]);

  const matchedDinamica = useMemo(() => {
    let base: DinamicaRagItem | undefined;
    if (aiSynthesizedDinamicaId) {
      base = bancoRag.find((d) => d.id === aiSynthesizedDinamicaId);
    }
    if (!base) {
      const byLineAndTheme = bancoRag.find(
        (d) =>
          (tipoActividad === "NO_LUDICA"
            ? d.linea === "TECNICA_HIGIENE"
            : d.linea === "LUDICA_VIVENCIAL") &&
          (d.tematica_sst ?? d.tematica ?? "")
            .toLowerCase()
            .includes(tematicaSst.slice(0, 12).toLowerCase()),
      );
      base =
        byLineAndTheme ??
        (tipoActividad === "NO_LUDICA"
          ? bancoRag.find((d) => d.linea === "TECNICA_HIGIENE")
          : bancoRag.find((d) => d.linea === "LUDICA_VIVENCIAL"));
    }
    base = base ?? EMPTY_DINAMICA;
    return {
      ...base,
      titulo: aiSynthesizedTitle ?? base.titulo,
      objetivo_pedagogico: aiSynthesizedObjective ?? base.objetivo_pedagogico,
      normativa_sst_referencia: proposalLegalReference ?? base.normativa_sst_referencia,
      requerimientos_empresa: proposalRequirements ?? base.requerimientos_empresa,
    };
  }, [
    bancoRag,
    tipoActividad,
    tematicaSst,
    aiSynthesizedDinamicaId,
    aiSynthesizedTitle,
    aiSynthesizedObjective,
    proposalLegalReference,
    proposalRequirements,
  ]);

  const catalogBase = bancoRag.find(row => row.id === generationOptions.baseDinamicaId && row.linea === currentLine) ??
    bancoRag.find(row => row.id === matchedDinamica.id && row.linea === currentLine &&
      (row.tematica_sst ?? row.tematica ?? "").trim().toLowerCase() === tematicaSst.trim().toLowerCase());
  const catalogImageUrls = [...new Set(catalogBase?.fotos_referencia_urls ?? [])].filter(url => url.startsWith("https://")).slice(0, 3);
  const imageContext = useMemo(() => ({}), [consecutivoActual, empresaNit, tematicaSst, catalogBase?.id]);
  quoteImageContext.current = imageContext;

  const matchedZonaTransporte = useMemo(() => {
    const cleanMun = municipioZona.trim().toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
    if (!cleanMun) return zonasTransporte[0] ?? EMPTY_ZONA;
    const found = zonasTransporte.find((z) =>
      z.municipios_incluidos.some((m) => {
        const normM = m.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
        return normM === cleanMun || cleanMun.includes(normM) || normM.includes(cleanMun);
      })
    );
    return found ?? zonasTransporte.find((z) => z.codigo_zona === "ZONA-01-CTG") ?? zonasTransporte[0] ?? EMPTY_ZONA;
  }, [zonasTransporte, municipioZona]);

  const resolvedInsumos = useMemo(() => {
    if (!requiereInsumos) return [];
    const multiplicadorGrupos = Math.max(1, Math.ceil(aforoPersonas / 30));

    // 1. Coincidencia por SKUs explícitos
    let matched = catalogoInsumos.filter((i) =>
      (matchedDinamica.insumos_skus ?? []).includes(i.sku)
    );

    // 2. Si no hay SKUs asignados, buscar por correspondencia temática y de insumos
    if (matched.length === 0 && catalogoInsumos.length > 0) {
      const tematicaClean = ((matchedDinamica.tematica_sst || matchedDinamica.tematica || "") + " " + (matchedDinamica.titulo || "")).toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
      const descClean = ((matchedDinamica.descripcion_metodologica || "") + " " + ((matchedDinamica.materiales_incluidos ?? []).join(" "))).toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");

      matched = catalogoInsumos.filter((i) => {
        const cat = (i.categoria ?? "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
        const nom = (i.nombre_insumo ?? "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");

        if (tematicaClean.includes("vial") && (cat.includes("vial") || nom.includes("vial"))) return true;
        if (tematicaClean.includes("ergo") && (cat.includes("ergo") || nom.includes("biomecanico") || nom.includes("pelota"))) return true;
        if ((tematicaClean.includes("critic") || tematicaClean.includes("loto") || tematicaClean.includes("altura") || tematicaClean.includes("caliente") || tematicaClean.includes("confinado")) && (cat.includes("critico") || cat.includes("loto") || nom.includes("loto") || nom.includes("bloqueo"))) return true;
        if ((tematicaClean.includes("mental") || tematicaClean.includes("psicosocial") || tematicaClean.includes("estres") || tematicaClean.includes("liderazgo")) && (cat.includes("mental") || nom.includes("emocion") || nom.includes("ruleta"))) return true;
        if (tematicaClean.includes("mano") && (cat.includes("mano") || nom.includes("mano") || nom.includes("destreza"))) return true;
        if ((tematicaClean.includes("cardio") || tematicaClean.includes("primeros auxilios") || tematicaClean.includes("emergencia")) && (cat.includes("cardio") || nom.includes("rcp") || nom.includes("auxilio"))) return true;
        if ((tematicaClean.includes("ludica") || tematicaClean.includes("juego")) && (cat.includes("ludica") || nom.includes("jenga") || nom.includes("dado"))) return true;

        return descClean.includes(nom) || (i.sku && descClean.includes(i.sku.toLowerCase()));
      });
    }

    // 3. Fallback inteligente al kit homologado institucional SURA Solprosig
    if (matched.length === 0 && catalogoInsumos.length > 0) {
      const general = catalogoInsumos.find((i) => i.sku === "KIT-SST-GENERAL") || catalogoInsumos[0];
      if (general) matched = [general];
    }

    return matched.map((insumo) => ({
      ...insumo,
      cantidad: multiplicadorGrupos,
      subtotal: insumo.costo_unitario * multiplicadorGrupos,
    }));
  }, [catalogoInsumos, requiereInsumos, aforoPersonas, matchedDinamica]);

  const selectedFacilitador = useMemo(
    () =>
      facilitadores.find((f) => f.id === selectedFacilitadorId) ??
      EMPTY_FACILITADOR,
    [facilitadores, selectedFacilitadorId],
  );

  const canSeeFinancials = canSeeEconomics(currentRole, currentLine);
  const storedActiveQuote = cotizacionesGuardadas.find(row => row.codigo_consecutivo === consecutivoActual);
  const quoteArchived = storedActiveQuote?.estado === "DESPACHADO" || storedActiveQuote?.estado === "EJECUTADO_AUDITADO";
  const budgetFlow = !quoteArchived || Boolean(quoteBudget || storedActiveQuote?.propuesta_tecnica_payload.flujo_presupuesto === true);
  const lockedBudget = budgetFlow && quoteArchived;
  const budgetCategories = canSeeFinancials ? [...new Set(cotizacionesGuardadas
    .filter(row => row.linea_operativa === currentLine && row.tematica.trim().toLowerCase() === tematicaSst.trim().toLowerCase())
    .flatMap(row => readQuoteBudget(row.propuesta_economica_payload?.matriz_presupuesto)?.rows.map(item => item.category.trim()).filter(Boolean) ?? []))].sort() : [];
  const budgetExamples = useMemo(() => canSeeFinancials ? budgetHistory(cotizacionesGuardadas, {
    topic: tematicaSst, channel: canal, line: currentLine, participants: aforoPersonas, activeCode: consecutivoActual,
  }) : [], [canSeeFinancials, cotizacionesGuardadas, tematicaSst, canal, currentLine, aforoPersonas, consecutivoActual]);
  const pricedBudget = canSeeFinancials && quoteBudget ? budgetCosts(quoteBudget, canal) : null;
  const budgetConfirmed = Boolean(quoteBudget?.reviewed && pricedBudget?.valid);
  const requireBudgetReview = () => {
    setQuoteBudget(previous => previous?.reviewed && !lockedBudget ? { ...previous, reviewed: false } : previous);
  };
  const serviceScope=useMemo(()=>quoteScope(canSeeFinancials?quoteBudget:null,requestedQuoteRows,Math.round(duracionHoras*60)),[canSeeFinancials,quoteBudget,requestedQuoteRows,duracionHoras]);
  const budgetSupplies = quoteBudget?.rows.flatMap(row => row.kind === "material" || row.kind === "otro" ? [{
    sku: "", nombre_insumo: row.description, costo_unitario: row.unitCost ?? 0, proveedor_principal: "",
    cantidad: row.quantity ?? 0,
    subtotal: (row.quantity ?? 0) * (row.unitCost ?? 0),
  }] : []).filter(row => row.nombre_insumo.trim() && row.cantidad > 0);
  const quotedSupplies = canSeeFinancials && budgetSupplies ? budgetSupplies : resolvedInsumos;
  const legacyFinancialBreakdown = useMemo(() => {
    const tarifaHora =
      canal === "ARL_SURA"
        ? matchedDinamica.tarifa_hora_sura ?? 0
        : matchedDinamica.tarifa_hora_particular ?? 0;

    const factorAforo = Math.max(1, Math.ceil(aforoPersonas / 35));
    const subtotalHonorarios = Math.round(
      duracionHoras * tarifaHora * factorAforo,
    );

    const subtotalInsumos = resolvedInsumos.reduce(
      (acc, item) => acc + item.subtotal,
      0,
    );

    const zonaCost =
      matchedZonaTransporte.tarifa_base_transporte +
      matchedZonaTransporte.peajes_estimados +
      matchedZonaTransporte.viaticos_alimentacion;
    const distanceEstimate =
      zonaCost === 0 && activityLocation
        ? calculateCartagenaRoundTripTransport(activityLocation, {
            mode: requiereEquiposTech ? "VAN_EQUIPOS" : "TAXI_APP",
          })
        : null;
    const costoTransporteCalculado =
      zonaCost > 0 ? zonaCost : (distanceEstimate?.totalRoundTrip ?? 0);

    const costoTransporte = costoTransporteCustom ?? costoTransporteCalculado;

    const subtotalOperativo =
      subtotalHonorarios + subtotalInsumos + costoTransporte;

    const margenPorcentaje = canal === "ARL_SURA" ? 18 : 28;
    const valorMargen = Math.round(
      subtotalOperativo * (margenPorcentaje / 100),
    );
    const baseGravable = subtotalOperativo + valorMargen;

    const ivaPorcentaje = canal === "ARL_SURA" ? 0 : 19;
    const valorIva = Math.round(baseGravable * (ivaPorcentaje / 100));
    const totalPropuesta = baseGravable + valorIva;

    return {
      tarifaHora,
      factorAforo,
      subtotalHonorarios,
      subtotalInsumos,
      costoTransporte,
      subtotalOperativo,
      margenPorcentaje,
      valorMargen,
      baseGravable,
      ivaPorcentaje,
      valorIva,
      totalPropuesta,
    };
  }, [
    canal,
    matchedDinamica,
    aforoPersonas,
    duracionHoras,
    resolvedInsumos,
    matchedZonaTransporte,
    activityLocation,
    requiereEquiposTech,
    costoTransporteCustom,
  ]);

  const firewallScan = useMemo(() => {
    const timelineStr = (aiSynthesizedTimeline ?? matchedDinamica.fases_cronograma ?? [])
      .map((f) => `${f.fase}: ${f.objetivo_momento} ${f.descripcion_vivencial}`)
      .join(" | ");
    return scanPayloadForMonetaryLeakage({
      titulo_intervencion: matchedDinamica.titulo,
      objetivo_pedagogico: matchedDinamica.objetivo_pedagogico,
      descripcion_metodologica: matchedDinamica.descripcion_metodologica,
      notas_personalizadas_lider: customMethodologicalNotes,
      objetivos_especificos: proposalSpecificObjectives.join(" | "),
      impacto_esperado: proposalImpact,
      marco_referencia: matchedDinamica.normativa_sst_referencia ?? "",
      cronograma_fases: timelineStr,
      requerimientos_empresa: (matchedDinamica.requerimientos_empresa ?? []).join(" | "),
      textos_adicionales: documentCustomText(documentLayout),
      recursos: (canSeeFinancials&&quoteBudget?quoteBudget.rows:requestedQuoteRows).filter(r=>r.kind==="personal"||r.kind==="material").map(r=>[r.description,"group" in r?r.group:"","level" in r?r.level:"","shift" in r?r.shift:""].join(" ")).join(" | "),
    });
  }, [matchedDinamica, customMethodologicalNotes, aiSynthesizedTimeline, proposalSpecificObjectives, proposalImpact, documentLayout, canSeeFinancials, quoteBudget, requestedQuoteRows]);

  const firewallTriPanelData = useMemo(
    () => ({
      containsPrices: !firewallScan.passed,
      leakageItems: firewallScan.violations.map(
        (v) => `${v.field}: ${v.fragment} (${v.reason})`,
      ),
    }),
    [firewallScan],
  );

  const scaledTimeline = useMemo(() => {
    const safeHours = Number.isFinite(duracionHoras) && duracionHoras > 0 ? duracionHoras : 0.5;
    const totalMin = Math.max(1, Math.round(safeHours * 60));
    const phases=aiSynthesizedTimeline?.length?aiSynthesizedTimeline:matchedDinamica.fases_cronograma??[];
    return scaleQuotePhases(phases,totalMin);
  }, [matchedDinamica, duracionHoras, aiSynthesizedTimeline]);

  const financialBreakdown = pricedBudget?.financial ?? legacyFinancialBreakdown;

  const proposalDraft: StructuredProposalDraft = {
    title: matchedDinamica.titulo,
    objective: matchedDinamica.objetivo_pedagogico,
    specificObjectives: proposalSpecificObjectives,
    methodology: customMethodologicalNotes,
    expectedImpact: proposalImpact,
    legalReference: matchedDinamica.normativa_sst_referencia ?? "",
    requirements: matchedDinamica.requerimientos_empresa ?? [],
    phases: scaledTimeline,
    images: proposalImages,
    layout: documentLayout,
    materialesSugeridosIA: aiSynthesizedMateriales,
  };

  const buildCurrentQuoteSnapshot = (stored: CotizacionGuardadaRecord) => composeQuotationSnapshot(stored, proposalDraft, {
    experienceIds: generationOptions.experienceIds,
    input: buildDocumentInput(), role: currentRole, line: currentLine, topic: tematicaSst, supplies: quotedSupplies, budget: quoteBudget,
  });
  useEffect(() => {
    const stored = cotizacionesGuardadas.find(row => row.codigo_consecutivo === consecutivoActual);
    if (!stored || !workspaceReady) return;
    if (stored.quantitiesOnly || (!canSeeFinancials && Array.isArray(stored.propuesta_tecnica_payload.cantidades_ludica))) return;
    const snapshot = buildCurrentQuoteSnapshot(stored);
    if (JSON.stringify(snapshot) === JSON.stringify(stored)) return;
    try {
      saveQuoteLocally(snapshot);
      setCotizacionesGuardadas(prev => prev.map(row => row.codigo_consecutivo === snapshot.codigo_consecutivo ? snapshot : row));
    } catch { setOperationBanner({ tone: "danger", text: "No se pudieron conservar las ediciones en este navegador. Comprueba el almacenamiento antes de recargar." }); }
  }, [workspaceReady, consecutivoActual, cotizacionesGuardadas.find(row => row.codigo_consecutivo === consecutivoActual)?.id, proposalFingerprint(proposalDraft), JSON.stringify(generationOptions.experienceIds), JSON.stringify(quoteBudget), empresaNombre, empresaNit, contactoEmail, gestorSuraEmail, canal, nombreArl, currentLine, tematicaSst, espacio, aforoPersonas, duracionHoras, municipioZona, JSON.stringify(activityLocation), selectedFacilitador.id, JSON.stringify(financialBreakdown)]);

  const saveLudicaDraft = async () => {
    if (isRunningPipeline || !workspaceReady) return;
    setIsRunningPipeline(true);
    try {
      assertQuoteFields({ company: empresaNombre, nit: empresaNit, email: contactoEmail, managerEmail: canal === "ARL_SURA" ? gestorSuraEmail : "", location: municipioZona, participants: aforoPersonas, hours: duracionHoras });
      const input = buildDocumentInput();
      const quote = composeLudicaDraft(storedActiveQuote, proposalDraft, {
        experienceIds: generationOptions.experienceIds,
        input, role: currentRole, line: currentLine, topic: tematicaSst, supplies: [],
      }, requestedQuoteRows, ludicAccess);
      setConsecutivoActual(quote.codigo_consecutivo);
      const keep = (value: CotizacionGuardadaRecord) => setCotizacionesGuardadas(rows =>
        [value, ...rows.filter(row => row.codigo_consecutivo !== value.codigo_consecutivo)]);
      keep(quote);
      const result = await SupabaseEnterpriseRepository.saveCurrentQuote(quote);
      assertAccount();
      if (result.confirmedQuote) keep(result.confirmedQuote);
      if (canSeeFinancials) {
        setQuoteBudget(previous => {
          const plan = budgetFromRequestedRows(quote.propuesta_tecnica_payload.cantidades_ludica,
            previous ?? quote.propuesta_economica_payload?.matriz_presupuesto);
          return plan ? {...plan, reviewed:false} : null;
        });
      }
      setOperationBanner({ tone: result.savedInCloud ? "safe" : "warning", text: result.savedInCloud
        ? `Cantidades guardadas en ${quote.codigo_consecutivo}. Revisa el presupuesto antes de confirmar.`
        : `Borrador ${quote.codigo_consecutivo} guardado en este navegador. Sincronízalo para compartirlo con Operaciones.` });
    } catch (error) {
      setOperationBanner({ tone: "danger", text: error instanceof Error ? error.message : "No se pudo guardar el borrador de Línea A." });
    } finally {
      setIsRunningPipeline(false);
    }
  };

  const saveManualTechnicalQuote = async () => {
    if (isRunningPipeline || !workspaceReady) return;
    setIsRunningPipeline(true);
    try {
      requirePermission("generate");
      requireLine(currentLine);
      assertQuoteFields({ company: empresaNombre, nit: empresaNit, email: contactoEmail, managerEmail: canal === "ARL_SURA" ? gestorSuraEmail : "", location: municipioZona, participants: aforoPersonas, hours: duracionHoras });
      const quote = composeBudgetedDraft(storedActiveQuote, proposalDraft, {
        experienceIds: generationOptions.experienceIds,
        input: buildDocumentInput(), role: currentRole, line: currentLine, topic: tematicaSst, supplies: quotedSupplies, budget: quoteBudget,
      });
      saveQuoteLocally(quote);
      setConsecutivoActual(quote.codigo_consecutivo);
      setCotizacionesGuardadas(rows => [quote, ...rows.filter(row => row.codigo_consecutivo !== quote.codigo_consecutivo)]);
      setGenerationFeedback(null);
      const result = await SupabaseEnterpriseRepository.saveCurrentQuote(quote);
      assertAccount();
      const confirmed = result.confirmedQuote;
      if (confirmed) setCotizacionesGuardadas(rows => rows.map(row =>
        row.codigo_consecutivo === quote.codigo_consecutivo ? confirmed : row));
      setOperationBanner({ tone: result.savedInCloud ? "safe" : "warning", text: result.savedInCloud
        ? `Propuesta ${quote.codigo_consecutivo} guardada en Supabase.`
        : `Propuesta ${quote.codigo_consecutivo} guardada en este navegador. La sincronización está pendiente.` });
    } catch (error) {
      setOperationBanner({ tone: "danger", text: error instanceof Error ? error.message : "No se pudo guardar la propuesta." });
    } finally {
      setIsRunningPipeline(false);
    }
  };

  const handleUpdateProposal = (patch: Partial<StructuredProposalDraft>) => {
    if (patch.images !== undefined) setProposalImages(patch.images);
    if (patch.layout !== undefined) setDocumentLayout(normalizeDocumentLayout(patch.layout));
    if (patch.materialesSugeridosIA !== undefined) setAiSynthesizedMateriales(patch.materialesSugeridosIA);
    if (patch.title !== undefined) setAiSynthesizedTitle(patch.title);
    if (patch.objective !== undefined) setAiSynthesizedObjective(patch.objective);
    if (patch.specificObjectives !== undefined) setProposalSpecificObjectives(patch.specificObjectives);
    if (patch.methodology !== undefined) setCustomMethodologicalNotes(patch.methodology);
    if (patch.expectedImpact !== undefined) setProposalImpact(patch.expectedImpact);
    if (patch.legalReference !== undefined) setProposalLegalReference(patch.legalReference);
    if (patch.requirements !== undefined) setProposalRequirements(patch.requirements);
    if (patch.phases?.length) {
      const minutes = totalProposalMinutes(patch.phases);
      if(minutes!==Math.round(duracionHoras*60))requireBudgetReview();
      setAiSynthesizedTimeline(normalizeProposalTimeline(patch.phases, minutes));
      setDuracionHoras(minutes / 60);
    }
  };

  const facilitadoresBloqueadosCount = useMemo(
    () => facilitadores.filter((f) => f.bloqueado_para_servicio).length,
    [facilitadores],
  );

  // Cargar / Reabrir cualquier cotización histórica o de lote en el Cotizador Tri-Panel
  type QuoteCopy = { quote:CotizacionGuardadaRecord } | { draft:WorkspaceDraft; materials:typeof aiSynthesizedMateriales;
    equipment:boolean; type:TipoTecnologia; count:number };
  const quoteCopy:QuoteCopy = {draft:workspaceSnapshot,materials:aiSynthesizedMateriales,
    equipment:requiereEquiposTech,type:tipoEquipoTech,count:cantidadEquiposTech};
  const deletingQuote = useRef(false);
  const deleteQuotationDraft = async (code: string): Promise<boolean> => {
    if (isRunningPipeline || deletingQuote.current) return false;
    if (!window.confirm(`¿Eliminar el borrador ${code}? Podrás abrir una copia en Historial de hoy.`)) return false;
    deletingQuote.current = true;
    const guard = captureAccountGuard();
    try {
      let quote = cotizacionesGuardadas.find(row => row.codigo_consecutivo === code);
      if (!quote) {
        const result = await getSupabaseClient()?.rpc("open_quotation_version",{p_code:code});
        guard();
        if (result && !result.error) quote = result.data;
      }
      if (!quote || quote.codigo_consecutivo !== code || quote.estado !== "BORRADOR_IA")
        throw new Error("No se pudo proteger esta versión. Actualiza el cotizador antes de eliminarla.");
      requireLine(quote.linea_operativa);
      await protectEditor<QuoteCopy>("quotation",code + " · " + quote.empresa_nombre,{quote});
      guard();
      await SupabaseEnterpriseRepository.deleteQuotationDraft(code);
      guard();
      if (consecutivoActual === code) startNewQuote();
      setCotizacionesGuardadas(previous => previous.filter(quote => quote.codigo_consecutivo !== code));
      setOperationBanner({ tone: "safe", text: "Borrador eliminado." });
      return true;
    } catch (failure) {
      setOperationBanner({ tone: "danger", text: failure instanceof Error ? failure.message : "No se pudo eliminar el borrador." });
      return false;
    } finally { deletingQuote.current = false; }
  };

  const startNewQuote = () => {
    if (isRunningPipeline) return;
    setClientSession(value => value + 1);
    quoteImageContext.current = {};
    setConsecutivoActual("");
    setCotizacionEstado("BORRADOR_IA");
    setQuoteBudget(null);
    setRequestedQuoteRows([]);
    setEmpresaNombre("");
    setNombreArl("");
    setEmpresaNit("");
    setContactoEmail("");
    setGestorSuraEmail("");
    setMunicipioZona("");
    setActivityLocation(null);
    setCostoTransporteCustom(null);
    setSelectedFacilitadorId("");
    setAiSynthesizedDinamicaId(null);
    setAiSynthesizedTitle(null);
    setAiSynthesizedObjective(null);
    setAiSynthesizedTimeline(null);
    setAiSynthesizedMateriales([]);
    setProposalImages([]);
    setDocumentLayout(normalizeDocumentLayout(null));
    setProposalSpecificObjectives([]);
    setProposalImpact("");
    setProposalLegalReference(null);
    setProposalRequirements(null);
    setCustomMethodologicalNotes("");
    setGenerationOptions({ approach: "operativo", instructions: "" });
    setGenerationFeedback(null);
    setSha256FirewallHash("");
    setAgentTraceLogs([]);
    setPreviewTab("SALIDA_1A_SIN_PRECIOS");
  };

  const handleLoadSavedQuoteIntoTriPanel = (cot: CotizacionGuardadaRecord) => {
    setClientSession(value => value + 1);
    setDocumentLayout(normalizeDocumentLayout({ ...(cot.propuesta_tecnica_payload as any)?.document_layout, commercial: (cot.propuesta_economica_payload as any)?.document_layout_commercial || (cot.propuesta_tecnica_payload as any)?.document_layout?.commercial }));
    const requested = cot.propuesta_tecnica_payload.cantidades_ludica;
    setRequestedQuoteRows(readRequestedQuoteRows(requested));
    setQuoteBudget(canSeeEconomics(currentRole, cot.linea_operativa)
      ? budgetFromRequestedRows(requested, cot.propuesta_economica_payload?.matriz_presupuesto) : null);
    setProposalImages(cot.document_images ?? []);
    setConsecutivoActual(cot.codigo_consecutivo);
    setCanal(cot.canal);
    setNombreArl(cot.nombre_arl || (cot.canal === "ARL_SURA" ? "ARL" : ""));
    setEmpresaNombre(cot.empresa_nombre);
    setEmpresaNit(cot.empresa_nit);
    setContactoEmail(cot.contacto_email);
    setGestorSuraEmail(cot.gestor_sura_email ?? "");
    setTipoActividad(
      cot.linea_operativa === "TECNICA_HIGIENE"
        ? "NO_LUDICA"
        : cot.linea_operativa === "MIXTA"
          ? "MIXTA"
          : "LUDICA",
    );
    setTematicaSst(cot.tematica);
    setEspacio(cot.espacio);
    setAforoPersonas(cot.aforo);
    setDuracionHoras(quotationDurationHours(cot.duracion_horas, cot.propuesta_tecnica_payload) ?? cot.duracion_horas);
    const place = normalizeMapLocation(cot.activity_location || (cot.propuesta_tecnica_payload as any)?.ubicacion_actividad);
    setActivityLocation(place);
    setMunicipioZona(place?.municipality || cot.municipio_destino);
    setSelectedFacilitadorId(cot.facilitador_id);
    setCotizacionEstado(cot.estado);
    setSha256FirewallHash(cot.hash_integridad_firewall);

    const rawTec = cot.propuesta_tecnica_payload as Record<string, any>;
    const loadedTitle =
      rawTec?.ficha_metodologica?.titulo_intervencion ?? rawTec?.titulo ?? null;
    const loadedObj =
      rawTec?.ficha_metodologica?.objetivo_general_pedagogico ??
      rawTec?.objetivo ??
      null;
    const loadedMet =
      rawTec?.ficha_metodologica?.metodologia_vivencial_detalle ??
      rawTec?.metodologia ??
      null;
    const loadedCron = rawTec?.cronograma_minutos ?? rawTec?.cronograma ?? null;

    setAiSynthesizedTitle(loadedTitle);
    setAiSynthesizedObjective(loadedObj);
    setAgentTraceLogs([]);
    setCostoTransporteCustom(null);
    setRequiereInsumos(
      Boolean(
        cot.subtotal_insumos > 0 ||
          (rawTec?.logistica_sin_compras_manuales?.insumos_incluidos_sin_valor?.length ?? 0) > 0,
      ),
    );
    setAiSynthesizedMateriales(
      Array.isArray(rawTec?.materiales_sugeridos_ia) ? rawTec.materiales_sugeridos_ia : [],
    );
    setProposalSpecificObjectives(rawTec?.ficha_metodologica?.objetivos_especificos ?? []);
    setProposalImpact(rawTec?.ficha_metodologica?.impacto_esperado_indicadores ?? "");
    setProposalLegalReference(rawTec?.ficha_metodologica?.marco_normativo_sst ?? rawTec?.ficha_metodologica?.marco_normativo_obligatorio ?? null);
    setProposalRequirements(rawTec?.ficha_metodologica?.requerimientos_empresa ?? rawTec?.requerimientos_empresa ?? rawTec?.logistica_sin_compras_manuales?.requerimientos_locativos_empresa_usuaria ?? []);
    setAiSynthesizedDinamicaId(rawTec?.dinamica_origen_id ?? null);
    setGenerationOptions(rawTec?.solicitud_generacion ?? { approach: "operativo", instructions: "" });
    setCustomMethodologicalNotes(loadedMet ?? "");
    if (Array.isArray(loadedCron) && loadedCron.length > 0) {
      setAiSynthesizedTimeline(loadedCron);
    } else {
      setAiSynthesizedTimeline(null);
    }

    if (cot.requiere_equipos_tech !== undefined) {
      setRequiereEquiposTech(Boolean(cot.requiere_equipos_tech));
      if (cot.tipo_equipo_tech) setTipoEquipoTech(cot.tipo_equipo_tech);
      if (cot.cantidad_equipos_tech) setCantidadEquiposTech(cot.cantidad_equipos_tech);
    } else {
      setRequiereEquiposTech(false);
    }

    setActiveModule("COTIZADOR_TRI_PANEL");
    setOperationBanner({
      tone: cot.requires_financial_review ? "warning" : "safe",
      text: cot.requires_financial_review ? `Cotización ${cot.codigo_consecutivo} abierta. Operaciones debe revisar y guardar sus importes antes de enviarla.` : `Cotización ${cot.codigo_consecutivo} (${cot.empresa_nombre}) cargada en los 3 paneles de trabajo.`,
    });
  };

  interface GenerateQuoteOverrides {
    topic?: string;
    line?: TipoActividad;
    hours?: number;
    participants?: number;
    baseMethodology?: string;
    instructions?: string;
    legalReference?: string;
    requirements?: string[];
    serviceTitle?: string;
    dinamicaId?: string;
    requiereInsumos?: boolean;
    matchedService?: ServicioTecnicoHigiene;
  }

  const generationContext = useRef("");
  generationContext.current = JSON.stringify([consecutivoActual, empresaNombre, empresaNit, contactoEmail, gestorSuraEmail, canal,
    nombreArl, tipoActividad, tematicaSst, duracionHoras, aforoPersonas, espacio, municipioZona, activityLocation, quoteBudget, requestedQuoteRows, generationOptions,
    proposalDraft.title, proposalDraft.objective, proposalDraft.specificObjectives, proposalDraft.methodology,
    proposalDraft.expectedImpact, proposalDraft.legalReference, proposalDraft.requirements, proposalDraft.phases]);
  const handleGenerateQuote = async (
    options: ProposalGenerationOptions = generationOptions,
    overrides?: GenerateQuoteOverrides
  ) => {
    if (isRunningPipeline) return;
    setIsRunningPipeline(true);
    setGenerationFeedback({ state: "loading", message: "Preparando los datos de la propuesta…" });
    const onGenerationProgress = (message: string) => setGenerationFeedback({ state: "loading", message });
    const generationRequest = generationContext.current;
    const started = performance.now();
    try {
      requirePermission("generate");
      if (quoteArchived) throw new Error("La propuesta enviada está cerrada.");
      const previewOnly = !budgetConfirmed && !overrides;
      if (!budgetConfirmed && overrides) throw new Error("Confirma el presupuesto antes de emitir la cotización.");
      const useBudget = !overrides && budgetFlow && canSeeFinancials;
      const planningDraft = !overrides && budgetFlow;
      const effectiveLine = overrides?.line ?? tipoActividad;
      const effectiveTopic = (overrides?.topic ?? tematicaSst).trim();
      const effectiveHours = overrides?.hours ?? duracionHoras;
      const effectiveParticipants = overrides?.participants ?? aforoPersonas;
      const effectiveInstructions = overrides?.instructions ?? options.instructions ?? "";
      const effectiveSourceMode = options.sourceMode ?? "nuevo";
      const effectiveStrictness = planningDraft || previewOnly ? "strict_params" : options.strictness ?? "ai_flexible";
      const effectiveCurrentDraft =
        effectiveSourceMode === "mejorar_actual"
          ? {
              title: proposalDraft.title,
              objective: proposalDraft.objective,
              specificObjectives: proposalDraft.specificObjectives,
              methodology: proposalDraft.methodology,
              expectedImpact: proposalDraft.expectedImpact,
              legalReference: proposalDraft.legalReference,
              requirements: proposalDraft.requirements,
              phases: proposalDraft.phases,
            }
          : options.currentDraft;
      const effectiveOptions: ProposalGenerationOptions = {
        ...options,
        experienceIds: effectiveLine === "LUDICA" ? selectedExperiences(options.experienceIds).map(row => row.id) : undefined,
        instructions: effectiveInstructions,
        sourceMode: effectiveSourceMode,
        strictness: effectiveStrictness,
        currentDraft: effectiveCurrentDraft,
      };
      const effectiveCurrentLine: TipoLineaMisional = effectiveLine === "NO_LUDICA" ? "TECNICA_HIGIENE" : effectiveLine === "LUDICA" ? "LUDICA_VIVENCIAL" : "MIXTA";
      const baseFromCatalog = effectiveSourceMode === "catalogo_existente" && effectiveOptions.baseDinamicaId
        ? bancoRag.find((row) => row.id === effectiveOptions.baseDinamicaId && (effectiveCurrentLine === "MIXTA" || row.linea === effectiveCurrentLine))
        : undefined;
      const effectiveBaseMethodology = overrides?.baseMethodology ?? experienceBrief(baseFromCatalog??matchedDinamica);
      const effectiveLegalRef = overrides?.legalReference ?? baseFromCatalog?.normativa_sst_referencia ?? matchedDinamica.normativa_sst_referencia;
      const effectiveDinamicaId = overrides?.dinamicaId ?? baseFromCatalog?.id ?? matchedDinamica.id;
      const effectiveRequiereInsumos = overrides?.requiereInsumos ?? (overrides?.matchedService ? Boolean(overrides.matchedService.requiereEquiposOnac) : requiereInsumos);

      requireLine(effectiveCurrentLine);
      assertQuoteFields({
        company: empresaNombre,
        nit: empresaNit,
        email: contactoEmail,
        managerEmail: canal === "ARL_SURA" ? gestorSuraEmail : "",
        location: municipioZona,
        participants: effectiveParticipants,
        hours: effectiveHours,
        instructions: effectiveOptions.instructions,
      });
      if (costoTransporteCustom !== null && (!Number.isFinite(costoTransporteCustom) || costoTransporteCustom < 0)) throw new Error("El importe de transporte debe ser un número igual o mayor que cero.");
      if (!(effectiveHours > 0) || !(effectiveParticipants > 0)) throw new Error("Indica una duración y un número de participantes mayores que cero.");
      if (!effectiveTopic && !effectiveOptions.instructions?.trim()) throw new Error("Escribe una temática o instrucciones para la propuesta.");
      const rate = canal === "ARL_SURA"
        ? (overrides?.matchedService?.tarifaHoraSura ?? matchedDinamica.tarifa_hora_sura)
        : (overrides?.matchedService?.tarifaHoraParticular ?? matchedDinamica.tarifa_hora_particular);
      const canCompileQuote = Boolean(empresaNombre.trim() && empresaNit.trim() && municipioZona.trim() && hasCoordinates(activityLocation) && effectiveDinamicaId && selectedFacilitador.id && selectedFacilitador.verificado_por_operaciones && !selectedFacilitador.bloqueado_para_servicio && typeof rate === "number" && Number.isFinite(rate) && rate > 0);
      if (planningDraft || !canCompileQuote) {
        const draft = await generateMethodologicalDraft({
          company: empresaNombre.trim(),
          nit: empresaNit.trim(),
          location: municipioZona.trim(),
          topic: effectiveTopic,
          participants: effectiveParticipants,
          minutes: Math.round(effectiveHours * 60),
          space: espacio,
          line: effectiveLine,
          options: effectiveOptions,
          base: effectiveBaseMethodology,
          experience: useBudget ? quoteBudget?.experience : undefined,
          resources: planningDraft ? serviceScope.resources : undefined,
          resourcesConfirmed: planningDraft && budgetConfirmed,
          teamMinutes: planningDraft ? serviceScope.teamMinutes : null,
        }, onGenerationProgress);
        if (generationContext.current !== generationRequest) throw new Error("Cambiaste datos o editaste la propuesta mientras Gemini respondía. Se conservaron tus cambios.");
        requirePermission("generate");
        const audit = scanPayloadForMonetaryLeakage({
          title: draft.titulo_intervencion,
          objective: draft.objetivo_general,
          methodology: draft.metodologia_vivencial,
          specific: draft.objetivos_especificos.join(" "),
          impact: draft.impacto_esperado,
          legal: draft.marco_normativo_sst ?? "",
          requirements: (draft.requerimientos_empresa ?? []).join(" "),
          phases: draft.fases_cronograma.map(row => `${row.fase} ${row.objetivo_momento} ${row.descripcion_vivencial}`).join(" "),
        });
        if (!audit.passed) throw new Error("La respuesta de Gemini contiene términos económicos en el documento metodológico. Ajusta las instrucciones y vuelve a generar.");
        const resolvedTopic =
          draft.tematica_sugerida?.trim() &&
          (!effectiveTopic || effectiveStrictness === "ai_flexible")
            ? sanitizeMonetaryLeakageFromText(draft.tematica_sugerida.trim())
            : effectiveTopic || draft.titulo_intervencion;
        const resolvedHours =
          effectiveStrictness === "ai_flexible" &&
          typeof draft.duracion_horas_sugerida === "number" &&
          Number.isFinite(draft.duracion_horas_sugerida) &&
          draft.duracion_horas_sugerida > 0
            ? draft.duracion_horas_sugerida
            : effectiveHours;
        const resolvedParticipants =
          effectiveStrictness === "ai_flexible" &&
          typeof draft.aforo_sugerido === "number" &&
          Number.isInteger(draft.aforo_sugerido) &&
          draft.aforo_sugerido > 0
            ? draft.aforo_sugerido
            : effectiveParticipants;
        const resolvedSpace =
          effectiveStrictness === "ai_flexible" && draft.espacio_sugerido
            ? draft.espacio_sugerido
            : espacio;
        const resolvedLine =
          effectiveStrictness === "ai_flexible" &&
          draft.linea_sugerida &&
          canUseLine(normalizeRole(currentRole) ?? "ludica_vivencial", draft.linea_sugerida)
            ? draft.linea_sugerida
            : effectiveLine;
        const resolvedLineMisional: TipoLineaMisional =
          resolvedLine === "NO_LUDICA"
            ? "TECNICA_HIGIENE"
            : resolvedLine === "LUDICA"
              ? "LUDICA_VIVENCIAL"
              : "MIXTA";
        const resolvedLegal = draft.marco_normativo_sst?.trim() || effectiveLegalRef;
        const resolvedReqs =
          Array.isArray(draft.requerimientos_empresa) && draft.requerimientos_empresa.length > 0
            ? draft.requerimientos_empresa
            : proposalRequirements;
        if (previewOnly) {
          // Keep the editable workspace separate from the official financial snapshot.
          assertAccount();
          setPreviewTab("SALIDA_1A_SIN_PRECIOS");
          setTematicaSst(resolvedTopic);
          setAforoPersonas(resolvedParticipants);
          handleUpdateProposal({
            title: draft.titulo_intervencion, objective: draft.objetivo_general,
            methodology: draft.metodologia_vivencial, specificObjectives: draft.objetivos_especificos,
            expectedImpact: draft.impacto_esperado, legalReference: resolvedLegal ?? "",
            requirements: resolvedReqs ?? [], phases: draft.fases_cronograma,
          });
          setAgentTraceLogs([]);
          setGenerationOptions({...options,currentDraft:undefined,sourceMode:"mejorar_actual"});
          setGenerationFeedback({state:"success",message:"Borrador listo. Puedes editar el documento y completar el presupuesto después."});
          return;
        }
        const arlPrefix = nombreArl ? nombreArl.replace(/^ARL[\s_]*/i, "").replace(/[^a-zA-Z0-9]/g, "").slice(0, 4).toUpperCase() || "ARL" : "ARL";
        const draftCode = consecutivoActual.trim() || `COT-${canal === "ARL_SURA" ? arlPrefix : "PART"}-${Date.now().toString().slice(-6)}`;
        const existingDraft = cotizacionesGuardadas.find(row => row.codigo_consecutivo === draftCode);
        let borradorMetodologico: CotizacionGuardadaRecord = {
          id: existingDraft?.id || (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function" ? crypto.randomUUID() : `55555555-5555-4555-8555-${Math.floor(Math.random() * 0xffffffffffff).toString(16).padStart(12, "0")}`),
          actualizado_en: existingDraft?.actualizado_en,
          codigo_consecutivo: draftCode,
          empresa_nombre: empresaNombre,
          empresa_nit: empresaNit,
          contacto_email: contactoEmail,
          gestor_sura_email: gestorSuraEmail,
          nombre_arl: canal === "ARL_SURA" ? (nombreArl || "ARL") : undefined,
          canal,
          linea_operativa: resolvedLineMisional,
          tematica: resolvedTopic,
          espacio: resolvedSpace,
          aforo: resolvedParticipants,
          duracion_horas: resolvedHours,
          municipio_destino: municipioZona,
          activity_location: activityLocation,
          facilitador_id: planningDraft ? "" : selectedFacilitador.id,
          facilitador_nombre: planningDraft ? "" : selectedFacilitador.nombre_completo,
          document_images: proposalImages,
          requires_financial_review: true,
          propuesta_tecnica_payload: {
            ...(planningDraft ? { flujo_presupuesto: true } : {}),
            ...(Array.isArray(existingDraft?.propuesta_tecnica_payload.cantidades_ludica)
              ? { cantidades_ludica: existingDraft.propuesta_tecnica_payload.cantidades_ludica } : {}),
            document_layout: { ...documentLayout, commercial: { ...documentLayout.commercial, publicScope: undefined, customTexts: [] } },
            ubicacion_actividad: activityLocation,
            dinamica_origen_id: effectiveDinamicaId,
            solicitud_generacion: effectiveOptions,
            version_esquema: "4.5-SURA-FIREWALL-SAFE",
            sello_seguridad: "FIREWALL ACTIVO - DOCUMENTO SIN PRECIOS",
            linea_misional: resolvedLineMisional,
            empresa_usuaria: {
              razon_social: empresaNombre,
              nit: empresaNit,
              municipio_ejecucion: municipioZona,
              espacio_intervenido: resolvedSpace,
              aforo_estimado: resolvedParticipants,
              duracion_total_horas: resolvedHours,
            },
            ficha_metodologica: {
              titulo_intervencion: draft.titulo_intervencion,
              tematica_sst: resolvedTopic,
              marco_normativo_sst: resolvedLegal,
              objetivo_general_pedagogico: draft.objetivo_general,
              objetivos_especificos: draft.objetivos_especificos,
              metodologia_vivencial_detalle: draft.metodologia_vivencial,
              impacto_esperado_indicadores: draft.impacto_esperado,
            },
            cronograma_minutos: draft.fases_cronograma,
            titulo: draft.titulo_intervencion,
            objetivo: draft.objetivo_general,
            metodologia: draft.metodologia_vivencial,
            cronograma: draft.fases_cronograma,
          },
          propuesta_economica_payload: {
            document_layout_commercial: documentLayout.commercial,
            version_esquema: "4.5-FINANCIAL-CORE",
            canal_comercial: canal,
            moneda: "COP",
            ...(useBudget && quoteBudget ? { matriz_generada: budgetGenerationKey(quoteBudget, buildDocumentInput(), resolvedTopic, resolvedLineMisional) } : {}),
            ...(planningDraft && !useBudget ? {} : financialBreakdown),
          },
          subtotal_honorarios: financialBreakdown.subtotalHonorarios,
          subtotal_insumos: financialBreakdown.subtotalInsumos,
          costo_transporte: financialBreakdown.costoTransporte,
          iva_porcentaje: financialBreakdown.ivaPorcentaje,
          total_propuesta: financialBreakdown.totalPropuesta,
          firewall_precios_verificado: audit.passed,
          hash_integridad_firewall: sha256FirewallHash,
          estado: "BORRADOR_IA",
          creado_en: existingDraft?.creado_en || new Date().toISOString(),
        };
        setConsecutivoActual(draftCode);
        setCotizacionEstado("BORRADOR_IA");
        if (resolvedTopic !== tematicaSst) setTematicaSst(resolvedTopic);
        if (resolvedHours !== duracionHoras) setDuracionHoras(resolvedHours);
        if (resolvedParticipants !== aforoPersonas) setAforoPersonas(resolvedParticipants);
        if (resolvedSpace !== espacio) setEspacio(resolvedSpace);
        if (resolvedLine !== tipoActividad) setTipoActividad(resolvedLine);
        if (resolvedLegal) setProposalLegalReference(resolvedLegal);
        if (resolvedReqs) setProposalRequirements(resolvedReqs);
        setAiSynthesizedTitle(draft.titulo_intervencion);
        setAiSynthesizedObjective(draft.objetivo_general);
        setProposalSpecificObjectives(draft.objetivos_especificos);
        setProposalImpact(draft.impacto_esperado);
        setAiSynthesizedTimeline(draft.fases_cronograma);
        setCustomMethodologicalNotes(draft.metodologia_vivencial);
        setAiSynthesizedMateriales(draft.materiales_sugeridos || []);
        setAgentTraceLogs([{
          agentId: "AGENT_03_GEMINI_SYNTHESIS",
          agentName: "Gemini",
          status: "SUCCESS",
          durationMs: Math.round(performance.now() - started),
          summary: `Propuesta metodológica especializada para "${resolvedTopic}" generada con IA.`,
          telemetry: { model: draft.model }
        }]);
         if (useBudget && quoteBudget) {
           borradorMetodologico = composeQuotationSnapshot(borradorMetodologico, {
             ...proposalDraft, title: draft.titulo_intervencion, objective: draft.objetivo_general,
             methodology: draft.metodologia_vivencial, specificObjectives: draft.objetivos_especificos,
             expectedImpact: draft.impacto_esperado, legalReference: resolvedLegal ?? "",
             requirements: resolvedReqs ?? [], phases: draft.fases_cronograma,
           }, {
             input: { ...buildDocumentInput(), facilitador: EMPTY_FACILITADOR },
             role: currentRole, line: resolvedLineMisional, topic: resolvedTopic, supplies: quotedSupplies, budget: quoteBudget,
           });
         }
        const cloudResult = await SupabaseEnterpriseRepository.saveCurrentQuote(borradorMetodologico)
          .catch((error: unknown) => ({ savedInCloud: false, confirmedQuote: undefined, error }));
        if (!cloudResult.savedInCloud) {
          setOperationBanner({ tone: "warning", text: "error" in cloudResult && cloudResult.error instanceof Error
            ? cloudResult.error.message
            : "La propuesta se guardó en este navegador. Verifica la sincronización con Supabase antes de compartirla." });
        }
        borradorMetodologico = cloudResult.confirmedQuote ?? borradorMetodologico;
        setCotizacionesGuardadas((prev) => [borradorMetodologico, ...prev.filter(row => row.codigo_consecutivo !== draftCode)]);
        setGenerationFeedback({
          state: "success",
          message: `Propuesta ${draftCode} generada con éxito por ${draft.model} en ${Math.round((performance.now() - started) / 1000)} s para "${resolvedTopic}". Ya puedes revisarla o modificarla visualmente.`,
        });
        return;
      }
      const executedDinamicaIdsForCompany = cotizacionesGuardadas
        .filter((c) => (c.empresa_nit ?? "").trim() === empresaNit.trim())
        .map((c) => {
          const matched = bancoRag.find(
            (d) =>
              d.tematica_sst === c.tematica ||
              (c.propuesta_tecnica_payload?.titulo as string | undefined)?.includes(
                d.titulo,
              ),
          );
          return matched?.id ?? "";
        })
        .filter(Boolean);

      const synthesis = await runMultiAgentCognitivePipeline({
        canal,
        nombreArl: canal === "ARL_SURA" ? (nombreArl || "ARL") : "Particular",
        consecutivoExistente: consecutivoActual,
        empresaNombre,
        empresaNit,
        tipoActividad: effectiveLine,
        tematicaSst: effectiveTopic,
        aforoPersonas: effectiveParticipants,
        espacio,
        municipioZona,
        duracionHoras: effectiveHours,
        requiereInsumos: effectiveRequiereInsumos,
        bancoRag,
        zonasTransporte,
        catalogoInsumos,
        trainingDiffs,
        executedDinamicaIdsForCompany,
        generationOptions: effectiveOptions,
        costoTransporteCustom,
        requireLiveAi: true,
        onGenerationProgress,
      });

      requirePermission("generate");
      if (!synthesis.firewallAudit.passed) throw new Error("La propuesta generada requiere corregir el contenido comercial antes de continuar.");

      const resolvedTopic =
        synthesis.aiSuggestedTopic?.trim() &&
        (!effectiveTopic || effectiveStrictness === "ai_flexible")
          ? synthesis.aiSuggestedTopic.trim()
          : effectiveTopic || synthesis.aiGeneratedTitle;
      const resolvedHours =
        effectiveStrictness === "ai_flexible" && synthesis.aiSuggestedHours
          ? synthesis.aiSuggestedHours
          : effectiveHours;
      const resolvedParticipants =
        effectiveStrictness === "ai_flexible" && synthesis.aiSuggestedParticipants
          ? synthesis.aiSuggestedParticipants
          : effectiveParticipants;
      const resolvedSpace =
        effectiveStrictness === "ai_flexible" && synthesis.aiSuggestedSpace
          ? synthesis.aiSuggestedSpace
          : espacio;
      const resolvedLine =
        effectiveStrictness === "ai_flexible" &&
        synthesis.aiSuggestedLine &&
        canUseLine(normalizeRole(currentRole) ?? "ludica_vivencial", synthesis.aiSuggestedLine)
          ? synthesis.aiSuggestedLine
          : effectiveLine;
      const resolvedLegal = synthesis.aiSuggestedLegalRef || effectiveLegalRef || null;
      const resolvedReqs = synthesis.aiSuggestedRequirements || overrides?.requirements || null;

      setConsecutivoActual(synthesis.consecutivo);
      setSha256FirewallHash(synthesis.firewallAudit.sha256Signature);
      setAiSynthesizedDinamicaId(synthesis.matchedDinamica.id);
      if (resolvedTopic !== tematicaSst) setTematicaSst(resolvedTopic);
      if (resolvedHours !== duracionHoras) setDuracionHoras(resolvedHours);
      if (resolvedParticipants !== aforoPersonas) setAforoPersonas(resolvedParticipants);
      if (resolvedSpace !== espacio) setEspacio(resolvedSpace);
      if (resolvedLine !== tipoActividad) setTipoActividad(resolvedLine);
      setAiSynthesizedTitle(synthesis.aiGeneratedTitle);
      setAiSynthesizedObjective(synthesis.aiGeneratedObjective);
      setProposalSpecificObjectives(synthesis.aiSpecificObjectives);
      setProposalImpact(synthesis.aiExpectedImpact);
      setProposalLegalReference(resolvedLegal);
      setProposalRequirements(resolvedReqs);
      setAiSynthesizedTimeline(synthesis.cronogramaMinutos);
      setCustomMethodologicalNotes(synthesis.aiMethodologyNarrative);
      setAiSynthesizedMateriales(synthesis.materialesSugeridosIA || []);
      setAgentTraceLogs(synthesis.agentTraceLogs);
      setCotizacionEstado("BORRADOR_IA");

      const existingSavedQuote = cotizacionesGuardadas.find(
        (row) => row.codigo_consecutivo === synthesis.consecutivo,
      );
      const randomHex = Math.floor(Math.random() * 0xffffffffffff)
        .toString(16)
        .padStart(12, "0");
      const nuevaCotizacionRecord: CotizacionGuardadaRecord = {
        id:
          existingSavedQuote?.id ||
          (typeof crypto !== "undefined" &&
          typeof crypto.randomUUID === "function"
            ? crypto.randomUUID()
            : `55555555-5555-4555-8555-${randomHex}`),
        codigo_consecutivo: synthesis.consecutivo,
        empresa_nombre: empresaNombre,
        empresa_nit: empresaNit,
        contacto_email: contactoEmail,
        gestor_sura_email: gestorSuraEmail,
        nombre_arl: canal === "ARL_SURA" ? (nombreArl || "ARL") : undefined,
        canal,
        linea_operativa: synthesis.lineaMisional,
        tematica: resolvedTopic,
        espacio: resolvedSpace,
        aforo: resolvedParticipants,
        duracion_horas: resolvedHours,
        municipio_destino: municipioZona,
        activity_location: activityLocation,
        facilitador_id: selectedFacilitador.id,
        facilitador_nombre: selectedFacilitador.nombre_completo,
        document_images: proposalImages,
        propuesta_tecnica_payload: {
          document_layout: { ...documentLayout, commercial: { ...documentLayout.commercial, publicScope: undefined, customTexts: [] } },
          ubicacion_actividad: activityLocation,
          dinamica_origen_id: synthesis.matchedDinamica.id,
          solicitud_generacion: effectiveOptions,
          version_esquema: "4.5-SURA-FIREWALL-SAFE",
          sello_seguridad: "FIREWALL ACTIVO - DOCUMENTO SIN PRECIOS",
          linea_misional: synthesis.lineaMisional,
          responsable_operativo: synthesis.responsableOperativo,
          empresa_usuaria: {
            razon_social: empresaNombre,
            nit: empresaNit,
            municipio_ejecucion: municipioZona,
            espacio_intervenido: resolvedSpace,
            aforo_estimado: resolvedParticipants,
            duracion_total_horas: resolvedHours,
          },
          ficha_metodologica: {
            titulo_intervencion: synthesis.aiGeneratedTitle,
            tematica_sst: resolvedTopic,
            marco_normativo_sst:
              resolvedLegal || synthesis.matchedDinamica.normativa_sst_referencia,
            objetivo_general_pedagogico: synthesis.aiGeneratedObjective,
            objetivos_especificos: synthesis.aiSpecificObjectives,
            metodologia_vivencial_detalle: synthesis.aiMethodologyNarrative,
            impacto_esperado_indicadores: synthesis.aiExpectedImpact,
          },
          cronograma_minutos: synthesis.cronogramaMinutos,
          logistica_sin_compras_manuales: {
            directriz_operativa:
              "CERO COMPRAS EN TIENDA - KIT DESPACHADO A DOMICILIO POR PROVEEDOR HOMOLOGADO",
            insumos_incluidos_sin_valor: synthesis.insumosDomicilio.map((ins) => ({
              sku: ins.sku,
              nombre_insumo: ins.nombre_insumo,
              cantidad: ins.cantidad,
              unidad_medida: ins.unidad_medida,
              modalidad_logistica: "DESPACHO_DOMICILIO_PROVEEDOR_HOMOLOGADO",
            })),
            requerimientos_locativos_empresa_usuaria:
              synthesis.matchedDinamica.requerimientos_empresa,
          },
          galeria_referencia_storage:
            synthesis.matchedDinamica.fotos_referencia_urls,
          entregables_auditoria_operaciones: [
            "Planilla de seguridad social verificada por Coordinación de Operaciones",
            "Registro de asistencia firmado",
            "Informe técnico-pedagógico con evidencia visual",
          ],
          titulo: synthesis.aiGeneratedTitle,
          objetivo: synthesis.aiGeneratedObjective,
          metodologia: synthesis.aiMethodologyNarrative,
          cronograma: synthesis.cronogramaMinutos,
        },
        propuesta_economica_payload: {
          document_layout_commercial: documentLayout.commercial,
          version_esquema: "4.5-FINANCIAL-CORE",
          canal_comercial: canal,
          regimen_tributario_aplicado:
            canal === "ARL_SURA"
              ? "CONVENIO_INTERMEDIACION_ARL_SURA_SIN_IVA_0_PCT"
              : "REGIMEN_COMUN_PARTICULAR_CON_IVA_19_PCT",
          moneda: "COP",
          desglose_honorarios: {
            linea: synthesis.lineaMisional,
            horas_cotizadas: effectiveHours,
            tarifa_hora_aplicada: synthesis.financials.tarifaHora,
            subtotal_honorarios: synthesis.financials.subtotalHonorarios,
          },
          desglose_insumos_domicilio: {
            proveedor_homologado:
              synthesis.insumosDomicilio[0]?.proveedor_principal ??
              "Por asignar",
            items_valorizados: synthesis.insumosDomicilio.map((i) => ({
              sku: i.sku,
              nombre_insumo: i.nombre_insumo,
              cantidad: i.cantidad,
              costo_unitario: i.costo_unitario,
              subtotal_item: i.subtotal,
            })),
            subtotal_insumos: synthesis.financials.subtotalInsumos,
          },
          desglose_transporte_parametrico: {
            codigo_zona: synthesis.zonaTransporte.codigo_zona,
            nombre_zona: synthesis.zonaTransporte.nombre_zona,
            municipio_destino: municipioZona,
            proveedor_transporte:
              synthesis.zonaTransporte.proveedor_transporte_nombre,
            tarifa_fija_base: synthesis.zonaTransporte.tarifa_base_transporte,
            peajes_y_viaticos:
              synthesis.zonaTransporte.peajes_estimados +
              synthesis.zonaTransporte.viaticos_alimentacion,
            costo_total_transporte: synthesis.financials.costoTransporte,
          },
          liquidacion_final: {
            subtotal_operativo: synthesis.financials.subtotalOperativo,
            margen_comercial_porcentaje: synthesis.financials.margenPorcentaje,
            valor_margen_comercial: synthesis.financials.valorMargen,
            base_gravable: synthesis.financials.baseGravable,
            iva_porcentaje: synthesis.financials.ivaPorcentaje,
            valor_iva: synthesis.financials.valorIva,
            total_neto_pagar: synthesis.financials.totalPropuesta,
          },
          ...synthesis.financials,
        },
        subtotal_honorarios: synthesis.financials.subtotalHonorarios,
        subtotal_insumos: synthesis.financials.subtotalInsumos,
        costo_transporte: synthesis.financials.costoTransporte,
        iva_porcentaje: synthesis.financials.ivaPorcentaje,
        total_propuesta: synthesis.financials.totalPropuesta,
        firewall_precios_verificado: synthesis.firewallAudit.passed,
        hash_integridad_firewall: synthesis.firewallAudit.sha256Signature,
        estado: "BORRADOR_IA",
        creado_en: new Date().toISOString(),
      };

      const nuevaOrdenLogistica: OrdenLogisticaRecord = {
        id:
          typeof crypto !== "undefined" &&
          typeof crypto.randomUUID === "function"
            ? crypto.randomUUID()
            : `66666666-6666-4666-8666-${randomHex}`,
        codigo_orden: `ORD-DOM-${synthesis.consecutivo.slice(-6)}`,
        cotizacion_codigo: synthesis.consecutivo,
        empresa_destino: empresaNombre,
        municipio_destino: municipioZona,
        proveedor_insumos:
          synthesis.insumosDomicilio[0]?.proveedor_principal ??
          "Por asignar",
        items_solicitados: synthesis.insumosDomicilio.map((i) => ({
          sku: i.sku,
          nombre: i.nombre_insumo,
          cantidad: i.cantidad,
          subtotal: i.subtotal,
        })),
        costo_total_insumos: synthesis.financials.subtotalInsumos,
        proveedor_transporte:
          synthesis.zonaTransporte.proveedor_transporte_nombre,
        costo_transporte_pactado: synthesis.financials.costoTransporte,
        estado_logistica: "DESPACHO_DOMICILIO_PROGRAMADO",
        creado_en: new Date().toISOString(),
      };

      const persistence = await SupabaseEnterpriseRepository.saveDualQuoteAndLogisticsOrder(
        nuevaCotizacionRecord,
        nuevaOrdenLogistica,
      );

      setCotizacionesGuardadas((prev) => [nuevaCotizacionRecord, ...prev]);
      setOrdenesLogistica((prev) => [nuevaOrdenLogistica, ...prev]);

      setGenerationFeedback({ state: "success", message: persistence.savedInCloud ? "Propuesta generada y guardada en Supabase. Revisa el documento antes de continuar." : "Propuesta generada y guardada en este navegador. Hay datos pendientes de sincronizar con Supabase; puedes revisarla y editarla." });
      setOperationBanner({
        tone: "safe",
        text: persistence.savedInCloud ? `Propuesta ${synthesis.consecutivo} y orden ${nuevaOrdenLogistica.codigo_orden} guardadas en Supabase.` : `Propuesta ${synthesis.consecutivo} conservada en este navegador. La sincronización de la propuesta y su logística no está confirmada.`,
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : "No fue posible generar la propuesta. Intenta nuevamente.";
      if (error instanceof IncompleteProposalError) {
        setGenerationFeedback({ state: "error", reason: "incomplete", message, editorTarget: error.editorTarget });
      } else if (error instanceof GeminiRequestError && (error.reason === "connection" || error.reason === "quota")) {
        setGenerationFeedback({ state: "error", reason: error.reason, message });
      } else {
        setGenerationFeedback({ state: "error", message });
      }
      setOperationBanner({ tone: "danger", text: message });
    } finally {
      setIsRunningPipeline(false);
    }
  };

  const buildDocumentInput = (orientation: "portrait" | "landscape" = documentLayout.orientation) => {
    return {
        consecutivo: consecutivoActual,
        canal,
        nombreArl: canal === "ARL_SURA" ? (nombreArl || "ARL") : "Particular",
        empresaNombre,
        empresaNit,
        contactoEmail,
        gestorSuraEmail,
        municipioDestino: municipioZona,
        activityLocation,
        aforo: aforoPersonas,
        duracionHoras,
        espacio,
        dinamica: matchedDinamica,
        cronogramaEscalado: scaledTimeline,
        notasMetodologicas: customMethodologicalNotes,
        objetivosEspecificos: proposalSpecificObjectives,
        impactoEsperado: proposalImpact,
        insumosIncluidos: quotedSupplies,
        zonaTransporte: matchedZonaTransporte,
        quoteFromBudget: budgetFlow,
        equipoPrevisto: serviceScope.team,
        facilitador: budgetFlow ? EMPTY_FACILITADOR : selectedFacilitador,
        sha256Hash: sha256FirewallHash,
        liquidacion: financialBreakdown,
        orientation,
        images: proposalImages,
        layout: documentLayout,
      };
  };

  // Descarga o Apertura de Archivo Binario `.pdf` Real (`application/pdf`)
  const handleBinaryPdfAction = async (
    tipoSalida: "1A" | "1B",
    mode: "DOWNLOAD" | "OPEN" | "OPEN_TAB",
    orientation: "portrait" | "landscape" = "portrait",
  ) => {
    let archiveTab: Window | null = null;
    try {
      requirePermission("generate");
      requireLine(currentLine);
      if (tipoSalida === "1B" && !canSeeFinancials) throw new Error("Tu perfil no permite descargar la propuesta económica.");
      const manualArchive=lockedBudget && canSeeFinancials && (await getSupabaseClient()?.rpc("quotation_acceptance_history",{p_code:consecutivoActual}))?.data?.manual;
      if (lockedBudget && !manualArchive) {
        if (mode !== "DOWNLOAD") {
          archiveTab = window.open("about:blank", "_blank");
          if (!archiveTab) throw new Error("El navegador bloqueó la apertura del PDF archivado.");
          archiveTab.opener = null;
        }
        const url = await SupabaseEnterpriseRepository.openDispatchedBudgetPdf(consecutivoActual, tipoSalida, mode === "DOWNLOAD");
        if (archiveTab) archiveTab.location.replace(url);
        else {
          const link = document.createElement("a");
          link.href = url;
          link.referrerPolicy = "no-referrer";
          link.click();
        }
        return;
      }
      if (!quoteArchived && !budgetConfirmed) throw new Error("Confirma el presupuesto antes de exportar la cotización.");
      if (!hasCoordinates(activityLocation)) throw new Error("Selecciona el lugar de la actividad en el mapa antes de emitir el documento.");
      if (!quoteArchived && (!storedActiveQuote || buildCurrentQuoteSnapshot(storedActiveQuote).requires_financial_review)) {
        throw new Error("Genera la propuesta con el presupuesto confirmado antes de exportar el PDF.");
      }
      const input = buildDocumentInput(orientation);
      const assertAccount = captureAccountGuard();
      if (mode !== "DOWNLOAD") {
        archiveTab = window.open("about:blank", "_blank");
        if (!archiveTab) throw new Error("El navegador bloqueó la apertura del PDF.");
        archiveTab.opener = null;
      }
      const { exportQuotationDocument } = await import("./services/documentExportService");
      assertAccount();
      const exported = exportQuotationDocument(input, tipoSalida, mode, archiveTab ?? undefined);

      setOperationBanner({
        tone: "safe",
        text: `Archivo binario multipágina PDF 1.7 (${exported.byteLength} bytes) compilado para Salida ${tipoSalida}.`,
      });
    } catch (err) {
      archiveTab?.close();
      setOperationBanner({
        tone: "danger",
        text:
          err instanceof Error
            ? err.message
            : "No se pudo abrir el PDF",
      });
    }
  };

  const dispatchInProgress = useRef(false);
  const dispatchView = useRef({ code: consecutivoActual, module: activeModule });
  dispatchView.current = { code: consecutivoActual, module: activeModule };
  const [decisionCode,askDecision]=useState("");
  const finishQuote=async()=>{
    if(isRunningPipeline||dispatchInProgress.current||!workspaceReady)return;
    try{
      requirePermission("dispatch");requireLine(currentLine);
      if(quoteArchived){askDecision(consecutivoActual);return;}
      if(!budgetConfirmed || !firewallScan.passed)throw new Error("Confirma el presupuesto y revisa el documento sin precios.");
      if(!hasCoordinates(activityLocation))throw new Error("Selecciona el punto de la actividad en el mapa antes de finalizar.");
      const view=dispatchView.current;
      const quote=storedActiveQuote?.estado==="APROBADO_LIDER" ? buildCurrentQuoteSnapshot(storedActiveQuote)
        : composeBudgetedDraft(storedActiveQuote,proposalDraft,{
          experienceIds:generationOptions.experienceIds,input:buildDocumentInput(),role:currentRole,
          line:currentLine,topic:tematicaSst,supplies:quotedSupplies,budget:quoteBudget
        });
      if(quote.requires_financial_review)throw new Error("Revisa el presupuesto antes de finalizar.");
      setIsRunningPipeline(true);
      const saved=await SupabaseEnterpriseRepository.saveCurrentQuote(quote);
      assertAccount();
      if(!saved.savedInCloud)throw new Error("Conéctate a SIGGY para finalizar la cotización. El borrador sigue en el navegador.");
      const row=saved.confirmedQuote??quote;
      setCotizacionesGuardadas(rows=>[row,...rows.filter(q=>q.codigo_consecutivo!==row.codigo_consecutivo)]);
      if(view.module===dispatchView.current.module && view.code===dispatchView.current.code){
        setConsecutivoActual(row.codigo_consecutivo);
        askDecision(row.codigo_consecutivo);
      }
    }catch(error){setOperationBanner({tone:"danger",text:error instanceof Error?error.message:"No se pudo finalizar la cotización."});}
    finally{setIsRunningPipeline(false);}
  };
  const finishDecision=async(approved:boolean,id:string)=>{
    const code=decisionCode;
    askDecision("");
    window.dispatchEvent(new Event("siggy:quote-decision"));
    if(!approved){
      setOperationBanner({tone:"warning",text:code+" · No aprobada. Se conserva la cotización sin crear una solicitud."});
      return;
    }
    window.dispatchEvent(new Event("siggy_backlog_updated"));
    try{
      const row=await SupabaseEnterpriseRepository.recoverDispatchedBudgetQuote(code);
      assertAccount();
      if(!row||row.id!==id)throw new Error();
      setCotizacionesGuardadas(rows=>[row,...rows.filter(q=>q.codigo_consecutivo!==code)]);
      if(dispatchView.current.code!==code)return;
      handleLoadSavedQuoteIntoTriPanel(row);
      setOperationBanner({tone:"safe",text:code+" · Aprobada. Presupuesto disponible en "+(row.linea_operativa==="LUDICA_VIVENCIAL"?"Lúdica.":"Técnica.")});
      openQuoteOperations(row);
    }catch{setOperationBanner({tone:"warning",text:code+" · Aprobación registrada. Actualiza para consultar la versión cerrada."});}
  };

  const handleDispatchDualQuote = async () => {
    if (dispatchInProgress.current) return;
    dispatchInProgress.current = true;
    const code = consecutivoActual;
    const view = dispatchView.current;
    const recover = async (showNotice = true) => {
      if (!budgetFlow || !code) return false;
      assertAccount();
      const recovered = await SupabaseEnterpriseRepository.recoverDispatchedBudgetQuote(code);
      if (!recovered) return false;
      assertAccount();
      setCotizacionesGuardadas(previous => [recovered, ...previous.filter(row => row.codigo_consecutivo !== code)]);
      if (dispatchView.current.code === view.code && dispatchView.current.module === view.module) {
        handleLoadSavedQuoteIntoTriPanel(recovered);
        if (showNotice) setOperationBanner({ tone: "safe", text: "El servidor ya había confirmado el despacho de esta versión. Consulta su aceptación en el historial." });
      }
      return true;
    };
    try {
    requirePermission("dispatch");
    if (await recover()) { if(budgetFlow && dispatchView.current.code===code)askDecision(code);return; }
    assertQuoteFields({ email: contactoEmail, managerEmail: canal === "ARL_SURA" ? gestorSuraEmail : "" }, true, canal === "ARL_SURA");
    if (!firewallScan.passed) {
      setOperationBanner({
        tone: "danger",
        text: "DESPACHO BLOQUEADO: Violación de Firewall Comercial en Salida 1A.",
      });
      return;
    }
    if (!budgetFlow && selectedFacilitador.bloqueado_para_servicio) {
      setOperationBanner({
        tone: "danger",
        text: "Para continuar con el despacho, Operaciones debe verificar la planilla de seguridad social del facilitador.",
      });
      return;
    }

    const currentQuote = cotizacionesGuardadas.find(row => row.codigo_consecutivo === consecutivoActual);
    if (!currentQuote) throw new Error("Guarda la propuesta antes de enviarla.");
     if (isRunningPipeline) throw new Error("Espera a que termine de generarse la propuesta.");
    if (lockedBudget) throw new Error("Esta cotización ya fue despachada.");
     const snapshot = buildCurrentQuoteSnapshot(currentQuote);
    if (budgetFlow && !budgetConfirmed) throw new Error("Completa y confirma la matriz antes del despacho.");
     if (snapshot.requires_financial_review) throw new Error("Completa la revisión económica antes de enviar la cotización.");
     const saved = await SupabaseEnterpriseRepository.saveCurrentQuote(snapshot);
     if (!saved.savedInCloud) throw new Error("La cotización debe estar guardada en Supabase para enviarla.");
     const confirmed = saved.confirmedQuote;
     if (confirmed) setCotizacionesGuardadas(rows => rows.map(row =>
       row.codigo_consecutivo === snapshot.codigo_consecutivo ? confirmed : row));
    const res =
      await SupabaseEnterpriseRepository.dispatchDualQuoteViaEdgeFunction({
        consecutivo: consecutivoActual,
        canal,
        nombreArl: canal === "ARL_SURA" ? (nombreArl || "ARL") : undefined,
        empresaNombre,
        contactoEmail,
        gestorSuraEmail,
        despachadoPor: currentRole,
        submittedQuote: saved.confirmedQuote ?? snapshot,
      });

    setBandejaOperaciones(res.bandejaActualizada);
    const reconciled = await recover(false).catch(() => false);
    assertAccount();
    if (!reconciled) {
      const dispatched = res.cotizacionesActualizadas.find(row => row.codigo_consecutivo === code);
      if (dispatched) setCotizacionesGuardadas(previous => [dispatched, ...previous.filter(row => row.codigo_consecutivo !== code)]);
      if (dispatchView.current.code === view.code && dispatchView.current.module === view.module && dispatched && budgetFlow) {
        handleLoadSavedQuoteIntoTriPanel(dispatched);
      } else if (dispatchView.current.code === code) setCotizacionEstado("DESPACHADO");
    }


    if(budgetFlow && view.module===dispatchView.current.module && dispatchView.current.code===code)askDecision(code);
    if (canal === "ARL_SURA") {
      setOperationBanner({
        tone: "safe",
        text: `Proveedor confirmó el envío de la propuesta metodológica a ${contactoEmail} y de la propuesta económica al gestor (${nombreArl || "ARL"}: ${gestorSuraEmail}). La aprobación del cliente sigue pendiente.`,
      });
    } else {
      setOperationBanner({
        tone: "safe",
        text: `Proveedor confirmó el envío de la propuesta a ${contactoEmail}. La aprobación del cliente sigue pendiente.`,
      });
    }
    } catch (error) {
      if (!await recover().catch(() => false)) {
        setOperationBanner({ tone: "danger", text: error instanceof Error ? error.message : "La operación no se pudo completar." });
      }
    } finally { dispatchInProgress.current = false; }
  };

  const handleApproveAndSaveToBacklog = async () => {
    try {
      requirePermission("approve");
      requireLine(currentLine);
       if (budgetFlow) throw new Error("La propuesta requiere aceptación del cliente antes de pasar a ejecución.");
      if (!hasCoordinates(activityLocation)) throw new Error("Selecciona el lugar de la actividad en el mapa antes de enviarla al calendario.");
      if (!empresaNombre.trim() || !municipioZona.trim() || !proposalDraft.title.trim()) throw new Error("Guarda una propuesta con empresa, actividad y ubicación antes de enviarla a la agenda.");
      const arlPrefix = nombreArl ? nombreArl.replace(/^ARL[\s_]*/i, "").replace(/[^a-zA-Z0-9]/g, "").slice(0, 4).toUpperCase() || "ARL" : "ARL";
      const activeCode = consecutivoActual.trim() || `COT-${canal === "ARL_SURA" ? arlPrefix : "PART"}-${Date.now().toString().slice(-6)}`;
      if (activeCode !== consecutivoActual) setConsecutivoActual(activeCode);
      const stored = cotizacionesGuardadas.find(row => row.codigo_consecutivo === activeCode) ?? {
        id: typeof crypto !== "undefined" && typeof crypto.randomUUID === "function" ? crypto.randomUUID() : `55555555-5555-4555-8555-${Math.floor(Math.random() * 0xffffffffffff).toString(16).padStart(12, "0")}`,
        codigo_consecutivo: activeCode,
        empresa_nombre: empresaNombre,
        empresa_nit: empresaNit,
        contacto_email: contactoEmail,
        gestor_sura_email: gestorSuraEmail,
        nombre_arl: canal === "ARL_SURA" ? (nombreArl || "ARL") : undefined,
        canal,
        linea_operativa: currentLine,
        tematica: tematicaSst,
        espacio,
        aforo: aforoPersonas,
        duracion_horas: duracionHoras,
        municipio_destino: municipioZona,
        activity_location: activityLocation,
        facilitador_id: selectedFacilitador.id,
        facilitador_nombre: selectedFacilitador.nombre_completo,
        document_images: proposalImages,
        requires_financial_review: !canSeeFinancials || !(financialBreakdown.totalPropuesta > 0),
        propuesta_tecnica_payload: {},
        propuesta_economica_payload: {},
        subtotal_honorarios: financialBreakdown.subtotalHonorarios,
        subtotal_insumos: financialBreakdown.subtotalInsumos,
        costo_transporte: financialBreakdown.costoTransporte,
        iva_porcentaje: financialBreakdown.ivaPorcentaje,
        total_propuesta: financialBreakdown.totalPropuesta,
        firewall_precios_verificado: firewallScan.passed,
        hash_integridad_firewall: sha256FirewallHash,
        estado: "BORRADOR_IA" as const,
        requiere_equipos_tech: requiereEquiposTech,
        tipo_equipo_tech: tipoEquipoTech,
        cantidad_equipos_tech: cantidadEquiposTech,
        creado_en: new Date().toISOString(),
      };
      const quote = {
        ...buildCurrentQuoteSnapshot(stored),
        codigo_consecutivo: activeCode,
        estado: "APROBADO_LIDER" as const,
        requiere_equipos_tech: requiereEquiposTech,
        tipo_equipo_tech: tipoEquipoTech,
        cantidad_equipos_tech: cantidadEquiposTech,
      };
      if (!quote.firewall_precios_verificado) throw new Error("Revisa los importes detectados en la propuesta técnica antes de continuar.");
      await SupabaseEnterpriseRepository.saveCurrentQuote(quote);
      const { card, source } = await enqueueSchedulingRequest({
        consecutivo: activeCode, empresaNombre, municipioZona, activityLocation, tematicaSst, duracionHoras, canal,
        nombreArl: canal === "ARL_SURA" ? (nombreArl || "ARL") : "Particular",
        tipoActividad,
        tituloActividad: proposalDraft.title, descripcion: proposalDraft.methodology,
        facilitadorId: selectedFacilitador.id, facilitadorNombre: selectedFacilitador.nombre_completo,
        insumosResumen: [
          ...resolvedInsumos.map(item => `${item.cantidad}x ${item.nombre_insumo}`),
          ...(requiereEquiposTech ? [`${cantidadEquiposTech}x ${tipoEquipoTech === "REALIDAD_VIRTUAL" ? "Meta Quest 3 VR" : tipoEquipoTech === "TABLET_EVALUACION" ? "Samsung Galaxy Tab S9" : "Equipos Tech"} (En custodia)`] : [])
        ].join(", "),
      });

      let techReservationMsg = "";
      if (requiereEquiposTech) {
        try {
          const reservados = await InventarioTechService.reservarEquiposParaCotizacion({
            consecutivo: activeCode,
            empresa: empresaNombre,
            tipo: tipoEquipoTech,
            cantidad: cantidadEquiposTech,
            facilitadorNombre: selectedFacilitador.nombre_completo,
            facilitadorId: selectedFacilitador.id,
          });
          if (reservados.length > 0) {
            techReservationMsg = ` · ${reservados.length} equipos reservados (${reservados.map(r => r.codigo_activo).join(", ")}) para custodia en App Móvil`;
          }
        } catch {
          // Safe fallback
        }
      }

      setCotizacionesGuardadas(prev => [quote, ...prev.filter(row => row.codigo_consecutivo !== quote.codigo_consecutivo)]);
      setAgendaFocusId(null);
      setAgendaRequestCode(card.consecutivo_siggy);
      setActiveModule("LUDICA_ESTUDIO_PEDAGOGICO");
      setOperationBanner({ tone: "safe", text: `Propuesta ${card.consecutivo_siggy} guardada y enviada a la agenda ${source === "cloud" ? "compartida" : "de este navegador"}${techReservationMsg}. Elige fecha y hora en Por agendar.` });
    } catch (error) {
      setOperationBanner({ tone: "danger", text: error instanceof Error ? error.message : "No se pudo enviar la propuesta a la agenda." });
    }
  };

  const handleRadicarPaqueteSura = async () => {
    try {
      requirePermission("audit");
    if (selectedFacilitador.bloqueado_para_servicio) {
      setOperationBanner({
        tone: "danger",
        text: "Radicación ARL rechazada. El facilitador asignado tiene bloqueada la validación de seguridad social.",
      });
      return;
    }

    const aprobacionId =
      bandejaOperaciones.find(
        (m) => m.consecutivo_cotizacion === consecutivoActual,
      )?.aprobacion_email_id ?? "";

    const res =
      await SupabaseEnterpriseRepository.radicarPaqueteAuditoriaSuraRpc({
        consecutivo: consecutivoActual,
        empresaNombre,
        facilitadorNombre: selectedFacilitador.nombre_completo,
        planillaPila: selectedFacilitador.numero_planilla_pila,
        aprobacionEmailId: aprobacionId,
        usuarioRadicador: currentRole,
      });

    setPaquetesRadicadosSura(res.paquetesActualizados);
    setCotizacionesGuardadas(res.cotizacionesActualizadas);
    setCotizacionEstado("EJECUTADO_AUDITADO");
    setOperationBanner({
      tone: "safe",
      text: `Auditoría registrada con referencia interna ${res.nuevoPaquete.radicado}. La radicación externa ante la ARL debe completarse por su canal oficial.`,
    });
    } catch (error) {
      setOperationBanner({ tone: "danger", text: error instanceof Error ? error.message : "La operación no se pudo completar." });
    }
  };

  const handleAdvanceLogisticsState = async (orden: OrdenLogisticaRecord) => {
    try {
      requirePermission("logistics");
      const nextMap: Partial<Record<OrdenLogisticaRecord["estado_logistica"], OrdenLogisticaRecord["estado_logistica"]>> = {
        DESPACHO_DOMICILIO_PROGRAMADO: "SOLICITADO_PROVEEDOR", SOLICITADO_PROVEEDOR: "EN_RUTA_DOMICILIO", EN_RUTA_DOMICILIO: "ENTREGADO_EN_PLANTA",
      };
      const nextState = nextMap[orden.estado_logistica];
      if (!nextState) return;
      const updated = await SupabaseEnterpriseRepository.updateLogisticsOrderStatus(orden.id, nextState, ordenesLogistica);
      assertAccount();
      setOrdenesLogistica(previous => previous.map(row => row.id === orden.id ? (updated.find(item => item.id === row.id) ?? row) : row));
      setOperationBanner({ tone: "safe", text: `Orden ${orden.codigo_orden} confirmada en Supabase: ${nextState}.` });
    } catch (error) { setOperationBanner({ tone: "danger", text: error instanceof Error ? error.message : "No se pudo actualizar la orden." }); }
  };

  const handleUpdateZonaTransporte = async (id: string, nuevaTarifaBase: number): Promise<boolean> => {
    try {
      requirePermission("logistics");
      const updated = await SupabaseEnterpriseRepository.updateTransportRate(id, nuevaTarifaBase, zonasTransporte);
      assertAccount();
      setZonasTransporte(previous => previous.map(row => row.id === id ? (updated.find(item => item.id === id) ?? row) : row));
      setOperationBanner({ tone: "safe", text: "Tarifa de transporte guardada y confirmada en Supabase." });
      return true;
    } catch (error) { setOperationBanner({ tone: "danger", text: error instanceof Error ? error.message : "No se pudo guardar la tarifa." }); return false; }
  };

  const handleCreateZonaTransporte = async (nuevaZona: ZonaTransporte): Promise<boolean> => {
    try {
      requirePermission("logistics");
      const updated = await SupabaseEnterpriseRepository.createTransportZone(nuevaZona, zonasTransporte);
      assertAccount();
      setZonasTransporte(updated);
      setOperationBanner({ tone: "safe", text: `Zona de transporte "${nuevaZona.nombre_zona}" registrada.` });
      return true;
    } catch (error) { setOperationBanner({ tone: "danger", text: error instanceof Error ? error.message : "No se pudo registrar la zona." }); return false; }
  };

  const handleReindexAllRag = async () => {
    setIsReindexingRag(true);
    try {
      requirePermission("governance");
      const res =
        await SupabaseEnterpriseRepository.reindexAllCatalogWithGeminiEmbeddings(
          bancoRag,
        );
      setOperationBanner({
        tone: "safe",
        text: `Re-indexación vectorial completada: ${res.totalProcessed} fichas actualizadas con vectores de 768 dimensiones (${res.embeddingSource}).`,
      });
    } catch (error) {
      setOperationBanner({ tone: "danger", text: error instanceof Error ? error.message : "No se pudo actualizar el catálogo." });
    } finally {
      setIsReindexingRag(false);
    }
  };

  const toggleOperacionesPilaVerification = async (facilitadorId: string) => {
    if (currentRole !== "admin_operaciones" && currentRole !== "gerencia_general") {
      setOperationBanner({
        tone: "warning",
        text: "POLÍTICA RLS ACTIVA: Solo Coordinación de Operaciones o Dirección General pueden modificar la verificación de planillas de seguridad social.",
      });
      return;
    }

    requirePermission("verify_pila");
    const target = facilitadores.find(row => row.id === facilitadorId);
    if (!target?.verificado_por_operaciones && (!target?.numero_planilla_pila || target.numero_planilla_pila.startsWith("PENDIENTE") || !target.soporte_pago_url || target.pila_periodo !== bogotaDate().slice(0, 7))) {
      setOperationBanner({ tone: "warning", text: "Adjunta la planilla y el soporte del período actual antes de habilitar al facilitador." }); return;
    }
    let changedFac: FacilitadorConPila | undefined;
    const updated = facilitadores.map((f) => {
      if (f.id !== facilitadorId) return f;
      const nuevoVerificado = !f.verificado_por_operaciones;
      changedFac = {
        ...f,
        pila_periodo: f.pila_periodo || bogotaDate().slice(0, 7),
        numero_planilla_pila: f.numero_planilla_pila || (nuevoVerificado ? "" : "BLOQUEO-OPS"),
        verificado_por_operaciones: nuevoVerificado,
        bloqueado_para_servicio: !nuevoVerificado,
      };
      return changedFac;
    });

    setFacilitadores(updated);
    const result = await SupabaseEnterpriseRepository.saveFacilitadoresPilaState(updated, changedFac, currentRole === "gerencia_general" ? "gerencia_general" : "admin_operaciones");
    if (!result.syncedToCloud) setFacilitadores(facilitadores);
    setOperationBanner({
      tone: result.syncedToCloud ? "safe" : "danger",
      text: result.syncedToCloud
        ? changedFac?.verificado_por_operaciones
          ? "Verificación de seguridad social guardada en Supabase. Facilitador habilitado."
          : "Facilitador bloqueado y guardado en Supabase."
        : result.error || "No se pudo sincronizar el cambio de seguridad social en Supabase.",
    });
  };

  const handleSaveFacilitador = async (facilitador: FacilitadorConPila) => {
    assertAccount();
    if (currentRole !== "facilitador_externo") requirePermission("verify_pila");
    const exists = facilitadores.some((f) => f.id === facilitador.id);
    if (!exists && currentRole !== "facilitador_externo") {
      const client = getSupabaseClient();
      if (!client) throw new Error("Conéctate para crear la ficha.");
      const {data, error} = await client.rpc("register_operational_facilitator", { p_person: facilitador });
      assertAccount();
      if (error || !data) throw new Error(error?.message || "No se pudo crear la ficha.");
      setFacilitadores(previous => [{...facilitador, id: data}, ...previous.filter(person => person.id !== data)]);
      setOperationBanner({tone:"safe", text:"Facilitador creado. Falta verificar la seguridad social."});
      return;
    }
    const updated = exists
      ? facilitadores.map((f) => (f.id === facilitador.id ? facilitador : f))
      : [facilitador, ...facilitadores];
    setFacilitadores(updated);
    const saved = await SupabaseEnterpriseRepository.saveFacilitadoresPilaState(
      updated,
      facilitador,
      currentRole === "gerencia_general" ? "gerencia_general" : "admin_operaciones"
    );
    if (!saved.syncedToCloud) {
      setFacilitadores(facilitadores);
      const message = saved.error || "No se pudo sincronizar la verificación de seguridad social con el servidor.";
      setOperationBanner({ tone: "danger", text: message });
      throw new Error(message);
    }
    setOperationBanner({
      tone: "safe",
      text: facilitador.verificado_por_operaciones
        ? `Facilitador ${facilitador.nombre_completo} verificado y habilitado.`
        : `Facilitador ${facilitador.nombre_completo} guardado correctamente.`,
    });
  };

  const handleSaveCloudCredentials = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
    requirePermission("manage_users");
    saveRuntimeConfig({
      supabaseUrl: cfgSupabaseUrl.trim(),
      supabaseAnonKey: cfgSupabaseKey.trim(),
    });
    } catch (error) { setOperationBanner({ tone: "danger", text: error instanceof Error ? error.message : "No se pudo guardar la conexión." }); return; }
    // Rebuild the auth subscription and verify the account against the selected project.
    location.reload();
  };

  const openTechnicalNotification = (notification: TechnicalNotification) => {
    if (notification.kind.startsWith("logistics_") && notification.quote_id && canAccessModule(currentRole, "LOGISTICA_TRANSPORTE")) {
      setLogisticsFocus({ id: notification.quote_id, request: crypto.randomUUID() });
      setActiveModule("LOGISTICA_TRANSPORTE");
      return;
    }
    if (!canAccessModule(currentRole, "TECNICA_CONSULTORIA_SST")) return;
    const reviewSection = ["document_track_review", "document_submitted", "document_reviewed"].includes(notification.kind) ? "documents"
      : ["execution_track_review", "execution_billing_review", "execution_submitted", "execution_reviewed"].includes(notification.kind) ? "execution"
      : undefined;
    setTechnicalFocus({
      id: notification.workspace_id || "",
      request: crypto.randomUUID(),
      assignmentId: notification.kind === "satisfaction_complaint" ? notification.subject_id : undefined,
      reviewSection,
      reviewRecordId: reviewSection ? notification.subject_id : undefined,
      tab: notification.kind.startsWith("standalone") ? "observations" : "operation",
      quoteId: notification.quote_id || undefined,
      observationId: notification.kind.startsWith("standalone") ? notification.subject_id : undefined,
    });
    setActiveModule("TECNICA_CONSULTORIA_SST");
  };

  const openTechnicalAssignment = (id: string, assignmentId: string, executionId?: string) => {
    const module = "TECNICA_CONSULTORIA_SST";
    if (!canAccessModule(currentRole, module)) return;
    setTechnicalFocus({ id, assignmentId, request: crypto.randomUUID(),
      reviewSection: executionId ? "execution" : undefined, reviewRecordId: executionId });
    setActiveModule(module);
  };
  function openWork(item:WorkItem){
    assertAccount();
    const external=currentRole==="facilitador_externo";
    if(item.area==="bill"){
      setHomeSection({section:"CUENTAS_COBRO",billId:item.id});
      setActiveModule(external?"FACILITADOR_PORTAL":"OPERACIONES_PILA_AUDITORIA");
    }else if(item.area==="visit" || item.area==="request"){
      if(external){
        setHomeSection({section:"PILA_OCR",eventId:item.id});setActiveModule("FACILITADOR_PORTAL");
      }else if(item.area==="request"&&item.quoteId){
        setTechnicalFocus({id:"",quoteId:item.quoteId,request:crypto.randomUUID(),tab:"operation"});
        setActiveModule("TECNICA_CONSULTORIA_SST");
      }else{
        setLudicPlanFocus(item.area==="request" && item.code && canUseLine(currentRole,"LUDICA")
          ? { code: item.code, request: crypto.randomUUID() } : null);
        setAgendaRequestCode(item.area==="request"?item.code||null:null);
        setAgendaFocusId(item.area==="visit"?item.id:null);
        setActiveModule("LUDICA_ESTUDIO_PEDAGOGICO");
      }
    }else if(item.area==="project"){
      setTechnicalFocus({id:item.id,request:crypto.randomUUID(),tab:"operation"});
      setActiveModule("TECNICA_CONSULTORIA_SST");
    }else if(item.area==="quote"){
      const quote=cotizacionesGuardadas.find(q=>q.id===item.id&&canUseLine(currentRole,q.linea_operativa));
      if(quote&&(!empresaNombre.trim()||window.confirm("¿Cargar esta cotización en el editor? Los cambios sin guardar de la propuesta actual se reemplazarán."))){
        handleLoadSavedQuoteIntoTriPanel(quote);setActiveModule("COTIZADOR_TRI_PANEL");
      }
    }else if(item.area==="order"){
      setLogisticsFocus(item.quoteId?{id:item.quoteId,request:crypto.randomUUID()}:null);
      setActiveModule("LOGISTICA_TRANSPORTE");
    }else if(item.area==="person"){
      if(external){setHomeSection({section:"PILA_OCR"});setActiveModule("FACILITADOR_PORTAL");}
      else setSelectedWorkloadPerson(facilitadores.find(p=>p.id===item.id)??null);
    }
  }

  function openQuoteOperations(quote: CotizacionGuardadaRecord) {
    if (!canUseLine(currentRole, quote.linea_operativa)) return;
    if (quote.linea_operativa === "LUDICA_VIVENCIAL") {
      if (!canAccessModule(currentRole, "LUDICA_ESTUDIO_PEDAGOGICO")) return;
      setAgendaFocusId(null);
      setAgendaRequestCode(null);
      setLudicPlanFocus({ code: quote.codigo_consecutivo, quoteId:quote.id, request: crypto.randomUUID() });
      setActiveModule("LUDICA_ESTUDIO_PEDAGOGICO");
      return;
    }
    if (!canAccessModule(currentRole, "TECNICA_CONSULTORIA_SST")) return;
    setTechnicalFocus({ id: "", quoteId: quote.id, request: crypto.randomUUID(), tab: "operation" });
    setActiveModule("TECNICA_CONSULTORIA_SST");
  }

  return (
    <div className={`enterprise-shell${activeModule === "MAPA_PROCESOS" ? "" : " module-workspace"}`} data-theme={themeMode} data-module={activeModule}>
      {decisionCode && <QuoteDecision key={decisionCode} code={decisionCode} close={()=>askDecision("")} done={(approved,id)=>void finishDecision(approved,id)}/>}
      {/* 1. BARRA SUPERIOR DE COMANDO Y NAVEGACIÓN DE MACROPROCESOS */}
      <AppTopCommandBar
        accesses={identity.accesses}
        currentRole={currentRole}
        activeModule={activeModule}
        setActiveModule={setActiveModule}
        cotizacionesCount={cotizacionesGuardadas.length}
        facilitadoresBloqueadosCount={facilitadoresBloqueadosCount}
        ordenesLogisticaCount={ordenesLogistica.length}
        trainingDiffsCount={trainingDiffs.length}
        onOpenSearch={() => setShowQuickSearch(true)}
        onToggleTheme={handleToggleTheme}
        onOpenAuthModal={() => setShowAuthModal(true)}
        onOpenCloudModal={() => setShowCloudModal(!showCloudModal)}
        extraActions={
          <div className="command-shortcuts">
            {!showWorkShortcuts && <button type="button" className="action-btn-outline" title="Mi centro de trabajo (Ctrl + Mayús + K)" aria-label="Mi centro de trabajo"
              aria-haspopup="dialog" aria-keyshortcuts="Control+Shift+K Meta+Shift+K" onClick={() => setCenter("list")}>
              <WorkspaceIcon name="tasks" /><span>Mi centro</span>
            </button>}
            {currentRole !== "facilitador_externo" && (
              <React.Suspense fallback={null}>
                <OperationalAlertsPopover
                  role={currentRole}
                  facilitators={facilitadores}
                  events={scheduledActivities}
                  orders={ordenesLogistica}
                  quotes={cotizacionesGuardadas}
                  onOpenPila={() => {
                    setHomeSection({ section: "PILA_OCR" });
                    setActiveModule("OPERACIONES_PILA_AUDITORIA");
                  }}
                  onOpenLogistics={() => setActiveModule("LOGISTICA_TRANSPORTE")}
                  onOpenAgenda={(code) => {
                    setAgendaRequestCode(code ?? null);
                    setAgendaFocusId(null);
                    setActiveModule("LUDICA_ESTUDIO_PEDAGOGICO");
                  }}
                  onOpenPerson={(person) => setSelectedWorkloadPerson(person)}
                  onNavigateModule={(mod) => setActiveModule(mod)}
                />
              </React.Suspense>
            )}
            {canAccessModule(currentRole, "TECNICA_CONSULTORIA_SST") ? (
              <React.Suspense fallback={null}>
                <TechnicalInbox identity={identity} onOpen={openTechnicalNotification} />
              </React.Suspense>
            ) : null}
          </div>
        }
        onOpenMobileSheet={() => setIsMobileSheetOpen(true)}
      />

      <ModuleHeading module={activeModule} currentRole={currentRole} onNavigateToMap={canAccessModule(currentRole, "MAPA_PROCESOS") ? () => setActiveModule("MAPA_PROCESOS") : undefined} />

      {offline && <div className="site-offline-banner" role="status">
        <span>Sin conexión. Los servicios en línea volverán a estar disponibles cuando se restablezca.</span>
        <button type="button" className="action-btn-outline" onClick={() => setShowCloudModal(true)}>Ver sincronización</button>
      </div>}

      {/* 2. CONSOLA DESPLEGABLE DE CONEXIÓN EN VIVO A GEMINI Y SUPABASE */}
      {showCloudModal && (
        <div className="connection-settings">
          {currentRole === "gerencia_general" && <form onSubmit={handleSaveCloudCredentials}>
            <div className="connection-server-note"><strong>Gemini y correo</strong><p>Las claves privadas se configuran en el servidor. No se guardan en este navegador.</p></div>
            <div className="field-group">
              <label className="field-label">
                <span>Supabase Project URL</span>
              </label>
              <input
                type="text"
                className="input-clean"
                value={cfgSupabaseUrl}
                onChange={(e) => setCfgSupabaseUrl(e.target.value)}
                placeholder="https://xyz.supabase.co"
              />
            </div>
            <div className="field-group">
              <label className="field-label">
                <span>Supabase · clave pública (anon o publishable)</span>
              </label>
              <input
                type="password"
                className="input-clean"
                value={cfgSupabaseKey}
                onChange={(e) => setCfgSupabaseKey(e.target.value)}
                placeholder="eyJhbGciOiJIUzI1NiIs..."
              />
            </div>
            <div className="flex-row-wrap">
              <button type="submit" className="action-btn-primary">
                Activar Conexión en Vivo
              </button>
            </div>
          </form>}
          <ConnectionStatusPanel offline={offline} onClose={() => setShowCloudModal(false)} />
        </div>
      )}

      {/* 3. NOTIFICACIÓN OPERATIVA GLOBAL */}
      {enterpriseWarning&&<div className="operation-banner" data-tone="warning" role="alert">{enterpriseWarning}
       <button type="button" onClick={()=>void refreshEnterpriseState().catch(()=>setOperationBanner({tone:"danger",text:"No se pudieron actualizar los datos."}))}>Reintentar</button></div>}
      {operationBanner && (
        <div
          className="operation-banner"
          data-tone={operationBanner.tone}
          role={operationBanner.tone === "danger" ? "alert" : "status"}
          style={{
            padding: "10px 24px",
            background:
              operationBanner.tone === "safe"
                ? "var(--state-safe-bg)"
                : operationBanner.tone === "warning"
                  ? "var(--state-warning-bg)"
                  : "var(--state-danger-bg)",
            color:
              operationBanner.tone === "safe"
                ? "var(--state-safe)"
                : operationBanner.tone === "warning"
                  ? "var(--state-warning)"
                  : "var(--state-danger)",
            fontSize: 13,
            fontWeight: 600,
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            borderBottom: "1px solid var(--border-subtle)",
          }}
        >
          {activeModule !== "MAPA_PROCESOS" && (
            <svg className="operation-banner-icon" width={20} height={20} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <circle cx="12" cy="12" r="9" />
              {operationBanner.tone === "safe" ? <path d="m8 12 3 3 5-6" /> : <path d="M12 7v6m0 4h.01" />}
            </svg>
          )}
          <span className="operation-banner-message">{operationBanner.text}</span>
          <button
            type="button"
            className="operation-banner-close"
            onClick={() => setOperationBanner(null)}
            style={{
              background: "transparent",
              border: "none",
              color: "inherit",
              cursor: "pointer",
              fontWeight: 700,
              display: "inline-flex",
              alignItems: "center",
              justifyContent: "center",
            }}
            aria-label="Cerrar notificación"
          >
            <svg width={14} height={14} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.5} strokeLinecap="round" strokeLinejoin="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
          </button>
        </div>
      )}

      {/* 4. MODAL DE AUTENTICACIÓN SUPABASE AUTH */}
      {showAuthModal && <AccountProfile identity={identity} onSaved={fields=>{
        onProfileName?.(fields.displayName);
        if(identity.facilitatorId) setFacilitadores(previous=>previous.map(person=>person.id===identity.facilitatorId
          ? {...person,telefono:fields.phone,municipio_base:fields.city,especialidad:fields.specialty} : person));
      }} onSignOut={onSignOut} onClose={() => setShowAuthModal(false)} onOpenTutorial={() => { setShowAuthModal(false); setActiveModule("TUTORIAL"); }} />}

      <React.Suspense fallback={<p className="module-container" role="status">Cargando módulo…</p>}>
      {/* 5. VISTAS MODULARES DE LA PLATAFORMA */}
      <ModuleQuickGuideBanner moduleKey={activeModule} identityId={identity.id} />
      {showWorkShortcuts &&
        <nav aria-label="Mi centro de trabajo" className="work-shortcuts">
          <button type="button" className="action-btn-primary" aria-haspopup="dialog" aria-keyshortcuts="Control+Shift+K Meta+Shift+K" title="Mi centro de trabajo (Ctrl + Mayús + K)" onClick={()=>setCenter("list")}><WorkspaceIcon name="tasks"/>Mi centro</button>
          {currentRole!=="facilitador_externo"&&<button type="button" className="action-btn-outline" onClick={()=>setCenter("clients")}><WorkspaceIcon name="folder"/>Expedientes de empresa</button>}
          <button type="button" className="action-btn-outline" onClick={()=>setCenter("rules")}><WorkspaceIcon name="rules"/>Mis reglas</button>
          <button type="button" className="action-btn-outline" onClick={()=>setCenter("report")}><WorkspaceIcon name="analysis"/>{currentRole==="gerencia_general"?"Gerencia":"Informe mensual"}</button>
        </nav>}
      {showWorkShortcuts && (
        !center&&enterpriseLoaded&&<React.Suspense fallback={null}>
          <HomeWorkSignals identity={identity} quotes={cotizacionesGuardadas} events={scheduledActivities}
            people={facilitadores} orders={ordenesLogistica} mail={bandejaOperaciones} audits={paquetesRadicadosSura}
            show={setCenter}/>
        </React.Suspense>
      )}
      {showWorkShortcuts && (
        <WebHomeQueue role={currentRole} identityId={identity.id} facilitatorId={identity.facilitatorId}
          facilitators={facilitadores} orders={ordenesLogistica} enterpriseLoaded={enterpriseLoaded}
          onOpen={(module, section, notification, billId) => {
            setHomeSection(section ? { section, billId } : undefined);
            if (notification) openTechnicalNotification(notification);
            else setActiveModule(module);
          }} />
      )}
      {showWorkShortcuts && (
        <OperationalHealthSummary
          identityId={identity.id}
          facilitatorId={identity.facilitatorId}
          facilitators={facilitadores}
          events={scheduledActivities.filter(event => (
            currentRole === "facilitador_externo" || canAccessModule(currentRole, "LUDICA_ESTUDIO_PEDAGOGICO") ||
            Boolean(event.technical_workspace_id && event.technical_assignment_id && canAccessModule(currentRole, "TECNICA_CONSULTORIA_SST"))
          ))}
          onOpenEvent={(event) => {
            if (event.technical_workspace_id && event.technical_assignment_id &&
                canAccessModule(currentRole, "TECNICA_CONSULTORIA_SST")) {
              openTechnicalAssignment(event.technical_workspace_id, event.technical_assignment_id);
              return;
            }
            if (currentRole === "facilitador_externo") {
              setHomeSection({ section: "PILA_OCR", eventId: event.id });
              return;
            }
            setAgendaFocusId(event.id);
            setAgendaRequestCode(null);
            setActiveModule("LUDICA_ESTUDIO_PEDAGOGICO");
          }}
          onOpenBilling={currentRole === "facilitador_externo" ? (billId) => setHomeSection({ section: "CUENTAS_COBRO", billId }) : undefined}
          onOpenPila={currentRole === "facilitador_externo" ? () => setHomeSection({ section: "PILA_OCR" }) : undefined}
        />
      )}
      {activeModule === "MAPA_PROCESOS" && currentRole !== "facilitador_externo" && (
        <ServiceLifecycleTracker
          role={currentRole}
          quotes={cotizacionesGuardadas}
          dispatches={bandejaOperaciones}
          events={scheduledActivities}
          orders={ordenesLogistica}
          auditPackages={paquetesRadicadosSura}
          onOpenQuote={(quote) => {
            handleLoadSavedQuoteIntoTriPanel(quote);
            setActiveModule("COTIZADOR_TRI_PANEL");
          }}
          onOpenEvent={(eventId, requestCode) => {
            setLudicPlanFocus(null);
            setAgendaFocusId(eventId);
            setAgendaRequestCode(requestCode ?? null);
            setActiveModule("LUDICA_ESTUDIO_PEDAGOGICO");
          }}
          onOpenTechnicalQuote={(quoteId, workspaceId, assignmentId) => {
            setTechnicalFocus({
              id: workspaceId || "",
              quoteId,
              assignmentId: assignmentId || undefined,
              request: crypto.randomUUID(),
              tab: "operation",
            });
            setActiveModule("TECNICA_CONSULTORIA_SST");
          }}
          onOpenLogistics={(quoteId) => {
            setLogisticsFocus({ id: quoteId, request: crypto.randomUUID() });
            setActiveModule("LOGISTICA_TRANSPORTE");
          }}
          onNavigateModule={(mod) => setActiveModule(mod)}
        />
      )}
      {activeModule === "MAPA_PROCESOS" && canAccessModule(currentRole, "MAPA_PROCESOS") && (
        <main className="module-container">
          <MapaProcesosSolprosig
            onNavigateToModule={(mod) => setActiveModule(mod as ActiveModule)}
            cotizacionesCount={cotizacionesGuardadas.length}
            facilitadoresBloqueadosCount={facilitadoresBloqueadosCount}
            ordenesLogisticaCount={ordenesLogistica.length}
            trainingDiffsCount={trainingDiffs.length}
            currentRole={currentRole}
            metrics={{
              lineaACount: cotizacionesGuardadas.filter(c => c.linea_operativa === "LUDICA_VIVENCIAL").length,
              lineaBCount: cotizacionesGuardadas.filter(c => c.linea_operativa === "TECNICA_HIGIENE").length,
              arlCount: cotizacionesGuardadas.filter(c => c.canal === "ARL_SURA").length,
              particularCount: cotizacionesGuardadas.filter(c => c.canal === "PARTICULAR").length,
              arlDistintasCount: new Set(cotizacionesGuardadas.map(c => c.nombre_arl || (c.canal === "ARL_SURA" ? "ARL" : "Particular"))).size,
              pdfsGeneradosCount: cotizacionesGuardadas.filter(c => Boolean(c.propuesta_tecnica_payload) && Boolean(c.propuesta_economica_payload)).length,
              despachadasCount: cotizacionesGuardadas.filter(c => c.estado === "DESPACHADO").length,
              aprobadasCount: cotizacionesGuardadas.filter(c => ["APROBADO_LIDER", "DESPACHADO"].includes(c.estado)).length,
              facilitadoresTotal: facilitadores.length,
              facilitadoresHabilitados: facilitadores.filter(f => f.verificado_por_operaciones && !f.bloqueado_para_servicio).length,
              zonasTransporteCount: zonasTransporte.length,
              catalogoInsumosCount: catalogoInsumos.length,
              actividadesAgendadasCount: scheduledActivities.filter(e => e.status !== "cancelled").length,
              actividadesCompletadasCount: scheduledActivities.filter(e => e.status === "completed").length,
              paquetesRadicadosCount: paquetesRadicadosSura.length,
              catalogoServiciosCount: bancoRag.length,
              distanciaMediaLevenshtein: trainingDiffs.length > 0
                ? trainingDiffs.reduce((sum, d) => sum + (d.distancia_edicion || 0), 0) / trainingDiffs.length
                : null,
            }}
          />
        </main>
      )}

      {activeModule === "COTIZADOR_TRI_PANEL" && canAccessModule(currentRole, "COTIZADOR_TRI_PANEL") && (
        <CotizadorTriPanel
          dailyHistory={
            <DailyHistory<QuoteCopy> section="quotation" label="Cotizaciones y propuestas"
              title={[consecutivoActual || "Borrador",empresaNombre || tematicaSst].filter(Boolean).join(" · ")}
              hint="Se abre como borrador nuevo. Revisa el presupuesto y guarda la copia para darle un consecutivo propio."
              disabled={!workspaceReady || isRunningPipeline}
              snapshot={workspaceReady && !quoteArchived && (consecutivoActual || empresaNombre || tematicaSst || quoteBudget || requestedQuoteRows.length || aiSynthesizedTitle || customMethodologicalNotes || proposalImages.length) ? quoteCopy : null}
              recover={copy => {
                if (deletingQuote.current) throw new Error("Espera a que termine la eliminación.");
                if ("quote" in copy) {
                  requireLine(copy.quote.linea_operativa);
                  if (copy.quote.estado !== "BORRADOR_IA") throw new Error("Solo puedes recuperar borradores.");
                  startNewQuote();
                  handleLoadSavedQuoteIntoTriPanel(copy.quote);
                } else {
                  const p = copy.draft.parameters;
                  requireLine(p.tipoActividad === "LUDICA" ? "LUDICA_VIVENCIAL" : p.tipoActividad === "NO_LUDICA" ? "TECNICA_HIGIENE" : "MIXTA");
                  startNewQuote();
                  applyWorkspace(copy.draft);
                  setAiSynthesizedMateriales(copy.materials);
                  setRequiereEquiposTech(copy.equipment);
                  setTipoEquipoTech(copy.type);
                  setCantidadEquiposTech(copy.count);
                }
                setConsecutivoActual("");
                setCotizacionEstado("BORRADOR_IA");
                setSha256FirewallHash("");
                setQuoteBudget(previous => previous ? {...previous,reviewed:false} : null);
                setOperationBanner({tone:"warning",text:"Copia recuperada. Revisa los importes y guarda el borrador como una cotización nueva."});
              }} />
          }
          clientSession={clientSession}
          currentRole={currentRole}
          consecutivoActual={consecutivoActual}
          cotizacionesGuardadas={cotizacionesGuardadas}
          experienceEvents={scheduledActivities}
          catalogoDinamicas={bancoRag}
          onLoadSavedQuote={handleLoadSavedQuoteIntoTriPanel}
          onDeleteDraft={deleteQuotationDraft}
          canal={canal}
          setCanal={value => {
            setCanal(value);
            if (value !== canal) requireBudgetReview();
          }}
          nombreArl={nombreArl}
          setNombreArl={setNombreArl}
          tipoActividad={tipoActividad}
          setTipoActividad={value => { if (value !== tipoActividad) requireBudgetReview(); setTipoActividad(value); }}
          tematicaSst={tematicaSst}
          setTematicaSst={value => { if (value !== tematicaSst) requireBudgetReview(); setTematicaSst(value); }}
          tematicasChips={Array.from(new Set([...TEMATICAS_SST_CHIPS, ...bancoRag.map(d => (d.tematica_sst || d.tematica || "").trim()).filter(Boolean), ...bancoRag.map(d => (d.titulo || "").trim()).filter(Boolean)]))}
          espacio={espacio}
          setEspacio={value => { if (value !== espacio) requireBudgetReview(); setEspacio(value); }}
          espaciosChips={ESPACIOS_CHIPS}
          aforoPersonas={aforoPersonas}
          setAforoPersonas={value => { if (value !== aforoPersonas) requireBudgetReview(); setAforoPersonas(value); }}
          duracionHoras={duracionHoras}
          setDuracionHoras={value => { if (value !== duracionHoras) requireBudgetReview(); setDuracionHoras(value); }}
          municipioZona={municipioZona}
          activityLocation={activityLocation}
          locationLocked={scheduledActivities.some(event => event.consecutivo_siggy === consecutivoActual && event.status !== "cancelled")}
          onLocationChange={place => {
            assertAccount();
            if (place?.latitude !== activityLocation?.latitude || place?.longitude !== activityLocation?.longitude) {
              requireBudgetReview();
              setQuoteBudget(previous => invalidateMovedTransport(previous, place));
            }
            setActivityLocation(place);
            setMunicipioZona(place?.municipality || "");
          }}
          empresaNombre={empresaNombre}
          setEmpresaNombre={setEmpresaNombre}
          empresaNit={empresaNit}
          setEmpresaNit={setEmpresaNit}
          contactoEmail={contactoEmail}
          setContactoEmail={setContactoEmail}
          gestorSuraEmail={gestorSuraEmail}
          setGestorSuraEmail={setGestorSuraEmail}
          facilitadores={facilitadores}
          selectedFacilitadorId={selectedFacilitadorId}
          setSelectedFacilitadorId={setSelectedFacilitadorId}
          selectedFacilitador={selectedFacilitador}
          requiereInsumos={requiereInsumos}
          setRequiereInsumos={setRequiereInsumos}
          requiereEquiposTech={requiereEquiposTech}
          setRequiereEquiposTech={setRequiereEquiposTech}
          tipoEquipoTech={tipoEquipoTech}
          setTipoEquipoTech={setTipoEquipoTech}
          cantidadEquiposTech={cantidadEquiposTech}
          setCantidadEquiposTech={setCantidadEquiposTech}
          onNavigateToInventarioTech={() => setActiveModule("DIRECCION_GOBERNANZA_RAG")}
          resolvedInsumos={resolvedInsumos}
          matchedZonaTransporte={matchedZonaTransporte}
          costoTransportePersonalizado={costoTransporteCustom}
          setCostoTransportePersonalizado={setCostoTransporteCustom}
          matchedDinamica={matchedDinamica}
          buildDocumentInput={buildDocumentInput}
          proposalDraft={proposalDraft}
          onUpdateProposal={handleUpdateProposal}
          onSaveManualTechnicalQuote={saveManualTechnicalQuote}
          ludicaQuantities={ludicAccess && currentLine==="LUDICA_VIVENCIAL" && !quoteArchived && (!storedActiveQuote || storedActiveQuote.estado === "BORRADOR_IA") ? {
            rows: requestedQuoteRows,
            disabled: isRunningPipeline || !workspaceReady,
            onChange: setRequestedQuoteRows,
            onSave: () => void saveLudicaDraft(),
          } : undefined}
          serviceScope={serviceScope}
          quoteBudget={quoteBudget}
          budgetCategories={budgetCategories}
          budgetExamples={budgetExamples}
          onNewQuote={startNewQuote}
          onOpenLinePlan={openQuoteOperations}
          quoteVersions={canSeeFinancials && storedActiveQuote?.propuesta_tecnica_payload.flujo_presupuesto === true
            ? <QuoteVersionHistory key={storedActiveQuote.codigo_consecutivo} quote={storedActiveQuote}
                disabled={isRunningPipeline} onDeleteDraft={deleteQuotationDraft} onOpen={quote => {
                  const localDraft = cotizacionesGuardadas.filter(row => row.codigo_consecutivo === quote.codigo_consecutivo && row.estado === "BORRADOR_IA");
                  const selected = quote.estado === "BORRADOR_IA" ? mergeSavedQuotes(localDraft, [quote])[0] : quote;
                  setCotizacionesGuardadas(previous => [selected, ...previous.filter(row => row.codigo_consecutivo !== selected.codigo_consecutivo)]);
                  handleLoadSavedQuoteIntoTriPanel(selected);
                }} />
            : undefined}
          catalogPhotos={!lockedBudget && catalogImageUrls.length ? { count: catalogImageUrls.length, loading: catalogImagesLoading, add: () => {
            setCatalogImagesLoading(true);
            void Promise.allSettled(catalogImageUrls.map((url, index) => prepareCatalogDocumentImage(url, "Foto del catálogo " + (index + 1))))
              .then(results => {
                assertAccount();
                if (quoteImageContext.current !== imageContext) return;
                const images = results.flatMap(result => result.status === "fulfilled" ? [result.value] : []);
                if (images.length) setProposalImages(previous => [...previous, ...images.filter(image => !previous.some(item => item.src === image.src))].slice(0, 40));
                if (images.length !== catalogImageUrls.length) {
                  setOperationBanner({ tone: "warning", text: "Algunas fotos del catálogo no se pudieron abrir. Las fotos disponibles se conservaron." });
                }
              })
              .catch(() => {})
              .finally(() => setCatalogImagesLoading(false));
          } } : undefined}
          budgetFlow={budgetFlow}
          budgetConfirmed={budgetConfirmed}
          needsBudgetLink={budgetConfirmed && !quoteArchived && (!storedActiveQuote || !!buildCurrentQuoteSnapshot(storedActiveQuote).requires_financial_review)}
          quoteArchived={quoteArchived}
          budgetLocked={lockedBudget || isRunningPipeline}
          onChangeBudget={budget => {
            if (!canSeeFinancials || lockedBudget || isRunningPipeline) return;
            setQuoteBudget(previous => previous?.requestedRows ? { ...budget, requestedRows: previous.requestedRows } : budget);
            setSelectedFacilitadorId("");
            setPreviewTab(previous => previous === "PRESUPUESTO_GASTOS" ? "SALIDA_1B_FINANCIERA" : previous);
          }}
          generationOptions={generationOptions}
          onChangeGenerationOptions={setGenerationOptions}
          isRunningPipeline={isRunningPipeline}
          handleGenerateQuote={handleGenerateQuote}
          generationFeedback={generationFeedback}
          draftSaveStatus={draftSaveStatus}
          onOpenGeminiSettings={() => { setShowCloudModal(true); window.scrollTo({ top: 0, behavior: "smooth" }); }}
          agentTraceLogs={agentTraceLogs}
          sha256FirewallHash={sha256FirewallHash}
          firewallScan={firewallTriPanelData}
          previewTab={previewTab}
          setPreviewTab={setPreviewTab}
          financialBreakdown={financialBreakdown}
          canSeeFinancials={canSeeFinancials}
          onFinishQuote={()=>void finishQuote()}
          handleDispatchDualQuote={handleDispatchDualQuote}
          handleApproveAndSaveToBacklog={budgetFlow ? undefined : handleApproveAndSaveToBacklog}
          scheduledActivity={scheduledActivities.find(row => row.consecutivo_siggy === consecutivoActual && row.status !== "cancelled")}
          onOpenAgenda={() => {
            const activity = scheduledActivities.find(row => row.consecutivo_siggy === consecutivoActual && row.status !== "cancelled");
            if(activity?.technical_workspace_id && activity.technical_assignment_id && canAccessModule(currentRole,"TECNICA_CONSULTORIA_SST")){
              openTechnicalAssignment(activity.technical_workspace_id,activity.technical_assignment_id);
              return;
            }
            setAgendaRequestCode(activity ? null : consecutivoActual);
            setAgendaFocusId(activity?.id ?? null);
            setActiveModule("LUDICA_ESTUDIO_PEDAGOGICO");
          }}
          handleBinaryPdfAction={(v, a, o) =>
            handleBinaryPdfAction(v, a as "DOWNLOAD" | "OPEN", o)
          }
        />
      )}

      {activeModule === "RECEPCION_ORDENES" && canAccessModule(currentRole, activeModule) && (
        <OrderReception guard={receptionGuard} />
      )}
      {activeModule === "BATCH_MASIVO_SURA" && canAccessModule(currentRole, "BATCH_MASIVO_SURA") && (
        <main className="module-container">
          <ModuloBatchSura
            onBatchGenerated={async (items) => {
              requirePermission("generate");
              const quotes = items.map(row => batchRowToQuote(row, bancoRag));
              quotes.forEach(quote => requireLine(quote.linea_operativa));
              const results = await Promise.allSettled(quotes.map(quote => SupabaseEnterpriseRepository.saveCurrentQuote(quote)));
              const codes = new Set(quotes.map(row => row.codigo_consecutivo));
              setCotizacionesGuardadas(prev => [...quotes, ...prev.filter(row => !codes.has(row.codigo_consecutivo))]);
              const errors = results.filter(row => row.status === "rejected" || !row.value.savedInCloud);
              if (errors.length) throw new Error(`${quotes.length} borradores preparados; ${errors.length} escrituras requieren revisión. Los borradores disponibles quedan en el historial local.`);
              setOperationBanner({ tone: "safe", text: `${quotes.length} borradores de lote guardados en el historial. Puedes abrirlos, editarlos y enviarlos a la agenda.` });
            }}
            onLoadRowToTriPanel={(row) => {
              const saved = cotizacionesGuardadas.find(quote => quote.codigo_consecutivo === row.consecutivo);
              if (saved) { handleLoadSavedQuoteIntoTriPanel(saved); return; }
              setOperationBanner({ tone: "warning", text: "La fila no tiene un borrador guardado. Vuelve a procesar el lote para conectarlo con el historial." });
              return;
            }}
            onOpenRowInAgenda={canAccessModule(currentRole, "LUDICA_ESTUDIO_PEDAGOGICO") ? (row) => {
              setAgendaRequestCode(row.consecutivo);
              setAgendaFocusId(null);
              setActiveModule("LUDICA_ESTUDIO_PEDAGOGICO");
            } : undefined}
            onOpenRowInTechnical={canAccessModule(currentRole, "TECNICA_CONSULTORIA_SST") ? (row) => {
              const saved = cotizacionesGuardadas.find(quote => quote.codigo_consecutivo === row.consecutivo);
              setTechnicalFocus({ id: "", quoteId: saved?.id, request: crypto.randomUUID(), tab: "operation" });
              setActiveModule("TECNICA_CONSULTORIA_SST");
            } : undefined}
            bancoRag={bancoRag}
            zonasTransporte={zonasTransporte}
            catalogoInsumos={catalogoInsumos}
            facilitadores={currentRole === "facilitador_externo" ? facilitadores.filter(row => row.id === identity.facilitatorId) : facilitadores}
            canSeeFinancials={canSeeFinancials}
            currentRole={currentRole}
          />
        </main>
      )}

      {activeModule === "LUDICA_ESTUDIO_PEDAGOGICO" && canAccessModule(currentRole, "LUDICA_ESTUDIO_PEDAGOGICO") && (
        <main className="module-container">
          <LineaLudicaStudio
            ludicAccess={ludicAccess}
            quotes={cotizacionesGuardadas.filter(q=>canUseLine(currentRole,q.linea_operativa))}
            currentRole={currentRole}
            actorName={authenticatedEmail}
            requestQuote={agendaRequestCode}
            planFocus={ludicPlanFocus}
            getFieldBudget={quoteId => {
              const quote = cotizacionesGuardadas.find(item => item.id === quoteId);
              if (!quote || !canSeeEconomics(currentRole, quote.linea_operativa)) return null;
              return readQuoteBudget(quote.propuesta_economica_payload?.matriz_presupuesto);
            }}
            onPlanAcceptedQuote={canAccessModule(currentRole, "TECNICA_CONSULTORIA_SST") ? quoteId => {
              setTechnicalFocus({ id: "", quoteId, request: crypto.randomUUID(), tab: "operation" });
              setActiveModule("TECNICA_CONSULTORIA_SST");
            } : undefined}
            visibleQuoteCodes={cotizacionesGuardadas.filter(quote => canUseLine(currentRole, quote.linea_operativa))
              .map(quote => quote.codigo_consecutivo)}
            focusActivityId={agendaFocusId}
            logisticsOrders={ordenesLogistica}
            onOpenTechnical={canAccessModule(currentRole, "TECNICA_CONSULTORIA_SST") ? openTechnicalAssignment : undefined}
            onRequestBodega={canAccessModule(currentRole, "LOGISTICA_TRANSPORTE") ? (ev) => {
              setBodegaTarget({
                eventId: ev.id,
                consecutivoSiggy: ev.consecutivo_siggy || undefined,
                empresaNombre: ev.company_name_snapshot || undefined,
                actividadTitulo: ev.title || undefined,
                facilitadorNombre: ev.assigned_worker_name || undefined,
                requestKey: `${ev.id}-${Date.now()}`,
              });
              setActiveModule("LOGISTICA_TRANSPORTE");
            } : undefined}

            onOpenQuote={(code) => {
              const quote = cotizacionesGuardadas.find(row => row.codigo_consecutivo === code);
              if (quote) { handleLoadSavedQuoteIntoTriPanel(quote); setActiveModule("COTIZADOR_TRI_PANEL"); }
              else setOperationBanner({ tone: "warning", text: "No se encontró la propuesta relacionada. Actualiza la conexión o importa el registro original." });
            }}
            catalogoDinamicas={bancoRag}
            facilitadores={currentRole === "facilitador_externo" ? facilitadores.filter(row => row.id === identity.facilitatorId) : facilitadores}
            insumos={catalogoInsumos}
            onAddDinamica={async (nueva) => {
              requirePermission("ludica_catalog");
              const result = await SupabaseEnterpriseRepository.saveNewRagDinamica(nueva, [nueva, ...bancoRag], nueva.embedding);
              setBancoRag(prev => [nueva, ...prev]);
              return result;
            }}
            onSelectForCotizador={(dinamica) => {
              if(isRunningPipeline)return;
              if((consecutivoActual || customMethodologicalNotes.trim() || proposalImages.length || quoteBudget)
                && !window.confirm("¿Iniciar una cotización con esta experiencia? Se reemplazará el contenido actual del editor. Guarda antes los cambios que quieras conservar."))return;
              startNewQuote();
              setGenerationOptions({approach:"operativo",instructions:"",sourceMode:"catalogo_existente",baseDinamicaId:dinamica.id});
              setAiSynthesizedTitle(dinamica.titulo); setAiSynthesizedObjective(dinamica.objetivo_pedagogico); setAiSynthesizedTimeline(null);
              setProposalRequirements(dinamica.requerimientos_empresa??[]);setProposalLegalReference(dinamica.normativa_sst_referencia??"");
              setProposalSpecificObjectives([]); setProposalImpact("");
              setCustomMethodologicalNotes(dinamica.descripcion_metodologica);
              setDuracionHoras((dinamica.duracion_sugerida_min ?? dinamica.duracion_minutos ?? 120) / 60);
              if (dinamica.espacio_requerido) setEspacio(dinamica.espacio_requerido);

              setAiSynthesizedDinamicaId(dinamica.id);
              setTematicaSst(dinamica.tematica_sst ?? dinamica.tematica ?? "");
              setTipoActividad("LUDICA");
              setActiveModule("COTIZADOR_TRI_PANEL");
              setOperationBanner({
                tone: "safe",
                text: `Dinámica pedagógica "${dinamica.titulo}" seleccionada para el Cotizador Tri-Panel.`,
              });
            }}
          />
        </main>
      )}

      {activeModule === "TECNICA_CONSULTORIA_SST" && canAccessModule(currentRole, "TECNICA_CONSULTORIA_SST") && (
        <main className="module-container technical-planning-page">
          <React.Suspense fallback={<p role="status">Cargando operación técnica…</p>}>
            <TechnicalLineModule focusWorkspace={technicalFocus} identity={identity} quotes={cotizacionesGuardadas}
              calendar={{actorName:authenticatedEmail,catalogoDinamicas:bancoRag,logisticsOrders:ordenesLogistica,
                onOpenTechnical:openTechnicalAssignment,
                onPlanAcceptedQuote:quoteId=>setTechnicalFocus({id:"",quoteId,request:crypto.randomUUID(),tab:"operation"}),
                onOpenQuote:code=>{
                  const quote=cotizacionesGuardadas.find(row=>row.codigo_consecutivo===code);
                  if(quote){handleLoadSavedQuoteIntoTriPanel(quote);setActiveModule("COTIZADOR_TRI_PANEL");}
                },
                onRequestBodega:canAccessModule(currentRole,"LOGISTICA_TRANSPORTE")?event=>{
                  setBodegaTarget({eventId:event.id,consecutivoSiggy:event.consecutivo_siggy,empresaNombre:event.company_name_snapshot,
                    actividadTitulo:event.title,facilitadorNombre:event.assigned_worker_name,requestKey:crypto.randomUUID()});
                  setActiveModule("LOGISTICA_TRANSPORTE");
                }:undefined}}
              facilitators={facilitadores} onOpenCalendar={id => {
                setLudicPlanFocus(null);
                setAgendaRequestCode(null);
                setAgendaFocusId(id);
                setActiveModule("LUDICA_ESTUDIO_PEDAGOGICO");
              }}
              onRequestBodega={canAccessModule(currentRole, "LOGISTICA_TRANSPORTE") ? (target) => {
                setBodegaTarget({
                  ...target,
                  requestKey: `tech-${Date.now()}`,
                });
                setActiveModule("LOGISTICA_TRANSPORTE");
              } : undefined} />
          </React.Suspense>
        </main>
      )}

      {activeModule === "OPERACIONES_PILA_AUDITORIA" && canAccessModule(currentRole, "OPERACIONES_PILA_AUDITORIA") && (
        <main className="module-container">
          <ModuloOperacionesAuditoria homeSection={homeSection}
            consecutivoActual={consecutivoActual}
            facilitadores={currentRole === "facilitador_externo" ? facilitadores.filter(row => row.id === identity.facilitatorId) : facilitadores}
            bandejaOperaciones={bandejaOperaciones}
            paquetesRadicadosSura={paquetesRadicadosSura}
            calendarEvents={scheduledActivities}
            onOpenTechnical={openTechnicalAssignment}
            onRadicarPaqueteSura={handleRadicarPaqueteSura}
            onTogglePilaVerification={toggleOperacionesPilaVerification}
            onSaveFacilitador={handleSaveFacilitador}
            onInspectFacilitator={(person) => setSelectedWorkloadPerson(person)}
          />
        </main>
      )}

      {activeModule === "LOGISTICA_TRANSPORTE" && canAccessModule(currentRole, "LOGISTICA_TRANSPORTE") && (
        <main className="module-container">
          <QuoteLogistics
            key={logisticsFocus?.request ?? "logistics"}
            role={currentRole}
            initialQuote={logisticsFocus?.id}
            onOpenBodega={(entry) => {
              setBodegaTarget({
                consecutivoSiggy: entry.codigo_consecutivo,
                empresaNombre: entry.company,
                actividadTitulo: entry.tematica,
                requestKey: `qlog-${entry.codigo_consecutivo}-${Date.now()}`,
              });
            }}
          />
          <ModuloLogisticaTransporte
            ordenesLogistica={ordenesLogistica}
            catalogoInsumos={catalogoInsumos}
            zonasTransporte={zonasTransporte}
            onAdvanceLogisticsState={handleAdvanceLogisticsState}
            onUpdateZonaTransporte={handleUpdateZonaTransporte}
            onCreateZonaTransporte={handleCreateZonaTransporte}
            initialBodegaTarget={bodegaTarget}
            onOpenQuote={canAccessModule(currentRole, "COTIZADOR_TRI_PANEL") ? (code) => {
              const quote = cotizacionesGuardadas.find(row => row.codigo_consecutivo === code);
              if (quote) { handleLoadSavedQuoteIntoTriPanel(quote); setActiveModule("COTIZADOR_TRI_PANEL"); }
              else setOperationBanner({ tone: "warning", text: "No se encontró la propuesta relacionada en el historial actual." });
            } : undefined}
          />
        </main>
      )}

      {activeModule === "FACILITADOR_PORTAL" && canAccessModule(currentRole, "FACILITADOR_PORTAL") && (
        <main className="module-container">
          <PortalFacilitadorExterno homeSection={homeSection} accountId={currentRole==="facilitador_externo"?identity.id:undefined}
            facilitadores={currentRole === "facilitador_externo" ? facilitadores.filter(row => row.id === identity.facilitatorId) : facilitadores}
            lockedFacilitatorId={currentRole === "facilitador_externo" ? identity.facilitatorId || "" : undefined}
            agendaServicios={currentRole === "facilitador_externo" ? facilitatorAgenda : cotizacionesGuardadas}
            agendaProgramada={scheduledActivities}
            onPilaSupportUploaded={async (
              facilitadorId,
              numeroPlanilla,
              periodo,
              arlDetectada,
              soporteUrl,
              rawFile,
            ) => {
              assertAccount();
              if (currentRole === "facilitador_externo" && facilitadorId !== identity.facilitatorId) throw new Error("Solo puedes cargar tus propios soportes.");
              if (currentRole !== "facilitador_externo") requirePermission("verify_pila");
              const updated = facilitadores.map((f) =>
                f.id === facilitadorId
                  ? {
                      ...f,
                      pila_periodo: periodo,
                      numero_planilla_pila: numeroPlanilla,
                      arl_afiliada: arlDetectada,
                      soporte_pago_url: soporteUrl,
                      verificado_por_operaciones: false,
                      bloqueado_para_servicio: true,
                    }
                  : f,
              );
              const changedFac = updated.find((f) => f.id === facilitadorId);
              setFacilitadores(updated);
              const saved = await SupabaseEnterpriseRepository.saveFacilitadoresPilaState(
                updated,
                changedFac,
                currentRole === "facilitador_externo"
                  ? "facilitador_externo"
                  : currentRole === "gerencia_general"
                    ? "gerencia_general"
                    : "admin_operaciones",
                rawFile,
              );
              setOperationBanner({
                tone: saved.syncedToCloud ? "safe" : "warning",
                text: saved.syncedToCloud ? "Soporte de seguridad social guardado en Supabase. Pendiente de revisión de Operaciones." : saved.error || "Soporte de seguridad social conservado en este navegador. Pendiente de sincronización y revisión.",
              });
              if (saved.error) {
                setFacilitadores(previous=>previous.map(row=>row.id===facilitadorId&&row.soporte_pago_url===soporteUrl
                  ? facilitadores.find(original=>original.id===facilitadorId)??row : row));
                throw new Error(saved.error);
              }
            }}
            onFieldEvidenceSubmitted={async (
              consecutivo,
              facilitadorNombre,
              actaUrl,
              fotoUrl,
              observaciones,
            ) => {
              assertAccount();
              const matchedQuote = [...cotizacionesGuardadas, ...facilitatorAgenda].find(c => c.codigo_consecutivo === consecutivo);
              if (!matchedQuote) throw new Error("Selecciona una actividad registrada y asignada a este facilitador.");
              const matchedFac =
                facilitadores.find(
                  (f) => f.id === matchedQuote.facilitador_id,
                );
              if(!matchedFac)throw Error("No se pudo confirmar la persona asignada.");
              if (currentRole === "facilitador_externo" && (matchedFac.id !== identity.facilitatorId || matchedQuote.facilitador_id !== identity.facilitatorId)) throw new Error("Solo puedes registrar evidencias de tus actividades asignadas.");
              if (currentRole !== "facilitador_externo") requirePermission("audit");

              const res =
                await SupabaseEnterpriseRepository.registrarEvidenciaCampoFacilitador(
                  {
                    consecutivo,
                    empresaNombre: matchedQuote?.empresa_nombre ?? empresaNombre,
                    facilitadorId: matchedFac.id,
                    facilitadorNombre: matchedFac.nombre_completo,
                    planillaPila: matchedFac.numero_planilla_pila,
                    actaUrl,
                    fotoUrl,
                    observaciones,
                  },
                );
              setPaquetesRadicadosSura(res.paquetesActualizados);
              setCotizacionesGuardadas(res.cotizacionesActualizadas);
              if (false && consecutivo === consecutivoActual) {
                setCotizacionEstado("EJECUTADO_AUDITADO");
              }
              setOperationBanner({
                tone: res.syncedInCloud?"safe":"warning",
                text: res.syncedInCloud ? `Evidencia registrada en Supabase para ${consecutivo}. Pendiente de auditoría.` : (res.reason?res.reason+" ":"")+`Evidencia de ${consecutivo} conservada en este navegador. Pendiente de sincronizar; no está radicada ante la ARL.`,
              });
              return res.syncedInCloud;
            }}
          />
        </main>
      )}


      {activeModule === "DIRECCION_GOBERNANZA_RAG" && canAccessModule(currentRole, "DIRECCION_GOBERNANZA_RAG") && (
        <main className="module-container">
          <ModuloGobernanzaRag
            trainingDiffs={trainingDiffs}
            onReindexAllRag={handleReindexAllRag}
            isReindexingRag={isReindexingRag}
            cotizacionesGuardadas={cotizacionesGuardadas}
            consecutivoActual={consecutivoActual}
            onSeleccionarCotizacion={setConsecutivoActual}
            actorName={identity.displayName || authenticatedEmail}
            onOpenBodega={canAccessModule(currentRole, "LOGISTICA_TRANSPORTE") ? (quote) => {
              setBodegaTarget({
                consecutivoSiggy: quote.codigo_consecutivo,
                empresaNombre: quote.empresa_nombre,
                actividadTitulo: quote.tematica,
                facilitadorNombre: quote.facilitador_nombre || undefined,
                requestKey: `rag-${quote.id}-${Date.now()}`,
              });
              setActiveModule("LOGISTICA_TRANSPORTE");
            } : undefined}
          />
        </main>
      )}

      {activeModule === "USUARIOS_ACCESOS" && canAccessModule(currentRole, "USUARIOS_ACCESOS") && <UserAccessPanel identity={identity} />}
      {activeModule === "TUTORIAL" && <React.Suspense fallback={<p role="status">Cargando tutorial…</p>}><AppTutorial role={currentRole} onOpenCenter={setCenter} onNavigate={module => setActiveModule(module as ActiveModule)} /></React.Suspense>}
      </React.Suspense>
      <nav className="mobile-bottom-nav" aria-label="Navegación principal">
        {([
          ["MAPA_PROCESOS", "Mapa", "map"],
          ["COTIZADOR_TRI_PANEL", "Cotizador", "page"],
          ["LUDICA_ESTUDIO_PEDAGOGICO", "Agenda", "calendar"],
          ["OPERACIONES_PILA_AUDITORIA", "Operaciones", "tasks"],
          ["FACILITADOR_PORTAL", "Mi agenda", "person"],
        ] as const).filter(([module]) => canAccessModule(currentRole, module)).slice(0, 4).map(([module, label, icon]) =>
          <button type="button" key={module} className={activeModule === module ? "m-nav-item active" : "m-nav-item"}
            aria-current={activeModule === module ? "page" : undefined} onClick={() => setActiveModule(module)}>
            <WorkspaceIcon name={icon} />{label}
          </button>)}
        <button className="m-nav-item" type="button" onClick={() => setIsMobileSheetOpen(true)}><WorkspaceIcon name="menu"/>Menú</button>
      </nav>
      {isMobileSheetOpen && <div className="account-navigation-overlay" onClick={() => setIsMobileSheetOpen(false)}><div ref={navigationDialog} className="account-navigation-sheet" role="dialog" aria-modal="true" aria-label="Mi cuenta y navegación" onClick={event => event.stopPropagation()}><header><div><strong>{identity.displayName}</strong><p>{(identity.accesses??[currentRole]).map(r=>ROLE_LABELS[r]).join(" · ")}</p></div><button type="button" aria-label="Cerrar menú" onClick={() => setIsMobileSheetOpen(false)}>X</button></header><nav>{([ ["MAPA_PROCESOS", "Mapa de procesos"], ["COTIZADOR_TRI_PANEL", "Cotizador"], ["RECEPCION_ORDENES", "Recepción de órdenes"], ["BATCH_MASIVO_SURA", "Lotes"], ["LUDICA_ESTUDIO_PEDAGOGICO", currentRole === "tecnica_higiene" ? "Agenda · Línea B" : "Agenda y lúdica"], ["TECNICA_CONSULTORIA_SST", "Consultoría técnica"], ["OPERACIONES_PILA_AUDITORIA", "Operaciones y seguridad social"], ["LOGISTICA_TRANSPORTE", "Logística"], ["FACILITADOR_PORTAL", "Portal del facilitador"], ["DIRECCION_GOBERNANZA_RAG", "Gobernanza"], ["USUARIOS_ACCESOS", "Usuarios y accesos"], ["TUTORIAL", "Tutorial"] ] as Array<[ActiveModule, string]>).filter(([module]) => canAccessModule(currentRole, module)).map(([module, label]) => <button type="button" key={module} aria-current={activeModule === module ? "page" : undefined} onClick={() => { setActiveModule(module); setIsMobileSheetOpen(false); }}>{label}</button>)}

        <button type="button" onClick={() => { setIsMobileSheetOpen(false); openSuggestions(n => n + 1); }}>Sugerencias</button>
        <button type="button" onClick={() => { setIsMobileSheetOpen(false); setCenter("assistant"); }}>Asistente</button>
      </nav><button className="action-btn-outline" type="button" onClick={() => { setIsMobileSheetOpen(false); setShowCloudModal(true); window.scrollTo(0, 0); }}>Sincronización</button><button className="action-btn-outline" type="button" onClick={() => { setIsMobileSheetOpen(false); setShowAuthModal(true); }}>Mi cuenta</button><button className="action-btn-outline" type="button" onClick={onSignOut}>Cerrar sesión</button></div></div>}
      <SuggestionChat key={identity.id} openRequest={suggestionRequest} area={activeModule} hidden={!!center || isMobileSheetOpen || showAuthModal || showQuickSearch || showCloudModal}/>
      {!center && !isMobileSheetOpen && !showAuthModal && !showQuickSearch && !showCloudModal && (
        <button className="siggy-chat-launcher" type="button" title="Asistente personal"
          aria-label="Abrir asistente personal" aria-haspopup="dialog" onClick={()=>setCenter("assistant")}>
          <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" aria-hidden="true">
            <path d="M5 18a9 9 0 1 1 4 2l-6 1 2-3Z"/>
            <path d="M8 11.5h.1m3.9 0h.1m3.9 0h.1" strokeWidth="2.7" strokeLinecap="round"/>
          </svg>
        </button>
      )}
      {center&&<React.Suspense fallback={<p role="status">Abriendo el centro de trabajo…</p>}>
        <WorkCenter key={identity.id+":"+identity.role} identity={identity} currentModule={activeModule} start={center} quotes={cotizacionesGuardadas} events={scheduledActivities}
          onOrder={row=>{
            assertAccount();
            if(row.needs_review||!canUseLine(currentRole,row.destination==="technical"?"TECNICA_HIGIENE":"LUDICA"))return;
            if(row.destination==="technical"){
              setTechnicalFocus({id:row.project_id||"",arl:row,request:crypto.randomUUID(),tab:"operation"});
              setActiveModule("TECNICA_CONSULTORIA_SST");
            }else{
              setAgendaFocusId(null);setAgendaRequestCode(null);
              setLudicPlanFocus({orderId:row.id,code:"",request:crypto.randomUUID()});
              setActiveModule("LUDICA_ESTUDIO_PEDAGOGICO");
            }
          }}
          onQuote={(q,plan)=>{
            assertAccount();
            if(currentRole!=="gerencia_general"||!canUseLine(currentRole,q.linea_operativa))return;
            setCenter(undefined);
            if(plan)openQuoteOperations(q);
            else {handleLoadSavedQuoteIntoTriPanel(q);setActiveModule("COTIZADOR_TRI_PANEL");}
          }}
          people={facilitadores} orders={ordenesLogistica} mail={bandejaOperaciones} audits={paquetesRadicadosSura}
          onClose={()=>setCenter(undefined)} open={openWork}/>
      </React.Suspense>}
      {showQuickSearch && (
        <React.Suspense fallback={null}>
          <GlobalQuickSearch
            onClose={() => setShowQuickSearch(false)}
            role={currentRole}
            quotes={cotizacionesGuardadas}
            events={scheduledActivities}
            facilitators={currentRole === "facilitador_externo" ? facilitadores.filter(row => row.id === identity.facilitatorId) : facilitadores}
            orders={ordenesLogistica}
            onNavigateModule={(mod) => setActiveModule(mod)}
            onOpenQuote={(quote) => {
              handleLoadSavedQuoteIntoTriPanel(quote);
              setActiveModule("COTIZADOR_TRI_PANEL");
            }}
            onOpenEvent={(ev) => {
              setAgendaFocusId(ev.id);
              setAgendaRequestCode(null);
              setActiveModule("LUDICA_ESTUDIO_PEDAGOGICO");
            }}
            onOpenPerson={(person) => setSelectedWorkloadPerson(person)}
            onOpenLogistics={() => setActiveModule("LOGISTICA_TRANSPORTE")}
          />
        </React.Suspense>
      )}
      {selectedWorkloadPerson && (
        <React.Suspense fallback={null}>
          <PersonWorkloadModal
            key={selectedWorkloadPerson.id}
            person={selectedWorkloadPerson}
            onClose={() => setSelectedWorkloadPerson(null)}
            events={scheduledActivities}
            quotes={cotizacionesGuardadas}
            canSeeFinancials={canSeeFinancials}
            canEvaluate={currentRole === "gerencia_general" || currentRole === "admin_operaciones"}
            onOpenEvent={(eventId) => {
              setAgendaFocusId(eventId);
              setAgendaRequestCode(null);
              setActiveModule("LUDICA_ESTUDIO_PEDAGOGICO");
            }}
            onOpenTechnical={canAccessModule(currentRole, "TECNICA_CONSULTORIA_SST") ? openTechnicalAssignment : undefined}
            onOpenQuote={canAccessModule(currentRole, "COTIZADOR_TRI_PANEL") ? (quote) => {
              handleLoadSavedQuoteIntoTriPanel(quote);
              setActiveModule("COTIZADOR_TRI_PANEL");
            } : undefined}
            onOpenPila={canAccessModule(currentRole, "OPERACIONES_PILA_AUDITORIA") ? () => {
              setHomeSection({ section: "PILA_OCR" });
              setActiveModule("OPERACIONES_PILA_AUDITORIA");
            } : undefined}
            onOpenBilling={canAccessModule(currentRole, "OPERACIONES_PILA_AUDITORIA") ? () => {
              setHomeSection({ section: "CUENTAS_COBRO" });
              setActiveModule("OPERACIONES_PILA_AUDITORIA");
            } : undefined}
            onOpenUsers={canAccessModule(currentRole, "USUARIOS_ACCESOS") ? () => {
              setActiveModule("USUARIOS_ACCESOS");
            } : undefined}
          />
        </React.Suspense>
      )}
    </div>
  );
}

export default App;
