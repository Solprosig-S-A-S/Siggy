import { MapLocation } from "../../supabase/functions/_shared/location.ts";
import { canUseLine, hasPermission, normalizeRole } from "../../supabase/functions/_shared/accessControl.ts";
import { CoordinateLocationPicker } from "./CoordinateLocationPicker";
import type { ProposalGenerationFeedback } from "../types/proposal";
import { DocumentLayoutEditor } from "./DocumentLayoutEditor";
import type { DualDocumentCompilerInput } from "../../supabase/functions/_shared/pdfCompiler.ts";
import { normalizeDocumentLayout } from "../../supabase/functions/_shared/documentLayout.ts";
import { EmailField } from "./EmailField";
import { FIELD_LIMITS, nitError } from "../../supabase/functions/_shared/inputConstraints.ts";
import { bogotaDate, bogotaTime, LudicaCalendarEvent } from "../services/ludicaCalendarService";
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
  CanalCliente,
  CotizacionGuardadaRecord,
  DinamicaRagItem,
  FacilitadorConPila,
  InsumoHomologado,
  RolSistema,
  TipoActividad,
  TipoEspacio,
  ZonaTransporte,
} from "../types/enterprise";
import { formatCOPCurrency } from "../lib/supabase";
import { AgentExecutionStepLog } from "../services/geminiMultiAgentEngine";
import { ProposalEditor, ProposalSummary } from "./ProposalEditor";
import { ProposalApproach, ProposalGenerationOptions, StructuredProposalDraft } from "../types/proposal";

interface TimelinePhaseItem {
  minuto_inicio: number;
  minuto_fin: number;
  fase: string;
  descripcion_vivencial: string;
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
  cotizacionesGuardadas: CotizacionGuardadaRecord[];
  onLoadSavedQuote: (cot: CotizacionGuardadaRecord) => void;

  canal: CanalCliente;
  setCanal: (c: CanalCliente) => void;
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
  resolvedInsumos: InsumoHomologado[];
  matchedZonaTransporte: ZonaTransporte;
  costoTransportePersonalizado?: number | null;
  setCostoTransportePersonalizado?: (val: number | null) => void;

  matchedDinamica: DinamicaRagItem;
  onUpdateObjective: (objective: string) => void;
  buildDocumentInput: (orientation?: "portrait" | "landscape") => DualDocumentCompilerInput;
  proposalDraft: StructuredProposalDraft;
  onUpdateProposal: (patch: Partial<StructuredProposalDraft>) => void;
  generationOptions: ProposalGenerationOptions;
  onChangeGenerationOptions: (options: ProposalGenerationOptions) => void;
  cosineSimilarityScore: number;
  timelinePhases: TimelinePhaseItem[];
  isEditingTimelinePhases: boolean;
  setIsEditingTimelinePhases: (editing: boolean) => void;
  handleUpdateTimelinePhase: (idx: number, field: "fase" | "descripcion_vivencial", val: string) => void;
  customMethodologicalNotes: string;
  setCustomMethodologicalNotes: (notes: string) => void;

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
  cotizacionesGuardadas,
  onLoadSavedQuote,

  canal,
  setCanal,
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
  resolvedInsumos,
  matchedZonaTransporte,
  costoTransportePersonalizado,
  setCostoTransportePersonalizado,

  matchedDinamica,
  onUpdateObjective,
  buildDocumentInput,
  proposalDraft,
  onUpdateProposal,
  generationOptions,
  onChangeGenerationOptions,
  cosineSimilarityScore,
  timelinePhases,
  isEditingTimelinePhases,
  setIsEditingTimelinePhases,
  handleUpdateTimelinePhase,
  customMethodologicalNotes,
  setCustomMethodologicalNotes,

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
  const setCustomPrompt = (instructions: string) => onChangeGenerationOptions({ ...generationOptions, instructions });
  const objectiveText = matchedDinamica.objetivo_pedagogico;
  const setObjectiveText = onUpdateObjective;

  // Estados para orientación PDF, edición en vivo y diagramación de imágenes
  const docOrientation = proposalDraft.layout?.orientation || "portrait";
  const setDocOrientation = (orientation: "portrait" | "landscape") => onUpdateProposal({ layout: { ...normalizeDocumentLayout(proposalDraft.layout), orientation } });
  const documentPanelRef = useRef<HTMLElement>(null);
  const proposalBlocked = agentTraceLogs.some((log) => log.status === "BLOCKED");
  const proposalStatus = isRunningPipeline
    ? "Generando propuesta"
    : proposalBlocked
      ? "Requiere revisión"
      : agentTraceLogs.length > 0
        ? "Borrador generado"
        : cotizacionesGuardadas.some((quote) => quote.codigo_consecutivo === consecutivoActual)
          ? "Propuesta guardada"
          : "Sin generar";

  const handleViewDocument = () => {
    setMobileCol(3);
    requestAnimationFrame(() => {
      documentPanelRef.current?.scrollIntoView({ block: "start", behavior: "auto" });
    });
  };

  const handleSelectEnfoque = (approach: ProposalApproach) => {
    onChangeGenerationOptions({ ...generationOptions, approach });
  };

  // Modalidad / Opciones de Materiales e Insumos en la Ficha de Costeo
  const [modalidadMateriales, setModalidadMateriales] = useState<
    "DOMICILIO_NUEVO" | "STOCK_REUTILIZABLE" | "SEDE_CLIENTE"
  >("DOMICILIO_NUEVO");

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

  const generationNotice = generationFeedback ? <div className="gemini-generation-feedback" data-state={generationFeedback.state} role={generationFeedback.state === "error" ? "alert" : "status"} aria-live="polite">
    <p>{generationFeedback.message}</p>
    {generationFeedback.state === "loading" && <small>{generationSeconds} s transcurridos · El documento se actualizará cuando la respuesta esté completa y validada.</small>}
    {generationFeedback.state === "error" && onOpenGeminiSettings && <button type="button" onClick={onOpenGeminiSettings}>Revisar conexión de Gemini</button>}
    {generationFeedback.state === "success" && <button type="button" onClick={handleViewDocument}>Ver documento generado ↓</button>}
  </div> : null;

