// ========================================================================================
// LÍNEA MISIONAL A: ESTUDIO PEDAGÓGICO Y VECTORIZADOR RAG DE DINÁMICAS LÚDICAS (LÍNEA LÚDICA VIVENCIAL)
// ========================================================================================

import React, { useState } from "react";
import {
  DinamicaRagItem,
  FacilitadorConPila,
  InsumoHomologado,
  TipoEspacio,
  RolSistema,
  type OrdenLogisticaRecord,
} from "../types/enterprise";
import {
  generateRealOrDeterministicEmbedding768,
  sanitizeMonetaryLeakageFromText,
} from "../services/geminiMultiAgentEngine";
import { LudicaCalendar } from "./LudicaCalendar";
import type { LudicaCalendarEvent } from "../services/ludicaCalendarService";
import {
  canSeeEconomics,
  canUseLine,
  hasPermission,
  normalizeRole,
} from "../../supabase/functions/_shared/accessControl.ts";
import {
  FIELD_LIMITS,
  lengthError,
} from "../../supabase/functions/_shared/inputConstraints.ts";

interface LineaLudicaStudioProps {
  currentRole?: RolSistema;
  actorName?: string | null;
  requestQuote?: string | null;
  visibleQuoteCodes?: readonly string[];
  focusActivityId?: string | null;
  logisticsOrders?: ReadonlyArray<Pick<OrdenLogisticaRecord, "cotizacion_codigo" | "estado_logistica">>;
  onOpenQuote?: (code: string) => void;
  onOpenTechnical?: (workspaceId: string, assignmentId: string) => void;
  onPlanAcceptedQuote?: (quoteId: string) => void;
  onRequestBodega?: (event: LudicaCalendarEvent) => void;
  catalogoDinamicas: DinamicaRagItem[];
  facilitadores?: FacilitadorConPila[];
  insumos?: InsumoHomologado[];
  onAddDinamica: (
    nueva: DinamicaRagItem,
  ) => Promise<{ indexedInCloud: boolean }>;
  onSelectForCotizador: (dinamica: DinamicaRagItem) => void;
}

