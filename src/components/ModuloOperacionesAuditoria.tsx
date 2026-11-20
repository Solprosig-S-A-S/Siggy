// ========================================================================================
// MÓDULO 5: ADMINISTRACIÓN, BLOQUEO PILA, OCR MULTIMODAL Y AUDITORÍA SURA (OPERACIONES)
// ========================================================================================

import React, { useState, useRef } from "react";
import { FacilitadorConPila, TipoLineaMisional } from "../types/enterprise";
import {
  BandejaCorreoOperacionesRecord,
  PaqueteAuditoriaSuraRecord,
} from "../services/supabaseRepository";
import {
  analyzeDocumentWithAI,
  AnalyzedPilaDocument,
} from "../services/documentVisionService";
import { bogotaDate, LudicaCalendarEvent } from "../services/ludicaCalendarService";
import { ModuloCuentasCobroFacilitador } from "./ModuloCuentasCobroFacilitador";

interface ModuloOperacionesAuditoriaProps {
  consecutivoActual: string;
  facilitadores: FacilitadorConPila[];
  bandejaOperaciones: BandejaCorreoOperacionesRecord[];
  paquetesRadicadosSura: PaqueteAuditoriaSuraRecord[];
  calendarEvents?: LudicaCalendarEvent[];
  onRadicarPaqueteSura: () => void;
  onTogglePilaVerification: (id: string) => void;
  onSaveFacilitador?: (facilitador: FacilitadorConPila) => void;
}

