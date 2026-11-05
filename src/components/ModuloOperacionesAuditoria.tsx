// ========================================================================================
// MÓDULO 5: ADMINISTRACIÓN, BLOQUEO PILA, OCR MULTIMODAL Y AUDITORÍA SURA (OPERACIONES)
// ========================================================================================

import React, { useState, useRef } from "react";
import { FacilitadorConPila } from "../types/enterprise";
import {
  BandejaCorreoOperacionesRecord,
  PaqueteAuditoriaSuraRecord,
} from "../services/supabaseRepository";
import {
  analyzeDocumentWithAI,
  AnalyzedPilaDocument,
} from "../services/documentVisionService";
import { LudicaCalendarEvent } from "../services/ludicaCalendarService";
import { ModuloCuentasCobroFacilitador } from "./ModuloCuentasCobroFacilitador";

interface ModuloOperacionesAuditoriaProps {
  consecutivoActual: string;
  facilitadores: FacilitadorConPila[];
  bandejaOperaciones: BandejaCorreoOperacionesRecord[];
  paquetesRadicadosSura: PaqueteAuditoriaSuraRecord[];
  calendarEvents?: LudicaCalendarEvent[];
  onRadicarPaqueteSura: () => void;
  onTogglePilaVerification: (id: string) => void;
}

export const ModuloOperacionesAuditoria: React.FC<ModuloOperacionesAuditoriaProps> = ({
  consecutivoActual,
  facilitadores,
  bandejaOperaciones,
  paquetesRadicadosSura,
  calendarEvents = [],
  onRadicarPaqueteSura,
  onTogglePilaVerification,
}) => {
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
        f.nombre_completo.toLowerCase().includes(q) ||
        f.documento_identidad.toLowerCase().includes(q) ||
        f.numero_planilla_pila.toLowerCase().includes(q)
      );
    }
    return true;
  });

  const filteredBandeja = bandejaOperaciones.filter((m) => {
    if (!operacionesSearchQuery.trim()) return true;
    const q = operacionesSearchQuery.toLowerCase();
    return (
      m.consecutivo_cotizacion.toLowerCase().includes(q) ||
      m.empresa_usuaria.toLowerCase().includes(q) ||
      m.destinatario_1a_empresa.toLowerCase().includes(q) ||
      m.aprobacion_email_id.toLowerCase().includes(q)
    );
  });

  const filteredPaquetes = paquetesRadicadosSura.filter((p) => {
    if (!operacionesSearchQuery.trim()) return true;
    const q = operacionesSearchQuery.toLowerCase();
    return (
      p.radicado.toLowerCase().includes(q) ||
      p.consecutivo.toLowerCase().includes(q) ||
      p.empresa.toLowerCase().includes(q) ||
      p.facilitador.toLowerCase().includes(q) ||
      p.planillaPila.toLowerCase().includes(q)
    );
  });

  return (
    <main className="module-container">
      {/* SELECTOR DE SUB-PESTAÑAS DE OPERACIONES */}
      <div style={{ display: "flex", gap: 8, marginBottom: 18, borderBottom: "1px solid var(--border-subtle)", paddingBottom: 10, flexWrap: "wrap" }}>
        <button
          type="button"
          className={`canal-card-btn ${activeSubTab === "CUENTAS_COBRO" ? "active" : ""}`}
          data-selected={activeSubTab === "CUENTAS_COBRO"}
          onClick={() => setActiveSubTab("CUENTAS_COBRO")}
          style={{ padding: "8px 14px", fontWeight: 700, fontSize: 12.5 }}
        >
          💰 Cuentas de Cobro &amp; Liquidación Facilitadores
        </button>
        <button
          type="button"
          className={`canal-card-btn ${activeSubTab === "PILA_OCR" ? "active" : ""}`}
          data-selected={activeSubTab === "PILA_OCR"}
          onClick={() => setActiveSubTab("PILA_OCR")}
          style={{ padding: "8px 14px", fontWeight: 700, fontSize: 12.5 }}
        >
          🛡️ Auditoría PILA &amp; Facilitadores
        </button>
        <button
          type="button"
          className={`canal-card-btn ${activeSubTab === "BANDEJA_SURA" ? "active" : ""}`}
          data-selected={activeSubTab === "BANDEJA_SURA"}
          onClick={() => setActiveSubTab("BANDEJA_SURA")}
          style={{ padding: "8px 14px", fontWeight: 700, fontSize: 12.5 }}
        >
          📨 Bandeja Despachos &amp; Paquetes SURA
        </button>
      </div>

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
          <div className="work-panel" style={{ marginBottom: 18, border: "1px solid var(--sura-blue-light)" }}>
        <div className="panel-header" style={{ background: "var(--bg-surface-subtle)" }}>
          <div>
            <span className="panel-step-badge" style={{ background: "var(--sura-blue)", color: "#fff" }}>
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
          <button
            type="button"
            className="action-btn-primary"
            onClick={onRadicarPaqueteSura}
          >
            Registrar auditoría · {consecutivoActual}
          </button>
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
                {filteredFacilitadores.map((f) => (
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
                        {f.arl_afiliada} · {f.soporte_pago_url.slice(0, 38)}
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
                ))}
              </tbody>
            </table>
          </div>
          <div className="table-scroll-hint">
            <span>↔ Desliza horizontalmente para auditar y gestionar facilitadores</span>
          </div>
        </div>
      </div>
      </>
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
                  <th>Destinatario 1B (Gestor SURA)</th>
                  <th>ID Aprobación Cliente</th>
                  <th>Fecha Despacho</th>
                </tr>
              </thead>
              <tbody>
                {filteredBandeja.map((m) => (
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
                ))}
              </tbody>
            </table>
          </div>
          <div className="table-scroll-hint">
            <span>↔ Desliza horizontalmente para consultar envíos y aprobaciones</span>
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
                {filteredPaquetes.map((p) => (
                  <tr key={p.id || p.consecutivo}>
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
                ))}
              </tbody>
            </table>
          </div>
          <div className="table-scroll-hint">
            <span>↔ Desliza horizontalmente para consultar paquetes de auditoría</span>
          </div>
        </div>
      </div>
      </>
      )}
    </main>
  );
};
