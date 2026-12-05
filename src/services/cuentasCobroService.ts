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

import { captureAccountGuard } from "../lib/accountStorage";
import { appStorage as localStorage } from "../lib/accountStorage";
import { getSupabaseClient, isLiveSupabaseConfigured } from "../lib/supabase";
import {
  CuentaCobroFacilitador,
  EstadoCuentaCobro,
  FacilitadorConPila,
  ItemCuentaCobro,
  NotificacionFacilitador,
} from "../types/enterprise";
import {
  bogotaDate,
  bogotaTime,
  LudicaCalendarEvent,
} from "./ludicaCalendarService";
import { isDemoRecord } from "../lib/demoDataCleanup";

const STORAGE_KEYS = {
  CUENTAS: "siggy_v45_cuentas_cobro",
  NOTIFICACIONES: "siggy_v45_notificaciones_facilitador",
};

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Tarifa por hora de honorarios de facilitador por defecto (sin valor inventado)
export const TARIFA_HORA_FACILITADOR_DEFECTO = 0;

// Sin cuentas demostrativas ficticias; solo registros reales o lista limpia
const CUENTAS_INICIALES: CuentaCobroFacilitador[] = [];
const NOTIFICACIONES_INICIALES: NotificacionFacilitador[] = [];

export const CuentasCobroService = {
  // Carga todas las cuentas de cobro (o filtradas por facilitador)
  async getCuentasCobro(
    facilitadorId?: string,
  ): Promise<CuentaCobroFacilitador[]> {
    const guard = captureAccountGuard();
    let linkedPersonId: string | null = null;
    let linkedUserId: string | null = null;
    let cuentas: CuentaCobroFacilitador[] = [];
    try {
      const stored = localStorage.getItem(STORAGE_KEYS.CUENTAS);
      if (stored) {
        cuentas = (JSON.parse(stored) as CuentaCobroFacilitador[]).filter(
          (c) => !isDemoRecord(c),
        );
      } else {
        cuentas = [];
      }
    } catch {
      cuentas = [];
    }

    // Intentar hidratar con Supabase si está disponible
    if (isLiveSupabaseConfigured()) {
      try {
        const client = getSupabaseClient();
        if (client) {
          let query = client
            .from("cuentas_cobro_facilitadores")
            .select("*")
            .order("creado_en", { ascending: false });
          if (facilitadorId && UUID_REGEX.test(facilitadorId)) {
            const { data: person, error: personError } = await client
              .from("facilitadores")
              .select("id,user_id")
              .or(`id.eq.${facilitadorId},user_id.eq.${facilitadorId}`)
              .maybeSingle();
            guard();
            if (personError) throw personError;
            linkedPersonId = person?.id || null;
            linkedUserId = person?.user_id || null;
            const filterParts = new Set<string>([`facilitador_id.eq.${facilitadorId}`]);
            if (linkedPersonId) filterParts.add(`facilitador_id.eq.${linkedPersonId}`);
            if (linkedUserId) {
              filterParts.add(`facilitador_id.eq.${linkedUserId}`);
              filterParts.add(`assigned_worker_id.eq.${linkedUserId}`);
            }
            query = query.or([...filterParts].join(","));
          } else if (facilitadorId) {
            query = query.eq("facilitador_id", facilitadorId);
          }
          const { data, error } = await query;
          guard();
          if (!error && data) {
            const remote: CuentaCobroFacilitador[] = data
              .filter((row: any) => !isDemoRecord(row))
              .map((row: any) => ({
                id: row.id,
                numero_consecutivo:
                  row.numero_consecutivo || row.consecutivo || "",
                consecutivo: row.consecutivo || row.numero_consecutivo || "",
                facilitador_id: row.facilitador_id,
                assigned_worker_id: row.assigned_worker_id,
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
                archivos_adjuntos: Array.isArray(row.archivos_adjuntos)
                  ? row.archivos_adjuntos
                  : [],
                archivos_purgados: Boolean(row.archivos_purgados),
                fecha_purga: row.fecha_purga,
                estado: row.estado as EstadoCuentaCobro,
                motivo_observacion: row.motivo_observacion,
                observaciones_facilitador: row.observaciones_facilitador,
                revisado_por: row.revisado_por,
                fecha_revision: row.fecha_revision,
                items: Array.isArray(row.detalles_actividades)
                  ? row.detalles_actividades
                  : [],
              }));
            cuentas = [
              ...remote,
              ...cuentas.filter(
                (c) =>
                  c.estado === "BORRADOR" && !remote.some((r) => r.id === c.id),
              ),
            ];
          }
        }
      } catch {
        guard();
        // Fallback local seguro
      }
    }

    guard();
    if (facilitadorId) {
      return cuentas.filter(
        (c) =>
          c.facilitador_id === facilitadorId ||
          (linkedPersonId && c.facilitador_id === linkedPersonId) ||
          (linkedUserId && c.facilitador_id === linkedUserId) ||
          c.assigned_worker_id === facilitadorId ||
          (linkedUserId && c.assigned_worker_id === linkedUserId),
      );
    }
    return cuentas;
  },

  // Guardar o radicar una cuenta de cobro
  async saveCuentaCobro(
    cuenta: CuentaCobroFacilitador,
  ): Promise<CuentaCobroFacilitador> {
    const guard = captureAccountGuard();
    const cuentas = await this.getCuentasCobro();
    guard();
    const existingIndex = cuentas.findIndex((c) => c.id === cuenta.id);
    let confirmed = cuenta;
    let shared = false;
    let updated: CuentaCobroFacilitador[];

    if (existingIndex >= 0) {
      updated = [...cuentas];
      updated[existingIndex] = { ...cuenta };
    } else {
      updated = [cuenta, ...cuentas];
    }

    if (isLiveSupabaseConfigured()) {
      const client = getSupabaseClient();
      if (client) {
        if (
          !/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(
            cuenta.facilitador_id,
          )
        )
          throw new Error("Vincula la cuenta a una ficha real de facilitador.");
        const { data: person, error: personError } = await client
          .from("facilitadores")
          .select("id,user_id")
          .or(
            `id.eq.${cuenta.facilitador_id},user_id.eq.${cuenta.facilitador_id}`,
          )
          .maybeSingle();
        guard();
        if (personError) throw personError;
        const { data: saved, error } = await client
          .from("cuentas_cobro_facilitadores")
          .upsert({
            id: cuenta.id,
            numero_consecutivo: cuenta.numero_consecutivo,
            facilitador_id:
              cuenta.estado === "PAGADA"
                ? cuenta.facilitador_id
                : person?.id || cuenta.facilitador_id,
            assigned_worker_id:
              cuenta.estado === "PAGADA"
                ? (cuenta.assigned_worker_id ?? null)
                : (person?.user_id ?? cuenta.assigned_worker_id ?? null),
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
          })
          .select("id,facilitador_id,assigned_worker_id,detalles_actividades")
          .single();
        guard();
        if (error) throw new Error(error.message);
        if (!saved)
          throw new Error("No se recibió la confirmación de la cuenta.");
        confirmed = {
          ...cuenta,
          facilitador_id: saved.facilitador_id,
          assigned_worker_id: saved.assigned_worker_id,
          items: saved.detalles_actividades,
        };
        updated = updated.map((row) =>
          row.id === confirmed.id ? confirmed : row,
        );
        shared = true;
      } else throw new Error("No hay conexión para confirmar la cuenta.");
    } else if (cuenta.estado !== "BORRADOR")
      throw new Error(
        "Conecta Supabase para radicar. El borrador se conserva; no se confirmó una entrega compartida.",
      );
    try {
      localStorage.setItem(STORAGE_KEYS.CUENTAS, JSON.stringify(updated));
    } catch (error) {
      if (!shared) throw error;
      console.warn(
        "La cuenta se confirmó en el servidor; no se pudo conservar su copia local.",
      );
    }

    if (typeof window !== "undefined") {
      window.dispatchEvent(new CustomEvent("siggy_cuentas_cobro_updated"));
    }

    return confirmed;
  },

  // Revisión desde la nube: Aprobar, Devolver con observaciones/archivos, Rechazar
  async actualizarEstadoRevision(
    cuentaId: string,
    nuevoEstado: EstadoCuentaCobro,
    motivoObservacion?: string,
    soporteObservacionUrl?: string,
    revisorNombre = "Operaciones SIGGY",
  ): Promise<CuentaCobroFacilitador | null> {
    const cuentas = await this.getCuentasCobro();
    const target = cuentas.find((c) => c.id === cuentaId);
    if (!target) return null;

    const fechaRev = new Date().toISOString();
    const resolvedMotivo =
      nuevoEstado === "APROBADA"
        ? motivoObservacion ?? undefined
        : motivoObservacion || target.motivo_observacion;
    const resolvedSoporte =
      soporteObservacionUrl || target.soporte_observacion_url;
    const updatedCuenta: CuentaCobroFacilitador = {
      ...target,
      estado: nuevoEstado,
      motivo_observacion: resolvedMotivo,
      soporte_observacion_url: resolvedSoporte,
      revisado_por: revisorNombre,
      fecha_revision: fechaRev,
    };

    let confirmed: CuentaCobroFacilitador;
    if (isLiveSupabaseConfigured()) {
      const guard = captureAccountGuard();
      const client = getSupabaseClient();
      if (!client) throw new Error("No hay conexión para confirmar la revisión.");
      const { data: savedRow, error } = await client
        .from("cuentas_cobro_facilitadores")
        .update({
          estado: nuevoEstado,
          motivo_observacion: resolvedMotivo ?? null,
          soporte_observacion_url: resolvedSoporte ?? null,
          revisado_por: revisorNombre,
          fecha_revision: fechaRev,
        })
        .eq("id", cuentaId)
        .eq("estado", target.estado)
        .select("id,facilitador_id,assigned_worker_id,detalles_actividades,estado,motivo_observacion,soporte_observacion_url,revisado_por,fecha_revision")
        .single();
      guard();
      if (error || !savedRow) {
        throw new Error(
          error?.code === "PGRST116"
            ? "La cuenta cambió de estado en otra sesión. Actualiza antes de volver a revisarla."
            : error?.message || "No se pudo confirmar la revisión de la cuenta.",
        );
      }
      confirmed = {
        ...updatedCuenta,
        facilitador_id: savedRow.facilitador_id,
        assigned_worker_id: savedRow.assigned_worker_id,
        items: Array.isArray(savedRow.detalles_actividades)
          ? savedRow.detalles_actividades
          : updatedCuenta.items,
      };
      const nextList = cuentas.map((c) => (c.id === confirmed.id ? confirmed : c));
      try {
        localStorage.setItem(STORAGE_KEYS.CUENTAS, JSON.stringify(nextList));
      } catch {
        // Conservado en servidor
      }
      if (typeof window !== "undefined") {
        window.dispatchEvent(new CustomEvent("siggy_cuentas_cobro_updated"));
      }
    } else {
      confirmed = await this.saveCuentaCobro(updatedCuenta);
    }

    // Crear notificación para el facilitador
    let tituloNotif = "";
    let mensajeNotif = "";
    let tipoNotif: NotificacionFacilitador["tipo"] = "INFO";

    if (nuevoEstado === "APROBADA") {
      tipoNotif = "APROBADA";
      tituloNotif = `¡Cuenta de Cobro ${target.numero_consecutivo} Aprobada!`;
      mensajeNotif = `Tu cuenta de cobro del periodo ${target.periodo_mes_anio} por ${target.total_liquidado.toLocaleString("es-CO", { style: "currency", currency: "COP" })} ha sido APROBADA por ${revisorNombre}. Se enviará a tesorería para pago.`;
    } else if (
      nuevoEstado === "DEVUELTA" ||
      nuevoEstado === "REQUIERE_DETALLES"
    ) {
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
        facilitador_id: confirmed.facilitador_id,
        cuenta_cobro_id: target.id,
        tipo: tipoNotif,
        titulo: tituloNotif,
        mensaje: mensajeNotif,
        fecha: fechaRev,
        leida: false,
      });
    }

    return confirmed;
  },

  // Generar automáticamente una Cuenta de Cobro a partir de los eventos del Calendario
  async generarDesdeEventosCalendario(
    facilitadorId: string,
    facilitadorNombre: string,
    facilitadorDocumento: string,
    periodo: string,
    eventos: LudicaCalendarEvent[],
    tarifaHora: number | null = null,
    viaticos = 0,
  ): Promise<CuentaCobroFacilitador> {
    const guard = captureAccountGuard(),
      client = getSupabaseClient();
    if (
      !/^\d{4}-(0[1-9]|1[0-2])$/.test(periodo) ||
      !Number.isFinite(viaticos) ||
      viaticos < 0
    )
      throw new Error("Revisa período y viáticos.");
    let rows: Array<Record<string, any>>;
    if (client && isLiveSupabaseConfigured()) {
      const { data, error } = await client.rpc(
        "get_calendar_facilitator_work_items",
        { p_period: periodo, p_facilitator: facilitadorId },
      );
      guard();
      if (error)
        throw new Error(
          `No se pudo consultar el trabajo del calendario: ${error.message}`,
        );
      rows = data || [];
    } else {
      if (
        eventos.some(
          (row) =>
            row.technical_workspace_id && row.facilitador_id === facilitadorId,
        )
      )
        throw new Error(
          "Las horas técnicas reconocidas deben consultarse en la conexión compartida.",
        );
      rows = eventos
        .filter(
          (row) =>
            row.facilitador_id === facilitadorId &&
            row.status === "completed" &&
            bogotaDate(new Date(row.start_time)).slice(0, 7) === periodo,
        )
        .map((row) => ({
          event_id: row.id,
          titulo: row.title,
          empresa: row.company_name_snapshot,
          ubicacion: row.location_address,
          fecha: bogotaDate(new Date(row.start_time)),
          hora_inicio: bogotaTime(row.start_time),
          hora_fin: bogotaTime(row.end_time),
          horas:
            (Date.parse(row.end_time) - Date.parse(row.start_time)) / 3600000,
          consecutivo_siggy: row.consecutivo_siggy || "",
          categoria: row.category,
          eligible: true,
          rate_source: "declared_for_review",
        }));
    }
    const items: ItemCuentaCobro[] = rows.map((row) => {
      if (row.eligible !== true)
        throw new Error("Hay trabajo técnico con tarifa pendiente de definir.");
      const rate =
          row.rate_source === "technical_assignment"
            ? row.tarifa_hora
            : tarifaHora,
        hours = Number(row.horas);
      if (
        rate === null ||
        rate === undefined ||
        !Number.isFinite(Number(rate)) ||
        Number(rate) < 0 ||
        !Number.isFinite(hours) ||
        hours <= 0
      )
        throw new Error(
          "Define la tarifa declarada para las visitas completadas. La tarifa técnica conserva lo pactado en el proyecto.",
        );
      return {
        id: crypto.randomUUID(),
        evento_id: String(row.event_id),
        consecutivo_siggy: String(row.consecutivo_siggy || ""),
        fecha: String(row.fecha),
        hora_inicio: String(row.hora_inicio),
        hora_fin: String(row.hora_fin),
        horas: hours,
        empresa: String(row.empresa || ""),
        ubicacion: String(row.ubicacion || ""),
        actividad_titulo: String(row.titulo),
        categoria: String(row.categoria || ""),
        technical_execution_id: row.technical_execution_id || undefined,
        technical_workspace_id: row.technical_workspace_id || undefined,
        technical_assignment_id: row.technical_assignment_id || undefined,
        tarifa_hora: Number(rate),
        subtotal: hours * Number(rate),
      };
    });
    if (!items.length)
      throw new Error(
        "No hay visitas completadas propias u horas técnicas reconocidas disponibles en este período.",
      );
    const totalHoras = items.reduce((sum, item) => sum + item.horas, 0);
    const totalHonorarios = items.reduce((sum, item) => sum + item.subtotal, 0);
    const totalLiquidado = totalHonorarios + viaticos;

    const consecutivoNum = crypto.randomUUID().slice(0, 8);
    const nuevoConsecutivo = `CDC-${periodo.replace("-", "")}-${consecutivoNum}`;

    return {
      id: crypto.randomUUID(),
      numero_consecutivo: nuevoConsecutivo,
      facilitador_id: facilitadorId,
      facilitador_nombre: facilitadorNombre,
      facilitador_documento: facilitadorDocumento,
      periodo_mes_anio: periodo,
      fecha_radicacion: new Date().toISOString(),
      banco_nombre: "",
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
    periodo?: string,
  ): void {
    const list = periodo
      ? eventos.filter((ev) =>
          ev.start_time
            ? bogotaDate(new Date(ev.start_time)).slice(0, 7) === periodo
            : false,
        )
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
      let str = String(val);
      if (/^[=+\-@\t\r]/.test(str)) str = "'" + str;
      return `"${str.replace(/"/g, '""')}"`;
    };

    const rows = list.map((ev) => {
      const start = new Date(ev.start_time);
      const end = new Date(ev.end_time);
      const diffMs = end.getTime() - start.getTime();
      const horas = Math.max(
        0.5,
        Math.round((diffMs / (1000 * 60 * 60)) * 10) / 10,
      );
      const fac = facilitadores.find(
        (f) =>
          f.id === ev.facilitador_id ||
          (f.user_id && f.user_id === ev.assigned_worker_id),
      );

      return [
        escapeCsv(ev.consecutivo_siggy || "N/A"),
        escapeCsv(ev.start_time ? bogotaDate(new Date(ev.start_time)) : ""),
        escapeCsv(ev.start_time ? bogotaTime(ev.start_time) : ""),
        escapeCsv(ev.end_time ? bogotaTime(ev.end_time) : ""),
        escapeCsv(horas),
        escapeCsv(ev.company_name_snapshot || "Empresa Cliente"),
        escapeCsv(ev.location_address || "Cartagena"),
        escapeCsv(ev.title),
        escapeCsv(ev.category),
        escapeCsv(
          fac?.nombre_completo || ev.assigned_worker_name || "Sin asignar",
        ),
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
  async getNotificaciones(
    facilitadorId?: string,
  ): Promise<NotificacionFacilitador[]> {
    const guard = captureAccountGuard();
    let linkedPersonId: string | null = null;
    let linkedUserId: string | null = null;
    let notifs: NotificacionFacilitador[] = [];
    try {
      const stored = localStorage.getItem(STORAGE_KEYS.NOTIFICACIONES);
      if (stored) {
        notifs = (JSON.parse(stored) as NotificacionFacilitador[]).filter(
          (n) => !isDemoRecord(n),
        );
      } else {
        notifs = [];
      }
    } catch {
      notifs = [];
    }

    // Hidratar con Supabase si está disponible
    if (isLiveSupabaseConfigured()) {
      try {
        const client = getSupabaseClient();
        if (client) {
          let query = client
            .from("notificaciones_facilitador")
            .select("*")
            .order("creado_en", { ascending: false });
          if (facilitadorId && UUID_REGEX.test(facilitadorId)) {
            try {
              const { data: person } = await client
                .from("facilitadores")
                .select("id,user_id")
                .or(`id.eq.${facilitadorId},user_id.eq.${facilitadorId}`)
                .maybeSingle();
              linkedPersonId = person?.id || null;
              linkedUserId = person?.user_id || null;
            } catch {
              // Continuar con el facilitadorId directo si no se pudo resolver
            }
            const filterParts = new Set<string>([`facilitador_id.eq.${facilitadorId}`]);
            if (linkedPersonId) filterParts.add(`facilitador_id.eq.${linkedPersonId}`);
            if (linkedUserId) {
              filterParts.add(`facilitador_id.eq.${linkedUserId}`);
              filterParts.add(`user_id.eq.${linkedUserId}`);
            }
            query = query.or([...filterParts].join(","));
          } else if (facilitadorId) {
            query = query.eq("facilitador_id", facilitadorId);
          }
          const { data, error } = await query;
          guard();
          if (!error && data && data.length > 0) {
            const remote: NotificacionFacilitador[] = data
              .filter((row: any) => !isDemoRecord(row))
              .map((row: any) => ({
                id: row.id,
                facilitador_id: row.facilitador_id,
                cuenta_cobro_id: row.cuenta_cobro_id,
                tipo: row.tipo,
                titulo: row.titulo,
                mensaje: row.mensaje,
                fecha: row.creado_en || new Date().toISOString(),
                leida: Boolean(row.leida),
              }));
            notifs = [
              ...remote,
              ...notifs.filter((n) => !remote.some((r) => r.id === n.id)),
            ];
          }
        }
      } catch {
        guard();
        // Fallback local
      }
    }

    guard();
    if (facilitadorId) {
      return notifs.filter(
        (n) =>
          n.facilitador_id === facilitadorId ||
          (linkedPersonId && n.facilitador_id === linkedPersonId) ||
          (linkedUserId && n.facilitador_id === linkedUserId),
      );
    }
    return notifs;
  },

  async enviarNotificacion(notif: NotificacionFacilitador): Promise<void> {
    const list = await this.getNotificaciones();
    const updated = [notif, ...list];
    try {
      localStorage.setItem(
        STORAGE_KEYS.NOTIFICACIONES,
        JSON.stringify(updated),
      );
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
    const updated = list.map((n) =>
      n.id === notifId ? { ...n, leida: true } : n,
    );
    try {
      localStorage.setItem(
        STORAGE_KEYS.NOTIFICACIONES,
        JSON.stringify(updated),
      );
    } catch {
      // Ignorar
    }

    if (isLiveSupabaseConfigured()) {
      try {
        const client = getSupabaseClient();
        if (client) {
          await client
            .from("notificaciones_facilitador")
            .update({ leida: true })
            .eq("id", notifId);
        }
      } catch {
        // Ignorar en modo diferido
      }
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
    simulacion = false,
  ): Promise<{
    status: string;
    cuentas_afectadas: number;
    espacio_liberado_estimado_mb: number;
    simulacion: boolean;
  }> {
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
          const { data, error } = await client.rpc(
            "purgar_soportes_cuentas_pagadas",
            {
              p_retencion_dias: diasRetencion,
              p_simulacion: simulacion,
            },
          );
          if (!error && data) {
            resultado = data;
          }
        }
      } catch (err) {
        console.warn(
          "[CuentasCobroService] Error al purgar soportes en Supabase:",
          err,
        );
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
          c.estado === "PAGADA" &&
          !c.archivos_purgados &&
          fecha < cutoffDate
        ) {
          count++;
          return {
            ...c,
            soporte_cuenta_cobro_url: c.soporte_cuenta_cobro_url?.startsWith(
              "data:application/pdf",
            )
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
