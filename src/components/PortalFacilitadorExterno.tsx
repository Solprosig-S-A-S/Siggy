import type { HomeSectionRequest } from "./WebHomeQueue";
import { googleMapsDirectionsUrl, hasCoordinates } from "../../supabase/functions/_shared/location.ts";
import { isLocalFileUrl } from "../services/localPersistence";
import { EMPTY_FACILITADOR } from "../lib/emptyEnterpriseData";
import { bogotaDate, bogotaTime, LudicaCalendarEvent } from "../services/ludicaCalendarService";
import { ModuloCarritoBodega } from "./ModuloCarritoBodega";
import { MaterialesFacilitador } from "./MaterialesFacilitador";
// ========================================================================================
// PORTAL DEL FACILITADOR EXTERNO (`facilitador_externo` - CIERRE DE BRECHAS #3 y #5)
// ========================================================================================
// Cumple estrictamente la especificación:
// - "facilitador_externo: Solo consulta su agenda asignada y sube soporte de planilla de pago."
// - Cero acceso a valores financieros, tarifas de cliente, márgenes o contabilidad.
// - Incluye subida real de archivos (`<input type="file">`) al bucket `auditoria-operaciones` con
//   análisis OCR de Planilla PILA + subida del Acta de Asistencia Firmada y Fotos de Campo.
// ========================================================================================

import React, { useEffect, useState } from "react";
import { FacilitadorConPila, FacilitatorAgendaItem } from "../types/enterprise";
import {
  SupabaseEnterpriseRepository,
} from "../services/supabaseRepository";

const ModuloCuentasCobroFacilitador = React.lazy(() => import("./ModuloCuentasCobroFacilitador")
  .then(module => ({ default: module.ModuloCuentasCobroFacilitador })));

interface PortalFacilitadorExternoProps {
  homeSection?: HomeSectionRequest;
  technicalProjects?: React.ReactNode;
  technicalFocusKey?:string;
  onOpenTechnical?: (workspaceId: string, assignmentId: string, executionId?: string) => void;
  lockedFacilitatorId?: string;
  facilitadores: FacilitadorConPila[];
  agendaServicios: FacilitatorAgendaItem[];
  agendaProgramada?: LudicaCalendarEvent[];
  onPilaSupportUploaded: (
    facilitadorId: string,
    numeroPlanilla: string,
    periodo: string,
    arlDetectada: string,
    soporteUrl: string,
    rawFile?: File | null,
  ) => void | Promise<void>;
  onFieldEvidenceSubmitted: (
    consecutivo: string,
    facilitadorNombre: string,
    actaUrl: string,
    fotoUrl: string,
    observaciones: string,
  ) => void | Promise<void>;
}

export const PortalFacilitadorExterno: React.FC<
  PortalFacilitadorExternoProps
