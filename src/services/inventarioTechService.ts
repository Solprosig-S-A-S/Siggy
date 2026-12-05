// ========================================================================================
// SERVICIO DE INVENTARIO TECNOLÓGICO Y CADENA DE CUSTODIA (SOLPROSIG TECH CORE)
// ========================================================================================
// Conexión dual:
// 1. App Móvil Flutter: Escaneo de códigos QR con cámara, firmas digitales de actas y check-in de batería.
// 2. Siggy Web (Samuel Henríquez): Supervisión ejecutiva, reservas automáticas desde Cotizaciones y RLS.
// ========================================================================================

import { appStorage as localStorage, captureAccountGuard } from "../lib/accountStorage";
import { isDemoRecord } from "../lib/demoDataCleanup";
import { getSupabaseClient, isLiveSupabaseConfigured } from "../lib/supabase";
import {
  CustodiaDispositivo,
  DispositivoTecnologico,
  EstadoCustodiaPrestamo,
  EstadoOperativoActivo,
  INVENTARIO_TECNOLOGICO_SEED,
  TipoTecnologia,
} from "../types/enterprise";

const STORAGE_KEYS = {
  INVENTARIO: "siggy_v45_inventario_tecnologico",
  CUSTODIAS: "siggy_v45_custodia_dispositivos",
};

