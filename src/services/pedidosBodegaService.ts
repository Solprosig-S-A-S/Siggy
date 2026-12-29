// ========================================================================================
// SERVICIO DE PEDIDOS DE BODEGA, CARRITO DE REQUISICIÓN E INVENTARIO CODIFICADO
// ========================================================================================
// Solprosig S.A.S. - Sistema Integral SST
// Cada elemento en bodega posee un código SKU/QR. Los facilitadores y coordinadores
// arman un carrito/pedido para dotar la actividad de campo y llevar el inventario exacto.
// ========================================================================================

import { readPages } from "./readPages";
import { appStorage as localStorage, captureAccountGuard, getAccountScope } from "../lib/accountStorage";
import { isDemoRecord } from "../lib/demoDataCleanup";
import { getSupabaseClient, isLiveSupabaseConfigured } from "../lib/supabase";

export interface InsumoBodegaItem {
  id: string;
  sku: string;
  nombre_insumo: string;
  categoria: string;
  unidad_medida: string;
  costo_unitario: number;
  stock_actual: number;
  stock_seguridad: number;
  ubicacion_bodega: string;
  es_retornable: boolean;
  codigo_barras_qr?: string;
  descripcion?: string;
  activo?: boolean;
}

export interface ItemCarritoPedido {
  sku: string;
  nombre_insumo: string;
  categoria: string;
  cantidad_solicitada: number;
  cantidad_despachada?: number;
  cantidad_devuelta?: number;
  condicion?: string;
  unidad_medida: string;
  es_retornable: boolean;
  ubicacion_bodega: string;
  codigo_barras_qr?: string;
  observaciones?: string;
}

export interface SolicitudInsumoAdicionalItem {
  sku: string;
  nombre_insumo: string;
  categoria?: string;
  cantidad: number;
  es_retornable: boolean;
  ubicacion_bodega?: string;
}

export interface SolicitudInsumoFacilitadorRecord {
  id: string;
  event_id: string;
  pedido_id?: string | null;
  consecutivo_siggy?: string | null;
  facilitador_id?: string | null;
  requested_by_user_id?: string | null;
  requested_by_name: string;
  items_solicitados: SolicitudInsumoAdicionalItem[];
  motivo: string;
  estado: "PENDIENTE" | "APROBADA" | "RECHAZADA";
  respuesta_siggy?: string | null;
  revisado_por?: string | null;
  revisado_por_nombre?: string | null;
  revisado_en?: string | null;
  creado_en?: string;
  actualizado_en?: string;
}

export type MaterialCatalogo = Pick<InsumoBodegaItem, "sku" | "nombre_insumo" | "categoria" | "es_retornable" | "ubicacion_bodega">;

export interface MaterialActividad {
  id: string;
  item_name: string;
  quantity_planned: number;
  quantity_checked_out: number;
  quantity_returned: number;
}

export interface PedidoBodegaRecord {
  id: string;
  numero_pedido: string;
  event_id?: string | null;
  consecutivo_siggy?: string | null;
  facilitador_id?: string | null;
  facilitador_nombre: string;
  empresa_cliente: string;
  actividad_titulo: string;
  fecha_actividad: string | null;
  estado_pedido:
    | "CARRITO_BORRADOR"
    | "SOLICITADO"
    | "DESPACHADO_BODEGA"
    | "EN_CAMPO"
    | "DEVUELTO_COMPLETO"
    | "NOVEDAD_PENDIENTE"
    | "CANCELADO";
  items_pedido: ItemCarritoPedido[];
  total_items_planeados: number;
  total_items_despachados: number;
  total_items_devueltos: number;
  responsable_bodega?: string;
  fecha_despacho?: string | null;
  fecha_devolucion?: string | null;
  observaciones?: string | null;
  codigo_qr_remision?: string | null;
  creado_en?: string;
  actualizado_en?: string;
}

const STORAGE_KEYS = {
  CATALOGO: "siggy_v45_insumos_catalogo",
  PEDIDOS: "siggy_v45_pedidos_bodega",
};