  const handleRunPipelineWithMobileSwitch = () => {
    handleGenerateQuote({ approach: enfoque, instructions: customPrompt });
    if (typeof window !== "undefined" && window.innerWidth <= 900) {
      setMobileCol(2);
    }
  };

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
              title="Colapsar u ocultar panel de configuración para ampliar aún más el documento"
            >
              <svg width={14} height={14} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round">
                {isCol1Collapsed ? <polyline points="9 18 15 12 9 6"/> : <polyline points="15 18 9 12 15 6"/>}
              </svg>
              <span>{isCol1Collapsed ? "Mostrar Configuración" : "Ocultar Configuración"}</span>
            </button>
            <button type="button" className="action-btn-outline" onClick={handleViewDocument}>
              Ver propuesta <span aria-hidden="true">↓</span>
            </button>
          </div>
        </div>

        {/* HISTORIAL RÁPIDO DE COTIZACIONES ACTIVAS */}
        <div className="quote-history-bar">
          <span className="quote-history-label">
            Recientes ({visibleCotizaciones.length})
          </span>
          <div className="quote-history-pills">
            {visibleCotizaciones.slice(0, 8).map((cot) => (
              <button
                key={cot.id}
                type="button"
                className="history-pill-btn"
                data-active={consecutivoActual === cot.codigo_consecutivo}
                onClick={() => onLoadSavedQuote(cot)}
              >
                <span className="mono-code">{cot.codigo_consecutivo}</span>
                <span>· {cot.empresa_nombre.slice(0, 24)}</span>
                <span className="status-pill" data-tone="safe">
                  {cot.canal === "ARL_SURA" ? "SURA 0%" : "PART 19%"}
                </span>
              </button>
            ))}
            {visibleCotizaciones.length === 0 && <span className="text-muted">Aún no hay cotizaciones guardadas en tu línea.</span>}
          </div>
        </div>
      </div>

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
                <div>
                  <label htmlFor="quote-company-name" style={{ fontSize: 11.5, fontWeight: 700, color: "var(--ink-secondary)", display: "block", marginBottom: 4 }}>
                    Razón Social de la Empresa Usuaria
                  </label>
                  <input
                    id="quote-company-name"
                    type="text"
                    className="input-clean"
                    value={empresaNombre}
                    maxLength={FIELD_LIMITS.company}
                    aria-label="Razón social de la empresa"
                    onChange={(e) => setEmpresaNombre(e.target.value)}
                    placeholder="Ej. Contecar S.A. / Sociedad Portuaria de Cartagena"
                  />
                </div>

                <div className="grid-responsive-two" style={{ gap: 12 }}>
                  <div>
                    <label htmlFor="quote-company-nit" style={{ fontSize: 11.5, fontWeight: 700, color: "var(--ink-secondary)", display: "block", marginBottom: 4 }}>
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
                    <small id="quote-nit-hint" className={nitError(empresaNit) ? "field-constraint-error" : "field-constraint-hint"} style={{ display: "block", marginTop: 4 }}>
                      {nitError(empresaNit) || "Incluye dígito de verificación."}
                    </small>
                  </div>

                  <div>
                    <EmailField id="quote-company-email" label="Correo de contacto / despacho" value={contactoEmail} onChange={setContactoEmail} />
                  </div>
                </div>

                {canal === "ARL_SURA" && (
                  <div style={{ paddingTop: 4 }}>
                    <EmailField id="quote-manager-email" label="Correo del gestor ARL SURA (Opcional)" value={gestorSuraEmail} onChange={setGestorSuraEmail} placeholder="gestor@sura.com.co" />
                  </div>
                )}
              </div>
            </div>