export const LineaLudicaStudio: React.FC<LineaLudicaStudioProps> = ({
  catalogoDinamicas,
  facilitadores = [],
  onAddDinamica,
  onSelectForCotizador,
  currentRole = "ludica_vivencial",
  actorName,
  requestQuote,
  visibleQuoteCodes,
  focusActivityId,
  logisticsOrders,
  onOpenQuote,
  onOpenTechnical,
  onPlanAcceptedQuote,
  onRequestBodega,
}) => {
  const normalizedRole = normalizeRole(currentRole) ?? "ludica_vivencial";
  const canSeeLudicaCatalog = canUseLine(normalizedRole, "LUDICA");
  const canEditLudicaCatalog = hasPermission(normalizedRole, "ludica_catalog");
  const canEditLudicaRates = canSeeEconomics(normalizedRole, "LUDICA");
  const [view, setView] = useState<"agenda" | "catalogo">("agenda");
  const [titulo, setTitulo] = useState("");
  const [tematica, setTematica] = useState(
    "Trabajo en Equipo y Prevención de Accidentes",
  );
  const [espacio, setEspacio] = useState<TipoEspacio>("ABIERTO");
  const [duracionMin, setDuracionMin] = useState(120);
  const [tarifaHoraSura, setTarifaHoraSura] = useState<string>("");
  const [tarifaHoraParticular, setTarifaHoraParticular] = useState<string>("");
  const [descripcion, setDescripcion] = useState("");
  const [objetivo, setObjetivo] = useState("");
  const [isVectorizing, setIsVectorizing] = useState(false);
  const [feedbackMsg, setFeedbackMsg] = useState<string | null>(null);
  const [searchCatalogo, setSearchCatalogo] = useState("");
  const [paginaCatalogo, setPaginaCatalogo] = useState(1);
  const ITEMS_POR_TANDA = 10;

  const ludicasOnly = catalogoDinamicas.filter(
    (d) => d.linea === "LUDICA_VIVENCIAL",
  );

  const ludicasFiltradas = ludicasOnly.filter((d) => {
    const q = searchCatalogo.trim().toLowerCase();
    if (!q) return true;
    return (
      (d.titulo || "").toLowerCase().includes(q) ||
      (d.codigo_dinamica || "").toLowerCase().includes(q) ||
      (d.tematica_sst ?? d.tematica ?? "").toLowerCase().includes(q) ||
      (d.objetivo_pedagogico ?? "").toLowerCase().includes(q)
    );
  });

  const totalTandas = Math.max(
    1,
    Math.ceil(ludicasFiltradas.length / ITEMS_POR_TANDA),
  );
  const tandaActual = Math.min(paginaCatalogo, totalTandas);
  const indiceInicio = (tandaActual - 1) * ITEMS_POR_TANDA;
  const ludicasPaginadas = ludicasFiltradas.slice(
    indiceInicio,
    indiceInicio + ITEMS_POR_TANDA,
  );

  const handleCrearEIndexarDinamica = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canEditLudicaCatalog) {
      setFeedbackMsg(
        "Tu perfil no tiene permisos para crear o modificar el banco de experiencias de Línea A.",
      );
      return;
    }
    if (!titulo.trim() || !descripcion.trim() || !objetivo.trim()) {
      setFeedbackMsg(
        "Para crear una experiencia, completa su título, objetivo y metodología. Los límites aparecen junto a cada campo.",
      );
      return;
    }

    setIsVectorizing(true);
    try {
      const constraintError =
        lengthError(titulo, FIELD_LIMITS.title, "Título") ||
        lengthError(objetivo, FIELD_LIMITS.notes, "Objetivo") ||
        lengthError(descripcion, FIELD_LIMITS.notes, "Metodología");
      if (constraintError) throw new Error(constraintError);
      if (
        !Number.isInteger(duracionMin) ||
        duracionMin < 30 ||
        duracionMin > 480 ||
        duracionMin % 15 !== 0
      )
        throw new Error(
          "La duración admite de 30 a 480 minutos, en intervalos de 15 minutos.",
        );
      setFeedbackMsg("Preparando la experiencia…");

      // 1. Sanitización estricta ante fugas monetarias
      const cleanDesc = sanitizeMonetaryLeakageFromText(descripcion);
      const cleanObj = sanitizeMonetaryLeakageFromText(objetivo);

      // 2. Vectorización pgvector (768d)
      const textToVectorize = `${titulo}. ${tematica}. ${cleanDesc}. ${cleanObj}`;
      const embRes =
        await generateRealOrDeterministicEmbedding768(textToVectorize);

      const activityId = crypto.randomUUID();
      const consecutivoNuevo = `DIN-LUD-${activityId.slice(0, 8).toUpperCase()}`;

      const parsedSuraRate =
        canEditLudicaRates && tarifaHoraSura.trim()
          ? Number(tarifaHoraSura)
          : undefined;
      const parsedPartRate =
        canEditLudicaRates && tarifaHoraParticular.trim()
          ? Number(tarifaHoraParticular)
          : undefined;
      if (
        parsedSuraRate !== undefined &&
        (!Number.isFinite(parsedSuraRate) || parsedSuraRate <= 0)
      )
        throw new Error("La tarifa hora ARL Convenio debe ser mayor que cero.");
      if (
        parsedPartRate !== undefined &&
        (!Number.isFinite(parsedPartRate) || parsedPartRate <= 0)
      )
        throw new Error("La tarifa hora Particular debe ser mayor que cero.");

      const nuevaDinamica: DinamicaRagItem = {
        id: activityId,
        codigo_dinamica: consecutivoNuevo,
        linea: "LUDICA_VIVENCIAL",
        titulo: titulo.trim(),
        tematica,
        objetivo_pedagogico: cleanObj,
        descripcion_metodologica: cleanDesc,
        materiales_incluidos: [],
        insumos_skus: [],
        fotos_referencia_urls: [],
        fases_cronograma: [],
        requerimientos_empresa: [],
        tematica_sst: tematica,
        duracion_minutos: duracionMin,
        duracion_sugerida_min: duracionMin,
        espacio_requerido: espacio,
        espacio_recomendado: espacio,
        tarifa_hora_sura: parsedSuraRate,
        tarifa_hora_particular: parsedPartRate,
        embedding: embRes.vector,
        fotos_referencia: [],
      };

      const saved = await onAddDinamica(nuevaDinamica);
      setTitulo("");
      setDescripcion("");
      setObjetivo("");
      setTarifaHoraSura("");
      setTarifaHoraParticular("");
      setIsVectorizing(false);
      setFeedbackMsg(
        `Experiencia "${nuevaDinamica.codigo_dinamica}" guardada ${saved.indexedInCloud ? "en el catálogo compartido" : "en este navegador; pendiente de sincronización con Supabase"}.`,
      );
    } catch (error) {
      setFeedbackMsg(
        error instanceof Error
          ? error.message
          : "No se pudo guardar la experiencia.",
      );
    } finally {
      setIsVectorizing(false);
    }
  };

  return (
    <div className="module-container">
      <nav
        className="ludica-workspace-tabs"
        aria-label="Secciones de Agenda y Línea A"
      >
        <button
          type="button"
          aria-pressed={view === "agenda" || !canSeeLudicaCatalog}
          onClick={() => setView("agenda")}
        >
          Agenda y programación
        </button>
        {canSeeLudicaCatalog && (
          <button
            type="button"
            aria-pressed={view === "catalogo"}
            onClick={() => setView("catalogo")}
          >
            Banco de experiencias (Línea A)
          </button>
        )}
      </nav>
      {view === "agenda" || !canSeeLudicaCatalog ? (
        <LudicaCalendar
          currentRole={currentRole}
          actorName={actorName}
          requestQuote={requestQuote}
          visibleQuoteCodes={visibleQuoteCodes}
          focusActivityId={focusActivityId}
          logisticsOrders={logisticsOrders}
          onOpenQuote={onOpenQuote}
          onOpenTechnical={onOpenTechnical}
          onPlanAcceptedQuote={onPlanAcceptedQuote}
          onRequestBodega={onRequestBodega}
          catalogoDinamicas={catalogoDinamicas}
          facilitadores={facilitadores}
        />
      ) : (
        <div
          className={
            canEditLudicaCatalog ? "grid-two-columns" : "grid-one-column"
          }
        >
          {/* Columna 1: Banco RAG actual de Línea Lúdica */}
          <section className="work-panel">
            <div className="panel-header">
              <div>
                <span className="panel-step-badge">CATÁLOGO · LÍNEA A</span>
                <h2 style={{ fontSize: 16, marginTop: 4 }}>
                  Banco de experiencias
                </h2>
              </div>
              <span className="status-pill" data-tone="safe">
                {ludicasOnly.length} Experiencias Activas
              </span>
            </div>

            <div className="panel-body">
              {ludicasOnly.length === 0 && (
                <p className="ludica-pending-empty">
                  No hay experiencias registradas.{" "}
                  {canEditLudicaCatalog
                    ? "Crea una dinámica con tus datos para empezar."
                    : "El Líder Pedagógico o Gerencia aún no han registrado dinámicas."}
                </p>
              )}
              <p className="text-muted" style={{ fontSize: 12.5 }}>
                {canEditLudicaCatalog
                  ? "Crea experiencias con tus objetivos, metodología y duración. Puedes usarlas como base para preparar una propuesta."
                  : "Consulta las experiencias del banco metodológico de Línea A y cárgalas en el cotizador."}
              </p>

              {ludicasOnly.length > 0 && (
                <div
                  style={{
                    display: "flex",
                    flexWrap: "wrap",
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: 10,
                    marginTop: 10,
                    padding: "10px 12px",
                    background: "var(--bg-surface-subtle)",
                    border: "1px solid var(--border-hairline)",
                    borderRadius: 8,
                  }}
                >
                  <input
                    type="search"
                    className="input-clean"
                    placeholder="Buscar por código, título o temática..."
                    value={searchCatalogo}
                    onChange={(e) => {
                      setSearchCatalogo(e.target.value);
                      setPaginaCatalogo(1);
                    }}
                    style={{ flex: "1 1 220px", minWidth: 0 }}
                  />
                  <div
                    style={{
                      display: "flex",
                      alignItems: "center",
                      gap: 8,
                      flexWrap: "wrap",
                    }}
                  >
                    <span
                      className="mono-code text-muted"
                      style={{ fontSize: 11.5 }}
                    >
                      {ludicasFiltradas.length === 0
                        ? "0 resultados"
                        : `${indiceInicio + 1}–${Math.min(indiceInicio + ITEMS_POR_TANDA, ludicasFiltradas.length)} de ${ludicasFiltradas.length}`}
                    </span>
                    <button
                      type="button"
                      className="action-btn-outline"
                      disabled={tandaActual <= 1}
                      onClick={() =>
                        setPaginaCatalogo((p) => Math.max(1, p - 1))
                      }
                      style={{
                        minHeight: 32,
                        padding: "4px 10px",
                        fontSize: 11.5,
                      }}
                    >
                      Anterior
                    </button>
                    <span
                      className="mono-code"
                      style={{
                        fontSize: 11.5,
                        fontWeight: 700,
                        color: "var(--area-ink)",
                      }}
                    >
                      Tanda {tandaActual} / {totalTandas}
                    </span>
                    <button
                      type="button"
                      className="action-btn-outline"
                      disabled={tandaActual >= totalTandas}
                      onClick={() =>
                        setPaginaCatalogo((p) => Math.min(totalTandas, p + 1))
                      }
                      style={{
                        minHeight: 32,
                        padding: "4px 10px",
                        fontSize: 11.5,
                      }}
                    >
                      Siguiente
                    </button>
                  </div>
                </div>
              )}

              <div
                style={{
                  display: "flex",
                  flexDirection: "column",
                  gap: 12,
                  marginTop: 14,
                }}
              >
                {ludicasPaginadas.map((din) => (
                  <article
                    key={din.id}
                    className="service-catalog-card"
                    style={{
                      borderLeft: "4px solid var(--area-color)",
                    }}
                  >
                    <div className="flex-between">
                      <div>
                        <span
                          className="mono-code"
                          style={{
                            fontSize: 11,
                            color: "var(--area-ink)",
                            fontWeight: 700,
                          }}
                        >
                          {din.codigo_dinamica}
                        </span>
                        <h3
                          style={{
                            fontSize: 14,
                            fontWeight: 700,
                            margin: "2px 0",
                          }}
                        >
                          {din.titulo}
                        </h3>
                      </div>
                      <span
                        className="status-pill"
                        data-tone="neutral"
                        style={{ fontSize: 11 }}
                      >
                        {din.espacio_requerido ??
                          din.espacio_recomendado ??
                          "Espacio por definir"}{" "}
                        ·{" "}
                        {din.duracion_sugerida_min ??
                          din.duracion_minutos ??
                          "—"}{" "}
                        min
                      </span>
                    </div>

                    <p
                      style={{
                        fontSize: 12,
                        color: "var(--ink-secondary)",
                        margin: 0,
                      }}
                    >
                      <strong>Objetivo:</strong> {din.objetivo_pedagogico}
                    </p>

                    <div className="service-catalog-footer">
                      <span
                        style={{ fontSize: 11.5, color: "var(--ink-muted)" }}
                      >
                        Aforo:{" "}
                        {din.aforo_minimo ?? din.aforo_min ?? "Por definir"} –{" "}
                        {din.aforo_maximo ?? din.aforo_max ?? "Por definir"}
                      </span>
                      <button
                        type="button"
                        className="action-btn-outline"
                        style={{ fontSize: 11.5, padding: "4px 10px" }}
                        onClick={() => onSelectForCotizador(din)}
                      >
                        Cargar en Cotizador
                      </button>
                    </div>
                  </article>
                ))}
              </div>

              {totalTandas > 1 && (
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    flexWrap: "wrap",
                    gap: 10,
                    marginTop: 14,
                    paddingTop: 12,
                    borderTop: "1px solid var(--border-hairline)",
                  }}
                >
                  <span style={{ fontSize: 12, color: "var(--ink-muted)" }}>
                    Mostrando tanda {tandaActual} de {totalTandas} (
                    {ITEMS_POR_TANDA} experiencias por tanda)
                  </span>
                  <div
                    style={{
                      display: "flex",
                      alignItems: "center",
                      gap: 6,
                      flexWrap: "wrap",
                    }}
                  >
                    <button
                      type="button"
                      className="action-btn-outline"
                      disabled={tandaActual <= 1}
                      onClick={() =>
                        setPaginaCatalogo((p) => Math.max(1, p - 1))
                      }
                      style={{
                        minHeight: 34,
                        padding: "4px 12px",
                        fontSize: 12,
                      }}
                    >
                      ← Tanda anterior
                    </button>
                    <button
                      type="button"
                      className="action-btn-primary"
                      disabled={tandaActual >= totalTandas}
                      onClick={() =>
                        setPaginaCatalogo((p) => Math.min(totalTandas, p + 1))
                      }
                      style={{
                        minHeight: 34,
                        padding: "4px 12px",
                        fontSize: 12,
                      }}
                    >
                      Siguiente tanda →
                    </button>
                  </div>
                </div>
              )}
            </div>
          </section>

          {/* Columna 2: Creador y Vectorizador RAG (solo Líder Pedagógico y Gerencia) */}
          {canEditLudicaCatalog && (
            <section className="work-panel">
              <div className="panel-header">
                <div>
                  <span className="panel-step-badge">NUEVA EXPERIENCIA</span>
                  <h2 style={{ fontSize: 16, marginTop: 4 }}>
                    Crea una dinámica
                  </h2>
                </div>
              </div>

              <div className="panel-body">
                <form
                  onSubmit={handleCrearEIndexarDinamica}
                  style={{ display: "flex", flexDirection: "column", gap: 14 }}
                >
                  <div className="field-group">
                    <label className="field-label">
                      Título de la Dinámica Vivencial
                    </label>
                    <input
                      type="text"
                      className="input-text"
                      placeholder="Ej: El Puente de la Seguridad Inquebrantable"
                      value={titulo}
                      maxLength={FIELD_LIMITS.title}
                      onChange={(e) => setTitulo(e.target.value)}
                      required
                    />
                    <small className="field-constraint-hint">
                      Hasta {FIELD_LIMITS.title} caracteres.
                    </small>
                  </div>

                  <div className="grid-two-columns" style={{ gap: 10 }}>
                    <div className="field-group">
                      <label className="field-label">Temática SST</label>
                      <select
                        className="select-box"
                        value={tematica}
                        onChange={(e) => setTematica(e.target.value)}
                      >
                        <option value="Trabajo en Equipo y Prevención de Accidentes">
                          Trabajo en Equipo y Prevención
                        </option>
                        <option value="Riesgo Psicosocial y Clima Laboral Seguro">
                          Riesgo Psicosocial y Clima Laboral
                        </option>
                        <option value="Ergonomía, Higiene Postural y Seguridad Vial">
                          Ergonomía y Posturas Seguras
                        </option>
                        <option value="Trabajo Seguro en Alturas">
                          Trabajo Seguro en Alturas
                        </option>
                      </select>
                    </div>

                    <div className="field-group">
                      <label className="field-label">Espacio Sugerido</label>
                      <select
                        className="select-box"
                        value={espacio}
                        onChange={(e) =>
                          setEspacio(e.target.value as TipoEspacio)
                        }
                      >
                        <option value="ABIERTO">
                          Abierto (Canchas / Exteriores)
                        </option>
                        <option value="CERRADO">
                          Cerrado (Salón / Auditorio)
                        </option>
                        <option value="MIXTO">Mixto</option>
                      </select>
                    </div>
                  </div>

                  <div className="field-group">
                    <label className="field-label">Duración (minutos)</label>
                    <input
                      type="number"
                      className="input-text"
                      min={30}
                      max={480}
                      step={15}
                      value={duracionMin}
                      onChange={(e) => setDuracionMin(Number(e.target.value))}
                    />
                    <small className="field-constraint-hint">
                      De 30 a 480 minutos · Intervalos de 15 minutos.
                    </small>
                  </div>

                  {canEditLudicaRates && (
                    <div className="grid-two-columns" style={{ gap: 10 }}>
                      <div className="field-group">
                        <label className="field-label">
                          Tarifa Hora ARL Convenio (COP, 0% IVA)
                        </label>
                        <input
                          type="number"
                          className="input-text"
                          min={1}
                          placeholder="Ej: 185000"
                          value={tarifaHoraSura}
                          onChange={(e) => setTarifaHoraSura(e.target.value)}
                        />
                      </div>
                      <div className="field-group">
                        <label className="field-label">
                          Tarifa Hora Particular (COP, +19% IVA)
                        </label>
                        <input
                          type="number"
                          className="input-text"
                          min={1}
                          placeholder="Ej: 220000"
                          value={tarifaHoraParticular}
                          onChange={(e) =>
                            setTarifaHoraParticular(e.target.value)
                          }
                        />
                      </div>
                    </div>
                  )}

                  <div className="field-group">
                    <label className="field-label">
                      Objetivo Pedagógico (Andragogía)
                    </label>
                    <textarea
                      className="textarea-box"
                      rows={2}
                      placeholder="Describa la transformación de conducta esperada en los trabajadores..."
                      value={objetivo}
                      maxLength={FIELD_LIMITS.notes}
                      onChange={(e) => setObjetivo(e.target.value)}
                      required
                    />
                    <small className="field-constraint-hint">
                      Hasta {FIELD_LIMITS.notes} caracteres.
                    </small>
                  </div>

                  <div className="field-group">
                    <label className="field-label">
                      Descripción Metodológica y Fases del Reto
                    </label>
                    <textarea
                      className="textarea-box"
                      rows={4}
                      placeholder="Describa el paso a paso vivencial (apertura, reto de equipo, simulación reflexiva)..."
                      value={descripcion}
                      maxLength={FIELD_LIMITS.notes}
                      onChange={(e) => setDescripcion(e.target.value)}
                      required
                    />
                    <small className="field-constraint-hint">
                      Hasta {FIELD_LIMITS.notes} caracteres.
                    </small>
                  </div>

                  {feedbackMsg && (
                    <div
                      className="surface-card"
                      style={{
                        padding: 10,
                        fontSize: 12,
                        background: "var(--sura-light)",
                        color: "var(--sura-blue)",
                        border: "1px solid rgba(0, 51, 160, 0.2)",
                      }}
                    >
                      {feedbackMsg}
                    </div>
                  )}

                  <button
                    type="submit"
                    className="action-btn-craft"
                    style={{ width: "100%", height: 44, marginTop: 4 }}
                    disabled={isVectorizing}
                  >
                    {isVectorizing
                      ? "Guardando experiencia…"
                      : "Guardar experiencia"}
                  </button>
                </form>
              </div>
            </section>
          )}
        </div>
      )}
    </div>
  );
};
