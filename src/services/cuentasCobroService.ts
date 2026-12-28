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

export type RemovedSupports = { id:string; number:string; at:string };
async function retention(action:"list"|"simulate"|"purge"|"restore", days=90, copy?:string) {
  const guard = captureAccountGuard();
  const client = getSupabaseClient();
  if (!client || !isLiveSupabaseConfigured()) throw new Error("Conecta SIGGY a Supabase para gestionar los soportes.");
  const {data,error} = await client.rpc("billing_retention_today",{p_action:action,p_days:days,p_copy:copy ?? null});
  guard();
  if (error) throw new Error(error.message);
  const invalid = action === "list"
    ? !Array.isArray(data) || data.some(row => typeof row?.id !== "string" ||
        typeof row.number !== "string" || !Number.isFinite(Date.parse(row.at)))
    : data?.status !== "success" || (action !== "restore" &&
        (data.simulacion !== (action === "simulate") || !Number.isSafeInteger(data.cuentas_afectadas) || data.cuentas_afectadas < 0));
  if (invalid) throw new Error("El servidor no confirmó la operación de soportes.");
  if (action === "restore" || (action === "purge" && data.cuentas_afectadas > 0)) {
    // The RPC does not return support data. Never serve stale paid attachments on a failed refresh.
    try {
      const cached = JSON.parse(localStorage.getItem(STORAGE_KEYS.CUENTAS) || "[]") as CuentaCobroFacilitador[];
      localStorage.setItem(STORAGE_KEYS.CUENTAS,JSON.stringify(cached.filter(row => row.estado !== "PAGADA")));
    } catch { /* The server already confirmed the operation. */ }
    if (typeof window !== "undefined") window.dispatchEvent(new CustomEvent("siggy_cuentas_cobro_updated"));
  }
  return data;
}

export function scheduledHours(event: Pick<LudicaCalendarEvent, "start_time" | "end_time">) {
  const elapsed = Date.parse(event.end_time) - Date.parse(event.start_time);
  return Number.isFinite(elapsed) && elapsed > 0 ? elapsed / 3_600_000 : null;
}

type WorkItem = Record<string, any>;

export async function calendarWork(facilitator: string, period: string): Promise<WorkItem[]> {
  const guard = captureAccountGuard();
  const client = getSupabaseClient();
  if (!client) throw new Error("Conecta SIGGY para confirmar el trabajo disponible.");
  const { data, error } = await client.rpc("get_calendar_facilitator_work_items", {
    p_period: period, p_facilitator: facilitator,
  });
  guard();
  if (error || !Array.isArray(data)) throw new Error("No se pudo confirmar el trabajo del calendario.");
  return data;
}

function applicableRate(row: WorkItem, declared: number | null) {
  return row.rate_source === "technical_assignment" || row.rate_source === "field_plan" ? row.tarifa_hora : declared;
}

// Una visita técnica puede tener varias ejecuciones, cada una con horas y tarifa propias.
export function previewFees(work: WorkItem[], declared: number | null) {
  const result = new Map<string, { hours: number; fees: number; assigned: boolean } | null>();
  for (const item of work) {
    const id = item.event_id;
    if (!id || result.get(id) === null) continue;
    const rate = applicableRate(item, declared);
    const hours = Number(item.horas);
    if (item.eligible !== true || rate == null || !Number.isFinite(Number(rate)) || Number(rate) < 0 ||
        !Number.isFinite(hours) || hours <= 0 || (item.rate_source === "field_plan" &&
        (!Number.isSafeInteger(item.plan_revision) || item.plan_revision < 1))) {
      result.set(id, null);
      continue;
    }
    const total = result.get(id) ?? { hours: 0, fees: 0, assigned: false };
    total.hours += hours;
    total.fees += item.rate_source==="field_plan" ? Math.round(Math.round(hours*60)*Number(rate)/60) : hours*Number(rate);
    total.assigned ||= item.rate_source === "field_plan" || item.rate_source === "technical_assignment";
    result.set(id, total);
  }
  return result;
}

