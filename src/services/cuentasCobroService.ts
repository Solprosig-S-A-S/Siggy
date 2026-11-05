// ========================================================================================
// SERVICIO DE GESTIÓN Y LIQUIDACIÓN DE CUENTAS DE COBRO DE FACILITADORES (SIGGY CLOUD)
// ========================================================================================
// Permite la trazabilidad integral de:
// 1. Dónde fueron (Empresa, sede, dirección).
// 2. Qué hicieron (Actividad, lúdica/técnica, consecutivo).
// 3. Los tiempos (Fecha, hora inicio/fin, horas totales).
// 4. Soportes (Acta de asistencia firmada, fotografía de campo, planilla PILA).
// 5. Flujo en la nube para Operaciones/Gerencia: Aprobar, Devolver con archivos/detalles, Rechazar.
// 6. Exportación de agenda y solicitudes a Excel (.xlsx / .csv).
// ========================================================================================

import { appStorage as localStorage } from "../lib/accountStorage";
import { getSupabaseClient, isLiveSupabaseConfigured } from "../lib/supabase";
import {
  CuentaCobroFacilitador,
  EstadoCuentaCobro,
  FacilitadorConPila,
  ItemCuentaCobro,
  NotificacionFacilitador,
} from "../types/enterprise";
import { bogotaDate, LudicaCalendarEvent } from "./ludicaCalendarService";

const STORAGE_KEYS = {
  CUENTAS: "siggy_v45_cuentas_cobro",
  NOTIFICACIONES: "siggy_v45_notificaciones_facilitador",
};

// Tarifa por hora de honorarios de facilitador por defecto (Cartagena)
export const TARIFA_HORA_FACILITADOR_DEFECTO = 65000;

