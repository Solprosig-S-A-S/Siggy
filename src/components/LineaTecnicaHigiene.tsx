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

import React, { useState } from "react";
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
export const CATALOGO_TECNICO_PREDETERMINADO: ServicioTecnicoHigiene[] = [
  {
    codigo: "SRV-TEC-RUIDO",
    titulo: "Medición de Ruido Ocupacional y Dosimetría con Certificación ONAC",
    norma: "Resolución 1792 de 1990 / Resolución 2400 de 1979 / Guía GATISO-HNIR",
    perfilProfesional: "Especialista en Higiene y Seguridad y Salud en el Trabajo (Licencia Vigente)",
    horasMinimas: 4,
    tarifaHoraSura: 195000,
    tarifaHoraParticular: 245000,
    requiereEquiposOnac: true,
    certificadoOnacLab: "Laboratorio Acreditado ONAC ISO/IEC 17025",
    entregables: [
      "Informe técnico cuantitativo de niveles de presión sonora (sonometría y dosimetría) firmado con Licencia SST",
      "Certificados de calibración vigente de sonómetro integrador y dosímetro (laboratorio ONAC)",
      "Curvas de atenuación acústica y mapa isofónico de áreas críticas",
      "Matriz de cálculo del Nivel Diario Equivalente (LAeq,d) y recomendaciones de EPP auditivo",
    ],
    tematica_sst: "Higiene Industrial y Mediciones Ambientales",
    alcanceMetodologico:
      "Evaluación higiénica de niveles de presión sonora continuo equivalente (LAeq) y dosis acumulada de ruido ocupacional en puestos críticos de planta. Incluye verificación acústica previa y posterior in situ con pistófono patrón trazable a laboratorios ONAC, cálculo de índices de exposición y recomendaciones de control en la fuente y medio.",
  },
  {
    codigo: "SRV-TEC-LUX",
    titulo: "Estudio de Iluminación y Confort Visual (Luxometría Ocupacional RETILAP)",
    norma: "Resolución 2400 de 1979 / RETILAP (Res. 180540 de 2010)",
    perfilProfesional: "Especialista en Seguridad y Salud en el Trabajo / Higiene Ocupacional",
    horasMinimas: 3,
    tarifaHoraSura: 180000,
    tarifaHoraParticular: 225000,
    requiereEquiposOnac: true,
    certificadoOnacLab: "Luxómetro Digital con Trazabilidad ONAC",
    entregables: [
      "Informe técnico de iluminancia por cuadrícula de puntos en puestos de trabajo",
      "Certificado de calibración metrológica del luxómetro",
      "Tabla comparativa contra valores mínimos normativos RETILAP (Lux)",
      "Plan de adecuación luminotécnica, mitigación de fatiga visual y deslumbramiento",
    ],
    tematica_sst: "Higiene Industrial y Mediciones Ambientales",
    alcanceMetodologico:
      "Medición cuantitativa de iluminancia promedio en puestos de trabajo administrativos y operativos en condiciones diurnas y nocturnas. Cálculo del factor de uniformidad (U0), evaluación de deslumbramiento y contraste según directrices del RETILAP y Res. 2400 de 1979.",
  },
  {
    codigo: "SRV-TEC-PSICO",
    titulo: "Aplicación y Custodia de la Batería de Riesgo Psicosocial (Res. 2764 de 2022)",
    norma: "Resolución 2764 de 2022 / Resolución 2646 de 2008 Mintrabajo",
    perfilProfesional: "Psicólogo con Posgrado en SST y Licencia Vigente (Custodia Exclusiva)",
    horasMinimas: 8,
    tarifaHoraSura: 220000,
    tarifaHoraParticular: 275000,
    requiereEquiposOnac: false,
    certificadoOnacLab: "No aplica (Custodia de Historia Clínica Ocupacional)",
    entregables: [
      "Informe diagnóstico global y por dominios intralaborales (Forma A para jefes y Forma B para operativos)",
      "Evaluación de factores extralaborales y escala de sintomatología de estrés",
      "Documento formal de custodia de cuestionarios individuales bajo reserva médica",
      "Plan de intervención psicosocial y cronograma de seguimiento ante la ARL",
    ],
    tematica_sst: "Riesgo Psicosocial y Clima Laboral Seguro",
    alcanceMetodologico:
      "Aplicación presencial de los instrumentos validados por el Ministerio del Trabajo y la Pontificia Universidad Javeriana bajo los lineamientos de la Resolución 2764 de 2022. Tabulación estadística estandarizada, perfil de riesgo por áreas y sesión de retroalimentación a la alta dirección garantizando la estricta reserva legal.",
  },
  {
    codigo: "SRV-TEC-RES0312",
    titulo: "Auditoría de Estándares Mínimos SG-SST (Resolución 0312 de 2019 / Dec. 1072)",
    norma: "Resolución 0312 de 2019 / Decreto 1072 de 2015",
    perfilProfesional: "Auditor Líder SG-SST con Licencia en SST Vigente",
    horasMinimas: 6,
    tarifaHoraSura: 200000,
    tarifaHoraParticular: 250000,
    requiereEquiposOnac: false,
    certificadoOnacLab: "No aplica",
    entregables: [
      "Matriz de estándares mínimos calificada conforme al ciclo PHVA (7, 21 o 60 estándares)",
      "Informe de auditoría con no conformidades y observaciones de mejora",
      "Plan de mejoramiento inmediato estructurado con evidencias para reporte anual ante Mintrabajo y ARL",
    ],
    tematica_sst: "Consultoría Técnica SG-SST, Higiene y Batería Psicosocial",
    alcanceMetodologico:
      "Auditoría de cumplimiento legal de los estándares mínimos según el tamaño y clase de riesgo de la empresa. Revisión documental, verificación de campo en instalaciones y entrevistas clave para emitir la calificación porcentual oficial y definir las acciones correctivas exigidas por el Ministerio del Trabajo.",
  },
  {
    codigo: "SRV-TEC-EMERG",
    titulo: "Plan de Prevención, Preparación y Respuesta ante Emergencias y Evacuación",
    norma: "Decreto 1072 de 2015 Art. 2.2.4.6.25 / Ley 1523 de 2012",
    perfilProfesional: "Especialista en SST / Consultor en Gestión del Riesgo y Desastres",
    horasMinimas: 8,
    tarifaHoraSura: 190000,
    tarifaHoraParticular: 240000,
    requiereEquiposOnac: false,
    certificadoOnacLab: "No aplica",
    entregables: [
      "Documento del Plan de Emergencias con análisis de vulnerabilidad por colores",
      "Planos arquitectónicos de rutas de evacuación, señalización y puntos de encuentro",
      "Procedimientos Operativos Normalizados (PON) ante incendios, sismos, derrames y emergencias médicas",
      "Estructura del Sistema Comando de Incidentes (SCI) y roles de brigada",
    ],
    tematica_sst: "Trabajo en Equipo y Prevención de Accidentes",
    alcanceMetodologico:
      "Levantamiento de amenazas naturales, tecnológicas y sociales en las sedes de la empresa. Valoración del nivel de riesgo, definición de cadenas de llamadas, conformación de la brigada de emergencias y diseño del plan anual de simulacros.",
  },
  {
    codigo: "SRV-TEC-GTC45",
    titulo: "Matriz de Identificación de Peligros, Evaluación y Valoración de Riesgos (GTC 45)",
    norma: "Guía Técnica Colombiana GTC 45 / Decreto 1072 de 2015",
    perfilProfesional: "Especialista en SST con Licencia Vigente",
    horasMinimas: 6,
    tarifaHoraSura: 185000,
    tarifaHoraParticular: 230000,
    requiereEquiposOnac: false,
    certificadoOnacLab: "No aplica",
    entregables: [
      "Matriz IPEVR en formato digital clasificada por procesos, zonas y cargos",
      "Calificación cuantitativa de probabilidad, deficiencia, exposición y consecuencia",
      "Jerarquía de controles aplicados (Eliminación, Sustitución, Ingeniería, Administrativos y EPP)",
      "Informe técnico de priorización de intervenciones preventivas",
    ],
    tematica_sst: "Ergonomía, Higiene Postural y Seguridad Vial",
    alcanceMetodologico:
      "Inspección técnica de procesos rutinarios y no rutinarios en todas las áreas de la organización. Identificación de factores de riesgo físicos, químicos, biológicos, biomecánicos y de seguridad, aplicando la metodología GTC 45 versión vigente.",
  },
];

