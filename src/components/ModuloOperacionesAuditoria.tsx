import { SavedInput } from "./SavedOptions";
import {openOrderReception} from "./OrderReception";
import {resolveStoredFileUrl} from "../services/fileUploadService";
import {getRuntimeConfig} from "../lib/supabase";
import {parseStorageReference} from "../../supabase/functions/_shared/storageReferences.ts";
import type { HomeSectionRequest } from "./WebHomeQueue";
// ========================================================================================
// MÓDULO 5: ADMINISTRACIÓN, BLOQUEO PILA, OCR MULTIMODAL Y AUDITORÍA SURA (OPERACIONES)
// ========================================================================================

import React, { useEffect, useMemo, useState, useRef } from "react";
import { CuentaCobroFacilitador, FacilitadorConPila } from "../types/enterprise";
import { CuentasCobroService } from "../services/cuentasCobroService";
import {
  type FacilitatorScorecard,
  FacilitatorScoreService,
  type FacilitatorScoreLogEntry,
} from "../services/facilitatorScoreService";
import {
  BandejaCorreoOperacionesRecord,
  PaqueteAuditoriaSuraRecord,
  SupabaseEnterpriseRepository,
} from "../services/supabaseRepository";
import { errorMessage } from "../lib/errors";
import {
  analyzeDocumentWithAI,
  AnalyzedPilaDocument,
} from "../services/documentVisionService";
import { bogotaDate, LudicaCalendarEvent } from "../services/ludicaCalendarService";
const ModuloCuentasCobroFacilitador = React.lazy(() => import("./ModuloCuentasCobroFacilitador").then(module => ({ default: module.ModuloCuentasCobroFacilitador })));

interface ModuloOperacionesAuditoriaProps {
  homeSection?: HomeSectionRequest;
  consecutivoActual: string;
  facilitadores: FacilitadorConPila[];
  bandejaOperaciones: BandejaCorreoOperacionesRecord[];
  paquetesRadicadosSura: PaqueteAuditoriaSuraRecord[];
  calendarEvents?: LudicaCalendarEvent[];
  onOpenTechnical?: (workspaceId: string, assignmentId: string, executionId?: string) => void;
  onRadicarPaqueteSura: () => void;
  onTogglePilaVerification: (id: string) => void | Promise<void>;
  onSaveFacilitador?: (facilitador: FacilitadorConPila) => void | Promise<void>;
  onInspectFacilitator?: (facilitador: FacilitadorConPila) => void;
}

