import { appStorage as localStorage } from "../lib/accountStorage";
// ========================================================================================
// LÍNEA MISIONAL B: CONSULTORÍA TÉCNICA NORMATIVA E HIGIENE INDUSTRIAL (DIRECCIÓN TÉCNICA SST)
// ========================================================================================
// Alcance legal y misional estanco separado de las actividades lúdicas vivenciales:
// - Mediciones Higiénicas Ambientales con equipos trazables ONAC (Sonometría, Dosimetría, Luxometría, Confort Térmico).
// - Aplicación y Custodia formal de la Batería de Riesgo Psicosocial (Resolución 2764 de 2022).
// - Diagnóstico, Simulación y Auditoría de Estándares Mínimos SG-SST (Resolución 0312 de 2019 / Dec. 1072 de 2015).
// - Formación técnica de Brigadas de Emergencia y Diseño de Planes de Prevención, Preparación y Respuesta.
// - Elaboración y Valoración de Matrices de Identificación de Peligros (GTC 45).
// ========================================================================================

import React, { useEffect, useState } from "react";
import { formatCOPCurrency } from "../lib/supabase";
import { DinamicaRagItem, RolSistema } from "../types/enterprise";
import { generateRealOrDeterministicEmbedding768, sanitizeMonetaryLeakageFromText } from "../services/geminiMultiAgentEngine";
import { hasPermission, normalizeRole } from "../../supabase/functions/_shared/accessControl.ts";
import { FIELD_LIMITS, lengthError } from "../../supabase/functions/_shared/inputConstraints.ts";

export interface ServicioTecnicoHigiene {
  codigo: string;
  titulo: string;
  norma: string;
  perfilProfesional: string;
  horasMinimas: number;
  tarifaHoraSura?: number;
  tarifaHoraParticular?: number;
  requiereEquiposOnac: boolean;
  certificadoOnacLab: string;
  entregables: string[];
  tematica_sst?: string;
  alcanceMetodologico?: string;
}

export interface EquipoOnacRegistro {
  id: string;
  nombre: string;
  marcaModelo: string;
  serial: string;
  certificadoOnac: string;
  laboratorioAcreditado: string;
  fechaCalibracion: string;
  fechaVencimiento: string;
  variableMedicion: string;
}

// ========================================================================================
// PORTAFOLIO TÉCNICO OFICIAL DE SOLPROSIG CARTAGENA (LÍNEA B)
// ========================================================================================
const CATALOGO_TECNICO_PREDETERMINADO: ServicioTecnicoHigiene[] = [];
const DEMO_SERVICE_CODES = new Set([
  "SRV-TEC-RUIDO",
  "SRV-TEC-LUX",
  "SRV-TEC-PSICO",
  "SRV-TEC-RES0312",
  "SRV-TEC-EMERG",
  "SRV-TEC-GTC45",
]);

// ========================================================================================
// EQUIPOS ONAC DE HIGIENE INDUSTRIAL (CARTAGENA)
// ========================================================================================
const EQUIPOS_ONAC_INICIALES: EquipoOnacRegistro[] = [];
const DEMO_ONAC_IDS = new Set(["EQ-ONAC-01", "EQ-ONAC-02", "EQ-ONAC-03", "EQ-ONAC-04", "EQ-ONAC-05"]);
const DEMO_ONAC_SERIALS = new Set(["SN-849202", "DS-11048", "LX-55201", "CA-90214", "QT-33019"]);

interface LineaTecnicaHigieneProps {
  currentRole?: RolSistema;
  catalogoDinamicas?: DinamicaRagItem[];
  onAddServicioTecnico?: (nuevo: DinamicaRagItem) => Promise<{ indexedInCloud: boolean }>;
  onSelectForCotizador?: (servicio: ServicioTecnicoHigiene) => void;
}

