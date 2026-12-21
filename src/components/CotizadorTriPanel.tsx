import { DailyHistory } from "./DailyHistory";
import { ExperienceLibrary } from "./ExperienceLibrary";
import { priorSelections } from "../services/experienceLibrary";
import { transportDestinationKey, type MapLocation } from "../../supabase/functions/_shared/location.ts";
import { canUseLine, hasPermission, normalizeRole } from "../../supabase/functions/_shared/accessControl.ts";
import { QuoteBudgetPlanner } from "./QuoteBudgetPlanner";
import { ClientSheet } from "./ServiceClients";
import { LudicaQuoteQuantities } from "./LudicaQuoteQuantities";
import { newBudgetRow, type QuoteBudget, type budgetHistory } from "../services/quoteBudget";
import { CoordinateLocationPicker } from "./CoordinateLocationPicker";
import { TransportEstimate, type EstimateMode } from "./TransportEstimate";
import type { ProposalEditorTarget, ProposalGenerationFeedback } from "../types/proposal";
import { DocumentLayoutEditor } from "./DocumentLayoutEditor";
import type { DualDocumentCompilerInput } from "../../supabase/functions/_shared/pdfCompiler.ts";
import { normalizeDocumentLayout } from "../../supabase/functions/_shared/documentLayout.ts";
import { EmailField } from "./EmailField";
import { FIELD_LIMITS, nitError } from "../../supabase/functions/_shared/inputConstraints.ts";
import { bogotaTime, LudicaCalendarEvent } from "../services/ludicaCalendarService";
// ========================================================================================
// COTIZADOR TRI-PANEL CONTINUO (SISTEMA INTEGRAL SST · GOOGLE GEMINI · SUPABASE CORE)
// ========================================================================================
// Arquitectura en 3 Paneles Continuos con Progressive Disclosure en Móviles:
// - Panel 1: Inyección Paramétrica del Servicio y Reglas Tributarias (ARL SURA vs Particular)
// - Panel 2: Pipeline Multi-Agente, Cronograma Minuto a Minuto y Banco Fotográfico
// - Panel 3: Salidas Oficiales (Salida 1A Cero Precios / Salida 1B Gestor SURA / Particular)
// ========================================================================================

import React, { useEffect, useState, useRef } from "react";
import {
  ARL_OPTIONS_COLOMBIA,
  CanalCliente,
  CotizacionGuardadaRecord,
  DinamicaRagItem,
  FacilitadorConPila,
  InsumoHomologado,
  RolSistema,
  TipoActividad,
  TipoEspacio,
  ZonaTransporte,
  TipoTecnologia,
} from "../types/enterprise";
import { InventarioTechService } from "../services/inventarioTechService";
import { formatCOPCurrency } from "../lib/supabase";
import {
  ALTO_BOSQUE_TARIFF_TABLE,
  calculateCartagenaRoundTripTransport,
  type TransportVehicleMode,
} from "../services/cartagenaTransportCalculator";
import { AgentExecutionStepLog } from "../services/geminiMultiAgentEngine";
import { ProposalEditor, ProposalSummary } from "./ProposalEditor";
import { ProposalApproach, ProposalGenerationOptions, StructuredProposalDraft } from "../types/proposal";
import { sugerirInsumosConGemini, getBudgetMarketReferences, suggestBudgetOptions, suggestQuoteIdeas } from "../services/geminiProposalService";

export interface ItemGastoPresupuestado {
  id: string;
  nombre: string;
  sku?: string;
  categoria: string;
  proveedor?: string;
  cantidad: number;
  costoUnitario: number;
  incluido: boolean;
  origen: "IA" | "CATALOGO" | "MANUAL";
  justificacion?: string;
}

interface FinancialBreakdownData {
  tarifaHora: number;
  factorAforo: number;
  subtotalHonorarios: number;
  subtotalInsumos: number;
  costoTransporte: number;
  subtotalOperativo: number;
  margenPorcentaje: number;
  valorMargen: number;
  baseGravable: number;
  ivaPorcentaje: number;
  valorIva: number;
  totalPropuesta: number;
}

interface CotizadorTriPanelProps {
  currentRole: RolSistema;
  consecutivoActual: string;
  clientSession?: number;
  cotizacionesGuardadas: CotizacionGuardadaRecord[];
  catalogoDinamicas?: DinamicaRagItem[];
  onLoadSavedQuote: (cot: CotizacionGuardadaRecord) => void;
  onDeleteDraft: (code: string) => Promise<boolean>;

  canal: CanalCliente;
  setCanal: (c: CanalCliente) => void;
  nombreArl?: string;
  setNombreArl?: (arl: string) => void;
  tipoActividad: TipoActividad;
  setTipoActividad: (t: TipoActividad) => void;
  tematicaSst: string;
  setTematicaSst: (t: string) => void;
  tematicasChips: string[];
  espacio: TipoEspacio;
  setEspacio: (e: TipoEspacio) => void;
  espaciosChips: TipoEspacio[];
  aforoPersonas: number;
  setAforoPersonas: (a: number) => void;
  duracionHoras: number;
  setDuracionHoras: (d: number) => void;
  municipioZona: string;
  activityLocation: MapLocation | null;
  locationLocked?: boolean;
  onLocationChange: (place: MapLocation | null) => void;
  empresaNombre: string;
  setEmpresaNombre: (n: string) => void;
  empresaNit: string;
  setEmpresaNit: (nit: string) => void;
  contactoEmail: string;
  setContactoEmail: (email: string) => void;
  gestorSuraEmail: string;
  setGestorSuraEmail: (email: string) => void;

  facilitadores: FacilitadorConPila[];
  selectedFacilitadorId: string;
  setSelectedFacilitadorId: (id: string) => void;
  selectedFacilitador: FacilitadorConPila;

  requiereInsumos: boolean;
  setRequiereInsumos: (req: boolean) => void;
  requiereEquiposTech?: boolean;
  setRequiereEquiposTech?: (req: boolean) => void;
  tipoEquipoTech?: TipoTecnologia;
  setTipoEquipoTech?: (tipo: TipoTecnologia) => void;
  cantidadEquiposTech?: number;
  setCantidadEquiposTech?: (cant: number) => void;
  onNavigateToInventarioTech?: () => void;
  resolvedInsumos: InsumoHomologado[];
  matchedZonaTransporte: ZonaTransporte;
  costoTransportePersonalizado?: number | null;
  setCostoTransportePersonalizado?: (val: number | null) => void;

  matchedDinamica: DinamicaRagItem;
  buildDocumentInput: (orientation?: "portrait" | "landscape") => DualDocumentCompilerInput;
  proposalDraft: StructuredProposalDraft;
  quoteBudget: QuoteBudget | null;
  budgetCategories: string[];
  budgetExamples: ReturnType<typeof budgetHistory>;
  dailyHistory?: React.ReactNode;
  onNewQuote: () => void;
  quoteVersions?: React.ReactNode;
  catalogPhotos?: { count: number; loading: boolean; add: () => void };
  budgetFlow: boolean;
  budgetConfirmed: boolean;
  quoteArchived: boolean;
  budgetLocked: boolean;
  onChangeBudget: (budget: QuoteBudget) => void;
  onUpdateProposal: (patch: Partial<StructuredProposalDraft>) => void;
  onSaveManualTechnicalQuote: () => Promise<void>;
  ludicaQuantities?: React.ComponentProps<typeof LudicaQuoteQuantities>;
  generationOptions: ProposalGenerationOptions;
  onChangeGenerationOptions: (options: ProposalGenerationOptions) => void;

  isRunningPipeline: boolean;
  generationFeedback?: ProposalGenerationFeedback | null;
  draftSaveStatus?: string;
  onOpenGeminiSettings?: () => void;
  handleGenerateQuote: (options?: ProposalGenerationOptions) => void;
  agentTraceLogs: AgentExecutionStepLog[];
  sha256FirewallHash: string;
  firewallScan: { containsPrices: boolean; leakageItems: string[] };

  previewTab: "SALIDA_1A_SIN_PRECIOS" | "SALIDA_1B_FINANCIERA" | "PRESUPUESTO_GASTOS" | "TRAZA_MULTI_AGENTE" | "PAYLOAD_JSON";
  setPreviewTab: (tab: "SALIDA_1A_SIN_PRECIOS" | "SALIDA_1B_FINANCIERA" | "PRESUPUESTO_GASTOS" | "TRAZA_MULTI_AGENTE" | "PAYLOAD_JSON") => void;

  financialBreakdown: FinancialBreakdownData;
  canSeeFinancials: boolean;

  handleDispatchDualQuote: () => void;
  handleApproveAndSaveToBacklog?: () => void;
  scheduledActivity?: LudicaCalendarEvent;
  onOpenAgenda?: () => void;
  handleBinaryPdfAction: (variant: "1A" | "1B", action: "DOWNLOAD" | "OPEN", orientation?: "portrait" | "landscape") => void;
}

