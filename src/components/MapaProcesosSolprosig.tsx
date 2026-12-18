// ========================================================================================
// MAPA DE PROCESOS SOLPROSIG (ARQUITECTURA DE PROCESOS ISO 9001 / ISO 45001 SST)
// ========================================================================================
// Interfaz interactiva ejecutiva que replica el Mapa de Procesos oficial de SOLPROSIG:
// - ENTRADAS (Izquierda): Contexto, Requisitos, Necesidades de Partes Interesadas.
// - PROCESOS ESTRATÉGICOS (Superior): Gestión Estratégica y Comercial, Gestión de Mejora.
// - PROCESOS MISIONALES / OPERATIVOS (Centro): Prestación de Servicios (Línea A Lúdica / Línea B Técnica).
// - PROCESOS DE APOYO (Inferior): Gestión Administrativa (Operaciones/Logística) y Gestión Humana (Facilitadores/PILA).
// - SALIDAS (Derecha): Productos y Servicios, Resultados, Satisfacción del Cliente (SURA / Particulares).
// Al hacer clic en cualquier proceso o nodo, se abre el panel interactivo de gestión con métricas en tiempo real.
// ========================================================================================

import { DailyHistory } from "./DailyHistory";
import { protectEditor } from "../services/moduleHistory";
import React, { useState, useEffect, useRef, FC } from "react";
import { appStorage as localStorage } from "../lib/accountStorage";
import { RolSistema } from "../types/enterprise";
import { canAccessModule, normalizeRole } from "../../supabase/functions/_shared/accessControl.ts";

export type ProcesoSolprosigId =
  | "ESTRATEGICA_COMERCIAL"
  | "MEJORA_CONTINUA"
  | "PRESTACION_SERVICIOS"
  | "ADMINISTRATIVA"
  | "HUMANA"
  | "CONTEXTO"
  | "REQUISITOS"
  | "PARTES_INTERESADAS"
  | "PRODUCTOS_SERVICIOS"
  | "RESULTADOS"
  | "SATISFACCION";

export interface MapaProcesosMetrics {
  lineaACount: number;
  lineaBCount: number;
  arlCount: number;
  particularCount: number;
  arlDistintasCount: number;
  pdfsGeneradosCount: number;
  despachadasCount: number;
  aprobadasCount: number;
  facilitadoresTotal: number;
  facilitadoresHabilitados: number;
  zonasTransporteCount: number;
  catalogoInsumosCount: number;
  actividadesAgendadasCount: number;
  actividadesCompletadasCount: number;
  paquetesRadicadosCount: number;
  catalogoServiciosCount: number;
  distanciaMediaLevenshtein: number | null;
}

interface ProcessObjective {
  id: string;
  texto: string;
  meta: string;
  cumplido: boolean;
}

const OBJECTIVES_STORAGE_KEY = "siggy_process_objectives_v1";
type ObjectiveGroups = Record<string, ProcessObjective[]>;
function readObjectives(): ObjectiveGroups {
  const raw = localStorage.getItem(OBJECTIVES_STORAGE_KEY);
  const groups = raw === null ? {} : JSON.parse(raw);
  if (!groups || typeof groups !== "object" || Array.isArray(groups) ||
      !Object.values(groups).every(rows => Array.isArray(rows) && rows.every(row =>
        typeof row?.id === "string" && typeof row.texto === "string")))
    throw new Error("Revisa los objetivos guardados antes de hacer cambios.");
  return groups;
}

interface MapaProcesosSolprosigProps {
  onNavigateToModule: (moduleKey: string) => void;
  cotizacionesCount: number;
  facilitadoresBloqueadosCount: number;
  ordenesLogisticaCount: number;
  trainingDiffsCount: number;
  currentRole: RolSistema;
  metrics?: MapaProcesosMetrics;
}

interface ProcessDetailInfo {
  id: ProcesoSolprosigId;
  categoria: "ESTRATEGICO" | "MISIONAL" | "APOYO" | "ENTRADA" | "SALIDA";
  titulo: string;
  subtitulo: string;
  lider: string;
  normativa: string;
  descripcion: string;
  kpis: Array<{ etiqueta: string; valor: string; tono?: "safe" | "warning" | "danger" | "blue" }>;
  actividadesClave: string[];
  acciones: Array<{ label: string; action: () => void; isPrimary?: boolean; targetModule?: string }>;
}