export const PedidosBodegaService = {
  // 1. Obtener catálogo maestro de elementos con código
  async getCatalogoInsumos(): Promise<InsumoBodegaItem[]> {
    const assertAccount = captureAccountGuard();
    let local: InsumoBodegaItem[] = [];
    try {
      const stored = localStorage.getItem(STORAGE_KEYS.CATALOGO);
      if (stored) {
        const parsed = JSON.parse(stored);
        local = Array.isArray(parsed) ? parsed.filter((row) => !isDemoRecord(row)) : [];
      }
    } catch {
      local = [];
    }

    if (isLiveSupabaseConfigured()) {
      try {
        const client = getSupabaseClient();
        if (client) {
          const { data, error } = await readPages<any>(()=>client
            .from("insumos_catalogo")
            .select("*")
            .order("categoria", { ascending: true })
            .order("sku", { ascending: true }).order("id"));
          assertAccount();

          if (!error && data) {
            const cleanData = (data as InsumoBodegaItem[]).filter((row) => !isDemoRecord(row));
            localStorage.setItem(STORAGE_KEYS.CATALOGO, JSON.stringify(cleanData));
            return cleanData;
          }
        }
      } catch (err) {
        console.warn("[PedidosBodegaService] Error remoto en catálogo, usando local:", err);
      }
    }

    return local;
  },

  // 2. Guardar o actualizar insumo en catálogo
  async saveInsumo(item: InsumoBodegaItem): Promise<InsumoBodegaItem> {
    const assertAccount = captureAccountGuard();
    const list = await this.getCatalogoInsumos();
    assertAccount();

    if (isLiveSupabaseConfigured()) {
      const client = getSupabaseClient();
      if (!client) throw new Error("No hay conexión con Supabase para guardar el insumo.");
      const { error } = await client.from("insumos_catalogo").upsert({
        sku: item.sku,
        nombre_insumo: item.nombre_insumo,
        categoria: item.categoria,
        unidad_medida: item.unidad_medida,
        costo_unitario: item.costo_unitario,
        stock_actual: item.stock_actual,
        stock_seguridad: item.stock_seguridad,
        ubicacion_bodega: item.ubicacion_bodega,
        es_retornable: item.es_retornable,
        codigo_barras_qr: item.codigo_barras_qr,
        descripcion: item.descripcion,
      }, { onConflict: "sku" });
      assertAccount();
      if (error) {
        throw new Error(error.message || "No se pudo guardar el insumo en Supabase.");
      }
    }

    const idx = list.findIndex((i) => i.sku === item.sku || i.id === item.id);
    if (idx >= 0) {
      list[idx] = { ...list[idx], ...item };
    } else {
      list.push(item);
    }
    localStorage.setItem(STORAGE_KEYS.CATALOGO, JSON.stringify(list));

    window.dispatchEvent(new CustomEvent("siggy_catalogo_insumos_updated"));
    return item;
  },

  // 3. Obtener pedidos de bodega
  async getPedidosBodega(eventId?: string): Promise<PedidoBodegaRecord[]> {
    const assertAccount = captureAccountGuard();
    let local: PedidoBodegaRecord[] = [];
    try {
      const stored = localStorage.getItem(STORAGE_KEYS.PEDIDOS);
      if (stored) local = JSON.parse(stored);
    } catch {
      local = [];
    }

    if (isLiveSupabaseConfigured()) {
      try {
        const client = getSupabaseClient();
        if (client) {
          const {data,error}=await readPages<any>(()=>{let query = client
            .from("pedidos_bodega_actividad")
            .select("*")
            .order("creado_en", { ascending: false });

          if (eventId) {
            query = query.eq("event_id", eventId);
          }

          return query.order("id")});
          assertAccount();
          if (!error && data) {
            const remoteRows = data as PedidoBodegaRecord[];
            const mergedCache = eventId
              ? [
                  ...remoteRows,
                  ...local.filter((p) => p.event_id !== eventId),
                ]
              : remoteRows;
            localStorage.setItem(
              STORAGE_KEYS.PEDIDOS,
              JSON.stringify(mergedCache),
            );
            return remoteRows;
          }
        }
      } catch (err) {
        console.warn("[PedidosBodegaService] Error remoto en pedidos, usando local:", err);
      }
    }

    if (eventId) {
      return local.filter((p) => p.event_id === eventId);
    }
    return local;
  },

  // 4. Crear nuevo pedido desde el carrito de requisición
  async crearPedidoBodega(
    datos: Omit<
      PedidoBodegaRecord,
      "id" | "numero_pedido" | "creado_en" | "actualizado_en" | "total_items_planeados" | "total_items_despachados" | "total_items_devueltos"
    >
  ): Promise<PedidoBodegaRecord> {
    const assertAccount = captureAccountGuard();
    const anio = new Date().getFullYear();
    const correlativo = (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
      ? crypto.randomUUID().slice(0, 8)
      : Date.now().toString(36)
    ).toUpperCase();
    const numeroPedido = `PED-BOD-${anio}-${correlativo}`;

    const totalPlaneados = datos.items_pedido.reduce(
      (sum, item) => sum + Math.max(1, Number(item.cantidad_solicitada) || 1),
      0
    );

    const nuevoPedido: PedidoBodegaRecord = {
      id: typeof crypto !== "undefined" && typeof crypto.randomUUID === "function" ? crypto.randomUUID() : "ped-" + Date.now().toString(36),
      numero_pedido: numeroPedido,
      event_id: datos.event_id || null,
      consecutivo_siggy: datos.consecutivo_siggy || null,
      facilitador_id: datos.facilitador_id || null,
      facilitador_nombre: datos.facilitador_nombre || "Facilitador por Asignar",
      empresa_cliente: datos.empresa_cliente || "Sin empresa asignada",
      actividad_titulo: datos.actividad_titulo || "Actividad SST de Campo",
      fecha_actividad: datos.fecha_actividad || null,
      estado_pedido: datos.estado_pedido || "SOLICITADO",
      items_pedido: datos.items_pedido,
      total_items_planeados: totalPlaneados,
      total_items_despachados: 0,
      total_items_devueltos: 0,
      responsable_bodega: datos.responsable_bodega || "Coordinación de Bodega",
      observaciones: datos.observaciones || "",
      codigo_qr_remision: `QR-PEDIDO-${numeroPedido}`,
      creado_en: new Date().toISOString(),
      actualizado_en: new Date().toISOString(),
    };

    // 4.1 Sincronizar primero en Supabase (pedidos_bodega_actividad y event_inventory)
    if (isLiveSupabaseConfigured()) {
      const client = getSupabaseClient();
      if (!client) throw new Error("No hay conexión con Supabase para crear el pedido.");
      const { data: saved, error: insertError } = await client.from("pedidos_bodega_actividad").insert({
        id: /^[0-9a-f-]{36}$/i.test(nuevoPedido.id) ? nuevoPedido.id : undefined,
        numero_pedido: nuevoPedido.numero_pedido,
        event_id: nuevoPedido.event_id,
        consecutivo_siggy: nuevoPedido.consecutivo_siggy,
        facilitador_id: nuevoPedido.facilitador_id,
        facilitador_nombre: nuevoPedido.facilitador_nombre,
        empresa_cliente: nuevoPedido.empresa_cliente,
        actividad_titulo: nuevoPedido.actividad_titulo,
        fecha_actividad: nuevoPedido.fecha_actividad,
        estado_pedido: nuevoPedido.estado_pedido,
        items_pedido: nuevoPedido.items_pedido,
        total_items_planeados: nuevoPedido.total_items_planeados,
        total_items_despachados: nuevoPedido.total_items_despachados,
        total_items_devueltos: nuevoPedido.total_items_devueltos,
        responsable_bodega: nuevoPedido.responsable_bodega,
        observaciones: nuevoPedido.observaciones,
        codigo_qr_remision: nuevoPedido.codigo_qr_remision,
      }).select("*").single();
      assertAccount();
      if (insertError) {
        throw new Error(insertError.message || "No se pudo registrar el pedido en Supabase.");
      }

      Object.assign(nuevoPedido, saved);
    }

    // 4.2 Guardar local tras confirmar en servidor (sin duplicar si ya vino en la consulta remota)
    const pedidos = await this.getPedidosBodega();
    assertAccount();
    const mergedPedidos = [
      nuevoPedido,
      ...pedidos.filter((p) => p.id !== nuevoPedido.id && p.numero_pedido !== nuevoPedido.numero_pedido),
    ];
    localStorage.setItem(STORAGE_KEYS.PEDIDOS, JSON.stringify(mergedPedidos));

    window.dispatchEvent(new CustomEvent("siggy_pedidos_bodega_updated", { detail: nuevoPedido }));
    return nuevoPedido;
  },

  async registrarMovimiento(
    pedido: PedidoBodegaRecord,
    accion: "dispatch" | "return",
    items?: Array<{ cantidadDevuelta: number; condicion: string; notas?: string }>,
  ): Promise<void> {
    const assertAccount = captureAccountGuard();
    const client = getSupabaseClient();
    if (!client) throw new Error("Conéctate a SIGGY para registrar el movimiento.");
    const { error } = await client.rpc("record_warehouse_movement", {
      p_order_id: pedido.id, p_action: accion, p_version: pedido.actualizado_en ?? null, p_items: items ?? null,
    });
    assertAccount();
    if (error) throw new Error(error.message);
    window.dispatchEvent(new CustomEvent("siggy_pedidos_bodega_updated"));
  },

  // 7. Consultar solicitudes de materiales adicionales enviadas por facilitadores
  async getSolicitudesAdicionales(eventId?: string): Promise<SolicitudInsumoFacilitadorRecord[]> {
    const assertAccount = captureAccountGuard();
    const client = getSupabaseClient();
    if (!client) throw new Error("Conéctate a SIGGY para consultar las solicitudes.");
    let query = client.from("solicitudes_insumos_facilitador").select("*").order("creado_en", { ascending: false });
    if (eventId) query = query.eq("event_id", eventId);
    const { data, error } = await query;
    assertAccount();
    if (error) throw new Error(error.message);
    return data as SolicitudInsumoFacilitadorRecord[];
  },

  async getMaterialesFacilitador(eventId: string) {
    const assertAccount = captureAccountGuard();
    const client = getSupabaseClient();
    if (!client) throw new Error("Conéctate a SIGGY para consultar los materiales de la actividad.");
    const [inventory, catalog, requests] = await Promise.all([
      client.from("event_inventory").select("id,item_name,quantity_planned,quantity_checked_out,quantity_returned").eq("event_id", eventId).order("item_name"),
      client.rpc("get_facilitator_material_catalog"),
      client.from("solicitudes_insumos_facilitador").select("id,event_id,requested_by_name,items_solicitados,motivo,estado,respuesta_siggy,creado_en")
        .eq("event_id", eventId).eq("requested_by_user_id", getAccountScope()).order("creado_en", { ascending: false }),
    ]);
    assertAccount();
    const error = inventory.error || catalog.error || requests.error;
    if (error) throw new Error(error.message || "No se pudieron consultar los materiales.");
    return {
      materiales: (inventory.data || []) as MaterialActividad[],
      catalogo: (catalog.data || []) as MaterialCatalogo[],
      solicitudes: (requests.data || []) as SolicitudInsumoFacilitadorRecord[],
    };
  },

  async crearSolicitudAdicional(input: Pick<SolicitudInsumoFacilitadorRecord,
    "id" | "event_id" | "requested_by_name" | "items_solicitados" | "motivo">): Promise<SolicitudInsumoFacilitadorRecord> {
    const assertAccount = captureAccountGuard();
    const client = getSupabaseClient();
    if (!client) throw new Error("Conéctate a SIGGY para enviar la solicitud.");
    if (!input.items_solicitados.length) throw new Error("Agrega al menos un material a la solicitud.");
    const { error } = await client.from("solicitudes_insumos_facilitador")
      .upsert({ ...input, motivo: input.motivo.trim(), estado: "PENDIENTE" }, { onConflict: "id", ignoreDuplicates: true });
    assertAccount();
    if (error) throw new Error(error.message || "No se pudo registrar la solicitud adicional.");
    const { data, error: readError } = await client.from("solicitudes_insumos_facilitador")
      .select("*").eq("id", input.id).eq("event_id", input.event_id).eq("requested_by_user_id", getAccountScope()).single();
    assertAccount();
    if (readError || !data) throw new Error("No se pudo confirmar la solicitud. Reintenta el mismo envío.");
    const created = data as SolicitudInsumoFacilitadorRecord;
    window.dispatchEvent(new CustomEvent("siggy_solicitudes_insumos_updated", { detail: created }));
    return created;
  },

  // 9. Permitir o rechazar desde SIGGY la solicitud adicional de un facilitador
  async revisarSolicitudAdicional(
    requestId: string,
    approve: boolean,
    responseText?: string,
  ): Promise<SolicitudInsumoFacilitadorRecord> {
    const assertAccount = captureAccountGuard();

    const client = getSupabaseClient();
    if (!client) throw new Error("Conéctate a SIGGY para revisar la solicitud.");
    const { data, error } = await client.rpc("review_facilitator_inventory_request", {
      p_request_id: requestId, p_approve: approve, p_response: responseText?.trim() || null,
    });
    assertAccount();
    if (error) throw new Error(error.message);
    window.dispatchEvent(new CustomEvent("siggy_solicitudes_insumos_updated"));
    window.dispatchEvent(new CustomEvent("siggy_pedidos_bodega_updated"));
    return data as SolicitudInsumoFacilitadorRecord;
  },
};