export const InventarioTechService = {
  // Obtener todo el inventario de activos tecnológicos
  async getInventarioTecnologico(): Promise<DispositivoTecnologico[]> {
    const assertAccount = captureAccountGuard();
    let local: DispositivoTecnologico[] = [];
    try {
      const stored = localStorage.getItem(STORAGE_KEYS.INVENTARIO);
      if (stored) {
        const parsed = JSON.parse(stored);
        local = Array.isArray(parsed) ? parsed.filter((row) => !isDemoRecord(row)) : [];
      } else {
        local = INVENTARIO_TECNOLOGICO_SEED;
      }
    } catch {
      local = INVENTARIO_TECNOLOGICO_SEED;
    }

    if (isLiveSupabaseConfigured()) {
      try {
        const client = getSupabaseClient();
        if (client) {
          const { data, error } = await client
            .from("inventario_tecnologico")
            .select("*")
            .order("codigo_activo", { ascending: true });
          assertAccount();

          if (!error && data) {
            const remote: DispositivoTecnologico[] = data.filter((row: any) => !isDemoRecord(row)).map((row: any) => ({
              id: row.id,
              codigo_activo: row.codigo_activo,
              nombre_dispositivo: row.nombre_dispositivo,
              tipo_tecnologia: row.tipo_tecnologia as TipoTecnologia,
              marca_modelo: row.marca_modelo || "",
              serial: row.serial,
              codigo_qr: row.codigo_qr,
              estado_operativo: row.estado_operativo as EstadoOperativoActivo,
              nivel_bateria_pct: row.nivel_bateria_pct !== null && row.nivel_bateria_pct !== undefined && Number.isFinite(Number(row.nivel_bateria_pct)) ? Number(row.nivel_bateria_pct) : 100,
              custodio_actual_id: row.custodio_actual_id,
              custodio_actual_nombre: row.custodio_actual_nombre,
              ubicacion_actual: row.ubicacion_actual || "Sede El Nuevo Bosque (Bodega Tech)",
              ultimo_check_in: row.ultimo_check_in || row.actualizado_en || new Date().toISOString(),
              especificaciones: typeof row.especificaciones === "object" ? row.especificaciones : {},
              foto_activo_url: row.foto_activo_url,
              creado_por: row.creado_por,
              creado_en: row.creado_en,
              actualizado_en: row.actualizado_en,
            }));

            // Merge local and remote
            const merged = [...remote];
            local.forEach((item) => {
              if (!merged.some((m) => m.id === item.id || m.codigo_activo === item.codigo_activo)) {
                merged.push(item);
              }
            });
            localStorage.setItem(STORAGE_KEYS.INVENTARIO, JSON.stringify(merged));
            return merged;
          }
        }
      } catch {
        // Fallback local seguro
      }
    }

    return local;
  },

  // Guardar o actualizar un activo tecnológico
  async saveDispositivo(dispositivo: DispositivoTecnologico): Promise<DispositivoTecnologico> {
    const assertAccount = captureAccountGuard();
    const list = await this.getInventarioTecnologico();
    assertAccount();
    const idx = list.findIndex((d) => d.id === dispositivo.id || d.codigo_activo === dispositivo.codigo_activo);
    let updated: DispositivoTecnologico[];

    let confirmedDispositivo: DispositivoTecnologico = {
      ...dispositivo,
      actualizado_en: new Date().toISOString(),
    };

    if (isLiveSupabaseConfigured()) {
      const client = getSupabaseClient();
      if (!client) throw new Error("No hay conexión con Supabase para guardar el dispositivo.");
      const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(dispositivo.id);
      const { data: savedRow, error } = await client
        .from("inventario_tecnologico")
        .upsert(
          {
            id: isUuid ? dispositivo.id : undefined,
            codigo_activo: dispositivo.codigo_activo,
            nombre_dispositivo: dispositivo.nombre_dispositivo,
            tipo_tecnologia: dispositivo.tipo_tecnologia,
            marca_modelo: dispositivo.marca_modelo,
            serial: dispositivo.serial,
            codigo_qr: dispositivo.codigo_qr,
            estado_operativo: dispositivo.estado_operativo,
            nivel_bateria_pct: dispositivo.nivel_bateria_pct,
            custodio_actual_id: dispositivo.custodio_actual_id,
            custodio_actual_nombre: dispositivo.custodio_actual_nombre,
            ubicacion_actual: dispositivo.ubicacion_actual,
            especificaciones: dispositivo.especificaciones || {},
            foto_activo_url: dispositivo.foto_activo_url,
            actualizado_en: confirmedDispositivo.actualizado_en,
          },
          { onConflict: "codigo_activo" },
        )
        .select("id")
        .maybeSingle();
      assertAccount();
      if (error || !savedRow?.id) {
        throw new Error(error?.message || "No se pudo confirmar el guardado del activo tecnológico en Supabase.");
      }
      confirmedDispositivo = { ...confirmedDispositivo, id: savedRow.id };
    }

    if (idx >= 0) {
      updated = [...list];
      updated[idx] = confirmedDispositivo;
    } else {
      updated = [confirmedDispositivo, ...list];
    }

    try {
      localStorage.setItem(STORAGE_KEYS.INVENTARIO, JSON.stringify(updated));
    } catch {}

    if (typeof window !== "undefined") {
      window.dispatchEvent(new CustomEvent("siggy_inventario_tech_updated", { detail: updated }));
    }

    return confirmedDispositivo;
  },

  // Retornar un dispositivo a bodega cerrando también cualquier préstamo activo en custodia_dispositivos
  async retornarDispositivoABodega(
    disp: DispositivoTecnologico,
  ): Promise<DispositivoTecnologico> {
    const assertAccount = captureAccountGuard();
    const nowIso = new Date().toISOString();
    const custodias = await this.getCustodias();
    assertAccount();

    if (isLiveSupabaseConfigured()) {
      const client = getSupabaseClient();
      if (!client) throw new Error("No hay conexión con Supabase para registrar el retorno.");
      if (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(disp.id)) {
        const { error: custodyError } = await client
          .from("custodia_dispositivos")
          .update({
            estado_prestamo: "RETORNADO",
            fecha_devolucion_real: nowIso,
            bateria_retorno_pct: disp.nivel_bateria_pct,
            observaciones_retorno:
              "Retorno a bodega registrado desde SIGGY Web.",
            actualizado_en: nowIso,
          })
          .eq("dispositivo_id", disp.id)
          .in("estado_prestamo", ["RESERVADO", "DESPACHADO", "EN_USO"]);
        assertAccount();
        if (custodyError) {
          throw new Error(custodyError.message || "No se pudo cerrar la custodia activa en Supabase.");
        }
      }
    }

    const saved = await this.saveDispositivo({
      ...disp,
      estado_operativo: "DISPONIBLE",
      custodio_actual_id: null,
      custodio_actual_nombre: null,
      ubicacion_actual: "Sede El Nuevo Bosque (Bodega Tech)",
      ultimo_check_in: nowIso,
    });
    assertAccount();

    const activeStates = new Set<EstadoCustodiaPrestamo>([
      "RESERVADO",
      "DESPACHADO",
      "EN_USO",
    ]);
    const updatedCustodias = custodias.map((c) =>
      c.dispositivo_id === disp.id && activeStates.has(c.estado_prestamo)
        ? {
            ...c,
            estado_prestamo: "RETORNADO" as EstadoCustodiaPrestamo,
            fecha_devolucion_real: nowIso,
            bateria_retorno_pct: disp.nivel_bateria_pct,
            observaciones_retorno:
              c.observaciones_retorno ||
              "Retorno a bodega registrado desde SIGGY Web.",
            actualizado_en: nowIso,
          }
        : c,
    );
    try {
      localStorage.setItem(
        STORAGE_KEYS.CUSTODIAS,
        JSON.stringify(updatedCustodias),
      );
    } catch {}

    if (typeof window !== "undefined") {
      window.dispatchEvent(
        new CustomEvent("siggy_custodias_updated", { detail: updatedCustodias }),
      );
    }

    return saved;
  },

  // Obtener historial de custodias y préstamos
  async getCustodias(): Promise<CustodiaDispositivo[]> {
    const assertAccount = captureAccountGuard();
    let local: CustodiaDispositivo[] = [];
    try {
      const stored = localStorage.getItem(STORAGE_KEYS.CUSTODIAS);
      if (stored) local = JSON.parse(stored);
    } catch {}

    if (isLiveSupabaseConfigured()) {
      try {
        const client = getSupabaseClient();
        if (client) {
          const { data, error } = await client
            .from("custodia_dispositivos")
            .select("*")
            .order("fecha_prestamo", { ascending: false });
          assertAccount();

          if (!error && data && data.length > 0) {
            const remote: CustodiaDispositivo[] = data.map((row: any) => ({
              id: row.id,
              dispositivo_id: row.dispositivo_id,
              consecutivo_siggy: row.consecutivo_siggy,
              evento_calendario_id: row.evento_calendario_id,
              empresa_cliente: row.empresa_cliente,
              facilitador_id: row.facilitador_id,
              assigned_worker_id: row.assigned_worker_id,
              facilitador_nombre: row.facilitador_nombre,
              fecha_prestamo: row.fecha_prestamo,
              fecha_devolucion_esperada: row.fecha_devolucion_esperada,
              fecha_devolucion_real: row.fecha_devolucion_real,
              estado_prestamo: row.estado_prestamo as EstadoCustodiaPrestamo,
              bateria_salida_pct: row.bateria_salida_pct !== null && row.bateria_salida_pct !== undefined && Number.isFinite(Number(row.bateria_salida_pct)) ? Number(row.bateria_salida_pct) : undefined,
              bateria_retorno_pct: row.bateria_retorno_pct !== null && row.bateria_retorno_pct !== undefined && Number.isFinite(Number(row.bateria_retorno_pct)) ? Number(row.bateria_retorno_pct) : undefined,
              acta_entrega_firma_url: row.acta_entrega_firma_url,
              foto_estado_salida_url: row.foto_estado_salida_url,
              foto_estado_retorno_url: row.foto_estado_retorno_url,
              observaciones_salida: row.observaciones_salida,
              observaciones_retorno: row.observaciones_retorno,
              autorizado_por: row.autorizado_por,
              creado_en: row.creado_en,
              actualizado_en: row.actualizado_en,
            }));
            const merged = [
              ...remote,
              ...local.filter((item) => !remote.some((r) => r.id === item.id)),
            ];
            localStorage.setItem(STORAGE_KEYS.CUSTODIAS, JSON.stringify(merged));
            return merged;
          }
        }
      } catch {}
    }

    return local;
  },

  // Registrar un préstamo o entrega en custodia
  async registrarCustodia(custodia: CustodiaDispositivo): Promise<CustodiaDispositivo> {
    const assertAccount = captureAccountGuard();
    const list = await this.getCustodias();
    assertAccount();
    let confirmedCustodia: CustodiaDispositivo = { ...custodia };

    if (isLiveSupabaseConfigured()) {
      const client = getSupabaseClient();
      if (!client) throw new Error("No hay conexión con Supabase para registrar la custodia.");
      const { data: savedRow, error } = await client
        .from("custodia_dispositivos")
        .upsert({
          id: /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(custodia.id) ? custodia.id : undefined,
          dispositivo_id: custodia.dispositivo_id,
          consecutivo_siggy: custodia.consecutivo_siggy,
          evento_calendario_id: custodia.evento_calendario_id,
          empresa_cliente: custodia.empresa_cliente,
          facilitador_id: custodia.facilitador_id,
          assigned_worker_id: custodia.assigned_worker_id,
          facilitador_nombre: custodia.facilitador_nombre,
          fecha_prestamo: custodia.fecha_prestamo,
          fecha_devolucion_esperada: custodia.fecha_devolucion_esperada,
          fecha_devolucion_real: custodia.fecha_devolucion_real,
          estado_prestamo: custodia.estado_prestamo,
          bateria_salida_pct: custodia.bateria_salida_pct,
          bateria_retorno_pct: custodia.bateria_retorno_pct,
          acta_entrega_firma_url: custodia.acta_entrega_firma_url,
          foto_estado_salida_url: custodia.foto_estado_salida_url,
          foto_estado_retorno_url: custodia.foto_estado_retorno_url,
          observaciones_salida: custodia.observaciones_salida,
          observaciones_retorno: custodia.observaciones_retorno,
          autorizado_por: custodia.autorizado_por,
        })
        .select("id")
        .maybeSingle();
      assertAccount();
      if (error || !savedRow?.id) {
        throw new Error(error?.message || "No se pudo confirmar el registro de custodia en Supabase.");
      }
      confirmedCustodia = { ...confirmedCustodia, id: savedRow.id };
    }

    const updated = [
      confirmedCustodia,
      ...list.filter((item) => item.id !== confirmedCustodia.id && item.id !== custodia.id),
    ];
    try {
      localStorage.setItem(STORAGE_KEYS.CUSTODIAS, JSON.stringify(updated));
    } catch {}

    // Sincronizar estado en inventario solo tras confirmar la custodia
    const inventario = await this.getInventarioTecnologico();
    assertAccount();
    const targetDisp = inventario.find((d) => d.id === confirmedCustodia.dispositivo_id);
    if (targetDisp) {
      targetDisp.estado_operativo = confirmedCustodia.estado_prestamo === "RESERVADO" ? "RESERVADO" : "EN_CUSTODIA_CAMPO";
      targetDisp.custodio_actual_id = confirmedCustodia.facilitador_id;
      targetDisp.custodio_actual_nombre = confirmedCustodia.facilitador_nombre;
      targetDisp.ubicacion_actual = `En Campo · ${confirmedCustodia.empresa_cliente}`;
      if (confirmedCustodia.bateria_salida_pct !== undefined) {
        targetDisp.nivel_bateria_pct = confirmedCustodia.bateria_salida_pct;
      }
      await this.saveDispositivo(targetDisp);
      assertAccount();
    }

    if (typeof window !== "undefined") {
      window.dispatchEvent(new CustomEvent("siggy_custodias_updated", { detail: updated }));
    }

    return confirmedCustodia;
  },

  // Check de disponibilidad para el Cotizador Tri-Panel (Opción 2)
  async checkDisponibilidad(tipo: TipoTecnologia): Promise<{
    disponibles: number;
    total: number;
    itemsDisponibles: DispositivoTecnologico[];
  }> {
    const todos = await this.getInventarioTecnologico();
    const filtrados = todos.filter((d) => d.tipo_tecnologia === tipo);
    const disponibles = filtrados.filter((d) => d.estado_operativo === "DISPONIBLE");

    return {
      disponibles: disponibles.length,
      total: filtrados.length,
      itemsDisponibles: disponibles,
    };
  },

  // Reservar equipos automáticamente para una cotización aprobada o agendada
  async reservarEquiposParaCotizacion(params: {
    consecutivo: string;
    empresa: string;
    tipo: TipoTecnologia;
    cantidad: number;
    facilitadorNombre?: string;
    facilitadorId?: string;
    fechaEsperada?: string;
  }): Promise<DispositivoTecnologico[]> {
    const assertAccount = captureAccountGuard();
    const { itemsDisponibles } = await this.checkDisponibilidad(params.tipo);
    assertAccount();
    const seleccionados = itemsDisponibles.slice(0, Math.max(0, Math.floor(params.cantidad)));

    for (const disp of seleccionados) {
      const nuevaCustodia: CustodiaDispositivo = {
        id: crypto.randomUUID(),
        dispositivo_id: disp.id,
        consecutivo_siggy: params.consecutivo,
        empresa_cliente: params.empresa,
        facilitador_id: params.facilitadorId,
        facilitador_nombre: params.facilitadorNombre || "Facilitador por asignar",
        fecha_prestamo: new Date().toISOString(),
        fecha_devolucion_esperada: params.fechaEsperada,
        estado_prestamo: "RESERVADO",
        bateria_salida_pct: disp.nivel_bateria_pct,
        observaciones_salida: `Reserva automática generada desde cotización ${params.consecutivo}. Preparar en Bodega Tech El Nuevo Bosque.`,
      };
      await this.registrarCustodia(nuevaCustodia);
      assertAccount();
    }

    return seleccionados;
  },
};