// Cuentas de cobro demostrativas iniciales para Cartagena
const CUENTAS_INICIALES: CuentaCobroFacilitador[] = [
  {
    id: "cdc-demo-001",
    numero_consecutivo: "CDC-2026-001",
    facilitador_id: "fac-ludica-01",
    facilitador_nombre: "Yair Alexander Pérez",
    facilitador_documento: "1.047.892.411",
    periodo_mes_anio: "2026-02",
    fecha_radicacion: "2026-02-28T16:30:00-05:00",
    banco_nombre: "Bancolombia",
    tipo_cuenta: "Ahorros",
    numero_cuenta: "748-002914-11",
    titular_cuenta: "Yair Alexander Pérez",
    total_horas: 16,
    total_honorarios: 1040000,
    total_viaticos: 120000,
    total_liquidado: 1160000,
    soporte_cuenta_cobro_url: "https://igwefspvbawowzukbmkx.supabase.co/storage/v1/object/public/auditoria-operaciones/cuentas_cobro/CDC-2026-001_Yair_Perez.pdf",
    soporte_pila_numero: "892014811",
    soporte_pila_url: "",
    estado: "APROBADA",
    revisado_por: "Dirección de Operaciones",
    fecha_revision: "2026-03-02T10:15:00-05:00",
    items: [
      {
        id: "item-01",
        consecutivo_siggy: "SIGGY-2026-001",
        fecha: "2026-02-10",
        hora_inicio: "08:00",
        hora_fin: "12:00",
        horas: 4,
        empresa: "Sociedad Portuaria Regional de Cartagena",
        ubicacion: "Manga, Terminal Marítimo",
        actividad_titulo: "Taller Vivencial de Autocuidado y Percepción del Riesgo",
        categoria: "ludica_arl",
        acta_asistencia_url: "https://igwefspvbawowzukbmkx.supabase.co/storage/v1/object/public/documentos-firmados/actas/acta_sprc_01.pdf",
        foto_evidencia_url: "https://igwefspvbawowzukbmkx.supabase.co/storage/v1/object/public/auditoria-operaciones/fotos/foto_sprc_01.jpg",
        tarifa_hora: 65000,
        subtotal: 260000,
      },
      {
        id: "item-02",
        consecutivo_siggy: "SIGGY-2026-004",
        fecha: "2026-02-14",
        hora_inicio: "13:00",
        hora_fin: "17:00",
        horas: 4,
        empresa: "Contecar S.A.",
        ubicacion: "Mamonal Km 2, Cartagena",
        actividad_titulo: "Dinámica de Trabajo Seguro en Alturas y Coordinación",
        categoria: "ludica_arl",
        acta_asistencia_url: "https://igwefspvbawowzukbmkx.supabase.co/storage/v1/object/public/documentos-firmados/actas/acta_contecar_02.pdf",
        foto_evidencia_url: "https://igwefspvbawowzukbmkx.supabase.co/storage/v1/object/public/auditoria-operaciones/fotos/foto_contecar_02.jpg",
        tarifa_hora: 65000,
        subtotal: 260000,
      },
      {
        id: "item-03",
        consecutivo_siggy: "SIGGY-2026-008",
        fecha: "2026-02-22",
        hora_inicio: "08:00",
        hora_fin: "16:00",
        horas: 8,
        empresa: "Refinería de Cartagena (Reficar)",
        ubicacion: "Mamonal Km 13",
        actividad_titulo: "Jornada Lúdica de Prevención de Accidentes y Calistenia",
        categoria: "capacitacion",
        acta_asistencia_url: "https://igwefspvbawowzukbmkx.supabase.co/storage/v1/object/public/documentos-firmados/actas/acta_reficar_03.pdf",
        foto_evidencia_url: "https://igwefspvbawowzukbmkx.supabase.co/storage/v1/object/public/auditoria-operaciones/fotos/foto_reficar_03.jpg",
        tarifa_hora: 65000,
        subtotal: 520000,
      },
    ],
  },
  {
    id: "cdc-demo-002",
    numero_consecutivo: "CDC-2026-002",
    facilitador_id: "fac-tecnica-02",
    facilitador_nombre: "Ing. Carlos Mendoza",
    facilitador_documento: "73.189.204",
    periodo_mes_anio: "2026-03",
    fecha_radicacion: "2026-03-29T11:20:00-05:00",
    banco_nombre: "Davivienda",
    tipo_cuenta: "Corriente",
    numero_cuenta: "049-118274-90",
    titular_cuenta: "Carlos Mendoza SST S.A.S.",
    total_horas: 10,
    total_honorarios: 850000,
    total_viaticos: 80000,
    total_liquidado: 930000,
    soporte_cuenta_cobro_url: "https://igwefspvbawowzukbmkx.supabase.co/storage/v1/object/public/auditoria-operaciones/cuentas_cobro/CDC-2026-002_Carlos_Mendoza.pdf",
    soporte_pila_numero: "991823104",
    soporte_pila_url: "",
    estado: "DEVUELTA",
    motivo_observacion:
      "Se devuelve la cuenta de cobro: El acta de asistencia del 18 de marzo en Tenaris TuboCaribe carece de la firma y sello de recepción del coordinador SST de planta. Además, las horas reportadas (6h) deben conciliarse con la orden de servicio original (4h). Se adjunta reporte con discrepancias marcadas.",
    soporte_observacion_url: "https://igwefspvbawowzukbmkx.supabase.co/storage/v1/object/public/auditoria-operaciones/devoluciones/observaciones_tenaris_18marzo.pdf",
    revisado_por: "Auditoría Operativa",
    fecha_revision: "2026-03-30T14:45:00-05:00",
    items: [
      {
        id: "item-04",
        consecutivo_siggy: "SIGGY-2026-012",
        fecha: "2026-03-12",
        hora_inicio: "09:00",
        hora_fin: "13:00",
        horas: 4,
        empresa: "Mexichem / Vestolit Colombia",
        ubicacion: "Zona Industrial Mamonal",
        actividad_titulo: "Medición Higiénica de Ruido Ocupacional (Dosimetría)",
        categoria: "capacitacion",
        acta_asistencia_url: "https://igwefspvbawowzukbmkx.supabase.co/storage/v1/object/public/documentos-firmados/actas/acta_vestolit_04.pdf",
        foto_evidencia_url: "https://igwefspvbawowzukbmkx.supabase.co/storage/v1/object/public/auditoria-operaciones/fotos/foto_vestolit_04.jpg",
        tarifa_hora: 85000,
        subtotal: 340000,
      },
      {
        id: "item-05",
        consecutivo_siggy: "SIGGY-2026-015",
        fecha: "2026-03-18",
        hora_inicio: "08:00",
        hora_fin: "14:00",
        horas: 6,
        empresa: "Tenaris TuboCaribe",
        ubicacion: "Variante Mamonal - Gambote",
        actividad_titulo: "Auditoría en Campo de Estándares Mínimos Res. 0312",
        categoria: "capacitacion",
        acta_asistencia_url: "https://igwefspvbawowzukbmkx.supabase.co/storage/v1/object/public/documentos-firmados/actas/acta_tenaris_05.pdf",
        foto_evidencia_url: "https://igwefspvbawowzukbmkx.supabase.co/storage/v1/object/public/auditoria-operaciones/fotos/foto_tenaris_05.jpg",
        tarifa_hora: 85000,
        subtotal: 510000,
      },
    ],
  },
];