export const CuentasCobroService = {
  // Carga todas las cuentas de cobro (o filtradas por facilitador)
  async getCuentasCobro(
    facilitadorId?: string,
    requireFresh = false,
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
        if (!client && requireFresh) throw new Error("No se pudo conectar con la base de datos.");
        if (client) {
          let identityFilter: string | undefined;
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
            identityFilter = [...filterParts].join(",");
          }
          // A server page may be shorter than the requested range. Never publish
          // partial totals if the list changes or a page is duplicated mid-read.
          const data: Record<string,unknown>[] = [];
          const seen = new Set<string>();
          let total: number | null = null;
          do {
            let query = client.from("cuentas_cobro_facilitadores")
              .select("*", {count:"exact"})
              .order("creado_en", {ascending:false}).order("id");
            if (identityFilter) query = query.or(identityFilter);
            else if (facilitadorId) query = query.eq("facilitador_id",facilitadorId);
            const {data:page,error,count} = await query.range(data.length,data.length + 499);
            guard();
            if (error || !Array.isArray(page) || count == null || !Number.isSafeInteger(count) ||
                (total !== null && total !== count) || data.length + page.length > count ||
                (!page.length && data.length < count))
              throw new Error("No se pudo completar la lista de cuentas de cobro.");
            total = count;
            for (const row of page) {
              if (typeof row?.id !== "string" || seen.has(row.id))
                throw new Error("Cambió la lista de cuentas durante la consulta.");
              seen.add(row.id);
              data.push(row);
            }
          } while (data.length < total);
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
              banco_nombre: row.banco_nombre || "",
              tipo_cuenta: row.tipo_cuenta || "",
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
              actualizado_en: row.actualizado_en,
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
      } catch {
        guard();
        if (requireFresh) throw new Error("No se pudo confirmar la versión actual de las cuentas. Actualiza antes de continuar.");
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
          .select("id,facilitador_id,assigned_worker_id,detalles_actividades,actualizado_en")
          .single();
        guard();
        if (error) throw new Error(error.message);
        if (!saved)
          throw new Error("No se recibió la confirmación de la cuenta.");
        confirmed = {
          ...cuenta,
          facilitador_id: saved.facilitador_id,
          assigned_worker_id: saved.assigned_worker_id,
          actualizado_en: saved.actualizado_en,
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
    expected: CuentaCobroFacilitador,
    nuevoEstado: "APROBADA" | "DEVUELTA" | "RECHAZADA" | "REQUIERE_DETALLES",
    motivoObservacion?: string,
    soporteObservacionUrl?: string,
    revisorNombre = "Operaciones SIGGY",
  ): Promise<{ cuenta:CuentaCobroFacilitador; notificada:boolean }> {
    const guard = captureAccountGuard();
    const cuentaId = expected.id;
    if (!isLiveSupabaseConfigured()) throw new Error("Conecta Supabase para revisar la cuenta.");
    const cuentas = await this.getCuentasCobro(undefined,true);
    guard();
    const target = cuentas.find((c) => c.id === cuentaId);
    if (!target) throw new Error("La cuenta ya no está disponible. Actualiza la lista.");
    if (target.estado === "PAGADA" || target.estado === "BORRADOR" ||
        !target.actualizado_en || target.actualizado_en !== expected.actualizado_en ||
        target.estado !== expected.estado || target.fecha_radicacion !== expected.fecha_radicacion ||
        target.fecha_revision !== expected.fecha_revision || target.facilitador_id !== expected.facilitador_id ||
        target.total_liquidado !== expected.total_liquidado)
      throw new Error("La cuenta cambió o no admite revisión. Actualiza antes de continuar.");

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

    const client = getSupabaseClient();
    if (!client) throw new Error("No hay conexión para confirmar la revisión.");
    let review = client
      .from("cuentas_cobro_facilitadores")
      .update({
        estado: nuevoEstado,
        motivo_observacion: resolvedMotivo ?? null,
        soporte_observacion_url: resolvedSoporte ?? null,
        revisado_por: revisorNombre,
        fecha_revision: fechaRev,
      })
      .eq("id", cuentaId)
      .eq("actualizado_en",target.actualizado_en)
      .eq("estado", target.estado)
      .eq("fecha_radicacion",target.fecha_radicacion)
      .eq("facilitador_id",target.facilitador_id)
      .eq("total_liquidado",target.total_liquidado);
    review = target.fecha_revision ? review.eq("fecha_revision",target.fecha_revision) : review.is("fecha_revision",null);
    const { data: savedRow, error } = await review
      .select("id,facilitador_id,assigned_worker_id,detalles_actividades,estado,motivo_observacion,soporte_observacion_url,revisado_por,fecha_revision,actualizado_en")
      .single();
    guard();
    if (error || savedRow?.id !== cuentaId || savedRow.estado !== nuevoEstado) {
      throw new Error(
        error?.code === "PGRST116"
          ? "La cuenta cambió en otra sesión. Actualiza antes de volver a revisarla."
          : error?.message || "No se pudo confirmar la revisión de la cuenta.",
      );
    }
    const confirmed: CuentaCobroFacilitador = {
      ...updatedCuenta,
      fecha_revision: savedRow.fecha_revision ?? fechaRev,
      actualizado_en: savedRow.actualizado_en,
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

    let notificada = false;
    if (tituloNotif) {
      guard();
      notificada = await this.enviarNotificacion({
        id: crypto.randomUUID(),
        facilitador_id: confirmed.facilitador_id,
        cuenta_cobro_id: target.id,
        tipo: tipoNotif,
        titulo: tituloNotif,
        mensaje: mensajeNotif,
        fecha: fechaRev,
        leida: false,
      });
    }

    guard();
    return {cuenta:confirmed,notificada};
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
    const guard = captureAccountGuard();
    if (
      !/^\d{4}-(0[1-9]|1[0-2])$/.test(periodo) ||
      !Number.isFinite(viaticos) ||
      viaticos < 0 || !Number.isSafeInteger(Math.round(viaticos*100)) || Math.round(viaticos*100)/100!==viaticos
    )
      throw new Error("Revisa período y viáticos.");
    let rows: Array<Record<string, any>>;
    if (isLiveSupabaseConfigured()) {
      rows = await calendarWork(facilitadorId, periodo);
      guard();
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
      const claims = await this.getCuentasCobro(facilitadorId);
      guard();
      const used = new Set(claims.filter(c => !["BORRADOR","RECHAZADA"].includes(c.estado))
        .flatMap(c => (c.items || []).map(item => item.evento_id || (item as {event_id?:string}).event_id)));
      rows = eventos
        .filter(
          (row) =>
            row.facilitador_id === facilitadorId && !used.has(row.id) &&
            row.status === "completed" &&
            Date.parse(row.start_time) <= Date.now() &&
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
            scheduledHours(row),
          consecutivo_siggy: row.consecutivo_siggy || "",
          categoria: row.category,
          eligible: true,
          rate_source: "declared_for_review",
        }));
    }
    const seen = new Map<string,Set<string>>();
    const items: ItemCuentaCobro[] = rows.map((row) => {
      const eventId = typeof row?.event_id === "string" ? row.event_id.trim() : "";
      const executionId = row?.technical_execution_id ?? "";
      const previous = seen.get(eventId) ?? new Set<string>();
      // An unqualified legacy item covers the entire visit, including every partial execution.
      if (!eventId || typeof executionId !== "string" || executionId.trim() !== executionId ||
          previous.has(executionId) || previous.has("") || (!executionId && previous.size))
        throw new Error("La agenda contiene una actividad repetida o sin identificador. Actualiza antes de cobrar.");
      previous.add(executionId);
      seen.set(eventId, previous);
      if (row.eligible !== true)
        throw new Error("Hay trabajo técnico con tarifa pendiente de definir.");
      const rate = applicableRate(row, tarifaHora), hours = Number(row.horas);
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
      if(row.rate_source==="field_plan" && (executionId || !Number.isSafeInteger(row.plan_revision) || row.plan_revision<1))
        throw new Error("Actualiza el plan individual antes de preparar la cuenta.");
      if(row.field_revision==null && [row.transport_amount,row.transport_outbound,row.transport_return,row.transport_payer].some(v=>v!=null))
        throw new Error("Actualiza los transportes antes de preparar la cuenta.");
      const transport = row.field_revision == null ? undefined : {
        field_revision: row.field_revision, transport_amount: row.transport_amount,
        transport_outbound: row.transport_outbound, transport_return: row.transport_return,
        transport_payer: row.transport_payer,
      };
      if (transport && (!Number.isSafeInteger(transport.field_revision) || transport.field_revision<1 ||
          [transport.transport_outbound,transport.transport_return,transport.transport_amount].some(n=> !Number.isFinite(n)||n<0||Math.round(n*100)/100!==n) ||
          !["personal","shared","company","none"].includes(transport.transport_payer) ||
          (["personal","shared"].includes(transport.transport_payer)!==(transport.transport_amount>0)) ||
          Math.round(transport.transport_amount*100)!==Math.round(transport.transport_outbound*100)+Math.round(transport.transport_return*100)))
        throw new Error("Actualiza los transportes antes de preparar la cuenta.");
      return {
        ...transport,
        ...(row.rate_source==="field_plan"?{plan_revision:row.plan_revision}:{}),
        id: crypto.randomUUID(),
        evento_id: eventId,
        consecutivo_siggy: String(row.consecutivo_siggy || ""),
        fecha: String(row.fecha),
        hora_inicio: String(row.hora_inicio??""),
        hora_fin: String(row.hora_fin??""),
        horas: hours,
        empresa: String(row.empresa || ""),
        ubicacion: String(row.ubicacion || ""),
        actividad_titulo: String(row.titulo),
        categoria: String(row.categoria || ""),
        technical_execution_id: row.technical_execution_id || undefined,
        technical_workspace_id: row.technical_workspace_id || undefined,
        technical_assignment_id: row.technical_assignment_id || undefined,
        tarifa_hora: Number(rate),
        subtotal: row.rate_source==="field_plan" ? Math.round(Math.round(hours*60)*Number(rate)/60) : hours*Number(rate),
      };
    });
    if (!items.length)
      throw new Error(
        "No hay visitas completadas propias u horas técnicas reconocidas disponibles en este período.",
      );
    const totalHoras = items.reduce((sum, item) => sum + item.horas, 0);
    const totalHonorarios = items.reduce((sum, item) => sum + item.subtotal, 0);
    if(rows.some(r=>r.travel_pending===true))throw new Error("Hay una solicitud pendiente. Revisa Transporte en la app antes de radicar.");
    if(rows.some(r=>r.transport_ceiling!=null && (r.transport_amount??0)>r.transport_ceiling))
      throw new Error("Hay una visita que supera el transporte autorizado. Solicita el aumento desde la app.");
    if(viaticos>0 && rows.every(r=>r.other_ceiling==null))
      throw new Error("Consulta la autorización de otros viáticos antes de radicar.");
    if(rows.some(r=>r.other_ceiling!=null) && Math.round(viaticos*100)>rows.reduce((sum,r)=>sum+Math.round((r.other_ceiling??0)*100),0))
      throw new Error("Los otros viáticos superan lo autorizado. Revisa las solicitudes en la app.");
    const movilidad = items.reduce((sum,item)=>sum+Math.round((item.transport_amount??0)*100),0)/100;
    const totalViaticos = Math.round((movilidad + viaticos)*100)/100;
    const totalLiquidado = totalHonorarios + totalViaticos;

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
      total_viaticos: totalViaticos,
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
      const horas = scheduledHours(ev);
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
        escapeCsv(horas == null ? "" : Number(horas.toFixed(8))),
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
              guard();
              linkedPersonId = person?.id || null;
              linkedUserId = person?.user_id || null;
            } catch {
              guard();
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
          if (!error && Array.isArray(data)) {
            // An empty server result is authoritative. Do not revive old notifications from cache.
            notifs = data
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

  async enviarNotificacion(notif: NotificacionFacilitador): Promise<boolean> {
    const guard = captureAccountGuard();
    const client = getSupabaseClient();
    if (!client || !isLiveSupabaseConfigured()) return false;
    try {
      const {error} = await client.from("notificaciones_facilitador").insert({
        id: notif.id,
        facilitador_id: notif.facilitador_id,
        cuenta_cobro_id: notif.cuenta_cobro_id,
        tipo: notif.tipo,
        titulo: notif.titulo,
        mensaje: notif.mensaje,
        leida: notif.leida,
      });
      guard();
      if (error) return false;
    } catch { guard(); return false; }
    if (typeof window !== "undefined") {
      window.dispatchEvent(new CustomEvent("siggy_notificaciones_updated"));
    }
    return true;
  },

  async marcarLeida(notifId: string): Promise<void> {
    const guard = captureAccountGuard();
    const connected = isLiveSupabaseConfigured();
    if (connected) {
      const client = getSupabaseClient();
      if (!client) throw new Error("Conecta SIGGY para confirmar la lectura.");
      const {data,error} = await client.from("notificaciones_facilitador")
        .update({leida:true}).eq("id",notifId).select("id,leida").single();
      guard();
      if (error || data?.id !== notifId || data.leida !== true)
        throw new Error("No se pudo confirmar la lectura del aviso. Vuelve a intentarlo.");
    }
    try {
      const stored = localStorage.getItem(STORAGE_KEYS.NOTIFICACIONES);
      const rows: NotificacionFacilitador[] = JSON.parse(stored || "[]");
      if (rows.some(row => row.id === notifId)) {
        const updated = rows.map(row => row.id === notifId ? {...row,leida:true} : row);
        localStorage.setItem(STORAGE_KEYS.NOTIFICACIONES,JSON.stringify(updated));
      } else if (!connected) throw new Error("El aviso ya no está disponible.");
    } catch {
      if (!connected) throw new Error("No se pudo guardar la lectura del aviso en este navegador.");
    }
    if (typeof window !== "undefined") {
      window.dispatchEvent(new CustomEvent("siggy_notificaciones_updated"));
    }
  },

  async soportesRetiradosHoy():Promise<RemovedSupports[]> {
    return retention("list");
  },
  async recuperarSoportes(id:string) {
    await retention("restore",90,id);
  },
  async purgarSoportesAntiguos(
    diasRetencion = 90,
    simulacion = false,
  ): Promise<{
    status: string;
    cuentas_afectadas: number;
    espacio_liberado_estimado_mb: number;
    simulacion: boolean;
  }> {
    return retention(simulacion ? "simulate" : "purge",diasRetencion);
  },
};
