import {OrderFocus} from "./OrderFocus";
import { WorkspaceIcon } from "./WorkspaceIcon";
import { SavedInput } from "./SavedOptions";
import { DailyHistory } from "./DailyHistory";
// ========================================================================================
// MÓDULO 6: CADENA DE SUMINISTRO A DOMICILIO Y TABULADOR DE TRANSPORTE
// ========================================================================================

import React, { useEffect, useState } from "react";
import { InsumoHomologado, OrdenLogisticaRecord, ZonaTransporte } from "../types/enterprise";
import { formatCOPCurrency } from "../lib/supabase";
import {
  ALTO_BOSQUE_TARIFF_TABLE,
  ALTO_BOSQUE_ZONE_SUMMARY,
} from "../services/cartagenaTransportCalculator";
import { ModuloCarritoBodega } from "./ModuloCarritoBodega";

export interface BodegaPresetTarget {
  eventId?: string;
  consecutivoSiggy?: string;
  empresaNombre?: string;
  actividadTitulo?: string;
  facilitadorNombre?: string;
  requestKey?: string;
}

interface ModuloLogisticaTransporteProps {
  ordenesLogistica: OrdenLogisticaRecord[];
  catalogoInsumos: InsumoHomologado[];
  zonasTransporte: ZonaTransporte[];
  onAdvanceLogisticsState: (orden: OrdenLogisticaRecord) => Promise<void>;
  onUpdateZonaTransporte?: (id: string, nuevaTarifaBase: number) => Promise<boolean>;
  onCreateZonaTransporte?: (zona: ZonaTransporte) => Promise<boolean>;
  onOpenQuote?: (code: string) => void;
  initialBodegaTarget?: BodegaPresetTarget | null;
}