export const CATALOGO_TECNICO_HIGIENE: ServicioTecnicoHigiene[] = CATALOGO_TECNICO_PREDETERMINADO;

// ========================================================================================
// EQUIPOS ONAC DE HIGIENE INDUSTRIAL (CARTAGENA)
// ========================================================================================
const EQUIPOS_ONAC_INICIALES: EquipoOnacRegistro[] = [
  {
    id: "EQ-ONAC-01",
    nombre: "Sonómetro Integrador Tipo 2",
    marcaModelo: "Casella CEL-620",
    serial: "SN-849202",
    certificadoOnac: "ONAC-CAL-2025-0841",
    laboratorioAcreditado: "Metrología del Caribe S.A.S. (Acreditación ONAC 19-LAB-012)",
    fechaCalibracion: "2025-02-15",
    fechaVencimiento: "2026-02-15",
    variableMedicion: "Ruido Ocupacional continuo dB(A) / dB(C)",
  },
  {
    id: "EQ-ONAC-02",
    nombre: "Dosímetro Personal de Ruido",
    marcaModelo: "Quest Edge 5",
    serial: "DS-11048",
    certificadoOnac: "ONAC-CAL-2025-0912",
    laboratorioAcreditado: "Laboratorio Metrológico de Colombia ISO 17025",
    fechaCalibracion: "2025-03-10",
    fechaVencimiento: "2026-03-10",
    variableMedicion: "Dosis Acumulada de Ruido % y TWA",
  },
  {
    id: "EQ-ONAC-03",
    nombre: "Luxómetro Digital de Rango Amplio",
    marcaModelo: "Extech HD450",
    serial: "LX-55201",
    certificadoOnac: "ONAC-OPT-2025-0144",
    laboratorioAcreditado: "Metrología Óptica y Luminotécnica Nacional",
    fechaCalibracion: "2025-01-20",
    fechaVencimiento: "2026-01-20",
    variableMedicion: "Iluminancia en Lux y Foot-Candles",
  },
  {
    id: "EQ-ONAC-04",
    nombre: "Calibrador Acústico Pistonófono 94/114 dB",
    marcaModelo: "Cirrus CR:515",
    serial: "CA-90214",
    certificadoOnac: "ONAC-CAL-2025-0402",
    laboratorioAcreditado: "Centro de Calibración Acústica del Caribe",
    fechaCalibracion: "2025-04-18",
    fechaVencimiento: "2026-04-18",
    variableMedicion: "Tono patrón 1000 Hz a 94.0 dB / 114.0 dB",
  },
  {
    id: "EQ-ONAC-05",
    nombre: "Monitor de Estrés Térmico (TGBH)",
    marcaModelo: "Questemp 34",
    serial: "QT-33019",
    certificadoOnac: "ONAC-TER-2024-0730",
    laboratorioAcreditado: "Metrología Térmica Industrial S.A.S.",
    fechaCalibracion: "2024-08-05",
    fechaVencimiento: "2025-08-05",
    variableMedicion: "Índice de Temperatura de Globo y Bulbo Húmedo (°C)",
  },
];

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
  const [norma, setNorma] = useState("Decreto 1072 de 2015 / Res. 0312 de 2019");
  const [perfilProfesional, setPerfilProfesional] = useState("Especialista en SST con Licencia Vigente");
  const [horasMinimas, setHorasMinimas] = useState(4);
  const [tarifaHoraSura, setTarifaHoraSura] = useState(195000);
  const [tarifaHoraParticular, setTarifaHoraParticular] = useState(235000);
  const [alcanceTecnico, setAlcanceTecnico] = useState("");
  const [entregablesText, setEntregablesText] = useState("Informe técnico firmado, Plan de intervención SST");
  const [requiereEquiposOnac, setRequiereEquiposOnac] = useState(false);
  const [isSavingService, setIsSavingService] = useState(false);
  const [feedbackMsg, setFeedbackMsg] = useState<string | null>(null);

  // Filtro de categoría en el catálogo técnico
  const [filtroCategoria, setFiltroCategoria] = useState<string>("TODOS");

  // Combinación de servicios guardados en BD + predeterminados oficiales
  const serviciosGuardados: ServicioTecnicoHigiene[] = catalogoDinamicas
    .filter((row) => row.linea === "TECNICA_HIGIENE")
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
        perfilProfesional: technical.perfil_profesional_requerido ?? "Especialista en SST con Licencia Vigente",
        horasMinimas: (row.duracion_sugerida_min ?? row.duracion_minutos ?? 0) / 60,
        tarifaHoraSura: row.tarifa_hora_sura,
        tarifaHoraParticular: row.tarifa_hora_particular,
        requiereEquiposOnac: Boolean(technical.requiere_equipos_calibrados),
        certificadoOnacLab: "",
        entregables: technical.entregables_documentales ?? ["Informe técnico firmado con Licencia SST"],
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
    if (filtroCategoria === "AUDITORIA_SG") return srv.tematica_sst?.includes("Consultoría") || srv.titulo.includes("Estándares");
    if (filtroCategoria === "EMERGENCIAS") return srv.titulo.includes("Emergencias") || srv.titulo.includes("Brigadas");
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
        throw new Error("Indica tarifas por hora mayores que cero para SURA y Particular.");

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
        requerimientos_empresa: entregables.length ? entregables : ["Informe técnico firmado con Licencia SST"],
        fotos_referencia_urls: [],
        tarifa_hora_sura: tarifaHoraSura,
        tarifa_hora_particular: tarifaHoraParticular,
        perfil_profesional_requerido: perfilProfesional.trim(),
        entregables_documentales: entregables.length ? entregables : ["Informe técnico firmado con Licencia SST"],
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
    if (saved !== null && Number.isFinite(Number(saved))) {
      return Math.min(60, Math.max(0, Number(saved)));
    }
    return 45;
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
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
    } catch {
      // Ignorar parse error
    }
    return EQUIPOS_ONAC_INICIALES;
  });

  const [mostrarFormEquipo, setMostrarFormEquipo] = useState(false);
  const [nuevoEqNombre, setNuevoEqNombre] = useState("");
  const [nuevoEqMarca, setNuevoEqMarca] = useState("");
  const [nuevoEqSerial, setNuevoEqSerial] = useState("");
  const [nuevoEqCertificado, setNuevoEqCertificado] = useState("");
  const [nuevoEqLab, setNuevoEqLab] = useState("");
  const [nuevoEqVencimiento, setNuevoEqVencimiento] = useState("");
  const [nuevoEqVariable, setNuevoEqVariable] = useState("");

  const getEstadoCalibracion = (fechaVencimiento: string) => {
    const today = new Date();
    const venc = new Date(fechaVencimiento);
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

  const handleGuardarNuevoEquipo = (e: React.FormEvent) => {
    e.preventDefault();
    if (!nuevoEqNombre.trim() || !nuevoEqSerial.trim() || !nuevoEqCertificado.trim() || !nuevoEqVencimiento) {
      return;
    }
    const nuevo: EquipoOnacRegistro = {
      id: `EQ-ONAC-${Date.now().toString().slice(-4)}`,
      nombre: nuevoEqNombre.trim(),
      marcaModelo: nuevoEqMarca.trim() || "No especificado",
      serial: nuevoEqSerial.trim(),
      certificadoOnac: nuevoEqCertificado.trim(),
      laboratorioAcreditado: nuevoEqLab.trim() || "Laboratorio Acreditado ONAC",
      fechaCalibracion: new Date().toISOString().slice(0, 10),
      fechaVencimiento: nuevoEqVencimiento,
      variableMedicion: nuevoEqVariable.trim() || "Medición física/química",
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
      {/* BANNER EXPLICATIVO DE LA LÍNEA B */}
      <div
        className="field-group"
        style={{
          background: "linear-gradient(135deg, rgba(0, 51, 160, 0.06), rgba(0, 163, 224, 0.04))",
          padding: "16px 20px",
          borderRadius: "var(--radius-card)",
          border: "1px solid rgba(0, 51, 160, 0.15)",
          marginBottom: 16,
        }}
      >
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", flexWrap: "wrap", gap: 10 }}>
          <div>
            <span className="mono-code" style={{ fontSize: 11, color: "var(--sura-blue)", fontWeight: 800 }}>
              DIRECCIÓN TÉCNICA · CONSULTORÍA LEGAL &amp; HIGIENE INDUSTRIAL (CARTAGENA)
            </span>
            <h1 style={{ fontSize: 18, margin: "4px 0 6px 0", color: "var(--ink-primary)" }}>
              Línea B: Servicios Técnicos Especializados y Normativos
            </h1>
            <p style={{ fontSize: 12.5, color: "var(--ink-secondary)", maxWidth: 860, margin: 0, lineHeight: 1.5 }}>
              A diferencia de las dinámicas experienciales de la <strong>Línea A</strong>, la <strong>Línea B</strong> comprende intervenciones técnico-jurídicas obligatorias por el Ministerio del Trabajo: evaluaciones de estándares mínimos SG-SST (Dec. 1072 / Res. 0312), higiene industrial con equipos certificados ONAC, aplicación formal de la batería psicosocial (Res. 2764) y diseño de planes de emergencia para el sector portuario e industrial.
            </p>
          </div>
          <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
            <span className="status-pill" data-tone="safe">
              Licencia SST Vigente
            </span>
            <span className="status-pill" data-tone="safe">
              Equipos Trazables ONAC
            </span>
          </div>
        </div>
      </div>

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
            <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginBottom: 14 }}>
              {[
                { id: "TODOS", label: "Todos" },
                { id: "HIGIENE_ONAC", label: "🔬 Higiene & Ruido ONAC" },
                { id: "PSICOSOCIAL", label: "🧠 Batería Psicosocial" },
                { id: "AUDITORIA_SG", label: "📋 SG-SST & Res. 0312" },
                { id: "EMERGENCIAS", label: "🚒 Emergencias & Brigadas" },
              ].map((f) => (
                <button
                  key={f.id}
                  type="button"
                  className={`preset-pill ${filtroCategoria === f.id ? "active" : ""}`}
                  onClick={() => setFiltroCategoria(f.id)}
                  style={{ fontSize: 11 }}
                >
                  {f.label}
                </button>
              ))}
            </div>

            {servicios.length === 0 && (
              <p className="text-muted" style={{ padding: "16px 0", textAlign: "center" }}>
                No se encontraron servicios técnicos en esta categoría.
              </p>
            )}

            <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
              {servicios.map((srv) => (
                <div
                  key={srv.codigo}
                  className="timeline-card"
                  style={{
                    borderLeftColor: srv.requiereEquiposOnac ? "var(--sura-blue)" : "#0ea5e9",
                    gap: 8,
                    background: "var(--bg-surface-elevated)",
                    borderRadius: "var(--radius-card)",
                    padding: "14px 16px",
                  }}
                >
                  <div className="flex-between" style={{ alignItems: "flex-start", gap: 10 }}>
                    <div>
                      <span className="mono-code" style={{ fontWeight: 800, color: "var(--sura-blue)", fontSize: 11.5 }}>
                        {srv.codigo} · Mínimo {srv.horasMinimas} {srv.horasMinimas === 1 ? "hora" : "horas"}
                      </span>
                      <h3 style={{ fontSize: 14, margin: "2px 0 0 0", color: "var(--ink-primary)" }}>
                        {srv.titulo}
                      </h3>
                    </div>

                    <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-end", gap: 6 }}>
                      <span
                        className="status-pill"
                        data-tone={srv.requiereEquiposOnac ? "warning" : "safe"}
                        style={{ fontSize: 10.5 }}
                      >
                        {srv.requiereEquiposOnac ? "🔬 Medición ONAC" : "📋 Consultoría Técnica"}
                      </span>

                      {onSelectForCotizador && (
                        <button
                          type="button"
                          className="action-btn-primary"
                          style={{ padding: "4px 10px", fontSize: 11, fontWeight: 700 }}
                          onClick={() => onSelectForCotizador(srv)}
                          title="Llevar automáticamente este servicio al Cotizador Tri-Panel"
                        >
                          Cotizar Servicio →
                        </button>
                      )}
                    </div>
                  </div>

                  <p className="text-muted" style={{ fontSize: 11.5, margin: 0, lineHeight: 1.4 }}>
                    <strong>Marco Normativo:</strong> {srv.norma} <br />
                    <strong>Perfil Exigido:</strong> {srv.perfilProfesional}
                  </p>

                  <div
                    style={{
                      background: "rgba(0,0,0,0.02)",
                      border: "1px solid var(--border-hairline)",
                      borderRadius: 6,
                      padding: "8px 10px",
                      display: "flex",
                      justifyContent: "space-between",
                      fontSize: 11.5,
                      flexWrap: "wrap",
                      gap: 8,
                    }}
                  >
                    <span>
                      Tarifa SURA (0% IVA):{" "}
                      <strong style={{ color: "var(--sura-blue)" }}>
                        {srv.tarifaHoraSura ? `${formatCOPCurrency(srv.tarifaHoraSura)}/h` : "Por definir"}
                      </strong>
                    </span>
                    <span>
                      Tarifa Particular (+19% IVA):{" "}
                      <strong>
                        {srv.tarifaHoraParticular ? `${formatCOPCurrency(srv.tarifaHoraParticular)}/h` : "Por definir"}
                      </strong>
                    </span>
                  </div>

                  {srv.entregables && srv.entregables.length > 0 && (
                    <div style={{ fontSize: 11, color: "var(--ink-muted)", marginTop: 2 }}>
                      <strong>Entregables Formales:</strong>
                      <ul style={{ margin: "4px 0 0 16px", padding: 0 }}>
                        {srv.entregables.map((ent, idx) => (
                          <li key={idx} style={{ marginBottom: 2 }}>{ent}</li>
                        ))}
                      </ul>
                    </div>
                  )}
                </div>
              ))}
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
                    <label className="field-label" htmlFor="srv-tech-tsura">Tarifa Hora SURA (COP, 0% IVA)</label>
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
        <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
          {/* SIMULADOR TÉCNICO RESOLUCIÓN 0312 */}
          <section className="work-panel">
            <div className="panel-header">
              <div>
                <span className="panel-step-badge">NORMA LEGAL · RES. 0312 DE 2019</span>
                <h2 style={{ fontSize: 16, marginTop: 4 }}>Simulador de Estándares Mínimos SG-SST</h2>
              </div>
              <span className="status-pill" data-tone={valoracionRes0312.tone}>
                {valoracionRes0312.severidad}
              </span>
            </div>

            <div className="panel-body">
              {/* SELECTOR DE TAMAÑO DE EMPRESA SEGÚN NORMA */}
              <div className="field-group">
                <label className="field-label" style={{ marginBottom: 6, display: "block" }}>
                  1. Clasificación Legal de la Empresa Cliente
                </label>
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 8 }}>
                  <button
                    type="button"
                    className={`canal-card-btn ${tipoEmpresa === "MICRO_7" ? "active" : ""}`}
                    data-selected={tipoEmpresa === "MICRO_7"}
                    onClick={() => handleTipoEmpresaChange("MICRO_7")}
                    style={{ padding: "8px 10px", textAlign: "left" }}
                  >
                    <strong style={{ fontSize: 12, display: "block" }}>Microempresa</strong>
                    <span style={{ fontSize: 10.5, opacity: 0.85 }}>≤ 10 trab. (Riesgo I-III)</span>
                    <span className="mono-code" style={{ fontSize: 10, display: "block", marginTop: 4, color: "var(--sura-blue)" }}>
                      7 Estándares
                    </span>
                  </button>

                  <button
                    type="button"
                    className={`canal-card-btn ${tipoEmpresa === "PEQUENA_21" ? "active" : ""}`}
                    data-selected={tipoEmpresa === "PEQUENA_21"}
                    onClick={() => handleTipoEmpresaChange("PEQUENA_21")}
                    style={{ padding: "8px 10px", textAlign: "left" }}
                  >
                    <strong style={{ fontSize: 12, display: "block" }}>Pequeña Empresa</strong>
                    <span style={{ fontSize: 10.5, opacity: 0.85 }}>11-50 trab. (Riesgo I-III)</span>
                    <span className="mono-code" style={{ fontSize: 10, display: "block", marginTop: 4, color: "var(--sura-blue)" }}>
                      21 Estándares
                    </span>
                  </button>

                  <button
                    type="button"
                    className={`canal-card-btn ${tipoEmpresa === "GRANDE_60" ? "active" : ""}`}
                    data-selected={tipoEmpresa === "GRANDE_60"}
                    onClick={() => handleTipoEmpresaChange("GRANDE_60")}
                    style={{ padding: "8px 10px", textAlign: "left" }}
                  >
                    <strong style={{ fontSize: 12, display: "block" }}>Mediana/Grande</strong>
                    <span style={{ fontSize: 10.5, opacity: 0.85 }}>&gt; 50 trab. o Riesgo IV-V</span>
                    <span className="mono-code" style={{ fontSize: 10, display: "block", marginTop: 4, color: "var(--sura-blue)" }}>
                      60 Estándares
                    </span>
                  </button>
                </div>
              </div>

              {/* SLIDER DE ESTÁNDARES CUMPLIDOS */}
              <div className="field-group" style={{ marginTop: 14 }}>
                <div className="field-label" style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                  <span>Estándares Cumplidos Verificados:</span>
                  <strong style={{ fontSize: 15, color: "var(--sura-blue)" }}>
                    {estandarCumplidos} de {maxEstandares} ({puntajeRes0312}%)
                  </strong>
                </div>

                <input
                  type="range"
                  className="ergonomic-slider"
                  min={0}
                  max={maxEstandares}
                  step={1}
                  value={estandarCumplidos}
                  onChange={(e) => handleSliderChange(Number(e.target.value))}
                />

                <div className="quick-presets-row" style={{ marginTop: 8 }}>
                  <span className="presets-label">Rápidos:</span>
                  {(tipoEmpresa === "MICRO_7"
                    ? [0, 3, 5, 7]
                    : tipoEmpresa === "PEQUENA_21"
                    ? [0, 10, 15, 21]
                    : [0, 20, 40, 55, 60]
                  ).map((val) => (
                    <button
                      key={val}
                      type="button"
                      className={`preset-pill ${estandarCumplidos === val ? "active" : ""}`}
                      onClick={() => handleSliderChange(val)}
                    >
                      {val}
                    </button>
                  ))}
                </div>
              </div>

              {/* DICTAMEN OFICIAL MINTRABAJO */}
              <div
                className="doc-section"
                style={{
                  background: "var(--bg-surface-elevated)",
                  borderRadius: "var(--radius-card)",
                  padding: "14px 16px",
                  border: "1px solid var(--border-hairline)",
                  marginTop: 12,
                }}
              >
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                  <h4 style={{ margin: 0, fontSize: 13 }}>Dictamen Normativo Oficial (Art. 27 Res. 0312)</h4>
                  <span className="status-pill" data-tone={valoracionRes0312.tone}>
                    {valoracionRes0312.nivel}
                  </span>
                </div>

                <p style={{ fontSize: 12, color: "var(--ink-secondary)", margin: "8px 0 0 0", lineHeight: 1.5 }}>
                  {valoracionRes0312.dictamen}
                </p>

                <div
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    fontSize: 11.5,
                    marginTop: 10,
                    paddingTop: 8,
                    borderTop: "1px solid var(--border-hairline)",
                    color: "var(--ink-muted)",
                  }}
                >
                  <span>Plazo de reporte ARL: <strong>{valoracionRes0312.plazoArl}</strong></span>
                  {onSelectForCotizador && (
                    <button
                      type="button"
                      className="auth-inline-link"
                      style={{ fontSize: 11.5, fontWeight: 700 }}
                      onClick={() => {
                        const auditServ =
                          todosLosServicios.find((s) => s.codigo === "SRV-TEC-RES0312") ||
                          CATALOGO_TECNICO_PREDETERMINADO[3];
                        onSelectForCotizador(auditServ);
                      }}
                    >
                      Cotizar Auditoría / Regularización SG-SST →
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
                <span className="panel-step-badge">HIGIENE AMBIENTAL · TRAZABILIDAD ONAC</span>
                <h2 style={{ fontSize: 16, marginTop: 4 }}>Control de Equipos Calibrados</h2>
              </div>
              <button
                type="button"
                className="action-btn-outline"
                style={{ fontSize: 11, padding: "3px 8px" }}
                onClick={() => setMostrarFormEquipo(!mostrarFormEquipo)}
              >
                {mostrarFormEquipo ? "Cerrar" : "+ Añadir Equipo"}
              </button>
            </div>

            <div className="panel-body">
              {/* FORMULARIO RÁPIDO PARA REGISTRAR EQUIPO */}
              {mostrarFormEquipo && (
                <form
                  onSubmit={handleGuardarNuevoEquipo}
                  style={{
                    background: "var(--bg-surface-elevated)",
                    padding: 12,
                    borderRadius: 8,
                    border: "1px solid var(--border-subtle)",
                    marginBottom: 12,
                    display: "flex",
                    flexDirection: "column",
                    gap: 8,
                  }}
                >
                  <strong style={{ fontSize: 12 }}>Registrar Instrumento de Medición ONAC</strong>
                  <div className="grid-two-columns" style={{ gap: 8 }}>
                    <input
                      type="text"
                      className="input-text"
                      placeholder="Nombre del equipo (ej. Luxómetro)"
                      value={nuevoEqNombre}
                      onChange={(e) => setNuevoEqNombre(e.target.value)}
                      required
                    />
                    <input
                      type="text"
                      className="input-text"
                      placeholder="Marca y Modelo (ej. Extech HD450)"
                      value={nuevoEqMarca}
                      onChange={(e) => setNuevoEqMarca(e.target.value)}
                    />
                  </div>
                  <div className="grid-two-columns" style={{ gap: 8 }}>
                    <input
                      type="text"
                      className="input-text"
                      placeholder="Serial de Fábrica"
                      value={nuevoEqSerial}
                      onChange={(e) => setNuevoEqSerial(e.target.value)}
                      required
                    />
                    <input
                      type="text"
                      className="input-text"
                      placeholder="N° Certificado ONAC"
                      value={nuevoEqCertificado}
                      onChange={(e) => setNuevoEqCertificado(e.target.value)}
                      required
                    />
                  </div>
                  <div className="grid-two-columns" style={{ gap: 8 }}>
                    <input
                      type="text"
                      className="input-text"
                      placeholder="Laboratorio Acreditado"
                      value={nuevoEqLab}
                      onChange={(e) => setNuevoEqLab(e.target.value)}
                    />
                    <div>
                      <label style={{ fontSize: 10.5, color: "var(--ink-secondary)", display: "block" }}>
                        Fecha de Vencimiento de Calibración
                      </label>
                      <input
                        type="date"
                        className="input-text"
                        value={nuevoEqVencimiento}
                        onChange={(e) => setNuevoEqVencimiento(e.target.value)}
                        required
                      />
                    </div>
                  </div>
                  <input
                    type="text"
                    className="input-text"
                    placeholder="Variable de Medición (ej. Nivel sonoro en dB)"
                    value={nuevoEqVariable}
                    onChange={(e) => setNuevoEqVariable(e.target.value)}
                  />
                  <button type="submit" className="action-btn-primary" style={{ fontSize: 11, padding: "6px 12px" }}>
                    Guardar Instrumento ONAC
                  </button>
                </form>
              )}

              {/* TABLA CON SEMÁFORO DE VENCIMIENTO */}
              <div className="table-touch-container" tabIndex={0} role="region" aria-label="Equipos de higiene industrial">
                <table className="financial-breakdown-table">
                  <thead>
                    <tr>
                      <th>Instrumento / Marca</th>
                      <th>Serial / Certificado ONAC</th>
                      <th>Estado de Calibración</th>
                      <th>Acción</th>
                    </tr>
                  </thead>
                  <tbody>
                    {equiposOnac.length === 0 ? (
                      <tr>
                        <td colSpan={4}>No hay equipos registrados.</td>
                      </tr>
                    ) : (
                      equiposOnac.map((eq) => {
                        const semaforo = getEstadoCalibracion(eq.fechaVencimiento);
                        return (
                          <tr key={eq.id}>
                            <td>
                              <strong>{eq.nombre}</strong>
                              <small style={{ display: "block", color: "var(--ink-muted)", fontSize: 10.5 }}>
                                {eq.marcaModelo} · {eq.variableMedicion}
                              </small>
                            </td>
                            <td>
                              <span className="mono-code" style={{ fontSize: 11 }}>{eq.serial}</span>
                              <small style={{ display: "block", color: "var(--ink-secondary)", fontSize: 10.5 }}>
                                Cert: {eq.certificadoOnac}
                              </small>
                              <small style={{ display: "block", color: "var(--ink-muted)", fontSize: 10 }}>
                                {eq.laboratorioAcreditado}
                              </small>
                            </td>
                            <td>
                              <span className="status-pill" data-tone={semaforo.tone} style={{ fontSize: 10.5 }}>
                                {semaforo.badge}
                              </span>
                              <small style={{ display: "block", color: "var(--ink-muted)", fontSize: 10, marginTop: 2 }}>
                                Vence: {eq.fechaVencimiento}
                              </small>
                            </td>
                            <td>
                              <button
                                type="button"
                                className="action-btn-outline"
                                style={{ padding: "2px 6px", fontSize: 10 }}
                                onClick={() => handleEliminarEquipo(eq.id)}
                                title="Eliminar instrumento de la lista"
                              >
                                ✕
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
