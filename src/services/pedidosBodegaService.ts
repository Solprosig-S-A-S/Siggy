// ========================================================================================
// SERVICIO DE PEDIDOS DE BODEGA, CARRITO DE REQUISICIÓN E INVENTARIO CODIFICADO
// ========================================================================================
// Solprosig S.A.S. - Sistema Integral SST
// Cada elemento en bodega posee un código SKU/QR. Los facilitadores y coordinadores
// arman un carrito/pedido para dotar la actividad de campo y llevar el inventario exacto.
// ========================================================================================

import { appStorage as localStorage, captureAccountGuard } from "../lib/accountStorage";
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
  unidad_medida: string;
  es_retornable: boolean;
  ubicacion_bodega: string;
  codigo_barras_qr?: string;
  observaciones?: string;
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
  fecha_actividad: string;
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
          const { data, error } = await client
            .from("insumos_catalogo")
            .select("*")
            .order("categoria", { ascending: true })
            .order("sku", { ascending: true });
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
          let query = client
            .from("pedidos_bodega_actividad")
            .select("*")
            .order("creado_en", { ascending: false });

          if (eventId) {
            query = query.eq("event_id", eventId);
          }

          const { data, error } = await query;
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
      fecha_actividad: datos.fecha_actividad || new Date().toISOString(),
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
      const { error: insertError } = await client.from("pedidos_bodega_actividad").insert({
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
      });
      assertAccount();
      if (insertError) {
        throw new Error(insertError.message || "No se pudo registrar el pedido en Supabase.");
      }

      // Si el pedido está asociado a un evento de calendario, sincronizar event_inventory
      if (nuevoPedido.event_id && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(nuevoPedido.event_id)) {
        const inventoryRows = nuevoPedido.items_pedido.map((it) => ({
          event_id: nuevoPedido.event_id,
          item_name: it.nombre_insumo,
          sku_referencia: it.sku,
          quantity_planned: it.cantidad_solicitada,
          quantity_checked_out: 0,
          quantity_returned: 0,
          condition_on_return: "perfect",
          notes: it.es_retornable ? "Retornable a bodega" : "Consumible en campo",
        }));

        const { error: invError } = await client.from("event_inventory").insert(inventoryRows);
        assertAccount();
        if (invError) {
          throw new Error(invError.message || "El pedido se registró, pero no se pudo sincronizar el inventario del evento.");
        }
      }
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

  // 5. Despachar pedido en Bodega (Entrega al facilitador)
  async despacharPedido(pedidoId: string, responsableBodega?: string): Promise<boolean> {
    const assertAccount = captureAccountGuard();
    const pedidos = await this.getPedidosBodega();
    assertAccount();
    const pedido = pedidos.find((p) => p.id === pedidoId || p.numero_pedido === pedidoId);
    if (
      !pedido ||
      (pedido.estado_pedido !== "CARRITO_BORRADOR" && pedido.estado_pedido !== "SOLICITADO")
    ) {
      return false;
    }

    const nowIso = new Date().toISOString();
    const nextResponsable = responsableBodega || pedido.responsable_bodega;

    // Transicionar estado primero en Supabase con guardia de estado previo para evitar doble descuento de stock
    if (isLiveSupabaseConfigured()) {
      const client = getSupabaseClient();
      if (!client) throw new Error("No hay conexión con Supabase para despachar el pedido.");
      const { data: updatedRow, error: dispatchError } = await client
        .from("pedidos_bodega_actividad")
        .update({
          estado_pedido: "DESPACHADO_BODEGA",
          fecha_despacho: nowIso,
          total_items_despachados: pedido.total_items_planeados,
          responsable_bodega: nextResponsable,
          actualizado_en: nowIso,
        })
        .match(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(pedido.id) ? { id: pedido.id } : { numero_pedido: pedido.numero_pedido })
        .in("estado_pedido", ["CARRITO_BORRADOR", "SOLICITADO"])
        .select("id")
        .maybeSingle();
      assertAccount();
      if (dispatchError) {
        throw new Error(dispatchError.message || "No se pudo despachar el pedido en Supabase.");
      }
      if (!updatedRow) {
        return false;
      }

      // Sincronizar checkout en event_inventory
      if (pedido.event_id) {
        for (const item of pedido.items_pedido) {
          await client
            .from("event_inventory")
            .update({
              quantity_checked_out: item.cantidad_solicitada,
              updated_at: nowIso,
            })
            .eq("event_id", pedido.event_id)
            .eq("sku_referencia", item.sku);
        }
      }
    }

    pedido.estado_pedido = "DESPACHADO_BODEGA";
    pedido.fecha_despacho = nowIso;
    pedido.total_items_despachados = pedido.total_items_planeados;
    pedido.responsable_bodega = nextResponsable;
    localStorage.setItem(STORAGE_KEYS.PEDIDOS, JSON.stringify(pedidos));

    // Descontar stock_actual solo tras confirmar la transición de estado
    const catalogo = await this.getCatalogoInsumos();
    assertAccount();
    for (const item of pedido.items_pedido) {
      const catItem = catalogo.find((c) => c.sku === item.sku);
      if (catItem) {
        const nuevoStock = Math.max(
          0,
          (Number(catItem.stock_actual) || 0) - Math.max(0, Number(item.cantidad_solicitada) || 0),
        );
        await this.saveInsumo({ ...catItem, stock_actual: nuevoStock });
      }
    }

    window.dispatchEvent(new CustomEvent("siggy_pedidos_bodega_updated", { detail: pedido }));
    return true;
  },

  // 6. Recibir devolución de bodega con verificación de estado y retorno a stock
  async recibirDevolucion(
    pedidoId: string,
    itemsDevueltos: Array<{ sku: string; cantidadDevuelta: number; condicion: string; notas?: string }>,
    observacionesGenerales?: string
  ): Promise<boolean> {
    const assertAccount = captureAccountGuard();
    const pedidos = await this.getPedidosBodega();
    assertAccount();
    const pedido = pedidos.find((p) => p.id === pedidoId || p.numero_pedido === pedidoId);
    if (
      !pedido ||
      (pedido.estado_pedido !== "DESPACHADO_BODEGA" && pedido.estado_pedido !== "EN_CAMPO")
    ) {
      return false;
    }

    const plannedBySku = new Map<string, number>();
    for (const item of pedido.items_pedido) {
      plannedBySku.set(item.sku, (plannedBySku.get(item.sku) || 0) + Math.max(0, Number(item.cantidad_solicitada) || 0));
    }

    let totalDevueltos = 0;
    let hayNovedad = false;
    const normalizedReturns = itemsDevueltos.map((ret) => {
      const maxAllowed = plannedBySku.get(ret.sku) ?? 0;
      const cant = Number(ret.cantidadDevuelta);
      if (!Number.isFinite(cant) || cant < 0 || cant > maxAllowed) {
        throw new Error(`La cantidad devuelta para ${ret.sku} debe estar entre 0 y ${maxAllowed}.`);
      }
      totalDevueltos += cant;
      if (ret.condicion !== "perfect" && ret.condicion !== "excellent") {
        hayNovedad = true;
      }
      return { ...ret, cantidadDevuelta: cant };
    });

    const nowIso = new Date().toISOString();
    const nextEstado = hayNovedad ? "NOVEDAD_PENDIENTE" : "DEVUELTO_COMPLETO";
    const nextObs = observacionesGenerales
      ? (pedido.observaciones ? pedido.observaciones + " | " : "") + observacionesGenerales
      : pedido.observaciones;

    // Transicionar estado primero en Supabase con guardia de estado previo para evitar reintegros duplicados
    if (isLiveSupabaseConfigured()) {
      const client = getSupabaseClient();
      if (!client) throw new Error("No hay conexión con Supabase para registrar la devolución.");
      const { data: updatedRow, error: returnError } = await client
        .from("pedidos_bodega_actividad")
        .update({
          estado_pedido: nextEstado,
          fecha_devolucion: nowIso,
          total_items_devueltos: totalDevueltos,
          observaciones: nextObs,
          actualizado_en: nowIso,
        })
        .match(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(pedido.id) ? { id: pedido.id } : { numero_pedido: pedido.numero_pedido })
        .in("estado_pedido", ["DESPACHADO_BODEGA", "EN_CAMPO"])
        .select("id")
        .maybeSingle();
      assertAccount();
      if (returnError) {
        throw new Error(returnError.message || "No se pudo registrar la devolución en Supabase.");
      }
      if (!updatedRow) {
        return false;
      }

      // Sincronizar check-in en event_inventory
      if (pedido.event_id) {
        for (const ret of normalizedReturns) {
          await client
            .from("event_inventory")
            .update({
              quantity_returned: ret.cantidadDevuelta,
              condition_on_return: ret.condicion,
              notes: ret.notas || null,
              updated_at: nowIso,
            })
            .eq("event_id", pedido.event_id)
            .eq("sku_referencia", ret.sku);
        }
      }
    }

    pedido.total_items_devueltos = totalDevueltos;
    pedido.fecha_devolucion = nowIso;
    pedido.estado_pedido = nextEstado;
    pedido.observaciones = nextObs;
    localStorage.setItem(STORAGE_KEYS.PEDIDOS, JSON.stringify(pedidos));

    // Reintegrar al stock_actual solo tras confirmar la transición de estado
    const catalogo = await this.getCatalogoInsumos();
    assertAccount();
    for (const ret of normalizedReturns) {
      if (ret.cantidadDevuelta <= 0) continue;
      if (ret.condicion === "damaged" || ret.condicion === "lost") continue;
      const catItem = catalogo.find((c) => c.sku === ret.sku);
      if (catItem && catItem.es_retornable !== false) {
        const nuevoStock = (Number(catItem.stock_actual) || 0) + ret.cantidadDevuelta;
        await this.saveInsumo({ ...catItem, stock_actual: nuevoStock });
      }
    }

    window.dispatchEvent(new CustomEvent("siggy_pedidos_bodega_updated", { detail: pedido }));
    return true;
  },
};