export const LineaTecnicaHigiene: React.FC<LineaTecnicaHigieneProps> = ({
  currentRole = "tecnica_higiene",
  onSelectForCotizador,
  onAddServicioTecnico,
  catalogoDinamicas = [],
}) => {
  const normalizedRole = normalizeRole(currentRole) ?? "tecnica_higiene";
  const canEditTechnicalCatalog = hasPermission(normalizedRole, "technical_catalog");

  // Formulario de creación de servicio técnico
  const [titulo, setTitulo] = useState("");
  const [tematicaSst, setTematicaSst] = useState("Higiene Industrial y Mediciones Ambientales");
  const [norma, setNorma] = useState("");
  const [perfilProfesional, setPerfilProfesional] = useState("");
  const [horasMinimas, setHorasMinimas] = useState(4);
  const [tarifaHoraSura, setTarifaHoraSura] = useState(0);
  const [tarifaHoraParticular, setTarifaHoraParticular] = useState(0);
  const [alcanceTecnico, setAlcanceTecnico] = useState("");
  const [entregablesText, setEntregablesText] = useState("");
  const [requiereEquiposOnac, setRequiereEquiposOnac] = useState(false);
  const [isSavingService, setIsSavingService] = useState(false);
  const [feedbackMsg, setFeedbackMsg] = useState<string | null>(null);

  // Filtro de categoría en el catálogo técnico
  const [filtroCategoria, setFiltroCategoria] = useState<string>("TODOS");
  const [expandedServiceCodes, setExpandedServiceCodes] = useState<Set<string>>(new Set());

  const toggleServiceExpanded = (codigo: string) => {
    setExpandedServiceCodes((prev) => {
      const next = new Set(prev);
      if (next.has(codigo)) next.delete(codigo);
      else next.add(codigo);
      return next;
    });
  };

  // Combinación de servicios guardados en BD + predeterminados oficiales
  const serviciosGuardados: ServicioTecnicoHigiene[] = catalogoDinamicas
    .filter((row) => row.linea === "TECNICA_HIGIENE" && !DEMO_SERVICE_CODES.has(String(row.codigo_dinamica || "")))
    .map((row) => {
      const technical = row as DinamicaRagItem & {
        perfil_profesional_requerido?: string;
        entregables_documentales?: string[];
        requiere_equipos_calibrados?: boolean;
      };
      return {
        codigo: row.codigo_dinamica,
        titulo: row.titulo,
        norma: row.normativa_sst_referencia ?? "Por registrar",
        perfilProfesional: technical.perfil_profesional_requerido ?? "Por registrar",
        horasMinimas: (row.duracion_sugerida_min ?? row.duracion_minutos ?? 0) / 60,
        tarifaHoraSura: row.tarifa_hora_sura,
        tarifaHoraParticular: row.tarifa_hora_particular,
        requiereEquiposOnac: Boolean(technical.requiere_equipos_calibrados),
        certificadoOnacLab: "",
        entregables: technical.entregables_documentales ?? [],
        tematica_sst: row.tematica_sst,
        alcanceMetodologico: row.descripcion_metodologica ?? row.objetivo_pedagogico,
      };
    });

  const todosLosServicios: ServicioTecnicoHigiene[] = [
    ...serviciosGuardados,
    ...CATALOGO_TECNICO_PREDETERMINADO.filter(
      (pred) => !serviciosGuardados.some((g) => g.codigo === pred.codigo)
    ),
  ];

  const servicios = todosLosServicios.filter((srv) => {
    if (filtroCategoria === "TODOS") return true;
    if (filtroCategoria === "HIGIENE_ONAC") return srv.requiereEquiposOnac;
    if (filtroCategoria === "PSICOSOCIAL") return srv.tematica_sst?.includes("Psicosocial");
    if (filtroCategoria === "AUDITORIA_SG") return srv.tematica_sst?.includes("Consultoría") || (srv.titulo || "").includes("Estándares");
    if (filtroCategoria === "EMERGENCIAS") return (srv.titulo || "").includes("Emergencias") || (srv.titulo || "").includes("Brigadas");
    return true;
  });

  const handleCrearServicioTecnico = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canEditTechnicalCatalog || !onAddServicioTecnico) {
      setFeedbackMsg("Tu perfil no tiene permisos para crear o modificar el portafolio técnico de Línea B.");
      return;
    }
    if (!titulo.trim() || !alcanceTecnico.trim() || !perfilProfesional.trim()) {
      setFeedbackMsg("Completa el título, perfil profesional y alcance técnico del servicio.");
      return;
    }
    setIsSavingService(true);
    try {
      const constraintError =
        lengthError(titulo, FIELD_LIMITS.title, "Título") ||
        lengthError(alcanceTecnico, FIELD_LIMITS.notes, "Alcance técnico");
      if (constraintError) throw new Error(constraintError);
      if (!(horasMinimas > 0) || horasMinimas > 8)
        throw new Error("Las horas mínimas deben estar entre 1 y 8 horas por jornada.");
      if (!(tarifaHoraSura > 0) || !(tarifaHoraParticular > 0))
        throw new Error("Indica tarifas por hora mayores que cero para ARL Convenio y Particular.");

      const cleanAlcance = sanitizeMonetaryLeakageFromText(alcanceTecnico);
      const embRes = await generateRealOrDeterministicEmbedding768(
        `${titulo}. ${tematicaSst}. ${norma}. ${cleanAlcance}`
      );
      const serviceId = crypto.randomUUID();
      const codigo = `SRV-TEC-${serviceId.slice(0, 8).toUpperCase()}`;
      const entregables = entregablesText
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean);

      const nuevoServicio: DinamicaRagItem = {
        id: serviceId,
        codigo_dinamica: codigo,
        linea: "TECNICA_HIGIENE",
        titulo: titulo.trim(),
        tematica_sst: tematicaSst.trim(),
        normativa_sst_referencia: norma.trim(),
        duracion_sugerida_min: Math.round(horasMinimas * 60),
        espacio_requerido: "CERRADO",
        descripcion_metodologica: cleanAlcance,
        objetivo_pedagogico: cleanAlcance,
        fases_cronograma: [],
        insumos_skus: [],
        requerimientos_empresa: entregables,
        fotos_referencia_urls: [],
        tarifa_hora_sura: tarifaHoraSura,
        tarifa_hora_particular: tarifaHoraParticular,
        perfil_profesional_requerido: perfilProfesional.trim(),
        entregables_documentales: entregables,
        requiere_equipos_calibrados: requiereEquiposOnac,
        embedding: embRes.vector,
      };

      const saved = await onAddServicioTecnico(nuevoServicio);
      setTitulo("");
      setAlcanceTecnico("");
      setFeedbackMsg(
        `Servicio técnico "${codigo}" guardado ${
          saved.indexedInCloud ? "en Supabase" : "en este navegador (pendiente de sincronización)"
        }.`
      );
    } catch (err) {
      setFeedbackMsg(err instanceof Error ? err.message : "No se pudo guardar el servicio técnico.");
    } finally {
      setIsSavingService(false);
    }
  };

  // ========================================================================================
  // SIMULADOR INTELIGENTE RESOLUCIÓN 0312 DE 2019 (7, 21 O 60 ESTÁNDARES)
  // ========================================================================================
  type TipoEmpresaRes0312 = "MICRO_7" | "PEQUENA_21" | "GRANDE_60";

  const [tipoEmpresa, setTipoEmpresa] = useState<TipoEmpresaRes0312>(() => {
    const saved = localStorage.getItem("siggy_v45_tecnica_res0312_tipo");
    if (saved === "MICRO_7" || saved === "PEQUENA_21" || saved === "GRANDE_60") return saved;
    return "GRANDE_60";
  });

  const maxEstandares = tipoEmpresa === "MICRO_7" ? 7 : tipoEmpresa === "PEQUENA_21" ? 21 : 60;

  const [estandarCumplidos, setEstandarCumplidos] = useState<number>(() => {
    const saved = localStorage.getItem("siggy_v45_tecnica_res0312_val");
    if (saved !== null && Number.isFinite(Number(saved)) && saved !== "45") {
      return Math.min(60, Math.max(0, Number(saved)));
    }
    return 0;
  });

  const handleTipoEmpresaChange = (nuevoTipo: TipoEmpresaRes0312) => {
    setTipoEmpresa(nuevoTipo);
    const nuevoMax = nuevoTipo === "MICRO_7" ? 7 : nuevoTipo === "PEQUENA_21" ? 21 : 60;
    const ajustado = Math.min(estandarCumplidos, nuevoMax);
    setEstandarCumplidos(ajustado);
    try {
      localStorage.setItem("siggy_v45_tecnica_res0312_tipo", nuevoTipo);
      localStorage.setItem("siggy_v45_tecnica_res0312_val", String(ajustado));
    } catch {
      // Ignorar error de cuota
    }
  };

  const handleSliderChange = (val: number) => {
    const ajustado = Math.min(val, maxEstandares);
    setEstandarCumplidos(ajustado);
    try {
      localStorage.setItem("siggy_v45_tecnica_res0312_val", String(ajustado));
    } catch {
      // Ignorar error de cuota
    }
  };

  const puntajeRes0312 = Math.round((estandarCumplidos / maxEstandares) * 100);

  const valoracionRes0312 =
    puntajeRes0312 >= 86
      ? {
          nivel: "ACEPTABLE (>85%)",
          tone: "safe" as const,
          dictamen:
            "Mantener la calificación y evidencias a disposición del Ministerio del Trabajo. Incluir en el Plan Anual de Trabajo las mejoras y reportar la autoevaluación anual ante el Fondo de Riesgos Laborales.",
          plazoArl: "Notificación anual consolidada",
          severidad: "Conforme",
        }
      : puntajeRes0312 >= 61
      ? {
          nivel: "MODERADAMENTE ACEPTABLE (61% - 85%)",
          tone: "warning" as const,
          dictamen:
            "Elaborar y tener a disposición del Ministerio del Trabajo el Plan de Mejoramiento con cronograma de corrección. Remitir reporte de avances a la Administradora de Riesgos Laborales (ARL) en un término máximo de 6 meses.",
          plazoArl: "Máximo 6 meses a la ARL",
          severidad: "Plan de Mejoramiento requerido",
        }
      : {
          nivel: "CRÍTICO (<60%)",
          tone: "danger" as const,
          dictamen:
            "Plan de Mejoramiento Inmediato obligatorio a disposición del Ministerio del Trabajo. Enviar copia de avances y soportes a la ARL en un plazo máximo e improrrogable de tres (3) meses. Sujeto a inspección prioritaria territorial.",
          plazoArl: "Máximo 3 meses (Urgente Mintrabajo)",
          severidad: "Riesgo de sanción legal inminente",
        };

  // ========================================================================================
  // CONTROL Y SEMÁFORO DE EQUIPOS DE MEDICIÓN ONAC
  // ========================================================================================
  const [equiposOnac, setEquiposOnac] = useState<EquipoOnacRegistro[]>(() => {
    try {
      const saved = localStorage.getItem("siggy_v45_tecnica_onac_equipos");
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) {
          const clean = parsed.filter(
            (eq: any) =>
              !DEMO_ONAC_IDS.has(String(eq?.id || "")) &&
              !DEMO_ONAC_SERIALS.has(String(eq?.serial || ""))
          );
          if (clean.length !== parsed.length) {
            localStorage.setItem("siggy_v45_tecnica_onac_equipos", JSON.stringify(clean));
          }
          return clean;
        }
      }
    } catch {
      // Ignorar parse error
    }
    return EQUIPOS_ONAC_INICIALES;
  });

  useEffect(() => {
    setEquiposOnac((prev) => {
      const clean = prev.filter(
        (eq) => !DEMO_ONAC_IDS.has(String(eq?.id || "")) && !DEMO_ONAC_SERIALS.has(String(eq?.serial || ""))
      );
      if (clean.length !== prev.length) {
        try {
          localStorage.setItem("siggy_v45_tecnica_onac_equipos", JSON.stringify(clean));
        } catch {}
        return clean;
      }
      return prev;
    });
  }, []);

  const [mostrarFormEquipo, setMostrarFormEquipo] = useState(false);
  const [nuevoEqNombre, setNuevoEqNombre] = useState("");
  const [nuevoEqMarca, setNuevoEqMarca] = useState("");
  const [nuevoEqSerial, setNuevoEqSerial] = useState("");
  const [nuevoEqCertificado, setNuevoEqCertificado] = useState("");
  const [nuevoEqLab, setNuevoEqLab] = useState("");
  const [nuevoEqVencimiento, setNuevoEqVencimiento] = useState("");
  const [nuevoEqCalibracion, setNuevoEqCalibracion] = useState("");
  const [nuevoEqVariable, setNuevoEqVariable] = useState("");

  const getEstadoCalibracion = (fechaVencimiento: string) => {
    const today = new Date();
    const venc = new Date(fechaVencimiento);
    if (!fechaVencimiento || Number.isNaN(venc.getTime())) {
      return {
        estado: "VENCIDO",
        tone: "danger" as const,
        dias: 0,
        badge: "Fecha sin registrar",
        descripcion: "Fecha de calibración no registrada o inválida · Inhabilitado para peritajes",
      };
    }
    const diffTime = venc.getTime() - today.getTime();
    const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));

    if (diffDays < 0) {
      return {
        estado: "VENCIDO",
        tone: "danger" as const,
        dias: diffDays,
        badge: "Calibración Vencida",
        descripcion: `Vencido hace ${Math.abs(diffDays)} días · Inhabilitado para peritajes`,
      };
    }
    if (diffDays <= 60) {
      return {
        estado: "POR_VENCER",
        tone: "warning" as const,
        dias: diffDays,
        badge: "Por vencer",
        descripcion: `Vence en ${diffDays} días · Programar con laboratorio ONAC`,
      };
    }
    return {
      estado: "VIGENTE",
      tone: "safe" as const,
      dias: diffDays,
      badge: "ONAC Vigente",
      descripcion: `Válido (${diffDays} días restantes de vigencia)`,
    };
  };

  const equiposVencidos = equiposOnac.filter(
    (eq) => getEstadoCalibracion(eq.fechaVencimiento).estado === "VENCIDO"
  ).length;

  const handleGuardarNuevoEquipo = (e: React.FormEvent) => {
    e.preventDefault();
    if (!nuevoEqNombre.trim() || !nuevoEqSerial.trim() || !nuevoEqCertificado.trim() || !nuevoEqVencimiento) {
      return;
    }
    const nuevo: EquipoOnacRegistro = {
      id: crypto.randomUUID(),
      nombre: nuevoEqNombre.trim(),
      marcaModelo: nuevoEqMarca.trim() || "No especificado",
      serial: nuevoEqSerial.trim(),
      certificadoOnac: nuevoEqCertificado.trim(),
      laboratorioAcreditado: nuevoEqLab.trim(),
      fechaCalibracion: nuevoEqCalibracion,
      fechaVencimiento: nuevoEqVencimiento,
      variableMedicion: nuevoEqVariable.trim(),
    };

    const updated = [nuevo, ...equiposOnac];
    setEquiposOnac(updated);
    try {
      localStorage.setItem("siggy_v45_tecnica_onac_equipos", JSON.stringify(updated));
    } catch {
      // Ignorar error
    }
    setNuevoEqNombre("");
    setNuevoEqMarca("");
    setNuevoEqSerial("");
    setNuevoEqCertificado("");
    setNuevoEqLab("");
    setNuevoEqVencimiento("");
    setNuevoEqCalibracion("");
    setNuevoEqVariable("");
    setMostrarFormEquipo(false);
  };

  const handleEliminarEquipo = (id: string) => {
    const updated = equiposOnac.filter((eq) => eq.id !== id);
    setEquiposOnac(updated);
    try {
      localStorage.setItem("siggy_v45_tecnica_onac_equipos", JSON.stringify(updated));
    } catch {
      // Ignorar error
    }
  };

  return (
    <div className="module-container">
      <div className="grid-two-columns" style={{ gap: 20 }}>
        {/* COLUMNA 1: PORTAFOLIO TÉCNICO OFICIAL */}
        <section className="work-panel">
          <div className="panel-header">
            <div>
              <span className="panel-step-badge">CATÁLOGO OFICIAL · LÍNEA B</span>
              <h2 style={{ fontSize: 16, marginTop: 4 }}>Portafolio Técnico de Servicios</h2>
            </div>
            <span className="mono-code text-muted" style={{ fontSize: 11 }}>
              {servicios.length} {servicios.length === 1 ? "servicio" : "servicios"} disponibles
            </span>
          </div>

          <div className="panel-body">
            {/* FILTROS DE CATEGORÍA */}
            <div className="chip-cloud" style={{ marginBottom: 14 }}>
              {[
                { id: "TODOS", label: "Todos" },
                { id: "HIGIENE_ONAC", label: "Higiene y Ruido ONAC" },
                { id: "PSICOSOCIAL", label: "Batería Psicosocial" },
                { id: "AUDITORIA_SG", label: "SG-SST y Res. 0312" },
                { id: "EMERGENCIAS", label: "Emergencias y Brigadas" },
              ].map((f) => {
                const isActive = filtroCategoria === f.id;
                return (
                  <button
                    key={f.id}
                    type="button"
                    className={`interactive-chip ${isActive ? "active" : ""}`}
                    data-active={isActive}
                    onClick={() => setFiltroCategoria(f.id)}
                  >
                    {f.label}
                  </button>
                );
              })}
            </div>

            {servicios.length === 0 && (
              <p className="text-muted" style={{ padding: "20px 0", textAlign: "center", fontSize: 12.5 }}>
                No se encontraron servicios técnicos en esta categoría.
              </p>
            )}

            <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
              {servicios.map((srv) => {
                const isExpanded = expandedServiceCodes.has(srv.codigo);
                const numEntregables = srv.entregables?.length || 0;

                return (
                  <div
                    key={srv.codigo}
                    className="service-catalog-card"
                  >
                    {/* Título y Subtítulo limpio en un bloque continuo */}
                    <div>
                      <h3 style={{ fontSize: 14, fontWeight: 700, margin: 0, color: "var(--ink-primary)", lineHeight: 1.35 }}>
                        {srv.titulo}
                      </h3>
                      <div style={{ fontSize: 11.5, color: "var(--ink-secondary)", marginTop: 4, display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                        <span className="mono-code" style={{ fontWeight: 700, color: "var(--area-ink)" }}>{srv.codigo}</span>
                        <span>·</span>
                        <span>Mínimo {srv.horasMinimas} horas</span>
                        <span>·</span>
                        <span className="status-pill" data-tone={srv.requiereEquiposOnac ? "warning" : "neutral"} style={{ fontSize: 10 }}>
                          {srv.requiereEquiposOnac ? "Medición ONAC" : "Consultoría Técnica"}
                        </span>
                      </div>
                    </div>

                    {/* Fila única de Tarifas y Botón de Acción */}
                    <div className="service-catalog-footer">
                      <div style={{ display: "flex", alignItems: "baseline", gap: 14, flexWrap: "wrap" }}>
                        <div>
                          <span style={{ fontSize: 10.5, color: "var(--ink-secondary)", fontWeight: 600, marginRight: 5 }}>ARL:</span>
                          <strong style={{ fontSize: 13, color: "var(--ink-primary)", fontWeight: 700 }}>
                            {srv.tarifaHoraSura ? `${formatCOPCurrency(srv.tarifaHoraSura)}/h` : "Por definir"}
                          </strong>
                        </div>
                        <span style={{ color: "var(--border-subtle)", fontSize: 11 }}>|</span>
                        <div>
                          <span style={{ fontSize: 10.5, color: "var(--ink-secondary)", fontWeight: 600, marginRight: 5 }}>Particular (+IVA):</span>
                          <strong style={{ fontSize: 13, color: "var(--area-ink)", fontWeight: 700 }}>
                            {srv.tarifaHoraParticular ? `${formatCOPCurrency(srv.tarifaHoraParticular)}/h` : "Por definir"}
                          </strong>
                        </div>
                      </div>

                      <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                        <button
                          type="button"
                          className="action-btn-outline"
                          onClick={() => toggleServiceExpanded(srv.codigo)}
                          style={{ padding: "4px 10px", fontSize: 11 }}
                        >
                          {isExpanded ? "Ocultar" : `Detalles (${numEntregables})`}
                        </button>

                        {onSelectForCotizador && (
                          <button
                            type="button"
                            className="action-btn-primary"
                            style={{ padding: "5px 12px", fontSize: 11.5 }}
                            onClick={() => onSelectForCotizador(srv)}
                            title="Cotizar este servicio técnico"
                          >
                            Cotizar
                          </button>
                        )}
                      </div>
                    </div>

                    {/* Acordeón de entregables */}
                    {isExpanded && (
                      <div
                        style={{
                          marginTop: 8,
                          paddingTop: 8,
                          borderTop: "1px dashed var(--border-subtle)",
                          fontSize: 11.5,
                          color: "var(--ink-secondary)",
                          display: "flex",
                          flexDirection: "column",
                          gap: 5,
                        }}
                      >
                        <div>
                          <strong style={{ color: "var(--ink-primary)" }}>Norma Legal: </strong>
                          <span>{srv.norma}</span>
                          <span style={{ margin: "0 6px" }}>·</span>
                          <strong style={{ color: "var(--ink-primary)" }}>Perfil: </strong>
                          <span>{srv.perfilProfesional}</span>
                        </div>

                        {numEntregables > 0 && (
                          <div>
                            <strong style={{ color: "var(--ink-primary)", display: "block", marginBottom: 2 }}>
                              Entregables formalizados:
                            </strong>
                            <ul style={{ margin: 0, paddingLeft: 16, lineHeight: 1.45 }}>
                              {srv.entregables.map((ent, idx) => (
                                <li key={idx}>{ent}</li>
                              ))}
                            </ul>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            {/* FORMULARIO DE REGISTRO DE NUEVO SERVICIO TÉCNICO */}
            {canEditTechnicalCatalog && onAddServicioTecnico && (
              <form
                onSubmit={handleCrearServicioTecnico}
                style={{
                  display: "flex",
                  flexDirection: "column",
                  gap: 10,
                  marginTop: 20,
                  paddingTop: 16,
                  borderTop: "1px solid var(--border-subtle)",
                }}
              >
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                  <strong style={{ fontSize: 13, color: "var(--ink-primary)" }}>
                    + Registrar nuevo servicio técnico en portafolio
                  </strong>
                  <span className="mono-code text-muted" style={{ fontSize: 10.5 }}>DIRECCIÓN TÉCNICA</span>
                </div>

                <div className="field-group">
                  <label className="field-label" htmlFor="srv-tech-titulo">Título del Servicio Técnico</label>
                  <input
                    id="srv-tech-titulo"
                    type="text"
                    className="input-text"
                    placeholder="Ej: Evaluación de Ruido Ocupacional en Planta Industrial"
                    value={titulo}
                    maxLength={FIELD_LIMITS.title}
                    onChange={(e) => setTitulo(e.target.value)}
                    required
                  />
                </div>

                <div className="grid-two-columns" style={{ gap: 10 }}>
                  <div className="field-group">
                    <label className="field-label" htmlFor="srv-tech-cat">Categoría / Temática SST</label>
                    <input
                      id="srv-tech-cat"
                      type="text"
                      className="input-text"
                      value={tematicaSst}
                      onChange={(e) => setTematicaSst(e.target.value)}
                      required
                    />
                  </div>
                  <div className="field-group">
                    <label className="field-label" htmlFor="srv-tech-norma">Norma Legal Aplicable</label>
                    <input
                      id="srv-tech-norma"
                      type="text"
                      className="input-text"
                      value={norma}
                      onChange={(e) => setNorma(e.target.value)}
                      required
                    />
                  </div>
                </div>

                <div className="grid-two-columns" style={{ gap: 10 }}>
                  <div className="field-group">
                    <label className="field-label" htmlFor="srv-tech-perfil">Perfil Profesional Requerido</label>
                    <input
                      id="srv-tech-perfil"
                      type="text"
                      className="input-text"
                      value={perfilProfesional}
                      onChange={(e) => setPerfilProfesional(e.target.value)}
                      required
                    />
                  </div>
                  <div className="field-group">
                    <label className="field-label" htmlFor="srv-tech-horas">Horas Mínimas (1 a 8 h)</label>
                    <input
                      id="srv-tech-horas"
                      type="number"
                      className="input-text"
                      min={1}
                      max={8}
                      step={1}
                      value={horasMinimas}
                      onChange={(e) => setHorasMinimas(Number(e.target.value))}
                      required
                    />
                  </div>
                </div>

                <div className="grid-two-columns" style={{ gap: 10 }}>
                  <div className="field-group">
                    <label className="field-label" htmlFor="srv-tech-tsura">Tarifa Hora ARL Convenio (COP, 0% IVA)</label>
                    <input
                      id="srv-tech-tsura"
                      type="number"
                      className="input-text"
                      min={1}
                      value={tarifaHoraSura}
                      onChange={(e) => setTarifaHoraSura(Number(e.target.value))}
                      required
                    />
                  </div>
                  <div className="field-group">
                    <label className="field-label" htmlFor="srv-tech-tpart">Tarifa Hora Particular (COP, +19% IVA)</label>
                    <input
                      id="srv-tech-tpart"
                      type="number"
                      className="input-text"
                      min={1}
                      value={tarifaHoraParticular}
                      onChange={(e) => setTarifaHoraParticular(Number(e.target.value))}
                      required
                    />
                  </div>
                </div>

                <div className="field-group">
                  <label className="field-label" htmlFor="srv-tech-alcance">Alcance Técnico y Metodología Normativa</label>
                  <textarea
                    id="srv-tech-alcance"
                    className="textarea-box"
                    rows={3}
                    placeholder="Describe el protocolo técnico, instrumentos y criterios de evaluación (mínimo 20 caracteres)..."
                    value={alcanceTecnico}
                    maxLength={FIELD_LIMITS.notes}
                    onChange={(e) => setAlcanceTecnico(e.target.value)}
                    required
                  />
                </div>

                <div className="field-group">
                  <label className="field-label" htmlFor="srv-tech-entregables">Entregables Documentales (separados por coma)</label>
                  <input
                    id="srv-tech-entregables"
                    type="text"
                    className="input-text"
                    value={entregablesText}
                    onChange={(e) => setEntregablesText(e.target.value)}
                  />
                </div>

                <label style={{ display: "inline-flex", alignItems: "center", gap: 8, fontSize: 12 }}>
                  <input
                    type="checkbox"
                    checked={requiereEquiposOnac}
                    onChange={(e) => setRequiereEquiposOnac(e.target.checked)}
                  />
                  Requiere equipos de medición calibrados (ONAC)
                </label>

                {feedbackMsg && (
                  <div
                    className="surface-card"
                    style={{
                      padding: 10,
                      fontSize: 12,
                      background: "rgba(0, 51, 160, 0.08)",
                      color: "var(--sura-blue)",
                      borderRadius: 6,
                    }}
                  >
                    {feedbackMsg}
                  </div>
                )}

                <button type="submit" className="action-btn-primary" disabled={isSavingService}>
                  {isSavingService ? "Guardando servicio técnico…" : "Guardar servicio en portafolio Línea B"}
                </button>
              </form>
            )}
          </div>
        </section>

        {/* COLUMNA 2: SIMULADOR RES. 0312 + TABLA DE CONTROL ONAC */}
        <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
          {/* SIMULADOR TÉCNICO RESOLUCIÓN 0312 */}
          <section className="work-panel">
            <div className="panel-header">
              <div>
                <span className="panel-step-badge">
                  NORMA LEGAL · RES. 0312 DE 2019
                </span>
                <h2 style={{ fontSize: 16, marginTop: 4 }}>
                  Simulador de Estándares Mínimos SG-SST
                </h2>
              </div>
              <span
                className="status-pill"
                data-tone={
                  puntajeRes0312 >= 86
                    ? "safe"
                    : puntajeRes0312 >= 61
                    ? "warning"
                    : "danger"
                }
              >
                {valoracionRes0312.severidad}
              </span>
            </div>

            <div className="panel-body">
              {/* SELECTOR DE TAMAÑO DE EMPRESA SEGÚN NORMA */}
              <div className="field-group" style={{ marginBottom: 14 }}>
                <label className="field-label">
                  <span>1. Clasificación Legal de la Empresa Cliente</span>
                </label>
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 8 }}>
                  {[
                    { id: "MICRO_7" as const, titulo: "Microempresa", detalle: "Hasta 10 trab. (Riesgo I-III)", estandares: "7 Estándares" },
                    { id: "PEQUENA_21" as const, titulo: "Pequeña", detalle: "11-50 trab. (Riesgo I-III)", estandares: "21 Estándares" },
                    { id: "GRANDE_60" as const, titulo: "Mediana / Grande", detalle: "Más de 50 trab. o Riesgo IV-V", estandares: "60 Estándares" },
                  ].map((emp) => {
                    const isSelected = tipoEmpresa === emp.id;
                    return (
                      <button
                        key={emp.id}
                        type="button"
                        className={`canal-card-btn ${isSelected ? "active" : ""}`}
                        data-selected={isSelected}
                        onClick={() => handleTipoEmpresaChange(emp.id)}
                        style={{ padding: "10px 12px" }}
                      >
                        <strong style={{ fontSize: 12.5, color: isSelected ? "var(--area-ink)" : "var(--ink-primary)", display: "block" }}>
                          {emp.titulo}
                        </strong>
                        <span style={{ fontSize: 10.5, color: "var(--ink-secondary)", display: "block", marginTop: 2 }}>{emp.detalle}</span>
                        <span className="mono-code" style={{ fontSize: 10.5, fontWeight: 700, color: "var(--area-ink)", display: "block", marginTop: 4 }}>
                          {emp.estandares}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* SLIDER ÚNICO DE ESTÁNDARES */}
              <div className="field-group" style={{ marginBottom: 14 }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", marginBottom: 6 }}>
                  <span style={{ fontSize: 12, fontWeight: 700, color: "var(--ink-primary)" }}>
                    2. Estándares Cumplidos Verificados
                  </span>
                  <div style={{ fontSize: 13, color: "var(--ink-primary)" }}>
                    <strong>{estandarCumplidos} de {maxEstandares}</strong>
                    <span className="mono-code" style={{ color: "var(--area-ink)", marginLeft: 6, fontWeight: 700 }}>({puntajeRes0312}%)</span>
                  </div>
                </div>

                <input
                  type="range"
                  className="ergonomic-slider"
                  min={0}
                  max={maxEstandares}
                  step={1}
                  value={estandarCumplidos}
                  onChange={(e) => handleSliderChange(Number(e.target.value))}
                  style={{ width: "100%", cursor: "pointer", accentColor: "var(--area-color)" }}
                />

                {/* ATAJOS RÁPIDOS DISCRETOS */}
                <div style={{ display: "flex", alignItems: "center", gap: 6, marginTop: 8, flexWrap: "wrap" }}>
                  <span style={{ fontSize: 11, color: "var(--ink-secondary)" }}>Atajos:</span>
                  {(tipoEmpresa === "MICRO_7"
                    ? [0, 3, 5, 7]
                    : tipoEmpresa === "PEQUENA_21"
                    ? [0, 10, 15, 21]
                    : [0, 20, 40, 55, 60]
                  ).map((val) => {
                    const isValActive = estandarCumplidos === val;
                    return (
                      <button
                        key={val}
                        type="button"
                        className={`preset-pill ${isValActive ? "active" : ""}`}
                        onClick={() => handleSliderChange(val)}
                      >
                        {val}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* DICTAMEN OFICIAL MINTRABAJO */}
              <div
                style={{
                  background: "var(--bg-surface-subtle)",
                  border: "1px solid var(--border-subtle)",
                  borderRadius: "var(--radius-subtle)",
                  padding: "12px 14px",
                  display: "flex",
                  flexDirection: "column",
                  gap: 8,
                }}
              >
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8 }}>
                  <span style={{ fontSize: 12.5, fontWeight: 700, color: "var(--ink-primary)" }}>
                    Dictamen Oficial Art. 27 Res. 0312
                  </span>
                  <span
                    className="status-pill"
                    data-tone={
                      puntajeRes0312 >= 86
                        ? "safe"
                        : puntajeRes0312 >= 61
                        ? "warning"
                        : "danger"
                    }
                  >
                    {valoracionRes0312.nivel}
                  </span>
                </div>

                <div style={{ fontSize: 12, color: "var(--ink-secondary)", lineHeight: 1.5 }}>
                  {valoracionRes0312.dictamen}
                </div>

                <div
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    paddingTop: 8,
                    borderTop: "1px solid var(--border-hairline)",
                    flexWrap: "wrap",
                    gap: 8,
                    fontSize: 12,
                  }}
                >
                  <span style={{ color: "var(--ink-secondary)" }}>
                    Plazo legal ARL: <strong style={{ color: "var(--ink-primary)" }}>{valoracionRes0312.plazoArl}</strong>
                  </span>

                  {onSelectForCotizador && todosLosServicios.length > 0 && (
                    <button
                      type="button"
                      className="action-btn-primary"
                      style={{ fontSize: 11.5, padding: "5px 12px" }}
                      onClick={() => {
                        const auditServ =
                          todosLosServicios.find((s) => s.codigo === "SRV-TEC-RES0312") ||
                          todosLosServicios[0];
                        if (auditServ) onSelectForCotizador(auditServ);
                      }}
                    >
                      Cotizar Auditoría / Regularización
                    </button>
                  )}
                </div>
              </div>
            </div>
          </section>

          {/* CONTROL Y SEMÁFORO DE EQUIPOS DE HIGIENE ONAC */}
          <section className="work-panel">
            <div className="panel-header">
              <div>
                <span className="panel-step-badge">
                  HIGIENE AMBIENTAL · TRAZABILIDAD ONAC
                </span>
                <h2 style={{ fontSize: 16, marginTop: 4 }}>
                  Control de Equipos Calibrados
                </h2>
              </div>
              <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
                {equiposVencidos > 0 && (
                  <span className="status-pill" data-tone="danger">
                    {equiposVencidos} {equiposVencidos === 1 ? "vencido" : "vencidos"}
                  </span>
                )}
                <button
                  type="button"
                  className={mostrarFormEquipo ? "action-btn-outline" : "action-btn-primary"}
                  style={{ fontSize: 11.5, padding: "5px 12px" }}
                  onClick={() => setMostrarFormEquipo(!mostrarFormEquipo)}
                >
                  {mostrarFormEquipo ? "Cerrar" : "+ Añadir Instrumento"}
                </button>
              </div>
            </div>

            <div className="panel-body">
              {/* FORMULARIO RÁPIDO PARA REGISTRAR EQUIPO */}
              {mostrarFormEquipo && (
                <form
                  onSubmit={handleGuardarNuevoEquipo}
                  style={{
                    background: "var(--bg-surface-subtle)",
                    padding: 14,
                    borderRadius: "var(--radius-subtle)",
                    border: "1px solid var(--border-subtle)",
                    marginBottom: 14,
                    display: "flex",
                    flexDirection: "column",
                    gap: 10,
                  }}
                >
                  <strong style={{ fontSize: 12.5, color: "var(--ink-primary)" }}>
                    Registrar Instrumento de Medición ONAC
                  </strong>

                  <div className="grid-two-columns" style={{ gap: 8 }}>
                    <input
                      type="text"
                      className="input-clean"
                      placeholder="Nombre del Equipo (ej. Sonómetro)"
                      value={nuevoEqNombre}
                      onChange={(e) => setNuevoEqNombre(e.target.value)}
                      required
                    />
                    <input
                      type="text"
                      className="input-clean"
                      placeholder="Marca y Modelo (ej. Casella CEL-620)"
                      value={nuevoEqMarca}
                      onChange={(e) => setNuevoEqMarca(e.target.value)}
                    />
                  </div>

                  <div className="grid-two-columns" style={{ gap: 8 }}>
                    <input
                      type="text"
                      className="input-clean"
                      placeholder="Serial de Fábrica"
                      value={nuevoEqSerial}
                      onChange={(e) => setNuevoEqSerial(e.target.value)}
                      required
                    />
                    <input
                      type="text"
                      className="input-clean"
                      placeholder="N° Certificado ONAC"
                      value={nuevoEqCertificado}
                      onChange={(e) => setNuevoEqCertificado(e.target.value)}
                      required
                    />
                  </div>

                  <div className="grid-two-columns" style={{ gap: 8 }}>
                    <input
                      type="text"
                      className="input-clean"
                      placeholder="Laboratorio Calibrador"
                      value={nuevoEqLab}
                      onChange={(e) => setNuevoEqLab(e.target.value)}
                    />
                    <input
                      type="date"
                      className="input-clean"
                      value={nuevoEqVencimiento}
                      onChange={(e) => setNuevoEqVencimiento(e.target.value)}
                      required
                    />
                  </div>

                  <label className="field-label">Fecha real de calibración (si consta en el certificado)<input type="date" className="input-clean" value={nuevoEqCalibracion} max={nuevoEqVencimiento||undefined} onChange={event=>setNuevoEqCalibracion(event.target.value)}/></label>
                  <input
                    type="text"
                    className="input-clean"
                    placeholder="Variable de Medición (ej. Ruido en dB)"
                    value={nuevoEqVariable}
                    onChange={(e) => setNuevoEqVariable(e.target.value)}
                  />

                  <div style={{ display: "flex", justifyContent: "flex-end", gap: 6, marginTop: 4 }}>
                    <button
                      type="button"
                      className="action-btn-outline"
                      onClick={() => setMostrarFormEquipo(false)}
                    >
                      Cancelar
                    </button>
                    <button
                      type="submit"
                      className="action-btn-primary"
                    >
                      Guardar
                    </button>
                  </div>
                </form>
              )}

              {/* TABLA UNIFICADA */}
              <div className="table-touch-container">
                <table className="financial-breakdown-table">
                  <thead>
                    <tr>
                      <th>Instrumento / Marca</th>
                      <th>Serial / Certificado</th>
                      <th>Estado Calibración</th>
                      <th style={{ textAlign: "center" }}>Acción</th>
                    </tr>
                  </thead>
                  <tbody>
                    {equiposOnac.length === 0 ? (
                      <tr>
                        <td colSpan={4} style={{ padding: "20px 12px", textAlign: "center", color: "var(--ink-muted)" }}>
                          No hay equipos ONAC registrados.
                        </td>
                      </tr>
                    ) : (
                      equiposOnac.map((eq) => {
                        const semaforo = getEstadoCalibracion(eq.fechaVencimiento);
                        const isExpired = semaforo.estado === "VENCIDO";

                        return (
                          <tr key={eq.id}>
                            <td>
                              <strong style={{ color: "var(--ink-primary)", display: "block" }}>{eq.nombre}</strong>
                              <span style={{ color: "var(--ink-secondary)", fontSize: 11 }}>{eq.marcaModelo} · {eq.variableMedicion}</span>
                            </td>

                            <td>
                              <span className="mono-code" style={{ fontWeight: 600 }}>{eq.serial}</span>
                              <span style={{ display: "block", color: "var(--ink-secondary)", fontSize: 11 }}>Cert: {eq.certificadoOnac}</span>
                            </td>

                            <td>
                              <span className="status-pill" data-tone={isExpired ? "danger" : "safe"}>
                                {isExpired ? "Vencida" : "Vigente"}
                              </span>
                              <span style={{ display: "block", color: "var(--ink-secondary)", fontSize: 10.5, marginTop: 2 }}>
                                Vence: {eq.fechaVencimiento}
                              </span>
                            </td>

                            <td style={{ textAlign: "center" }}>
                              <button
                                type="button"
                                className="action-btn-outline"
                                onClick={() => handleEliminarEquipo(eq.id)}
                                title="Eliminar instrumento"
                                style={{ padding: "3px 8px", fontSize: 11 }}
                              >
                                Eliminar
                              </button>
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
};
