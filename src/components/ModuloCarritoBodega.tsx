import { SavedInput, SavedSelect } from "./SavedOptions";
import { DailyHistory } from "./DailyHistory";
import {findInventoryCode,InventoryLabel,InventoryReader} from "./InventoryQr";
// ========================================================================================
// COMPONENTE: CARRITO DE BODEGA, REQUISICIONES Y PEDIDOS DE ELEMENTOS SST
// ========================================================================================
// Permite armar pedidos de dotación con códigos únicos (SKU/QR), controlar stock en bodega,
// despachar a facilitadores y recibir devoluciones con inventario en tiempo real.
// ========================================================================================

import React, { useState, useEffect, useMemo, useRef } from "react";
import {
  InsumoBodegaItem,
  ItemCarritoPedido,
  PedidoBodegaRecord,
  PedidosBodegaService,
  SolicitudInsumoFacilitadorRecord,
} from "../services/pedidosBodegaService";
import { getActualLocalEvents } from "../services/ludicaCalendarService";
import { appStorage } from "../lib/accountStorage";
import type { CotizacionGuardadaRecord, FacilitadorConPila } from "../types/enterprise";

interface ModuloCarritoBodegaProps {
  eventId?: string;
  consecutivoSiggy?: string;
  empresaNombre?: string;
  actividadTitulo?: string;
  facilitadorNombre?: string;
  onPedidoCreado?: (pedido: PedidoBodegaRecord) => void;
  onClose?: () => void;
}