export const ModuloLogisticaTransporte: React.FC<ModuloLogisticaTransporteProps> = ({
  ordenesLogistica,
  zonasTransporte,
  onAdvanceLogisticsState,
  onUpdateZonaTransporte,
  onCreateZonaTransporte,
  onOpenQuote,
  initialBodegaTarget,
}) => {
  const [activeSubTab, setActiveSubTab] = useState<"DESPACHOS_DOMICILIO" | "CARRITO_BODEGA">(
    initialBodegaTarget ? "CARRITO_BODEGA" : "DESPACHOS_DOMICILIO",
  );
  const [bodegaTarget, setBodegaTarget] = useState<BodegaPresetTarget | null>(
    initialBodegaTarget ?? null,
  );

  useEffect(() => {
    if (!initialBodegaTarget) return;
    setBodegaTarget(initialBodegaTarget);
    setActiveSubTab("CARRITO_BODEGA");
  }, [initialBodegaTarget?.requestKey, initialBodegaTarget?.eventId, initialBodegaTarget?.consecutivoSiggy]);
  const [logisticaFilterState, setLogisticaFilterState] = useState<string>("TODOS");
  const [logisticaSearchQuery, setLogisticaSearchQuery] = useState<string>("");
  const [tariffSearch, setTariffSearch] = useState<string>("");
  const [editingZonaId, setEditingZonaId] = useState<string | null>(null);
  const [editTarifaVal, setEditTarifaVal] = useState<number>(0);

  const [savingRate, setSavingRate] = useState(false);
  const [savingOrder, setSavingOrder] = useState<string | null>(null);

  const [showModalNuevaZona, setShowModalNuevaZona] = useState(false);
  const [nuevaZonaCodigo, setNuevaZonaCodigo] = useState("");
  const [nuevaZonaNombre, setNuevaZonaNombre] = useState("");
  const [nuevaZonaMunicipios, setNuevaZonaMunicipios] = useState("");
  const [nuevaZonaProveedor, setNuevaZonaProveedor] = useState("");
  const [nuevaZonaTarifaBase, setNuevaZonaTarifaBase] = useState(0);
  const [nuevaZonaPeajes, setNuevaZonaPeajes] = useState(0);
  const [nuevaZonaViaticos, setNuevaZonaViaticos] = useState(0);

  const handleCrearZona = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!onCreateZonaTransporte || !nuevaZonaCodigo.trim() || !nuevaZonaNombre.trim()) return;
    setSavingRate(true);
    try {
      const ok = await onCreateZonaTransporte({
        id: `zona-${Date.now().toString(36)}`,
        codigo_zona: nuevaZonaCodigo.trim().toUpperCase(),
        nombre_zona: nuevaZonaNombre.trim(),
        municipios_incluidos: nuevaZonaMunicipios.split(",").map((m) => m.trim()).filter(Boolean),
        tarifa_base_transporte: Math.max(0, Number(nuevaZonaTarifaBase) || 0),
        peajes_estimados: Math.max(0, Number(nuevaZonaPeajes) || 0),
        viaticos_alimentacion: Math.max(0, Number(nuevaZonaViaticos) || 0),
        tiempo_desplazamiento_min: 30,
        proveedor_transporte_nombre: nuevaZonaProveedor.trim() || "Transporte Operativo",
        proveedor_telefono: "",
      });
      if (ok) {
        setShowModalNuevaZona(false);
        setNuevaZonaCodigo("");
        setNuevaZonaNombre("");
        setNuevaZonaMunicipios("");
        setNuevaZonaProveedor("");
        setNuevaZonaTarifaBase(0);
        setNuevaZonaPeajes(0);
        setNuevaZonaViaticos(0);
      }
    } finally {
      setSavingRate(false);
    }
  };

  const startEditZona = (z: ZonaTransporte) => {
    if (savingRate) return;
    setEditingZonaId(z.id);
    setEditTarifaVal(z.tarifa_base_transporte);
  };

  const handleSaveZona = async (id: string) => {
    if (!onUpdateZonaTransporte || savingRate) return;
    setSavingRate(true);
    try { if (await onUpdateZonaTransporte(id, editTarifaVal)) setEditingZonaId(null); }
    finally { setSavingRate(false); }
  };

  const [focusedDispatch,setFocusedDispatch] = useState<string>();
  const filteredOrdenes = ordenesLogistica.filter((ord) => {
    if (logisticaFilterState !== "TODOS" && ord.estado_logistica !== logisticaFilterState) {
      return false;
    }
    if (logisticaSearchQuery.trim()) {
      const q = logisticaSearchQuery.toLowerCase();
      return (
        (ord.codigo_orden || "").toLowerCase().includes(q) ||
        (ord.cotizacion_codigo || "").toLowerCase().includes(q) ||
        (ord.empresa_destino || "").toLowerCase().includes(q) ||
        (ord.municipio_destino || "").toLowerCase().includes(q)
      );
    }
    return true;
  });

  return (
    <main className="module-container">
      <nav className="module-subnav" aria-label="Secciones de Logística y Bodega">
        <button
          type="button"
          className="module-subnav-btn"
          aria-pressed={activeSubTab === "DESPACHOS_DOMICILIO"}
          onClick={() => setActiveSubTab("DESPACHOS_DOMICILIO")}
        >
          <WorkspaceIcon name="truck"/><span>Despachos y tarifas</span>
          <span className="module-subnav-badge">{ordenesLogistica.length}</span>
        </button>
        <button
          type="button"
          className="module-subnav-btn"
          aria-pressed={activeSubTab === "CARRITO_BODEGA"}
          onClick={() => setActiveSubTab("CARRITO_BODEGA")}
        >
          <WorkspaceIcon name="package"/><span>Bodega y pedidos</span>
        </button>
      </nav>

      {activeSubTab === "CARRITO_BODEGA" ? (
        <ModuloCarritoBodega
          eventId={bodegaTarget?.eventId}
          consecutivoSiggy={bodegaTarget?.consecutivoSiggy}
          empresaNombre={bodegaTarget?.empresaNombre}
          actividadTitulo={bodegaTarget?.actividadTitulo}
          facilitadorNombre={bodegaTarget?.facilitadorNombre}
        />
      ) : (
        <>
          {/* TABLA ACTIVA DE ÓRDENES DE LOGÍSTICA A DOMICILIO GENERADAS */}
          <section className="work-panel" style={{ marginBottom: 18 }}>
        <div className="panel-header">
          <div>
            <span className="panel-step-badge">
              SEGUIMIENTO DE ENTREGAS
            </span>
            <h2 style={{ marginTop: 4 }}>
              Despachos y transporte
            </h2>
          </div>
        </div>
        <div className="panel-body">
          <div className="filter-search-bar">
            <div className="chip-cloud">
              {[
                { id: "TODOS", label: "Todas las órdenes" },
                { id: "DESPACHO_DOMICILIO_PROGRAMADO", label: "Programadas" },
                { id: "SOLICITADO_PROVEEDOR", label: "Solicitadas" },
                { id: "EN_RUTA_DOMICILIO", label: "En ruta" },
                { id: "ENTREGADO_EN_PLANTA", label: "Entregadas" },
              ].map((st) => (
                <button
                  key={st.id}
                  type="button"
                  className="interactive-chip"
                  data-active={logisticaFilterState === st.id}
                  onClick={() => setLogisticaFilterState(st.id)}
                >
                  {st.label}
                </button>
              ))}
            </div>
            <input
              type="text"
              className="input-clean"
              style={{ maxWidth: 320 }}
              placeholder="Buscar por orden, empresa o municipio..."
              value={logisticaSearchQuery}
              onChange={(e) => setLogisticaSearchQuery(e.target.value)}
            />
          </div>

          <div className="table-touch-container">
            <table className="financial-breakdown-table">
              <thead>
                <tr>
                  <th>Código Orden / Cotización</th>
                  <th>Empresa Destino (Municipio)</th>
                  <th>Proveedor Insumos Domicilio</th>
                  <th>Kits Solicitados</th>
                  <th>Transporte Fijo Pactado</th>
                  <th>Estado Despacho</th>
                  <th>Acción Logística</th>
                </tr>
              </thead>
              <tbody>
                {filteredOrdenes.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="text-muted" style={{ textAlign: "center", padding: "24px 16px" }}>
                      No hay órdenes de despacho registradas para el filtro actual.
                    </td>
                  </tr>
                ) : (
                  filteredOrdenes.map((ord) => (
                  <React.Fragment key={ord.id}>
                  <tr>
                    <td className="mono-code">
                      <button type="button" className="action-btn-outline" aria-expanded={focusedDispatch===ord.id}
                        aria-label={"Resumen del despacho "+ord.codigo_orden}
                        onClick={()=>setFocusedDispatch(focusedDispatch===ord.id?undefined:ord.id)}>
                        {ord.codigo_orden} {focusedDispatch===ord.id?"▴":"▾"}
                      </button>
                      <div>
                        {onOpenQuote && ord.cotizacion_codigo ? (
                          <button
                            type="button"
                            className="action-btn-outline"
                            style={{ marginTop: 3 }}
                            title="Abrir cotización en el Cotizador"
                            onClick={() => onOpenQuote(ord.cotizacion_codigo)}
                          >
                            {ord.cotizacion_codigo} ↗
                          </button>
                        ) : (
                          ord.cotizacion_codigo
                        )}
                      </div>
                    </td>
                    <td>
                      <strong>{ord.empresa_destino}</strong>
                      <div className="text-muted" style={{ fontSize: 11, display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap", marginTop: 2 }}>
                        <span>{ord.municipio_destino}</span>
                        {ord.municipio_destino && (
                          <a
                            href={`https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(
                              `${ord.empresa_destino ? `${ord.empresa_destino}, ` : ""}${ord.municipio_destino}, Colombia`,
                            )}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            style={{ fontSize: 11, fontWeight: 600, color: "#0f766e", textDecoration: "none" }}
                          >
                            Cómo llegar ↗
                          </a>
                        )}
                      </div>
                    </td>
                    <td>{ord.proveedor_insumos}</td>
                    <td style={{ fontSize: 11.5 }}>
                      {(ord.items_solicitados || []).map((i) => `${i.cantidad}x ${i.sku}`).join(" + ")}{" "}
                      ({formatCOPCurrency(ord.costo_total_insumos)})
                    </td>
                    <td className="mono-code">
                      {ord.proveedor_transporte} ({formatCOPCurrency(ord.costo_transporte_pactado)})
                    </td>
                    <td>
                      <span className="status-pill" data-tone="safe">
                        {ord.estado_logistica}
                      </span>
                    </td>
                    <td>
                      <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                        <button
                          type="button"
                          className="action-btn-outline"
                          disabled={savingOrder !== null || ord.estado_logistica === "ENTREGADO_EN_PLANTA"}
                          onClick={async () => { setSavingOrder(ord.id); try { await onAdvanceLogisticsState(ord); } finally { setSavingOrder(null); } }}
                        >
                          Avanzar Estado
                        </button>
                        <button
                          type="button"
                          className="action-btn-outline"
                          onClick={() => {
                            setBodegaTarget({
                              consecutivoSiggy: ord.cotizacion_codigo,
                              empresaNombre: ord.empresa_destino,
                              actividadTitulo: `Despacho ${ord.codigo_orden} · ${ord.municipio_destino}`,
                              requestKey: `${ord.id}-${Date.now()}`,
                            });
                            setActiveSubTab("CARRITO_BODEGA");
                          }}
                        >
                          Kit en Bodega
                        </button>
                      </div>
                    </td>
                  </tr>
                  {focusedDispatch===ord.id&&<tr><td colSpan={7}>
                    <OrderFocus source="Despacho" reference={ord.codigo_orden} company={ord.empresa_destino}
                      service={ord.municipio_destino} status={ord.estado_logistica.replace(/_/g," ")}>
                      {ord.cotizacion_codigo&&<small>Cotización · {ord.cotizacion_codigo}</small>}
                    </OrderFocus>
                  </td></tr>}
                  </React.Fragment>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      </section>

          <section className="work-panel">
            <div className="panel-header">
              <div>
                <span className="panel-step-badge">
                  TARIFAS POR ZONA
                </span>
                <h2 style={{ marginTop: 4 }}>
                  Tarifas de transporte
                </h2>
              </div>
              {onCreateZonaTransporte && <DailyHistory section="transport-zones" label="Zonas de transporte"
                title={nuevaZonaNombre || nuevaZonaCodigo || "Nueva zona"} disabled={savingRate}
                snapshot={showModalNuevaZona && (nuevaZonaNombre || nuevaZonaCodigo || nuevaZonaMunicipios || nuevaZonaTarifaBase)
                  ? {nuevaZonaCodigo,nuevaZonaNombre,nuevaZonaMunicipios,nuevaZonaProveedor,nuevaZonaTarifaBase,nuevaZonaPeajes,nuevaZonaViaticos} : null}
                recover={copy => {
                  setNuevaZonaCodigo(copy.nuevaZonaCodigo); setNuevaZonaNombre(copy.nuevaZonaNombre);
                  setNuevaZonaMunicipios(copy.nuevaZonaMunicipios); setNuevaZonaProveedor(copy.nuevaZonaProveedor);
                  setNuevaZonaTarifaBase(copy.nuevaZonaTarifaBase); setNuevaZonaPeajes(copy.nuevaZonaPeajes);
                  setNuevaZonaViaticos(copy.nuevaZonaViaticos); setShowModalNuevaZona(true);
                }} />}
              {onCreateZonaTransporte && (
                <button
                  type="button"
                  className="action-btn-primary"
                  onClick={() => setShowModalNuevaZona(true)}
                >
                  + Registrar Zona de Transporte
                </button>
              )}
            </div>
            <div className="panel-body">
              <p className="text-muted" style={{ fontSize: 12.5 }}>
                <strong>Sede Operativa Base: Alto Bosque (Cartagena).</strong> Tarifas editables y configurables según condiciones de desplazamiento hacia Mamonal, Manga, Zona Norte, conurbación Bolívar o corredor Caribe.
              </p>
              <div className="table-touch-container">
                <table className="financial-breakdown-table">
                  <thead>
                    <tr>
                      <th>Zona Geográfica</th>
                      <th>Municipios Incluidos</th>
                      <th>Proveedor Logístico</th>
                      <th>Tarifa Total Fija</th>
                      <th>Gestión Tarifa</th>
                    </tr>
                  </thead>
                  <tbody>
                    {zonasTransporte.length === 0 ? (
                      <tr>
                        <td colSpan={5} className="text-muted" style={{ textAlign: "center", padding: "24px 16px" }}>
                          No hay tarifas ni zonas de transporte registradas.
                        </td>
                      </tr>
                    ) : (
                      zonasTransporte.map((z) => (
                      <tr key={z.id}>
                        <td>
                          <strong>{z.nombre_zona}</strong>
                          <div className="mono-code text-muted">{z.codigo_zona}</div>
                        </td>
                        <td style={{ fontSize: 12 }}>{(z.municipios_incluidos || []).join(", ")}</td>
                        <td>{z.proveedor_transporte_nombre}</td>
                        <td className="mono-code">
                          <strong>
                            {formatCOPCurrency(
                              (editingZonaId === z.id ? editTarifaVal : z.tarifa_base_transporte) +
                              z.peajes_estimados +
                              z.viaticos_alimentacion,
                            )}
                          </strong>
                          <div className="text-muted" style={{ fontSize: 10 }}>
                            Base: {formatCOPCurrency(editingZonaId === z.id ? editTarifaVal : z.tarifa_base_transporte)} + Viáticos: {formatCOPCurrency(z.peajes_estimados + z.viaticos_alimentacion)}
                          </div>
                        </td>
                        <td>
                          {editingZonaId === z.id ? (
                            <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
                              <input
                                type="number"
                                className="input-clean"
                                style={{ width: 110 }}
                                value={editTarifaVal}
                                disabled={savingRate}
                                max={9999999999.99}
                                min={0}
                                step={5000}
                                onChange={(e) => setEditTarifaVal(Number(e.target.value) || 0)}
                              />
                              <button
                                type="button"
                                className="action-btn-primary"
                                disabled={savingRate}
                                onClick={() => { void handleSaveZona(z.id); }}
                              >
                                Guardar
                              </button>
                              <button
                                type="button"
                                className="action-btn-outline"
                                disabled={savingRate}
                                onClick={() => setEditingZonaId(null)}
                                title="Cancelar edición"
                              >
                                Cancelar
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              className="action-btn-outline"
                              onClick={() => startEditZona(z)}
                            >
                              <svg width={12} height={12} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
                                <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7" />
                                <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z" />
                              </svg>
                              <span>Editar Tarifa</span>
                            </button>
                          )}
                        </td>
                      </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>

              <details style={{ marginTop: 16 }}>
                <summary style={{ cursor: "pointer", fontSize: 13, fontWeight: 700, color: "var(--ink-primary)" }}>
                  Tarifario Interno de Transporte · SOLPROSIG S.A.S. (Base Alto Bosque · Zonas 1 a 11)
                </summary>
                <p className="text-muted" style={{ fontSize: 12, margin: "8px 0 10px" }}>
                  Valores internos para traslados desde o hacia <strong>Alto Bosque, Cartagena</strong>. En el Cotizador, selecciona la salida y la llegada para ver el precio estimado.</p>

                <div style={{ marginBottom: 14 }}>
                  <div style={{ fontSize: 12, fontWeight: 700, marginBottom: 6 }}>Resumen por Zona (Zonas 1 a 11)</div>
                  <div className="table-touch-container">
                    <table className="financial-breakdown-table">
                      <thead>
                        <tr>
                          <th>Zona</th>
                          <th>Tarifa base por trayecto</th>
                          <th>Sectores principales incluidos</th>
                        </tr>
                      </thead>
                      <tbody>
                        {ALTO_BOSQUE_ZONE_SUMMARY.map((ref) => (
                          <tr key={ref.zona}>
                            <td className="mono-code"><strong>{ref.zona}</strong></td>
                            <td className="mono-code"><strong>{formatCOPCurrency(ref.tarifaMinima)}</strong></td>
                            <td style={{ fontSize: 11.5 }}>{ref.nota}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>

                <div>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8, marginBottom: 8 }}>
                    <strong style={{ fontSize: 12 }}>Buscador por barrio o sector ({ALTO_BOSQUE_TARIFF_TABLE.length} destinos)</strong>
                    <input
                      type="text"
                      className="input-clean"
                      style={{ maxWidth: 280 }}
                      placeholder="Buscar barrio o zona (ej. Mamonal, Zona 6, Barú)..."
                      value={tariffSearch}
                      onChange={(e) => setTariffSearch(e.target.value)}
                    />
                  </div>
                  <div className="table-touch-container">
                    <table className="financial-breakdown-table">
                      <thead>
                        <tr>
                          <th>Barrio / Sector</th>
                          <th>Zona</th>
                          <th>Ida (Alto Bosque → Destino)</th>
                          <th>Vuelta (Destino → Alto Bosque)</th>
                          <th>Total I/V</th>
                        </tr>
                      </thead>
                      <tbody>
                        {(() => {
                          const q = tariffSearch.trim().toLowerCase();
                          const filtered = q
                            ? ALTO_BOSQUE_TARIFF_TABLE.filter(
                                (r) =>
                                  r.destino.toLowerCase().includes(q) ||
                                  r.zona.toLowerCase().includes(q),
                              )
                            : ALTO_BOSQUE_TARIFF_TABLE.slice(0, 15);
                          if (filtered.length === 0) {
                            return (
                              <tr>
                                <td colSpan={5} className="text-muted" style={{ textAlign: "center", padding: 14 }}>
                                  No se encontraron barrios que coincidan con "{tariffSearch}".
                                </td>
                              </tr>
                            );
                          }
                          return filtered.map((row) => (
                            <tr key={`${row.zona}-${row.destino}`}>
                              <td><strong>{row.destino}</strong></td>
                              <td className="mono-code">{row.zona}</td>
                              <td className="mono-code">{formatCOPCurrency(row.tarifaIda)}</td>
                              <td className="mono-code">{formatCOPCurrency(row.tarifaVuelta)}</td>
                              <td className="mono-code"><strong>{formatCOPCurrency(row.tarifaIda + row.tarifaVuelta)}</strong></td>
                            </tr>
                          ));
                        })()}
                      </tbody>
                    </table>
                  </div>
                  {!tariffSearch.trim() && (
                    <p className="text-muted" style={{ fontSize: 11, marginTop: 6 }}>
                      Mostrando los primeros 15 destinos. Usa el buscador para consultar cualquiera de los {ALTO_BOSQUE_TARIFF_TABLE.length} barrios y sectores del tarifario.
                    </p>
                  )}
                </div>
              </details>
            </div>
          </section>

          {showModalNuevaZona && (
            <div className="modal-backdrop-clean" onClick={() => setShowModalNuevaZona(false)}>
              <div className="modal-surface-clean" onClick={(e) => e.stopPropagation()}>
                <div className="flex-between" style={{ marginBottom: 14 }}>
                  <div>
                    <span className="mono-code" style={{ fontSize: 11, color: "var(--area-ink)", fontWeight: 800 }}>
                      TABULADOR DE TRANSPORTE
                    </span>
                    <h3 style={{ margin: "4px 0 0 0", fontSize: 17 }}>
                      Registrar Zona de Transporte
                    </h3>
                  </div>
                  <button
                    type="button"
                    className="action-btn-outline"
                    onClick={() => setShowModalNuevaZona(false)}
                  >
                    Cerrar
                  </button>
                </div>

                <form onSubmit={handleCrearZona} style={{ display: "flex", flexDirection: "column", gap: 12 }}>
                  <div className="grid-two-columns" style={{ gap: 10 }}>
                    <div className="field-group" style={{ margin: 0 }}>
                      <label className="field-label">Código de zona</label>
                      <input
                        type="text"
                        className="input-clean mono-code"
                        placeholder="Ej. ZONA-CTG-NORTE"
                        value={nuevaZonaCodigo}
                        onChange={(e) => setNuevaZonaCodigo(e.target.value)}
                        required
                      />
                    </div>
                    <div className="field-group" style={{ margin: 0 }}>
                      <label className="field-label">Proveedor logístico</label>
                      <SavedInput catalog="supplier"
                        type="text"
                        className="input-clean"
                        placeholder="Nombre del proveedor"
                        value={nuevaZonaProveedor}
                        onChange={(e) => setNuevaZonaProveedor(e.target.value)}
                        required
                      />
                    </div>
                  </div>

                  <div className="field-group" style={{ margin: 0 }}>
                    <label className="field-label">Nombre de la zona</label>
                    <input
                      type="text"
                      className="input-clean"
                      placeholder="Ej. Zona Industrial Mamonal"
                      value={nuevaZonaNombre}
                      onChange={(e) => setNuevaZonaNombre(e.target.value)}
                      required
                    />
                  </div>

                  <div className="field-group" style={{ margin: 0 }}>
                    <label className="field-label">Municipios o sectores incluidos (separados por coma)</label>
                    <input
                      type="text"
                      className="input-clean"
                      placeholder="Cartagena, Mamonal, Pasacaballos"
                      value={nuevaZonaMunicipios}
                      onChange={(e) => setNuevaZonaMunicipios(e.target.value)}
                      required
                    />
                  </div>

                  <div className="grid-three-cards" style={{ gap: 10 }}>
                    <div className="field-group" style={{ margin: 0 }}>
                      <label className="field-label">Tarifa base (COP)</label>
                      <input
                        type="number"
                        className="input-clean"
                        min={0}
                        step={1000}
                        value={nuevaZonaTarifaBase}
                        onChange={(e) => setNuevaZonaTarifaBase(Number(e.target.value) || 0)}
                        required
                      />
                    </div>
                    <div className="field-group" style={{ margin: 0 }}>
                      <label className="field-label">Peajes (COP)</label>
                      <input
                        type="number"
                        className="input-clean"
                        min={0}
                        step={1000}
                        value={nuevaZonaPeajes}
                        onChange={(e) => setNuevaZonaPeajes(Number(e.target.value) || 0)}
                      />
                    </div>
                    <div className="field-group" style={{ margin: 0 }}>
                      <label className="field-label">Viáticos (COP)</label>
                      <input
                        type="number"
                        className="input-clean"
                        min={0}
                        step={1000}
                        value={nuevaZonaViaticos}
                        onChange={(e) => setNuevaZonaViaticos(Number(e.target.value) || 0)}
                      />
                    </div>
                  </div>

                  <div style={{ display: "flex", justifyContent: "flex-end", gap: 10, marginTop: 6 }}>
                    <button
                      type="button"
                      className="action-btn-outline"
                      onClick={() => setShowModalNuevaZona(false)}
                    >
                      Cancelar
                    </button>
                    <button type="submit" className="action-btn-primary" disabled={savingRate}>
                      Guardar Zona
                    </button>
                  </div>
                </form>
              </div>
            </div>
          )}
        </>
      )}
    </main>
  );
};