export const MapaProcesosSolprosig: FC<MapaProcesosSolprosigProps> = ({
  onNavigateToModule,
  cotizacionesCount,
  facilitadoresBloqueadosCount,
  ordenesLogisticaCount,
  trainingDiffsCount,
  currentRole,
  metrics,
}) => {
  const normalizedRole = normalizeRole(currentRole) ?? "ludica_vivencial";
  const canEditObjectives =
    normalizedRole === "gerencia_general" ||
    normalizedRole === "admin_operaciones";
  const [selectedProcess, setSelectedProcess] = useState<ProcesoSolprosigId | null>(null);
  const [objectivesByProcess, setObjectivesByProcess] = useState<ObjectiveGroups>(() => {
    try { return readObjectives(); } catch { return {}; }
  });
  const [objectiveError, setObjectiveError] = useState("");
  const [newObjectiveText, setNewObjectiveText] = useState("");
  const [newObjectiveMeta, setNewObjectiveMeta] = useState("");
  const drawerRef = useRef<HTMLElement>(null);
  const isDrawerOpen = selectedProcess !== null;

  useEffect(() => {
    setNewObjectiveText("");
    setNewObjectiveMeta("");
    setObjectiveError("");
  }, [selectedProcess]);

  function changeObjectives(processId: ProcesoSolprosigId, change: (rows: ProcessObjective[]) => ProcessObjective[]) {
    let latest: ObjectiveGroups;
    try { latest = readObjectives(); }
    catch { throw new Error("No se pudieron leer los objetivos guardados. Se conservan sin cambios."); }
    const next = { ...latest, [processId]: change(latest[processId] ?? []) };
    try { localStorage.setItem(OBJECTIVES_STORAGE_KEY, JSON.stringify(next)); }
    catch { throw new Error("No se pudo guardar el objetivo. Comprueba el espacio y los permisos del navegador."); }
    setObjectivesByProcess(next);
    setObjectiveError("");
  }
  function showObjectiveError(cause: unknown) {
    setObjectiveError(cause instanceof Error ? cause.message : "No se pudo guardar el cambio.");
  }

  const handleAddObjective = (e: React.FormEvent) => {
    e.preventDefault();
    if (!canEditObjectives || !selectedProcess || !newObjectiveText.trim()) return;
    const created: ProcessObjective = {
      id: crypto.randomUUID(),
      texto: newObjectiveText.trim(),
      meta: newObjectiveMeta.trim(),
      cumplido: false,
    };
    try {
      changeObjectives(selectedProcess, rows => [...rows, created]);
      setNewObjectiveText("");
      setNewObjectiveMeta("");
    } catch (cause) { showObjectiveError(cause); }
  };

  const handleToggleObjective = (processId: ProcesoSolprosigId, id: string) => {
    if (!canEditObjectives) return;
    try {
      changeObjectives(processId, rows => {
        const previous = objectivesByProcess[processId]?.find(row => row.id === id);
        const latest = rows.find(row => row.id === id);
        if (!latest || latest.cumplido !== previous?.cumplido)
          throw new Error("El objetivo cambió en otra ventana. Actualiza la página.");
        return rows.map(row => row.id === id ? {...row, cumplido: !row.cumplido} : row);
      });
    } catch (cause) { showObjectiveError(cause); }
  };

  const handleDeleteObjective = async (processId: ProcesoSolprosigId, id: string) => {
    const objective = objectivesByProcess[processId]?.find(row => row.id === id);
    if (!objective || !canEditObjectives) return;
    try {
      await protectEditor("objectives:" + processId,objective.texto,objective);
      changeObjectives(processId, rows => {
        if (JSON.stringify(rows.find(row => row.id === id)) !== JSON.stringify(objective))
          throw new Error("El objetivo cambió en otra ventana. Actualiza antes de eliminarlo.");
        return rows.filter(row => row.id !== id);
      });
    } catch (cause) { showObjectiveError(cause); }
  };

  useEffect(() => {
    if (!isDrawerOpen) return;
    const trigger = document.activeElement as HTMLElement | null;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    drawerRef.current?.querySelector<HTMLButtonElement>("button")?.focus();
    const trapFocus = (event: KeyboardEvent) => {
      if (event.key !== "Tab") return;
      const controls = drawerRef.current?.querySelectorAll<HTMLElement>(
        'button:not(:disabled), a[href], input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex="0"]',
      );
      if (!controls?.length) return;
      const first = controls[0];
      const last = controls[controls.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };
    document.addEventListener("keydown", trapFocus);
    return () => {
      document.body.style.overflow = previousOverflow;
      document.removeEventListener("keydown", trapFocus);
      trigger?.focus();
    };
  }, [isDrawerOpen]);

  // Accesibilidad de teclado: Tecla Escape cierra el drawer de detalle
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setSelectedProcess(null);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, []);

  const m: MapaProcesosMetrics = metrics ?? {
    lineaACount: 0,
    lineaBCount: 0,
    arlCount: 0,
    particularCount: 0,
    arlDistintasCount: 0,
    pdfsGeneradosCount: 0,
    despachadasCount: 0,
    aprobadasCount: 0,
    facilitadoresTotal: facilitadoresBloqueadosCount,
    facilitadoresHabilitados: 0,
    zonasTransporteCount: 0,
    catalogoInsumosCount: 0,
    actividadesAgendadasCount: 0,
    actividadesCompletadasCount: 0,
    paquetesRadicadosCount: 0,
    catalogoServiciosCount: 0,
    distanciaMediaLevenshtein: null,
  };
  const approvalRatePct =
    cotizacionesCount > 0
      ? `${Math.round((m.aprobadasCount / cotizacionesCount) * 100)}% (${m.aprobadasCount}/${cotizacionesCount})`
      : "0% (0/0)";

  const processDetails: Record<ProcesoSolprosigId, ProcessDetailInfo> = {
    ESTRATEGICA_COMERCIAL: {
      id: "ESTRATEGICA_COMERCIAL",
      categoria: "ESTRATEGICO",
      titulo: "Gestión Estratégica y Comercial",
      subtitulo: "Dirección, Convenios Multi-ARL, Regla Fiscal y Firewall Comercial",
      lider: "Dirección General & Estratégica",
      normativa: "ISO 9001:2015 Numeral 5 y 8.2 / Acuerdos Multi-ARL",
      descripcion:
        "Define el direccionamiento estratégico, convenios con ARL (SURA y otras aseguradoras configurables) y clientes particulares. Garantiza el Firewall Comercial Cero-Precios en Salida 1A y la regla fiscal del 0% IVA en intermediación ARL frente al 19% en particulares.",
      kpis: [
        { etiqueta: "Cotizaciones Emitidas", valor: `${cotizacionesCount} vigentes`, tono: "blue" },
        { etiqueta: "Convenios ARL vs Particular", valor: `${m.arlCount} ARL · ${m.particularCount} Part.`, tono: "safe" },
        { etiqueta: "PDFs Listos (1A + 1B)", valor: `${m.pdfsGeneradosCount} de ${cotizacionesCount}`, tono: m.pdfsGeneradosCount > 0 ? "safe" : "warning" },
      ],
      actividadesClave: [
        "Planificación estratégica anual y fijación de objetivos por proceso.",
        "Aprobación de tarifas paramétricas y zonas de transporte.",
        "Auditoría comercial de propuestas emitidas y despacho dual.",
        "Gobernanza del modelo de IA Google Gemini y base de conocimiento.",
      ],
      acciones: [
        {
          label: "Abrir Cotizador 3 Paneles",
          action: () => onNavigateToModule("COTIZADOR_TRI_PANEL"),
          isPrimary: true,
          targetModule: "COTIZADOR_TRI_PANEL",
        },
        {
          label: "Ver Gobernanza de IA",
          action: () => onNavigateToModule("DIRECCION_GOBERNANZA_RAG"),
          targetModule: "DIRECCION_GOBERNANZA_RAG",
        },
      ],
    },

    MEJORA_CONTINUA: {
      id: "MEJORA_CONTINUA",
      categoria: "ESTRATEGICO",
      titulo: "Gestión de Mejora",
      subtitulo: "Innovación, Memoria Cognitiva Few-Shot y Calidad Continua",
      lider: "Equipo Directivo / Agente Google Gemini",
      normativa: "ISO 9001:2015 Numeral 10 / ISO 45001 Numeral 10 (Mejora Continua)",
      descripcion:
        "Monitorea las oportunidades de mejora a través de la retroalimentación de clientes, auditorías y la distancia de Levenshtein entre borradores generados por la IA y las versiones ajustadas por el equipo.",
      kpis: [
        { etiqueta: "Ajustes de Aprendizaje (Diffs)", valor: `${trainingDiffsCount} registros`, tono: "safe" },
        {
          etiqueta: "Distancia Media Levenshtein",
          valor: m.distanciaMediaLevenshtein !== null ? `${m.distanciaMediaLevenshtein.toFixed(1)} chars` : "0 ajustes",
          tono: "blue",
        },
        { etiqueta: "Tasa de Aprobación", valor: approvalRatePct, tono: "safe" },
      ],
      actividadesClave: [
        "Análisis de desviaciones y lecciones aprendidas en campo.",
        "Bucle de reentrenamiento continuo Few-Shot para el modelo de IA.",
        "Cierre de hallazgos de auditoría y acciones correctivas.",
        "Seguimiento a propuestas aprobadas y despachadas.",
      ],
      acciones: [
        {
          label: "Consultar Memoria Few-Shot (Diffs)",
          action: () => onNavigateToModule("DIRECCION_GOBERNANZA_RAG"),
          isPrimary: true,
          targetModule: "DIRECCION_GOBERNANZA_RAG",
        },
      ],
    },

    PRESTACION_SERVICIOS: {
      id: "PRESTACION_SERVICIOS",
      categoria: "MISIONAL",
      titulo: "Prestación de Servicios",
      subtitulo: "Línea A (Lúdica Vivencial) y Línea B (Operación Técnica y Económica)",
      lider: "Líder Pedagógico Vivencial & Dirección Técnica SST",
      normativa: "Decreto 1072 de 2015 / Res. 0312 de 2019 / Flujo Proyecto -> Presupuesto -> Pago",
      descripcion:
        "El núcleo operativo de SOLPROSIG: las propuestas aceptadas pasan a proyectos con presupuesto operativo, asignación de facilitadores o consultores con su tarifa pactada, control de ejecución y liquidación económica completa.",
      kpis: [
        { etiqueta: "Línea A (Lúdica)", valor: `${m.lineaACount} cotizaciones`, tono: "safe" },
        { etiqueta: "Línea B (Técnica)", valor: `${m.lineaBCount} cotizaciones`, tono: "blue" },
        { etiqueta: "Catálogo Base (RAG)", valor: `${m.catalogoServiciosCount} experiencias`, tono: "safe" },
      ],
      actividadesClave: [
        "Propuesta -> Aceptación -> Proyecto -> Presupuesto -> Compras, pagos y operación.",
        "Estructuración de cronogramas minuto a minuto y material pedagógico.",
        "Asignación de consultores/facilitadores con tarifa por hora y seguimiento de ejecución.",
        "Generación dual de documentos: Salida 1A (Empresa) y Salida 1B (ARL / Económica).",
      ],
      acciones: [
        {
          label: "Abrir Cotizador Tri-Panel",
          action: () => onNavigateToModule("COTIZADOR_TRI_PANEL"),
          isPrimary: true,
          targetModule: "COTIZADOR_TRI_PANEL",
        },
        {
          label: normalizedRole === "tecnica_higiene" ? "Agenda Operativa SST" : "Estudio Pedagógico Línea A (Lúdica)",
          action: () => onNavigateToModule("LUDICA_ESTUDIO_PEDAGOGICO"),
          targetModule: "LUDICA_ESTUDIO_PEDAGOGICO",
        },
        {
          label: "Operación Técnica y Económica (Línea B)",
          action: () => onNavigateToModule("TECNICA_CONSULTORIA_SST"),
          targetModule: "TECNICA_CONSULTORIA_SST",
        },
        {
          label: "Lotes Masivos ARL",
          action: () => onNavigateToModule("BATCH_MASIVO_SURA"),
          targetModule: "BATCH_MASIVO_SURA",
        },
      ],
    },

    ADMINISTRATIVA: {
      id: "ADMINISTRATIVA",
      categoria: "APOYO",
      titulo: "Gestión Administrativa",
      subtitulo: "Logística Domicilio, Bodega, Compras, Transporte y Auditoría",
      lider: "Coordinación de Operaciones & Logística",
      normativa: "ISO 9001 Numeral 7.1.3 (Infraestructura) y 8.4 (Control de Proveedores)",
      descripcion:
        "Controla el presupuesto de compras e insumos, el inventario tecnológico, las tarifas paramétricas de transporte por municipio y la auditoría de cuentas de cobro y paquetes documentales.",
      kpis: [
        { etiqueta: "Órdenes Logísticas", valor: `${ordenesLogisticaCount} registradas`, tono: "blue" },
        { etiqueta: "Zonas de Transporte", valor: `${m.zonasTransporteCount} configuradas`, tono: "safe" },
        { etiqueta: "Insumos en Bodega", valor: `${m.catalogoInsumosCount} referencias`, tono: "safe" },
      ],
      actividadesClave: [
        "Asignación automática de tarifas de transporte fijo por municipio.",
        "Planeación de compras con IA, despacho de insumos y control de inventario.",
        "Auditoría de cuentas de cobro y consolidación de paquetes documentales.",
        "Seguimiento a pagos y conciliación presupuestal por proyecto.",
      ],
      acciones: [
        {
          label: "Abrir Módulo de Operaciones & Auditoría",
          action: () => onNavigateToModule("OPERACIONES_PILA_AUDITORIA"),
          isPrimary: true,
          targetModule: "OPERACIONES_PILA_AUDITORIA",
        },
        {
          label: "Ver Logística, Bodega & Transporte",
          action: () => onNavigateToModule("LOGISTICA_TRANSPORTE"),
          targetModule: "LOGISTICA_TRANSPORTE",
        },
      ],
    },

    HUMANA: {
      id: "HUMANA",
      categoria: "APOYO",
      titulo: "Gestión Humana",
      subtitulo: "Facilitadores, Consultores, Verificación PILA y Accesos",
      lider: "Mesa de Control & Coordinación de Talento",
      normativa: "Decreto 1072 de 2015 Art. 2.2.4.6.8 / Ley 1562 de 2012 (Seguridad Social)",
      descripcion:
        "Administra el talento operativo y técnico, sus cuentas de acceso y el candado preventivo de seguridad social: ningún facilitador es habilitado para campo sin planilla PILA vigente verificada.",
      kpis: [
        {
          etiqueta: "Pendientes de PILA",
          valor: facilitadoresBloqueadosCount > 0 ? `${facilitadoresBloqueadosCount} bloqueado(s)` : "0 bloqueados",
          tono: facilitadoresBloqueadosCount > 0 ? "danger" : "safe",
        },
        {
          etiqueta: "Talento Habilitado",
          valor: `${m.facilitadoresHabilitados} de ${m.facilitadoresTotal}`,
          tono: m.facilitadoresHabilitados > 0 ? "safe" : "warning",
        },
        {
          etiqueta: "Actividades Agendadas",
          valor: `${m.actividadesAgendadasCount} activas`,
          tono: "blue",
        },
      ],
      actividadesClave: [
        "Recepción y validación OCR de planillas integradas de liquidación (PILA).",
        "Control del candado de habilitación antes de agendar actividades.",
        "Administración de cuentas, roles y vinculación de perfiles.",
        "Recepción de actas firmadas, evidencias y radicación de cuentas de cobro.",
      ],
      acciones: [
        {
          label: "Abrir Portal del Facilitador Externo",
          action: () => onNavigateToModule("FACILITADOR_PORTAL"),
          isPrimary: true,
          targetModule: "FACILITADOR_PORTAL",
        },
        {
          label: "Revisar Auditoría de PILA",
          action: () => onNavigateToModule("OPERACIONES_PILA_AUDITORIA"),
          targetModule: "OPERACIONES_PILA_AUDITORIA",
        },
        {
          label: "Administrar Usuarios y Accesos",
          action: () => onNavigateToModule("USUARIOS_ACCESOS"),
          targetModule: "USUARIOS_ACCESOS",
        },
      ],
    },

    CONTEXTO: {
      id: "CONTEXTO",
      categoria: "ENTRADA",
      titulo: "Contexto de la Organización",
      subtitulo: "Marco Legal Colombiano SST, Dinámica Industrial y Riesgos Laborales",
      lider: "Gerencia y Asesoría Jurídica SST",
      normativa: "ISO 9001:2015 Numeral 4.1 / Decreto 1072 / Res. 0312",
      descripcion:
        "Comprensión del entorno industrial, requisitos legales cambiantes del Ministerio del Trabajo y políticas de prevención del riesgo de múltiples ARL y empresas clientes.",
      kpis: [
        { etiqueta: "ARL / Canales Activos", valor: `${m.arlDistintasCount} registrados`, tono: "safe" },
        { etiqueta: "Catálogo Vigente", valor: `${m.catalogoServiciosCount} servicios`, tono: "blue" },
      ],
      actividadesClave: [
        "Monitoreo de actualizaciones regulatorias en riesgos laborales.",
        "Adaptación de propuestas a requisitos normativos de cada ARL y empresa.",
      ],
      acciones: [
        { label: "Ir a Prestación de Servicios", action: () => setSelectedProcess("PRESTACION_SERVICIOS"), isPrimary: true },
      ],
    },

    REQUISITOS: {
      id: "REQUISITOS",
      categoria: "ENTRADA",
      titulo: "Requisitos del Cliente y del Servicio",
      subtitulo: "Pliegos Técnicos, Aforos, Espacios y Necesidades de Prevención",
      lider: "Gestores ARL / Empresas Usuarias",
      normativa: "ISO 9001:2015 Numeral 8.2",
      descripcion:
        "Captura formal de requerimientos específicos de las empresas usuarias y órdenes de servicio emitidas por gestores ARL o clientes directos (temáticas, aforo, fechas, horarios y ubicación).",
      kpis: [
        { etiqueta: "Solicitudes Registradas", valor: `${cotizacionesCount} propuestas`, tono: "blue" },
        { etiqueta: "Por Convenio ARL", valor: `${m.arlCount} ARL · ${m.particularCount} Part.`, tono: "safe" },
      ],
      actividadesClave: [
        "Recepción de solicitudes individuales en Cotizador o importación masiva por lotes ARL.",
        "Validación de aforos, disponibilidad de espacios, ubicación y logística requerida.",
      ],
      acciones: [
        { label: "Cargar Lote de Requisitos ARL", action: () => onNavigateToModule("BATCH_MASIVO_SURA"), isPrimary: true, targetModule: "BATCH_MASIVO_SURA" },
        { label: "Cotizar Requisito Nuevo", action: () => onNavigateToModule("COTIZADOR_TRI_PANEL"), targetModule: "COTIZADOR_TRI_PANEL" },
      ],
    },

    PARTES_INTERESADAS: {
      id: "PARTES_INTERESADAS",
      categoria: "ENTRADA",
      titulo: "Requisitos y Necesidades de Partes Interesadas",
      subtitulo: "ARL Convenio, Empresas Usuarias, Facilitadores, Consultores y Proveedores",
      lider: "Gerencia y Calidad",
      normativa: "ISO 9001 Numeral 4.2 / ISO 45001 Numeral 4.2",
      descripcion:
        "Mapeo de expectativas y acuerdos con cada actor de la cadena de valor: separación de precios en entregas ARL, pagos claros a consultores y facilitadores, y trazabilidad ante auditorías.",
      kpis: [
        { etiqueta: "Talento Registrado", valor: `${m.facilitadoresTotal} personas`, tono: "safe" },
        { etiqueta: "Habilitados al Día", valor: `${m.facilitadoresHabilitados} activos`, tono: m.facilitadoresHabilitados > 0 ? "safe" : "warning" },
      ],
      actividadesClave: [
        "Alineación con protocolos de confidencialidad y separación técnica/económica.",
        "Garantía de liquidación clara y puntualidad de pagos con consultores y facilitadores.",
      ],
      acciones: [
        { label: "Revisar Auditoría Operativa", action: () => onNavigateToModule("OPERACIONES_PILA_AUDITORIA"), isPrimary: true, targetModule: "OPERACIONES_PILA_AUDITORIA" },
      ],
    },

    PRODUCTOS_SERVICIOS: {
      id: "PRODUCTOS_SERVICIOS",
      categoria: "SALIDA",
      titulo: "Productos y Servicios Entregados",
      subtitulo: "Documentos 1A / 1B, Proyectos Técnicos, Ejecuciones y Kits",
      lider: "Dirección Técnica, Pedagógica y Operaciones",
      normativa: "ISO 9001 Numeral 8.5 (Producción y Provisión del Servicio)",
      descripcion:
        "Entregables formales de cada ciclo: propuestas PDF (Salida 1A metodológica sin precios y Salida 1B económica), proyectos activos con presupuesto, actividades ejecutadas en agenda y kits despachados.",
      kpis: [
        { etiqueta: "PDFs Listos (1A + 1B)", valor: `${m.pdfsGeneradosCount} de ${cotizacionesCount}`, tono: m.pdfsGeneradosCount > 0 ? "safe" : "warning" },
        { etiqueta: "Propuestas Despachadas", valor: `${m.despachadasCount} enviadas`, tono: "blue" },
        { etiqueta: "Órdenes de Insumos", valor: `${ordenesLogisticaCount} órdenes`, tono: "safe" },
      ],
      actividadesClave: [
        "Emisión y guardado de documentos PDF oficiales (Salida 1A y Salida 1B).",
        "Conversión de propuestas aceptadas en proyectos con presupuesto, compras y pagos.",
      ],
      acciones: [
        { label: "Abrir Cotizador y PDFs", action: () => onNavigateToModule("COTIZADOR_TRI_PANEL"), isPrimary: true, targetModule: "COTIZADOR_TRI_PANEL" },
        { label: "Ir a Proyectos Técnicos", action: () => onNavigateToModule("TECNICA_CONSULTORIA_SST"), targetModule: "TECNICA_CONSULTORIA_SST" },
        { label: "Ver Agenda de Actividades", action: () => onNavigateToModule("LUDICA_ESTUDIO_PEDAGOGICO"), targetModule: "LUDICA_ESTUDIO_PEDAGOGICO" },
      ],
    },

    RESULTADOS: {
      id: "RESULTADOS",
      categoria: "SALIDA",
      titulo: "Resultados y Desempeño SST",
      subtitulo: "Indicadores Reales de Ejecución, Despacho y Radicación",
      lider: "Dirección Técnica y Operaciones",
      normativa: "ISO 9001 Numeral 9.1 / Decreto 1072 Art. 2.2.4.6.19",
      descripcion:
        "Medición cuantitativa de lo ejecutado frente a lo planeado: actividades agendadas y completadas en campo, paquetes radicados y propuestas aprobadas.",
      kpis: [
        { etiqueta: "Actividades Agendadas", valor: `${m.actividadesAgendadasCount} activas`, tono: "blue" },
        { etiqueta: "Completadas en Campo", valor: `${m.actividadesCompletadasCount} cerradas`, tono: "safe" },
        { etiqueta: "Paquetes Radicados", valor: `${m.paquetesRadicadosCount} registros`, tono: "safe" },
      ],
      actividadesClave: [
        "Consolidación de horas planificadas, ejecutadas y aprobadas por consultor.",
        "Seguimiento a paquetes de cobro, evidencias y liquidación financiera.",
      ],
      acciones: [
        { label: "Ver Bandeja de Operaciones y Auditoría", action: () => onNavigateToModule("OPERACIONES_PILA_AUDITORIA"), isPrimary: true, targetModule: "OPERACIONES_PILA_AUDITORIA" },
      ],
    },

    SATISFACCION: {
      id: "SATISFACCION",
      categoria: "SALIDA",
      titulo: "Satisfacción de Partes Interesadas",
      subtitulo: "Cumplimiento Comercial, Operativo y Cero Glosas",
      lider: "Gerencia y Dirección Pedagógica",
      normativa: "ISO 9001 Numeral 9.1.2 (Satisfacción del Cliente)",
      descripcion:
        "Refleja el cierre exitoso de la cadena: propuestas aceptadas y despachadas a tiempo, entregables aprobados por el cliente y pagos oportunos sin glosas.",
      kpis: [
        { etiqueta: "Tasa de Aprobación", valor: approvalRatePct, tono: "safe" },
        { etiqueta: "Propuestas Despachadas", valor: `${m.despachadasCount} enviadas`, tono: "blue" },
      ],
      actividadesClave: [
        "Seguimiento a la aprobación de entregables y propuestas enviadas.",
        "Revisión de oportunidades de mejora registradas por el equipo.",
      ],
      acciones: [
        { label: "Gestionar Oportunidades de Mejora", action: () => setSelectedProcess("MEJORA_CONTINUA"), isPrimary: true },
      ],
    },
  };

  const activeProcessData = selectedProcess ? processDetails[selectedProcess] : null;

  return (
    <div className="solprosig-map-container">
      {/* CABECERA INTEGRADA DEL LIENZO (FIEL AL SLIDE DE POWERPOINT) */}
      <div className="map-canvas-header">
        <div className="map-heading">
          <span className="map-eyebrow">Sistema integrado de gestión</span>
          <h1 className="map-slide-title">Mapa de procesos</h1>
          <p>Una visión conectada de nuestra operación. Selecciona un proceso para explorar su gestión.</p>
        </div>

        <div className="map-top-actions">
          <button
            type="button"
            className="action-btn-craft"
            
            onClick={() => onNavigateToModule("COTIZADOR_TRI_PANEL")}
          >
            <svg width={14} height={14} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round"><polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/></svg>
            <span>Crear cotización</span>
          </button>
        </div>
      </div>

      {/* ÁREA DEL LIENZO */}
      <div className="map-canvas-viewport">
        {/* ESCENARIO DEL DIAGRAMA (GRID DE 3 COLUMNAS CALIBRADO CON SVG INTERNO) */}
        <div className="map-presentation-stage">
          {/* COLUMNA IZQUIERDA: ENTRADAS */}
          <div className="map-satellite-stack map-inputs" aria-label="Entradas del sistema">
            <button
              type="button"
              className={`map-satellite-btn ${selectedProcess === "CONTEXTO" ? "active" : ""}`}
              onClick={() => setSelectedProcess("CONTEXTO")}
              aria-label="Entrada: Contexto de la Organización"
            >
              <div className="satellite-bubble">
                <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" style={{ color: "var(--sura-blue)" }}>
                  <circle cx="12" cy="12" r="10" />
                  <line x1="2" y1="12" x2="22" y2="12" />
                  <path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z" />
                </svg>
              </div>
              <div className="satellite-text">CONTEXTO</div>
            </button>

            <button
              type="button"
              className={`map-satellite-btn ${selectedProcess === "REQUISITOS" ? "active" : ""}`}
              onClick={() => setSelectedProcess("REQUISITOS")}
              aria-label="Entrada: Requisitos del Cliente"
            >
              <div className="satellite-bubble">
                <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" style={{ color: "var(--sura-blue)" }}>
                  <path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2" />
                  <rect x="8" y="2" width="8" height="4" rx="1" ry="1" />
                  <path d="m9 14 2 2 4-4" />
                </svg>
              </div>
              <div className="satellite-text">REQUISITOS</div>
            </button>

            <button
              type="button"
              className={`map-satellite-btn ${selectedProcess === "PARTES_INTERESADAS" ? "active" : ""}`}
              onClick={() => setSelectedProcess("PARTES_INTERESADAS")}
              aria-label="Entrada: Necesidades de las Partes Interesadas"
            >
              <div className="satellite-bubble">
                <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" style={{ color: "var(--sura-blue)" }}>
                  <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" />
                  <circle cx="9" cy="7" r="4" />
                  <path d="M23 21v-2a4 4 0 0 0-3-3.87" />
                  <path d="M16 3.13a4 4 0 0 1 0 7.75" />
                </svg>
              </div>
              <div className="satellite-text">
                Necesidades<br />
                <small>de las partes interesadas</small>
              </div>
            </button>
          </div>

          {/* NÚCLEO CENTRAL DE PROCESOS */}
          <div className="map-core-system">
            <div className="mobile-phva-divider">↓ Planear (P) · Procesos Estratégicos</div>
            {/* FILA 1: ESTRATÉGICOS */}
            <div className="core-boxes-duo strategic-processes">
              <div
                className={`clean-process-box ${selectedProcess === "ESTRATEGICA_COMERCIAL" ? "active" : ""}`}
                onClick={() => setSelectedProcess("ESTRATEGICA_COMERCIAL")}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); setSelectedProcess("ESTRATEGICA_COMERCIAL"); } }}
                aria-label="Proceso Estratégico: Gestión Estratégica y Comercial"
              >
                <div className="process-crest-icon">
                  <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round" style={{ color: "var(--sura-blue)" }}>
                    <circle cx="12" cy="12" r="10" />
                    <circle cx="12" cy="12" r="6" />
                    <circle cx="12" cy="12" r="2" />
                  </svg>
                </div>
                <span className="process-category">Estratégico</span>
                <h3 className="clean-process-title">Gestión estratégica y comercial</h3>
                <span className="process-description">Dirección y desarrollo comercial</span>
              </div>

              <div
                className={`clean-process-box ${selectedProcess === "MEJORA_CONTINUA" ? "active" : ""}`}
                onClick={() => setSelectedProcess("MEJORA_CONTINUA")}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); setSelectedProcess("MEJORA_CONTINUA"); } }}
                aria-label="Proceso Estratégico: Gestión de Mejora"
              >
                <div className="process-crest-icon">
                  <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round" style={{ color: "#2563eb" }}>
                    <path d="M4.5 16.5c-1.5 1.26-2 5-2 5s3.74-.5 5-2c.71-.84.7-2.13-.09-2.91a2.18 2.18 0 0 0-2.91-.09z" />
                    <path d="m12 15-3-3a22 22 0 0 1 2-3.95A12.88 12.88 0 0 1 22 2c0 2.72-.78 7.5-6 11a22.35 22.35 0 0 1-4 2z" />
                    <path d="M9 12H4s.55-3.03 2-4c1.62-1.08 5 0 5 0" />
                    <path d="M12 15v5s3.03-.55 4-2c1.08-1.62 0-5 0-5" />
                  </svg>
                </div>
                <span className="process-category">Estratégico</span>
                <h3 className="clean-process-title">Gestión de mejora</h3>
                <span className="process-description">Calidad y mejora continua</span>
              </div>
            </div>

            {/* FLECHAS ENTRE ESTRATÉGICOS Y MISIONAL */}
            <div className="core-connectors-row">
              <div className="flow-arrow-col">
                <svg className="flow-svg-arrow" viewBox="0 0 24 64" aria-hidden="true"><path d="M12 0V62M7 57l5 5 5-5" /></svg>
              </div>
              <div className="flow-arrow-col">
                <svg className="flow-svg-arrow flow-up" viewBox="0 0 24 64" aria-hidden="true"><path d="M12 0V62M7 57l5 5 5-5" /></svg>
              </div>
            </div>

            {/* FILA 2: MISIONAL CENTRAL */}
            <div className="mobile-phva-divider">↓ Hacer (H) · Proceso Misional Central</div>
            <div
              className={`clean-process-box misional-central ${selectedProcess === "PRESTACION_SERVICIOS" ? "active" : ""}`}
              onClick={() => setSelectedProcess("PRESTACION_SERVICIOS")}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); setSelectedProcess("PRESTACION_SERVICIOS"); } }}
              aria-label="Proceso Misional: Prestación de Servicios"
            >
              <div className="process-crest-icon">
                <svg width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round" style={{ color: "var(--sura-blue)" }}>
                  <circle cx="12" cy="12" r="3" />
                  <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1-2-2 2 2 0 0 1 2-2h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1z" />
                </svg>
              </div>
              <span className="process-category">Misional</span>
              <h2 className="clean-process-title">Prestación de servicios</h2>
              <span className="process-description">Línea A · Lúdica vivencial / Línea B · Consultoría técnica</span>
            </div>

            {/* FLECHAS ENTRE MISIONAL Y APOYO */}
            <div className="core-connectors-row">
              <div className="flow-arrow-col">
                <svg className="flow-svg-arrow flow-up" viewBox="0 0 24 64" aria-hidden="true"><path d="M12 0V62M7 57l5 5 5-5" /></svg>
              </div>
              <div className="flow-arrow-col">
                <svg className="flow-svg-arrow" viewBox="0 0 24 64" aria-hidden="true"><path d="M12 0V62M7 57l5 5 5-5" /></svg>
              </div>
            </div>

            {/* FILA 3: APOYO */}
            <div className="mobile-phva-divider">↓ Verificar & Actuar (V-A) · Procesos de Apoyo</div>
            <div className="core-boxes-duo support-processes">
              <div
                className={`clean-process-box ${selectedProcess === "ADMINISTRATIVA" ? "active" : ""}`}
                onClick={() => setSelectedProcess("ADMINISTRATIVA")}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); setSelectedProcess("ADMINISTRATIVA"); } }}
                aria-label="Proceso de Apoyo: Gestión Administrativa"
              >
                <div className="process-crest-icon">
                  <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round" style={{ color: "var(--sura-blue)" }}>
                    <rect x="2" y="3" width="20" height="14" rx="2" />
                    <line x1="12" y1="17" x2="12" y2="21" />
                    <line x1="8" y1="21" x2="16" y2="21" />
                    <path d="M7 13v-3" />
                    <path d="M12 13V8" />
                    <path d="M17 13v-5" />
                  </svg>
                </div>
                <span className="process-category">Apoyo</span>
                <h3 className="clean-process-title">Gestión administrativa</h3>
                <span className="process-description">Operaciones, logística y recursos</span>
              </div>

              <div
                className={`clean-process-box ${selectedProcess === "HUMANA" ? "active" : ""}`}
                onClick={() => setSelectedProcess("HUMANA")}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); setSelectedProcess("HUMANA"); } }}
                aria-label="Proceso de Apoyo: Gestión Humana"
              >
                <div className="process-crest-icon">
                  <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round" style={{ color: "var(--sura-blue)" }}>
                    <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" />
                    <circle cx="9" cy="7" r="4" />
                    <path d="M23 21v-2a4 4 0 0 0-3-3.87" />
                    <path d="M16 3.13a4 4 0 0 1 0 7.75" />
                  </svg>
                </div>
                <span className="process-category">Apoyo</span>
                <h3 className="clean-process-title">Gestión humana</h3>
                <span className="process-description">Talento, competencias y bienestar</span>
              </div>
            </div>
          </div>

          {/* COLUMNA DERECHA: SALIDAS */}
          <div className="mobile-phva-divider">↓ Salidas del Sistema (Satisfacción & Resultados)</div>
          <div className="map-satellite-stack map-outputs" aria-label="Salidas del sistema">
            <button
              type="button"
              className={`map-satellite-btn ${selectedProcess === "SATISFACCION" ? "active" : ""}`}
              onClick={() => setSelectedProcess("SATISFACCION")}
              aria-label="Salida: Satisfacción del Cliente"
            >
              <div className="satellite-bubble">
                <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" style={{ color: "#d97706" }}>
                  <circle cx="12" cy="12" r="10" />
                  <path d="M8 14s1.5 2 4 2 4-2 4-2" />
                  <line x1="9" y1="9" x2="9.01" y2="9" />
                  <line x1="15" y1="9" x2="15.01" y2="9" />
                </svg>
              </div>
              <div className="satellite-text">SATISFACCIÓN</div>
            </button>

            <button
              type="button"
              className={`map-satellite-btn ${selectedProcess === "RESULTADOS" ? "active" : ""}`}
              onClick={() => setSelectedProcess("RESULTADOS")}
              aria-label="Salida: Resultados de Gestión SST"
            >
              <div className="satellite-bubble">
                <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" style={{ color: "var(--state-safe)" }}>
                  <line x1="18" y1="20" x2="18" y2="10" />
                  <line x1="12" y1="20" x2="12" y2="4" />
                  <line x1="6" y1="20" x2="6" y2="14" />
                  <path d="M3 20h18" />
                </svg>
              </div>
              <div className="satellite-text">RESULTADOS</div>
            </button>

            <button
              type="button"
              className={`map-satellite-btn ${selectedProcess === "PRODUCTOS_SERVICIOS" ? "active" : ""}`}
              onClick={() => setSelectedProcess("PRODUCTOS_SERVICIOS")}
              aria-label="Salida: Productos y Servicios Entregados"
            >
              <div className="satellite-bubble">
                <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" style={{ color: "var(--accent-craft)" }}>
                  <path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z" />
                  <polyline points="3.27 6.96 12 12.01 20.73 6.96" />
                  <line x1="12" y1="22.08" x2="12" y2="12" />
                </svg>
              </div>
              <div className="satellite-text">Productos y servicios</div>
            </button>
          </div>
        </div>
      </div>

      <div className="map-caption">
        <div className="map-legend" aria-label="Tipos de procesos">
          <span><i className="legend-strategic" />Estratégicos</span>
          <span><i className="legend-mission" />Misionales</span>
          <span><i className="legend-support" />De apoyo</span>
        </div>
        <span>De las necesidades a la satisfacción del cliente</span>
      </div>

      {/* BACKDROP PARA EL DRAWER FLYOUT */}
      {activeProcessData && (
        <div className="flyout-backdrop open" onClick={() => setSelectedProcess(null)} />
      )}

      {/* DRAWER FLYOUT DE DETALLE (SE ABRE AL CLIC, NO INVADE EL MAPA) */}
      {activeProcessData && (
        <aside ref={drawerRef} className="solprosig-process-drawer open" role="dialog" aria-modal="true" aria-labelledby="solprosigDrawerTitle">
          <div className="drawer-header">
            <div className="drawer-drag-handle" />
            <div className="drawer-top-bar">
              <span className={`status-pill ${activeProcessData.categoria === "MISIONAL" ? "safe" : "blue"}`} style={{ fontSize: 11 }}>
                {activeProcessData.categoria}
              </span>
              <button
                type="button"
                className="drawer-close-btn"
                onClick={() => setSelectedProcess(null)}
                title="Cerrar panel (Esc)"
                aria-label="Cerrar panel de detalles"
              >
                <svg width={14} height={14} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.5} strokeLinecap="round" strokeLinejoin="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
              </button>
            </div>
            <h2 id="solprosigDrawerTitle" style={{ fontSize: 20, fontWeight: 800, margin: 0, letterSpacing: "-0.015em" }}>
              {activeProcessData.titulo}
            </h2>
            <div style={{ fontSize: 13, color: "var(--ink-secondary)", fontWeight: 500, lineHeight: 1.4, marginTop: 2 }}>
              {activeProcessData.subtitulo}
            </div>
          </div>

          <div className="drawer-body">
            {/* INSPECTOR DE METADATOS UNIFICADO (ORDEN Y CLARIDAD - SIN CAJAS ANIDADAS) */}
            <div className="drawer-meta-list">
              <div className="drawer-meta-item">
                <span className="drawer-meta-label">Responsable / Liderazgo</span>
                <span className="drawer-meta-val">{activeProcessData.lider}</span>
              </div>
              <div className="drawer-meta-item">
                <span className="drawer-meta-label">Marco Normativo Aplicable</span>
                <span className="drawer-meta-val font-mono">{activeProcessData.normativa}</span>
              </div>
            </div>

            <div className="drawer-section">
              <h4 className="drawer-section-title">Alcance y Operatividad</h4>
              <p className="drawer-section-text">{activeProcessData.descripcion}</p>
            </div>

            <div className="drawer-section">
              <h4 className="drawer-section-title">Indicadores de Desempeño (KPIs en Vivo)</h4>
              <div className="drawer-kpis-grid">
                {activeProcessData.kpis.map((kpi, idx) => (
                  <div key={idx} className="kpi-mini-tile">
                    <span className="kpi-mini-label">{kpi.etiqueta}</span>
                    <span className={`kpi-mini-val text-${kpi.tono || "sura"}`}>{kpi.valor}</span>
                  </div>
                ))}
              </div>
            </div>

            <div className="drawer-section">
              <h4 className="drawer-section-title">Actividades Clave del Proceso</h4>
              <ul className="drawer-clean-list">
                {activeProcessData.actividadesClave.map((act, idx) => (
                  <li key={idx}>
                    <svg className="check-icon" width={14} height={14} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.5} strokeLinecap="round" strokeLinejoin="round"><polyline points="20 6 9 17 4 12"/></svg>
                    <span>{act}</span>
                  </li>
                ))}
              </ul>
            </div>

            <div className="drawer-section">
              <h4 className="drawer-section-title">Objetivos del Proceso</h4>
              {canEditObjectives && <DailyHistory<ProcessObjective> section={"objectives:" + activeProcessData.id}
                label="Objetivos del proceso" recover={objective => {
                  changeObjectives(activeProcessData.id, rows => {
                    if (rows.some(row => row.id === objective.id)) throw new Error("Este objetivo ya existe.");
                    return [...rows,objective];
                  });
                }} />}
              {objectiveError && <p role="alert">{objectiveError}</p>}
              {(() => {
                const list = objectivesByProcess[activeProcessData.id] || [];
                return (
                  <>
                    {list.length > 0 ? (
                      <ul className="drawer-clean-list" style={{ marginBottom: 10 }}>
                        {list.map((obj) => (
                          <li
                            key={obj.id}
                            style={{
                              display: "flex",
                              alignItems: "flex-start",
                              justifyContent: "space-between",
                              gap: 8,
                            }}
                          >
                            <label
                              style={{
                                display: "flex",
                                alignItems: "flex-start",
                                gap: 8,
                                cursor: canEditObjectives ? "pointer" : "default",
                                flex: 1,
                              }}
                            >
                              <input
                                type="checkbox"
                                checked={obj.cumplido}
                                disabled={!canEditObjectives}
                                onChange={() =>
                                  handleToggleObjective(activeProcessData.id, obj.id)
                                }
                                style={{ marginTop: 3 }}
                              />
                              <span
                                style={{
                                  textDecoration: obj.cumplido
                                    ? "line-through"
                                    : "none",
                                  opacity: obj.cumplido ? 0.65 : 1,
                                }}
                              >
                                {obj.texto}
                                {obj.meta ? ` (Meta: ${obj.meta})` : ""}
                              </span>
                            </label>
                            {canEditObjectives && (
                              <button
                                type="button"
                                className="action-btn-outline"
                                style={{ padding: "2px 8px", fontSize: 11 }}
                                onClick={() =>
                                  handleDeleteObjective(activeProcessData.id, obj.id)
                                }
                              >
                                Quitar
                              </button>
                            )}
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <p
                        className="drawer-section-text"
                        style={{ marginBottom: 10, fontSize: 12.5 }}
                      >
                        Aún no hay objetivos redactados para este proceso.
                      </p>
                    )}
                    {canEditObjectives && (
                      <form
                        onSubmit={handleAddObjective}
                        style={{ display: "flex", flexDirection: "column", gap: 6 }}
                      >
                        <input
                          type="text"
                          className="input-text"
                          maxLength={240}
                          placeholder="Escribe un objetivo del proceso..."
                          value={newObjectiveText}
                          onChange={(e) => setNewObjectiveText(e.target.value)}
                        />
                        <div style={{ display: "flex", gap: 6 }}>
                          <input
                            type="text"
                            className="input-text"
                            maxLength={120}
                            placeholder="Meta / indicador (opcional)"
                            value={newObjectiveMeta}
                            onChange={(e) => setNewObjectiveMeta(e.target.value)}
                            style={{ flex: 1 }}
                          />
                          <button
                            type="submit"
                            className="action-btn-outline"
                            disabled={!newObjectiveText.trim()}
                            style={{ whiteSpace: "nowrap" }}
                          >
                            + Añadir objetivo
                          </button>
                        </div>
                      </form>
                    )}
                  </>
                );
              })()}
            </div>

            <div className="drawer-actions-container">
              {(() => {
                const allowedActions = activeProcessData.acciones.filter(
                  (acc) => !acc.targetModule || canAccessModule(normalizedRole, acc.targetModule)
                );
                if (allowedActions.length === 0) {
                  return (
                    <div className="status-pill" data-tone="neutral" style={{ width: "100%", justifyContent: "center", padding: "10px 12px", fontSize: 12 }}>
                      Módulo de ejecución reservado para el rol responsable ({activeProcessData.lider})
                    </div>
                  );
                }
                return allowedActions.map((acc, idx) => (
                  <button
                    key={idx}
                    type="button"
                    className={acc.isPrimary ? "action-btn-primary" : "action-btn-outline"}
                    style={{ width: "100%", height: 44, fontSize: 13.5, marginBottom: 8 }}
                    onClick={acc.action}
                  >
                    {acc.label}
                  </button>
                ));
              })()}
            </div>
          </div>
        </aside>
      )}
    </div>
  );
};

