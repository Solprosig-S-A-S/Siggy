import { MapLocation } from "../../supabase/functions/_shared/location.ts";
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

  previewTab: "SALIDA_1A_SIN_PRECIOS" | "SALIDA_1B_FINANCIERA" | "TRAZA_MULTI_AGENTE" | "PAYLOAD_JSON";
  setPreviewTab: (tab: "SALIDA_1A_SIN_PRECIOS" | "SALIDA_1B_FINANCIERA" | "TRAZA_MULTI_AGENTE" | "PAYLOAD_JSON") => void;

  financialBreakdown: FinancialBreakdownData;
  canSeeFinancials: boolean;

  handleDispatchDualQuote: () => void;
  handleApproveAndSaveToBacklog?: () => void;
  scheduledActivity?: LudicaCalendarEvent;
  onOpenAgenda?: () => void;
  handleBinaryPdfAction: (variant: "1A" | "1B", action: "DOWNLOAD" | "OPEN", orientation?: "portrait" | "landscape") => void;
}

export const CotizadorTriPanel: React.FC<CotizadorTriPanelProps> = ({
  currentRole: _currentRole,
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
            Recientes ({cotizacionesGuardadas.length})
          </span>
          <div className="quote-history-pills">
            {cotizacionesGuardadas.slice(0, 8).map((cot) => (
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
            {cotizacionesGuardadas.length === 0 && <span className="text-muted">Aún no hay cotizaciones guardadas.</span>}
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
            <div className="field-group">
              <div className="field-label">
                <span>1. Canal comercial</span>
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

            <div className="field-group">
              <div className="field-label">
                <span>2. Línea de servicio</span>
              </div>
              <div className="chip-cloud">
                <button
                  type="button"
                  className="interactive-chip"
                  data-active={tipoActividad === "LUDICA"}
                  onClick={() => {
                    setTipoActividad("LUDICA");
                    setTematicaSst(tematicasChips[0]);
                  }}
                >
                  Línea A: Lúdica Vivencial
                </button>
                <button
                  type="button"
                  className="interactive-chip"
                  data-craft="true"
                  data-active={tipoActividad === "NO_LUDICA"}
                  onClick={() => {
                    setTipoActividad("NO_LUDICA");
                    setTematicaSst(tematicasChips[3] || "Consultoría Técnica SG-SST");
                  }}
                >
                  Línea B: Técnica Consultoría
                </button>
                <button
                  type="button"
                  className="interactive-chip"
                  data-active={tipoActividad === "MIXTA"}
                  onClick={() => setTipoActividad("MIXTA")}
                >
                  Intervención Mixta (A + B)
                </button>
              </div>
            </div>

            <div className="field-group">
              <div className="field-label">
                <span>3. Temática SST</span>
              </div>
              <div className="chip-cloud">
                {tematicasChips.map((tema) => (
                  <button
                    key={tema}
                    type="button"
                    className="interactive-chip"
                    data-active={tematicaSst === tema}
                    onClick={() => setTematicaSst(tema)}
                  >
                    {tema}
                  </button>
                ))}
              </div>
            </div>

            <div className="field-group">
              <div className="field-header-row">
                <span className="field-label-text">4. Aforo de Colaboradores</span>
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
                    onChange={(e) => setAforoPersonas(Number(e.target.value))}
                  />
                  <span className="number-unit">personas</span>
                </div>
              </div>
              <small id="quote-participants-hint" className="field-constraint-hint">Entre 1 y {FIELD_LIMITS.participants} personas · Solo números enteros.</small>
              <div className="stepper-touch-row">
                <button
                  type="button"
                  className="mobile-stepper-btn stepper-btn"
                  onClick={() => setAforoPersonas(Math.max(1, aforoPersonas - 1))}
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
                  onChange={(e) => setAforoPersonas(Number(e.target.value))}
                />
                <button
                  type="button"
                  className="mobile-stepper-btn stepper-btn"
                  onClick={() => setAforoPersonas(Math.min(FIELD_LIMITS.participants, aforoPersonas + 1))}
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
                    onClick={() => setAforoPersonas(num)}
                  >
                    {num}
                  </button>
                ))}
              </div>
            </div>

            <div className="field-group">
              <div className="field-header-row">
                <span className="field-label-text">5. Duración de la Intervención</span>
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
                    onChange={(e) => setDuracionHoras(Number(e.target.value))}
                  />
                  <span className="number-unit">horas</span>
                </div>
              </div>
              <small id="quote-duration-hint" className="field-constraint-hint">Entre {FIELD_LIMITS.minHours} y {FIELD_LIMITS.maxHours} horas · Admite decimales.</small>
              <div className="stepper-touch-row">
                <button
                  type="button"
                  className="mobile-stepper-btn stepper-btn"
                  onClick={() => setDuracionHoras(Math.max(0.5, Math.round((duracionHoras - 0.5) * 10) / 10))}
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
                  onChange={(e) => setDuracionHoras(Number(e.target.value))}
                />
                <button
                  type="button"
                  className="mobile-stepper-btn stepper-btn"
                  onClick={() => setDuracionHoras(Math.min(FIELD_LIMITS.maxHours, Math.round((duracionHoras + 0.5) * 10) / 10))}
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
                  { label: "8h (Completa)", val: 8 }
                ].map((p) => (
                  <button
                    key={p.val}
                    type="button"
                    className={`preset-pill ${duracionHoras === p.val ? "active" : ""}`}
                    onClick={() => setDuracionHoras(p.val)}
                  >
                    {p.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="field-group">
              <div className="field-label">
                <span>6. Tipo de Espacio Locativo</span>
              </div>
              <div className="chip-cloud">
                {espaciosChips.map((esp) => (
                  <button
                    key={esp}
                    type="button"
                    className="interactive-chip"
                    data-active={espacio === esp}
                    onClick={() => setEspacio(esp)}
                  >
                    {esp}
                  </button>
                ))}
              </div>
            </div>

            <CoordinateLocationPicker key={consecutivoActual || "borrador"} value={activityLocation} onChange={onLocationChange} disabled={locationLocked} />
            {locationLocked && <p className="text-muted" style={{ fontSize: 12 }}>Esta propuesta ya está agendada. Modifica el lugar desde el calendario para conservar la misma ubicación en ambos.</p>}
            <p className="text-muted" style={{ fontSize: 12 }}>Municipio para transporte: <strong>{municipioZona || "Pendiente de identificar en el lugar seleccionado"}</strong></p>
            {municipioZona && !matchedZonaTransporte.id && <p className="text-muted" style={{ fontSize: 12 }}>No hay una tarifa de transporte registrada para ese municipio. Confirma su nombre con el catálogo de zonas antes de emitir la cotización.</p>}

            {/* TARIFA DE TRANSPORTE EDITABLE DESDE SEDE EL NUEVO BOSQUE */}
            <div className="field-group" style={{ background: "var(--bg-surface-subtle)", padding: "12px 14px", borderRadius: "var(--radius-subtle)", border: "1px solid var(--border-hairline)" }}>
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

            <div className="field-group">
              <div className="field-label">
                <span>8. Empresa Usuaria y Contacto de Despacho</span>
              </div>
              <input
                type="text"
                className="input-clean"
                value={empresaNombre}
                maxLength={FIELD_LIMITS.company}
                aria-label="Razón social de la empresa"
                onChange={(e) => setEmpresaNombre(e.target.value)}
                placeholder="Razón Social Empresa Usuaria"
              />
              <div className="grid-responsive-two" style={{ marginTop: 6 }}>
                <input
                  type="text"
                  className="input-clean"
                  value={empresaNit}
                  maxLength={FIELD_LIMITS.nit}
                  aria-label="NIT de la empresa"
                  aria-invalid={!!nitError(empresaNit)}
                  aria-describedby="quote-nit-hint"
                  onChange={(e) => setEmpresaNit(e.target.value)}
                  placeholder="NIT"
                />
                <EmailField id="quote-company-email" label="Correo de la empresa" value={contactoEmail} onChange={setContactoEmail} />
              </div>
              <small id="quote-nit-hint" className={nitError(empresaNit) ? "field-constraint-error" : "field-constraint-hint"}>{nitError(empresaNit) || "NIT: números, puntos y guion para el dígito de verificación, si corresponde."}</small>
              {canal === "ARL_SURA" && (
                <EmailField id="quote-manager-email" label="Correo del gestor ARL SURA" value={gestorSuraEmail} onChange={setGestorSuraEmail} />
              )}
              <small className="field-constraint-hint">Razón social: hasta {FIELD_LIMITS.company} caracteres · NIT: hasta {FIELD_LIMITS.nit}. Puedes completar estos datos después de redactar.</small>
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
                  : "La empresa usuaria o el facilitador proveerán insumos básicos en sede. Costo kit: $0 COP."}
              </div>

              {/* ACCIONES Y COSTO DEL KIT (DISEÑO LIMPIO Y ACOTADO) */}
              <div style={{ marginTop: 10, paddingTop: 10, borderTop: "1px solid var(--border-subtle)", display: "flex", flexDirection: "column", gap: 8 }}>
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
                {requiereInsumos && (
                  <button
                    type="button"
                    className="btn-micro"
                    style={{ width: "100%", height: 32, fontSize: 11.5, border: "1px solid var(--border-subtle)", borderRadius: 6, background: "var(--surface-primary)", color: "var(--sura-blue)", fontWeight: 700, cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center", gap: 6 }}
                    onClick={() => alert(`Ficha Técnica Oficial SURA-GAM-2026-BOSQ:\n${resolvedInsumos.map(i => `• ${i.cantidad}x ${i.nombre_insumo} (${i.sku}) - ${i.proveedor_nombre}`).join('\n') || 'Insumos homologados estándar para dinámica vivencial'}`)}
                  >
                    <svg width={13} height={13} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.3}><circle cx={11} cy={11} r={8}/><line x1={21} y1={21} x2={16.65} y2={16.65}/></svg>
                    <span>Ficha Técnica &amp; Desglose Oficial</span>
                  </button>
                )}
              </div>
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
                  onChange={(e) => setCustomPrompt(e.target.value)}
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
              <button
                type="button"
                className="action-btn-primary"
                onClick={handleDispatchDualQuote}
              >
                Enviar propuesta
              </button>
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