export const ModuloOperacionesAuditoria: React.FC<ModuloOperacionesAuditoriaProps> = ({
  homeSection,
  consecutivoActual,
  facilitadores,
  bandejaOperaciones,
  paquetesRadicadosSura,
  calendarEvents = [],
  onOpenTechnical,
  onRadicarPaqueteSura,
  onTogglePilaVerification,
  onSaveFacilitador,
  onInspectFacilitator,
}) => {
  const [showRegisterModal, setShowRegisterModal] = useState<boolean>(false);
  const [formNombre, setFormNombre] = useState<string>("");
  const [formDoc, setFormDoc] = useState<string>("");
  const [formEspecialidad, setFormEspecialidad] = useState<string>("");
  const [formLicencia, setFormLicencia] = useState<string>("");
  const [formTelefono, setFormTelefono] = useState<string>("");
  const [formEmail, setFormEmail] = useState<string>("");
  const [formTarifa, setFormTarifa] = useState<string>("");
  const [formEps, setFormEps] = useState<string>("");
  const [formArl, setFormArl] = useState<string>("");
  const [formPlanilla, setFormPlanilla] = useState<string>("");

  const [creating, setCreating] = useState(false);
  const [registrationError, setRegistrationError] = useState("");
  const [base, setBase] = useState("");
  const [line, setLine] = useState<FacilitadorConPila["linea_operativa"]>("MIXTA");
  const handleCrearFacilitador = async (e: React.FormEvent) => {
    e.preventDefault();
    if (creating || !onSaveFacilitador) return;
    setRegistrationError("");
    if (!formNombre.trim() || !formEspecialidad.trim() || !base.trim()) {
      setRegistrationError("Completa el nombre, la especialidad y el municipio.");
      return;
    }
    const nuevo: FacilitadorConPila = {
      id: typeof crypto !== "undefined" && typeof crypto.randomUUID === "function" ? crypto.randomUUID() : "fac-" + Date.now().toString(36),
      nombre_completo: formNombre.trim(),
      documento_identidad: formDoc.trim(),
      linea_operativa: line,
      municipio_base: base.trim(),
      especialidad: formEspecialidad.trim(),
      licencia_sst_numero: formLicencia.trim(),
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
    setCreating(true);
    try {
      await onSaveFacilitador(nuevo);
    } catch (error) {
      setRegistrationError(error instanceof Error ? error.message : "No se pudo crear la ficha.");
      return;
    } finally { setCreating(false); }
    setFormEps(""); setFormArl(""); setFormTarifa(""); setBase(""); setLine("MIXTA");
    setActiveSubTab("PILA_OCR");
    setShowRegisterModal(false);
    setFormNombre("");
    setFormDoc("");
    setFormEspecialidad("");
    setFormLicencia("");
    setFormTelefono("");
    setFormEmail("");
    setFormPlanilla("");
  };
  const [activeSubTab, setActiveSubTab] = useState<"CUENTAS_COBRO" | "PILA_OCR" | "DESEMPENO" | "BANDEJA_SURA">(homeSection?.section === "PILA_OCR" ? "PILA_OCR" : "CUENTAS_COBRO");
  const [cuentasResumen, setCuentasResumen] = useState<CuentaCobroFacilitador[]>([]);
  const [scoreLogsAll, setScoreLogsAll] = useState<FacilitatorScoreLogEntry[]>([]);
  const [scores, setScores] = useState<FacilitatorScorecard[]>([]);
  useEffect(() => {
    if (activeSubTab !== "PILA_OCR" && activeSubTab !== "DESEMPENO") return;
    let alive = true;
    void CuentasCobroService.getCuentasCobro()
      .then((rows) => { if (alive) setCuentasResumen(rows); })
      .catch(() => {});
    const refreshScores = () => {
      void FacilitatorScoreService.getAllScoreHistory()
        .then((rows) => { if (alive) setScoreLogsAll(rows); })
        .catch(() => {});
      void FacilitatorScoreService.getScores()
        .then((rows) => { if (alive) setScores(rows); })
        .catch(() => { if (alive) setScores([]); });
    };
    refreshScores();
    window.addEventListener("siggy_facilitator_scores_updated", refreshScores);
    return () => { alive = false; window.removeEventListener("siggy_facilitator_scores_updated", refreshScores); };
  }, [activeSubTab]);

  const facilitatorLoadMap = useMemo(() => {
    const todayStr = bogotaDate();
    const map = new Map<string, { upcoming: number; pendingBills: number }>();
    for (const f of facilitadores) {
      const nameLower = (f.nombre_completo || "").trim().toLowerCase();
      const upcoming = calendarEvents.filter((ev) => {
        if (ev.status === "cancelled") return false;
        const evDate = ev.start_time ? bogotaDate(new Date(ev.start_time)) : "";
        if (evDate && evDate < todayStr) return false;
        return (
          ev.assigned_worker_id === f.id ||
          (nameLower && (ev.assigned_worker_name || "").trim().toLowerCase() === nameLower)
        );
      }).length;
      const pendingBills = cuentasResumen.filter(
        (c) =>
          (c.facilitador_id === f.id ||
            (nameLower && (c.facilitador_nombre || "").trim().toLowerCase() === nameLower)) &&
          (c.estado === "RADICADA" || c.estado === "EN_REVISION"),
      ).length;
      map.set(f.id, { upcoming, pendingBills });
    }
    return map;
  }, [facilitadores, calendarEvents, cuentasResumen]);
  const [operacionesFilterState, setOperacionesFilterState] = useState<"TODOS" | "HABILITADOS" | "BLOQUEADOS" | "POR REVISAR">("TODOS");
  const [operacionesSearchQuery, setOperacionesSearchQuery] = useState<string>("");
  const [pilaModalFacilitator, setPilaModalFacilitator] = useState<FacilitadorConPila | null>(null);
  const [pilaModalPlanilla, setPilaModalPlanilla] = useState<string>("");
  const [pilaModalArl, setPilaModalArl] = useState<string>("");
  const [pilaModalFile, setPilaModalFile] = useState<File | null>(null);
  const [pilaModalSaving, setPilaModalSaving] = useState<boolean>(false);
  const [pilaModalError, setPilaModalError] = useState<string>("");
  const [pilaTableNotice, setPilaTableNotice] = useState<{ tone: "safe" | "warning" | "danger"; text: string } | null>(null);

  const currentPeriod = bogotaDate().slice(0, 7);
  const hasCurrentPeriodPila = (f: FacilitadorConPila) =>
    Boolean(
      f.numero_planilla_pila &&
      !f.numero_planilla_pila.startsWith("PENDIENTE") &&
      f.soporte_pago_url && !f.soporte_pago_url.startsWith("bloqueo-manual:") &&
      !f.soporte_pago_url.includes("/_siggy/files/") &&
      f.pila_periodo === currentPeriod
    );

  const ready=(f:FacilitadorConPila)=>hasCurrentPeriodPila(f)&&f.verificado_por_operaciones&&!f.bloqueado_para_servicio;
  const review=(f:FacilitadorConPila)=>hasCurrentPeriodPila(f)&&!ready(f);
  async function openSupport(f:FacilitadorConPila){
    const tab=window.open("about:blank","_blank");
    if(tab)tab.opener=null;
    try{
      if(!tab)throw Error("Permite abrir una ventana para revisar el soporte.");
      const cfg=getRuntimeConfig().supabaseUrl;
      if(!cfg||parseStorageReference(f.soporte_pago_url,cfg).bucket!=="auditoria-operaciones")
        throw Error("El soporte no pertenece al archivo de Operaciones.");
      const url=await resolveStoredFileUrl(f.soporte_pago_url);
      if(new URL(url).origin!==new URL(cfg).origin)throw Error("No se pudo confirmar el acceso al soporte.");
      tab.location.replace(url);
    }catch(error){
      tab?.close();
      setPilaTableNotice({tone:"danger",text:errorMessage(error,"Actualiza el soporte antes de revisarlo.")});
    }
  }

  const handleFacilitatorPilaAction = async (f: FacilitadorConPila) => {
    setPilaTableNotice(null);
    if (f.verificado_por_operaciones || hasCurrentPeriodPila(f)) {
      if(!window.confirm(f.verificado_por_operaciones
        ? "¿Bloquear la habilitación de "+f.nombre_completo+" del período "+f.pila_periodo+"?"
        : "¿Confirmas que revisaste el comprobante de "+f.nombre_completo+" para "+currentPeriod+" y autorizas su habilitación?"))return;
      await onTogglePilaVerification(f.id);
      return;
    }
    setPilaModalFacilitator(f);
    setPilaModalPlanilla(
      f.numero_planilla_pila && !f.numero_planilla_pila.startsWith("PENDIENTE")
        ? f.numero_planilla_pila
        : ""
    );
    setPilaModalArl(f.arl_afiliada || "");
    setPilaModalFile(null);
    setPilaModalError("");
  };

  const handleVerifyAndEnableWithSupport = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pilaModalFacilitator || pilaModalSaving) return;
    const planilla = pilaModalPlanilla.trim();
    if (planilla.length < 4) {
      setPilaModalError("Ingresa un número de planilla válido (mínimo 4 caracteres).");
      return;
    }
    if (!pilaModalFile) {
      setPilaModalError("Adjunta el PDF o imagen del soporte de pago de seguridad social del mes actual.");
      return;
    }
    setPilaModalSaving(true);
    setPilaModalError("");
    try {
      const upload = await SupabaseEnterpriseRepository.uploadFileToSupabaseBucket(
        "auditoria-operaciones",
        `${currentPeriod}/${pilaModalFacilitator.id}_${crypto.randomUUID()}_${pilaModalFile.name}`,
        pilaModalFile
      );
      if (!upload.uploadedToCloud) {
        throw new Error("No se pudo subir el soporte de seguridad social al servidor. Verifica tu conexión o permisos.");
      }
      const updatedFacilitator: FacilitadorConPila = {
        ...pilaModalFacilitator,
        pila_periodo: currentPeriod,
        numero_planilla_pila: planilla,
        arl_afiliada: pilaModalArl.trim() || pilaModalFacilitator.arl_afiliada,
        soporte_pago_url: upload.url,
        verificado_por_operaciones: true,
        bloqueado_para_servicio: false,
      };
      await onSaveFacilitador?.(updatedFacilitator);
      setPilaTableNotice({
        tone: "safe",
        text: `${pilaModalFacilitator.nombre_completo} quedó habilitado para el período ${currentPeriod}.`,
      });
      setPilaModalFacilitator(null);
    } catch (error) {
      setPilaModalError(errorMessage(error, "No se pudo verificar y habilitar la planilla de seguridad social."));
    } finally {
      setPilaModalSaving(false);
    }
  };

  // Estado para la subida y análisis real con IA de Planillas / Fotos
  const [isAnalyzingFile, setIsAnalyzingFile] = useState<boolean>(false);
  const [analyzedResult, setAnalyzedResult] = useState<AnalyzedPilaDocument | null>(null);
  const [analyzedFile, setAnalyzedFile] = useState<File | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setIsAnalyzingFile(true);
    setUploadError(null);
    setAnalyzedResult(null);

    try {
      setAnalyzedFile(file);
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
    if (operacionesFilterState === "POR REVISAR" && !review(f)) return false;
    if (operacionesFilterState === "HABILITADOS" && !ready(f)) return false;
    if (operacionesFilterState === "BLOQUEADOS" && ready(f)) return false;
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
      <button type="button" className="action-btn-primary" onClick={openOrderReception}>Abrir recepción de órdenes</button>
      <nav className="module-subnav" aria-label="Secciones de Operaciones y Auditoría">
        {onSaveFacilitador && <button type="button" className="action-btn-primary" onClick={() => setShowRegisterModal(true)}>+ Facilitador</button>}
        <button
          type="button"
          className="module-subnav-btn" aria-pressed={activeSubTab === "CUENTAS_COBRO"}
          onClick={() => setActiveSubTab("CUENTAS_COBRO")}
        >
          <span>Cuentas de Cobro y Liquidación Facilitadores</span>
        </button>
        <button
          type="button"
          className="module-subnav-btn" aria-pressed={activeSubTab === "PILA_OCR"}
          onClick={() => setActiveSubTab("PILA_OCR")}
        >
          <span>Seguridad social y facilitadores</span>
          <span className="module-subnav-badge">{facilitadores.length}</span>
        </button>
        <button
          type="button"
          className="module-subnav-btn" aria-pressed={activeSubTab === "DESEMPENO"}
          onClick={() => setActiveSubTab("DESEMPENO")}
        >
          <span>Desempeño, Puntuación y Quejas</span>
        </button>
        <button
          type="button"
          className="module-subnav-btn" aria-pressed={activeSubTab === "BANDEJA_SURA"}
          onClick={() => setActiveSubTab("BANDEJA_SURA")}
        >
          <span>Bandeja Despachos y Paquetes ARL</span>
          <span className="module-subnav-badge">{paquetesRadicadosSura.length}</span>
        </button>
      </nav>

      {/* SUB-PESTAÑA 1: GESTIÓN Y LIQUIDACIÓN DE CUENTAS DE COBRO */}
      {activeSubTab === "CUENTAS_COBRO" && (
        <React.Suspense fallback={<p role="status">Cargando cuentas de cobro…</p>}>
          <ModuloCuentasCobroFacilitador
          mode="OPERACIONES"
          focusBill={homeSection}
          facilitadores={facilitadores}
          calendarEvents={calendarEvents}
          onOpenTechnical={onOpenTechnical}
        />
        </React.Suspense>
      )}

      {/* SUB-PESTAÑA 2B: DESEMPEÑO, PUNTUACIÓN Y QUEJAS DE FACILITADORES */}
      {activeSubTab === "DESEMPENO" && (() => {
        const ranked = facilitadores
          .flatMap((f) => {
            const logs = scoreLogsAll.filter((l) => l.facilitador_id === f.id);
            const card = scores.find(row => row.facilitatorId === f.id);
            if (!card) return [];
            const merits = logs.filter((l) => l.puntos > 0).length;
            const negatives = logs.filter((l) => l.puntos < 0).length;
            const complaints = logs.filter(
              (l) => l.puntos < 0 && (l.categoria === "SATISFACCION_CLIENTE" || l.tipo === "NO_CONFORMIDAD"),
            ).length;
            return [{ person: f, card, merits, negatives, complaints, logsCount: logs.length }];
          })
          .sort((a, b) => b.card.score - a.card.score);
        const avgScore = ranked.length
          ? Math.round(ranked.reduce((s, r) => s + r.card.score, 0) / ranked.length)
          : 0;
        const destacados = ranked.filter((r) => r.card.score >= 90).length;
        const observacion = ranked.filter((r) => r.card.score < 60).length;
        const totalQuejas = ranked.reduce((s, r) => s + r.complaints, 0);

        return (
          <section className="work-panel">
            <div className="panel-header">
              <div>
                <span className="panel-step-badge">EVALUACIÓN Y CRECIMIENTO DEL EQUIPO</span>
                <h2 style={{ marginTop: 4 }}>
                  Desempeño, puntuación e historial de facilitadores
                </h2>
              </div>
            </div>
            <div className="panel-body" style={{ display: "grid", gap: 16 }}>
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(160px, 1fr))", gap: 10 }}>
                <div style={{ padding: "12px 14px", borderRadius: 10, border: "1px solid var(--border-hairline)", background: "var(--bg-surface-subtle)" }}>
                  <div style={{ fontSize: 10.5, fontWeight: 700, textTransform: "uppercase", color: "var(--ink-secondary)" }}>Promedio del equipo</div>
                  <strong style={{ fontSize: 22 }}>{avgScore}/100</strong>
                </div>
                <div style={{ padding: "12px 14px", borderRadius: 10, border: "1px solid rgba(4, 120, 87, 0.25)", background: "rgba(4, 120, 87, 0.06)" }}>
                  <div style={{ fontSize: 10.5, fontWeight: 700, textTransform: "uppercase", color: "#047857" }}>Destacados (90+)</div>
                  <strong style={{ fontSize: 22, color: "#047857" }}>{destacados}</strong>
                </div>
                <div style={{ padding: "12px 14px", borderRadius: 10, border: "1px solid rgba(220, 38, 38, 0.25)", background: "rgba(220, 38, 38, 0.06)" }}>
                  <div style={{ fontSize: 10.5, fontWeight: 700, textTransform: "uppercase", color: "#b91c1c" }}>En observación (&lt;60)</div>
                  <strong style={{ fontSize: 22, color: "#b91c1c" }}>{observacion}</strong>
                </div>
                <div style={{ padding: "12px 14px", borderRadius: 10, border: "1px solid rgba(217, 119, 6, 0.28)", background: "rgba(245, 158, 11, 0.08)" }}>
                  <div style={{ fontSize: 10.5, fontWeight: 700, textTransform: "uppercase", color: "#b45309" }}>Quejas / hallazgos</div>
                  <strong style={{ fontSize: 22, color: "#b45309" }}>{totalQuejas}</strong>
                </div>
              </div>

              <div className="table-touch-container">
                <table className="financial-breakdown-table">
                  <thead>
                    <tr>
                      <th>Facilitador / Consultor</th>
                      <th>Puntuación</th>
                      <th>Nivel</th>
                      <th>Méritos (+)</th>
                      <th>Hallazgos / Quejas (-)</th>
                      <th>Acción</th>
                    </tr>
                  </thead>
                  <tbody>
                    {ranked.length === 0 ? (
                      <tr>
                        <td colSpan={6} style={{ textAlign: "center", padding: "24px 14px" }}>
                          No hay puntuaciones confirmadas para mostrar.
                        </td>
                      </tr>
                    ) : (
                      ranked.map(({ person, card, merits, negatives, complaints }) => (
                        <tr key={person.id}>
                          <td>
                            <strong>{person.nombre_completo}</strong>
                            <div className="text-muted" style={{ fontSize: 11 }}>
                              {person.especialidad || "Sin especialidad"}{person.documento_identidad && " · "+person.documento_identidad}
                            </div>
                          </td>
                          <td style={{ minWidth: 150 }}>
                            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                              <strong style={{ fontSize: 15, color: card.levelColor, fontVariantNumeric: "tabular-nums" }}>
                                {card.score}/100
                              </strong>
                              <div style={{ flex: 1, height: 6, borderRadius: 999, background: "var(--bg-surface-subtle)", overflow: "hidden" }}>
                                <div style={{ width: `${card.score}%`, height: "100%", background: card.levelColor }} />
                              </div>
                            </div>
                          </td>
                          <td>
                            <span
                              style={{
                                fontSize: 11,
                                fontWeight: 700,
                                padding: "2px 8px",
                                borderRadius: 999,
                                background: `${card.levelColor}18`,
                                color: card.levelColor,
                                whiteSpace: "nowrap",
                              }}
                            >
                              {card.levelLabel}
                            </span>
                          </td>
                          <td style={{ color: "#0f766e", fontWeight: 700 }}>+{merits}</td>
                          <td style={{ color: negatives > 0 ? "#b91c1c" : "var(--ink-secondary)", fontWeight: negatives > 0 ? 700 : 500 }}>
                            {negatives > 0 ? `-${negatives}${complaints > 0 ? ` (${complaints} queja${complaints === 1 ? "" : "s"})` : ""}` : "0"}
                          </td>
                          <td>
                            {onInspectFacilitator && (
                              <button
                                type="button"
                                className="action-btn-outline"
                                style={{ whiteSpace: "nowrap" }}
                                onClick={() => onInspectFacilitator(person)}
                              >
                                Evaluar / Historial →
                              </button>
                            )}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </section>
        );
      })()}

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
            <h2 style={{ marginTop: 4 }}>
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
              <div style={{ marginTop: "12px", display: "flex", justifyContent: "flex-end", gap: "8px", flexWrap: "wrap" }}>
                {(() => {
                  const cleanDigits = (v?: string) => (v || "").replace(/\D+/g, "");
                  const ocrDoc = cleanDigits(analyzedResult.documentoIdentidad);
                  const ocrName = (analyzedResult.nombreCotizante || "").trim().toLowerCase();
                  const matchedFacilitator = facilitadores.find((f) => {
                    const fDoc = cleanDigits(f.documento_identidad);
                    if (ocrDoc && fDoc && (fDoc === ocrDoc || fDoc.includes(ocrDoc) || ocrDoc.includes(fDoc))) {
                      return true;
                    }
                    if (ocrName && f.nombre_completo && f.nombre_completo.toLowerCase().includes(ocrName.split(" ")[0])) {
                      return ocrName.split(" ").filter(Boolean).every((part) => f.nombre_completo.toLowerCase().includes(part));
                    }
                    return false;
                  });
                  return matchedFacilitator ? (
                    <button
                      type="button"
                      className="action-btn-primary"
                      onClick={() => {
                        setPilaModalFacilitator(matchedFacilitator);
                        setPilaModalPlanilla(analyzedResult.numeroPlanilla || matchedFacilitator.numero_planilla_pila || "");
                        setPilaModalArl(analyzedResult.arlReportada || matchedFacilitator.arl_afiliada || "");
                        setPilaModalFile(analyzedFile);
                        setPilaModalError("");
                      }}
                    >
                      Aplicar planilla a {matchedFacilitator.nombre_completo} y habilitar
                    </button>
                  ) : null;
                })()}
                <button
                  type="button"
                  className="action-btn-outline"
                  onClick={() => {
                    if (analyzedResult.nombreCotizante) setFormNombre(analyzedResult.nombreCotizante);
                    if (analyzedResult.documentoIdentidad) setFormDoc(analyzedResult.documentoIdentidad);
                    if (analyzedResult.numeroPlanilla) setFormPlanilla(analyzedResult.numeroPlanilla);
                    if (analyzedResult.epsReportada) setFormEps(analyzedResult.epsReportada);
                    if (analyzedResult.arlReportada) setFormArl(analyzedResult.arlReportada);
                    setShowRegisterModal(true);
                  }}
                >
                  + Registrar como facilitador nuevo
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
            <h2 style={{ marginTop: 4 }}>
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
            Revisa el comprobante de pago de salud, pensión y riesgos laborales del período {currentPeriod}. Comprueba que corresponda al facilitador antes de habilitarlo.
          </p>

          {pilaTableNotice && (
            <div
              role="status"
              style={{
                padding: "10px 14px",
                marginBottom: 12,
                borderRadius: 8,
                fontSize: 12.5,
                border: `1px solid var(--state-${pilaTableNotice.tone})`,
                background: `var(--state-${pilaTableNotice.tone}-bg, rgba(16, 185, 129, 0.08))`,
                color: "var(--ink-primary)",
              }}
            >
              {pilaTableNotice.text}
            </div>
          )}

          <div className="filter-search-bar">
            <div className="chip-cloud">
              {(["TODOS", "POR REVISAR", "HABILITADOS", "BLOQUEADOS"] as const).map((st) => (
                <button
                  key={st}
                  type="button"
                  className="interactive-chip"
                  data-active={operacionesFilterState === st}
                  onClick={() => setOperacionesFilterState(st)}
                >
                  {st}{st==="POR REVISAR"?" ("+facilitadores.filter(review).length+")":""}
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
                  <th>Especialidad</th>
                  <th>Licencia SST</th>
                  <th>Período de la planilla</th>
                  <th>Planilla / ARL / Soporte</th>
                  <th>Seguridad social</th>
                  <th>Acción</th>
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
                      {onInspectFacilitator ? (
                        <button
                          type="button"
                          onClick={() => onInspectFacilitator(f)}
                          style={{
                            all: "unset",
                            cursor: "pointer",
                            fontWeight: 700,
                            color: "var(--ink-primary)",
                            textDecoration: "underline",
                            textUnderlineOffset: 3,
                          }}
                          title="Ver agenda, proyectos, equipos y carga de esta persona"
                        >
                          {f.nombre_completo}
                        </button>
                      ) : (
                        <strong>{f.nombre_completo}</strong>
                      )}
                      <div className="text-muted" style={{ fontSize: 11 }}>
                        {f.documento_identidad && f.documento_identidad+" · "}{f.email}
                      </div>
                      {(() => {
                        const load = facilitatorLoadMap.get(f.id);
                        const card = scores.find(row => row.facilitatorId === f.id);
                        return (
                          <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginTop: 4 }}>
                            {card && <span
                              style={{
                                fontSize: 10.5,
                                fontWeight: 700,
                                padding: "2px 7px",
                                borderRadius: 999,
                                background: `${card.levelColor}18`,
                                color: card.levelColor,
                              }}
                              title="Puntuación operativa (clic en el nombre para ver historial completo)"
                            >
                              {card.score}/100 · {card.levelLabel}
                            </span>}
                            {load && load.upcoming > 0 && (
                              <span
                                style={{
                                  fontSize: 10.5,
                                  fontWeight: 600,
                                  padding: "2px 7px",
                                  borderRadius: 999,
                                  background: f.verificado_por_operaciones ? "rgba(15, 118, 110, 0.1)" : "rgba(220, 38, 38, 0.1)",
                                  color: f.verificado_por_operaciones ? "#0f766e" : "#b91c1c",
                                }}
                              >
                                {load.upcoming} {load.upcoming === 1 ? "servicio próximo" : "servicios próximos"}
                              </span>
                            )}
                            {load && load.pendingBills > 0 && (
                              <button
                                type="button"
                                onClick={() => setActiveSubTab("CUENTAS_COBRO")}
                                style={{
                                  fontSize: 10.5,
                                  fontWeight: 600,
                                  padding: "2px 7px",
                                  borderRadius: 999,
                                  border: "1px solid rgba(180, 83, 9, 0.3)",
                                  background: "rgba(245, 158, 11, 0.12)",
                                  color: "#b45309",
                                  cursor: "pointer",
                                }}
                                title="Ir a revisar Cuentas de Cobro"
                              >
                                {load.pendingBills} {load.pendingBills === 1 ? "cobro pendiente" : "cobros pendientes"} ↗
                              </button>
                            )}
                          </div>
                        );
                      })()}
                    </td>
                    <td>
                      <span>{f.especialidad || "Especialidad pendiente"}</span>
                      {!f.user_id&&<div>Falta vincular la cuenta de acceso</div>}
                      {!(f.tarifa_hora>0)&&<div>Falta definir la tarifa</div>}
                      {(!f.banco_nombre||!f.numero_cuenta_bancaria||!f.documento_identidad)&&<div className="text-muted">Completar identificación o banco al cobrar</div>}
                    </td>
                    <td className="mono-code">{f.licencia_sst_numero}</td>
                    <td className="mono-code">{f.pila_periodo}</td>
                    <td>
                      <div>
                        <strong>{f.numero_planilla_pila}</strong>
                      </div>
                      <small className="text-muted">
                        {f.arl_afiliada}
                        {hasCurrentPeriodPila(f) ? <button type="button" className="action-btn-outline" onClick={()=>void openSupport(f)}>Ver soporte</button> : " · Sin soporte"}
                      </small>
                    </td>
                    <td>
                      <span
                        className="status-pill"
                        style={{ whiteSpace: "nowrap" }}
                        data-tone={ready(f) ? "safe" : review(f)?"warning":"danger"}
                      >
                        {ready(f) ? "Habilitado" : review(f)?"Por revisar":"Falta soporte"}
                      </span>
                    </td>
                    <td>
                      <button
                        type="button"
                        className="action-btn-outline"
                        style={{ whiteSpace: "nowrap" }}
                        onClick={() => void handleFacilitatorPilaAction(f)}
                      >
                        {f.verificado_por_operaciones
                          ? "Bloquear habilitación"
                          : hasCurrentPeriodPila(f)
                            ? "Verificar y habilitar"
                            : "Verificar seguridad social"}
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

      {/* MODAL CARGAR SOPORTE PILA Y HABILITAR FACILITADOR */}
      {pilaModalFacilitator && (
        <div
          className="modal-backdrop-clean"
          onClick={() => !pilaModalSaving && setPilaModalFacilitator(null)}
        >
          <div
            className="modal-surface-clean"
            style={{ maxWidth: 480 }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="panel-header">
              <div>
                <span className="panel-step-badge">SEGURIDAD SOCIAL · {currentPeriod}</span>
                <h3 style={{ margin: "4px 0 0 0" }}>
                  {pilaModalFacilitator.nombre_completo}
                </h3>
              </div>
              <button
                type="button"
                className="action-btn-outline"
                disabled={pilaModalSaving}
                onClick={() => setPilaModalFacilitator(null)}
              >
                Cerrar
              </button>
            </div>
            <form
              className="panel-body"
              onSubmit={handleVerifyAndEnableWithSupport}
              style={{ display: "flex", flexDirection: "column", gap: 12 }}
            >
              <p className="text-muted" style={{ margin: 0, fontSize: 12.5 }}>
                Para habilitar al facilitador en el período <strong>{currentPeriod}</strong>, ingresa el número de planilla y adjunta el comprobante de pago de seguridad social.
              </p>
              <div className="field-group">
                <label className="field-label">Número de planilla de seguridad social *</label>
                <input
                  required
                  type="text"
                  className="input-clean"
                  placeholder="Ej. 94582103"
                  maxLength={50}
                  value={pilaModalPlanilla}
                  onChange={(e) => setPilaModalPlanilla(e.target.value)}
                />
              </div>
              <div className="field-group">
                <label className="field-label">ARL afiliada</label>
                <input
                  type="text"
                  className="input-clean"
                  placeholder="Ej. ARL"
                  maxLength={100}
                  value={pilaModalArl}
                  onChange={(e) => setPilaModalArl(e.target.value)}
                />
              </div>
              <div className="field-group">
                <label className="field-label">Soporte de pago de seguridad social (PDF o imagen) *</label>
                {pilaModalFile && (
                  <small style={{ color: "#065f46", fontWeight: 600 }}>
                    Soporte listo: {pilaModalFile.name} (puedes cambiarlo si deseas)
                  </small>
                )}
                <input
                  required={!pilaModalFile}
                  type="file"
                  accept=".pdf,image/png,image/jpeg"
                  className="input-clean"
                  onChange={(e) => setPilaModalFile(e.target.files?.[0] ?? null)}
                />
              </div>
              {pilaModalError && (
                <p role="alert" style={{ margin: 0, color: "#b91c1c", fontSize: 12.5 }}>
                  {pilaModalError}
                </p>
              )}
              <div style={{ display: "flex", justifyContent: "flex-end", gap: 8, marginTop: 4 }}>
                <button
                  type="button"
                  className="action-btn-outline"
                  disabled={pilaModalSaving}
                  onClick={() => setPilaModalFacilitator(null)}
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="action-btn-primary"
                  disabled={pilaModalSaving}
                >
                  {pilaModalSaving ? "Verificando…" : "Verificar y habilitar"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL REGISTRAR FACILITADOR */}
      {showRegisterModal && (
        <div className="modal-backdrop-clean" onClick={() => !creating && setShowRegisterModal(false)}>
          <div
            className="modal-surface-clean"
            style={{ maxWidth: 560 }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="panel-header">
              <div>
                <span className="panel-step-badge">DIRECTORIO DE CONSULTORES SST</span>
                <h3 style={{ margin: "4px 0 0 0" }}>Nuevo facilitador</h3>
              </div>
              <button type="button" className="action-btn-outline" disabled={creating} onClick={() => setShowRegisterModal(false)}>Cerrar</button>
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
                  <label className="field-label">Cédula / Documento (opcional)</label>
                  <input
                    maxLength={20}
                    type="text"
                    className="input-clean"
                    value={formDoc}
                    onChange={(e) => setFormDoc(e.target.value)}
                    placeholder="Puedes completarlo después"
                  />
                </div>
              </div>

              <div className="grid-two-columns">
                <div className="field-group">
                  <label className="field-label">Especialidad <span style={{ color: "#b42318" }} aria-label="obligatorio">*</span></label>
                  <SavedInput catalog="specialty"
                    required
                    maxLength={150}
                    type="text"
                    className="input-clean"
                    value={formEspecialidad}
                    onChange={(e) => setFormEspecialidad(e.target.value)}
                    placeholder="Ej. Consultoría Técnica SST / Ergonomía / Proyectos"
                  />
                </div>
              </div>

              <div className="grid-two-columns">
                <label>Municipio base *<SavedInput catalog="municipality" className="input-clean" required maxLength={100} value={base} onChange={e=>setBase(e.target.value)} /></label>
                <label>Línea<select className="input-clean" value={line} onChange={e=>setLine(e.target.value as typeof line)}>
                  <option value="MIXTA">Ambas</option><option value="LUDICA_VIVENCIAL">Lúdica</option><option value="TECNICA_HIGIENE">Técnica</option>
                </select></label>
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
                  <label className="field-label">Tarifa por hora (COP) *</label>
                  <input required min="0.01" step="0.01"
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
                  <label className="field-label">Teléfono móvil *</label>
                  <input required
                    type="tel"
                    className="input-clean"
                    value={formTelefono}
                    onChange={(e) => setFormTelefono(e.target.value)}
                    placeholder="+57 300 000 0000"
                  />
                </div>
                <div className="field-group">
                  <label className="field-label">Correo electrónico *</label>
                  <input required
                    type="email"
                    className="input-clean"
                    value={formEmail}
                    onChange={(e) => setFormEmail(e.target.value)}
                    placeholder="correo@ejemplo.com"
                  />
                </div>
              </div>

              <details open={!!formPlanilla || !!formEps || !!formArl}><summary>Datos de seguridad social (opcional)</summary>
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
                    placeholder="ARL"
                  />
                </div>
              </div>

              <div className="field-group">
                <label className="field-label">Planilla inicial de seguridad social (opcional)</label>
                <input
                  type="text"
                  className="input-clean"
                  value={formPlanilla}
                  onChange={(e) => setFormPlanilla(e.target.value)}
                  placeholder="Ej. 98401928"
                />
              </div>

              </details>
              <p>La ficha queda pendiente de verificación de seguridad social. El acceso se invita desde Usuarios.</p>
              {registrationError && <p role="alert">{registrationError}</p>}
              <div style={{display:"flex",gap:8,justifyContent:"end"}}>
                <button type="button" className="action-btn-outline" disabled={creating} onClick={() => setShowRegisterModal(false)}>Cancelar</button>
                <button type="submit" className="action-btn-primary" disabled={creating}>{creating ? "Guardando…" : "Crear facilitador"}</button>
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
            <h2 style={{ marginTop: 4 }}>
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
            <h2 style={{ marginTop: 4 }}>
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
                  <th>Planilla de seguridad social</th>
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