> = ({
  homeSection,
  technicalProjects,
  technicalFocusKey,
  onOpenTechnical,
  lockedFacilitatorId,
  facilitadores,
  agendaServicios,
  agendaProgramada = [],
  onPilaSupportUploaded,
  onFieldEvidenceSubmitted,
}) => {
  const [selectedFacilitadorId, setSelectedFacilitadorId] = useState<string>(
    lockedFacilitatorId ?? facilitadores[0]?.id ?? "",
  );
  useEffect(() => { if (lockedFacilitatorId !== undefined) setSelectedFacilitadorId(lockedFacilitatorId); }, [lockedFacilitatorId]);
  const [periodoPila, setPeriodoPila] = useState<string>(bogotaDate().slice(0, 7));
  const [numeroPlanilla, setNumeroPlanilla] =
    useState<string>("");
  const [arlInput, setArlInput] = useState<string>("");
  const [pilaFile, setPilaFile] = useState<File | null>(null);
  const [isUploadingPila, setIsUploadingPila] = useState<boolean>(false);
  const [ocrStatusText, setOcrStatusText] = useState<string | null>(null);

  // Estado para cierre de ejecución en campo (Acta firmada + Foto real)
  const [consecutivoCampo, setConsecutivoCampo] =
    useState<string>("");
  const [actaFile, setActaFile] = useState<File | null>(null);
  const [fotoEventoFile, setFotoEventoFile] = useState<File | null>(null);
  const [observacionesCampo, setObservacionesCampo] = useState<string>(
    "",
  );
  const [isSubmittingEvidence, setIsSubmittingEvidence] =
    useState<boolean>(false);
  const [portalSubTab, setPortalSubTab] = useState<"PILA_EVIDENCIAS" | "CUENTAS_COBRO" | "CARRITO_BODEGA" | "TECHNICAL_PROJECTS">("PILA_EVIDENCIAS");
  const [portalBodegaPreset, setPortalBodegaPreset] = useState<{
    eventId?: string;
    consecutivoSiggy?: string;
    empresaNombre?: string;
    actividadTitulo?: string;
  } | null>(null);
  useEffect(()=>{if(technicalFocusKey)setPortalSubTab("TECHNICAL_PROJECTS");},[technicalFocusKey]);

  useEffect(() => {
    if (homeSection) setPortalSubTab(homeSection.section === "PILA_OCR" ? "PILA_EVIDENCIAS" : homeSection.section);
  }, [homeSection]);

  const facilitadorActual =
    facilitadores.find((f) => f.id === selectedFacilitadorId) ??
    facilitadores[0] ??
    EMPTY_FACILITADOR;
  const actividadesAsignadas = agendaProgramada.filter(row => (row.facilitador_id === facilitadorActual.id || (facilitadorActual.user_id && (row.assigned_worker_id === facilitadorActual.user_id || (row.co_workers || []).includes(facilitadorActual.user_id)))) && row.status !== "cancelled");
  const focusedEventId = actividadesAsignadas.find(row => row.id === homeSection?.eventId)?.id;
  useEffect(() => {
    if (!focusedEventId || portalSubTab !== "PILA_EVIDENCIAS") return;
    const activity = document.getElementById("facilitator-activity-" + focusedEventId);
    activity?.scrollIntoView({ block: "center" });
    activity?.focus({ preventScroll: true });
  }, [focusedEventId, portalSubTab, homeSection]);

  const agendaDelFacilitador = agendaServicios.filter(
    (s) => s.facilitador_id === facilitadorActual.id,
  );
  const serviciosVisibles =
    agendaDelFacilitador;

  useEffect(() => {
    if (!facilitadorActual.id) return;
    setPeriodoPila(facilitadorActual.pila_periodo || bogotaDate().slice(0, 7));
    setNumeroPlanilla(
      facilitadorActual.numero_planilla_pila &&
        !facilitadorActual.numero_planilla_pila.startsWith("PENDIENTE")
        ? facilitadorActual.numero_planilla_pila
        : "",
    );
    setArlInput(facilitadorActual.arl_afiliada || "");
    setConsecutivoCampo("");
  }, [facilitadorActual.id]);

  const handleFacilitadorChange = (newId: string) => {
    if (lockedFacilitatorId !== undefined) return;
    setSelectedFacilitadorId(newId);
    const target = facilitadores.find((f) => f.id === newId);
    if (target) {
      setPeriodoPila(target.pila_periodo || bogotaDate().slice(0, 7));
      setNumeroPlanilla(
        target.numero_planilla_pila &&
          !target.numero_planilla_pila.startsWith("PENDIENTE")
          ? target.numero_planilla_pila
          : "",
      );
      setArlInput(target.arl_afiliada || "");
    }
  };

  const handlePilaFileSelect = async (
    e: React.ChangeEvent<HTMLInputElement>,
  ) => {
    const file = e.target.files?.[0] ?? null;
    setPilaFile(file);
    if (file) {
      setOcrStatusText(
        `Analizando archivo "${file.name}" (${(file.size / 1024).toFixed(1)} KB) mediante OCR Multimodal...`,
      );
      try {
      const ocrRes =
        await SupabaseEnterpriseRepository.analyzePilaFileWithOcr(file);
      setNumeroPlanilla(ocrRes.numeroPlanillaDetectado);
      if (ocrRes.periodoDetectado) {
        setPeriodoPila(ocrRes.periodoDetectado);
      }
      if (ocrRes.arlDetectada) {
        setArlInput(ocrRes.arlDetectada);
      }
      setOcrStatusText(
        `Archivo "${file.name}" (${(file.size / 1024).toFixed(1)} KB) auditado vía ${ocrRes.ocrSource}: Planilla #${ocrRes.numeroPlanillaDetectado} · Estado: ${ocrRes.estadoPagoDetectado}.`,
      );
      } catch (error) { setOcrStatusText(error instanceof Error ? error.message : "No se pudo analizar la planilla. Puedes completar sus datos manualmente."); }

    }
  };

  const handleUploadPilaSupport = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsUploadingPila(true);
    try {
      if (!facilitadorActual.id || !pilaFile || !numeroPlanilla.trim()) throw new Error("Selecciona un facilitador, adjunta la planilla e indica su número.");
      const result = await SupabaseEnterpriseRepository.uploadFileToSupabaseBucket("auditoria-operaciones", `${periodoPila}/${facilitadorActual.id}_${pilaFile.name}`, pilaFile);
      const uploadedUrl = result.url;
      await onPilaSupportUploaded(
        facilitadorActual.id,
        numeroPlanilla,
        periodoPila,
        arlInput,
        uploadedUrl,
        pilaFile,
      );
      setOcrStatusText(
        result.uploadedToCloud ? "Archivo subido. La planilla queda pendiente de revisión por Operaciones." : "Archivo guardado en este equipo; pendiente de subir cuando vuelva la conexión.",
      );
    } catch (error) { setOcrStatusText(error instanceof Error ? error.message : "No se pudo guardar la planilla."); } finally {
      setIsUploadingPila(false);
    }
  };

  const handleUploadFieldEvidence = async (e: React.FormEvent) => {
    e.preventDefault();
    if (facilitadorActual.bloqueado_para_servicio) {
      setOcrStatusText(
        "ERROR BLOQUEANTE: No puedes registrar ejecución en campo mientras tu Planilla PILA esté pendiente de aprobación por Mesa de Control.",
      );
      return;
    }

    setIsSubmittingEvidence(true);
    try {
      const hasAssignedConsecutivo =
        serviciosVisibles.some(row => row.codigo_consecutivo === consecutivoCampo) ||
        actividadesAsignadas.some(row => row.consecutivo_siggy === consecutivoCampo);
      if (!consecutivoCampo || !hasAssignedConsecutivo || !actaFile || !fotoEventoFile) throw new Error("Selecciona una actividad asignada y adjunta el acta y la fotografía reales.");
      const acta = await SupabaseEnterpriseRepository.uploadFileToSupabaseBucket("auditoria-operaciones", `actas/${consecutivoCampo}_${actaFile.name}`, actaFile);
      const foto = await SupabaseEnterpriseRepository.uploadFileToSupabaseBucket("dinamicas-galeria", `ejecucion/${consecutivoCampo}_${fotoEventoFile.name}`, fotoEventoFile);
      const actaUrl = acta.url, fotoUrl = foto.url;
      await onFieldEvidenceSubmitted(
        consecutivoCampo,
        facilitadorActual.nombre_completo,
        actaUrl,
        fotoUrl,
        observacionesCampo,
      );
      setOcrStatusText(
        isLocalFileUrl(actaUrl) || isLocalFileUrl(fotoUrl) ? "Evidencias guardadas en este equipo; pendientes de sincronizar." : "Archivos subidos y evidencias registradas para revisión de Operaciones. La radicación ante la ARL es un paso posterior.",
      );
    } catch (error) { setOcrStatusText(error instanceof Error ? error.message : "No se pudo registrar la evidencia."); } finally {
      setIsSubmittingEvidence(false);
    }
  };

  if (!facilitadorActual.id) return <div className="module-container"><section className="work-panel"><div className="panel-body"><h2>{lockedFacilitatorId !== undefined ? "Tu ficha de facilitador no está disponible" : "No hay facilitadores registrados"}</h2><p>{lockedFacilitatorId !== undefined ? "Pide a administración que vincule tu cuenta con una ficha activa para consultar tu agenda y subir soportes." : "Crea la ficha real desde Usuarios y permisos antes de asignar actividades."}</p></div></section>{technicalProjects}</div>;

  return (
    <div className="module-container">
      <nav className="module-subnav" aria-label="Secciones del Portal del Facilitador">
        {technicalProjects&&<button type="button" className={`module-subnav-btn ${portalSubTab==="TECHNICAL_PROJECTS"?"active":""}`} onClick={()=>setPortalSubTab("TECHNICAL_PROJECTS")}>Mis proyectos técnicos</button>}
        <button
          type="button"
          className={`module-subnav-btn ${portalSubTab === "PILA_EVIDENCIAS" ? "active" : ""}`}
          onClick={() => setPortalSubTab("PILA_EVIDENCIAS")}
        >
          <span>01 · Seguridad Social PILA y Evidencias</span>
          <span className="module-subnav-badge">{actividadesAsignadas.length}</span>
        </button>
        <button
          type="button"
          className={`module-subnav-btn ${portalSubTab === "CUENTAS_COBRO" ? "active" : ""}`}
          onClick={() => setPortalSubTab("CUENTAS_COBRO")}
        >
          <span>02 · Mis Cuentas de Cobro y Liquidación</span>
        </button>
        <button
          type="button"
          className={`module-subnav-btn ${portalSubTab === "CARRITO_BODEGA" ? "active" : ""}`}
          onClick={() => setPortalSubTab("CARRITO_BODEGA")}
        >
          <span>{lockedFacilitatorId !== undefined ? "03 · Materiales de mis actividades" : "03 · Bodega y pedidos"}</span>
        </button>
      </nav>
      {portalSubTab === "TECHNICAL_PROJECTS" && technicalProjects}

      {ocrStatusText && (
        <div
          style={{
            padding: "12px 16px",
            marginBottom: 16,
            background: "var(--state-safe-bg)",
            border: "1px solid var(--state-safe)",
            borderRadius: "var(--radius-subtle)",
            fontSize: 12.5,
            color: "#065f46",
          }}
        >
          <strong>Auditoría Documental:</strong> {ocrStatusText}
        </div>
      )}

      {portalSubTab === "PILA_EVIDENCIAS" && (
      <div className="grid-two-columns">
        {/* COLUMNA 1: SUBIDA REAL DE PLANILLA PILA CON PRE-VALIDACIÓN OCR */}
        <section className="work-panel">
          <div className="panel-header">
            <div>
              <span className="panel-step-badge">
                01 · SEGURIDAD SOCIAL
              </span>
              <h2 style={{ fontSize: 16, marginTop: 4 }}>
                Presenta tu planilla PILA
              </h2>
            </div>
            <span
              className="status-pill"
              data-tone={
                facilitadorActual.verificado_por_operaciones ? "safe" : "danger"
              }
            >
              {facilitadorActual.verificado_por_operaciones
                ? "HABILITADO POR OPERACIONES"
                : "BLOQUEADO PARA CAMPO"}
            </span>
          </div>

          <form className="panel-body" onSubmit={handleUploadPilaSupport}>
            <div className="field-group">
              <label className="field-label">
                <span>Identificación del Facilitador</span>
              </label>
              <select
                className="input-clean"
                value={facilitadorActual.id}
                disabled={lockedFacilitatorId !== undefined}
                onChange={(e) => handleFacilitadorChange(e.target.value)}
              >
                {facilitadores.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.nombre_completo} (CC {f.documento_identidad})
                  </option>
                ))}
              </select>
            </div>

            <div className="grid-responsive-two">
              <div className="field-group">
                <label className="field-label">
                  <span>Periodo Cotizado (YYYY-MM)</span>
                </label>
                <input
                  type="month"
                  className="input-clean"
                  value={periodoPila}
                  onChange={(e) => setPeriodoPila(e.target.value)}
                />
              </div>

              <div className="field-group">
                <label className="field-label">
                  <span>Número de Planilla Pagada</span>
                </label>
                <input
                  type="text"
                  className="input-clean"
                  value={numeroPlanilla}
                  maxLength={50}
                  onChange={(e) => setNumeroPlanilla(e.target.value)}
                />
              </div>
            </div>

            <div className="field-group">
              <label className="field-label">
                <span>ARL y Clase de Riesgo (Mínimo Riesgo III para Campo)</span>
              </label>
              <input
                type="text"
                className="input-clean"
                value={arlInput}
                maxLength={150}
                onChange={(e) => setArlInput(e.target.value)}
              />
            </div>

            <div className="field-group">
              <label className="field-label">
                <span>
                  Archivo PDF o imagen del soporte de pago PILA
                </span>
              </label>
              <input
                type="file"
                accept=".pdf,image/png,image/jpeg"
                className="input-clean"
                onChange={handlePilaFileSelect}
              />
            </div>

            <button
              type="submit"
              className="action-btn-primary"
              disabled={isUploadingPila}
            >
              {isUploadingPila
                ? "Subiendo y leyendo planilla..."
                : "Subir soporte PILA"}
            </button>
          </form>
        </section>

        {/* COLUMNA 2: AGENDA ASIGNADA Y SUBIDA DE ACTA DE ASISTENCIA FIRMADA */}
        <section className="work-panel">
          <div className="panel-header">
            <div>
              <span className="panel-step-badge">
                02 · CIERRE DEL SERVICIO
              </span>
              <h2 style={{ fontSize: 16, marginTop: 4 }}>
                Actas y evidencias
              </h2>
            </div>
          </div>

          <form className="panel-body" onSubmit={handleUploadFieldEvidence}>
            <div className="field-group">
              <label className="field-label">
                <span>Orden de Servicio / Consecutivo Asignado</span>
              </label>
              {(() => {
                const options = new Map<string, string>();
                for (const srv of serviciosVisibles) {
                  if (srv.codigo_consecutivo) {
                    options.set(
                      srv.codigo_consecutivo,
                      `${srv.codigo_consecutivo} · ${srv.empresa_nombre} · ${srv.tematica}`,
                    );
                  }
                }
                for (const act of actividadesAsignadas) {
                  if (act.consecutivo_siggy && !options.has(act.consecutivo_siggy)) {
                    options.set(
                      act.consecutivo_siggy,
                      `${act.consecutivo_siggy} · ${act.company_name_snapshot} · ${act.title}`,
                    );
                  }
                }
                const entries = Array.from(options.entries());
                return entries.length > 0 ? (
                  <select
                    className="input-clean"
                    value={consecutivoCampo}
                    onChange={(e) => setConsecutivoCampo(e.target.value)}
                  >
                    <option value="">Selecciona una actividad asignada…</option>
                    {entries.map(([code, label]) => (
                      <option key={code} value={code}>
                        {label}
                      </option>
                    ))}
                  </select>
                ) : (
                  <input
                    type="text"
                    className="input-clean"
                    placeholder="No tienes actividades asignadas con consecutivo"
                    value={consecutivoCampo}
                    maxLength={50}
                    onChange={(e) => setConsecutivoCampo(e.target.value)}
                  />
                );
              })()}
            </div>

            <div className="field-group">
              <label className="field-label">
                <span>
                  1. Subir Listado / Acta de Asistencia Firmada (PDF o Foto)
                </span>
              </label>
              <input
                type="file"
                accept=".pdf,image/*"
                className="input-clean"
                onChange={(e) => setActaFile(e.target.files?.[0] ?? null)}
              />
            </div>

            <div className="field-group">
              <label className="field-label">
                <span>
                  2. Subir fotografía de evidencia de la actividad
                </span>
              </label>
              <input
                type="file"
                accept="image/*"
                className="input-clean"
                onChange={(e) => setFotoEventoFile(e.target.files?.[0] ?? null)}
              />
            </div>

            <div className="field-group">
              <label className="field-label">
                <span>Observaciones Pedagógicas / Técnicas de la Sesión</span>
              </label>
              <textarea
                rows={3}
                className="input-clean"
                value={observacionesCampo}
                maxLength={10000}
                onChange={(e) => setObservacionesCampo(e.target.value)}
              />
            </div>

            <button
              type="submit"
              className="action-btn-craft"
              disabled={isSubmittingEvidence}
            >
              {isSubmittingEvidence
                ? "Enviando soportes a Coordinación de Operaciones..."
                : "Radicar Acta Firmada y Evidencia para Auditoría ARL"}
            </button>

            <div className="facilitator-scheduled-activities">
              <h4>Actividades en mi agenda</h4>
              {actividadesAsignadas.length === 0 ? <p>No hay actividades agendadas para este facilitador.</p> : actividadesAsignadas.map(activity => (
                <article key={activity.id} id={"facilitator-activity-" + activity.id} tabIndex={-1} className="surface-card">
                  <strong>{activity.title}</strong>
                  <p>{activity.company_name_snapshot}</p>
                  <p>{new Date(activity.start_time).toLocaleDateString("es-CO", { timeZone: "America/Bogota" })} · {bogotaTime(activity.start_time)}–{bogotaTime(activity.end_time)}</p>
                  <p>{activity.location_address}</p>
                  <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginTop: 6 }}>
                    {hasCoordinates(activity) && <a className="action-btn-outline" href={googleMapsDirectionsUrl(activity)} target="_blank" rel="noopener noreferrer">Cómo llegar (Google Maps) ↗</a>}
                    {activity.consecutivo_siggy && <button type="button" className="action-btn-outline" onClick={() => setConsecutivoCampo(activity.consecutivo_siggy!)}>Seleccionar para las evidencias</button>}
                    <button type="button" className="action-btn-outline" onClick={() => {
                      setPortalBodegaPreset({ eventId: activity.id, consecutivoSiggy: activity.consecutivo_siggy || undefined, empresaNombre: activity.company_name_snapshot || undefined, actividadTitulo: activity.title || undefined });
                      setPortalSubTab("CARRITO_BODEGA");
                    }}>{lockedFacilitatorId !== undefined ? "Ver materiales y pedir adicionales" : "Pedir kit en Bodega ↗"}</button>
                  </div>
                </article>
              ))}
            </div>
            {serviciosVisibles.length > 0 && (
              <div style={{ marginTop: 8 }}>
                <h4 style={{ fontSize: 12.5, marginBottom: 6 }}>
                  Propuestas asignadas (clic para
                  seleccionar consecutivo):
                </h4>
                {serviciosVisibles.slice(0, 4).map((srv) => (
                  <div
                    key={srv.id}
                    className="timeline-card"
                    style={{
                      padding: 10,
                      marginBottom: 6,
                      cursor: "pointer",
                      borderLeftColor:
                        consecutivoCampo === srv.codigo_consecutivo
                          ? "var(--state-safe)"
                          : undefined,
                    }}
                    onClick={() => setConsecutivoCampo(srv.codigo_consecutivo)}
                  >
                    <div className="flex-between">
                      <strong className="mono-code">
                        {srv.codigo_consecutivo}
                      </strong>
                      <span className="status-pill" data-tone="safe">
                        {srv.municipio_destino} · {srv.duracion_horas}h
                      </span>
                    </div>
                    <div style={{ fontSize: 12 }}>
                      {srv.empresa_nombre} — {srv.tematica} (Aforo: {srv.aforo}p)
                    </div>
                  </div>
                ))}
              </div>
            )}
          </form>
        </section>
      </div>
      )}

      {/* SECCIÓN 02: CUENTAS DE COBRO & LIQUIDACIÓN DE ACTIVIDADES DESDE EL CALENDARIO */}
      {portalSubTab === "CUENTAS_COBRO" && (
        <div>
          <React.Suspense fallback={<p role="status">Cargando cuentas de cobro…</p>}>
          <ModuloCuentasCobroFacilitador
            mode="FACILITADOR"
            focusBill={homeSection}
            currentFacilitadorId={facilitadorActual.id}
            facilitadores={facilitadores}
            calendarEvents={agendaProgramada}
            onOpenTechnical={onOpenTechnical}
          />
        </React.Suspense>
        </div>
      )}

      {/* SECCIÓN 03: BODEGA Y CARRITO DE PEDIDOS SKU DEL FACILITADOR */}
      {portalSubTab === "CARRITO_BODEGA" && (lockedFacilitatorId !== undefined ? (
        <MaterialesFacilitador
          key={facilitadorActual.id}
          actividades={actividadesAsignadas}
          actividadInicialId={portalBodegaPreset?.eventId}
          nombre={facilitadorActual.nombre_completo}
        />
      ) : (
        <ModuloCarritoBodega
          eventId={portalBodegaPreset?.eventId}
          consecutivoSiggy={portalBodegaPreset?.consecutivoSiggy}
          empresaNombre={portalBodegaPreset?.empresaNombre}
          actividadTitulo={portalBodegaPreset?.actividadTitulo}
          facilitadorNombre={facilitadorActual.nombre_completo}
        />
      ))}
    </div>
  );
};