export const ModuloCarritoBodega: React.FC<ModuloCarritoBodegaProps> = ({
  eventId,
  consecutivoSiggy,
  empresaNombre = "Sin empresa asignada",
  actividadTitulo = "Actividad operativa SST",
  facilitadorNombre = "Facilitador asignado",
  onPedidoCreado,
  onClose,
}) => {
  const [catalogo, setCatalogo] = useState<InsumoBodegaItem[]>([]);
  const [pedidos, setPedidos] = useState<PedidoBodegaRecord[]>([]);
  const [solicitudesExtra, setSolicitudesExtra] = useState<SolicitudInsumoFacilitadorRecord[]>([]);
  const [carrito, setCarrito] = useState<ItemCarritoPedido[]>([]);
  const [searchQuery, setSearchQuery] = useState("");
  const [exactSku, setExactSku] = useState<string>();
  const [categoriaFiltro, setCategoriaFiltro] = useState("TODAS");
  const [activeTab, setActiveTab] = useState<"CATALOGO" | "PEDIDOS_ACTIVOS" | "SOLICITUDES_FACILITADOR">("CATALOGO");
  const cargaActual = useRef(0);
  const [errorBodega, setErrorBodega] = useState("");
  const [solicitudFeedback, setSolicitudFeedback] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [pedidoExitoso, setPedidoExitoso] = useState<PedidoBodegaRecord | null>(null);
  const [observacionesPedido, setObservacionesPedido] = useState("");
  const [selectedServiceKey, setSelectedServiceKey] = useState("");
  const [destinoEventId, setDestinoEventId] = useState<string>(eventId || "");
  const [destinoConsecutivo, setDestinoConsecutivo] = useState<string>(consecutivoSiggy || "");
  const [destinoEmpresa, setDestinoEmpresa] = useState<string>(empresaNombre);
  const [destinoActividad, setDestinoActividad] = useState<string>(actividadTitulo);
  const [destinoFacilitador, setDestinoFacilitador] = useState<string>(facilitadorNombre);

  useEffect(() => {
    if (eventId) setDestinoEventId(eventId);
    if (consecutivoSiggy) setDestinoConsecutivo(consecutivoSiggy);
    if (empresaNombre && empresaNombre !== "Sin empresa asignada") setDestinoEmpresa(empresaNombre);
    if (actividadTitulo && actividadTitulo !== "Actividad operativa SST") setDestinoActividad(actividadTitulo);
    if (facilitadorNombre && facilitadorNombre !== "Facilitador asignado") setDestinoFacilitador(facilitadorNombre);
  }, [eventId, consecutivoSiggy, empresaNombre, actividadTitulo, facilitadorNombre]);

  const { serviceOptions, facilitatorOptions } = useMemo(() => {
    let cotizaciones: CotizacionGuardadaRecord[] = [];
    let facilitadores: FacilitadorConPila[] = [];
    try {
      const rawQuotes = appStorage.getItem("siggy_v45_cotizaciones");
      if (rawQuotes) cotizaciones = JSON.parse(rawQuotes) as CotizacionGuardadaRecord[];
    } catch {}
    try {
      const rawFac = appStorage.getItem("siggy_v45_facilitadores_pila");
      if (rawFac) facilitadores = JSON.parse(rawFac) as FacilitadorConPila[];
    } catch {}
    const events = getActualLocalEvents().filter((ev) => ev.status !== "cancelled");
    const services: Array<{
      key: string;
      label: string;
      eventId?: string;
      consecutivo?: string;
      empresa: string;
      actividad: string;
      facilitador?: string;
    }> = [];
    for (const ev of events) {
      services.push({
        key: `ev:${ev.id}`,
        label: `[Agenda] ${ev.consecutivo_siggy ? `${ev.consecutivo_siggy} · ` : ""}${ev.company_name_snapshot} · ${ev.title}`,
        eventId: ev.id,
        consecutivo: ev.consecutivo_siggy,
        empresa: ev.company_name_snapshot,
        actividad: ev.title,
        facilitador: ev.assigned_worker_name || undefined,
      });
    }
    for (const q of cotizaciones) {
      services.push({
        key: `q:${q.id}`,
        label: `[Cotización] ${q.codigo_consecutivo} · ${q.empresa_nombre} · ${q.tematica}`,
        consecutivo: q.codigo_consecutivo,
        empresa: q.empresa_nombre,
        actividad: q.tematica,
        facilitador: q.facilitador_nombre || undefined,
      });
    }
    const names = Array.from(
      new Set([
        ...facilitadores.map((f) => f.nombre_completo).filter(Boolean),
        ...events.map((ev) => ev.assigned_worker_name).filter(Boolean),
      ]),
    );
    return { serviceOptions: services, facilitatorOptions: names };
  }, [activeTab]);

  // Modal de Devolución
  const [pedidoDevolucion, setPedidoDevolucion] = useState<PedidoBodegaRecord | null>(null);
  const [devolucionInputs, setDevolucionInputs] = useState<
    Record<number, { cantidad: number; condicion: string; notas: string }>
  >({});

  // Modal de Registro de Nuevo Elemento SKU en Bodega
  const [showModalNuevoSku, setShowModalNuevoSku] = useState(false);
  const [nuevoSku, setNuevoSku] = useState("");
  const [nuevoNombre, setNuevoNombre] = useState("");
  const [nuevaCategoria, setNuevaCategoria] = useState("MATERIAL_LUDICO");
  const [nuevaUnidad, setNuevaUnidad] = useState("UNIDAD");
  const [nuevoStock, setNuevoStock] = useState(1);
  const [minimum,setMinimum]=useState(1);
  const [editing,setEditing]=useState<InsumoBodegaItem>();
  const [lowOnly,low]=useState(false);
  const [savingSku,pendingSku]=useState(false);
  const [skuError,warnSku]=useState("");
  const [nuevoCosto, setNuevoCosto] = useState(0);
  const [nuevaUbicacion, setNuevaUbicacion] = useState("Bodega Principal");
  const [nuevoRetornable, setNuevoRetornable] = useState(true);

  const handleGuardarNuevoInsumo = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!nuevoSku.trim() || !nuevoNombre.trim()) return;
    const skuNorm = nuevoSku.trim().toUpperCase();
    if(savingSku)return;
    if(!editing&&catalogo.some(x=>x.sku.toUpperCase()===skuNorm)){warnSku("Este SKU ya existe. Usa Editar para actualizarlo.");return;}
    pendingSku(true);warnSku("");
    try{
    await PedidosBodegaService.saveInsumo({
      ...editing,
      id: editing?.id??`sku-${Date.now().toString(36)}`,
      sku: editing?.sku??skuNorm,
      nombre_insumo: nuevoNombre.trim(),
      categoria: nuevaCategoria,
      unidad_medida: nuevaUnidad,
      costo_unitario: Number(nuevoCosto) || 0,
      stock_actual: Math.max(0, Number(nuevoStock) || 0),
      stock_seguridad: minimum,
      ubicacion_bodega: nuevaUbicacion.trim() || "Bodega Principal",
      es_retornable: nuevoRetornable,
      codigo_barras_qr: editing?.codigo_barras_qr||`QR-${skuNorm}`,
    });
    setNuevoSku("");
    setNuevoNombre("");
    setNuevoStock(1);
    setNuevoCosto(0);
    setShowModalNuevoSku(false);
    await cargarDatos();
    }catch(e){warnSku((e as Error).message);}finally{pendingSku(false);}
  };

  const cargarDatos = async () => {
    const carga = ++cargaActual.current;
    setIsLoading(true);
    try {
      const [cats, peds, sols] = await Promise.all([
        PedidosBodegaService.getCatalogoInsumos(),
        PedidosBodegaService.getPedidosBodega(eventId),
        PedidosBodegaService.getSolicitudesAdicionales(eventId),
      ]);
      if (carga !== cargaActual.current) return;
      setErrorBodega("");
      setCatalogo(cats);
      setPedidos(peds);
      setSolicitudesExtra(sols);
    } catch (error) {
      if (carga === cargaActual.current) setErrorBodega(error instanceof Error ? error.message : "No se pudo consultar Bodega.");
    } finally {
      if (carga === cargaActual.current) setIsLoading(false);
    }
  };

  useEffect(() => {
    cargarDatos();
    const handleActualizacion = () => cargarDatos();
    window.addEventListener("siggy_catalogo_insumos_updated", handleActualizacion);
    window.addEventListener("siggy_pedidos_bodega_updated", handleActualizacion);
    window.addEventListener("siggy_solicitudes_insumos_updated", handleActualizacion);
    const refresh = window.setInterval(() => { if (document.visibilityState === "visible") void cargarDatos(); }, 20000);
    window.addEventListener("focus", handleActualizacion);
    return () => {
      ++cargaActual.current;
      window.clearInterval(refresh);
      window.removeEventListener("focus", handleActualizacion);
      window.removeEventListener("siggy_catalogo_insumos_updated", handleActualizacion);
      window.removeEventListener("siggy_pedidos_bodega_updated", handleActualizacion);
      window.removeEventListener("siggy_solicitudes_insumos_updated", handleActualizacion);
    };
  }, [eventId]);

  const handleRevisarSolicitudExtra = async (
    sol: SolicitudInsumoFacilitadorRecord,
    aprobar: boolean,
  ) => {
    const nota = window.prompt(
      aprobar
        ? "Nota opcional para el facilitador (ej. Aprobado, pasa por bodega antes de salir):"
        : "Indica el motivo del rechazo para el facilitador:",
      aprobar ? "Autorizado y agregado al pedido de la actividad." : "",
    );
    if (nota === null) return;
    if (!aprobar && !nota.trim()) {
      setSolicitudFeedback("Debes escribir un motivo cuando rechazas una solicitud.");
      return;
    }
    setIsLoading(true);
    setSolicitudFeedback(null);
    try {
      await PedidosBodegaService.revisarSolicitudAdicional(sol.id, aprobar, nota);
      setSolicitudFeedback(
        aprobar
          ? `Solicitud de ${sol.requested_by_name} permitida y agregada al pedido de bodega.`
          : `Solicitud de ${sol.requested_by_name} marcada como rechazada.`,
      );
      await cargarDatos();
    } catch (err) {
      setSolicitudFeedback(err instanceof Error ? err.message : "No se pudo revisar la solicitud.");
    } finally {
      setIsLoading(false);
    }
  };

  const agregarAlCarrito = (item: InsumoBodegaItem) => {
    setCarrito((prev) => {
      const idx = prev.findIndex((c) => c.sku === item.sku);
      if (idx >= 0) {
        const clon = [...prev];
        clon[idx] = {
          ...clon[idx],
          cantidad_solicitada: clon[idx].cantidad_solicitada + 1,
        };
        return clon;
      }
      return [
        ...prev,
        {
          sku: item.sku,
          nombre_insumo: item.nombre_insumo,
          categoria: item.categoria,
          cantidad_solicitada: 1,
          unidad_medida: item.unidad_medida,
          es_retornable: item.es_retornable,
          ubicacion_bodega: item.ubicacion_bodega,
          codigo_barras_qr: item.codigo_barras_qr,
        },
      ];
    });
  };

  const modificarCantidad = (sku: string, delta: number) => {
    setCarrito((prev) =>
      prev
        .map((it) => {
          if (it.sku === sku) {
            const nueva = it.cantidad_solicitada + delta;
            return nueva > 0 ? { ...it, cantidad_solicitada: nueva } : null;
          }
          return it;
        })
        .filter(Boolean) as ItemCarritoPedido[]
    );
  };

  const handleConfirmarPedido = async () => {
    if (carrito.length === 0) return;
    setIsLoading(true);
    try {
      const creado = await PedidosBodegaService.crearPedidoBodega({
        event_id: destinoEventId || null,
        consecutivo_siggy: destinoConsecutivo || null,
        facilitador_nombre: destinoFacilitador,
        empresa_cliente: destinoEmpresa,
        actividad_titulo: destinoActividad,
        fecha_actividad: null,
        estado_pedido: "SOLICITADO",
        items_pedido: carrito,
        responsable_bodega: "Coordinación de Bodega",
        observaciones: observacionesPedido,
      });

      setPedidoExitoso(creado);
      setCarrito([]);
      setObservacionesPedido("");
      if (onPedidoCreado) onPedidoCreado(creado);
      await cargarDatos();
    } catch (error) {
      setErrorBodega(error instanceof Error ? error.message : "No se pudo registrar el pedido.");
    } finally {
      setIsLoading(false);
    }
  };

  const handleDespachar = async (pedido: PedidoBodegaRecord) => {
    if (!confirm("¿Confirmar la salida de los materiales de este pedido?")) return;
    try {
      await PedidosBodegaService.registrarMovimiento(pedido, "dispatch");
      await cargarDatos();
    } catch (error) {
      setErrorBodega(error instanceof Error ? error.message : "No se pudo registrar el despacho.");
    }
  };

  const abrirModalDevolucion = (pedido: PedidoBodegaRecord) => {
    setDevolucionInputs(Object.fromEntries(pedido.items_pedido.map((item, index) => [index, {
      cantidad: item.cantidad_devuelta ?? 0,
      condicion: item.condicion ?? "perfect",
      notas: "",
    }])));
    setPedidoDevolucion(pedido);
  };

  const handleConfirmarDevolucion = async () => {
    if (!pedidoDevolucion) return;
    try {
      const items = pedidoDevolucion.items_pedido.map((_, index) => ({
        cantidadDevuelta: devolucionInputs[index].cantidad,
        condicion: devolucionInputs[index].condicion,
        notas: devolucionInputs[index].notas,
      }));
      await PedidosBodegaService.registrarMovimiento(pedidoDevolucion, "return", items);
      setPedidoDevolucion(null);
      await cargarDatos();
    } catch (error) {
      setErrorBodega(error instanceof Error ? error.message : "No se pudo registrar la devolución.");
    }
  };

  const itemsFiltrados = catalogo.filter((it) => {
    const matchCat = categoriaFiltro === "TODAS" || it.categoria === categoriaFiltro;
    if(exactSku)return matchCat && it.sku===exactSku;
    const query = searchQuery.toLowerCase().trim();
    const matchQuery =
      !query ||
      (it.sku || "").toLowerCase().includes(query) ||
      (it.nombre_insumo || "").toLowerCase().includes(query) ||
      (it.codigo_barras_qr && it.codigo_barras_qr.toLowerCase().includes(query));
    return matchCat && matchQuery && (!lowOnly||it.stock_actual<=it.stock_seguridad);
  });

  const categorias = [
    ["TODAS", "Todas"],
    ["TECNOLOGIA", "Tecnología"],
    ["MATERIAL_LUDICO", "Material Lúdico"],
    ["AUDIOVISUAL", "Audiovisual"],
    ["MEDICION_HIGIENE", "Equipos de Medición Técnica"],
    ["BRIGADA_EMERGENCIA", "Brigada Emergencia"],
    ["SEGURIDAD_VIAL", "Seguridad Vial"],
    ["DOTACION_EPP", "Dotación EPP"],
    ["CONSUMIBLE", "Consumibles"],
  ] as const;
  const stockCategories = new Map<string,string>(categorias);
  const stockUnits = new Map<string,string>([["UNIDAD","Unidad"],["KIT","Kit"],["PAQUETE","Paquete"],["CAJA","Caja"],["SET","Set"]]);
  for (const item of catalogo) {
    if (item.categoria && !stockCategories.has(item.categoria)) stockCategories.set(item.categoria, item.categoria);
    if (item.unidad_medida && !stockUnits.has(item.unidad_medida)) stockUnits.set(item.unidad_medida, item.unidad_medida);
  }

  const totalUnidadesCarrito = carrito.reduce((sum, it) => sum + it.cantidad_solicitada, 0);
  const pedidosEnCampo = pedidos.filter((p) => p.estado_pedido === "DESPACHADO_BODEGA").length;
  const pedidosPendientes = pedidos.filter((p) => p.estado_pedido === "SOLICITADO").length;
  const solicitudesExtraPendientes = solicitudesExtra.filter((s) => s.estado === "PENDIENTE").length;

  return (
    <section className="work-panel">
      {errorBodega && <p role="alert" className="technical-error">{errorBodega}</p>}
      {/* Cabecera Estandarizada del Panel */}
      <div className="panel-header">
        <div>
          <span className="panel-step-badge">
            TRAZABILIDAD POR CÓDIGO SKU / QR · BODEGA EL NUEVO BOSQUE
          </span>
          <h2 style={{ fontSize: 17, marginTop: 4 }}>
            Bodega &amp; Requisición de Dotación SST
          </h2>
          <p className="text-muted" style={{ margin: "4px 0 0 0", fontSize: 12.5 }}>
            Cada elemento cuenta con código SKU y QR único. Los facilitadores y coordinadores arman el pedido para despachar y auditar el inventario de salida y retorno.
          </p>
        </div>

        <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
          <button
            type="button"
            className={activeTab === "CATALOGO" ? "action-btn-primary" : "action-btn-outline"}
            onClick={() => setActiveTab("CATALOGO")}
            style={{ fontSize: 12, padding: "6px 14px" }}
          >
            Catálogo &amp; Armar Carrito ({catalogo.length})
          </button>
          <button
            type="button"
            className={activeTab === "PEDIDOS_ACTIVOS" ? "action-btn-primary" : "action-btn-outline"}
            onClick={() => setActiveTab("PEDIDOS_ACTIVOS")}
            style={{ fontSize: 12, padding: "6px 14px" }}
          >
            Historial de Pedidos ({pedidos.length})
          </button>
          <button
            type="button"
            className={activeTab === "SOLICITUDES_FACILITADOR" ? "action-btn-primary" : "action-btn-outline"}
            onClick={() => setActiveTab("SOLICITUDES_FACILITADOR")}
            style={{ fontSize: 12, padding: "6px 14px" }}
          >
            Solicitudes de Campo ({solicitudesExtraPendientes > 0 ? `${solicitudesExtraPendientes} pend.` : solicitudesExtra.length})
          </button>
          <button
            type="button"
            className="action-btn-outline"
            onClick={() => {
              setEditing(undefined);warnSku("");setNuevoSku("");setNuevoNombre("");setNuevoStock(1);setMinimum(1);
              setNuevaCategoria("MATERIAL_LUDICO");setNuevaUnidad("UNIDAD");setNuevoCosto(0);
              setNuevaUbicacion("Bodega Principal");setNuevoRetornable(true);setShowModalNuevoSku(true);
            }}
            style={{ fontSize: 12, padding: "6px 14px" }}
          >
            + Registrar Elemento (SKU)
          </button>
          {onClose && (
            <button
              type="button"
              className="action-btn-outline"
              onClick={onClose}
              style={{ fontSize: 12, padding: "6px 12px" }}
            >
              Cerrar
            </button>
          )}
        </div>
      </div>

      <div className="panel-body">
        {/* KPIs de Control de Bodega */}
        <div className="kpi-grid-four">
          <div className="kpi-metric-box">
            <span className="kpi-eyebrow">Catálogo Codificado</span>
            <div className="kpi-value">{catalogo.length} SKUs</div>
            <span className="kpi-caption">Elementos con código único en bodega</span>
          </div>
          <div className="kpi-metric-box">
            <span className="kpi-eyebrow">Carrito Actual</span>
            <div className="kpi-value">{totalUnidadesCarrito} uds</div>
            <span className="kpi-caption">{carrito.length} referencias seleccionadas</span>
          </div>
          <div className="kpi-metric-box">
            <span className="kpi-eyebrow">Por Despachar</span>
            <div className="kpi-value" style={{ color: pedidosPendientes > 0 ? "var(--state-warning)" : undefined }}>
              {pedidosPendientes}
            </div>
            <span className="kpi-caption">Solicitudes listas para alistamiento</span>
          </div>
          <div className="kpi-metric-box">
            <span className="kpi-eyebrow">En Campo Activos</span>
            <div className="kpi-value" style={{ color: pedidosEnCampo > 0 ? "var(--state-safe)" : undefined }}>
              {pedidosEnCampo}
            </div>
            <span className="kpi-caption">Pedidos en custodia de facilitadores</span>
          </div>
        </div>

        {/* Alerta de Pedido Exitoso */}
        {pedidoExitoso && (
          <div
            className="surface-card"
            style={{
              background: "var(--state-safe-bg)",
              border: "1px solid var(--state-safe)",
              borderRadius: 10,
              padding: "14px 18px",
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              flexWrap: "wrap",
              gap: 12,
            }}
          >
            <div>
              <strong style={{ color: "var(--state-safe-ink)", fontSize: 14, display: "block" }}>
                Pedido de Bodega Generado con Éxito · {pedidoExitoso.numero_pedido}
              </strong>
              <p style={{ margin: "4px 0 0", fontSize: 12.5, color: "var(--ink-secondary)" }}>
                Se reservaron <strong>{pedidoExitoso.total_items_planeados} elementos</strong> para{" "}
                <strong>{pedidoExitoso.facilitador_nombre}</strong>. Sincronizado con el checklist móvil Flutter y Supabase.
              </p>
            </div>
            <button
              type="button"
              className="action-btn-primary"
              onClick={() => setPedidoExitoso(null)}
              style={{ fontSize: 12, padding: "6px 14px" }}
            >
              Entendido
            </button>
          </div>
        )}

        {/* VISTA 1: CATÁLOGO Y CARRITO DE PEDIDO */}
        {activeTab === "CATALOGO" && (
          <div className="bodega-layout">
            {/* Lado Izquierdo: Catálogo de Elementos */}
            <div>
              <div className="filter-search-bar" style={{ marginBottom: 14 }}>
                <select className="input-clean" aria-label="Filtrar por categoría" style={{maxWidth:300}}
                  value={categoriaFiltro} onChange={e => setCategoriaFiltro(e.target.value)}>
                  {Array.from(stockCategories, ([id,label]) => <option key={id} value={id}>{label}</option>)}
                </select>
                <input
                  type="text"
                  className="input-clean"
                  style={{ maxWidth: 340 }}
                  placeholder="Buscar por código SKU (ej. ACT-VR-QUEST3), nombre o QR..."
                  value={searchQuery}
                  onChange={(e) => {setExactSku(undefined);setSearchQuery(e.target.value);}}
                />
                <InventoryReader find={value=>{
                  const row=findInventoryCode(catalogo,value,it=>[it.codigo_barras_qr,it.sku]);
                  if(!row)return false;
                  setCategoriaFiltro("TODAS");low(false);setExactSku(row.sku);setSearchQuery(row.sku);return true;
                }}/>
                <button type="button" className={lowOnly?"action-btn-primary":"action-btn-outline"} aria-pressed={lowOnly}
                  onClick={()=>{low(!lowOnly);setCategoriaFiltro("TODAS");setExactSku(undefined);setSearchQuery("");}}>
                  En el mínimo o por debajo · {catalogo.filter(i=>i.stock_actual<=i.stock_seguridad).length}
                </button>
              </div>

              {itemsFiltrados.length === 0 ? (
                <div
                  className="surface-card"
                  style={{ padding: "36px 20px", textAlign: "center", color: "var(--ink-muted)" }}
                >
                  No se encontraron elementos en bodega con este filtro o código SKU.
                </div>
              ) : (
                <div className="bodega-catalog-grid">
                  {itemsFiltrados.map((it) => (
                    <article key={it.sku} className="bodega-item-card">
                      <div>
                        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, marginBottom: 8 }}>
                          <span className="mono-code" style={{ fontSize: 11, fontWeight: 800, color: "var(--area-ink)", background: "var(--area-tint)", padding: "2px 8px", borderRadius: 6, border: "1px solid var(--area-edge)" }}>
                            {it.sku}
                          </span>
                          <span
                            className="status-pill"
                            data-tone={it.es_retornable ? "safe" : "warning"}
                            style={{ fontSize: 10, padding: "2px 8px" }}
                          >
                            {it.es_retornable ? "Retornable" : "Consumible"}
                          </span>
                        </div>

                        <h4 style={{ margin: "0 0 6px 0", fontSize: 13.5, fontWeight: 700, color: "var(--ink-primary)", lineHeight: 1.35 }}>
                          {it.nombre_insumo}
                        </h4>
                        <InventoryLabel value={it.codigo_barras_qr||it.sku}/>
                        {it.stock_actual<=it.stock_seguridad&&<span className="status-pill" data-tone="warning">Revisar existencias · mínimo {it.stock_seguridad}</span>}

                        {it.descripcion && (
                          <p style={{ margin: "0 0 8px 0", fontSize: 12, color: "var(--ink-secondary)", lineHeight: 1.45 }}>
                            {it.descripcion}
                          </p>
                        )}

                        <div style={{ fontSize: 11, color: "var(--ink-muted)" }}>
                          Ubicación: <strong style={{ color: "var(--ink-secondary)" }}>{it.ubicacion_bodega}</strong>
                        </div>
                      </div>

                      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", borderTop: "1px solid var(--border-hairline)", paddingTop: 10 }}>
                        <div>
                          <small style={{ color: "var(--ink-muted)", fontSize: 10, display: "block" }}>Stock Bodega</small>
                          <strong style={{ color: it.stock_actual > 0 ? "var(--state-safe-ink)" : "var(--state-danger-ink)", fontSize: 13 }}>
                            {it.stock_actual} {it.unidad_medida}
                          </strong>
                        </div>

                        <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
                          <button
                            type="button"
                            className="action-btn-outline"
                            onClick={() => {
                              setNuevoSku(it.sku);
                              setEditing(it);setMinimum(it.stock_seguridad??1);warnSku("");
                              setNuevoNombre(it.nombre_insumo);
                              setNuevaCategoria(it.categoria);
                              setNuevaUnidad(it.unidad_medida);
                              setNuevoStock(it.stock_actual);
                              setNuevoCosto(it.costo_unitario);
                              setNuevaUbicacion(it.ubicacion_bodega);
                              setNuevoRetornable(it.es_retornable);
                              setShowModalNuevoSku(true);
                            }}
                            style={{ fontSize: 11.5, padding: "5px 10px" }}
                          >
                            Editar
                          </button>
                          <button
                            type="button"
                            className={it.stock_actual > 0 ? "action-btn-primary" : "action-btn-outline"}
                            onClick={() => agregarAlCarrito(it)}
                            disabled={it.stock_actual <= 0}
                            style={{ fontSize: 11.5, padding: "5px 12px" }}
                          >
                            + Agregar al Pedido
                          </button>
                        </div>
                      </div>
                    </article>
                  ))}
                </div>
              )}
            </div>

            {/* Lado Derecho: Carrito de Pedido para la Actividad */}
            <aside className="bodega-cart-panel" aria-label="Carrito de pedido de bodega">
              <DailyHistory section={"cart:" + JSON.stringify([destinoEventId,destinoConsecutivo])}
                label="Carrito de bodega" disabled={isLoading}
                title={destinoEmpresa + " · " + carrito.length + " referencias"}
                hint="Revisa las cantidades y el destino. Recuperar no envía un pedido."
                snapshot={carrito.length || observacionesPedido ? {carrito,observacionesPedido} : null}
                recover={copy => {
                  const items = copy.carrito.map(previous => {
                    const item = catalogo.find(row => row.sku === previous.sku && row.activo !== false);
                    if (!item) throw new Error("Ya no está disponible " + previous.nombre_insumo + ". Actualiza el catálogo.");
                    return {...previous,nombre_insumo:item.nombre_insumo,unidad_medida:item.unidad_medida,
                      categoria:item.categoria,es_retornable:item.es_retornable,ubicacion_bodega:item.ubicacion_bodega,
                      codigo_barras_qr:item.codigo_barras_qr};
                  });
                  setCarrito(items); setObservacionesPedido(copy.observacionesPedido); setPedidoExitoso(null);
                }} />
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", borderBottom: "1px solid var(--border-hairline)", paddingBottom: 10 }}>
                <div>
                  <span className="mono-code" style={{ fontSize: 10.5, color: "var(--area-ink)", fontWeight: 800 }}>
                    REQUISICIÓN DE SALIDA
                  </span>
                  <h3 style={{ margin: "2px 0 0 0", fontSize: 15, color: "var(--ink-primary)", fontWeight: 800 }}>
                    Carrito de Pedido ({carrito.length})
                  </h3>
                </div>
                {carrito.length > 0 && (
                  <button
                    type="button"
                    className="action-btn-outline"
                    onClick={() => setCarrito([])}
                    style={{ fontSize: 11, padding: "3px 8px" }}
                  >
                    Vaciar
                  </button>
                )}
              </div>

              {/* Metadatos del Destino conectados a Agenda y Cotizaciones */}
              <div
                style={{
                  background: "var(--bg-surface)",
                  border: "1px solid var(--border-hairline)",
                  padding: "10px 12px",
                  borderRadius: 8,
                  fontSize: 12,
                  display: "flex",
                  flexDirection: "column",
                  gap: 8,
                }}
              >
                {serviceOptions.length > 0 && (
                  <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 11.5, fontWeight: 600 }}>
                    <span>Vincular a servicio o actividad</span>
                    <select
                      className="input-clean"
                      style={{ height: 34, fontSize: 12 }}
                      value={selectedServiceKey}
                      onChange={(e) => {
                        const key = e.target.value;
                        setSelectedServiceKey(key);
                        const match = serviceOptions.find((opt) => opt.key === key);
                        if (!match) return;
                        setDestinoEventId(match.eventId || "");
                        setDestinoConsecutivo(match.consecutivo || "");
                        setDestinoEmpresa(match.empresa);
                        setDestinoActividad(match.actividad);
                        setDestinoFacilitador(match.facilitador || "Facilitador asignado");
                      }}
                    >
                      <option value="">Elegir actividad o cotización…</option>
                      {serviceOptions.map((opt) => (
                        <option key={opt.key} value={opt.key}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
                <div>
                  <span style={{ color: "var(--ink-muted)" }}>Actividad:</span>{" "}
                  <strong style={{ color: "var(--ink-primary)" }}>{destinoActividad}</strong>
                </div>
                <div>
                  <span style={{ color: "var(--ink-muted)" }}>Cliente:</span>{" "}
                  <span style={{ color: "var(--ink-secondary)" }}>{destinoEmpresa}</span>
                </div>
                {facilitatorOptions.length > 0 && facilitadorNombre === "Facilitador asignado" ? (
                  <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 11.5, fontWeight: 600 }}>
                    <span>Facilitador responsable</span>
                    <select
                      className="input-clean"
                      style={{ height: 34, fontSize: 12 }}
                      value={destinoFacilitador}
                      onChange={(e) => setDestinoFacilitador(e.target.value)}
                    >
                      <option value="Facilitador asignado">Seleccionar facilitador…</option>
                      {facilitatorOptions.map((name) => (
                        <option key={name} value={name}>
                          {name}
                        </option>
                      ))}
                    </select>
                  </label>
                ) : (
                  <div>
                    <span style={{ color: "var(--ink-muted)" }}>Facilitador:</span>{" "}
                    <strong style={{ color: "var(--area-ink)" }}>{destinoFacilitador}</strong>
                  </div>
                )}
              </div>

              {/* Lista de Ítems en Carrito */}
              <div style={{ maxHeight: 280, overflowY: "auto", display: "flex", flexDirection: "column", gap: 8 }}>
                {carrito.length === 0 ? (
                  <div
                    style={{
                      textAlign: "center",
                      padding: "28px 12px",
                      color: "var(--ink-muted)",
                      fontSize: 12,
                      border: "1px dashed var(--border-strong)",
                      borderRadius: 8,
                      background: "var(--bg-surface)",
                    }}
                  >
                    El carrito está vacío. Selecciona elementos del catálogo por su código SKU para armar la dotación de campo.
                  </div>
                ) : (
                  carrito.map((it) => (
                    <div key={it.sku} className="bodega-cart-line">
                      <div style={{ minWidth: 0, flex: 1 }}>
                        <span className="mono-code" style={{ color: "var(--area-ink)", fontSize: 10.5, fontWeight: 700, display: "block" }}>
                          {it.sku}
                        </span>
                        <strong
                          style={{
                            fontSize: 12,
                            color: "var(--ink-primary)",
                            display: "block",
                            whiteSpace: "nowrap",
                            overflow: "hidden",
                            textOverflow: "ellipsis",
                          }}
                        >
                          {it.nombre_insumo}
                        </strong>
                        <small style={{ color: "var(--ink-muted)", fontSize: 10.5 }}>
                          {it.es_retornable ? "Retornable a bodega" : "Consumible"}
                        </small>
                      </div>

                      <div style={{ display: "flex", alignItems: "center", gap: 6, flexShrink: 0 }}>
                        <button
                          type="button"
                          className="bodega-qty-btn"
                          onClick={() => modificarCantidad(it.sku, -1)}
                          aria-label={`Disminuir cantidad de ${it.nombre_insumo}`}
                        >
                          -
                        </button>
                        <span className="mono-code" style={{ fontSize: 12.5, fontWeight: 800, minWidth: 20, textAlign: "center" }}>
                          {it.cantidad_solicitada}
                        </span>
                        <button
                          type="button"
                          className="bodega-qty-btn"
                          onClick={() => modificarCantidad(it.sku, 1)}
                          aria-label={`Aumentar cantidad de ${it.nombre_insumo}`}
                        >
                          +
                        </button>
                      </div>
                    </div>
                  ))
                )}
              </div>

              {/* Observaciones */}
              <div className="field-group" style={{ margin: 0 }}>
                <label className="field-label" style={{ fontSize: 11.5 }}>
                  Observaciones de Alistamiento / Bodega
                </label>
                <textarea
                  className="input-clean"
                  placeholder="Instrucciones para bodega (ej. empacar en maleta rígida #2, verificar cargadores)..."
                  value={observacionesPedido}
                  onChange={(e) => setObservacionesPedido(e.target.value)}
                  rows={2}
                  style={{ minHeight: 68, fontSize: 12 }}
                />
              </div>

              <button
                type="button"
                className="action-btn-primary"
                onClick={handleConfirmarPedido}
                disabled={carrito.length === 0 || isLoading}
                style={{ width: "100%", padding: "10px 16px", fontSize: 13, fontWeight: 700 }}
              >
                {isLoading
                  ? "Procesando..."
                  : `Confirmar Pedido (${totalUnidadesCarrito} elementos)`}
              </button>
            </aside>
          </div>
        )}

        {/* VISTA 3: SOLICITUDES ADICIONALES DESDE LA APP DEL FACILITADOR */}
        {activeTab === "SOLICITUDES_FACILITADOR" && (
          <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
            {solicitudFeedback && (
              <div
                className="surface-card"
                style={{
                  padding: "10px 14px",
                  border: "1px solid var(--border-strong)",
                  background: "var(--bg-surface-elevated)",
                  fontSize: 12.5,
                  fontWeight: 600,
                }}
              >
                {solicitudFeedback}
              </div>
            )}

            {solicitudesExtra.length === 0 ? (
              <div
                className="surface-card"
                style={{ textAlign: "center", padding: "48px 20px", color: "var(--ink-muted)" }}
              >
                Ningún facilitador ha pedido materiales adicionales todavía. Cuando soliciten algo desde la app aparecerá aquí para permitirlo.
              </div>
            ) : (
              <div className="table-touch-container">
                <table className="financial-breakdown-table">
                  <thead>
                    <tr>
                      <th>Fecha</th>
                      <th>Facilitador</th>
                      <th>Materiales solicitados</th>
                      <th>Motivo</th>
                      <th>Estado</th>
                      <th>Decisión en SIGGY</th>
                    </tr>
                  </thead>
                  <tbody>
                    {solicitudesExtra.map((sol) => {
                      const tone =
                        sol.estado === "APROBADA"
                          ? "safe"
                          : sol.estado === "RECHAZADA"
                            ? "danger"
                            : "warning";
                      return (
                        <tr key={sol.id}>
                          <td className="mono-code" style={{ fontSize: 11 }}>
                            {sol.creado_en
                              ? new Date(sol.creado_en).toLocaleString("es-CO", {
                                  dateStyle: "short",
                                  timeStyle: "short",
                                })
                              : "Reciente"}
                          </td>
                          <td>
                            <strong>{sol.requested_by_name}</strong>
                            {sol.consecutivo_siggy && (
                              <div className="mono-code text-muted" style={{ fontSize: 10.5 }}>
                                {sol.consecutivo_siggy}
                              </div>
                            )}
                          </td>
                          <td>
                            <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                              {(sol.items_solicitados || []).map((it, idx) => (
                                <span
                                  key={`${sol.id}-${it.sku}-${idx}`}
                                  className="mono-code"
                                  style={{
                                    background: "var(--bg-surface-subtle)",
                                    border: "1px solid var(--border-hairline)",
                                    borderRadius: 5,
                                    padding: "2px 6px",
                                    fontSize: 11,
                                    color: "var(--ink-primary)",
                                  }}
                                >
                                  <strong>{it.nombre_insumo}</strong> ({it.cantidad}x)
                                </span>
                              ))}
                            </div>
                          </td>
                          <td style={{ fontSize: 12, maxWidth: 240 }}>
                            {sol.motivo || "Sin observación adicional"}
                            {sol.respuesta_siggy && (
                              <div className="text-muted" style={{ fontSize: 11, marginTop: 4 }}>
                                Respuesta: {sol.respuesta_siggy}
                              </div>
                            )}
                          </td>
                          <td>
                            <span className="status-pill" data-tone={tone}>
                              {sol.estado}
                            </span>
                          </td>
                          <td>
                            {sol.estado === "PENDIENTE" ? (
                              <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                                <button
                                  type="button"
                                  className="action-btn-primary"
                                  disabled={isLoading}
                                  onClick={() => handleRevisarSolicitudExtra(sol, true)}
                                  style={{ fontSize: 11.5, padding: "5px 10px" }}
                                >
                                  Permitir y Agregar
                                </button>
                                <button
                                  type="button"
                                  className="action-btn-outline"
                                  disabled={isLoading}
                                  onClick={() => handleRevisarSolicitudExtra(sol, false)}
                                  style={{ fontSize: 11.5, padding: "5px 10px" }}
                                >
                                  Rechazar
                                </button>
                              </div>
                            ) : (
                              <span className="mono-code text-muted" style={{ fontSize: 11 }}>
                                {sol.revisado_por_nombre || "Revisado"}
                              </span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        {/* VISTA 2: HISTORIAL DE PEDIDOS Y ESTADOS DE BODEGA */}
        {activeTab === "PEDIDOS_ACTIVOS" && (
          <div>
            {pedidos.length === 0 ? (
              <div
                className="surface-card"
                style={{ textAlign: "center", padding: "48px 20px", color: "var(--ink-muted)" }}
              >
                No hay pedidos registrados aún. Arma un carrito desde la pestaña Catálogo para generar el primer pedido.
              </div>
            ) : (
              <div className="table-touch-container">
                <table className="financial-breakdown-table">
                  <thead>
                    <tr>
                      <th>N° Pedido / Fecha</th>
                      <th>Actividad &amp; Cliente</th>
                      <th>Facilitador Responsable</th>
                      <th>Elementos Codificados (SKU)</th>
                      <th>Estado</th>
                      <th>Acción en Bodega</th>
                    </tr>
                  </thead>
                  <tbody>
                    {pedidos.map((p) => {
                      const tone =
                        p.estado_pedido === "DEVUELTO_COMPLETO"
                          ? "safe"
                          : p.estado_pedido === "DESPACHADO_BODEGA"
                          ? "warning"
                          : p.estado_pedido === "SOLICITADO"
                          ? "neutral"
                          : "danger";

                      return (
                        <tr key={p.id}>
                          <td className="mono-code">
                            <strong>{p.numero_pedido}</strong>
                            <div className="text-muted" style={{ fontSize: 10.5 }}>
                              {p.creado_en && !Number.isNaN(new Date(p.creado_en).getTime())
                                ? new Date(p.creado_en).toLocaleDateString("es-CO")
                                : "Fecha sin registrar"}
                            </div>
                          </td>
                          <td>
                            <strong>{p.actividad_titulo}</strong>
                            <div className="text-muted" style={{ fontSize: 11 }}>
                              {p.empresa_cliente}
                            </div>
                          </td>
                          <td>
                            <strong>{p.facilitador_nombre}</strong>
                          </td>
                          <td>
                            <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                              {(p.items_pedido || []).map((it) => (
                                <span
                                  key={it.sku}
                                  className="mono-code"
                                  style={{
                                    background: "var(--bg-surface-subtle)",
                                    border: "1px solid var(--border-hairline)",
                                    borderRadius: 5,
                                    padding: "2px 6px",
                                    fontSize: 11,
                                    color: "var(--ink-primary)",
                                  }}
                                >
                                  <strong>{it.nombre_insumo}</strong> · {it.sku || "Sin código"}
                                  <br />{it.cantidad_solicitada} previstas · {it.cantidad_despachada ?? "sin registro por línea"} entregadas
                                  {it.es_retornable && <> · {it.cantidad_devuelta ?? "sin registro por línea"} devueltas</>}
                                </span>
                              ))}
                            </div>
                          </td>
                          <td>
                            <span className="status-pill" data-tone={tone}>
                              {(p.estado_pedido || "").replace(/_/g, " ")}
                            </span>
                          </td>
                          <td>
                            {p.estado_pedido === "SOLICITADO" && (
                              <button
                                type="button"
                                className="action-btn-primary"
                                onClick={() => handleDespachar(p)}
                                style={{ fontSize: 11.5, padding: "5px 12px" }}
                              >
                                Despachar en Bodega ↗
                              </button>
                            )}
                            {["DESPACHADO_BODEGA", "EN_CAMPO", "NOVEDAD_PENDIENTE"].includes(p.estado_pedido) && (
                              <button
                                type="button"
                                className="action-btn-outline"
                                onClick={() => abrirModalDevolucion(p)}
                                style={{ fontSize: 11.5, padding: "5px 12px" }}
                              >
                                Recibir Devolución ↵
                              </button>
                            )}
                            {p.estado_pedido !== "SOLICITADO" && p.estado_pedido !== "DESPACHADO_BODEGA" && (
                              <span className="mono-code text-muted" style={{ fontSize: 11 }}>
                                Auditado
                              </span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}
      </div>

      {/* MODAL DE REGISTRO DE NUEVO ELEMENTO SKU EN BODEGA */}
      {showModalNuevoSku && (
        <div className="modal-backdrop-clean" onClick={() => setShowModalNuevoSku(false)}>
          <div className="modal-surface-clean" onClick={(e) => e.stopPropagation()}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 14 }}>
              <div>
                <span className="mono-code" style={{ fontSize: 11, color: "var(--area-ink)", fontWeight: 800 }}>
                  INVENTARIO DE BODEGA
                </span>
                <h3 style={{ margin: "4px 0 0 0", fontSize: 17, color: "var(--ink-primary)" }}>
                  Registrar Elemento con Código SKU
                </h3>
              </div>
              <button
                type="button"
                className="action-btn-outline"
                onClick={() => setShowModalNuevoSku(false)}
              >
                Cerrar
              </button>
            </div>

            <form onSubmit={handleGuardarNuevoInsumo} style={{ display: "flex", flexDirection: "column", gap: 12 }}>
              <div className="grid-two-columns" style={{ gap: 10 }}>
                <div className="field-group" style={{ margin: 0 }}>
                  <label className="field-label">Código SKU</label>
                  <input
                    type="text"
                    className="input-clean mono-code"
                    placeholder="Ej. BOD-001"
                    value={nuevoSku}
                    readOnly={!!editing}
                    onChange={(e) => setNuevoSku(e.target.value)}
                    required
                  />
                </div>
                <div className="field-group" style={{ margin: 0 }}>
                  <label className="field-label">Categoría</label>
                  <SavedSelect catalog="stock-category" label="Categoría" maxLength={80}
                    value={nuevaCategoria} onChange={setNuevaCategoria} reserved={["TODAS"]}
                    options={Array.from(stockCategories).filter(([id]) => id !== "TODAS")} />
                </div>
              </div>

              <div className="field-group" style={{ margin: 0 }}>
                <label className="field-label">Nombre del elemento</label>
                <input
                  type="text"
                  className="input-clean"
                  placeholder="Nombre real del insumo, equipo o material..."
                  value={nuevoNombre}
                  onChange={(e) => setNuevoNombre(e.target.value)}
                  required
                />
              </div>

              <div className="grid-two-columns" style={{ gap: 10 }}>
                <div className="field-group" style={{ margin: 0 }}>
                  <label className="field-label">Stock disponible</label>
                  <input
                    type="number"
                    className="input-clean"
                    min={0}
                    value={nuevoStock}
                    onChange={(e) => setNuevoStock(Number(e.target.value) || 0)}
                    required
                  />
                  <label className="field-label">Stock mínimo<input type="number" min={0} step={1} className="input-clean" value={minimum} required onChange={e=>setMinimum(Number(e.target.value))}/></label>
                </div>
                <div className="field-group" style={{ margin: 0 }}>
                  <label className="field-label">Unidad</label>
                  <SavedSelect catalog="stock-unit" label="Unidad de medida" maxLength={50}
                    value={nuevaUnidad} onChange={setNuevaUnidad} options={Array.from(stockUnits)} />
                </div>
              </div>

              <div className="grid-two-columns" style={{ gap: 10 }}>
                <div className="field-group" style={{ margin: 0 }}>
                  <label className="field-label">Ubicación en bodega</label>
                  <SavedInput catalog="inventory-location" aria-label="Ubicación en bodega"
                    options={catalogo.map(item => item.ubicacion_bodega || "")}
                    type="text"
                    className="input-clean"
                    value={nuevaUbicacion}
                    onChange={(e) => setNuevaUbicacion(e.target.value)}
                  />
                </div>
                <div className="field-group" style={{ margin: 0 }}>
                  <label className="field-label">Tipo de elemento</label>
                  <select
                    className="input-clean"
                    value={nuevoRetornable ? "RETORNABLE" : "CONSUMIBLE"}
                    onChange={(e) => setNuevoRetornable(e.target.value === "RETORNABLE")}
                  >
                    <option value="RETORNABLE">Retornable a bodega</option>
                    <option value="CONSUMIBLE">Consumible</option>
                  </select>
                </div>
              </div>

              <div style={{ display: "flex", justifyContent: "flex-end", gap: 10, marginTop: 6 }}>
                <button
                  type="button"
                  className="action-btn-outline"
                  onClick={() => setShowModalNuevoSku(false)}
                >
                  Cancelar
                </button>
                {skuError&&<p role="alert">{skuError}</p>}
                <button type="submit" className="action-btn-primary" disabled={savingSku}>
                  Guardar en Bodega
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL DE DEVOLUCIÓN DE BODEGA */}
      {pedidoDevolucion && (
        <div className="modal-backdrop-clean" onClick={() => setPedidoDevolucion(null)}>
          <div className="modal-surface-clean" style={{ maxWidth: 620 }} onClick={(e) => e.stopPropagation()}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 14 }}>
              <div>
                <span className="mono-code" style={{ fontSize: 11, color: "var(--area-ink)", fontWeight: 800 }}>
                  AUDITORÍA DE RETORNO A BODEGA
                </span>
                <h3 style={{ margin: "4px 0 0 0", fontSize: 17, color: "var(--ink-primary)" }}>
                  Recepción de Elementos ({pedidoDevolucion.numero_pedido})
                </h3>
              </div>
              <button
                type="button"
                className="action-btn-outline"
                onClick={() => setPedidoDevolucion(null)}
                style={{ fontSize: 12, padding: "4px 10px" }}
              >
                Cerrar
              </button>
            </div>

            <p style={{ margin: "0 0 16px 0", fontSize: 12.5, color: "var(--ink-secondary)" }}>
              Verifica las cantidades devueltas por <strong>{pedidoDevolucion.facilitador_nombre}</strong> y registra el estado físico de cada código SKU.
            </p>

            <div style={{ display: "flex", flexDirection: "column", gap: 10, marginBottom: 18 }}>
              {(pedidoDevolucion.items_pedido || []).map((it, index) => {
                if (!it.es_retornable) return null;
                const actual = devolucionInputs[index] || {
                  cantidad: it.cantidad_solicitada,
                  condicion: "perfect",
                  notas: "",
                };
                return (
                  <div
                    key={index}
                    style={{
                      background: "var(--bg-surface-elevated)",
                      border: "1px solid var(--border-hairline)",
                      padding: "10px 12px",
                      borderRadius: 8,
                      display: "grid",
                      gridTemplateColumns: "1fr 100px 140px",
                      gap: 10,
                      alignItems: "center",
                    }}
                  >
                    <div>
                      <span className="mono-code" style={{ fontSize: 10.5, color: "var(--area-ink)", fontWeight: 700 }}>
                        {it.sku}
                      </span>
                      <strong style={{ fontSize: 12.5, display: "block", color: "var(--ink-primary)" }}>
                        {it.nombre_insumo}
                      </strong>
                      <small style={{ color: "var(--ink-muted)", fontSize: 11 }}>
                        Despachados: {it.cantidad_despachada ?? it.cantidad_solicitada} uds
                      </small>
                    </div>

                    <div>
                      <label style={{ color: "var(--ink-secondary)", fontSize: 10.5, fontWeight: 700, display: "block", marginBottom: 3 }}>
                        Devueltos
                      </label>
                      <input
                        type="number"
                        className="input-clean"
                        min={0}
                        max={it.cantidad_despachada ?? it.cantidad_solicitada}
                        value={actual.cantidad}
                        onChange={(e) =>
                          setDevolucionInputs((prev) => ({
                            ...prev,
                            [index]: { ...actual, cantidad: Number(e.target.value) || 0 },
                          }))
                        }
                        style={{ padding: "5px 8px", fontSize: 12, height: 34 }}
                      />
                    </div>

                    <div>
                      <label style={{ color: "var(--ink-secondary)", fontSize: 10.5, fontWeight: 700, display: "block", marginBottom: 3 }}>
                        Estado Físico
                      </label>
                      <select
                        className="input-clean"
                        value={actual.condicion}
                        onChange={(e) =>
                          setDevolucionInputs((prev) => ({
                            ...prev,
                            [index]: { ...actual, condicion: e.target.value },
                          }))
                        }
                        style={{ padding: "5px 8px", fontSize: 11.5, height: 34 }}
                      >
                        <option value="perfect">Perfecto</option>
                        <option value="used">Usado Normal</option>
                        <option value="damaged">Dañado</option>
                        <option value="lost">Extraviado</option>
                      </select>
                    </div>
                  </div>
                );
              })}
            </div>

            <div style={{ display: "flex", justifyContent: "flex-end", gap: 10 }}>
              <button
                type="button"
                className="action-btn-outline"
                onClick={() => setPedidoDevolucion(null)}
              >
                Cancelar
              </button>
              <button
                type="button"
                className="action-btn-primary"
                onClick={handleConfirmarDevolucion}
              >
                Registrar Devolución e Inventario
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
};