const NOTIFICACIONES_INICIALES: NotificacionFacilitador[] = [
  {
    id: "notif-01",
    facilitador_id: "fac-tecnica-02",
    cuenta_cobro_id: "cdc-demo-002",
    tipo: "REQUIERE_DETALLES",
    titulo: "Cuenta de Cobro CDC-2026-002 DEVUELTA por Operaciones",
    mensaje:
      "Se ha devuelto tu cuenta de cobro: El acta de asistencia del 18 de marzo en Tenaris carece de la firma y sello del coordinador SST. Se adjuntó un archivo con las observaciones para que puedas subsanarla y volverla a radicar.",
    fecha: "2026-03-30T14:45:00-05:00",
    leida: false,
  },
  {
    id: "notif-02",
    facilitador_id: "fac-ludica-01",
    cuenta_cobro_id: "cdc-demo-001",
    tipo: "APROBADA",
    titulo: "Cuenta de Cobro CDC-2026-001 Aprobada",
    mensaje:
      "Tu cuenta de cobro del periodo 2026-02 por valor de $1.160.000 COP ha sido aprobada por Operaciones y transferida a tesorería para pago.",
    fecha: "2026-03-02T10:15:00-05:00",
    leida: true,
  },
];

export const CuentasCobroService = {
  // Carga todas las cuentas de cobro (o filtradas por facilitador)
  async getCuentasCobro(facilitadorId?: string): Promise<CuentaCobroFacilitador[]> {
    let cuentas: CuentaCobroFacilitador[] = [];
    try {
      const stored = localStorage.getItem(STORAGE_KEYS.CUENTAS);
      if (stored) {
        cuentas = JSON.parse(stored);
      } else {
        cuentas = CUENTAS_INICIALES;
        localStorage.setItem(STORAGE_KEYS.CUENTAS, JSON.stringify(cuentas));
      }
    } catch {
      cuentas = CUENTAS_INICIALES;
    }

    // Intentar hidratar con Supabase si está disponible
    if (isLiveSupabaseConfigured()) {
      try {
        const client = getSupabaseClient();
        if (client) {
          let query = client.from("cuentas_cobro_facilitadores").select("*").order("creado_en", { ascending: false });
          if (facilitadorId) {
            query = query.eq("facilitador_id", facilitadorId);
          }
          const { data, error } = await query;
          if (!error && data && data.length > 0) {
            const remote: CuentaCobroFacilitador[] = data.map((row: any) => ({
              id: row.id,
              numero_consecutivo: row.numero_consecutivo || row.consecutivo || "",
              consecutivo: row.consecutivo || row.numero_consecutivo || "",
              facilitador_id: row.facilitador_id,
              facilitador_nombre: row.titular_cuenta || "Facilitador",
              facilitador_documento: row.documento_titular,
              periodo_mes_anio: row.periodo_mes_anio,
              fecha_radicacion: row.fecha_radicacion,
              banco_nombre: row.banco_nombre || "Bancolombia",
              tipo_cuenta: row.tipo_cuenta || "Ahorros",
              numero_cuenta: row.numero_cuenta || "",
              titular_cuenta: row.titular_cuenta || "",
              total_horas: Number(row.total_horas) || 0,
              total_honorarios: Number(row.total_honorarios) || 0,
              total_viaticos: Number(row.total_viaticos) || 0,
              total_liquidado: Number(row.total_liquidado) || 0,
              soporte_cuenta_cobro_url: row.soporte_cuenta_cobro_url,
              soporte_pila_url: row.soporte_pila_url,
              soporte_pila_numero: row.soporte_pila_numero,
              soporte_observacion_url: row.soporte_observacion_url,
              archivos_adjuntos: Array.isArray(row.archivos_adjuntos) ? row.archivos_adjuntos : [],
              archivos_purgados: Boolean(row.archivos_purgados),
              fecha_purga: row.fecha_purga,
              estado: row.estado as EstadoCuentaCobro,
              motivo_observacion: row.motivo_observacion,
              observaciones_facilitador: row.observaciones_facilitador,
              revisado_por: row.revisado_por,
              fecha_revision: row.fecha_revision,
              items: Array.isArray(row.detalles_actividades) ? row.detalles_actividades : [],
            }));
            cuentas = [...remote, ...cuentas.filter((c) => !remote.some((r) => r.id === c.id))];
          }
        }
      } catch {
        // Fallback local seguro
      }
    }

    if (facilitadorId) {
      return cuentas.filter((c) => c.facilitador_id === facilitadorId);
    }
    return cuentas;
  },

  // Guardar o radicar una cuenta de cobro
  async saveCuentaCobro(cuenta: CuentaCobroFacilitador): Promise<CuentaCobroFacilitador> {
    const cuentas = await this.getCuentasCobro();
    const existingIndex = cuentas.findIndex((c) => c.id === cuenta.id);
    let updated: CuentaCobroFacilitador[];

    if (existingIndex >= 0) {
      updated = [...cuentas];
      updated[existingIndex] = { ...cuenta };
    } else {
      updated = [cuenta, ...cuentas];
    }

    try {
      localStorage.setItem(STORAGE_KEYS.CUENTAS, JSON.stringify(updated));
    } catch {
      // Ignorar error de cuota local
    }

    if (isLiveSupabaseConfigured()) {
      try {
        const client = getSupabaseClient();
        if (client) {
          await client.from("cuentas_cobro_facilitadores").upsert({
            id: cuenta.id,
            numero_consecutivo: cuenta.numero_consecutivo,
            facilitador_id: cuenta.facilitador_id,
            periodo_mes_anio: cuenta.periodo_mes_anio,
            fecha_radicacion: cuenta.fecha_radicacion,
            banco_nombre: cuenta.banco_nombre,
            tipo_cuenta: cuenta.tipo_cuenta,
            numero_cuenta: cuenta.numero_cuenta,
            titular_cuenta: cuenta.titular_cuenta,
            documento_titular: cuenta.facilitador_documento,
            total_horas: cuenta.total_horas,
            total_honorarios: cuenta.total_honorarios,
            total_viaticos: cuenta.total_viaticos,
            total_liquidado: cuenta.total_liquidado,
            soporte_cuenta_cobro_url: cuenta.soporte_cuenta_cobro_url,
            soporte_pila_url: cuenta.soporte_pila_url,
            soporte_pila_numero: cuenta.soporte_pila_numero,
            soporte_observacion_url: cuenta.soporte_observacion_url,
            archivos_adjuntos: cuenta.archivos_adjuntos || [],
            archivos_purgados: cuenta.archivos_purgados ?? false,
            fecha_purga: cuenta.fecha_purga ?? null,
            estado: cuenta.estado,
            motivo_observacion: cuenta.motivo_observacion,
            observaciones_facilitador: cuenta.observaciones_facilitador,
            detalles_actividades: cuenta.items,
            revisado_por: cuenta.revisado_por,
            fecha_revision: cuenta.fecha_revision,
          });
        }
      } catch {
        // Sincronización en diferido
      }
    }

    if (typeof window !== "undefined") {
      window.dispatchEvent(new CustomEvent("siggy_cuentas_cobro_updated"));
    }

    return cuenta;
  },

  // Revisión desde la nube: Aprobar, Devolver con observaciones/archivos, Rechazar
  async actualizarEstadoRevision(
    cuentaId: string,
    nuevoEstado: EstadoCuentaCobro,
    motivoObservacion?: string,
    soporteObservacionUrl?: string,
    revisorNombre = "Operaciones SIGGY"
  ): Promise<CuentaCobroFacilitador | null> {
    const cuentas = await this.getCuentasCobro();
    const target = cuentas.find((c) => c.id === cuentaId);
    if (!target) return null;

    const fechaRev = new Date().toISOString();
    const updatedCuenta: CuentaCobroFacilitador = {
      ...target,
      estado: nuevoEstado,
      motivo_observacion: motivoObservacion || target.motivo_observacion,
      soporte_observacion_url: soporteObservacionUrl || target.soporte_observacion_url,
      revisado_por: revisorNombre,
      fecha_revision: fechaRev,
    };

    await this.saveCuentaCobro(updatedCuenta);

    // Crear notificación para el facilitador
    let tituloNotif = "";
    let mensajeNotif = "";
    let tipoNotif: NotificacionFacilitador["tipo"] = "INFO";

    if (nuevoEstado === "APROBADA") {
      tipoNotif = "APROBADA";
      tituloNotif = `¡Cuenta de Cobro ${target.numero_consecutivo} Aprobada!`;
      mensajeNotif = `Tu cuenta de cobro del periodo ${target.periodo_mes_anio} por ${target.total_liquidado.toLocaleString("es-CO", { style: "currency", currency: "COP" })} ha sido APROBADA por ${revisorNombre}. Se enviará a tesorería para pago.`;
    } else if (nuevoEstado === "DEVUELTA" || nuevoEstado === "REQUIERE_DETALLES") {
      tipoNotif = "REQUIERE_DETALLES";
      tituloNotif = `Cuenta de Cobro ${target.numero_consecutivo} DEVUELTA por Operaciones`;
      mensajeNotif = `Mesa de Control devuelve la cuenta de cobro: "${motivoObservacion || "Por favor revisa los soportes y archivos adjuntos"}".${soporteObservacionUrl ? " Se adjuntó un archivo con las observaciones." : ""} Ingresa para subsanar los datos y volver a radicar.`;
    } else if (nuevoEstado === "RECHAZADA") {
      tipoNotif = "RECHAZADA";
      tituloNotif = `Cuenta de Cobro ${target.numero_consecutivo} Rechazada`;
      mensajeNotif = `La cuenta de cobro fue rechazada por ${revisorNombre}. Motivo: ${motivoObservacion || "Inconsistencia insubsanable en las actividades reportadas"}.`;
    }

    if (tituloNotif) {
      await this.enviarNotificacion({
        id: `notif-${Date.now()}`,
        facilitador_id: target.facilitador_id,
        cuenta_cobro_id: target.id,
        tipo: tipoNotif,
        titulo: tituloNotif,
        mensaje: mensajeNotif,
        fecha: fechaRev,
        leida: false,
      });
    }

    return updatedCuenta;
  },

  // Generar automáticamente una Cuenta de Cobro a partir de los eventos del Calendario
  generarDesdeEventosCalendario(
    facilitadorId: string,
    facilitadorNombre: string,
    facilitadorDocumento: string,
    periodo: string,
    eventos: LudicaCalendarEvent[],
    tarifaHora = TARIFA_HORA_FACILITADOR_DEFECTO,
    viaticos = 0
  ): CuentaCobroFacilitador {
    const eventosPeriodo = eventos.filter((ev) => {
      const matchFac = ev.facilitador_id === facilitadorId || ev.assigned_worker_id === facilitadorId;
      const matchPeriod = ev.start_time?.slice(0, 7) === periodo;
      const matchStatus = ev.status !== "cancelled";
      return matchFac && matchPeriod && matchStatus;
    });

    const items: ItemCuentaCobro[] = eventosPeriodo.map((ev, idx) => {
      const start = new Date(ev.start_time);
      const end = new Date(ev.end_time);
      const diffMs = end.getTime() - start.getTime();
      const horas = Math.max(1, Math.round((diffMs / (1000 * 60 * 60)) * 10) / 10);
      const subtotal = horas * tarifaHora;

      const horaInicioStr = ev.start_time.slice(11, 16);
      const horaFinStr = ev.end_time.slice(11, 16);
      const fechaStr = ev.start_time.slice(0, 10);

      return {
        id: `item-${Date.now()}-${idx}`,
        evento_id: ev.id,
        consecutivo_siggy: ev.consecutivo_siggy || `ACT-${idx + 1}`,
        fecha: fechaStr,
        hora_inicio: horaInicioStr,
        hora_fin: horaFinStr,
        horas,
        empresa: ev.company_name_snapshot || "Empresa Cliente",
        ubicacion: ev.location_address || "Cartagena",
        actividad_titulo: ev.title,
        categoria: ev.category,
        acta_asistencia_url: undefined,
        foto_evidencia_url: undefined,
        tarifa_hora: tarifaHora,
        subtotal,
      };
    });

    const totalHoras = items.reduce((sum, item) => sum + item.horas, 0);
    const totalHonorarios = items.reduce((sum, item) => sum + item.subtotal, 0);
    const totalLiquidado = totalHonorarios + viaticos;

    const consecutivoNum = Math.floor(100 + Math.random() * 900);
    const nuevoConsecutivo = `CDC-${periodo.replace("-", "")}-${consecutivoNum}`;

    return {
      id: `cdc-${Date.now()}`,
      numero_consecutivo: nuevoConsecutivo,
      facilitador_id: facilitadorId,
      facilitador_nombre: facilitadorNombre,
      facilitador_documento: facilitadorDocumento,
      periodo_mes_anio: periodo,
      fecha_radicacion: new Date().toISOString(),
      banco_nombre: "Bancolombia",
      tipo_cuenta: "Ahorros",
      numero_cuenta: "",
      titular_cuenta: facilitadorNombre,
      total_horas: totalHoras,
      total_honorarios: totalHonorarios,
      total_viaticos: viaticos,
      total_liquidado: totalLiquidado,
      estado: "BORRADOR",
      items,
    };
  },

  // EXPORTACIÓN A EXCEL (.CSV FORMATO UTF-8 BOM CON COMPATIBILIDAD NATIVA EN EXCEL)
  exportarAgendaAExcel(
    eventos: LudicaCalendarEvent[],
    facilitadores: FacilitadorConPila[] = [],
    periodo?: string
  ): void {
    const list = periodo
      ? eventos.filter((ev) => ev.start_time?.slice(0, 7) === periodo)
      : eventos;

    const headers = [
      "Consecutivo SIGGY",
      "Fecha",
      "Hora Inicio",
      "Hora Fin",
      "Horas Totales",
      "Empresa Cliente",
      "Sede / Ubicación",
      "Actividad / Temática SST",
      "Categoría",
      "Facilitador Asignado",
      "Documento Facilitador",
      "Estado Agenda",
      "Indicaciones / Materiales",
    ];

    const escapeCsv = (val: unknown) => {
      if (val === null || val === undefined) return '""';
      const str = String(val).replace(/"/g, '""');
      return `"${str}"`;
    };

    const rows = list.map((ev) => {
      const start = new Date(ev.start_time);
      const end = new Date(ev.end_time);
      const diffMs = end.getTime() - start.getTime();
      const horas = Math.max(1, Math.round((diffMs / (1000 * 60 * 60)) * 10) / 10);
      const fac = facilitadores.find(
        (f) => f.id === ev.facilitador_id || (f.user_id && f.user_id === ev.assigned_worker_id)
      );

      return [
        escapeCsv(ev.consecutivo_siggy || "N/A"),
        escapeCsv(ev.start_time?.slice(0, 10)),
        escapeCsv(ev.start_time?.slice(11, 16)),
        escapeCsv(ev.end_time?.slice(11, 16)),
        escapeCsv(horas),
        escapeCsv(ev.company_name_snapshot || "Empresa Cliente"),
        escapeCsv(ev.location_address || "Cartagena"),
        escapeCsv(ev.title),
        escapeCsv(ev.category),
        escapeCsv(fac?.nombre_completo || ev.assigned_worker_name || "Sin asignar"),
        escapeCsv(fac?.documento_identidad || ""),
        escapeCsv(ev.status),
        escapeCsv(ev.description || ""),
      ].join(";");
    });

    const csvContent = "\uFEFF" + [headers.join(";"), ...rows].join("\r\n");
    const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.setAttribute("href", url);
    const filename = `Agenda_Actividades_SOLPROSIG_${periodo || bogotaDate().slice(0, 7)}.csv`;
    link.setAttribute("download", filename);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  },

  // Gestión de Notificaciones
  async getNotificaciones(facilitadorId?: string): Promise<NotificacionFacilitador[]> {
    let notifs: NotificacionFacilitador[] = [];
    try {
      const stored = localStorage.getItem(STORAGE_KEYS.NOTIFICACIONES);
      if (stored) {
        notifs = JSON.parse(stored);
      } else {
        notifs = NOTIFICACIONES_INICIALES;
        localStorage.setItem(STORAGE_KEYS.NOTIFICACIONES, JSON.stringify(notifs));
      }
    } catch {
      notifs = NOTIFICACIONES_INICIALES;
    }

    // Hidratar con Supabase si está disponible
    if (isLiveSupabaseConfigured()) {
      try {
        const client = getSupabaseClient();
        if (client) {
          let query = client.from("notificaciones_facilitador").select("*").order("creado_en", { ascending: false });
          if (facilitadorId) {
            query = query.eq("facilitador_id", facilitadorId);
          }
          const { data, error } = await query;
          if (!error && data && data.length > 0) {
            const remote: NotificacionFacilitador[] = data.map((row: any) => ({
              id: row.id,
              facilitador_id: row.facilitador_id,
              cuenta_cobro_id: row.cuenta_cobro_id,
              tipo: row.tipo,
              titulo: row.titulo,
              mensaje: row.mensaje,
              fecha: row.creado_en || new Date().toISOString(),
              leida: Boolean(row.leida),
            }));
            notifs = [...remote, ...notifs.filter((n) => !remote.some((r) => r.id === n.id))];
          }
        }
      } catch {
        // Fallback local
      }
    }

    if (facilitadorId) {
      return notifs.filter((n) => n.facilitador_id === facilitadorId);
    }
    return notifs;
  },

  async enviarNotificacion(notif: NotificacionFacilitador): Promise<void> {
    const list = await this.getNotificaciones();
    const updated = [notif, ...list];
    try {
      localStorage.setItem(STORAGE_KEYS.NOTIFICACIONES, JSON.stringify(updated));
    } catch {
      // Ignorar
    }

    if (isLiveSupabaseConfigured()) {
      try {
        const client = getSupabaseClient();
        if (client) {
          await client.from("notificaciones_facilitador").insert({
            id: notif.id,
            facilitador_id: notif.facilitador_id,
            cuenta_cobro_id: notif.cuenta_cobro_id,
            tipo: notif.tipo,
            titulo: notif.titulo,
            mensaje: notif.mensaje,
            leida: notif.leida,
          });
        }
      } catch {
        // En diferido
      }
    }

    if (typeof window !== "undefined") {
      window.dispatchEvent(new CustomEvent("siggy_notificaciones_updated"));
    }
  },

  async marcarLeida(notifId: string): Promise<void> {
    const list = await this.getNotificaciones();
    const updated = list.map((n) => (n.id === notifId ? { ...n, leida: true } : n));
    try {
      localStorage.setItem(STORAGE_KEYS.NOTIFICACIONES, JSON.stringify(updated));
    } catch {
      // Ignorar
    }

    if (typeof window !== "undefined") {
      window.dispatchEvent(new CustomEvent("siggy_notificaciones_updated"));
    }
  },

  /**
   * Ejecuta la política de retención contable: elimina los soportes binarios pesados (fotos/PILA)
   * de cuentas de cobro liquidadas/pagadas con más de N días (por defecto 90 días),
   * liberando espacio en el bucket sin afectar los registros contables ni la trazabilidad.
   */
  async purgarSoportesAntiguos(
    diasRetencion = 90,
    simulacion = false
  ): Promise<{ status: string; cuentas_afectadas: number; espacio_liberado_estimado_mb: number; simulacion: boolean }> {
    let resultado = {
      status: "success",
      cuentas_afectadas: 0,
      espacio_liberado_estimado_mb: 0,
      simulacion,
    };

    if (isLiveSupabaseConfigured()) {
      try {
        const client = getSupabaseClient();
        if (client) {
          const { data, error } = await client.rpc("purgar_soportes_cuentas_pagadas", {
            p_retencion_dias: diasRetencion,
            p_simulacion: simulacion,
          });
          if (!error && data) {
            resultado = data;
          }
        }
      } catch (err) {
        console.warn("[CuentasCobroService] Error al purgar soportes en Supabase:", err);
      }
    }

    if (!simulacion) {
      const cuentas = await this.getCuentasCobro();
      const cutoffDate = new Date();
      cutoffDate.setDate(cutoffDate.getDate() - diasRetencion);

      let count = 0;
      const updated = cuentas.map((c: CuentaCobroFacilitador) => {
        const fecha = new Date(c.fecha_radicacion);
        if (
          (c.estado === "PAGADA" || c.estado === "APROBADA") &&
          !c.archivos_purgados &&
          fecha < cutoffDate
        ) {
          count++;
          return {
            ...c,
            soporte_cuenta_cobro_url: c.soporte_cuenta_cobro_url?.startsWith("data:application/pdf")
              ? c.soporte_cuenta_cobro_url
              : undefined,
            soporte_pila_url: undefined,
            archivos_adjuntos: [],
            archivos_purgados: true,
            fecha_purga: new Date().toISOString(),
          };
        }
        return c;
      });

      if (resultado.cuentas_afectadas === 0) {
        resultado.cuentas_afectadas = count;
        resultado.espacio_liberado_estimado_mb = Math.round(count * 12.5);
      }

      try {
        localStorage.setItem(STORAGE_KEYS.CUENTAS, JSON.stringify(updated));
      } catch {}

      if (typeof window !== "undefined") {
        window.dispatchEvent(new CustomEvent("siggy_cuentas_cobro_updated"));
      }
    }

    return resultado;
  },
};