export const CotizadorTriPanel: React.FC<CotizadorTriPanelProps> = ({
  currentRole,
  consecutivoActual,
  clientSession,
  cotizacionesGuardadas,
  catalogoDinamicas = [],
  onLoadSavedQuote,
  onDeleteDraft,

  canal,
  setCanal,
  nombreArl = "ARL SURA",
  setNombreArl = () => {},
  tipoActividad,
  setTipoActividad,
  tematicaSst,
  setTematicaSst,
  tematicasChips,
  espacio,
  setEspacio,
  espaciosChips,
  aforoPersonas,
  setAforoPersonas,
  duracionHoras,
  setDuracionHoras,
  municipioZona,
  activityLocation,
  locationLocked = false,
  onLocationChange,
  empresaNombre,
  setEmpresaNombre,
  empresaNit,
  setEmpresaNit,
  contactoEmail,
  setContactoEmail,
  gestorSuraEmail,
  setGestorSuraEmail,

  facilitadores,
  selectedFacilitadorId,
  setSelectedFacilitadorId,
  selectedFacilitador,

  requiereInsumos,
  setRequiereInsumos,
  requiereEquiposTech,
  setRequiereEquiposTech,
  tipoEquipoTech,
  setTipoEquipoTech,
  cantidadEquiposTech,
  setCantidadEquiposTech,
  onNavigateToInventarioTech,
  resolvedInsumos,
  matchedZonaTransporte,
  costoTransportePersonalizado,
  setCostoTransportePersonalizado,

  matchedDinamica,
  buildDocumentInput,
  proposalDraft,
  dailyHistory,
  quoteBudget, budgetCategories, budgetExamples, budgetFlow, budgetConfirmed, quoteArchived, budgetLocked, onChangeBudget, onNewQuote, catalogPhotos, quoteVersions,
  onUpdateProposal, onSaveManualTechnicalQuote, ludicaQuantities,
  generationOptions,
  onChangeGenerationOptions,

  isRunningPipeline,
  generationFeedback,
  draftSaveStatus,
  onOpenGeminiSettings,
  handleGenerateQuote,
  agentTraceLogs,
  sha256FirewallHash,
  firewallScan,

  previewTab,
  setPreviewTab,

  financialBreakdown,
  canSeeFinancials,

  handleDispatchDualQuote,
  handleApproveAndSaveToBacklog,
  scheduledActivity,
  onOpenAgenda,
  handleBinaryPdfAction,
}) => {
  const normalizedRole = normalizeRole(currentRole) ?? "ludica_vivencial";
  const canUseLudica = canUseLine(normalizedRole, "LUDICA");
  const canUseTecnica = canUseLine(normalizedRole, "NO_LUDICA");
  const canUseMixta = canUseLine(normalizedRole, "MIXTA");
  const canDispatchQuote = hasPermission(normalizedRole, "dispatch");
  const visibleCotizaciones = cotizacionesGuardadas.filter((cot) => canUseLine(normalizedRole, cot.linea_operativa));
  const previousExperiences = React.useMemo(() => canUseLudica && tipoActividad === "LUDICA"
    ? priorSelections(cotizacionesGuardadas, empresaNit, consecutivoActual) : new Set<string>(),
    [canUseLudica, tipoActividad, cotizacionesGuardadas, empresaNit, consecutivoActual]);
  useEffect(() => {
    if (tipoActividad === "LUDICA" && !canUseLudica && canUseTecnica) {
      setTipoActividad("NO_LUDICA");
      setTematicaSst(tematicasChips[3] || "Consultoría Técnica SG-SST");
    } else if (tipoActividad === "NO_LUDICA" && !canUseTecnica && canUseLudica) {
      setTipoActividad("LUDICA");
      setTematicaSst(tematicasChips[0]);
    } else if (tipoActividad === "MIXTA" && !canUseMixta) {
      setTipoActividad(canUseTecnica ? "NO_LUDICA" : "LUDICA");
    }
  }, [normalizedRole, tipoActividad, canUseLudica, canUseTecnica, canUseMixta]);
  const [mobileCol, setMobileCol] = useState<1 | 2 | 3>(1);
  const [isCol1Collapsed, setIsCol1Collapsed] = useState<boolean>(false);
  const [editingAll, setEditingAll] = useState(false);
  const lastGeneration = useRef<{ code: string; options: ProposalGenerationOptions } | null>(null);
  const [editorTarget, setEditorTarget] = useState<ProposalEditorTarget | null>(null);
  useEffect(() => {
    if (!editingAll || !editorTarget) return;
    document.getElementById(editorTarget)?.focus();
    setEditorTarget(null);
  }, [editingAll, editorTarget]);
  const [showDrafts, setShowDrafts] = useState(false);
  const [deletingDraft, setDeletingDraft] = useState("");
  const [transportEditorQuote, setTransportEditorQuote] = useState<string | null>(null);
  const [transportMode, setTransportMode] = useState<EstimateMode>("route");
  const [transportIdaMode, setTransportIdaMode] = useState<TransportVehicleMode>("TAXI_APP");
  const [transportVueltaMode, setTransportVueltaMode] = useState<TransportVehicleMode>("TAXI_APP");
  const [transportNightIda, setTransportNightIda] = useState(false);
  const [transportNightVuelta, setTransportNightVuelta] = useState(false);
  const [includeVuelta, setIncludeVuelta] = useState(true);
  const [selectedBarrio, setSelectedBarrio] = useState<string>("");
  const [internalSurchargePct, setInternalSurchargePct] = useState<number>(0);
  const [customIda, setCustomIda] = useState<number | null>(null);
  const [customVuelta, setCustomVuelta] = useState<number | null>(null);

  const idaEstimate = React.useMemo(
    () =>
      calculateCartagenaRoundTripTransport(activityLocation, {
        mode: transportIdaMode,
        nightSurcharge: transportNightIda,
        destinoNombre: selectedBarrio,
        internalSurchargePct,
      }),
    [activityLocation, transportIdaMode, transportNightIda, selectedBarrio, internalSurchargePct],
  );
  const vueltaEstimate = React.useMemo(
    () =>
      calculateCartagenaRoundTripTransport(activityLocation, {
        mode: transportVueltaMode,
        nightSurcharge: transportNightVuelta,
        destinoNombre: selectedBarrio,
        internalSurchargePct,
      }),
    [activityLocation, transportVueltaMode, transportNightVuelta, selectedBarrio, internalSurchargePct],
  );
  const suggestedIda = idaEstimate
    ? idaEstimate.oneWayFare + idaEstimate.nightSurchargeRoundTrip / 2
    : Math.round(financialBreakdown.costoTransporte / 2);
  const suggestedVuelta = !includeVuelta
    ? 0
    : vueltaEstimate
      ? vueltaEstimate.returnFare + vueltaEstimate.nightSurchargeRoundTrip / 2
      : Math.max(0, financialBreakdown.costoTransporte - suggestedIda);
  const effectiveIda = customIda ?? suggestedIda;
  const effectiveVuelta = includeVuelta ? (customVuelta ?? suggestedVuelta) : 0;

  useEffect(() => {
    setCustomIda(null);
    setCustomVuelta(null);
  }, [activityLocation?.latitude, activityLocation?.longitude]);
  const drafts = visibleCotizaciones.filter(quote => quote.estado === "BORRADOR_IA");
  const shownQuotes = showDrafts ? drafts : visibleCotizaciones.slice(0, 8);
  const [generationSeconds, setGenerationSeconds] = useState(0);
  useEffect(() => {
    if (!isRunningPipeline) return;
    const started = Date.now();
    setGenerationSeconds(0);
    const timer = window.setInterval(() => setGenerationSeconds(Math.floor((Date.now() - started) / 1000)), 1000);
    return () => window.clearInterval(timer);
  }, [isRunningPipeline]);
  const enfoque = generationOptions.approach ?? "operativo";
  const customPrompt = generationOptions.instructions ?? "";
  const [quickUpdateText, setQuickUpdateText] = useState("");
  const setCustomPrompt = (instructions: string) => onChangeGenerationOptions({ ...generationOptions, instructions });

  // Estados para orientación PDF, edición en vivo y diagramación de imágenes
  const docOrientation = proposalDraft.layout?.orientation || "portrait";
  const setDocOrientation = (orientation: "portrait" | "landscape") => onUpdateProposal({ layout: { ...normalizeDocumentLayout(proposalDraft.layout), orientation } });
  const documentPanelRef = useRef<HTMLElement>(null);
  const proposalBlocked = agentTraceLogs.some((log) => log.status === "BLOCKED");

  const currentSavedQuote = cotizacionesGuardadas.find(
    (quote) => quote.codigo_consecutivo === consecutivoActual
  );
  const isCotizacionAprobada =
    currentSavedQuote?.estado === "APROBADO_LIDER" ||
    currentSavedQuote?.estado === "EJECUTADO_AUDITADO" ||
    !!scheduledActivity;

  const [mostrarGastosBorrador, setMostrarGastosBorrador] = useState(false);

  const isPresetArl = ARL_OPTIONS_COLOMBIA.includes(nombreArl as any);
  const [isCustomArl, setIsCustomArl] = useState<boolean>(() => !isPresetArl && Boolean(nombreArl));

  useEffect(() => {
    if (!nombreArl) return;
    setIsCustomArl(!ARL_OPTIONS_COLOMBIA.includes(nombreArl as any));
  }, [nombreArl, consecutivoActual]);

  const getArlEmailPlaceholder = (arl: string) => {
    const lower = (arl || "").toLowerCase();
    if (lower.includes("positiva")) return "gestor@positiva.gov.co";
    if (lower.includes("bolivar") || lower.includes("bolívar")) return "gestor@segurosbolivar.com";
    if (lower.includes("colpatria")) return "gestor@axacolpatria.co";
    if (lower.includes("colmena")) return "gestor@colmenaseguros.com";
    if (lower.includes("equidad")) return "gestor@laequidadseguros.co";
    if (lower.includes("aurora")) return "gestor@arlaurora.com";
    if (lower.includes("sura")) return "gestor@sura.com.co";
    const slug = lower.replace(/[^a-z0-9]/g, "");
    return slug ? `gestor@${slug}.com.co` : "gestor@arl.com.co";
  };

  // Equipamiento Tecnológico & Custodia Móvil (Solprosig Tech · Flutter Bridge)
  const [internalReqTech, setInternalReqTech] = useState<boolean>(false);
  const [internalTipoTech, setInternalTipoTech] = useState<TipoTecnologia>("REALIDAD_VIRTUAL");
  const [internalCantTech, setInternalCantTech] = useState<number>(2);

  const effectiveRequiereTech = requiereEquiposTech !== undefined ? requiereEquiposTech : internalReqTech;
  const handleSetRequiereTech = setRequiereEquiposTech || setInternalReqTech;

  const effectiveTipoTech = tipoEquipoTech !== undefined ? tipoEquipoTech : internalTipoTech;
  const handleSetTipoTech = setTipoEquipoTech || setInternalTipoTech;

  const effectiveCantidadTech = cantidadEquiposTech !== undefined ? cantidadEquiposTech : internalCantTech;
  const handleSetCantidadTech = setCantidadEquiposTech || setInternalCantTech;

  const [techDisponibilidad, setTechDisponibilidad] = useState<{
    disponibles: number;
    total: number;
  }>({ disponibles: 0, total: 0 });
  const [isCheckingTech, setIsCheckingTech] = useState<boolean>(false);

  useEffect(() => {
    let active = true;
    const fetchDisp = async () => {
      setIsCheckingTech(true);
      try {
        const res = await InventarioTechService.checkDisponibilidad(effectiveTipoTech);
        if (active) {
          setTechDisponibilidad({ disponibles: res.disponibles, total: res.total });
        }
      } catch {
        // Fallback seguro
      } finally {
        if (active) setIsCheckingTech(false);
      }
    };
    fetchDisp();
    const handleUpdate = () => fetchDisp();
    window.addEventListener("siggy_inventario_tech_updated", handleUpdate);
    window.addEventListener("siggy_custodias_updated", handleUpdate);
    return () => {
      active = false;
      window.removeEventListener("siggy_inventario_tech_updated", handleUpdate);
      window.removeEventListener("siggy_custodias_updated", handleUpdate);
    };
  }, [effectiveTipoTech]);

  const tematicaLower = (tematicaSst || "").toLowerCase();
  const sugiereTechAutomatica =
    tematicaLower.includes("virtual") ||
    tematicaLower.includes("vr") ||
    tematicaLower.includes("inmersiv") ||
    tematicaLower.includes("simulac") ||
    tematicaLower.includes("tablet") ||
    tematicaLower.includes("encuesta") ||
    tematicaLower.includes("batería") ||
    tematicaLower.includes("bateria");

  const proposalStatus = isRunningPipeline
    ? "Generando propuesta"
    : proposalBlocked
      ? "Requiere revisión"
      : isCotizacionAprobada
        ? "Propuesta aprobada"
        : currentSavedQuote?.estado === "DESPACHADO"
          ? "Despachada / Esperando firma"
          : agentTraceLogs.length > 0
            ? "Borrador generado"
            : currentSavedQuote
              ? "Propuesta guardada"
              : "Sin generar";

  const handleViewDocument = () => {
    setMobileCol(3);
    requestAnimationFrame(() => {
      documentPanelRef.current?.scrollIntoView({ block: "start", behavior: "auto" });
    });
  };

  const goToQuoteSection = (id: string) => {
    if (id === "datos-cotizacion") {
      setIsCol1Collapsed(false);
      setMobileCol(1);
    }
    requestAnimationFrame(() => {
      const section = document.getElementById(id);
      section?.focus({ preventScroll: true });
      section?.scrollIntoView({ block: "start" });
    });
  };

  const handleSelectEnfoque = (approach: ProposalApproach) => {
    onChangeGenerationOptions({ ...generationOptions, approach });
  };

  // Modalidad / Opciones de Materiales e Insumos en la Ficha de Costeo
  const [modalidadMateriales, setModalidadMateriales] = useState<
    "DOMICILIO_NUEVO" | "STOCK_REUTILIZABLE" | "SEDE_CLIENTE"
  >("DOMICILIO_NUEVO");

  // Materiales y Gastos interactivos (La IA propone, nosotros decidimos qué y cuánto se gasta)
  const [itemsGastos, setItemsGastos] = useState<ItemGastoPresupuestado[]>([]);
  const [isSugerirIaLoading, setIsSugerirIaLoading] = useState(false);
  const [mostrarFormNuevoGasto, setMostrarFormNuevoGasto] = useState(false);
  const [nuevoGastoNombre, setNuevoGastoNombre] = useState("");
  const [nuevoGastoCategoria, setNuevoGastoCategoria] = useState("Material");
  const [nuevoGastoCantidad, setNuevoGastoCantidad] = useState(1);
  const [nuevoGastoCostoUnitario, setNuevoGastoCostoUnitario] = useState(0);
  const [nuevoGastoProveedor, setNuevoGastoProveedor] = useState("");

  // Cuentas del Facilitador & Logística (Nosotros ponemos las cuentas)
  const [incluirHonorariosFacilitador, setIncluirHonorariosFacilitador] = useState(true);
  const [customTarifaHora, setCustomTarifaHora] = useState<number | null>(null);
  const [incluirViaticosFacilitador, setIncluirViaticosFacilitador] = useState(true);
  const [customViaticosFacilitador, setCustomViaticosFacilitador] = useState<number | null>(null);
  const [tarifaReteFuentePresupuesto, setTarifaReteFuentePresupuesto] = useState<number>(10);
  const [tarifaReteIcaPresupuesto, setTarifaReteIcaPresupuesto] = useState<number>(9.66);

  const [guardadoPresupuestoFeedback, setGuardadoPresupuestoFeedback] = useState<string | null>(null);

  // Sincronizar catálogo e insumos iniciales cuando cambie consecutivoActual, resolvedInsumos o proposalDraft.materialesSugeridosIA
  const lastBudgetConsecutivoRef = useRef<string>(consecutivoActual);
  useEffect(() => {
    const consecutivoChanged = lastBudgetConsecutivoRef.current !== consecutivoActual;
    if (consecutivoChanged) {
      lastBudgetConsecutivoRef.current = consecutivoActual;
      const savedBudget = proposalDraft.presupuestoGastos;
      setIncluirHonorariosFacilitador(true);
      setCustomTarifaHora(null);
      setIncluirViaticosFacilitador(true);
      setCustomViaticosFacilitador(null);
      setTarifaReteFuentePresupuesto(savedBudget?.tarifaReteFuente ?? 10);
      setTarifaReteIcaPresupuesto(savedBudget?.tarifaReteIca ?? 9.66);
      setGuardadoPresupuestoFeedback(null);
    }

    setItemsGastos((prev) => {
      const seedBudget = proposalDraft.presupuestoGastos?.itemsGastos;
      if (consecutivoChanged) {
        if (seedBudget?.length) return seedBudget;
      } else if (prev.length === 0 && seedBudget?.length) {
        return seedBudget;
      }
      const basePrev = consecutivoChanged ? [] : prev;
      const existingMap = new Map(basePrev.map((item) => [item.id, item]));

      const fromResolved: ItemGastoPresupuestado[] = resolvedInsumos.map((i) => {
        const existing = existingMap.get(i.sku);
        if (existing) {
          return {
            ...existing,
            cantidad: existing.cantidad,
            costoUnitario: existing.costoUnitario,
          };
        }
        return {
          id: i.sku,
          sku: i.sku,
          nombre: i.nombre_insumo,
          categoria: i.categoria || "Dinámica Vivencial",
          proveedor: i.proveedor_nombre || i.proveedor_principal || "Proveedor Homologado",
          cantidad: i.cantidad ?? Math.max(1, Math.ceil(aforoPersonas / 30)),
          costoUnitario: i.costo_unitario,
          incluido: true,
          origen: "CATALOGO",
        };
      });

      const fromIa: ItemGastoPresupuestado[] = (proposalDraft.materialesSugeridosIA ?? []).map((s) => {
        const cleanName = s.nombre_insumo || "Insumo_IA";
        const id = `IA_${cleanName.toLowerCase().replace(/\s+/g, "_")}`;
        const existing = existingMap.get(id);
        if (existing) return existing;
        return {
          id,
          nombre: cleanName,
          categoria: s.categoria || "Vivencial",
          proveedor: "Sugerido IA (Gemini)",
          cantidad: s.cantidad_sugerida ?? Math.max(1, Math.ceil(aforoPersonas / 15)),
          costoUnitario: s.costo_unitario_estimado ?? 0,
          incluido: true,
          origen: "IA",
          justificacion: s.justificacion,
        };
      });

      const manualItems = basePrev.filter((item) => item.origen === "MANUAL");
      const combined = [...fromResolved];
      for (const ia of fromIa) {
        if (!combined.some((c) => (c.nombre || "").toLowerCase().trim() === (ia.nombre || "").toLowerCase().trim())) {
          combined.push(ia);
        }
      }
      for (const m of manualItems) {
        if (!combined.some((c) => c.id === m.id)) {
          combined.push(m);
        }
      }

      return consecutivoChanged ? combined : (combined.length > 0 ? combined : prev);
    });
  }, [consecutivoActual, resolvedInsumos, proposalDraft.materialesSugeridosIA, aforoPersonas]);

  const handleSugerirMaterialesConIA = async () => {
    setIsSugerirIaLoading(true);
    try {
      const sugeridos = await sugerirInsumosConGemini({
        tematica: tematicaSst,
        aforo: aforoPersonas,
        espacio,
        duracionHoras,
        linea: tipoActividad,
      });

      const nuevosItems: ItemGastoPresupuestado[] = sugeridos.map((s, idx) => ({
        id: `IA_${Date.now()}_${idx}`,
        nombre: s.nombre_insumo,
        categoria: s.categoria || "Vivencial",
        proveedor: "Sugerido IA (Gemini)",
        cantidad: s.cantidad_sugerida || Math.max(1, Math.ceil(aforoPersonas / 15)),
        costoUnitario: s.costo_unitario_estimado || 0,
        incluido: true,
        origen: "IA",
        justificacion: s.justificacion,
      }));

      setItemsGastos((prev) => {
        const existingNames = new Set(prev.map((p) => (p.nombre || "").toLowerCase().trim()));
        const uniqueNuevos = nuevosItems.filter((n) => !existingNames.has((n.nombre || "").toLowerCase().trim()));
        return [...prev, ...uniqueNuevos];
      });

      onUpdateProposal({
        materialesSugeridosIA: sugeridos,
      });
      setGuardadoPresupuestoFeedback("Gemini generó y añadió los materiales recomendados.");
      setTimeout(() => setGuardadoPresupuestoFeedback(null), 4000);
    } catch (err) {
      console.error("Error al sugerir materiales con IA:", err);
    } finally {
      setIsSugerirIaLoading(false);
    }
  };

  const handleToggleIncluirItem = (id: string) => {
    setItemsGastos((prev) =>
      prev.map((i) => (i.id === id ? { ...i, incluido: !i.incluido } : i))
    );
  };

  const handleUpdateCantidadItem = (id: string, cantidad: number) => {
    const val = Math.max(1, isNaN(cantidad) ? 1 : cantidad);
    setItemsGastos((prev) =>
      prev.map((i) => (i.id === id ? { ...i, cantidad: val } : i))
    );
  };

  const handleUpdateCostoUnitarioItem = (id: string, costo: number) => {
    const val = Math.max(0, isNaN(costo) ? 0 : costo);
    setItemsGastos((prev) =>
      prev.map((i) => (i.id === id ? { ...i, costoUnitario: val } : i))
    );
  };

  const handleEliminarItem = (id: string) => {
    setItemsGastos((prev) => prev.filter((i) => i.id !== id));
  };

  const handleAgregarGastoManual = () => {
    if (!nuevoGastoNombre.trim()) return;
    const nuevo: ItemGastoPresupuestado = {
      id: `MANUAL_${Date.now()}`,
      nombre: nuevoGastoNombre.trim(),
      categoria: nuevoGastoCategoria || "Material",
      proveedor: nuevoGastoProveedor.trim() || "Proveedor Directo",
      cantidad: Math.max(1, nuevoGastoCantidad),
      costoUnitario: Math.max(0, nuevoGastoCostoUnitario),
      incluido: true,
      origen: "MANUAL",
    };
    setItemsGastos((prev) => [...prev, nuevo]);
    setNuevoGastoNombre("");
    setNuevoGastoProveedor("");
    setNuevoGastoCantidad(1);
    setNuevoGastoCostoUnitario(0);
    setMostrarFormNuevoGasto(false);
  };

  const handleAplicarModalidadLote = (mod: "DOMICILIO_NUEVO" | "STOCK_REUTILIZABLE" | "SEDE_CLIENTE") => {
    setModalidadMateriales(mod);
    setItemsGastos((prev) =>
      prev.map((item) => {
        let nuevoCosto = item.costoUnitario;
        const original = resolvedInsumos.find((r) => r.sku === item.sku)?.costo_unitario ?? item.costoUnitario;
        if (mod === "DOMICILIO_NUEVO") nuevoCosto = original;
        else if (mod === "STOCK_REUTILIZABLE") nuevoCosto = Math.round(original * 0.4);
        else if (mod === "SEDE_CLIENTE") nuevoCosto = 0;
        return { ...item, costoUnitario: nuevoCosto };
      })
    );
  };

  // Bloqueo manual vs Asistente IA para parámetros clave (Horas, Aforo, Espacio)
  const [paramLocked, setParamLocked] = useState<{
    duracion: boolean;
    aforo: boolean;
    espacio: boolean;
  }>({
    duracion: false,
    aforo: false,
    espacio: false,
  });

  const [isCustomTematica, setIsCustomTematica] = useState<boolean>(() => !tematicasChips.includes(tematicaSst) && tematicaSst.trim().length > 0);
  useEffect(() => {
    if (tematicaSst.trim().length > 0 && !tematicasChips.includes(tematicaSst)) {
      setIsCustomTematica(true);
    }
  }, [tematicaSst, tematicasChips]);

  const handleTextAdaptiveCheck = (text: string) => {
    if (!text) return;
    const lower = text.toLowerCase();

    // Adaptar horas si no están bloqueadas manualmente por el usuario en el menú
    if (!paramLocked.duracion) {
      const matchHours = lower.match(/\b(\d+(?:[.,]\d+)?)\s*(?:horas|hora|hrs|hr|h)\b/);
      if (matchHours?.[1]) {
        const val = parseFloat(matchHours[1].replace(",", "."));
        if (Number.isFinite(val) && val >= 0.5 && val <= 40) {
          setDuracionHoras(val);
        }
      } else if (lower.includes("media jornada") || lower.includes("medio turno") || lower.includes("4 horas")) {
        setDuracionHoras(4);
      } else if (lower.includes("jornada completa") || lower.includes("turno completo") || lower.includes("8 horas") || lower.includes("todo el día")) {
        setDuracionHoras(8);
      } else {
        const matchMins = lower.match(/\b(\d+)\s*(?:minutos|min)\b/);
        if (matchMins?.[1]) {
          const mins = parseInt(matchMins[1], 10);
          if (mins >= 30) {
            setDuracionHoras(Math.round((mins / 60) * 10) / 10);
          }
        }
      }
    }

    // Adaptar aforo si no está bloqueado manualmente por el usuario en el menú
    if (!paramLocked.aforo) {
      const matchParticipants = lower.match(/\b(\d+)\s*(?:personas|participantes|colaboradores|trabajadores|asistentes|cupos|usuarios)\b/);
      if (matchParticipants?.[1]) {
        const num = parseInt(matchParticipants[1], 10);
        if (num >= 1 && num <= 2000) {
          setAforoPersonas(num);
        }
      }
    }

    // Adaptar espacio si no está bloqueado manualmente por el usuario en el menú
    if (!paramLocked.espacio) {
      if (lower.includes("auditorio")) setEspacio("AUDITORIO");
      else if (lower.includes("cancha")) setEspacio("CANCHA");
      else if (lower.includes("cerrado") || lower.includes("salón") || lower.includes("sala")) setEspacio("CERRADO");
      else if (lower.includes("abierto") || lower.includes("aire libre") || lower.includes("patio") || lower.includes("campo")) setEspacio("ABIERTO");
      else if (lower.includes("mixto")) setEspacio("MIXTO");
    }
  };

  const generationBlocked = !budgetConfirmed || quoteArchived || isRunningPipeline;
  const exportBlocked = !budgetConfirmed && !quoteArchived;
  const submitGeneration = (options: ProposalGenerationOptions) => {
    if (generationBlocked) return;
    lastGeneration.current = { code: consecutivoActual, options };
    handleGenerateQuote(options);
    if (typeof window !== "undefined" && window.innerWidth <= 900) {
      setMobileCol(2);
    }
  };

  const handleRunPipelineWithMobileSwitch = () => submitGeneration({ ...generationOptions, approach: enfoque, instructions: customPrompt });
  const retryGeneration = () => {
    const last = lastGeneration.current;
    if (last?.code === consecutivoActual) submitGeneration(last.options);
    else handleRunPipelineWithMobileSwitch();
  };

  const generationNotice = generationFeedback ? <div className="gemini-generation-feedback" data-state={generationFeedback.state} role={generationFeedback.state === "error" ? "alert" : "status"}>
    <p>{generationFeedback.message}</p>
    {generationFeedback.state === "loading" && <small>{generationSeconds} s transcurridos · El documento se actualizará cuando la respuesta esté completa y validada.</small>}
    {generationFeedback.state === "error" && <>
      <small>Tu propuesta actual se conserva.</small>
      <div className="gemini-feedback-actions">
        {(generationFeedback.reason === "incomplete" || generationFeedback.reason === "connection") &&
          <button type="button" disabled={generationBlocked} onClick={retryGeneration}>Volver a intentar</button>}
        {(generationFeedback.reason === "incomplete" || generationFeedback.reason === "connection") && !quoteArchived && <button type="button" onClick={() => {
          setMobileCol(2);
          setEditingAll(true);
          setEditorTarget(generationFeedback.editorTarget ?? "draft-title");
        }}>{generationFeedback.editorTarget === "draft-timeline" ? "Editar cronograma" : "Editar propuesta"}</button>}
        {generationFeedback.reason === "connection" && onOpenGeminiSettings &&
          <button type="button" onClick={onOpenGeminiSettings}>Revisar conexión de Gemini</button>}
      </div>
    </>}
    {generationFeedback.state === "success" && <button type="button" onClick={handleViewDocument}>Ver documento generado ↓</button>}
  </div> : null;

  const destinationKey = transportDestinationKey(activityLocation);
  const budgetRows = quoteBudget?.rows ?? [];
  const locationTransportRows = budgetRows.flatMap((row, index) => row.kind === "transporte"
    ? [{ id: row.id, label: row.description || `Partida ${index + 1}`, quantity: row.quantity, origin: row.transportOrigin }] : []);
  const editingTransport = transportEditorQuote === consecutivoActual && !budgetLocked;
  const locationPicker = <>
    <CoordinateLocationPicker key={consecutivoActual || "borrador"} value={activityLocation} onChange={onLocationChange}
      disabled={locationLocked || (budgetFlow && budgetLocked)} focusCartagena />
    {locationLocked && <p className="text-muted">Esta propuesta ya está agendada. Modifica el lugar desde el calendario.</p>}
  </>;

  return (
    <>
      {/* BARRA SUPERIOR DE UBICACIÓN Y CONTROL DEL COTIZADOR */}
      <div className="quote-toolbar">
        {draftSaveStatus && <p className="draft-save-status" role="status" aria-live="polite">{draftSaveStatus}</p>}
        <div className="cotizador-mode-bar">
          <div className="quote-toolbar-context">
            <span>Cotización activa</span>
            <strong className="mono-code">{consecutivoActual}</strong>
          </div>

          <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
            <button
              type="button"
              className="btn-toggle-col"
              onClick={() => setIsCol1Collapsed(!isCol1Collapsed)}
              aria-controls="datos-cotizacion"
              aria-expanded={!isCol1Collapsed}
            >
              <svg width={14} height={14} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round">
                {isCol1Collapsed ? <polyline points="9 18 15 12 9 6"/> : <polyline points="15 18 9 12 15 6"/>}
              </svg>
              <span>{isCol1Collapsed ? "Mostrar Configuración" : "Ocultar Configuración"}</span>
            </button>
            <button type="button" className="action-btn-outline" disabled={isRunningPipeline} onClick={onNewQuote}>Nueva cotización</button>
            {dailyHistory}
            {catalogPhotos && <button type="button" className="action-btn-outline" disabled={catalogPhotos.loading || isRunningPipeline}
              onClick={catalogPhotos.add}>{catalogPhotos.loading ? "Cargando fotos…" : "Añadir fotos del catálogo (" + catalogPhotos.count + ")"}</button>}
            <button type="button" className="action-btn-outline" disabled={exportBlocked} onClick={handleViewDocument}>
              Ver propuesta <span aria-hidden="true">↓</span>
            </button>
          </div>
        </div>

        {budgetFlow && <nav className="quote-section-links" aria-label="Secciones de la cotización">
          <button type="button" className="action-btn-outline" onClick={() => goToQuoteSection("datos-cotizacion")}>Datos del servicio</button>
          <button type="button" className="action-btn-outline" onClick={() => goToQuoteSection("ubicacion-cotizacion")}>{canSeeFinancials ? "Ubicación y transporte" : "Ubicación de la actividad"}</button>
          {canSeeFinancials && <button type="button" className="action-btn-outline" onClick={() => goToQuoteSection("presupuesto-cotizacion")}>Presupuesto</button>}
        </nav>}

        {/* HISTORIAL RÁPIDO DE COTIZACIONES ACTIVAS */}
        <div className="quote-history-bar">
          <span className="quote-history-label">
            Recientes ({visibleCotizaciones.length})
          </span>
          <button type="button" className="action-btn-outline" aria-pressed={showDrafts}
            disabled={Boolean(deletingDraft)} onClick={() => setShowDrafts(value => !value)}>
            {showDrafts ? "Ver recientes" : `Ver borradores (${drafts.length})`}
          </button>
          <div className="quote-history-pills">
            {shownQuotes.map((cot) => (
              <div key={cot.id} className="quote-history-entry">
              <button
                type="button"
                className="history-pill-btn"
                data-active={consecutivoActual === cot.codigo_consecutivo}
                disabled={isRunningPipeline || Boolean(deletingDraft)}
                onClick={() => onLoadSavedQuote(cot)}
              >
                <span className="mono-code">{cot.codigo_consecutivo}</span>
                <span>· {(cot.empresa_nombre || "Sin empresa").slice(0, 24)}</span>
                <span className="status-pill" data-tone="safe">
                  {cot.canal === "ARL_SURA"
                    ? `${(cot.nombre_arl || "SURA").replace(/^ARL[\s_]*/i, "").slice(0, 8).toUpperCase()} 0%`
                    : "PART 19%"}
                </span>
              </button>
              {cot.estado === "BORRADOR_IA" && <button type="button" className="action-btn-outline"
                aria-label={`Eliminar borrador ${cot.codigo_consecutivo}`}
                disabled={isRunningPipeline || Boolean(deletingDraft)}
                onClick={async () => {
                  setDeletingDraft(cot.codigo_consecutivo);
                  try { await onDeleteDraft(cot.codigo_consecutivo); }
                  finally { setDeletingDraft(""); }
                }}>{deletingDraft === cot.codigo_consecutivo ? "Eliminando…" : "Eliminar borrador"}</button>}
              </div>
            ))}
            {shownQuotes.length === 0 && <span className="text-muted">
              {showDrafts ? "Aún no hay borradores en tu línea." : "Aún no hay cotizaciones guardadas en tu línea."}
            </span>}
          </div>
        </div>
      </div>

      {quoteVersions}
      <ClientSheet key={clientSession ?? consecutivoActual} code={consecutivoActual} finance={canSeeFinancials}
        quote={cotizacionesGuardadas.find(row => row.codigo_consecutivo === consecutivoActual)}
        nit={empresaNit} onUse={company => {
          setEmpresaNombre(company.name);
          setEmpresaNit(company.nit);
          setContactoEmail(company.email);
        }} />
      {ludicaQuantities && <LudicaQuoteQuantities {...ludicaQuantities} />}
      {budgetFlow && <section id="ubicacion-cotizacion" tabIndex={-1} className="quote-location-panel" aria-labelledby="quote-location-title">
        <header className="quote-budget-header">
          <h2 id="quote-location-title">{canSeeFinancials ? "Ubicación y transporte" : "Ubicación de la actividad"}</h2>
        </header>
        {(!canSeeFinancials || !editingTransport || transportMode !== "route") && locationPicker}
        {canSeeFinancials && <div className="quote-location-transport">
          <div className="quote-budget-actions">
            <button type="button" className="action-btn-outline" aria-expanded={editingTransport}
              disabled={budgetLocked || (budgetRows.length >= 100 && !locationTransportRows.length)}
              onClick={() => {
                if (!editingTransport) setTransportMode("route");
                setTransportEditorQuote(editingTransport ? null : consecutivoActual);
              }}>Estimar transporte</button>
            {locationTransportRows.length > 0 && <span>
              {locationTransportRows.length === 1 ? "1 partida de transporte en la matriz" : `${locationTransportRows.length} partidas de transporte en la matriz`}
            </span>}
          </div>
          {editingTransport && <TransportEstimate key={consecutivoActual} destination={activityLocation} destinationLocked={locationLocked}
            onDestinationChange={onLocationChange} mode={transportMode} setMode={setTransportMode}
            transportRows={locationTransportRows} canAddRow={budgetRows.length < 100}
            onApply={({ rowId, description, quantity, unitCost, transportOrigin }) => {
              const values = { description, quantity, unitCost, category: "Transporte en carro", estimate: true,
                transportOrigin, transportDestination: destinationKey || undefined, transportProvisional: destinationKey ? undefined : true as const };
              if (rowId ? !locationTransportRows.some(row => row.id === rowId) : budgetRows.length >= 100) return;
              const rows = rowId ? budgetRows.map(row => row.id === rowId ? { ...row, ...values } : row)
                : [...budgetRows, { ...newBudgetRow("transporte"), ...values }];
              onChangeBudget({ ...quoteBudget, clientAmount: quoteBudget?.clientAmount ?? null, rows, reviewed: false });
              setTransportEditorQuote(null);
            }} />}
        </div>}
      </section>}
      {!budgetConfirmed && !quoteArchived && <p className="quote-budget-gate" role="status">
        {canSeeFinancials ? "Confirma el presupuesto para habilitar la generación y exportación de la cotización."
          : "Operaciones o Dirección debe confirmar el presupuesto y generar la cotización."}
      </p>}
      {budgetFlow && canSeeFinancials && <QuoteBudgetPlanner
        key={JSON.stringify([consecutivoActual, tematicaSst, tipoActividad, aforoPersonas, espacio, duracionHoras, canal])}
        plan={quoteBudget} channel={canal} categories={budgetCategories} readOnly={budgetLocked} onChange={onChangeBudget} durationHours={duracionHoras}
        historyCount={budgetExamples.length}
        brief={generationOptions.instructions ?? ""}
        onBriefChange={instructions => onChangeGenerationOptions({ ...generationOptions, instructions })}
        getMarketReferences={() => getBudgetMarketReferences(tipoActividad, tematicaSst)}
        suggestOptions={(clientAmount, fitOnly, marketReferences) => suggestBudgetOptions({
          experienceIds: generationOptions.experienceIds,
          topic: tematicaSst, participants: aforoPersonas, hours: duracionHoras, space: espacio,
          line: tipoActividad, channel: canal, clientAmount, examples: budgetExamples, instructions: generationOptions.instructions, fitOnly, marketReferences,
          transportCost: quoteBudget ? financialBreakdown.costoTransporte : 0,
          personnelHourlyRate: quoteBudget?.personnelHourlyRate ?? null,
        })}
        suggestIdeas={(clientAmount, marketReferences) => suggestQuoteIdeas({
          experienceIds: generationOptions.experienceIds,
          topic: tematicaSst, participants: aforoPersonas, space: espacio, hours: duracionHoras,
          line: tipoActividad, instructions: generationOptions.instructions, clientAmount, marketReferences,
        })}
        chooseIdea={idea => {
          const base = [idea.title, idea.description].join(". ");
          const instructions = [generationOptions.instructions?.trim(), base].filter(Boolean).join("\n");
          if (instructions.length > FIELD_LIMITS.instructions) throw new Error("Acorta las instrucciones actuales para añadir la idea.");
          onChangeGenerationOptions({ ...generationOptions, instructions });
        }}
        suggest={clientAmount => sugerirInsumosConGemini({
          tematica: tematicaSst, aforo: aforoPersonas, espacio, duracionHoras, linea: tipoActividad, clientAmount, includeBudgetCategories: true,
        })}
      />}

      {/* STEPPER SELECTOR PARA MÓVILES */}
      <div className="mobile-panel-tabs" role="tablist" aria-label="Selector de Panel en Móvil">
        <button
          type="button"
          className={`mobile-tab-btn ${mobileCol === 1 ? "active" : ""}`}
          onClick={() => setMobileCol(1)}
          role="tab"
          aria-selected={mobileCol === 1}
        >
          <span className="m-step-badge">1</span>
          <span>1. Configuración</span>
        </button>
        <button
          type="button"
          className={`mobile-tab-btn ${mobileCol === 2 ? "active" : ""}`}
          onClick={() => setMobileCol(2)}
          role="tab"
          aria-selected={mobileCol === 2}
        >
          <span className="m-step-badge">2</span>
          <span>2. Validación IA</span>
        </button>
        <button
          type="button"
          className={`mobile-tab-btn ${mobileCol === 3 ? "active" : ""}`}
          onClick={() => setMobileCol(3)}
          role="tab"
          aria-selected={mobileCol === 3}
        >
          <span className="m-step-badge">3</span>
          <span>3. Documento</span>
        </button>
      </div>

      <main className={`tri-panel-workspace ${isCol1Collapsed ? "col1-collapsed" : ""}`}>
        {/* PANEL 1: INYECCIÓN DE PARÁMETROS */}
        <section
          id="datos-cotizacion"
          tabIndex={-1}
          className={`work-panel quote-configuration-panel ${mobileCol === 1 ? "mobile-active" : ""}`}
          aria-label="Panel 1: Inyección de Parámetros"
        >
          <div className="panel-header">
            <div>
              <span className="panel-step-badge">01 · Configuración</span>
              <h2 style={{ fontSize: 15, marginTop: 4 }}>
                Define el servicio
              </h2>
            </div>
            <span className="mono-code text-muted">{consecutivoActual}</span>
          </div>

          <div className="panel-body">
            {/* 1. EMPRESA USUARIA Y CONTACTO DE DESPACHO (ORDENADO Y ESTRUCTURADO) */}
            <div className="field-group" style={{ background: "var(--bg-surface-elevated)", padding: "16px", borderRadius: "var(--radius-card)", border: "1px solid var(--border-hairline)" }}>
              <div className="field-label" style={{ marginBottom: 10, display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <span style={{ fontWeight: 800, fontSize: 13, color: "var(--ink-primary)" }}>1. Empresa Usuaria y Contacto de Despacho</span>
                <span className="mono-code text-muted" style={{ fontSize: 10.5 }}>DATOS FISCALES &amp; ENVÍO</span>
              </div>

              <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
                <div className="email-field">
                  <label htmlFor="quote-company-name" className="field-label">
                    Razón Social de la Empresa Usuaria
                  </label>
                  <input
                    id="quote-company-name"
                    type="text"
                    list="siggy-known-companies"
                    className="input-clean"
                    value={empresaNombre}
                    maxLength={FIELD_LIMITS.company}
                    aria-label="Razón social de la empresa"
                    onChange={(e) => {
                      const nextName = e.target.value;
                      setEmpresaNombre(nextName);
                      const normalized = nextName.trim().toLowerCase();
                      if (!normalized) return;
                      const match = cotizacionesGuardadas.find(
                        (q) => q.empresa_nombre?.trim().toLowerCase() === normalized,
                      );
                      if (!match) return;
                      if (match.empresa_nit) setEmpresaNit(match.empresa_nit);
                      if (match.contacto_email) setContactoEmail(match.contacto_email);
                      if (match.gestor_sura_email) setGestorSuraEmail(match.gestor_sura_email);
                      if (match.canal) setCanal(match.canal);
                      if (match.nombre_arl) setNombreArl(match.nombre_arl);
                      if (!locationLocked && match.activity_location) {
                        onLocationChange(match.activity_location);
                      }
                    }}
                    placeholder="Escribe o elige una empresa ya cotizada…"
                  />
                  <datalist id="siggy-known-companies">
                    {Array.from(
                      new Set(
                        cotizacionesGuardadas
                          .map((q) => q.empresa_nombre?.trim())
                          .filter((name): name is string => Boolean(name)),
                      ),
                    ).map((companyName) => (
                      <option key={companyName} value={companyName} />
                    ))}
                  </datalist>
                </div>

                <div className="grid-responsive-two" style={{ gap: 12, alignItems: "start" }}>
                  <div className="email-field">
                    <label htmlFor="quote-company-nit" className="field-label">
                      NIT de la Empresa
                    </label>
                    <input
                      id="quote-company-nit"
                      type="text"
                      className="input-clean"
                      value={empresaNit}
                      maxLength={FIELD_LIMITS.nit}
                      aria-label="NIT de la empresa"
                      aria-invalid={!!nitError(empresaNit)}
                      aria-describedby="quote-nit-hint"
                      onChange={(e) => setEmpresaNit(e.target.value)}
                      placeholder="Ej. 900.123.456-7"
                    />
                    <small id="quote-nit-hint" className={nitError(empresaNit) ? "field-constraint-error" : "field-constraint-hint"}>
                      {nitError(empresaNit) || "Incluye dígito de verificación."}
                    </small>
                  </div>

                  <EmailField id="quote-company-email" label="Correo de contacto / despacho" value={contactoEmail} onChange={setContactoEmail} />
                </div>

                {canal === "ARL_SURA" && (
                  <div style={{ paddingTop: 4 }}>
                    <EmailField
                      id="quote-manager-email"
                      label={`Correo del gestor ${nombreArl || "ARL"} (Opcional)`}
                      value={gestorSuraEmail}
                      onChange={setGestorSuraEmail}
                      placeholder={getArlEmailPlaceholder(nombreArl || "ARL SURA")}
                    />
                  </div>
                )}
              </div>
            </div>

            {/* 2. PARÁMETROS TÉCNICOS Y PEDAGÓGICOS DEL SERVICIO */}
            <div
              className="field-group"
              style={{
                background: "var(--bg-surface-elevated)",
                padding: "16px",
                borderRadius: "var(--radius-card)",
                border: "1px solid var(--border-hairline)",
                marginTop: 14,
              }}
            >
              <div
                className="field-label"
                style={{
                  marginBottom: 14,
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                }}
              >
                <span style={{ fontWeight: 800, fontSize: 13, color: "var(--ink-primary)" }}>
                  2. Parámetros de la Intervención SST
                </span>
                <span className="mono-code text-muted" style={{ fontSize: 10.5 }}>
                  ALCANCE &amp; LOGÍSTICA BASE
                </span>
              </div>

              {/* 2. CANAL COMERCIAL */}
              <div className="field-group" style={{ marginTop: 0 }}>
                <div className="field-label">
                  <span>Tratamiento de la propuesta</span>
                  <span className="mono-code">
                    {canal === "ARL_SURA" ? `IVA 0% · ${nombreArl || "ARL"}` : "IVA 19% · UNIFICADO"}
                  </span>
                </div>
                <div className="segmented-canal">
                  <button
                    type="button"
                    className="canal-card-btn"
                    data-selected={canal === "ARL_SURA"}
                    data-canal="ARL_SURA"
                    onClick={() => setCanal("ARL_SURA")}
                  >
                    <strong>CONVENIO ARL</strong>
                    <span>Salida Dual (1A Cero Precios / 1B 0% IVA)</span>
                  </button>
                  <button
                    type="button"
                    className="canal-card-btn"
                    data-selected={canal === "PARTICULAR"}
                    data-canal="PARTICULAR"
                    onClick={() => setCanal("PARTICULAR")}
                  >
                    <strong>EMPRESAS Y OTROS CLIENTES</strong>
                    <span>Propuesta comercial (IVA 19%)</span>
                  </button>
                </div>

                {canal === "ARL_SURA" && (
                  <div
                    style={{
                      marginTop: 12,
                      padding: "12px",
                      background: "var(--bg-surface)",
                      borderRadius: "var(--radius-card)",
                      border: "1px solid var(--border-hairline)",
                    }}
                  >
                    <div
                      style={{
                        display: "flex",
                        justifyContent: "space-between",
                        alignItems: "center",
                        marginBottom: 10,
                      }}
                    >
                      <label
                        className="field-label"
                        style={{ margin: 0, fontSize: 11.5, fontWeight: 700, color: "var(--ink-primary)" }}
                      >
                        ARL o Aseguradora Asignada:
                      </label>
                      <span className="mono-code" style={{ fontSize: 11, color: "var(--sura-blue)", fontWeight: 700 }}>
                        {nombreArl || "Sin seleccionar"}
                      </span>
                    </div>

                    <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginBottom: isCustomArl ? 10 : 0 }}>
                      {ARL_OPTIONS_COLOMBIA.map((arl) => {
                        const isSelected = !isCustomArl && nombreArl === arl;
                        return (
                          <button
                            key={arl}
                            type="button"
                            onClick={() => {
                              setIsCustomArl(false);
                              setNombreArl(arl);
                            }}
                            className="choice-chip"
                            data-selected={isSelected}
                            style={{
                              fontSize: 11,
                              padding: "5px 12px",
                              borderRadius: 16,
                              cursor: "pointer",
                              border: isSelected
                                ? "1.5px solid var(--sura-blue)"
                                : "1px solid var(--border-subtle)",
                              background: isSelected
                                ? "var(--sura-blue)"
                                : "var(--bg-surface-elevated)",
                              color: isSelected ? "#ffffff" : "var(--ink-secondary)",
                              fontWeight: isSelected ? 700 : 500,
                              transition: "all 0.15s ease",
                            }}
                          >
                            {arl}
                          </button>
                        );
                      })}
                      <button
                        type="button"
                        onClick={() => {
                          setIsCustomArl(true);
                          if (ARL_OPTIONS_COLOMBIA.includes(nombreArl as any)) {
                            setNombreArl("");
                          }
                        }}
                        className="choice-chip"
                        data-selected={isCustomArl}
                        style={{
                          fontSize: 11,
                          padding: "5px 12px",
                          borderRadius: 16,
                          cursor: "pointer",
                          border: isCustomArl
                            ? "1.5px solid var(--sura-blue)"
                            : "1px dashed var(--border-subtle)",
                          background: isCustomArl
                            ? "rgba(0, 51, 160, 0.08)"
                            : "var(--bg-surface-elevated)",
                          color: isCustomArl ? "var(--sura-blue)" : "var(--ink-secondary)",
                          fontWeight: isCustomArl ? 700 : 500,
                        }}
                      >
                        + Otra ARL / Escribir cual...
                      </button>
                    </div>

                    {isCustomArl && (
                      <div style={{ marginTop: 8 }}>
                        <input
                          id="quote-custom-arl"
                          type="text"
                          className="input-clean"
                          placeholder="Escribe el nombre de la ARL o aseguradora..."
                          value={nombreArl}
                          maxLength={80}
                          onChange={(e) => setNombreArl(e.target.value)}
                          style={{ fontSize: 12, padding: "8px 12px", width: "100%" }}
                          autoFocus
                        />
                        <span style={{ fontSize: 10.5, color: "var(--ink-muted)", marginTop: 4, display: "block" }}>
                          Se guardará en la propuesta oficial, en el balance financiero y en la agenda operativa.
                        </span>
                      </div>
                    )}
                  </div>
                )}
              </div>

            {/* 3. LÍNEA DE SERVICIO (LISTA DESPLEGABLE LIMPIA, SIN TARJETAS DUPLICADAS) */}
            <div className="field-group">
              <div className="field-label">
                <span>3. Línea de servicio</span>
                <span className="mono-code text-muted" style={{ fontSize: 10.5 }}>
                  {canUseMixta ? "LÍNEAS A + B HABILITADAS" : canUseLudica ? "EXCLUSIVO LÍNEA A" : "EXCLUSIVO LÍNEA B"}
                </span>
              </div>
              
              <select
                className="input-clean"
                value={tipoActividad}
                onChange={(e) => {
                  const next = e.target.value as TipoActividad;
                  setTipoActividad(next);
                  if (!tematicaSst.trim() || tematicasChips.includes(tematicaSst)) {
                    if (next === "LUDICA") setTematicaSst(tematicasChips[0]);
                    else if (next === "NO_LUDICA") setTematicaSst(tematicasChips[3] || "Consultoría Técnica SG-SST");
                  }
                }}
                style={{ fontWeight: 600, width: "100%" }}
              >
                <option value="LUDICA" disabled={!canUseLudica}>Línea A: Lúdica Vivencial (Dinámicas y Talleres)</option>
                <option value="NO_LUDICA" disabled={!canUseTecnica}>Línea B: Consultoría técnica</option>
                <option value="MIXTA" disabled={!canUseMixta}>Intervención Mixta (Lúdica + Técnica)</option>
              </select>
            </div>

            {/* 4. TEMÁTICA SST (LIBRE O SUGERIDA — SIN BLOQUEOS PARA QUE LA IA PUEDA DEFINIRLA) */}
            <div className="field-group">
              <div className="field-label" style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <span>4. Temática SST (opcional si la define Gemini)</span>
                <button
                  type="button"
                  className="auth-inline-link"
                  style={{ fontSize: 11, fontWeight: 700, padding: 0 }}
                  onClick={() => setIsCustomTematica(!isCustomTematica)}
                  title="Alternar entre escritura libre con sugerencias y selector cerrado"
                >
                  {isCustomTematica ? "Ver catálogo completo" : "Escribir libre o dejar a IA"}
                </button>
              </div>

              {!isCustomTematica && tematicasChips.includes(tematicaSst) ? (
                <div style={{ display: "flex", gap: 8 }}>
                  <select
                    className="input-clean"
                    value={tematicaSst}
                    onChange={(e) => {
                      if (e.target.value === "__CUSTOM__") {
                        setIsCustomTematica(true);
                        setTematicaSst("");
                      } else {
                        setTematicaSst(e.target.value);
                        handleTextAdaptiveCheck(e.target.value);
                      }
                    }}
                    style={{ fontWeight: 600, flex: 1 }}
                  >
                    <option value="">Definida por la IA según instrucciones...</option>
                    {tematicasChips.map((tema) => (
                      <option key={tema} value={tema}>{tema}</option>
                    ))}
                    <option value="__CUSTOM__">Escribir temática libre...</option>
                  </select>
                </div>
              ) : (
                <div style={{ display: "flex", gap: 8 }}>
                  <input
                    type="text"
                    list="tematicas-sst-datalist"
                    className="input-clean"
                    value={tematicaSst}
                    onChange={(e) => {
                      setTematicaSst(e.target.value);
                      handleTextAdaptiveCheck(e.target.value);
                    }}
                    placeholder="Escribe la temática o déjala vacía para sugerencia automática…"
                    style={{ fontWeight: 600, flex: 1 }}
                  />
                  <datalist id="tematicas-sst-datalist">
                    {tematicasChips.map((tema) => (
                      <option key={tema} value={tema} />
                    ))}
                  </datalist>
                  {tematicaSst.trim() && (
                    <button
                      type="button"
                      className="action-btn-outline"
                      onClick={() => setTematicaSst("")}
                      title="Dejar que la IA proponga la temática"
                      style={{ fontSize: 11.5, padding: "0 10px", whiteSpace: "nowrap", height: 40 }}
                    >
                      Dejar a IA
                    </button>
                  )}
                </div>
              )}
            </div>

            {/* 5. AFORO DE COLABORADORES */}
            <div className="field-group">
              <div className="field-header-row">
                <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                  <span className="field-label-text">5. Aforo de Colaboradores</span>
                  {paramLocked.aforo && (
                    <button
                      type="button"
                      className="status-pill"
                      data-tone="safe"
                      style={{ fontSize: 10.5, border: "none", cursor: "pointer", display: "inline-flex", alignItems: "center", gap: 4 }}
                      onClick={() => setParamLocked((prev) => ({ ...prev, aforo: false }))}
                      title="Valor fijo · Clic para dejar en modo automático"
                    >
                      <span>Fijado en menú · Dejar a IA</span>
                    </button>
                  )}
                </div>
                <div className="number-input-badge" title="Escribe el número o ajusta el control">
                  <input
                    type="number"
                    className="input-number-inline"
                    value={aforoPersonas || ""}
                    aria-label="Número de participantes"
                    aria-describedby="quote-participants-hint"
                    aria-invalid={!Number.isInteger(aforoPersonas) || aforoPersonas < 1 || aforoPersonas > FIELD_LIMITS.participants}
                    min={1}
                    max={FIELD_LIMITS.participants}
                    step={1}
                    onChange={(e) => {
                      setAforoPersonas(Number(e.target.value));
                      setParamLocked((prev) => ({ ...prev, aforo: true }));
                    }}
                  />
                  <span className="number-unit">personas</span>
                </div>
              </div>
              <small id="quote-participants-hint" className="field-constraint-hint">Entre 1 y {FIELD_LIMITS.participants} personas · Solo números enteros.</small>
              <div className="stepper-touch-row">
                <button
                  type="button"
                  className="mobile-stepper-btn stepper-btn"
                  onClick={() => {
                    setAforoPersonas(Math.max(1, aforoPersonas - 1));
                    setParamLocked((prev) => ({ ...prev, aforo: true }));
                  }}
                  aria-label="Disminuir aforo 1 persona"
                  title="Disminuir 1 persona"
                >
                  −
                </button>
                <input
                  type="range"
                  className="ergonomic-slider slider-input"
                  min={1}
                  max={300}
                  step={1}
                  value={Math.min(300, Math.max(1, aforoPersonas))}
                  onChange={(e) => {
                    setAforoPersonas(Number(e.target.value));
                    setParamLocked((prev) => ({ ...prev, aforo: true }));
                  }}
                />
                <button
                  type="button"
                  className="mobile-stepper-btn stepper-btn"
                  onClick={() => {
                    setAforoPersonas(Math.min(FIELD_LIMITS.participants, aforoPersonas + 1));
                    setParamLocked((prev) => ({ ...prev, aforo: true }));
                  }}
                  aria-label="Aumentar aforo 1 persona"
                  title="Aumentar 1 persona"
                >
                  +
                </button>
              </div>
              <div className="quick-presets-row">
                <span className="presets-label">Rápidos:</span>
                {[15, 25, 35, 50, 100, 200].map((num) => (
                  <button
                    key={num}
                    type="button"
                    className={`preset-pill ${aforoPersonas === num ? "active" : ""}`}
                    onClick={() => {
                      setAforoPersonas(num);
                      setParamLocked((prev) => ({ ...prev, aforo: true }));
                    }}
                  >
                    {num}
                  </button>
                ))}
              </div>
            </div>

            {/* 6. DURACIÓN DE LA INTERVENCIÓN */}
            <div className="field-group">
              <div className="field-header-row">
                <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                  <span className="field-label-text">6. Duración de la Intervención</span>
                  {paramLocked.duracion && (
                    <button
                      type="button"
                      className="status-pill"
                      data-tone="safe"
                      style={{ fontSize: 10.5, border: "none", cursor: "pointer", display: "inline-flex", alignItems: "center", gap: 4 }}
                      onClick={() => setParamLocked((prev) => ({ ...prev, duracion: false }))}
                      title="Valor fijo · Clic para dejar en modo automático"
                    >
                      <span>Fijado en menú · Dejar a IA</span>
                    </button>
                  )}
                </div>
                <div className="number-input-badge" title="Duración en horas (ej. 2 o 4.5)">
                  <input
                    type="number"
                    className="input-number-inline"
                    value={duracionHoras || ""}
                    aria-label="Duración en horas"
                    aria-describedby="quote-duration-hint"
                    aria-invalid={!Number.isFinite(duracionHoras) || duracionHoras < FIELD_LIMITS.minHours || duracionHoras > FIELD_LIMITS.maxHours}
                    min={0.5}
                    max={FIELD_LIMITS.maxHours}
                    step="any"
                    onChange={(e) => {
                      setDuracionHoras(Number(e.target.value));
                      setParamLocked((prev) => ({ ...prev, duracion: true }));
                    }}
                  />
                  <span className="number-unit">horas</span>
                </div>
              </div>
              <small id="quote-duration-hint" className="field-constraint-hint">Entre {FIELD_LIMITS.minHours} y {FIELD_LIMITS.maxHours} horas · Admite decimales.</small>
              <div className="stepper-touch-row">
                <button
                  type="button"
                  className="mobile-stepper-btn stepper-btn"
                  onClick={() => {
                    setDuracionHoras(Math.max(0.5, Math.round((duracionHoras - 0.5) * 10) / 10));
                    setParamLocked((prev) => ({ ...prev, duracion: true }));
                  }}
                  aria-label="Disminuir 30 min"
                  title="Disminuir 30 min"
                >
                  −
                </button>
                <input
                  type="range"
                  className="ergonomic-slider slider-input"
                  min={0.5}
                  max={12}
                  step={0.5}
                  value={Math.min(12, Math.max(0.5, duracionHoras))}
                  onChange={(e) => {
                    setDuracionHoras(Number(e.target.value));
                    setParamLocked((prev) => ({ ...prev, duracion: true }));
                  }}
                />
                <button
                  type="button"
                  className="mobile-stepper-btn stepper-btn"
                  onClick={() => {
                    setDuracionHoras(Math.min(FIELD_LIMITS.maxHours, Math.round((duracionHoras + 0.5) * 10) / 10));
                    setParamLocked((prev) => ({ ...prev, duracion: true }));
                  }}
                  aria-label="Aumentar 30 min"
                  title="Aumentar 30 min"
                >
                  +
                </button>
              </div>
              <div className="quick-presets-row">
                <span className="presets-label">Rápidos:</span>
                {[
                  { label: "1h", val: 1 },
                  { label: "2h", val: 2 },
                  { label: "3h", val: 3 },
                  { label: "4h (Media J.)", val: 4 },
                  { label: "8h (Completa)", val: 8 },
                ].map((p) => (
                  <button
                    key={p.val}
                    type="button"
                    className={`preset-pill ${duracionHoras === p.val ? "active" : ""}`}
                    onClick={() => {
                      setDuracionHoras(p.val);
                      setParamLocked((prev) => ({ ...prev, duracion: true }));
                    }}
                  >
                    {p.label}
                  </button>
                ))}
              </div>
            </div>

            {/* 7. TIPO DE ESPACIO LOCATIVO */}
            <div className="field-group">
              <div className="field-label">
                <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                  <span>7. Tipo de Espacio Locativo</span>
                  {paramLocked.espacio && (
                    <button
                      type="button"
                      className="status-pill"
                      data-tone="safe"
                      style={{ fontSize: 10.5, border: "none", cursor: "pointer", display: "inline-flex", alignItems: "center", gap: 4 }}
                      onClick={() => setParamLocked((prev) => ({ ...prev, espacio: false }))}
                      title="Valor fijo · Clic para dejar en modo automático"
                    >
                      <span>Fijado en menú · Dejar a IA</span>
                    </button>
                  )}
                </div>
              </div>
              <div className="chip-cloud">
                {espaciosChips.map((esp) => (
                  <button
                    key={esp}
                    type="button"
                    className="interactive-chip"
                    data-active={espacio === esp}
                    onClick={() => {
                      setEspacio(esp);
                      setParamLocked((prev) => ({ ...prev, espacio: true }));
                    }}
                  >
                    {esp}
                  </button>
                ))}
              </div>
            </div>

            {/* 8. UBICACIÓN EN CARTAGENA & TARIFA TRANSPORTE */}
            {!budgetFlow && <div className="field-group">
              <div className="field-label">
                <span>8. Ubicación en Cartagena &amp; Logística de Transporte</span>
              </div>
              {locationPicker}
              <p className="text-muted" style={{ fontSize: 12, marginTop: 4 }}>Ubicación seleccionada en tiempo real: <strong>{municipioZona || "Selecciona el punto en el mapa de Cartagena"}</strong></p>
              {municipioZona && !matchedZonaTransporte.id && canSeeFinancials && !budgetFlow && <p className="text-muted" style={{ fontSize: 12 }}>Recorrido seleccionado en el mapa en tiempo real desde Base Alto Bosque. Ajusta barrio, recargo interno o tarifa directamente abajo si aplica.</p>}

              {/* TARIFA DE TRANSPORTE SEPARADA EN IDA Y VUELTA DESDE BASE ALTO BOSQUE (SOLPROSIG) */}
              {canSeeFinancials && !budgetFlow && (
              <div style={{ background: "var(--bg-surface-subtle)", padding: "12px 14px", borderRadius: "var(--radius-subtle)", border: "1px solid var(--border-hairline)", marginTop: 10, display: "grid", gap: 10 }}>
                <div className="field-label" style={{ marginBottom: 0, display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8 }}>
                  <span>Transporte separado: Ida y Vuelta (Base Alto Bosque)</span>
                  <strong style={{ color: "var(--sura-blue)", fontSize: 15 }}>
                    Total: {formatCOPCurrency(financialBreakdown.costoTransporte)}
                  </strong>
                </div>

                {/* SELECTOR DE BARRIO / SECTOR DEL TARIFARIO ALTO BOSQUE + RECARGO INTERNO (%) */}
                <div style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr) 128px", gap: 8, alignItems: "end" }}>
                  <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 11.5, fontWeight: 600 }}>
                    <span>Barrio / sector (Tarifario Interno Alto Bosque · Zonas 1–11)</span>
                    <input
                      type="text"
                      list="alto-bosque-destinos"
                      className="input-clean"
                      style={{ fontSize: 12.5, height: 34, padding: "4px 8px" }}
                      placeholder="Ej. Mamonal, Manga, Bocagrande, Trece de Junio, Barú..."
                      value={selectedBarrio}
                      onChange={(e) => {
                        const nextBarrio = e.target.value;
                        setSelectedBarrio(nextBarrio);
                        setCustomIda(null);
                        setCustomVuelta(null);
                        const nextIdaEst = calculateCartagenaRoundTripTransport(activityLocation, {
                          mode: transportIdaMode,
                          nightSurcharge: transportNightIda,
                          destinoNombre: nextBarrio,
                          internalSurchargePct,
                        });
                        const nextVueltaEst = calculateCartagenaRoundTripTransport(activityLocation, {
                          mode: transportVueltaMode,
                          nightSurcharge: transportNightVuelta,
                          destinoNombre: nextBarrio,
                          internalSurchargePct,
                        });
                        if (nextIdaEst && setCostoTransportePersonalizado) {
                          const nextI = nextIdaEst.oneWayFare + nextIdaEst.nightSurchargeRoundTrip / 2;
                          const nextV = includeVuelta && nextVueltaEst
                            ? nextVueltaEst.returnFare + nextVueltaEst.nightSurchargeRoundTrip / 2
                            : 0;
                          setCostoTransportePersonalizado(nextI + nextV);
                        }
                      }}
                    />
                    <datalist id="alto-bosque-destinos">
                      {ALTO_BOSQUE_TARIFF_TABLE.map((row) => (
                        <option key={`${row.zona}-${row.destino}`} value={row.destino}>
                          {row.zona} · Ida {formatCOPCurrency(row.tarifaIda)} / Vuelta {formatCOPCurrency(row.tarifaVuelta)}
                        </option>
                      ))}
                    </datalist>
                  </label>
                  <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 11.5, fontWeight: 600 }}>
                    <span>Recargo interno (%)</span>
                    <input
                      type="number"
                      className="input-clean"
                      style={{ fontSize: 12.5, height: 34, padding: "4px 8px", fontWeight: 700 }}
                      min={0}
                      max={100}
                      step={1}
                      value={internalSurchargePct}
                      onChange={(e) => {
                        const nextPct = Math.max(0, Math.min(100, Number(e.target.value) || 0));
                        setInternalSurchargePct(nextPct);
                        setCustomIda(null);
                        setCustomVuelta(null);
                        const nextIdaEst = calculateCartagenaRoundTripTransport(activityLocation, {
                          mode: transportIdaMode,
                          nightSurcharge: transportNightIda,
                          destinoNombre: selectedBarrio,
                          internalSurchargePct: nextPct,
                        });
                        const nextVueltaEst = calculateCartagenaRoundTripTransport(activityLocation, {
                          mode: transportVueltaMode,
                          nightSurcharge: transportNightVuelta,
                          destinoNombre: selectedBarrio,
                          internalSurchargePct: nextPct,
                        });
                        if (nextIdaEst && setCostoTransportePersonalizado) {
                          const nextI = nextIdaEst.oneWayFare + nextIdaEst.nightSurchargeRoundTrip / 2;
                          const nextV = includeVuelta && nextVueltaEst
                            ? nextVueltaEst.returnFare + nextVueltaEst.nightSurchargeRoundTrip / 2
                            : 0;
                          setCostoTransportePersonalizado(nextI + nextV);
                        }
                      }}
                    />
                  </label>
                </div>

                {idaEstimate && (
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 6, fontSize: 12 }}>
                    <strong style={{ color: "var(--ink-primary)" }}>
                      {idaEstimate.matchedTariff
                        ? `${idaEstimate.matchedTariff.zona} · ${idaEstimate.matchedTariff.destino}${idaEstimate.distanceOneWayKm > 0 ? ` (${idaEstimate.distanceOneWayKm} km)` : ""}`
                        : `Distancia orientativa: ${idaEstimate.distanceOneWayKm} km por trayecto (${includeVuelta ? `${idaEstimate.distanceRoundTripKm} km I/V` : `${idaEstimate.distanceOneWayKm} km solo ida`})`}
                    </strong>
                    <span className="status-pill" data-tone="safe" style={{ fontSize: 10.5 }}>
                      {idaEstimate.matchedTariff ? "Tarifario interno Alto Bosque" : "Estimación por proximidad"}
                    </span>
                  </div>
                )}

                <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: 10 }}>
                  {/* TARJETA 1: IDA */}
                  <div
                    style={{
                      padding: "10px 12px",
                      borderRadius: 8,
                      background: "var(--bg-surface, #fff)",
                      border: "1px solid var(--border-hairline)",
                      display: "grid",
                      gap: 7,
                      fontSize: 12,
                    }}
                  >
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                      <strong style={{ color: "#0f766e" }}>1. Trayecto de IDA</strong>
                      <span className="text-muted" style={{ fontSize: 11 }}>Alto Bosque → Destino</span>
                    </div>
                    <select
                      className="input-clean"
                      style={{ fontSize: 12, height: 34, padding: "4px 8px" }}
                      value={transportIdaMode}
                      onChange={(e) => {
                        const nextMode = e.target.value as TransportVehicleMode;
                        setTransportIdaMode(nextMode);
                        setCustomIda(null);
                        const nextEst = calculateCartagenaRoundTripTransport(activityLocation, {
                          mode: nextMode,
                          nightSurcharge: transportNightIda,
                          destinoNombre: selectedBarrio,
                          internalSurchargePct,
                        });
                        if (nextEst && setCostoTransportePersonalizado) {
                          const nextIda = nextEst.oneWayFare + nextEst.nightSurchargeRoundTrip / 2;
                          setCostoTransportePersonalizado(nextIda + effectiveVuelta);
                        }
                      }}
                      aria-label="Modalidad de transporte ida"
                    >
                      <option value="TAXI_APP">Taxi / App (Auxiliar o Facilitador)</option>
                      <option value="MOTO_AUXILIAR">Moto / Diligencia auxiliar</option>
                      <option value="VAN_EQUIPOS">Vehículo / Van con equipos SST</option>
                    </select>
                    <label style={{ display: "inline-flex", alignItems: "center", gap: 5, fontSize: 11.5, cursor: "pointer" }}>
                      <input
                        type="checkbox"
                        checked={transportNightIda}
                        onChange={(e) => {
                          const nextNight = e.target.checked;
                          setTransportNightIda(nextNight);
                          setCustomIda(null);
                          const nextEst = calculateCartagenaRoundTripTransport(activityLocation, {
                            mode: transportIdaMode,
                            nightSurcharge: nextNight,
                            destinoNombre: selectedBarrio,
                            internalSurchargePct,
                          });
                          if (nextEst && setCostoTransportePersonalizado) {
                            const nextIda = nextEst.oneWayFare + nextEst.nightSurchargeRoundTrip / 2;
                            setCostoTransportePersonalizado(nextIda + effectiveVuelta);
                          }
                        }}
                      />
                      Nocturno ida (7 p.m. – 5 a.m.)
                    </label>
                    <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 11.5, fontWeight: 600 }}>
                      <span>Valor exacto IDA (COP)</span>
                      <input
                        type="number"
                        className="input-clean"
                        style={{ fontWeight: 700, fontSize: 13.5 }}
                        step={500}
                        min={0}
                        value={effectiveIda}
                        onChange={(e) => {
                          const val = Math.max(0, Number(e.target.value) || 0);
                          setCustomIda(val);
                          setCostoTransportePersonalizado?.(val + effectiveVuelta);
                        }}
                      />
                    </label>
                  </div>

                  {/* TARJETA 2: VUELTA */}
                  <div
                    style={{
                      padding: "10px 12px",
                      borderRadius: 8,
                      background: "var(--bg-surface, #fff)",
                      border: "1px solid var(--border-hairline)",
                      opacity: includeVuelta ? 1 : 0.65,
                      display: "grid",
                      gap: 7,
                      fontSize: 12,
                    }}
                  >
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 6 }}>
                      <strong style={{ color: "#1d4ed8" }}>2. Trayecto de VUELTA</strong>
                      <label style={{ display: "inline-flex", alignItems: "center", gap: 4, fontSize: 11, cursor: "pointer" }}>
                        <input
                          type="checkbox"
                          checked={includeVuelta}
                          onChange={(e) => {
                            const nextInc = e.target.checked;
                            setIncludeVuelta(nextInc);
                            const nextVuelta = nextInc ? (customVuelta ?? (vueltaEstimate ? vueltaEstimate.returnFare + vueltaEstimate.nightSurchargeRoundTrip / 2 : suggestedIda)) : 0;
                            setCostoTransportePersonalizado?.(effectiveIda + nextVuelta);
                          }}
                        />
                        Destino → Alto Bosque
                      </label>
                    </div>
                    <select
                      className="input-clean"
                      style={{ fontSize: 12, height: 34, padding: "4px 8px" }}
                      disabled={!includeVuelta}
                      value={transportVueltaMode}
                      onChange={(e) => {
                        const nextMode = e.target.value as TransportVehicleMode;
                        setTransportVueltaMode(nextMode);
                        setCustomVuelta(null);
                        const nextEst = calculateCartagenaRoundTripTransport(activityLocation, {
                          mode: nextMode,
                          nightSurcharge: transportNightVuelta,
                          destinoNombre: selectedBarrio,
                          internalSurchargePct,
                        });
                        if (nextEst && includeVuelta && setCostoTransportePersonalizado) {
                          const nextV = nextEst.returnFare + nextEst.nightSurchargeRoundTrip / 2;
                          setCostoTransportePersonalizado(effectiveIda + nextV);
                        }
                      }}
                      aria-label="Modalidad de transporte vuelta"
                    >
                      <option value="TAXI_APP">Taxi / App (Auxiliar o Facilitador)</option>
                      <option value="MOTO_AUXILIAR">Moto / Diligencia auxiliar</option>
                      <option value="VAN_EQUIPOS">Vehículo / Van con equipos SST</option>
                    </select>
                    <label style={{ display: "inline-flex", alignItems: "center", gap: 5, fontSize: 11.5, cursor: includeVuelta ? "pointer" : "not-allowed" }}>
                      <input
                        type="checkbox"
                        disabled={!includeVuelta}
                        checked={transportNightVuelta}
                        onChange={(e) => {
                          const nextNight = e.target.checked;
                          setTransportNightVuelta(nextNight);
                          setCustomVuelta(null);
                          const nextEst = calculateCartagenaRoundTripTransport(activityLocation, {
                            mode: transportVueltaMode,
                            nightSurcharge: nextNight,
                            destinoNombre: selectedBarrio,
                            internalSurchargePct,
                          });
                          if (nextEst && includeVuelta && setCostoTransportePersonalizado) {
                            const nextV = nextEst.returnFare + nextEst.nightSurchargeRoundTrip / 2;
                            setCostoTransportePersonalizado(effectiveIda + nextV);
                          }
                        }}
                      />
                      Nocturno vuelta (7 p.m. – 5 a.m.)
                    </label>
                    <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 11.5, fontWeight: 600 }}>
                      <span>Valor exacto VUELTA (COP)</span>
                      <input
                        type="number"
                        className="input-clean"
                        style={{ fontWeight: 700, fontSize: 13.5 }}
                        step={500}
                        min={0}
                        disabled={!includeVuelta}
                        value={effectiveVuelta}
                        onChange={(e) => {
                          const val = Math.max(0, Number(e.target.value) || 0);
                          setCustomVuelta(val);
                          setCostoTransportePersonalizado?.(effectiveIda + val);
                        }}
                      />
                    </label>
                  </div>
                </div>

                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8, paddingTop: 4, borderTop: "1px solid var(--border-hairline)" }}>
                  <div style={{ fontSize: 12 }}>
                    Ida <strong>{formatCOPCurrency(effectiveIda)}</strong> + Vuelta <strong>{formatCOPCurrency(effectiveVuelta)}</strong> ={" "}
                    <strong style={{ color: "#0f766e" }}>{formatCOPCurrency(effectiveIda + effectiveVuelta)}</strong>
                  </div>
                  <div style={{ display: "flex", gap: 6 }}>
                    {setCostoTransportePersonalizado && (
                      <button
                        type="button"
                        className="action-btn-outline"
                        style={{ fontSize: 11.5, padding: "4px 10px" }}
                        onClick={() => {
                          setCustomIda(null);
                          setCustomVuelta(null);
                          setCostoTransportePersonalizado(suggestedIda + suggestedVuelta);
                        }}
                      >
                        Aplicar sugerido ({formatCOPCurrency(suggestedIda + suggestedVuelta)})
                      </button>
                    )}
                    {costoTransportePersonalizado !== null && costoTransportePersonalizado !== undefined && setCostoTransportePersonalizado && (
                      <button
                        type="button"
                        className="action-btn-outline"
                        style={{ fontSize: 11.5, padding: "4px 10px" }}
                        onClick={() => {
                          setCustomIda(null);
                          setCustomVuelta(null);
                          setCostoTransportePersonalizado(null);
                        }}
                      >
                        Restablecer
                      </button>
                    )}
                  </div>
                </div>
                {idaEstimate && (
                  <div className="text-muted" style={{ fontSize: 11 }}>
                    {idaEstimate.referenceNote}
                  </div>
                )}
              </div>
              )}
            </div>}
          </div>

            {/* Recursos de cotizaciones anteriores */}
            {!budgetFlow && <div
              className="field-group"
              style={{
                background: "var(--bg-surface-elevated)",
                padding: "16px",
                borderRadius: "var(--radius-card)",
                border: "1px solid var(--border-hairline)",
                marginTop: 14,
              }}
            >
              <div
                className="field-label"
                style={{
                  marginBottom: 12,
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                }}
              >
                <span style={{ fontWeight: 800, fontSize: 13, color: "var(--ink-primary)" }}>
                  3. Recursos de Campo y Despacho Logístico
                </span>
                <span className="mono-code text-muted" style={{ fontSize: 10.5 }}>
                  FACILITADOR &amp; INSUMOS
                </span>
              </div>

              {/* 9. ASIGNACIÓN DE FACILITADOR (FILTRO PILA) */}
              <div className="field-group" style={{ marginTop: 0, marginBottom: 12 }}>
                <div className="field-label">
                  <span>Asignación de Facilitador (Filtro PILA)</span>
                  <span
                    className={`status-pill ${selectedFacilitador.id && !selectedFacilitador.verificado_por_operaciones ? "pulse-danger" : ""}`}
                    data-tone={!selectedFacilitador.id ? "neutral" : selectedFacilitador.verificado_por_operaciones ? "safe" : "danger"}
                  >
                    {!selectedFacilitador.id ? (
                      <span>SIN ASIGNAR</span>
                    ) : selectedFacilitador.verificado_por_operaciones ? (
                      <span style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
                        <svg width={11} height={11} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.5}><polyline points="20 6 9 17 4 12"/></svg>
                        <span>PILA VERIFICADA</span>
                      </span>
                    ) : (
                      <span style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
                        <svg width={11} height={11} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.5}><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
                        <span>BLOQUEADO SIN PILA</span>
                      </span>
                    )}
                  </span>
                </div>
                <select
                  className="input-clean"
                  value={selectedFacilitadorId}
                  onChange={(e) => setSelectedFacilitadorId(e.target.value)}
                >
                  <option value="">Selecciona un facilitador registrado</option>
                  {facilitadores.map((f) => (
                    <option key={f.id} value={f.id}>
                      {f.verificado_por_operaciones ? "[APTO PILA] " : "[BLOQUEADO PILA] "}
                      {f.nombre_completo}
                    </option>
                  ))}
                </select>

                {/* TARJETA DINÁMICA DE ESTADO PILA */}
                {selectedFacilitador.id ? (
                  <div style={{ marginTop: 8, padding: "10px 12px", background: selectedFacilitador.verificado_por_operaciones ? "rgba(16,185,129,0.06)" : "#fef2f2", border: `1px solid ${selectedFacilitador.verificado_por_operaciones ? "rgba(16,185,129,0.3)" : "#f87171"}`, borderRadius: 6 }}>
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                      <strong style={{ fontSize: 12.5, color: selectedFacilitador.verificado_por_operaciones ? "var(--ink-primary)" : "#b91c1c" }}>
                        {selectedFacilitador.nombre_completo}
                      </strong>
                      <span className="mono-code" style={{ fontSize: 10.5, fontWeight: 700, color: selectedFacilitador.verificado_por_operaciones ? "#065f46" : "#b91c1c" }}>
                        {selectedFacilitador.numero_planilla_pila || "Sin planilla registrada"}
                      </span>
                    </div>
                    <div style={{ fontSize: 11.5, color: selectedFacilitador.verificado_por_operaciones ? "var(--ink-secondary)" : "#7f1d1d", marginTop: 3 }}>
                      {selectedFacilitador.eps_afiliada || "EPS sin registrar"} · {selectedFacilitador.arl_afiliada || "ARL sin registrar"} · {selectedFacilitador.verificado_por_operaciones ? `Verificación registrada para ${selectedFacilitador.pila_periodo}` : "Sin aporte verificado"}
                    </div>
                  </div>
                ) : (
                  <div style={{ marginTop: 8, padding: "8px 12px", background: "var(--bg-surface-subtle)", border: "1px dashed var(--border-hairline)", borderRadius: 6, fontSize: 11.5, color: "var(--ink-muted)" }}>
                    Elige un facilitador para validar su PILA y calcular honorarios.
                  </div>
                )}
              </div>

              {/* INSUMOS A DOMICILIO INTERACTIVO & HOMOLOGADO (DISEÑO LIMPIO SIN DESBORDES) */}
              <div className="card-info" style={{ marginBottom: 0, padding: "12px 14px", borderRadius: "var(--radius-subtle)", border: "1px solid var(--border-hairline)", background: "var(--bg-surface)" }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 6 }}>
                  <label style={{ display: "flex", alignItems: "center", gap: 8, fontWeight: 700, fontSize: 13, cursor: "pointer", margin: 0 }}>
                    <input
                      type="checkbox"
                      checked={requiereInsumos}
                      onChange={(e) => setRequiereInsumos(e.target.checked)}
                      style={{ width: 16, height: 16, accentColor: "var(--sura-blue)", cursor: "pointer" }}
                    />
                    <span>Kit de Insumos a Domicilio</span>
                  </label>
                  <span
                    className="status-pill"
                    data-tone={requiereInsumos ? "safe" : "neutral"}
                    style={{ fontSize: 11, fontWeight: 700, cursor: "pointer" }}
                    onClick={() => setRequiereInsumos(!requiereInsumos)}
                    title="Haz clic para alternar inclusión de kit"
                  >
                    {requiereInsumos ? (
                      <span style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
                        <svg width={11} height={11} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.5}><polyline points="20 6 9 17 4 12"/></svg>
                        <span>KIT HOMOLOGADO</span>
                      </span>
                    ) : (
                      <span>SIN DESPACHO</span>
                    )}
                  </span>
                </div>

                <div style={{ fontSize: 13, fontWeight: 700, marginTop: 4 }}>
                  Kit Metodológico de {tematicaSst} ({requiereInsumos ? "Alto Impacto" : "No Requerido"})
                </div>
                <div style={{ fontSize: 12, color: "var(--ink-secondary)", marginTop: 2 }}>
                  {requiereInsumos
                    ? (resolvedInsumos.length > 0
                        ? resolvedInsumos.map((i) => `${i.cantidad}x ${i.nombre_insumo}`).join(", ") + " despachados con anticipación a sede."
                        : "Insumos homologados despachados con anticipación a la sede.")
                    : "La empresa usuaria o el facilitador proveerán insumos básicos en sede."}
                </div>

                {/* ACCIONES Y COSTO DEL KIT (DISEÑO LIMPIO Y ACOTADO) */}
                {(canSeeFinancials || requiereInsumos) && (
                <div style={{ marginTop: 10, paddingTop: 10, borderTop: "1px solid var(--border-subtle)", display: "flex", flexDirection: "column", gap: 8 }}>
                  {canSeeFinancials && (
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
                    <label style={{ fontSize: 11.5, fontWeight: 700, color: "var(--ink-secondary)", margin: 0 }}>
                      Costo Kit Homologado:
                    </label>
                    <div style={{ position: "relative", width: 120, flexShrink: 0 }}>
                      <span style={{ position: "absolute", left: 8, top: "50%", transform: "translateY(-50%)", fontWeight: 700, color: "var(--ink-secondary)", fontSize: 12 }}>$</span>
                      <input
                        type="text"
                        className="input-clean"
                        style={{ paddingLeft: 20, paddingRight: 8, height: 30, fontSize: 12.5, fontWeight: 700, textAlign: "right", width: "100%", boxSizing: "border-box", borderRadius: 6, border: "1px solid var(--border-subtle)", background: "var(--surface-primary)" }}
                        value={requiereInsumos ? financialBreakdown.subtotalInsumos.toLocaleString("es-CO") : "0"}
                        readOnly
                      />
                    </div>
                  </div>
                  )}
                  {requiereInsumos && (
                    <div style={{ display: "flex", gap: 6, flexDirection: "column" }}>
                      <button
                        type="button"
                        className="btn-micro"
                        style={{ width: "100%", height: 32, fontSize: 11, border: "1px solid rgba(0, 51, 160, 0.3)", borderRadius: 6, background: "linear-gradient(135deg, rgba(0, 51, 160, 0.04), rgba(16, 185, 129, 0.08))", color: "var(--sura-blue)", fontWeight: 700, cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center", gap: 6 }}
                        onClick={async () => {
                          await handleSugerirMaterialesConIA();
                          setPreviewTab("PRESUPUESTO_GASTOS");
                          setMobileCol(3);
                          requestAnimationFrame(() => {
                            documentPanelRef.current?.scrollIntoView({ block: "start", behavior: "smooth" });
                          });
                        }}
                        disabled={isSugerirIaLoading}
                        title="Sugerir materiales según temática y aforo"
                      >
                        <span>{isSugerirIaLoading ? "Analizando…" : "Sugerir materiales con IA"}</span>
                      </button>

                      <button
                        type="button"
                        className="btn-micro"
                        style={{ width: "100%", height: 32, fontSize: 11.5, border: "1px solid var(--border-subtle)", borderRadius: 6, background: "var(--surface-primary)", color: "var(--sura-blue)", fontWeight: 700, cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center", gap: 6 }}
                        onClick={() => {
                          setPreviewTab("PRESUPUESTO_GASTOS");
                          setMobileCol(3);
                          requestAnimationFrame(() => {
                            documentPanelRef.current?.scrollIntoView({ block: "start", behavior: "smooth" });
                          });
                        }}
                        title="Abrir costeo y presupuesto"
                      >
                        <svg width={13} height={13} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.3}><circle cx={11} cy={11} r={8}/><line x1={21} y1={21} x2={16.65} y2={16.65}/></svg>
                        <span>Ver costeo y presupuesto ↗</span>
                      </button>
                    </div>
                  )}
                </div>
                )}
              </div>

              {/* EQUIPAMIENTO TECNOLÓGICO & CUSTODIA MÓVIL (SOLPROSIG TECH / FLUTTER) */}
              <div className="card-info" style={{ marginTop: 10, marginBottom: 0, padding: "12px 14px", borderRadius: "var(--radius-subtle)", border: "1px solid var(--border-hairline)", background: "var(--bg-surface)" }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 6 }}>
                  <label style={{ display: "flex", alignItems: "center", gap: 8, fontWeight: 700, fontSize: 13, cursor: "pointer", margin: 0 }}>
                    <input
                      type="checkbox"
                      checked={effectiveRequiereTech}
                      onChange={(e) => handleSetRequiereTech(e.target.checked)}
                      style={{ width: 16, height: 16, accentColor: "var(--sura-blue)", cursor: "pointer" }}
                    />
                    <span>Equipamiento Tecnológico Solprosig</span>
                  </label>
                  <span
                    className="status-pill"
                    data-tone={effectiveRequiereTech ? (techDisponibilidad.disponibles >= effectiveCantidadTech ? "safe" : "warning") : "neutral"}
                    style={{ fontSize: 11, fontWeight: 700, cursor: "pointer" }}
                    onClick={() => handleSetRequiereTech(!effectiveRequiereTech)}
                    title="Alternar inclusión de equipos tecnológicos"
                  >
                    {effectiveRequiereTech ? (
                      techDisponibilidad.disponibles >= effectiveCantidadTech ? (
                        <span style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
                          <svg width={11} height={11} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.5}><polyline points="20 6 9 17 4 12"/></svg>
                          <span>{techDisponibilidad.disponibles}/{techDisponibilidad.total} EN BODEGA</span>
                        </span>
                      ) : (
                        <span>STOCK LIMITADO ({techDisponibilidad.disponibles}/{techDisponibilidad.total})</span>
                      )
                    ) : (
                      <span>NO REQUERIDO</span>
                    )}
                  </span>
                </div>

                <div style={{ fontSize: 13, fontWeight: 700, marginTop: 4 }}>
                  {effectiveRequiereTech
                    ? (effectiveTipoTech === "REALIDAD_VIRTUAL"
                        ? `Gafas Meta Quest 3 VR (${effectiveCantidadTech} uds reservables)`
                        : effectiveTipoTech === "TABLET_EVALUACION"
                        ? `Tablets Samsung Galaxy Tab S9 (${effectiveCantidadTech} uds reservables)`
                        : effectiveTipoTech === "EQUIPO_MEDICION_ONAC"
                        ? `Metrología Calibrada ONAC (${effectiveCantidadTech} uds)`
                        : `Equipos Tecnológicos (${effectiveCantidadTech} uds)`)
                    : `Equipamiento Tech para ${tematicaSst} (Opcional)`}
                </div>

                <div style={{ fontSize: 12, color: "var(--ink-secondary)", marginTop: 2 }}>
                  {effectiveRequiereTech
                    ? `Custodia digital en App Móvil Flutter: ${selectedFacilitador?.nombre_completo || "El facilitador"} validará la entrega mediante escaneo QR y check-in de batería.`
                    : (sugiereTechAutomatica
                        ? `Sugerencia: Esta temática vivencial cuenta con simuladores inmersivos de realidad virtual o tablets en bodega central.`
                        : "Actividad estándar en aula sin requerimiento de visores ni sensores biométricos.")}
                </div>

                {/* SELECTORES Y DETALLE TÉCNICO CUANDO ESTÁ ACTIVO */}
                {effectiveRequiereTech && (
                  <div style={{ marginTop: 10, paddingTop: 10, borderTop: "1px solid var(--border-subtle)", display: "flex", flexDirection: "column", gap: 8 }}>
                    <div style={{ display: "grid", gridTemplateColumns: "1fr 90px", gap: 8, alignItems: "center" }}>
                      <div>
                        <label style={{ fontSize: 11, fontWeight: 700, color: "var(--ink-secondary)", display: "block", marginBottom: 3 }}>
                          Tipo de Dispositivo Tech:
                        </label>
                        <select
                          className="input-clean"
                          value={effectiveTipoTech}
                          onChange={(e) => handleSetTipoTech(e.target.value as TipoTecnologia)}
                          style={{ width: "100%", height: 32, fontSize: 12, borderRadius: 6, border: "1px solid var(--border-subtle)", background: "var(--surface-primary)", fontWeight: 600 }}
                        >
                          <option value="REALIDAD_VIRTUAL">Visores Meta Quest 3 (VR Alturas / Vial / Fuego)</option>
                          <option value="TABLET_EVALUACION">Tablets Samsung Tab S9 (Encuestas &amp; Clima)</option>
                          <option value="EQUIPO_MEDICION_ONAC">Metrología Calibrada ONAC (Sonómetro / Luxómetro)</option>
                          <option value="SIMULADOR_BIOMECANICO">Simulador Biomecánico &amp; Dinamómetro</option>
                        </select>
                      </div>

                      <div>
                        <label style={{ fontSize: 11, fontWeight: 700, color: "var(--ink-secondary)", display: "block", marginBottom: 3 }}>
                          Cantidad:
                        </label>
                        <div style={{ display: "flex", alignItems: "center", gap: 4 }}>
                          <input
                            type="number"
                            min={1}
                            max={techDisponibilidad.total || 4}
                            value={effectiveCantidadTech}
                            onChange={(e) => handleSetCantidadTech(Math.max(1, Math.min(techDisponibilidad.total || 10, parseInt(e.target.value, 10) || 1)))}
                            className="input-clean"
                            style={{ width: "100%", height: 32, fontSize: 12.5, fontWeight: 700, textAlign: "center", borderRadius: 6, border: "1px solid var(--border-subtle)", background: "var(--surface-primary)" }}
                          />
                          <span style={{ fontSize: 11, color: "var(--ink-muted)", fontWeight: 600 }}>uds</span>
                        </div>
                      </div>
                    </div>

                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", background: "var(--bg-surface-subtle)", padding: "6px 10px", borderRadius: 6, fontSize: 11 }}>
                      <span style={{ color: "var(--ink-secondary)" }}>
                        Disponibilidad en Bodega El Nuevo Bosque: <strong>{isCheckingTech ? "Consultando..." : `${techDisponibilidad.disponibles} de ${techDisponibilidad.total}`}</strong>
                      </span>
                      {onNavigateToInventarioTech && (
                        <button
                          type="button"
                          className="btn-micro"
                          onClick={onNavigateToInventarioTech}
                          style={{ fontSize: 10.5, color: "var(--sura-blue)", background: "none", border: "none", cursor: "pointer", textDecoration: "underline", padding: 0 }}
                        >
                          Ver panel de custodia &gt;
                        </button>
                      )}
                    </div>
                  </div>
                )}

                {!effectiveRequiereTech && sugiereTechAutomatica && (
                  <div style={{ marginTop: 8 }}>
                    <button
                      type="button"
                      className="btn-micro"
                      style={{ width: "100%", height: 28, fontSize: 11, border: "1px dashed var(--sura-blue)", borderRadius: 6, background: "rgba(0, 51, 160, 0.04)", color: "var(--sura-blue)", fontWeight: 700, cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center", gap: 6 }}
                      onClick={() => handleSetRequiereTech(true)}
                    >
                      <span>+ Activar Módulo Meta Quest 3 / Tablets para {tematicaSst}</span>
                    </button>
                  </div>
                )}
              </div>
            </div>}

            <button
              type="button"
              className="action-btn-primary"
              style={{ width: "100%", height: 46, marginTop: 14, display: "flex", alignItems: "center", justifyContent: "center", gap: 8 }}
              onClick={handleRunPipelineWithMobileSwitch}
              disabled={generationBlocked}
            >
              <svg width={15} height={15} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/></svg>
              <span>{isRunningPipeline
                ? "Google Gemini redactando propuesta..."
                : "Estructurar Propuesta & Metodología con Gemini (Paso 2)"}</span>
            </button>

            {generationNotice}
            <div className="mobile-panel-dock">
              <button
                type="button"
                className="action-btn-primary mobile-dock-btn"
                disabled={exportBlocked}
                onClick={() => setMobileCol(2)}
              >
                <span>Continuar a Metodología con Gemini (Paso 2)</span>
                <svg width={16} height={16} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round"><polyline points="9 18 15 12 9 6"/></svg>
              </button>
            </div>
          </div>
        </section>

        {/* PANEL 2: PROPUESTA METODOLÓGICA Y CO-CREACIÓN CON GEMINI */}
        <section
          className={`work-panel quote-assistant-panel ${mobileCol === 2 ? "mobile-active" : ""}`}
          aria-label="Panel 2: Propuesta Metodológica y Co-Creación con Gemini"
        >
          <div className="panel-header">
            <div>
              <span className="panel-step-badge">02 · Asistente Gemini</span>
              <h2 style={{ fontSize: 15, marginTop: 4 }}>
                Propuesta Metodológica
              </h2>
            </div>
            <span className="status-pill" data-tone={proposalBlocked ? "danger" : "warning"} role="status" aria-live="polite">
              {proposalStatus}
            </span>
          </div>

          <div className="panel-body">
            {/* SELECTOR VISUAL DE ENFOQUE (UN SOLO CLIC, SIN ADIVINANZAS) */}
            <div className="proposal-mode-switch" aria-label="Forma de trabajar la propuesta">
              <button type="button" aria-pressed={!editingAll} onClick={() => setEditingAll(false)}>Generar con IA</button>
              <button type="button" aria-pressed={editingAll} onClick={() => setEditingAll(true)}>Editar todo</button>
            </div>
            {tipoActividad === "LUDICA" && canUseLudica && !quoteArchived && (
              <ExperienceLibrary key={consecutivoActual} ids={generationOptions.experienceIds}
                previous={previousExperiences}
                disabled={isRunningPipeline} topic={tematicaSst}
                minutes={Math.round(duracionHoras * 60)} participants={aforoPersonas}
                onSelect={experienceIds => onChangeGenerationOptions({ ...generationOptions, experienceIds })}
                onInsert={(text, phases) => {
                  const existing = proposalDraft.methodology.trim();
                  onUpdateProposal({ methodology: existing.endsWith(text) ? existing : [existing, text].filter(Boolean).join("\n\n"),
                    ...(phases ? { phases } : {}) });
                  setEditingAll(true);
                }} />
            )}
            {editingAll ? (
              <>
                <ProposalEditor draft={proposalDraft} onChange={onUpdateProposal} />
                {tipoActividad === "NO_LUDICA" && canSeeFinancials && !quoteArchived && (
                  <button type="button" className="action-btn-primary" disabled={generationBlocked}
                    onClick={() => void onSaveManualTechnicalQuote()}>Guardar propuesta técnica</button>
                )}
              </>
            ) : (
            <>
            <div style={{ marginBottom: 14 }}>
              <label style={{ fontSize: 11.5, fontWeight: 800, textTransform: "uppercase", letterSpacing: "0.04em", color: "var(--ink-secondary)", display: "block", marginBottom: 8 }}>
                1. Elige el Enfoque de la Sesión:
              </label>
              <div className="enfoque-grid">
                <button
                  type="button"
                  className={`enfoque-card ${enfoque === "operativo" ? "active" : ""}`}
                  aria-pressed={enfoque === "operativo"}
                  onClick={() => handleSelectEnfoque("operativo")}
                >
                  <span className="enfoque-icon">
                    <svg width={20} height={20} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round"><path d="M2 20a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V8l-7 5V8l-7 5V4a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2Z"/><path d="M17 18h1"/><path d="M12 18h1"/><path d="M7 18h1"/></svg>
                  </span>
                  <div className="enfoque-body">
                    <strong>Operativo / Planta</strong>
                    <span>Práctico en campo, dinámicas con arnés y cuerdas, cero teoría densa.</span>
                  </div>
                </button>
                <button
                  type="button"
                  className={`enfoque-card ${enfoque === "liderazgo" ? "active" : ""}`}
                  aria-pressed={enfoque === "liderazgo"}
                  onClick={() => handleSelectEnfoque("liderazgo")}
                >
                  <span className="enfoque-icon">
                    <svg width={20} height={20} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round"><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><polyline points="16 11 18 13 22 9"/></svg>
                  </span>
                  <div className="enfoque-body">
                    <strong>Liderazgo &amp; Mando</strong>
                    <span>Para supervisores. Reporte sin temor, cultura preventiva y permisos.</span>
                  </div>
                </button>
                <button
                  type="button"
                  className={`enfoque-card ${enfoque === "gamificacion" ? "active" : ""}`}
                  aria-pressed={enfoque === "gamificacion"}
                  onClick={() => handleSelectEnfoque("gamificacion")}
                >
                  <span className="enfoque-icon">
                    <svg width={20} height={20} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="10"/><circle cx="12" cy="12" r="6"/><circle cx="12" cy="12" r="2"/></svg>
                  </span>
                  <div className="enfoque-body">
                    <strong>Lúdica Vivencial</strong>
                    <span>Gamificación por equipos, retos cooperativos y anclaje de hábitos.</span>
                  </div>
                </button>
                <button
                  type="button"
                  className={`enfoque-card ${enfoque === "normativo" ? "active" : ""}`}
                  aria-pressed={enfoque === "normativo"}
                  onClick={() => handleSelectEnfoque("normativo")}
                >
                  <span className="enfoque-icon">
                    <svg width={20} height={20} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round"><path d="m16 16 3-8 3 8c-.87.65-1.92 1-3 1s-2.13-.35-3-1Z"/><path d="m2 16 3-8 3 8c-.87.65-1.92 1-3 1s-2.13-.35-3-1Z"/><path d="M7 21h10"/><path d="M12 3v18"/><path d="M3 7h2c2 0 5-1 7-2 2 1 5 2 7 2h2"/></svg>
                  </span>
                  <div className="enfoque-body">
                    <strong>Estándar Legal</strong>
                    <span>Foco en cumplimiento del Decreto 1072 y Res. 4272 con soporte legal.</span>
                  </div>
                </button>
                <button type="button" className={`enfoque-card enfoque-custom ${enfoque === "personalizado" ? "active" : ""}`} aria-pressed={enfoque === "personalizado"} onClick={() => handleSelectEnfoque("personalizado")}>
                  <span className="enfoque-body"><strong>Personalizado</strong><span>Describe tu idea. Gemini organizará las actividades, la metodología y los tiempos.</span></span>
                </button>
              </div>
            </div>

            {/* CAJA DE CO-CREACIÓN CON GOOGLE GEMINI */}
            <div className="ai-assistant-card">
              <div className="quote-assistant-heading">
                <div style={{ display: "flex", alignItems: "center", gap: 7 }}>
                  {isRunningPipeline && <span className="status-dot-pulse" style={{ background: "var(--area-color)", width: 8, height: 8 }}></span>}
                  <strong>Copiloto Gemini</strong>
                </div>
              </div>

              <div style={{ display: "flex", flexDirection: "column", gap: 8, marginBottom: 10 }}>
                <div>
                  <span style={{ fontSize: 11, fontWeight: 700, color: "var(--ink-secondary)", display: "block", marginBottom: 4 }}>
                    Base de creación
                  </span>
                  <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                    {[
                      { id: "nuevo", label: "Crear nueva" },
                      { id: "catalogo_existente", label: "Basar en existente" },
                      { id: "mejorar_actual", label: "Modificar actual" },
                    ].map((opt) => {
                      const active = (generationOptions.sourceMode ?? "nuevo") === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          className={active ? "action-btn-primary" : "action-btn-outline"}
                          style={{ fontSize: 11.5, padding: "5px 10px", height: "auto" }}
                          onClick={() =>
                            onChangeGenerationOptions({
                              ...generationOptions,
                              sourceMode: opt.id as "nuevo" | "catalogo_existente" | "mejorar_actual",
                            })
                          }
                        >
                          {opt.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {(generationOptions.sourceMode ?? "nuevo") === "catalogo_existente" && catalogoDinamicas.length > 0 && (
                  <label style={{ fontSize: 11.5, fontWeight: 600, display: "flex", flexDirection: "column", gap: 4 }}>
                    <span>Actividad o servicio del catálogo a tomar como base</span>
                    <select
                      className="input-clean"
                      value={generationOptions.baseDinamicaId || matchedDinamica.id}
                      onChange={(e) =>
                        onChangeGenerationOptions({
                          ...generationOptions,
                          baseDinamicaId: e.target.value,
                        })
                      }
                    >
                      {catalogoDinamicas.filter(item => tipoActividad === "MIXTA" || item.linea === (tipoActividad === "LUDICA" ? "LUDICA_VIVENCIAL" : "TECNICA_HIGIENE")).map((item) => (
                        <option key={item.id} value={item.id}>
                          {item.codigo_dinamica} · {item.titulo}
                        </option>
                      ))}
                    </select>
                  </label>
                )}

                <div>
                  <span style={{ fontSize: 11, fontWeight: 700, color: "var(--ink-secondary)", display: "block", marginBottom: 4 }}>
                    Control de parámetros del Panel 1
                  </span>
                  <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                    {[
                      { id: "ai_flexible", label: "IA libre (puede ajustar todo)" },
                      { id: "strict_params", label: "Estricto a mis parámetros" },
                    ].map((opt) => {
                      const active = (generationOptions.strictness ?? "ai_flexible") === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          className={active ? "action-btn-primary" : "action-btn-outline"}
                          style={{ fontSize: 11.5, padding: "5px 10px", height: "auto" }}
                          onClick={() =>
                            onChangeGenerationOptions({
                              ...generationOptions,
                              strictness: opt.id as "ai_flexible" | "strict_params",
                            })
                          }
                        >
                          {opt.label}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              <div className="quote-prompt-field">
                <label htmlFor="quote-custom-prompt">Instrucciones para la propuesta</label>
                <textarea
                  id="quote-custom-prompt"
                  rows={3}
                  value={customPrompt}
                  maxLength={FIELD_LIMITS.instructions}
                  onChange={(e) => {
                    setCustomPrompt(e.target.value);
                    handleTextAdaptiveCheck(e.target.value);
                  }}
                  placeholder="Describe qué quieres lograr, si la IA debe definir la temática, cambiar duración/aforo o modificar la propuesta actual."
                  aria-describedby="quote-prompt-hint"
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && (e.ctrlKey || e.metaKey) && !isRunningPipeline) {
                      e.preventDefault();
                      handleRunPipelineWithMobileSwitch();
                    }
                  }}
                />
                <div className="quote-prompt-actions">
                  <span id="quote-prompt-hint">{customPrompt.length}/{FIELD_LIMITS.instructions} caracteres · Ctrl + Enter para generar</span>
                  <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
                    <button
                      type="button"
                      className="btn-micro"
                      onClick={() => handleTextAdaptiveCheck(customPrompt)}
                      title="Analiza el texto y ajusta duración, aforo o espacio si no los has bloqueado en el menú"
                      style={{ height: 32, padding: "0 10px", fontSize: 11, fontWeight: 700 }}
                    >
                      Extraer parámetros
                    </button>
                    <button
                      type="button"
                      className="action-btn-primary"
                      onClick={handleRunPipelineWithMobileSwitch}
                      disabled={generationBlocked}
                    >
                      <svg width={13} height={13} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.3}><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/></svg>
                      <span>{isRunningPipeline ? "Generando…" : "Generar con Gemini"}</span>
                    </button>
                  </div>
                </div>
              </div>

              {generationNotice}
              {/* CHIPS RÁPIDOS DE SUGERENCIA */}
              <div style={{ display: "flex", flexWrap: "wrap", gap: 5, alignItems: "center" }}>
                <span style={{ fontSize: 10.5, fontWeight: 700, color: "var(--ink-muted)" }}>Sugerencias:</span>
                {[
                  { label: "Turno Noche", text: "Turno noche y prevención de fatiga", icon: <svg width={11} height={11} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/></svg> },
                  { label: "0% Diapositivas", text: "100% dinámicas prácticas sin diapositivas", icon: <svg width={11} height={11} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/></svg> },
                  { label: "Reto Rescate", text: "Simulacro de rescate cooperativo con cuerdas", icon: <svg width={11} height={11} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}><polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/></svg> },
                  { label: "Entre Pares", text: "Liderazgo preventivo y chequeo entre pares", icon: <svg width={11} height={11} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/></svg> },
                  { label: "Operarios Patio", text: "Foco en operarios de patio y planta industrial", icon: <svg width={11} height={11} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}><path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z"/></svg> }
                ].map((chip) => (
                  <button
                    key={chip.label}
                    type="button"
                    className="ai-chip-pill"
                    style={{ display: "inline-flex", alignItems: "center", gap: 5 }}
                    onClick={() => {
                      setCustomPrompt(chip.text);
                    }}
                  >
                    {chip.icon}
                    <span>{chip.label}</span>
                  </button>
                ))}
              </div>
            </div>

            <ProposalSummary draft={proposalDraft} />
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 10 }}>
              <button
                type="button"
                className="action-btn-outline"
                style={{ fontSize: 12, padding: "6px 12px", flex: 1 }}
                onClick={() => setEditingAll(true)}
              >
                Editar contenido manual
              </button>
              <button
                type="button"
                className="action-btn-outline"
                style={{ fontSize: 12, padding: "6px 12px", flex: 1 }}
                onClick={() => {
                  onChangeGenerationOptions({
                    ...generationOptions,
                    sourceMode: "mejorar_actual",
                  });
                  document.getElementById("quote-custom-prompt")?.focus();
                }}
              >
                Refinar actual con IA
              </button>
            </div>
            </>
            )}

            <button
              type="button"
              className="action-btn-primary"
              style={{ width: "100%", height: 40, fontSize: 13.5, fontWeight: 700, display: "flex", alignItems: "center", justifyContent: "center", gap: 6 }}
              onClick={handleViewDocument}
            >
              <span>Ver Documento Oficial (Paso 3)</span>
              <svg width={15} height={15} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round"><polyline points="9 18 15 12 9 6"/></svg>
            </button>
          </div>
        </section>

        {/* PANEL 3: SALIDAS OFICIALES Y DOCUMENTOS */}
        <section
          ref={documentPanelRef}
          className={`work-panel quote-document-panel ${mobileCol === 3 ? "mobile-active" : ""}`}
          aria-label="Panel 3: Salidas Oficiales y Auditoría"
        >
          <div className="panel-header">
            <div>
              <span className="panel-step-badge">03 · Resultado</span>
              <h2 style={{ fontSize: 15, marginTop: 4 }}>Revisa tu propuesta</h2>
            </div>
            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
              {/* SELECTOR DE ORIENTACIÓN VERTICAL / HORIZONTAL */}
              <div
                style={{
                  display: "flex",
                  background: "var(--surface-secondary)",
                  padding: 2,
                  borderRadius: 6,
                  border: "1px solid var(--border-subtle)",
                }}
                title="Cambiar orientación de la hoja y exportación PDF"
              >
                <button
                  type="button"
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: 4,
                    height: 28,
                    padding: "0 8px",
                    fontSize: 11,
                    fontWeight: 700,
                    border: "none",
                    borderRadius: 4,
                    background: docOrientation === "portrait" ? "var(--surface-primary)" : "transparent",
                    color: docOrientation === "portrait" ? "var(--ink-primary)" : "var(--ink-muted)",
                    cursor: "pointer",
                    boxShadow: docOrientation === "portrait" ? "0 1px 2px rgba(0,0,0,0.06)" : "none",
                  }}
                  onClick={() => setDocOrientation("portrait")}
                >
                  <svg width={12} height={12} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}><rect x={5} y={2} width={14} height={20} rx={2}/></svg>
                  <span>Vertical</span>
                </button>
                <button
                  type="button"
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: 4,
                    height: 28,
                    padding: "0 8px",
                    fontSize: 11,
                    fontWeight: 700,
                    border: "none",
                    borderRadius: 4,
                    background: docOrientation === "landscape" ? "var(--surface-primary)" : "transparent",
                    color: docOrientation === "landscape" ? "var(--ink-primary)" : "var(--ink-muted)",
                    cursor: "pointer",
                    boxShadow: docOrientation === "landscape" ? "0 1px 2px rgba(0,0,0,0.06)" : "none",
                  }}
                  onClick={() => setDocOrientation("landscape")}
                >
                  <svg width={12} height={12} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}><rect x={2} y={5} width={20} height={14} rx={2}/></svg>
                  <span>Horizontal</span>
                </button>
              </div>

              <button
                type="button"
                className="action-btn-outline"
                style={{ fontSize: 12, padding: "0 14px", height: 38 }}
                disabled={exportBlocked}
                onClick={() => handleBinaryPdfAction(previewTab === "SALIDA_1A_SIN_PRECIOS" ? "1A" : "1B", "OPEN", docOrientation)}
              >
                <svg width={14} height={14} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}><polyline points="6 9 6 2 18 2 18 9"/><path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"/><rect x="6" y="14" width="12" height="8"/></svg>
                <span>Imprimir</span>
              </button>
              <button
                type="button"
                className="btn-primary-pdf"
                disabled={exportBlocked}
                onClick={() => handleBinaryPdfAction(previewTab === "SALIDA_1A_SIN_PRECIOS" ? "1A" : "1B", "DOWNLOAD", docOrientation)}
              >
                <svg width={16} height={16} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.3} strokeLinecap="round" strokeLinejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>
                <span>Descargar PDF Oficial</span>
              </button>
            </div>
          </div>

          <div className="panel-body">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!quickUpdateText.trim() || generationBlocked) return;
                submitGeneration({
                  ...generationOptions,
                  approach: enfoque,
                  sourceMode: "mejorar_actual",
                  instructions: quickUpdateText.trim(),
                });
                setQuickUpdateText("");
              }}
              style={{
                display: "flex",
                gap: 8,
                flexWrap: "wrap",
                alignItems: "center",
                padding: "10px 12px",
                borderRadius: 8,
                background: "var(--bg-surface-subtle)",
                border: "1px solid var(--border-hairline)",
                marginBottom: 12,
              }}
            >
              <input
                type="text"
                className="input-clean"
                value={quickUpdateText}
                onChange={(e) => setQuickUpdateText(e.target.value)}
                maxLength={FIELD_LIMITS.instructions}
                placeholder="Actualización rápida con IA: ej. 'hazla de 3 horas enfocada en riesgos en altura'..."
                style={{ flex: 1, minWidth: 220, height: 36, fontSize: 12.5 }}
              />
              <button
                type="submit"
                className="action-btn-primary"
                disabled={generationBlocked || !quickUpdateText.trim()}
                style={{ height: 36, padding: "0 14px", fontSize: 12, whiteSpace: "nowrap" }}
              >
                {isRunningPipeline ? "Actualizando..." : "Actualizar con IA"}
              </button>
              <button
                type="button"
                className="action-btn-outline"
                style={{ height: 36, padding: "0 12px", fontSize: 12, whiteSpace: "nowrap" }}
                onClick={() => {
                  setEditingAll(true);
                  setMobileCol(2);
                }}
              >
                Editar manual
              </button>
            </form>

            <div className="doc-variant-tabs" role="tablist" aria-label="Variantes Documentales">
              <button
                type="button"
                className={`doc-variant-tab ${previewTab === "SALIDA_1A_SIN_PRECIOS" ? "active" : ""}`}
                onClick={() => setPreviewTab("SALIDA_1A_SIN_PRECIOS")}
              >
                <span className="doc-variant-tab-title">Salida 1A · Empresa Usuaria</span>
                <span className="doc-variant-tab-desc">Documento Metodológico · Sin Precios</span>
              </button>
              {canSeeFinancials && (
                <button
                  type="button"
                  className={`doc-variant-tab ${previewTab === "SALIDA_1B_FINANCIERA" ? "active" : ""}`}
                  onClick={() => setPreviewTab("SALIDA_1B_FINANCIERA")}
                >
                  <span className="doc-variant-tab-title">
                    {canal === "ARL_SURA" ? `Salida 1B · Gestor ${nombreArl || "ARL"}` : "Propuesta Particular"}
                  </span>
                  <span className="doc-variant-tab-desc">
                    {canal === "ARL_SURA" ? `Liquidación Convenio ${nombreArl || "ARL"} (0% IVA)` : "Comercial Directa (19% IVA)"}
                  </span>
                </button>
              )}
              {canSeeFinancials && !budgetFlow && (
                <button
                  type="button"
                  className={`doc-variant-tab ${previewTab === "PRESUPUESTO_GASTOS" ? "active" : ""}`}
                  onClick={() => setPreviewTab("PRESUPUESTO_GASTOS")}
                  style={{
                    borderLeft: previewTab === "PRESUPUESTO_GASTOS" ? "3px solid var(--sura-blue)" : undefined,
                  }}
                >
                  <span className="doc-variant-tab-title" style={{ display: "flex", alignItems: "center", gap: 6 }}>
                    <span>Presupuesto &amp; Gastos</span>
                    <span
                      className="status-pill"
                      data-tone={isCotizacionAprobada ? "safe" : "neutral"}
                      style={{ fontSize: 9.5, padding: "1px 6px" }}
                    >
                      {isCotizacionAprobada ? "Aprobada" : "Fase Aprobación"}
                    </span>
                  </span>
                  <span className="doc-variant-tab-desc">Materiales, Pagos a Facilitador y Margen</span>
                </button>
              )}
              <button
                type="button"
                className={`doc-variant-tab ${previewTab === "TRAZA_MULTI_AGENTE" ? "active" : ""}`}
                onClick={() => setPreviewTab("TRAZA_MULTI_AGENTE")}
              >
                <span className="doc-variant-tab-title">Auditoría &amp; Trazabilidad</span>
                <span className="doc-variant-tab-desc">Google Gemini &amp; Sello SHA-256</span>
              </button>
              <button
                type="button"
                className={`doc-variant-tab ${previewTab === "PAYLOAD_JSON" ? "active" : ""}`}
                onClick={() => setPreviewTab("PAYLOAD_JSON")}
              >
                <span className="doc-variant-tab-title">Payload JSON</span>
                <span className="doc-variant-tab-desc">Esquema Raw / API REST</span>
              </button>
            </div>

            {previewTab === "SALIDA_1A_SIN_PRECIOS" && (
              <DocumentLayoutEditor key={`${consecutivoActual}-technical`} input={buildDocumentInput(docOrientation)} variant="technical" draft={proposalDraft} onChange={onUpdateProposal}
                proposalTools={tipoActividad!=="NO_LUDICA" && canUseLudica ? {
                  context:{code:consecutivoActual,company:empresaNombre,topic:tematicaSst,participants:aforoPersonas,
                    line:tipoActividad,experienceIds:generationOptions.experienceIds,
                    minutes:Math.round(duracionHoras*60),space:espacio,
                    resources:budgetRows.filter(r=>r.kind==="material"&&r.quantity!=null).map(r=>r.quantity+" × "+r.description)},
                  blocked:exportBlocked||proposalBlocked||isRunningPipeline,
                  readOnly:quoteArchived||isRunningPipeline||!hasPermission(normalizedRole,"generate"),
                }:undefined} />
            )}
            {previewTab === "SALIDA_1B_FINANCIERA" && canSeeFinancials && (
              <DocumentLayoutEditor key={`${consecutivoActual}-commercial`} input={buildDocumentInput(docOrientation)} variant="commercial" draft={proposalDraft} onChange={onUpdateProposal} />
            )}

            {previewTab === "PRESUPUESTO_GASTOS" && canSeeFinancials && !budgetFlow && (() => {
              // Si la cotización aún no ha sido aprobada y el usuario no ha solicitado ver la proyección previa, mostramos el gate informativo
              if (!isCotizacionAprobada && !mostrarGastosBorrador) {
                return (
                  <div className="document-sheet-preview" style={{ padding: "36px 24px", background: "#fff", borderRadius: 8, boxShadow: "0 2px 10px rgba(0,0,0,0.06)", textAlign: "center" }}>
                    <div style={{ maxWidth: 560, margin: "0 auto" }}>
                      <div style={{ display: "inline-flex", padding: "4px 14px", borderRadius: 20, background: "rgba(0, 51, 160, 0.08)", color: "var(--sura-blue)", fontWeight: 700, fontSize: 11.5, marginBottom: 14 }}>
                        Control de Costos Directos y Operación · Fase Post-Aprobación
                      </div>
                      <h3 style={{ margin: "0 0 10px 0", fontSize: 18, color: "var(--ink-primary)" }}>
                        Los gastos operativos se gestionan al aprobar la cotización
                      </h3>
                      <p style={{ fontSize: 12.5, color: "var(--ink-secondary)", lineHeight: 1.55, margin: "0 0 22px 0" }}>
                        Una vez la empresa cliente o el gestor aprueban la propuesta comercial (<strong>{consecutivoActual}</strong>), se habilita el balance detallado para seleccionar qué materiales comprar, definir honorarios de campo y liquidar las retenciones de ley.
                      </p>

                      <div style={{ display: "flex", gap: 10, justifyContent: "center", flexWrap: "wrap" }}>
                        {handleApproveAndSaveToBacklog && (
                          <button
                            type="button"
                            className="action-btn-primary"
                            onClick={handleApproveAndSaveToBacklog}
                            style={{ fontSize: 12.5, padding: "8px 18px", cursor: "pointer", fontWeight: 700 }}
                          >
                            ✓ Aprobar Cotización y Enviar a Agenda
                          </button>
                        )}
                        <button
                          type="button"
                          className="action-btn-outline"
                          onClick={() => setMostrarGastosBorrador(true)}
                          style={{ fontSize: 12, padding: "8px 14px", cursor: "pointer" }}
                        >
                          Ver Proyección de Gastos
                        </button>
                      </div>
                    </div>
                  </div>
                );
              }

              // 1. Materiales seleccionados ("qué se gasta y cuánto se gasta")
              const itemsActivos = itemsGastos.filter((i) => i.incluido);
              const totalGastoMateriales = itemsActivos.reduce(
                (acc, i) => acc + i.cantidad * i.costoUnitario,
                0
              );

              // 2. Facilitador ("cuentas que ponemos nosotros")
              const tarifaHoraEfectiva = customTarifaHora ?? financialBreakdown.tarifaHora;
              const factorAforo = financialBreakdown.factorAforo;
              const subtotalHonorariosBrutos = incluirHonorariosFacilitador
                ? Math.round(duracionHoras * tarifaHoraEfectiva * factorAforo)
                : 0;

              const viaticosEfectivos = incluirViaticosFacilitador
                ? (customViaticosFacilitador ?? matchedZonaTransporte.viaticos_alimentacion)
                : 0;

              const totalBrutoFacilitador = subtotalHonorariosBrutos + viaticosEfectivos;
              const baseRetenciones = subtotalHonorariosBrutos;
              const reteFuenteFacilitador = Math.round(baseRetenciones * (tarifaReteFuentePresupuesto / 100));
              const reteIcaFacilitador = Math.round(baseRetenciones * (tarifaReteIcaPresupuesto / 1000));
              const totalRetencionesFacilitador = reteFuenteFacilitador + reteIcaFacilitador;
              const netoGiroFacilitador = Math.max(0, totalBrutoFacilitador - totalRetencionesFacilitador);

              // 3. P&L y Balance Operativo General (Materiales + Facilitador)
              const totalGastosDirectos = totalGastoMateriales + totalBrutoFacilitador;
              const facturacionVentaCliente = financialBreakdown.baseGravable;
              const margenNetoSolprosig = facturacionVentaCliente - totalGastosDirectos;
              const porcentajeMargenSolprosig = facturacionVentaCliente > 0
                ? Math.round((margenNetoSolprosig / facturacionVentaCliente) * 100)
                : 0;

              return (
                <div className="document-sheet-preview" style={{ padding: "20px 24px", background: "#fff", borderRadius: 8, boxShadow: "0 2px 10px rgba(0,0,0,0.06)" }}>
                  {/* Encabezado Presupuestal */}
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", borderBottom: "2px solid var(--sura-blue)", paddingBottom: 12, marginBottom: 16 }}>
                    <div>
                      <span className="mono-code" style={{ color: "var(--sura-blue)", fontWeight: 800, fontSize: 12 }}>
                        BALANCE FINANCIERO Y GESTIÓN DE COSTOS DIRECTOS · {consecutivoActual}
                      </span>
                      <h3 style={{ margin: "4px 0", fontSize: 17, color: "var(--ink-primary)" }}>
                        {empresaNombre || "Empresa Cliente"} · {tematicaSst}
                      </h3>
                      <p style={{ margin: 0, fontSize: 12, color: "var(--ink-secondary)" }}>
                        Municipio: <strong>{municipioZona}</strong> · Aforo: <strong>{aforoPersonas} personas</strong> · Duración: <strong>{duracionHoras}h</strong>
                      </p>
                    </div>
                    <div style={{ textAlign: "right" }}>
                      <span className="status-pill" data-tone={isCotizacionAprobada ? "safe" : "neutral"} style={{ fontSize: 11, fontWeight: 700 }}>
                        {isCotizacionAprobada ? "COTIZACIÓN APROBADA" : proposalStatus.toUpperCase()}
                      </span>
                      <div style={{ fontSize: 11, color: "var(--ink-muted)", marginTop: 4 }}>
                        Canal: {canal === "ARL_SURA" ? `Convenio ${nombreArl || "ARL"} (0% IVA)` : "Comercial Particular (19% IVA)"}
                      </div>
                    </div>
                  </div>

                  {canSeeFinancials && <DailyHistory<ItemGastoPresupuestado[]>
                    section={"expenses:" + (consecutivoActual || empresaNombre)} label="Gastos del presupuesto"
                    title={itemsGastos.length + " partidas · " + (consecutivoActual || empresaNombre)}
                    snapshot={itemsGastos.length ? itemsGastos : null} disabled={isRunningPipeline}
                    recover={setItemsGastos} />}
                  {/* Feedback temporal de guardado */}
                  {guardadoPresupuestoFeedback && (
                    <div style={{ padding: "8px 12px", background: "#ecfdf5", border: "1px solid #a7f3d0", borderRadius: 6, color: "#065f46", fontSize: 12, marginBottom: 14, display: "flex", alignItems: "center", gap: 6 }}>
                      <span style={{ fontWeight: 800 }}>✓</span>
                      <span>{guardadoPresupuestoFeedback}</span>
                    </div>
                  )}

                  {/* Resumen Ejecutivo KPI de Costeo vs Venta */}
                  <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))", gap: 10, marginBottom: 18 }}>
                    <div style={{ padding: "10px 12px", background: "rgba(0, 51, 160, 0.05)", borderRadius: 8, border: "1px solid rgba(0, 51, 160, 0.2)" }}>
                      <span style={{ fontSize: 10.5, color: "var(--sura-blue)", fontWeight: 700, textTransform: "uppercase" }}>
                        Precio Cotizado Cliente
                      </span>
                      <div style={{ fontSize: 16, fontWeight: 800, color: "var(--sura-blue)", marginTop: 2 }}>
                        {formatCOPCurrency(financialBreakdown.totalPropuesta)}
                      </div>
                      <small style={{ fontSize: 10, color: "var(--ink-muted)" }}>
                        Base: {formatCOPCurrency(facturacionVentaCliente)}
                      </small>
                    </div>

                    <div style={{ padding: "10px 12px", background: "#f8fafc", borderRadius: 8, border: "1px solid var(--border-hairline)" }}>
                      <span style={{ fontSize: 10.5, color: "#d97706", fontWeight: 700, textTransform: "uppercase" }}>
                        Gasto Materiales ({itemsActivos.length})
                      </span>
                      <div style={{ fontSize: 16, fontWeight: 800, color: "#b45309", marginTop: 2 }}>
                        {formatCOPCurrency(totalGastoMateriales)}
                      </div>
                      <small style={{ fontSize: 10, color: "var(--ink-muted)" }}>
                        {itemsGastos.length - itemsActivos.length} ítems omitidos
                      </small>
                    </div>

                    <div style={{ padding: "10px 12px", background: "#f8fafc", borderRadius: 8, border: "1px solid var(--border-hairline)" }}>
                      <span style={{ fontSize: 10.5, color: "#0284c7", fontWeight: 700, textTransform: "uppercase" }}>
                        Gasto Pagos Facilitador
                      </span>
                      <div style={{ fontSize: 16, fontWeight: 800, color: "#0369a1", marginTop: 2 }}>
                        {formatCOPCurrency(totalBrutoFacilitador)}
                      </div>
                      <small style={{ fontSize: 10, color: "var(--ink-muted)" }}>
                        Giro Neto: {formatCOPCurrency(netoGiroFacilitador)}
                      </small>
                    </div>

                    <div
                      style={{
                        padding: "10px 12px",
                        background: porcentajeMargenSolprosig >= 25 ? "rgba(16, 185, 129, 0.08)" : porcentajeMargenSolprosig >= 15 ? "rgba(245, 158, 11, 0.08)" : "rgba(239, 68, 68, 0.08)",
                        borderRadius: 8,
                        border: `1px solid ${porcentajeMargenSolprosig >= 25 ? "rgba(16, 185, 129, 0.3)" : porcentajeMargenSolprosig >= 15 ? "rgba(245, 158, 11, 0.3)" : "rgba(239, 68, 68, 0.3)"}`,
                      }}
                    >
                      <span style={{ fontSize: 10.5, color: porcentajeMargenSolprosig >= 25 ? "#047857" : porcentajeMargenSolprosig >= 15 ? "#b45309" : "#b91c1c", fontWeight: 700, textTransform: "uppercase" }}>
                        Margen Ganancia Solprosig
                      </span>
                      <div style={{ fontSize: 16, fontWeight: 800, color: porcentajeMargenSolprosig >= 25 ? "#059669" : porcentajeMargenSolprosig >= 15 ? "#d97706" : "#dc2626", marginTop: 2 }}>
                        {formatCOPCurrency(margenNetoSolprosig)}
                      </div>
                      <small style={{ fontSize: 10, fontWeight: 700, color: porcentajeMargenSolprosig >= 25 ? "#047857" : porcentajeMargenSolprosig >= 15 ? "#b45309" : "#b91c1c" }}>
                        {porcentajeMargenSolprosig}% de Utilidad Real
                      </small>
                    </div>
                  </div>

                  {/* SECCIÓN 1: MATERIALES E INSUMOS (LA IA PROPONE, NOSOTROS SELECCIONAMOS QUÉ Y CUÁNTO SE GASTA) */}
                  <div style={{ marginBottom: 20 }}>
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 10, flexWrap: "wrap", gap: 8 }}>
                      <div>
                        <h4 style={{ margin: 0, fontSize: 14, color: "var(--ink-primary)", display: "flex", alignItems: "center", gap: 6 }}>
                          <span>📦 1. Materiales e Insumos</span>
                          <span className="mono-code" style={{ fontSize: 11, color: "var(--sura-blue)", fontWeight: 700 }}>
                            (La IA propone · Nosotros seleccionamos qué y cuánto se gasta)
                          </span>
                        </h4>
                        <small style={{ color: "var(--ink-secondary)", fontSize: 11 }}>
                          Marca/desmarca cada ítem para incluirlo u omitirlo. Modifica la cantidad y el costo unitario directamente.
                        </small>
                      </div>

                      <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
                        {/* Botón para pedir sugerencias de IA */}
                        <button
                          type="button"
                          className="action-btn-outline"
                          onClick={handleSugerirMaterialesConIA}
                          disabled={isSugerirIaLoading}
                          style={{
                            fontSize: 11,
                            padding: "5px 10px",
                            cursor: "pointer",
                            display: "flex",
                            alignItems: "center",
                            gap: 6,
                            background: "linear-gradient(135deg, rgba(0, 51, 160, 0.05), rgba(16, 185, 129, 0.08))",
                            borderColor: "var(--sura-blue)",
                            color: "var(--sura-blue)",
                            fontWeight: 700,
                          }}
                          title="Pide a Google Gemini que analice la temática y el aforo para sugerir materiales pedagógicos"
                        >
                          {isSugerirIaLoading ? "⏳ Analizando con Gemini..." : "✨ Sugerir Materiales con IA"}
                        </button>

                        {/* Botón para agregar gasto manual */}
                        <button
                          type="button"
                          className="action-btn-outline"
                          onClick={() => setMostrarFormNuevoGasto(!mostrarFormNuevoGasto)}
                          style={{ fontSize: 11, padding: "5px 10px", cursor: "pointer", fontWeight: 600 }}
                        >
                          {mostrarFormNuevoGasto ? "✕ Cancelar" : "+ Agregar Gasto Manual"}
                        </button>
                      </div>
                    </div>

                    {/* Presets Rápidos de Modalidad de Materiales */}
                    <div style={{ display: "flex", gap: 6, alignItems: "center", marginBottom: 10, flexWrap: "wrap", background: "var(--bg-surface-subtle)", padding: "6px 10px", borderRadius: 6 }}>
                      <span style={{ fontSize: 11, fontWeight: 700, color: "var(--ink-secondary)" }}>Ajuste Rápido:</span>
                      {[
                        { id: "DOMICILIO_NUEVO", label: "Kit Nuevo 100%", desc: "Costo completo de adquisición" },
                        { id: "STOCK_REUTILIZABLE", label: "Stock Reutilizable 40%", desc: "Factor 40% reposición y limpieza" },
                        { id: "SEDE_CLIENTE", label: "Suministro en Sede ($0)", desc: "El cliente suministra los materiales" },
                      ].map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => handleAplicarModalidadLote(opt.id as any)}
                          style={{
                            fontSize: 10.5,
                            padding: "3px 8px",
                            borderRadius: 4,
                            cursor: "pointer",
                            border: modalidadMateriales === opt.id ? "1.5px solid var(--sura-blue)" : "1px solid var(--border-hairline)",
                            background: modalidadMateriales === opt.id ? "rgba(0, 51, 160, 0.1)" : "#fff",
                            color: modalidadMateriales === opt.id ? "var(--sura-blue)" : "var(--ink-secondary)",
                            fontWeight: modalidadMateriales === opt.id ? 700 : 500,
                          }}
                          title={opt.desc}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>

                    {/* Formulario Inline para Agregar Gasto Manual */}
                    {mostrarFormNuevoGasto && (
                      <div
                        style={{
                          marginBottom: 12,
                          padding: 12,
                          background: "#f0fdf4",
                          border: "1px solid #86efac",
                          borderRadius: 6,
                          display: "grid",
                          gridTemplateColumns: "repeat(auto-fit, minmax(130px, 1fr))",
                          gap: 8,
                          alignItems: "flex-end",
                        }}
                      >
                        <div>
                          <label style={{ fontSize: 10.5, fontWeight: 700, display: "block", marginBottom: 2 }}>
                            Nombre del Material / Gasto:
                          </label>
                          <input
                            type="text"
                            className="input-clean"
                            placeholder="Ej: Refrigerios, Alquiler equipo"
                            style={{ width: "100%", height: 30, fontSize: 11.5, padding: "0 6px", background: "#fff", border: "1px solid #cbd5e1", borderRadius: 4 }}
                            value={nuevoGastoNombre}
                            onChange={(e) => setNuevoGastoNombre(e.target.value)}
                          />
                        </div>
                        <div>
                          <label style={{ fontSize: 10.5, fontWeight: 700, display: "block", marginBottom: 2 }}>
                            Categoría:
                          </label>
                          <select
                            style={{ width: "100%", height: 30, fontSize: 11.5, padding: "0 6px", background: "#fff", border: "1px solid #cbd5e1", borderRadius: 4 }}
                            value={nuevoGastoCategoria}
                            onChange={(e) => setNuevoGastoCategoria(e.target.value)}
                          >
                            <option value="Material">Material Didáctico</option>
                            <option value="Seguridad">Seguridad SST</option>
                            <option value="Equipo">Alquiler de Equipo</option>
                            <option value="Alimentación">Alimentación / Refrigerio</option>
                            <option value="Logística">Logística / Papelería</option>
                          </select>
                        </div>
                        <div>
                          <label style={{ fontSize: 10.5, fontWeight: 700, display: "block", marginBottom: 2 }}>
                            Cantidad:
                          </label>
                          <input
                            type="number"
                            min="1"
                            style={{ width: "100%", height: 30, fontSize: 11.5, padding: "0 6px", background: "#fff", border: "1px solid #cbd5e1", borderRadius: 4 }}
                            value={nuevoGastoCantidad}
                            onChange={(e) => setNuevoGastoCantidad(parseInt(e.target.value, 10) || 1)}
                          />
                        </div>
                        <div>
                          <label style={{ fontSize: 10.5, fontWeight: 700, display: "block", marginBottom: 2 }}>
                            Costo Unitario ($ COP):
                          </label>
                          <input
                            type="number"
                            step="500"
                            style={{ width: "100%", height: 30, fontSize: 11.5, padding: "0 6px", background: "#fff", border: "1px solid #cbd5e1", borderRadius: 4 }}
                            value={nuevoGastoCostoUnitario}
                            onChange={(e) => setNuevoGastoCostoUnitario(parseInt(e.target.value, 10) || 0)}
                          />
                        </div>
                        <div>
                          <button
                            type="button"
                            className="action-btn-primary"
                            style={{ height: 30, width: "100%", fontSize: 11, cursor: "pointer" }}
                            onClick={handleAgregarGastoManual}
                          >
                            + Guardar Ítem
                          </button>
                        </div>
                      </div>
                    )}

                    {/* Tabla Interactiva de Selección y Edición de Gastos */}
                    {itemsGastos.length === 0 ? (
                      <div style={{ padding: 14, background: "var(--bg-surface-subtle)", borderRadius: 6, textAlign: "center", fontSize: 12 }}>
                        <p style={{ margin: "0 0 8px 0", color: "var(--ink-secondary)" }}>
                          No hay materiales cargados para esta actividad.
                        </p>
                        <button
                          type="button"
                          className="action-btn-primary"
                          style={{ fontSize: 11, padding: "6px 12px" }}
                          onClick={handleSugerirMaterialesConIA}
                        >
                          Generar Materiales con IA ahora
                        </button>
                      </div>
                    ) : (
                      <div className="table-touch-container" style={{ border: "1px solid var(--border-hairline)", borderRadius: 6, overflow: "hidden" }}>
                        <table className="financial-breakdown-table" style={{ fontSize: 11.5 }}>
                          <thead>
                            <tr style={{ background: "var(--bg-surface-subtle)" }}>
                              <th style={{ width: 40, textAlign: "center" }}>¿Gastar?</th>
                              <th>Material / Insumo</th>
                              <th>Origen</th>
                              <th style={{ width: 100 }}>Cantidad</th>
                              <th style={{ width: 130 }}>Costo Unitario ($)</th>
                              <th style={{ width: 120, textAlign: "right" }}>Subtotal ($)</th>
                              <th style={{ width: 60, textAlign: "center" }}>Acción</th>
                            </tr>
                          </thead>
                          <tbody>
                            {itemsGastos.map((item) => {
                              const subtotalItem = item.incluido ? item.cantidad * item.costoUnitario : 0;
                              return (
                                <tr
                                  key={item.id}
                                  style={{
                                    opacity: item.incluido ? 1 : 0.45,
                                    background: item.incluido ? undefined : "rgba(0,0,0,0.02)",
                                  }}
                                >
                                  {/* Checkbox: Qué se gasta */}
                                  <td style={{ textAlign: "center" }}>
                                    <input
                                      type="checkbox"
                                      checked={item.incluido}
                                      onChange={() => handleToggleIncluirItem(item.id)}
                                      title={item.incluido ? "Gasto incluido en presupuesto" : "Gasto omitido ($0)"}
                                      style={{ cursor: "pointer", width: 16, height: 16 }}
                                    />
                                  </td>

                                  {/* Nombre y detalles */}
                                  <td>
                                    <strong>{item.nombre}</strong>
                                    <div style={{ display: "flex", gap: 6, alignItems: "center", marginTop: 2 }}>
                                      <small style={{ color: "var(--ink-muted)", fontSize: 10 }}>
                                        {item.categoria} · {item.proveedor || "Proveedor"}
                                      </small>
                                      {!item.incluido && (
                                        <span className="status-pill" data-tone="neutral" style={{ fontSize: 9 }}>
                                          Omitido ($0)
                                        </span>
                                      )}
                                    </div>
                                    {item.justificacion && (
                                      <small style={{ display: "block", color: "var(--ink-secondary)", fontSize: 9.5, fontStyle: "italic", marginTop: 2 }}>
                                        Nota: {item.justificacion}
                                      </small>
                                    )}
                                  </td>

                                  {/* Badge de Origen */}
                                  <td>
                                    {item.origen === "IA" ? (
                                      <span className="status-pill" data-tone="safe" style={{ fontSize: 9.5 }}>
                                        IA Gemini
                                      </span>
                                    ) : item.origen === "CATALOGO" ? (
                                      <span className="status-pill" data-tone="neutral" style={{ fontSize: 9.5 }}>
                                        Catálogo
                                      </span>
                                    ) : (
                                      <span className="status-pill" data-tone="warning" style={{ fontSize: 9.5 }}>
                                        Manual
                                      </span>
                                    )}
                                  </td>

                                  {/* Cantidad editable */}
                                  <td>
                                    <input
                                      type="number"
                                      min="1"
                                      disabled={!item.incluido}
                                      value={item.cantidad}
                                      onChange={(e) => handleUpdateCantidadItem(item.id, parseInt(e.target.value, 10))}
                                      style={{
                                        width: "100%",
                                        height: 26,
                                        fontSize: 11.5,
                                        fontWeight: 700,
                                        textAlign: "center",
                                        borderRadius: 4,
                                        border: "1px solid var(--border-hairline)",
                                        background: item.incluido ? "#fff" : "transparent",
                                      }}
                                    />
                                  </td>

                                  {/* Costo Unitario editable */}
                                  <td>
                                    <input
                                      type="number"
                                      step="500"
                                      min="0"
                                      disabled={!item.incluido}
                                      value={item.costoUnitario}
                                      onChange={(e) => handleUpdateCostoUnitarioItem(item.id, parseInt(e.target.value, 10))}
                                      style={{
                                        width: "100%",
                                        height: 26,
                                        fontSize: 11.5,
                                        fontWeight: 700,
                                        textAlign: "right",
                                        borderRadius: 4,
                                        border: "1px solid var(--border-hairline)",
                                        background: item.incluido ? "#fff" : "transparent",
                                      }}
                                    />
                                  </td>

                                  {/* Subtotal calculado */}
                                  <td style={{ textAlign: "right", fontWeight: 700, color: item.incluido ? "var(--ink-primary)" : "var(--ink-muted)" }}>
                                    {formatCOPCurrency(subtotalItem)}
                                  </td>

                                  {/* Eliminar ítem */}
                                  <td style={{ textAlign: "center" }}>
                                    <button
                                      type="button"
                                      onClick={() => handleEliminarItem(item.id)}
                                      style={{
                                        border: "1px solid var(--border-hairline)",
                                        background: "#fff",
                                        borderRadius: 4,
                                        cursor: "pointer",
                                        padding: "2px 6px",
                                        fontSize: 10.5,
                                        color: "#dc2626",
                                        fontWeight: 600,
                                      }}
                                      title="Eliminar ítem del presupuesto"
                                    >
                                      Quitar
                                    </button>
                                  </td>
                                </tr>
                              );
                            })}
                            <tr style={{ background: "rgba(0, 51, 160, 0.04)", fontWeight: 700 }}>
                              <td colSpan={5} style={{ textAlign: "right" }}>
                                Total Gasto Materiales Seleccionados ({itemsActivos.length} activos):
                              </td>
                              <td style={{ textAlign: "right", color: "#b45309", fontSize: 13 }}>
                                {formatCOPCurrency(totalGastoMateriales)}
                              </td>
                              <td></td>
                            </tr>
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>

                  {/* SECCIÓN 2: GASTOS DE PAGOS AL FACILITADOR (HONORARIOS & RETENCIONES) */}
                  <div style={{ marginBottom: 20 }}>
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 8, flexWrap: "wrap", gap: 6 }}>
                      <h4 style={{ margin: 0, fontSize: 14, color: "var(--ink-primary)", display: "flex", alignItems: "center", gap: 6 }}>
                        <span>2. Gastos en Pagos al Facilitador &amp; Deducciones Tributarias</span>
                        <span className="mono-code" style={{ fontSize: 11, color: "var(--sura-blue)", fontWeight: 700 }}>
                          (Nosotros fijamos las cuentas)
                        </span>
                      </h4>
                    </div>

                    <div
                      style={{
                        padding: 14,
                        background: "var(--bg-surface-subtle)",
                        borderRadius: 8,
                        border: "1px solid var(--border-hairline)",
                        display: "grid",
                        gridTemplateColumns: "repeat(auto-fit, minmax(280px, 1fr))",
                        gap: 14,
                      }}
                    >
                      {/* Sub-bloque 1: Facilitador y Honorarios */}
                      <div
                        style={{
                          background: "#ffffff",
                          padding: 12,
                          borderRadius: 8,
                          border: "1px solid var(--border-hairline)",
                          display: "flex",
                          flexDirection: "column",
                          justifyContent: "space-between",
                        }}
                      >
                        <div>
                          <div style={{ display: "flex", alignItems: "center", gap: 6, marginBottom: 6 }}>
                            <input
                              type="checkbox"
                              checked={incluirHonorariosFacilitador}
                              onChange={() => setIncluirHonorariosFacilitador(!incluirHonorariosFacilitador)}
                              id="chk-honorarios"
                              style={{ cursor: "pointer", width: 16, height: 16 }}
                            />
                            <label htmlFor="chk-honorarios" style={{ fontSize: 12, fontWeight: 700, cursor: "pointer", margin: 0 }}>
                              Reconocer Honorarios de Campo
                            </label>
                          </div>

                          <div style={{ fontSize: 13, fontWeight: 700, color: "var(--sura-blue)" }}>
                            {selectedFacilitador.nombre_completo}
                          </div>
                          <small style={{ color: "var(--ink-secondary)", fontSize: 11, display: "block" }}>
                            CC {selectedFacilitador.documento_identidad} · {selectedFacilitador.especialidad}
                          </small>

                          <div style={{ marginTop: 10, display: "flex", alignItems: "center", gap: 6 }}>
                            <span style={{ fontSize: 11 }}>Tarifa/Hora pactada:</span>
                            <input
                              type="number"
                              step="1000"
                              disabled={!incluirHonorariosFacilitador}
                              value={tarifaHoraEfectiva}
                              onChange={(e) => setCustomTarifaHora(parseInt(e.target.value, 10) || 0)}
                              style={{ width: 100, height: 28, fontSize: 11.5, fontWeight: 700, padding: "0 6px", borderRadius: 4, border: "1px solid var(--border-hairline)" }}
                            />
                            <span style={{ fontSize: 11 }}>x {duracionHoras}h</span>
                          </div>
                        </div>

                        <div style={{ marginTop: 10, paddingTop: 8, borderTop: "1px dashed var(--border-hairline)", fontSize: 12.5, fontWeight: 700, color: "#0369a1" }}>
                          Subtotal Honorarios: {formatCOPCurrency(subtotalHonorariosBrutos)}
                        </div>
                      </div>

                      {/* Sub-bloque 2: Viáticos de Movilidad */}
                      <div
                        style={{
                          background: "#ffffff",
                          padding: 12,
                          borderRadius: 8,
                          border: "1px solid var(--border-hairline)",
                          display: "flex",
                          flexDirection: "column",
                          justifyContent: "space-between",
                        }}
                      >
                        <div>
                          <div style={{ display: "flex", alignItems: "center", gap: 6, marginBottom: 6 }}>
                            <input
                              type="checkbox"
                              checked={incluirViaticosFacilitador}
                              onChange={() => setIncluirViaticosFacilitador(!incluirViaticosFacilitador)}
                              id="chk-viaticos"
                              style={{ cursor: "pointer", width: 16, height: 16 }}
                            />
                            <label htmlFor="chk-viaticos" style={{ fontSize: 12, fontWeight: 700, cursor: "pointer", margin: 0 }}>
                              Reconocer Viáticos y Alimentación
                            </label>
                          </div>

                          <div style={{ display: "flex", alignItems: "center", gap: 6, marginTop: 8 }}>
                            <span style={{ fontSize: 11 }}>Monto Viáticos ($):</span>
                            <input
                              type="number"
                              step="1000"
                              disabled={!incluirViaticosFacilitador}
                              value={viaticosEfectivos}
                              onChange={(e) => setCustomViaticosFacilitador(parseInt(e.target.value, 10) || 0)}
                              style={{ width: 110, height: 28, fontSize: 11.5, fontWeight: 700, padding: "0 6px", borderRadius: 4, border: "1px solid var(--border-hairline)" }}
                            />
                          </div>
                          <small style={{ color: "var(--ink-muted)", fontSize: 10.5, display: "block", marginTop: 4 }}>
                            Zona: {matchedZonaTransporte.nombre_zona}
                          </small>
                        </div>

                        <div style={{ marginTop: 10, paddingTop: 8, borderTop: "1px dashed var(--border-hairline)", fontSize: 12.5, fontWeight: 700, color: "var(--ink-primary)" }}>
                          Total Bruto Facilitador: {formatCOPCurrency(totalBrutoFacilitador)}
                        </div>
                      </div>

                      {/* Sub-bloque 3: Retenciones de Ley (ReteFuente & ReteICA) - Opciones Visibles */}
                      <div
                        style={{
                          gridColumn: "1 / -1",
                          padding: "14px 16px",
                          background: "#fffbeb",
                          borderRadius: 8,
                          border: "1.5px solid #fde68a",
                          boxShadow: "0 1px 3px rgba(217, 119, 6, 0.08)",
                        }}
                      >
                        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 12, flexWrap: "wrap", gap: 8 }}>
                          <div>
                            <strong style={{ fontSize: 13, color: "#92400e", display: "flex", alignItems: "center", gap: 6 }}>
                              <span>Retenciones de Ley (DIAN y Alcaldía)</span>
                              <span style={{ fontSize: 11, fontWeight: 600, color: "#b45309", background: "#fef3c7", padding: "2px 8px", borderRadius: 12, border: "1px solid #fde68a" }}>
                                Opciones visibles para selección rápida
                              </span>
                            </strong>
                            <small style={{ color: "#78350f", fontSize: 11, display: "block", marginTop: 2 }}>
                              Aplica sobre la base de honorarios brutos ({formatCOPCurrency(subtotalHonorariosBrutos)})
                            </small>
                          </div>
                          <div style={{ textAlign: "right" }}>
                            <span style={{ fontSize: 11, color: "#92400e" }}>Total Retenciones: </span>
                            <strong style={{ fontSize: 12.5, color: "#b91c1c" }}>
                              - {formatCOPCurrency(reteFuenteFacilitador + reteIcaFacilitador)}
                            </strong>
                          </div>
                        </div>

                        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(300px, 1fr))", gap: 14 }}>
                          {/* Columna ReteFuente */}
                          <div style={{ background: "#ffffff", padding: "12px", borderRadius: 8, border: "1px solid #fcd34d" }}>
                            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 8 }}>
                              <div>
                                <span style={{ fontSize: 12, fontWeight: 700, color: "#92400e" }}>
                                  ReteFuente (DIAN)
                                </span>
                                <span style={{ fontSize: 10.5, color: "#78350f", marginLeft: 6 }}>
                                  ({tarifaReteFuentePresupuesto}%)
                                </span>
                              </div>
                              <span style={{ fontSize: 12, fontWeight: 800, color: "#b91c1c" }}>
                                - {formatCOPCurrency(reteFuenteFacilitador)}
                              </span>
                            </div>

                            {/* Opciones Visibles ReteFuente */}
                            <div style={{ display: "grid", gridTemplateColumns: "repeat(2, 1fr)", gap: 6 }}>
                              {[
                                { pct: 0, label: "0% Exento", desc: "Art. 383 E.T." },
                                { pct: 4, label: "4% Servicios", desc: "Servicios grales" },
                                { pct: 10, label: "10% Declarante", desc: "Declarante renta" },
                                { pct: 11, label: "11% No Declarante", desc: "No declarante" },
                              ].map((rf) => {
                                const isSelected = tarifaReteFuentePresupuesto === rf.pct;
                                return (
                                  <button
                                    key={rf.pct}
                                    type="button"
                                    onClick={() => setTarifaReteFuentePresupuesto(rf.pct)}
                                    style={{
                                      padding: "8px 10px",
                                      borderRadius: 6,
                                      border: isSelected ? "2px solid #d97706" : "1px solid #e5e7eb",
                                      background: isSelected ? "#fef3c7" : "#fafafa",
                                      cursor: "pointer",
                                      textAlign: "left",
                                      transition: "all 0.15s ease",
                                      boxShadow: isSelected ? "0 1px 4px rgba(217, 119, 6, 0.25)" : "none",
                                    }}
                                  >
                                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                                      <span style={{ fontSize: 11.5, fontWeight: isSelected ? 800 : 600, color: isSelected ? "#92400e" : "#1f2937" }}>
                                        {rf.label}
                                      </span>
                                      {isSelected && <span style={{ fontSize: 11, color: "#d97706", fontWeight: 800 }}>✓</span>}
                                    </div>
                                    <div style={{ fontSize: 10, color: isSelected ? "#b45309" : "#6b7280", marginTop: 2 }}>
                                      {rf.desc}
                                    </div>
                                  </button>
                                );
                              })}
                            </div>
                          </div>

                          {/* Columna ReteICA */}
                          <div style={{ background: "#ffffff", padding: "12px", borderRadius: 8, border: "1px solid #fcd34d" }}>
                            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 8 }}>
                              <div>
                                <span style={{ fontSize: 12, fontWeight: 700, color: "#92400e" }}>
                                  ReteICA (Alcaldía)
                                </span>
                                <span style={{ fontSize: 10.5, color: "#78350f", marginLeft: 6 }}>
                                  ({tarifaReteIcaPresupuesto}‰)
                                </span>
                              </div>
                              <span style={{ fontSize: 12, fontWeight: 800, color: "#b91c1c" }}>
                                - {formatCOPCurrency(reteIcaFacilitador)}
                              </span>
                            </div>

                            {/* Opciones Visibles ReteICA */}
                            <div style={{ display: "grid", gridTemplateColumns: "repeat(2, 1fr)", gap: 6 }}>
                              {[
                                { mil: 0, label: "0‰ Exento", desc: "No aplica" },
                                { mil: 7, label: "7‰ General", desc: "Servicios grales" },
                                { mil: 9.66, label: "9.66‰ Cartagena", desc: "SST Cartagena" },
                                { mil: 10, label: "10‰ Otras Cds.", desc: "Otras ciudades" },
                              ].map((ri) => {
                                const isSelected = tarifaReteIcaPresupuesto === ri.mil;
                                return (
                                  <button
                                    key={ri.mil}
                                    type="button"
                                    onClick={() => setTarifaReteIcaPresupuesto(ri.mil)}
                                    style={{
                                      padding: "8px 10px",
                                      borderRadius: 6,
                                      border: isSelected ? "2px solid #d97706" : "1px solid #e5e7eb",
                                      background: isSelected ? "#fef3c7" : "#fafafa",
                                      cursor: "pointer",
                                      textAlign: "left",
                                      transition: "all 0.15s ease",
                                      boxShadow: isSelected ? "0 1px 4px rgba(217, 119, 6, 0.25)" : "none",
                                    }}
                                  >
                                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                                      <span style={{ fontSize: 11.5, fontWeight: isSelected ? 800 : 600, color: isSelected ? "#92400e" : "#1f2937" }}>
                                        {ri.label}
                                      </span>
                                      {isSelected && <span style={{ fontSize: 11, color: "#d97706", fontWeight: 800 }}>✓</span>}
                                    </div>
                                    <div style={{ fontSize: 10, color: isSelected ? "#b45309" : "#6b7280", marginTop: 2 }}>
                                      {ri.desc}
                                    </div>
                                  </button>
                                );
                              })}
                            </div>
                          </div>
                        </div>

                        {/* Fila Resumen Giro Neto */}
                        <div
                          style={{
                            marginTop: 12,
                            paddingTop: 10,
                            borderTop: "1px dashed #d97706",
                            display: "flex",
                            justifyContent: "space-between",
                            alignItems: "center",
                            flexWrap: "wrap",
                            gap: 8,
                          }}
                        >
                          <div style={{ fontSize: 12, color: "#78350f" }}>
                            Bruto Facilitador: <strong>{formatCOPCurrency(totalBrutoFacilitador)}</strong> (Honorarios {formatCOPCurrency(subtotalHonorariosBrutos)} + Viáticos {formatCOPCurrency(viaticosEfectivos)})
                          </div>
                          <div
                            style={{
                              fontSize: 13.5,
                              fontWeight: 800,
                              color: "#059669",
                              background: "#ecfdf5",
                              padding: "5px 12px",
                              borderRadius: 6,
                              border: "1.5px solid #a7f3d0",
                            }}
                          >
                            Giro Neto Facilitador: {formatCOPCurrency(netoGiroFacilitador)}
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* SECCIÓN 3: ESTADO DE RESULTADOS OPERATIVO (P&L) */}
                  <div
                    style={{
                      padding: 16,
                      background: porcentajeMargenSolprosig >= 25 ? "rgba(16, 185, 129, 0.06)" : "rgba(245, 158, 11, 0.06)",
                      borderRadius: 8,
                      border: `1.5px solid ${porcentajeMargenSolprosig >= 25 ? "rgba(16, 185, 129, 0.25)" : "rgba(245, 158, 11, 0.25)"}`,
                    }}
                  >
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 10, flexWrap: "wrap", gap: 8 }}>
                      <h4 style={{ margin: 0, fontSize: 14, color: porcentajeMargenSolprosig >= 25 ? "#065f46" : "#92400e" }}>
                        3. Estado de Resultados del Servicio (P&amp;L Operativo Solprosig)
                      </h4>
                      <button
                        type="button"
                        className="action-btn-primary"
                        style={{ fontSize: 11.5, padding: "6px 14px", cursor: "pointer" }}
                        onClick={() => {
                          onUpdateProposal({
                            presupuestoGastos: {
                              itemsGastos,
                              totalGastoMateriales,
                              totalBrutoFacilitador,
                              gastoTransporteEfectivo: 0,
                              totalGastosDirectos,
                              margenNetoSolprosig,
                              porcentajeMargenSolprosig,
                              tarifaReteFuente: tarifaReteFuentePresupuesto,
                              tarifaReteIca: tarifaReteIcaPresupuesto,
                              netoGiroFacilitador,
                            },
                          });
                          setGuardadoPresupuestoFeedback("Presupuesto, gastos y retenciones aplicados exitosamente a la cotización.");
                          setTimeout(() => setGuardadoPresupuestoFeedback(null), 4000);
                        }}
                      >
                        Guardar y Aplicar Balance al Servicio
                      </button>
                    </div>

                    <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))", gap: 12, fontSize: 12 }}>
                      <div>
                        <span style={{ color: "var(--ink-secondary)" }}>Facturación Base Cliente:</span>
                        <div style={{ fontWeight: 800, fontSize: 15, color: "var(--ink-primary)" }}>
                          {formatCOPCurrency(facturacionVentaCliente)}
                        </div>
                        <small style={{ fontSize: 10, color: "var(--ink-muted)" }}>
                          Precio antes de IVA ({canal === "ARL_SURA" ? `0% IVA Convenio ${nombreArl || "ARL"}` : "+19% IVA"})
                        </small>
                      </div>

                      <div>
                        <span style={{ color: "#b91c1c" }}>(-) Costos Directos Seleccionados:</span>
                        <div style={{ fontWeight: 800, fontSize: 15, color: "#b91c1c" }}>
                          - {formatCOPCurrency(totalGastosDirectos)}
                        </div>
                        <small style={{ fontSize: 10, color: "var(--ink-muted)" }}>
                          Materiales ({formatCOPCurrency(totalGastoMateriales)}) + Facilitador ({formatCOPCurrency(totalBrutoFacilitador)})
                        </small>
                      </div>

                      <div>
                        <span style={{ color: porcentajeMargenSolprosig >= 25 ? "#047857" : "#b45309", fontWeight: 700 }}>
                          (=) Margen Operativo Neto Solprosig:
                        </span>
                        <div style={{ fontWeight: 900, fontSize: 18, color: porcentajeMargenSolprosig >= 25 ? "#059669" : "#d97706" }}>
                          {formatCOPCurrency(margenNetoSolprosig)}
                        </div>
                        <span
                          className="status-pill"
                          data-tone={porcentajeMargenSolprosig >= 25 ? "safe" : porcentajeMargenSolprosig >= 15 ? "neutral" : "danger"}
                          style={{ fontSize: 10.5, fontWeight: 700 }}
                        >
                          {porcentajeMargenSolprosig}% de Rentabilidad Operativa
                        </span>
                      </div>
                    </div>
                  </div>
                </div>
              );
            })()}

            {previewTab === "TRAZA_MULTI_AGENTE" && (
              <div className="document-sheet-preview">
                <div className="doc-masthead">
                  <div>
                    <span className="mono-code" style={{ color: "var(--sura-blue)", fontWeight: 700 }}>
                      CO-CREACIÓN DOCUMENTAL ASISTIDA · GOOGLE GEMINI FLASH
                    </span>
                    <h3 style={{ fontSize: 15, marginTop: 2 }}>
                      Auditoría y Trazabilidad del Documento
                    </h3>
                  </div>
                </div>
                {agentTraceLogs.length === 0 ? (
                  <p className="text-muted" style={{ fontSize: 12.5 }}>
                    Haz clic en <strong>&quot;Estructurar Propuesta &amp; Metodología con Gemini&quot;</strong> en el Panel 1 o 2 para ver la trazabilidad de la co-creación y el sello SHA-256.
                  </p>
                ) : (
                  agentTraceLogs.map((log) => (
                    <div key={log.agentId} className="timeline-card">
                      <div className="flex-between">
                        <strong>[{log.agentId}] {log.agentName}</strong>
                        <span className="status-pill" data-tone={log.status === "BLOCKED" ? "danger" : "safe"}>
                          {log.status} · {log.durationMs}ms
                        </span>
                      </div>
                      <p style={{ fontSize: 12, margin: 0 }}>{log.summary}</p>
                    </div>
                  ))
                )}
              </div>
            )}

            {previewTab === "PAYLOAD_JSON" && (
              <pre
                className="mono-code"
                style={{
                  background: "#0f172a",
                  color: "#e2e8f0",
                  padding: 14,
                  borderRadius: "var(--radius-subtle)",
                  overflowX: "auto",
                  maxHeight: 420,
                }}
              >
                {JSON.stringify(
                  {
                    input_matrix: {
                      cliente: {
                        canal,
                        empresa_usuaria_nombre: empresaNombre,
                        nit: empresaNit,
                        contacto_email: contactoEmail,
                      },
                      parametros_evento: {
                        tipo_actividad: tipoActividad,
                        tematica_sst: tematicaSst,
                        aforo_personas: aforoPersonas,
                        espacio,
                        municipio_zona: municipioZona,
                        duracion_horas: duracionHoras,
                        requiere_insumos: requiereInsumos,
                        insumos_sugeridos: resolvedInsumos.map((i) => i.sku),
                      },
                    },
                    firewall_status: {
                      ...firewallScan,
                      sha256: sha256FirewallHash,
                    },
                  },
                  null,
                  2,
                )}
              </pre>
            )}

            {scheduledActivity && <div className="quote-schedule-link"><div><strong>Actividad agendada</strong><span>{new Date(scheduledActivity.start_time).toLocaleDateString("es-CO", { timeZone: "America/Bogota", day: "numeric", month: "long", year: "numeric" })} · {bogotaTime(scheduledActivity.start_time)}–{bogotaTime(scheduledActivity.end_time)}</span></div>{onOpenAgenda && <button type="button" className="action-btn-outline" onClick={onOpenAgenda}>Ver actividad en la agenda ↗</button>}</div>}
            <div className="quote-actions" aria-label="Acciones de la propuesta">
              {handleApproveAndSaveToBacklog && !scheduledActivity && (
                <button
                  type="button"
                  className="action-btn-outline"
                  onClick={handleApproveAndSaveToBacklog}
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    gap: 6,
                    borderColor: "var(--sura-blue)",
                    color: "var(--sura-blue)",
                  }}
                >
                  <svg width={14} height={14} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round">
                    <rect x="3" y="4" width="18" height="18" rx="2" ry="2" />
                    <line x1="16" y1="2" x2="16" y2="6" />
                    <line x1="8" y1="2" x2="8" y2="6" />
                    <line x1="3" y1="10" x2="21" y2="10" />
                  </svg>
                  <span>Guardar en Bandeja Por Agendar</span>
                </button>
              )}
              <button
                type="button"
                className="action-btn-outline"
                disabled={exportBlocked}
                onClick={() => handleBinaryPdfAction("1A", "DOWNLOAD", docOrientation)}
              >
                Descargar PDF sin precios
              </button>
              {canSeeFinancials && (
                <button
                  type="button"
                  className="action-btn-outline"
                  disabled={exportBlocked}
                  onClick={() => handleBinaryPdfAction("1B", "DOWNLOAD", docOrientation)}
                >
                  Descargar PDF financiero ({canal === "ARL_SURA" ? "0% IVA" : "19% IVA"})
                </button>
              )}
              {canDispatchQuote ? (
                <button
                  type="button"
                  className="action-btn-primary"
                  disabled={budgetFlow && (budgetLocked || !budgetConfirmed)}
                  onClick={handleDispatchDualQuote}
                >
                  Enviar propuesta
                </button>
              ) : (
                <span className="status-pill" data-tone="neutral" title="El despacho formal lo ejecuta Coordinación de Operaciones o Gerencia General">
                  Despacho a cargo de Operaciones
                </span>
              )}
            </div>

            <div className="mobile-panel-dock">
              <button
                type="button"
                className="action-btn-outline mobile-dock-btn"
                onClick={() => setMobileCol(2)}
                title="Volver al Pipeline IA"
              >
                <svg width={15} height={15} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round"><line x1="19" y1="12" x2="5" y2="12"/><polyline points="12 19 5 12 12 5"/></svg>
                <span>Volver a IA</span>
              </button>
              <button
                type="button"
                className="action-btn-primary mobile-dock-btn"
                disabled={exportBlocked}
                onClick={() => handleBinaryPdfAction(canSeeFinancials ? "1B" : "1A", "DOWNLOAD", docOrientation)}
                title="Descargar propuesta oficial en PDF"
              >
                <svg width={16} height={16} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>
                <span>Descargar PDF</span>
              </button>
            </div>
          </div>
        </section>
      </main>
    </>
  );
};