export const ModuloOperacionesAuditoria: React.FC<ModuloOperacionesAuditoriaProps> = ({
  consecutivoActual,
  facilitadores,
  bandejaOperaciones,
  paquetesRadicadosSura,
  calendarEvents = [],
  onRadicarPaqueteSura,
  onTogglePilaVerification,
  onSaveFacilitador,
}) => {
  const [showRegisterModal, setShowRegisterModal] = useState<boolean>(false);
  const [formNombre, setFormNombre] = useState<string>("");
  const [formDoc, setFormDoc] = useState<string>("");
  const [formLinea, setFormLinea] = useState<TipoLineaMisional>("LUDICA_VIVENCIAL");
  const [formEspecialidad, setFormEspecialidad] = useState<string>("");
  const [formLicencia, setFormLicencia] = useState<string>("");
  const [formTelefono, setFormTelefono] = useState<string>("");
  const [formEmail, setFormEmail] = useState<string>("");
  const [formTarifa, setFormTarifa] = useState<string>("");
  const [formEps, setFormEps] = useState<string>("");
  const [formArl, setFormArl] = useState<string>("");
  const [formPlanilla, setFormPlanilla] = useState<string>("");

  const handleCrearFacilitador = (e: React.FormEvent) => {
    e.preventDefault();
    if (!formNombre.trim() || !formDoc.trim()) return;
    const nuevo: FacilitadorConPila = {
      id: typeof crypto !== "undefined" && typeof crypto.randomUUID === "function" ? crypto.randomUUID() : "fac-" + Date.now().toString(36),
      nombre_completo: formNombre.trim(),
      documento_identidad: formDoc.trim(),
      linea_operativa: formLinea,
      especialidad: formEspecialidad.trim() || "Facilitador SST",
      licencia_sst_numero: formLicencia.trim() || "En verificación",
      telefono: formTelefono.trim(),
      email: formEmail.trim(),
      tarifa_hora: Number(formTarifa) || 0,
      pila_periodo: bogotaDate().slice(0, 7),
      numero_planilla_pila: formPlanilla.trim(),
      arl_afiliada: formArl.trim(),
      eps_afiliada: formEps.trim(),
      soporte_pago_url: "",
      verificado_por_operaciones: false,
      bloqueado_para_servicio: true,
    };
    onSaveFacilitador?.(nuevo);
    setShowRegisterModal(false);
    setFormNombre("");
    setFormDoc("");
    setFormEspecialidad("");
    setFormLicencia("");
    setFormTelefono("");
    setFormEmail("");
    setFormPlanilla("");
  };
  const [activeSubTab, setActiveSubTab] = useState<"CUENTAS_COBRO" | "PILA_OCR" | "BANDEJA_SURA">("CUENTAS_COBRO");
  const [operacionesFilterState, setOperacionesFilterState] = useState<"TODOS" | "HABILITADOS" | "BLOQUEADOS">("TODOS");
  const [operacionesSearchQuery, setOperacionesSearchQuery] = useState<string>("");

  // Estado para la subida y análisis real con IA de Planillas / Fotos
  const [isAnalyzingFile, setIsAnalyzingFile] = useState<boolean>(false);
  const [analyzedResult, setAnalyzedResult] = useState<AnalyzedPilaDocument | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setIsAnalyzingFile(true);
    setUploadError(null);
    setAnalyzedResult(null);

    try {
      const res = await analyzeDocumentWithAI(file, "PILA");
      if (res.success && res.data) {
        setAnalyzedResult(res.data as AnalyzedPilaDocument);
      } else {
        setUploadError(res.error || "No se pudo interpretar el archivo subido.");
      }
    } catch (err: unknown) {
      setUploadError(err instanceof Error ? err.message : String(err));
    } finally {
      setIsAnalyzingFile(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };

  const filteredFacilitadores = facilitadores.filter((f) => {
    if (operacionesFilterState === "HABILITADOS" && !f.verificado_por_operaciones) return false;
    if (operacionesFilterState === "BLOQUEADOS" && f.verificado_por_operaciones) return false;
    if (operacionesSearchQuery.trim()) {
      const q = operacionesSearchQuery.toLowerCase();
      return (
        (f.nombre_completo || "").toLowerCase().includes(q) ||
        (f.documento_identidad || "").toLowerCase().includes(q) ||
        (f.numero_planilla_pila || "").toLowerCase().includes(q)
      );
    }
    return true;
  });

  const filteredBandeja = bandejaOperaciones.filter((m) => {
    if (!operacionesSearchQuery.trim()) return true;
    const q = operacionesSearchQuery.toLowerCase();
    return (
      (m.consecutivo_cotizacion || "").toLowerCase().includes(q) ||
      (m.empresa_usuaria || "").toLowerCase().includes(q) ||
      (m.destinatario_1a_empresa || "").toLowerCase().includes(q) ||
      (m.aprobacion_email_id || "").toLowerCase().includes(q)
    );
  });

  const filteredPaquetes = paquetesRadicadosSura.filter((p) => {
    if (!operacionesSearchQuery.trim()) return true;
    const q = operacionesSearchQuery.toLowerCase();
    return (
      (p.radicado || "").toLowerCase().includes(q) ||
      (p.consecutivo || "").toLowerCase().includes(q) ||
      (p.empresa || "").toLowerCase().includes(q) ||
      (p.facilitador || "").toLowerCase().includes(q) ||
      (p.planillaPila || "").toLowerCase().includes(q)
    );
  });

  return (
    <main className="module-container">
      {/* SELECTOR DE SUB-PESTAÑAS DE OPERACIONES */}
      <nav className="module-subnav" aria-label="Secciones de Operaciones y Auditoría">
        <button
          type="button"
          className={`module-subnav-btn ${activeSubTab === "CUENTAS_COBRO" ? "active" : ""}`}
          onClick={() => setActiveSubTab("CUENTAS_COBRO")}
        >
          <span>Cuentas de Cobro y Liquidación Facilitadores</span>
        </button>
        <button
          type="button"
          className={`module-subnav-btn ${activeSubTab === "PILA_OCR" ? "active" : ""}`}
          onClick={() => setActiveSubTab("PILA_OCR")}
        >
          <span>Auditoría PILA y Facilitadores</span>
          <span className="module-subnav-badge">{facilitadores.length}</span>
        </button>
        <button
          type="button"
          className={`module-subnav-btn ${activeSubTab === "BANDEJA_SURA" ? "active" : ""}`}
          onClick={() => setActiveSubTab("BANDEJA_SURA")}
        >
          <span>Bandeja Despachos y Paquetes ARL</span>
          <span className="module-subnav-badge">{paquetesRadicadosSura.length}</span>
        </button>
      </nav>

      {/* SUB-PESTAÑA 1: GESTIÓN Y LIQUIDACIÓN DE CUENTAS DE COBRO */}
      {activeSubTab === "CUENTAS_COBRO" && (
        <ModuloCuentasCobroFacilitador
          mode="OPERACIONES"
          facilitadores={facilitadores}
          calendarEvents={calendarEvents}
        />
      )}

      {/* SUB-PESTAÑA 2: AUDITORÍA PILA, OCR Y DIRECTORIO DE FACILITADORES */}
      {activeSubTab === "PILA_OCR" && (
        <>
          {/* 1. AUDITORÍA AUTOMATIZADA CON IA (SUBIDA DE ARCHIVOS REALES: PDF, FOTOS, PLANILLAS) */}
          <div className="work-panel" style={{ marginBottom: 18 }}>
        <div className="panel-header">
          <div>
            <span className="panel-step-badge">
              REVISIÓN DOCUMENTAL · GEMINI
            </span>
            <h2 style={{ fontSize: 17, marginTop: 4 }}>
              Planillas y evidencias de campo
            </h2>
          </div>
          <button
            type="button"
            className="action-btn-primary"
            onClick={() => fileInputRef.current?.click()}
            disabled={isAnalyzingFile}
          >
            {isAnalyzingFile ? "Analizando archivo con IA..." : "Subir Archivo para Auditoría"}
          </button>
          <input
            type="file"
            ref={fileInputRef}
            style={{ display: "none" }}
            accept=".pdf,.png,.jpg,.jpeg,.webp"
            onChange={handleFileUpload}
          />
        </div>

        <div className="panel-body">
          <p className="text-muted" style={{ margin: "0 0 12px 0" }}>
            Sube la planilla de seguridad social (SOI, MiPlanilla, Aportes en Línea) o foto de evidencia de los facilitadores. El motor de visión extrae automáticamente los datos del cotizante, periodo, EPS, ARL y determina si está habilitado legalmente para trabajar en sede.
          </p>

          {isAnalyzingFile && (
            <div style={{ padding: "14px", background: "var(--surface-primary)", borderRadius: "8px", border: "1px dashed var(--sura-blue)", textAlign: "center" }}>
              <div style={{ fontWeight: 700, color: "var(--sura-blue)" }}>Inspeccionando documento con IA Multimodal...</div>
              <small className="text-muted">Verificando número de planilla, clase de riesgo ARL, IBC y vigencia legal.</small>
            </div>
          )}

          {uploadError && (
            <div style={{ padding: "12px", background: "#fef2f2", color: "#991b1b", borderRadius: "8px", border: "1px solid #fecaca", marginTop: "10px" }}>
              <strong>Error en la lectura del archivo:</strong> {uploadError}
            </div>
          )}

          {analyzedResult && (
            <div style={{ marginTop: "12px", padding: "14px", background: "var(--surface-primary)", borderRadius: "8px", border: "1px solid var(--border-subtle)" }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "8px" }}>
                <span className="status-pill" data-tone={analyzedResult.esValidaSST ? "safe" : "danger"}>
                  {analyzedResult.esValidaSST ? "LECTURA DE IA · REQUIERE REVISIÓN" : "REVISAR LOS DATOS DEL SOPORTE"}
                </span>
                <span className="mono-code" style={{ fontSize: "11px" }}>Confianza del análisis: {analyzedResult.confianzaAnalisis}%</span>
              </div>
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))", gap: "10px", fontSize: "12.5px" }}>
                <div><strong>Cotizante:</strong> {analyzedResult.nombreCotizante || "No identificado"}</div>
                <div><strong>Documento / NIT:</strong> {analyzedResult.documentoIdentidad || "N/A"}</div>
                <div><strong>Planilla SOI / Ref:</strong> {analyzedResult.numeroPlanilla || "N/A"}</div>
                <div><strong>Periodo:</strong> {analyzedResult.periodoLiquidado || "No identificado"}</div>
                <div><strong>EPS:</strong> {analyzedResult.epsReportada || "N/A"}</div>
                <div><strong>ARL:</strong> {analyzedResult.arlReportada || "No identificada"} ({analyzedResult.claseRiesgo || "Riesgo no identificado"})</div>
                <div><strong>Días cotizados:</strong> {analyzedResult.diasCotizados ?? "No identificados"}</div>
                <div><strong>Estado de Pago:</strong> <span style={{ fontWeight: 700, color: analyzedResult.estadoPagoDetectado === "PAGADA" ? "#059669" : "#dc2626" }}>{analyzedResult.estadoPagoDetectado}</span></div>
              </div>
              <div style={{ marginTop: "10px", padding: "8px 10px", background: "var(--bg-surface-subtle)", borderRadius: "6px", fontSize: "12px" }}>
                <strong>Dictamen Técnico:</strong> {analyzedResult.observacionesAuditoria}
              </div>
              <div style={{ marginTop: "12px", display: "flex", justifyContent: "flex-end", gap: "8px" }}>
                <button
                  type="button"
                  className="action-btn-primary"
                  onClick={() => {
                    if (analyzedResult.nombreCotizante) setFormNombre(analyzedResult.nombreCotizante);
                    if (analyzedResult.documentoIdentidad) setFormDoc(analyzedResult.documentoIdentidad);
                    if (analyzedResult.numeroPlanilla) setFormPlanilla(analyzedResult.numeroPlanilla);
                    if (analyzedResult.epsReportada) setFormEps(analyzedResult.epsReportada);
                    if (analyzedResult.arlReportada) setFormArl(analyzedResult.arlReportada);
                    setShowRegisterModal(true);
                  }}
                >
                  + Cargar datos extraídos en Registro de Facilitador
                </button>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* 2. TABLA DE FACILITADORES Y BLOQUEO PILA EN BASE DE DATOS */}
      <div className="work-panel" style={{ marginBottom: 18 }}>
        <div className="panel-header">
          <div>
            <span className="panel-step-badge">
              PROCESOS DE APOYO · RESPONSABLE: OPERACIONES
            </span>
            <h2 style={{ fontSize: 17, marginTop: 4 }}>
              Habilitación de facilitadores
            </h2>
          </div>
          <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
            <button
              type="button"
              className="action-btn-outline"
              onClick={() => setShowRegisterModal(true)}
            >
              + Registrar Facilitador
            </button>
            <button
              type="button"
              className="action-btn-primary"
              onClick={onRadicarPaqueteSura}
            >
              Registrar auditoría · {consecutivoActual}
            </button>
          </div>
        </div>

        <div className="panel-body">
          <p className="text-muted">
            Ningún facilitador puede ser asignado ni pisar una empresa usuaria si su Planilla PILA del mes en curso no ha sido validada por Coordinación de Operaciones. La tabla <code>public.validaciones_seguridad_social</code> bloquea a nivel de PostgreSQL cualquier intento de programación sin soporte.
          </p>

          <div className="filter-search-bar">
            <div className="chip-cloud">
              {(["TODOS", "HABILITADOS", "BLOQUEADOS"] as const).map((st) => (
                <button
                  key={st}
                  type="button"
                  className="interactive-chip"
                  data-active={operacionesFilterState === st}
                  onClick={() => setOperacionesFilterState(st)}
                >
                  {st}
                </button>
              ))}
            </div>
            <input
              type="text"
              className="input-clean"
              style={{ maxWidth: 320 }}
              placeholder="Filtrar por nombre, cédula, empresa o consecutivo..."
              value={operacionesSearchQuery}
              onChange={(e) => setOperacionesSearchQuery(e.target.value)}
            />
          </div>

          <div className="table-touch-container">
            <table className="financial-breakdown-table">
              <thead>
                <tr>
                  <th>Facilitador / Consultor</th>
                  <th>Línea Operativa</th>
                  <th>Licencia SST</th>
                  <th>Periodo PILA</th>
                  <th>Planilla / ARL / Soporte Storage</th>
                  <th>Estado Bloqueante</th>
                  <th>Acción de Auditoría</th>
                </tr>
              </thead>
              <tbody>
                {filteredFacilitadores.length === 0 ? (
                  <tr>
                    <td colSpan={7} style={{ textAlign: "center", padding: "28px 14px" }}>
                      <p style={{ margin: "0 0 10px 0", color: "var(--ink-secondary)", fontSize: 13 }}>
                        No hay facilitadores registrados en este filtro.
                      </p>
                      <button
                        type="button"
                        className="action-btn-primary"
                        style={{ fontSize: 12, padding: "6px 14px" }}
                        onClick={() => setShowRegisterModal(true)}
                      >
                        + Registrar Nuevo Facilitador
                      </button>
                    </td>
                  </tr>
                ) : (
                  filteredFacilitadores.map((f) => (
                  <tr key={f.id}>
                    <td>
                      <strong>{f.nombre_completo}</strong>
                      <div className="text-muted" style={{ fontSize: 11 }}>
                        CC {f.documento_identidad} · {f.email}
                      </div>
                    </td>
                    <td>
                      <span className="mono-code">{f.linea_operativa}</span>
                    </td>
                    <td className="mono-code">{f.licencia_sst_numero}</td>
                    <td className="mono-code">{f.pila_periodo}</td>
                    <td>
                      <div>
                        <strong>{f.numero_planilla_pila}</strong>
                      </div>
                      <small className="text-muted">
                        {f.arl_afiliada} · {(f.soporte_pago_url || "").slice(0, 38)}
                      </small>
                    </td>
                    <td>
                      <span
                        className="status-pill"
                        data-tone={f.verificado_por_operaciones ? "safe" : "danger"}
                      >
                        {f.verificado_por_operaciones ? "HABILITADO PARA SERVICIO" : "BLOQUEADO EN BD"}
                      </span>
                    </td>
                    <td>
                      <button
                        type="button"
                        className="action-btn-outline"
                        onClick={() => onTogglePilaVerification(f.id)}
                      >
                        {f.verificado_por_operaciones
                          ? "Revocar / Bloquear PILA"
                          : "Verificar Planilla PILA y Desbloquear"}
                      </button>
                    </td>
                  </tr>
                )))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
      </>
      )}

      {/* MODAL REGISTRAR FACILITADOR */}
      {showRegisterModal && (
        <div className="modal-backdrop-clean" onClick={() => setShowRegisterModal(false)}>
          <div
            className="modal-surface-clean"
            style={{ maxWidth: 560 }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="panel-header">
              <div>
                <span className="panel-step-badge">DIRECTORIO DE CONSULTORES SST</span>
                <h3 style={{ margin: "4px 0 0 0", fontSize: 16 }}>Registrar Nuevo Facilitador SST</h3>
              </div>
              <button type="button" className="action-btn-outline" onClick={() => setShowRegisterModal(false)}>Cerrar</button>
            </div>
            <form className="panel-body" onSubmit={handleCrearFacilitador} style={{ display: "flex", flexDirection: "column", gap: 12 }}>
              <div className="grid-two-columns">
                <div className="field-group">
                  <label className="field-label">Nombre Completo *</label>
                  <input
                    required
                    type="text"
                    className="input-clean"
                    value={formNombre}
                    onChange={(e) => setFormNombre(e.target.value)}
                    placeholder="Ej. Ing. Laura Gómez"
                  />
                </div>
                <div className="field-group">
                  <label className="field-label">Cédula / Documento *</label>
                  <input
                    required
                    type="text"
                    className="input-clean"
                    value={formDoc}
                    onChange={(e) => setFormDoc(e.target.value)}
                    placeholder="Ej. 1.047.882.331"
                  />
                </div>
              </div>

              <div className="grid-two-columns">
                <div className="field-group">
                  <label className="field-label">Línea Operativa</label>
                  <select
                    className="input-clean"
                    value={formLinea}
                    onChange={(e) => setFormLinea(e.target.value as TipoLineaMisional)}
                  >
                    <option value="LUDICA_VIVENCIAL">Línea A · Lúdica y Vivencial</option>
                    <option value="TECNICA_HIGIENE">Línea B · Técnica y Consultoría</option>
                  </select>
                </div>
                <div className="field-group">
                  <label className="field-label">Especialidad</label>
                  <input
                    type="text"
                    className="input-clean"
                    value={formEspecialidad}
                    onChange={(e) => setFormEspecialidad(e.target.value)}
                    placeholder="Ej. Higiene Industrial / Ergonomía"
                  />
                </div>
              </div>

              <div className="grid-two-columns">
                <div className="field-group">
                  <label className="field-label">Licencia SST</label>
                  <input
                    type="text"
                    className="input-clean"
                    value={formLicencia}
                    onChange={(e) => setFormLicencia(e.target.value)}
                    placeholder="Ej. SST-BOL-2025-1049"
                  />
                </div>
                <div className="field-group">
                  <label className="field-label">Tarifa / Hora (COP)</label>
                  <input
                    type="number"
                    className="input-clean"
                    value={formTarifa}
                    onChange={(e) => setFormTarifa(e.target.value)}
                    placeholder="65000"
                  />
                </div>
              </div>

              <div className="grid-two-columns">
                <div className="field-group">
                  <label className="field-label">Teléfono Móvil</label>
                  <input
                    type="tel"
                    className="input-clean"
                    value={formTelefono}
                    onChange={(e) => setFormTelefono(e.target.value)}
                    placeholder="+57 300 000 0000"
                  />
                </div>
                <div className="field-group">
                  <label className="field-label">Correo Electrónico</label>
                  <input
                    type="email"
                    className="input-clean"
                    value={formEmail}
                    onChange={(e) => setFormEmail(e.target.value)}
                    placeholder="correo@ejemplo.com"
                  />
                </div>
              </div>

              <div className="grid-two-columns">
                <div className="field-group">
                  <label className="field-label">EPS Afiliada</label>
                  <input
                    type="text"
                    className="input-clean"
                    value={formEps}
                    onChange={(e) => setFormEps(e.target.value)}
                    placeholder="EPS Sura / Sanitas"
                  />
                </div>
                <div className="field-group">
                  <label className="field-label">ARL Afiliada</label>
                  <input
                    type="text"
                    className="input-clean"
                    value={formArl}
                    onChange={(e) => setFormArl(e.target.value)}
                    placeholder="ARL SURA"
                  />
                </div>
              </div>

              <div className="field-group">
                <label className="field-label">Planilla PILA Inicial (Opcional, habilita servicio si se ingresa)</label>
                <input
                  type="text"
                  className="input-clean"
                  value={formPlanilla}
                  onChange={(e) => setFormPlanilla(e.target.value)}
                  placeholder="Ej. 98401928"
                />
              </div>

              <div style={{ display: "flex", justifyContent: "flex-end", gap: 8, marginTop: 12 }}>
                <button type="button" className="action-btn-outline" onClick={() => setShowRegisterModal(false)}>
                  Cancelar
                </button>
                <button type="submit" className="action-btn-primary">
                  Guardar y Habilitar Facilitador
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* SUB-PESTAÑA 3: BANDEJA DE DESPACHOS Y PAQUETES RADICADOS SURA */}
      {activeSubTab === "BANDEJA_SURA" && (
        <>
      {/* BANDEJA CENTRALIZADA DE CORREOS Y DESPACHOS DUALES DE OPERACIONES */}
      <div className="work-panel" style={{ marginBottom: 18 }}>
        <div className="panel-header">
          <div>
            <span className="panel-step-badge">
              COMUNICACIONES Y APROBACIONES
            </span>
            <h2 style={{ fontSize: 16, marginTop: 4 }}>
              Bandeja de operaciones
            </h2>
          </div>
        </div>
        <div className="panel-body">
          <div className="table-touch-container">
            <table className="financial-breakdown-table">
              <thead>
                <tr>
                  <th>Consecutivo / Canal</th>
                  <th>Empresa Usuaria</th>
                  <th>Destinatario 1A (Cero Precios)</th>
                  <th>Destinatario 1B (Gestor ARL)</th>
                  <th>ID Aprobación Cliente</th>
                  <th>Fecha Despacho</th>
                </tr>
              </thead>
              <tbody>
                {filteredBandeja.length === 0 ? (
                  <tr>
                    <td colSpan={6} style={{ textAlign: "center", padding: "24px 14px", color: "var(--ink-secondary)" }}>
                      No hay despachos ni aprobaciones registradas en la bandeja de operaciones.
                    </td>
                  </tr>
                ) : (
                  filteredBandeja.map((m) => (
                    <tr key={m.id}>
                      <td className="mono-code">
                        <strong>{m.consecutivo_cotizacion}</strong>
                        <div>{m.canal}</div>
                      </td>
                      <td>{m.empresa_usuaria}</td>
                      <td className="mono-code">{m.destinatario_1a_empresa}</td>
                      <td className="mono-code">
                        {m.destinatario_1b_gestor_sura ?? "N/A (Directo 19%)"}
                      </td>
                      <td>
                        <span className="status-pill" data-tone="safe">
                          {m.aprobacion_email_id}
                        </span>
                      </td>
                      <td className="mono-code">{m.fecha_despacho}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      <div className="work-panel">
        <div className="panel-header">
          <div>
            <span className="panel-step-badge">
              TRAZABILIDAD DOCUMENTAL
            </span>
            <h2 style={{ fontSize: 16, marginTop: 4 }}>
              Paquetes de auditoría
            </h2>
          </div>
        </div>
        <div className="panel-body">
          <div className="table-touch-container">
            <table className="financial-breakdown-table">
              <thead>
                <tr>
                  <th>Referencia interna</th>
                  <th>Cotización</th>
                  <th>Empresa Usuaria</th>
                  <th>Facilitador Asignado</th>
                  <th>Planilla PILA</th>
                  <th>Estado del Paquete</th>
                  <th>Fecha de registro</th>
                </tr>
              </thead>
              <tbody>
                {filteredPaquetes.length === 0 ? (
                  <tr>
                    <td colSpan={7} style={{ textAlign: "center", padding: "24px 14px", color: "var(--ink-secondary)" }}>
                      No hay paquetes de auditoría radicados todavía.
                    </td>
                  </tr>
                ) : (
                  filteredPaquetes.map((p, idx) => (
                    <tr key={p.id || `${p.consecutivo}-${p.radicado}-${idx}`}>
                      <td className="mono-code">
                        <strong>{p.radicado}</strong>
                      </td>
                      <td className="mono-code">{p.consecutivo}</td>
                      <td>{p.empresa}</td>
                      <td>{p.facilitador}</td>
                      <td className="mono-code">{p.planillaPila}</td>
                      <td>
                        <span className="status-pill" data-tone="safe">
                          {p.estado}
                        </span>
                      </td>
                      <td className="mono-code">{p.fechaRadicacion || p.fecha}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
      </>
      )}
    </main>
  );
};