            {/* 2. CANAL COMERCIAL */}
            <div className="field-group">
              <div className="field-label">
                <span>2. Canal comercial</span>
                <span className="mono-code">
                  {canal === "ARL_SURA" ? "IVA 0% · DUAL" : "IVA 19% · UNIFICADO"}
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
                  <strong>CONVENIO ARL SURA</strong>
                  <span>Salida Dual (1A Cero Precios / 1B 0% IVA)</span>
                </button>
                <button
                  type="button"
                  className="canal-card-btn"
                  data-selected={canal === "PARTICULAR"}
                  data-canal="PARTICULAR"
                  onClick={() => setCanal("PARTICULAR")}
                >
                  <strong>CLIENTE PARTICULAR</strong>
                  <span>Propuesta Integral Directa (IVA 19%)</span>
                </button>
              </div>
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
                  if (next === "LUDICA") setTematicaSst(tematicasChips[0]);
                  else if (next === "NO_LUDICA") setTematicaSst(tematicasChips[3] || "Consultoría Técnica SG-SST");
                }}
                style={{ fontWeight: 600, width: "100%" }}
              >
                <option value="LUDICA" disabled={!canUseLudica}>Línea A: Lúdica Vivencial (Dinámicas y Talleres)</option>
                <option value="NO_LUDICA" disabled={!canUseTecnica}>Línea B: Técnica Consultoría (Higiene y SG-SST)</option>
                <option value="MIXTA" disabled={!canUseMixta}>Intervención Mixta (Lúdica + Técnica)</option>
              </select>
            </div>

            {/* 4. TEMÁTICA SST (LISTA DESPLEGABLE CON MODO ESCRITURA, SIN TARJETAS DUPLICADAS) */}
            <div className="field-group">
              <div className="field-label" style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <span>4. Temática SST</span>
                <button
                  type="button"
                  className="auth-inline-link"
                  style={{ fontSize: 11, fontWeight: 700, padding: 0 }}
                  onClick={() => setIsCustomTematica(!isCustomTematica)}
                  title="Alternar entre lista desplegable y escritura libre"
                >
                  {isCustomTematica ? "📋 Elegir del catálogo" : "✍️ Escribir temática personalizada"}
                </button>
              </div>

              {isCustomTematica ? (
                <div style={{ display: "flex", gap: 8 }}>
                  <input
                    type="text"
                    list="tematicas-sst-datalist"
                    className="input-clean"
                    value={tematicaSst}
                    autoFocus
                    onChange={(e) => {
                      setTematicaSst(e.target.value);
                      handleTextAdaptiveCheck(e.target.value);
                    }}
                    placeholder="Escribe la temática personalizada aquí..."
                    style={{ fontWeight: 600, flex: 1 }}
                  />
                  <datalist id="tematicas-sst-datalist">
                    {tematicasChips.map((tema) => (
                      <option key={tema} value={tema} />
                    ))}
                  </datalist>
                  <button
                    type="button"
                    className="action-btn-outline"
                    onClick={() => {
                      setIsCustomTematica(false);
                      if (!tematicasChips.includes(tematicaSst)) {
                        setTematicaSst(tematicasChips[0]);
                      }
                    }}
                    title="Volver a la lista desplegable"
                    style={{ fontSize: 12, padding: "0 12px", whiteSpace: "nowrap", height: 40 }}
                  >
                    📋 Ver lista
                  </button>
                </div>
              ) : (
                <select
                  className="input-clean"
                  value={tematicasChips.includes(tematicaSst) ? tematicaSst : "__CUSTOM__"}
                  onChange={(e) => {
                    if (e.target.value === "__CUSTOM__") {
                      setIsCustomTematica(true);
                      setTematicaSst("");
                    } else {
                      setTematicaSst(e.target.value);
                      handleTextAdaptiveCheck(e.target.value);
                    }
                  }}
                  style={{ fontWeight: 600, width: "100%" }}
                >
                  <option value="" disabled>Selecciona una temática del catálogo...</option>
                  {tematicasChips.map((tema) => (
                    <option key={tema} value={tema}>{tema}</option>
                  ))}
                  <option value="__CUSTOM__">✍️ Escribir otra temática personalizada...</option>
                </select>
              )}
            </div>

            {/* 5. AFORO DE COLABORADORES */}
            <div className="field-group">
              <div className="field-header-row">
                <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                  <span className="field-label-text">5. Aforo de Colaboradores</span>
                  {paramLocked.aforo ? (
                    <button
                      type="button"
                      className="status-pill"
                      data-tone="safe"
                      style={{ fontSize: 10.5, border: "none", cursor: "pointer", display: "inline-flex", alignItems: "center", gap: 4 }}
                      onClick={() => setParamLocked((prev) => ({ ...prev, aforo: false }))}
                      title="Fijado manualmente por ti en el menú. Haz clic para que la IA lo adapte automáticamente si escribes en las instrucciones"
                    >
                      <span>🔒 Fijado en menú</span>
                      <span style={{ opacity: 0.7 }}>· Dejar a IA</span>
                    </button>
                  ) : (
                    <span
                      className="status-pill"
                      data-tone="warning"
                      style={{ fontSize: 10.5, display: "inline-flex", alignItems: "center", gap: 4 }}
                      title="Modo IA activo: si escribes el aforo en las instrucciones o temática, la IA lo adaptará automáticamente"
                    >
                      <span>✨ Sugerido por IA</span>
                    </span>
                  )}
                </div>
                <div className="number-input-badge" title="Escribe directamente cualquier número o usa el slider">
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
                  {paramLocked.duracion ? (
                    <button
                      type="button"
                      className="status-pill"
                      data-tone="safe"
                      style={{ fontSize: 10.5, border: "none", cursor: "pointer", display: "inline-flex", alignItems: "center", gap: 4 }}
                      onClick={() => setParamLocked((prev) => ({ ...prev, duracion: false }))}
                      title="Fijado manualmente por ti en el menú. Haz clic para que la IA lo adapte automáticamente si escribes en las instrucciones"
                    >
                      <span>🔒 Fijado en menú</span>
                      <span style={{ opacity: 0.7 }}>· Dejar a IA</span>
                    </button>
                  ) : (
                    <span
                      className="status-pill"
                      data-tone="warning"
                      style={{ fontSize: 10.5, display: "inline-flex", alignItems: "center", gap: 4 }}
                      title="Modo IA activo: si escribes horas o duración en las instrucciones o temática, la IA lo adaptará automáticamente"
                    >
                      <span>✨ Sugerido por IA</span>
                    </span>
                  )}
                </div>
                <div className="number-input-badge" title="Escribe directamente cualquier duración (ej. 1.5, 2, 4.5, 8)">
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
                  {paramLocked.espacio ? (
                    <button
                      type="button"
                      className="status-pill"
                      data-tone="safe"
                      style={{ fontSize: 10.5, border: "none", cursor: "pointer", display: "inline-flex", alignItems: "center", gap: 4 }}
                      onClick={() => setParamLocked((prev) => ({ ...prev, espacio: false }))}
                      title="Fijado manualmente en menú. Haz clic para dejar a la IA"
                    >
                      <span>🔒 Fijado en menú</span>
                      <span style={{ opacity: 0.7 }}>· Dejar a IA</span>
                    </button>
                  ) : (
                    <span className="status-pill" data-tone="warning" style={{ fontSize: 10.5 }}>
                      ✨ Sugerido por IA
                    </span>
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
            <div className="field-group">
              <div className="field-label">
                <span>8. Ubicación en Cartagena &amp; Logística de Transporte</span>
              </div>
              <CoordinateLocationPicker key={consecutivoActual || "borrador"} value={activityLocation} onChange={onLocationChange} disabled={locationLocked} />
              {locationLocked && <p className="text-muted" style={{ fontSize: 12 }}>Esta propuesta ya está agendada. Modifica el lugar desde el calendario para conservar la misma ubicación en ambos.</p>}
              <p className="text-muted" style={{ fontSize: 12, marginTop: 4 }}>Ubicación seleccionada en tiempo real: <strong>{municipioZona || "Selecciona el punto en el mapa de Cartagena"}</strong></p>
              {municipioZona && !matchedZonaTransporte.id && canSeeFinancials && <p className="text-muted" style={{ fontSize: 12 }}>Recorrido seleccionado en el mapa en tiempo real desde Sede El Nuevo Bosque. Ajusta la tarifa directamente abajo si aplica.</p>}

              {/* TARIFA DE TRANSPORTE EDITABLE DESDE SEDE EL NUEVO BOSQUE (SOLO ROLES CON VISIBILIDAD FINANCIERA) */}
              {canSeeFinancials && (
              <div style={{ background: "var(--bg-surface-subtle)", padding: "12px 14px", borderRadius: "var(--radius-subtle)", border: "1px solid var(--border-hairline)", marginTop: 10 }}>
                <div className="field-label" style={{ marginBottom: 6 }}>
                  <span>Tarifa Transporte (Editable desde El Nuevo Bosque)</span>
                  <strong style={{ color: "var(--sura-blue)", fontSize: 14 }}>
                    {formatCOPCurrency(financialBreakdown.costoTransporte)}
                  </strong>
                </div>
                <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
                  <input
                    type="number"
                    className="input-clean"
                    style={{ fontWeight: 700, fontSize: 14 }}
                    step={5000}
                    min={0}
                    value={costoTransportePersonalizado ?? financialBreakdown.costoTransporte}
                    onChange={(e) => {
                      const val = Number(e.target.value);
                      if (setCostoTransportePersonalizado) {
                        setCostoTransportePersonalizado(isNaN(val) ? 0 : val);
                      }
                    }}
                    placeholder="Tarifa en COP..."
                  />
                  {costoTransportePersonalizado !== null && costoTransportePersonalizado !== undefined && setCostoTransportePersonalizado && (
                    <button
                      type="button"
                      className="action-btn-outline"
                      style={{ fontSize: 11, padding: "0 10px", whiteSpace: "nowrap", height: 38, display: "inline-flex", alignItems: "center", gap: 5 }}
                      onClick={() => setCostoTransportePersonalizado(null)}
                      title="Restablecer al valor sugerido por zona"
                    >
                      <svg width={12} height={12} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.2}><polyline points="1 4 1 10 7 10"/><path d="M3.51 15a9 9 0 1 0 2.13-9.36L1 10"/></svg>
                      <span>Sugerido</span>
                    </button>
                  )}
                </div>
                <div className="text-muted" style={{ fontSize: 11.5, marginTop: 4 }}>
                  Ajusta la tarifa libremente basada en el recorrido desde nuestra sede en El Nuevo Bosque.
                </div>
              </div>
              )}
            </div>

            <div className="field-group">
              <div className="field-label">
                <span>9. Asignación de Facilitador (Filtro PILA)</span>
                <span
                  className={`status-pill ${!selectedFacilitador.verificado_por_operaciones ? "pulse-danger" : ""}`}
                  data-tone={selectedFacilitador.verificado_por_operaciones ? "safe" : "danger"}
                >
                  {selectedFacilitador.verificado_por_operaciones ? (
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
            </div>

            {/* INSUMOS A DOMICILIO INTERACTIVO & HOMOLOGADO (DISEÑO LIMPIO SIN DESBORDES) */}
            <div className="card-info" style={{ marginBottom: 12, padding: "12px 14px", borderRadius: "var(--radius-subtle)", border: "1px solid var(--border-hairline)", background: "var(--bg-surface)" }}>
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
                      <span>HOMOLOGADO SURA</span>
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
                      : "Pelotas antiestrés SST, cuerdas de rescate y cintas perimetrales despachadas con anticipación a sede.")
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
                    title="Ver costeo de materiales, opciones y pagos al facilitador"
                  >
                    <svg width={13} height={13} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.3}><circle cx={11} cy={11} r={8}/><line x1={21} y1={21} x2={16.65} y2={16.65}/></svg>
                    <span>Ficha de Costeo, Opciones &amp; Presupuesto ↗</span>
                  </button>
                )}
              </div>
              )}
            </div>

            <button
              type="button"
              className="action-btn-primary"
              style={{ width: "100%", height: 46, marginTop: 14, display: "flex", alignItems: "center", justifyContent: "center", gap: 8 }}
              onClick={handleRunPipelineWithMobileSwitch}
              disabled={isRunningPipeline}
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
            {editingAll ? (
              <ProposalEditor draft={proposalDraft} onChange={onUpdateProposal} />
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
                <span className="quote-review-label">Revisión humana</span>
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
                  placeholder="Describe qué quieres lograr, con quiénes, las actividades que imaginas y tus restricciones. Ej.: 17 supervisores, 2 horas, liderazgo preventivo, sin diapositivas; apertura, reto por equipos y cierre con compromisos."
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
                      ✨ Extraer parámetros
                    </button>
                    <button
                      type="button"
                      className="action-btn-primary"
                      onClick={handleRunPipelineWithMobileSwitch}
                      disabled={isRunningPipeline}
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

            {/* CHECKLIST DE CALIDAD & REGLAS SURA */}
            <div className="card-info" style={{ marginBottom: 16, padding: "12px 14px", borderRadius: "var(--radius-subtle)", border: "1px solid var(--border-hairline)", background: "var(--bg-surface)" }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 8 }}>
                <span style={{ display: "flex", alignItems: "center", gap: 6, fontWeight: 700, fontSize: 13 }}>
                  <svg width={15} height={15} viewBox="0 0 24 24" fill="none" stroke="#059669" strokeWidth={2.3}><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/></svg>
                  <span>Revisión de Cumplimiento Comercial</span>
                </span>
                <span className="status-pill" data-tone="safe" style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
                  <svg width={11} height={11} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.5}><polyline points="20 6 9 17 4 12"/></svg>
                  <span>Revisión pendiente</span>
                </span>
              </div>

              <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", fontSize: 12, padding: "7px 10px", background: "var(--surface-secondary)", borderRadius: 6 }}>
                  <span style={{ display: "flex", alignItems: "center", gap: 6 }}>
                    <svg width={14} height={14} viewBox="0 0 24 24" fill="none" stroke="#059669" strokeWidth={2.2}><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/></svg>
                    <span><strong>Sin Precios para la Empresa:</strong> Salida 1A 100% metodológica.</span>
                  </span>
                  <span className="status-pill" data-tone="safe" style={{ fontSize: 10 }}>Comprobar documento</span>
                </div>
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", fontSize: 12, padding: "7px 10px", background: "var(--surface-secondary)", borderRadius: 6 }}>
                  <span style={{ display: "flex", alignItems: "center", gap: 6 }}>
                    <svg width={14} height={14} viewBox="0 0 24 24" fill="none" stroke="#059669" strokeWidth={2.2}><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/></svg>
                    <span><strong>Seguridad Social Facilitador:</strong> {selectedFacilitador.verificado_por_operaciones ? "PILA al día" : "Bloqueado"}</span>
                  </span>
                  <span className="status-pill" data-tone={selectedFacilitador.verificado_por_operaciones ? "safe" : "danger"} style={{ fontSize: 10 }}>
                    {selectedFacilitador.verificado_por_operaciones ? "AL DÍA" : "BLOQUEADO"}
                  </span>
                </div>
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", fontSize: 12, padding: "7px 10px", background: "var(--surface-secondary)", borderRadius: 6 }}>
                  <span style={{ display: "flex", alignItems: "center", gap: 6 }}>
                    <svg width={14} height={14} viewBox="0 0 24 24" fill="none" stroke="#059669" strokeWidth={2.2}><path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"/></svg>
                    <span><strong>Insumos:</strong> Revisa las cantidades y disponibilidad antes de confirmar.</span>
                  </span>
                  <span className="status-pill" data-tone="safe" style={{ fontSize: 10 }}>Por verificar</span>
                </div>
              </div>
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
                onClick={() => handleBinaryPdfAction(previewTab === "SALIDA_1A_SIN_PRECIOS" ? "1A" : "1B", "OPEN", docOrientation)}
              >
                <svg width={14} height={14} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}><polyline points="6 9 6 2 18 2 18 9"/><path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"/><rect x="6" y="14" width="12" height="8"/></svg>
                <span>Imprimir</span>
              </button>
              <button
                type="button"
                className="btn-primary-pdf"
                onClick={() => handleBinaryPdfAction(previewTab === "SALIDA_1A_SIN_PRECIOS" ? "1A" : "1B", "DOWNLOAD", docOrientation)}
              >
                <svg width={16} height={16} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.3} strokeLinecap="round" strokeLinejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>
                <span>Descargar PDF Oficial</span>
              </button>
            </div>
          </div>

          <div className="panel-body">
            <div className="pipeline-summary-bar">
              <div className="pipeline-summary-status">
                <span className="pipeline-status-badge">
                  <svg width={14} height={14} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.5} strokeLinecap="round" strokeLinejoin="round"><polyline points="20 6 9 17 4 12"/></svg>
                  Co-Creación Google Gemini
                </span>
                <span className="pipeline-meta-pill">Human-in-the-Loop</span>
                <span className="pipeline-meta-pill">Regla Fiscal SURA 0%</span>
                <span className="pipeline-meta-pill">Revisión de salida 1A</span>
              </div>
              <button
                type="button"
                className="btn-toggle-telemetry"
                onClick={() => setPreviewTab("TRAZA_MULTI_AGENTE")}
                title="Ver trazabilidad de co-creación y sello criptográfico SHA-256"
              >
                <span>Ver Auditoría &amp; SHA-256 ▾</span>
              </button>
            </div>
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
                    {canal === "ARL_SURA" ? "Salida 1B · Gestor ARL SURA" : "Propuesta Particular"}
                  </span>
                  <span className="doc-variant-tab-desc">
                    {canal === "ARL_SURA" ? "Liquidación Convenio (0% IVA)" : "Comercial Directa (19% IVA)"}
                  </span>
                </button>
              )}
              {canSeeFinancials && (
                <button
                  type="button"
                  className={`doc-variant-tab ${previewTab === "PRESUPUESTO_GASTOS" ? "active" : ""}`}
                  onClick={() => setPreviewTab("PRESUPUESTO_GASTOS")}
                  style={{
                    borderLeft: previewTab === "PRESUPUESTO_GASTOS" ? "3px solid var(--sura-blue)" : undefined,
                  }}
                >
                  <span className="doc-variant-tab-title">📊 Presupuesto &amp; Gastos</span>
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
              <DocumentLayoutEditor key={`${consecutivoActual}-technical`} input={buildDocumentInput(docOrientation)} variant="technical" draft={proposalDraft} onChange={onUpdateProposal} />
            )}
            {previewTab === "SALIDA_1B_FINANCIERA" && canSeeFinancials && (
              <DocumentLayoutEditor key={`${consecutivoActual}-commercial`} input={buildDocumentInput(docOrientation)} variant="commercial" draft={proposalDraft} onChange={onUpdateProposal} />
            )}

            {previewTab === "PRESUPUESTO_GASTOS" && canSeeFinancials && (() => {
              const costoMaterialesEfectivo =
                modalidadMateriales === "DOMICILIO_NUEVO"
                  ? financialBreakdown.subtotalInsumos
                  : modalidadMateriales === "STOCK_REUTILIZABLE"
                  ? Math.round(financialBreakdown.subtotalInsumos * 0.4)
                  : 0;

              const totalGastosDirectos =
                costoMaterialesEfectivo +
                financialBreakdown.subtotalHonorarios +
                financialBreakdown.costoTransporte;

              const margenNetoEfectivo =
                financialBreakdown.baseGravable - totalGastosDirectos;

              const porcentajeMargenEfectivo =
                financialBreakdown.baseGravable > 0
                  ? Math.round((margenNetoEfectivo / financialBreakdown.baseGravable) * 100)
                  : 0;

              return (
                <div className="document-sheet-preview" style={{ padding: "20px 24px", background: "#fff", borderRadius: 8, boxShadow: "0 2px 10px rgba(0,0,0,0.06)" }}>
                  {/* Encabezado Presupuestal */}
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", borderBottom: "2px solid var(--sura-blue)", paddingBottom: 12, marginBottom: 16 }}>
                    <div>
                      <span className="mono-code" style={{ color: "var(--sura-blue)", fontWeight: 800, fontSize: 12 }}>
                        FICHA DE COSTEO OPERATIVO &amp; EJECUCIÓN PRESUPUESTAL · {consecutivoActual}
                      </span>
                      <h3 style={{ margin: "4px 0", fontSize: 17, color: "var(--ink-primary)" }}>
                        {empresaNombre || "Empresa Cliente"} · {tematicaSst}
                      </h3>
                      <p style={{ margin: 0, fontSize: 12, color: "var(--ink-secondary)" }}>
                        Municipio: <strong>{municipioZona}</strong> · Aforo: <strong>{aforoPersonas} personas</strong> · Duración: <strong>{duracionHoras}h</strong>
                      </p>
                    </div>
                    <div style={{ textAlign: "right" }}>
                      <span className="status-pill" data-tone="safe" style={{ fontSize: 11, fontWeight: 700 }}>
                        {proposalStatus.toUpperCase()}
                      </span>
                      <div style={{ fontSize: 11, color: "var(--ink-muted)", marginTop: 4 }}>
                        Canal: {canal === "ARL_SURA" ? "Convenio ARL SURA (0% IVA)" : "Comercial Particular (19% IVA)"}
                      </div>
                    </div>
                  </div>

                  {/* Resumen Ejecutivo KPI de Costeo vs Venta */}
                  <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(160px, 1fr))", gap: 10, marginBottom: 18 }}>
                    <div style={{ padding: "10px 12px", background: "rgba(0, 51, 160, 0.05)", borderRadius: 8, border: "1px solid rgba(0, 51, 160, 0.2)" }}>
                      <span style={{ fontSize: 10.5, color: "var(--sura-blue)", fontWeight: 700, textTransform: "uppercase" }}>
                        Precio Cotizado Cliente
                      </span>
                      <div style={{ fontSize: 16, fontWeight: 800, color: "var(--sura-blue)", marginTop: 2 }}>
                        {formatCOPCurrency(financialBreakdown.totalPropuesta)}
                      </div>
                      <small style={{ fontSize: 10, color: "var(--ink-muted)" }}>
                        Base: {formatCOPCurrency(financialBreakdown.baseGravable)}
                      </small>
                    </div>

                    <div style={{ padding: "10px 12px", background: "#f8fafc", borderRadius: 8, border: "1px solid var(--border-hairline)" }}>
                      <span style={{ fontSize: 10.5, color: "#d97706", fontWeight: 700, textTransform: "uppercase" }}>
                        Gasto en Materiales
                      </span>
                      <div style={{ fontSize: 16, fontWeight: 800, color: "#b45309", marginTop: 2 }}>
                        {formatCOPCurrency(costoMaterialesEfectivo)}
                      </div>
                      <small style={{ fontSize: 10, color: "var(--ink-muted)" }}>
                        {resolvedInsumos.length} ítems según aforo
                      </small>
                    </div>

                    <div style={{ padding: "10px 12px", background: "#f8fafc", borderRadius: 8, border: "1px solid var(--border-hairline)" }}>
                      <span style={{ fontSize: 10.5, color: "#0284c7", fontWeight: 700, textTransform: "uppercase" }}>
                        Gasto Pagos Facilitador
                      </span>
                      <div style={{ fontSize: 16, fontWeight: 800, color: "#0369a1", marginTop: 2 }}>
                        {formatCOPCurrency(financialBreakdown.subtotalHonorarios)}
                      </div>
                      <small style={{ fontSize: 10, color: "var(--ink-muted)" }}>
                        {selectedFacilitador.nombre_completo.split(" ")[0]} ({duracionHoras}h)
                      </small>
                    </div>

                    <div style={{ padding: "10px 12px", background: "#f8fafc", borderRadius: 8, border: "1px solid var(--border-hairline)" }}>
                      <span style={{ fontSize: 10.5, color: "#64748b", fontWeight: 700, textTransform: "uppercase" }}>
                        Gasto Transporte / Logística
                      </span>
                      <div style={{ fontSize: 16, fontWeight: 800, color: "#334155", marginTop: 2 }}>
                        {formatCOPCurrency(financialBreakdown.costoTransporte)}
                      </div>
                      <small style={{ fontSize: 10, color: "var(--ink-muted)" }}>
                        {matchedZonaTransporte.nombre_zona}
                      </small>
                    </div>

                    <div style={{ padding: "10px 12px", background: "rgba(16, 185, 129, 0.08)", borderRadius: 8, border: "1px solid rgba(16, 185, 129, 0.25)" }}>
                      <span style={{ fontSize: 10.5, color: "#047857", fontWeight: 700, textTransform: "uppercase" }}>
                        Margen de Ganancia Real
                      </span>
                      <div style={{ fontSize: 16, fontWeight: 800, color: "#059669", marginTop: 2 }}>
                        {formatCOPCurrency(margenNetoEfectivo)}
                      </div>
                      <small style={{ fontSize: 10, color: "#047857", fontWeight: 700 }}>
                        {porcentajeMargenEfectivo}% de rentabilidad neta
                      </small>
                    </div>
                  </div>

                  {/* SECCIÓN 1: MATERIALES E INSUMOS (OPCIONES Y DETALLE) */}
                  <div style={{ marginBottom: 20 }}>
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 8, flexWrap: "wrap", gap: 6 }}>
                      <h4 style={{ margin: 0, fontSize: 13.5, color: "var(--ink-primary)", display: "flex", alignItems: "center", gap: 6 }}>
                        <span>📦 1. Opciones y Costeo de Materiales</span>
                        <span className="mono-code" style={{ fontSize: 11, color: "var(--ink-secondary)" }}>
                          ({resolvedInsumos.length} materiales presupuestados)
                        </span>
                      </h4>

                      {/* Selector de Opciones de Materiales */}
                      <div style={{ display: "flex", gap: 6 }}>
                        {[
                          { id: "DOMICILIO_NUEVO", label: "Kit Domicilio Nuevo (100%)", desc: "Despacho proveedor" },
                          { id: "STOCK_REUTILIZABLE", label: "Kit Reutilizable Stock (40%)", desc: "Bodega Solprosig" },
                          { id: "SEDE_CLIENTE", label: "Suministro en Sede ($0)", desc: "Aporta el cliente" },
                        ].map((opt) => (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() => setModalidadMateriales(opt.id as any)}
                            style={{
                              fontSize: 10.5,
                              padding: "4px 8px",
                              borderRadius: 6,
                              cursor: "pointer",
                              border: modalidadMateriales === opt.id ? "1.5px solid var(--sura-blue)" : "1px solid var(--border-hairline)",
                              background: modalidadMateriales === opt.id ? "rgba(0, 51, 160, 0.08)" : "#fff",
                              color: modalidadMateriales === opt.id ? "var(--sura-blue)" : "var(--ink-secondary)",
                              fontWeight: modalidadMateriales === opt.id ? 700 : 500,
                            }}
                            title={opt.desc}
                          >
                            {opt.label}
                          </button>
                        ))}
                      </div>
                    </div>

                    {resolvedInsumos.length === 0 ? (
                      <p className="text-muted" style={{ fontSize: 12, padding: "8px 0" }}>
                        No se han seleccionado materiales para esta dinámica o la opción de kit está desactivada.
                      </p>
                    ) : (
                      <div className="table-touch-container" style={{ border: "1px solid var(--border-hairline)", borderRadius: 6, overflow: "hidden" }}>
                        <table className="financial-breakdown-table" style={{ fontSize: 11.5 }}>
                          <thead>
                            <tr style={{ background: "var(--bg-surface-subtle)" }}>
                              <th>Material / Insumo</th>
                              <th>SKU</th>
                              <th>Proveedor</th>
                              <th>Cantidad</th>
                              <th>Costo Unitario</th>
                              <th>Subtotal</th>
                            </tr>
                          </thead>
                          <tbody>
                            {resolvedInsumos.map((i) => {
                              const cant = i.cantidad ?? 1;
                              const costoUnitarioAjustado =
                                modalidadMateriales === "DOMICILIO_NUEVO"
                                  ? i.costo_unitario
                                  : modalidadMateriales === "STOCK_REUTILIZABLE"
                                  ? Math.round(i.costo_unitario * 0.4)
                                  : 0;
                              const subtotalAjustado = costoUnitarioAjustado * cant;

                              return (
                                <tr key={i.sku}>
                                  <td>
                                    <strong>{i.nombre_insumo}</strong>
                                    <small style={{ display: "block", color: "var(--ink-muted)", fontSize: 10 }}>
                                      {i.categoria || "Dinámica Vivencial"}
                                    </small>
                                  </td>
                                  <td className="mono-code">{i.sku}</td>
                                  <td>{i.proveedor_nombre || "Proveedor Homologado"}</td>
                                  <td style={{ textAlign: "center" }}>
                                    <strong style={{ color: "var(--sura-blue)" }}>{cant}</strong> und.
                                  </td>
                                  <td style={{ textAlign: "right" }}>
                                    {formatCOPCurrency(costoUnitarioAjustado)}
                                  </td>
                                  <td style={{ textAlign: "right", fontWeight: 700 }}>
                                    {formatCOPCurrency(subtotalAjustado)}
                                  </td>
                                </tr>
                              );
                            })}
                            <tr style={{ background: "rgba(0, 51, 160, 0.03)", fontWeight: 700 }}>
                              <td colSpan={5} style={{ textAlign: "right" }}>
                                Total Gasto en Materiales ({modalidadMateriales.replace("_", " ")}):
                              </td>
                              <td style={{ textAlign: "right", color: "#b45309" }}>
                                {formatCOPCurrency(costoMaterialesEfectivo)}
                              </td>
                            </tr>
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>

                  {/* SECCIÓN 2: GASTOS DE PAGOS AL FACILITADOR (HONORARIOS) */}
                  <div style={{ marginBottom: 20 }}>
                    <h4 style={{ margin: "0 0 8px 0", fontSize: 13.5, color: "var(--ink-primary)" }}>
                      👨‍🏫 2. Gastos en Pagos al Facilitador (Honorarios &amp; Viáticos)
                    </h4>
                    <div
                      style={{
                        padding: 12,
                        background: "var(--bg-surface-subtle)",
                        borderRadius: 8,
                        border: "1px solid var(--border-hairline)",
                        display: "grid",
                        gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))",
                        gap: 12,
                      }}
                    >
                      <div>
                        <strong style={{ fontSize: 12, display: "block" }}>Facilitador Titular Asignado:</strong>
                        <div style={{ fontSize: 13, fontWeight: 700, color: "var(--sura-blue)", marginTop: 2 }}>
                          {selectedFacilitador.nombre_completo}
                        </div>
                        <small style={{ color: "var(--ink-secondary)", fontSize: 11, display: "block" }}>
                          CC {selectedFacilitador.documento_identidad} · {selectedFacilitador.especialidad}
                        </small>
                        <small style={{ color: "var(--ink-muted)", fontSize: 10.5 }}>
                          EPS {selectedFacilitador.eps_afiliada} · ARL {selectedFacilitador.arl_afiliada} · PILA {selectedFacilitador.numero_planilla_pila} ({selectedFacilitador.pila_periodo})
                        </small>
                      </div>

                      <div>
                        <strong style={{ fontSize: 12, display: "block" }}>Cálculo de Honorarios de Campo:</strong>
                        <div style={{ fontSize: 12, marginTop: 4 }}>
                          • Horas de servicio: <strong>{duracionHoras}h</strong><br />
                          • Tarifa hora contratada: <strong>{formatCOPCurrency(financialBreakdown.tarifaHora)} / h</strong><br />
                          • Factor aforo (&gt;35 pers): <strong>{financialBreakdown.factorAforo > 1 ? `${financialBreakdown.factorAforo} facilitadores requeridos` : "1 facilitador"}</strong>
                        </div>
                        <div style={{ marginTop: 6, fontSize: 13, fontWeight: 700, color: "#0369a1" }}>
                          Subtotal Honorarios: {formatCOPCurrency(financialBreakdown.subtotalHonorarios)}
                        </div>
                      </div>

                      <div>
                        <strong style={{ fontSize: 12, display: "block" }}>Viáticos y Proyección de Cobro:</strong>
                        <div style={{ fontSize: 12, marginTop: 4 }}>
                          • Viáticos de alimentación: <strong>{formatCOPCurrency(matchedZonaTransporte.viaticos_alimentacion)}</strong><br />
                          • Liquidación en Cuenta de Cobro:
                        </div>
                        <div style={{ marginTop: 6, fontSize: 14, fontWeight: 800, color: "#059669" }}>
                          Total a Pagar: {formatCOPCurrency(financialBreakdown.subtotalHonorarios + matchedZonaTransporte.viaticos_alimentacion)}
                        </div>
                        <small style={{ color: "var(--ink-muted)", fontSize: 10 }}>
                          El facilitador radicará este valor desde la app móvil.
                        </small>
                      </div>
                    </div>
                  </div>

                  {/* SECCIÓN 3: TRANSPORTE Y LOGÍSTICA */}
                  <div style={{ marginBottom: 20 }}>
                    <h4 style={{ margin: "0 0 8px 0", fontSize: 13.5, color: "var(--ink-primary)" }}>
                      🚚 3. Gastos de Transporte y Logística
                    </h4>
                    <div
                      style={{
                        padding: 12,
                        background: "#fff",
                        borderRadius: 8,
                        border: "1px solid var(--border-hairline)",
                        display: "flex",
                        justifyContent: "space-between",
                        alignItems: "center",
                        flexWrap: "wrap",
                        gap: 10,
                      }}
                    >
                      <div>
                        <strong>{matchedZonaTransporte.nombre_zona}</strong> ({municipioZona})
                        <small style={{ display: "block", color: "var(--ink-secondary)", fontSize: 11 }}>
                          Proveedor de Transporte: <strong>{matchedZonaTransporte.proveedor_transporte_nombre}</strong>
                        </small>
                        <small style={{ color: "var(--ink-muted)", fontSize: 10.5 }}>
                          Tarifa fija base: {formatCOPCurrency(matchedZonaTransporte.tarifa_base_transporte)} + Peajes: {formatCOPCurrency(matchedZonaTransporte.peajes_estimados)}
                        </small>
                      </div>
                      <div style={{ textAlign: "right" }}>
                        <strong style={{ fontSize: 14, color: "var(--ink-primary)" }}>
                          {formatCOPCurrency(financialBreakdown.costoTransporte)}
                        </strong>
                        <small style={{ display: "block", color: "var(--ink-muted)", fontSize: 10 }}>
                          Costo total pactado
                        </small>
                      </div>
                    </div>
                  </div>

                  {/* SECCIÓN 4: ESTADO DE RESULTADOS OPERATIVO (P&L) */}
                  <div
                    style={{
                      padding: 14,
                      background: "rgba(16, 185, 129, 0.05)",
                      borderRadius: 8,
                      border: "1px solid rgba(16, 185, 129, 0.2)",
                    }}
                  >
                    <h4 style={{ margin: "0 0 8px 0", fontSize: 13.5, color: "#065f46" }}>
                      📈 4. Estado de Resultados de la Operación (P&amp;L del Servicio)
                    </h4>
                    <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))", gap: 10, fontSize: 12 }}>
                      <div>
                        <span style={{ color: "var(--ink-secondary)" }}>Facturación Base Cliente:</span>
                        <div style={{ fontWeight: 700, fontSize: 13 }}>
                          {formatCOPCurrency(financialBreakdown.baseGravable)}
                        </div>
                      </div>
                      <div>
                        <span style={{ color: "#b91c1c" }}>(-) Costos Directos Totales:</span>
                        <div style={{ fontWeight: 700, fontSize: 13, color: "#b91c1c" }}>
                          - {formatCOPCurrency(totalGastosDirectos)}
                        </div>
                        <small style={{ fontSize: 10, color: "var(--ink-muted)" }}>
                          (Materiales + Facilitador + Transporte)
                        </small>
                      </div>
                      <div>
                        <span style={{ color: "#047857", fontWeight: 700 }}>(=) Margen Operativo Neto:</span>
                        <div style={{ fontWeight: 800, fontSize: 16, color: "#059669" }}>
                          {formatCOPCurrency(margenNetoEfectivo)}
                        </div>
                        <span className="status-pill" data-tone="safe" style={{ fontSize: 10 }}>
                          {porcentajeMargenEfectivo}% de Utilidad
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
                onClick={() => handleBinaryPdfAction("1A", "DOWNLOAD", docOrientation)}
              >
                Descargar PDF sin precios
              </button>
              {canSeeFinancials && (
                <button
                  type="button"
                  className="action-btn-outline"
                  onClick={() => handleBinaryPdfAction("1B", "DOWNLOAD", docOrientation)}
                >
                  Descargar PDF financiero ({canal === "ARL_SURA" ? "0% IVA" : "19% IVA"})
                </button>
              )}
              {canDispatchQuote ? (
                <button
                  type="button"
                  className="action-btn-primary"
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


