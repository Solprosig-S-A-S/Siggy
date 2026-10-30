// ========================================================================================
// MÓDULO 6: CADENA DE SUMINISTRO A DOMICILIO Y TABULADOR DE TRANSPORTE
// ========================================================================================

import React, { useState } from "react";
import { InsumoHomologado, OrdenLogisticaRecord, ZonaTransporte } from "../types/enterprise";
import { formatCOPCurrency } from "../lib/supabase";

interface ModuloLogisticaTransporteProps {
  ordenesLogistica: OrdenLogisticaRecord[];
  catalogoInsumos: InsumoHomologado[];
  zonasTransporte: ZonaTransporte[];
  onAdvanceLogisticsState: (orden: OrdenLogisticaRecord) => Promise<void>;
  onUpdateZonaTransporte?: (id: string, nuevaTarifaBase: number) => Promise<boolean>;
}

export const ModuloLogisticaTransporte: React.FC<ModuloLogisticaTransporteProps> = ({
  ordenesLogistica,
  catalogoInsumos,
  zonasTransporte,
  onAdvanceLogisticsState,
  onUpdateZonaTransporte,
}) => {
  const [logisticaFilterState, setLogisticaFilterState] = useState<string>("TODOS");
  const [logisticaSearchQuery, setLogisticaSearchQuery] = useState<string>("");
  const [editingZonaId, setEditingZonaId] = useState<string | null>(null);
  const [editTarifaVal, setEditTarifaVal] = useState<number>(0);

  const [savingRate, setSavingRate] = useState(false);
  const [savingOrder, setSavingOrder] = useState<string | null>(null);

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

  const filteredOrdenes = ordenesLogistica.filter((ord) => {
    if (logisticaFilterState !== "TODOS" && ord.estado_logistica !== logisticaFilterState) {
      return false;
    }
    if (logisticaSearchQuery.trim()) {
      const q = logisticaSearchQuery.toLowerCase();
      return (
        ord.codigo_orden.toLowerCase().includes(q) ||
        ord.cotizacion_codigo.toLowerCase().includes(q) ||
        ord.empresa_destino.toLowerCase().includes(q) ||
        ord.municipio_destino.toLowerCase().includes(q)
      );
    }
    return true;
  });

  return (
    <main className="module-container">
      {/* TABLA ACTIVA DE ÓRDENES DE LOGÍSTICA A DOMICILIO GENERADAS */}
      <section className="work-panel" style={{ marginBottom: 18 }}>
        <div className="panel-header">
          <div>
            <span className="panel-step-badge">
              SEGUIMIENTO DE ENTREGAS
            </span>
            <h2 style={{ fontSize: 16, marginTop: 4 }}>
              Despachos y transporte
            </h2>
          </div>
        </div>
        <div className="panel-body">
          <div className="filter-search-bar">
            <div className="chip-cloud">
              {[
                "TODOS",
                "DESPACHO_DOMICILIO_PROGRAMADO",
                "SOLICITADO_PROVEEDOR",
                "EN_RUTA_DOMICILIO",
                "ENTREGADO_EN_PLANTA",
              ].map((st) => (
                <button
                  key={st}
                  type="button"
                  className="interactive-chip"
                  data-active={logisticaFilterState === st}
                  onClick={() => setLogisticaFilterState(st)}
                >
                  {st === "TODOS" ? "TODAS LAS ÓRDENES" : st}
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
                {filteredOrdenes.map((ord) => (
                  <tr key={ord.id}>
                    <td className="mono-code">
                      <strong>{ord.codigo_orden}</strong>
                      <div>{ord.cotizacion_codigo}</div>
                    </td>
                    <td>
                      <strong>{ord.empresa_destino}</strong>
                      <div className="text-muted" style={{ fontSize: 11 }}>
                        {ord.municipio_destino}
                      </div>
                    </td>
                    <td>{ord.proveedor_insumos}</td>
                    <td style={{ fontSize: 11.5 }}>
                      {ord.items_solicitados.map((i) => `${i.cantidad}x ${i.sku}`).join(" + ")}{" "}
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
                      <button
                        type="button"
                        className="action-btn-outline"
                        disabled={savingOrder !== null || ord.estado_logistica === "ENTREGADO_EN_PLANTA"}
                        onClick={async () => { setSavingOrder(ord.id); try { await onAdvanceLogisticsState(ord); } finally { setSavingOrder(null); } }}
                      >
                        Avanzar Estado Entrega
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="table-scroll-hint">
            <span>↔ Desliza horizontalmente para consultar despacho de kits a domicilio</span>
          </div>
        </div>
      </section>

      <div className="grid-two-columns">
        <section className="work-panel">
          <div className="panel-header">
            <div>
              <span className="panel-step-badge">
                CATÁLOGO DE INSUMOS
              </span>
              <h2 style={{ fontSize: 16, marginTop: 4 }}>
                Materiales y proveedores
              </h2>
            </div>
          </div>
          <div className="panel-body">
            <p className="text-muted" style={{ fontSize: 12.5 }}>
              Queda terminantemente prohibido que el personal pedagógico, técnico o facilitadores salgan a tiendas a comprar pinturas, lazos, baldes o papelería. Todos los ítems tienen despacho directo a domicilio.
            </p>
            <div className="table-touch-container">
              <table className="financial-breakdown-table">
                <thead>
                  <tr>
                    <th>SKU</th>
                    <th>Insumo Pedagógico / Técnico</th>
                    <th>Proveedor Homologado</th>
                    <th>Costo Unitario</th>
                  </tr>
                </thead>
                <tbody>
                  {catalogoInsumos.map((ins) => (
                    <tr key={ins.id}>
                      <td className="mono-code">{ins.sku}</td>
                      <td>
                        <strong>{ins.nombre_insumo}</strong>
                        <div className="text-muted" style={{ fontSize: 11 }}>
                          SLA Entrega: {ins.sla_entrega_horas}h · Domicilio: {ins.entrega_a_domicilio ? "SÍ" : "NO"}
                        </div>
                      </td>
                      <td>{ins.proveedor_principal}</td>
                      <td className="mono-code">
                        {formatCOPCurrency(ins.costo_unitario)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="table-scroll-hint">
              <span>↔ Desliza horizontalmente para ver insumos</span>
            </div>
          </div>
        </section>

        <section className="work-panel">
          <div className="panel-header">
            <div>
              <span className="panel-step-badge">
                TARIFAS POR ZONA
              </span>
              <h2 style={{ fontSize: 16, marginTop: 4 }}>
                Tarifas de transporte
              </h2>
            </div>
          </div>
          <div className="panel-body">
            <p className="text-muted" style={{ fontSize: 12.5 }}>
              <strong>Sede Operativa Base: El Nuevo Bosque (Cartagena).</strong> Tarifas editables y configurables según condiciones de desplazamiento hacia Mamonal, Manga, conurbación Bolívar o corredor Caribe.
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
                  {zonasTransporte.map((z) => (
                    <tr key={z.id}>
                      <td>
                        <strong>{z.nombre_zona}</strong>
                        <div className="mono-code text-muted">{z.codigo_zona}</div>
                      </td>
                      <td style={{ fontSize: 12 }}>{z.municipios_incluidos.join(", ")}</td>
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
                          <div style={{ display: "flex", gap: 4, alignItems: "center" }}>
                            <input
                              type="number"
                              className="input-clean"
                              style={{ width: 90, fontSize: 12, padding: "3px 6px" }}
                              value={editTarifaVal}
                              disabled={savingRate}
                              max={9999999999.99}
                              min={0}
                              step={5000}
                              onChange={(e) => setEditTarifaVal(Number(e.target.value) || 0)}
                            />
                            <button
                              type="button"
                              className="btn-success"
                              style={{ fontSize: 11, padding: "3px 8px" }}
                              disabled={savingRate}
                              onClick={() => { void handleSaveZona(z.id); }}
                            >
                              Guardar
                            </button>
                            <button
                              type="button"
                              className="btn-clean"
                              style={{ fontSize: 11, padding: "3px 6px", display: "inline-flex", alignItems: "center" }}
                              disabled={savingRate}
                              onClick={() => setEditingZonaId(null)}
                              title="Cancelar edición"
                            >
                              <svg width={11} height={11} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.5}>
                                <line x1="18" y1="6" x2="6" y2="18" />
                                <line x1="6" y1="6" x2="18" y2="18" />
                              </svg>
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            className="btn-clean"
                            style={{ fontSize: 11, padding: "3px 8px", display: "inline-flex", alignItems: "center", gap: 4 }}
                            onClick={() => startEditZona(z)}
                          >
                            <svg width={11} height={11} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
                              <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7" />
                              <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z" />
                            </svg>
                            <span>Editar Tarifa</span>
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="table-scroll-hint">
              <span>↔ Desliza horizontalmente para ver tabulador de zonas</span>
            </div>
          </div>
        </section>
      </div>
    </main>
  );
};

