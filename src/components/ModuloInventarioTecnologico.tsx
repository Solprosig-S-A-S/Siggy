import { DailyHistory } from "./DailyHistory";
import {findInventoryCode,InventoryLabel,InventoryReader} from "./InventoryQr";
// ========================================================================================
// MÓDULO DE INVENTARIO TECNOLÓGICO Y CUSTODIA (DIRECCIÓN GENERAL · SAMUEL HENRÍQUEZ)
// ========================================================================================
// Supervisión y control de hardware de alto valor sincronizado con la App Móvil Flutter:
// - Visores Meta Quest 3 (Lúdicas inmersivas de Alturas y Seguridad Vial)
// - Tablets Samsung para encuestas SST y Baterías de Riesgo Psicosocial
// - Cadena de custodia digital, porcentaje de batería en vivo y reservas automáticas.
// ========================================================================================

import React, { useState, useEffect, useMemo } from "react";
import {
  CustodiaDispositivo,
  DispositivoTecnologico,
  FacilitadorConPila,
  TipoTecnologia,
} from "../types/enterprise";
import { appStorage } from "../lib/accountStorage";
import { getActualLocalEvents } from "../services/ludicaCalendarService";
import { InventarioTechService } from "../services/inventarioTechService";
import { ModuloCarritoBodega } from "./ModuloCarritoBodega";

interface ModuloInventarioTecnologicoProps {
  actorName?: string | null;
}

export const ModuloInventarioTecnologico: React.FC<ModuloInventarioTecnologicoProps> = ({ actorName }) => {
  const [subTab, setSubTab] = useState<"ACTIVOS_TECH" | "PEDIDOS_BODEGA">("ACTIVOS_TECH");
  const [dispositivos, setDispositivos] = useState<DispositivoTecnologico[]>([]);
  const [custodias, setCustodias] = useState<CustodiaDispositivo[]>([]);
  const [filtroTipo, setFiltroTipo] = useState<string>("TODOS");
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [exactCode, setExactCode] = useState<string>();
  const [showModalCrear, setShowModalCrear] = useState<boolean>(false);
  const [custodyModalDevice, setCustodyModalDevice] = useState<DispositivoTecnologico | null>(null);
  const [custodyFacilitatorId, setCustodyFacilitatorId] = useState<string>("");
  const [custodyEventId, setCustodyEventId] = useState<string>("");
  const [custodyUbicacion, setCustodyUbicacion] = useState<string>("");
  const [savingCustody, setSavingCustody] = useState<boolean>(false);

  const { facilitadoresList, scheduledEventsList } = useMemo(() => {
    let facs: FacilitadorConPila[] = [];
    try {
      const raw = appStorage.getItem("siggy_v45_facilitadores_pila");
      if (raw) facs = JSON.parse(raw) as FacilitadorConPila[];
    } catch {}
    const evs = getActualLocalEvents().filter((e) => e.status !== "cancelled");
    return { facilitadoresList: facs, scheduledEventsList: evs };
  }, [custodyModalDevice]);

  // Form states
  const [formCodigo, setFormCodigo] = useState("");
  const [formNombre, setFormNombre] = useState("");
  const [formTipo, setFormTipo] = useState<TipoTecnologia>("REALIDAD_VIRTUAL");
  const [formMarca, setFormMarca] = useState("Meta Quest 3");
  const [formSerial, setFormSerial] = useState("");
  const [formQr, setFormQr] = useState("");
  const [formBateria, setFormBateria] = useState(100);
  const [formUbicacion, setFormUbicacion] = useState("Sede El Nuevo Bosque (Bodega Tech)");

  const loadData = async () => {
    const [disps, custs] = await Promise.all([
      InventarioTechService.getInventarioTecnologico(),
      InventarioTechService.getCustodias(),
    ]);
    setDispositivos(disps);
    setCustodias(custs);
  };

  useEffect(() => {
    loadData();
    const handleUpdate = () => loadData();
    window.addEventListener("siggy_inventario_tech_updated", handleUpdate);
    window.addEventListener("siggy_custodias_updated", handleUpdate);
    return () => {
      window.removeEventListener("siggy_inventario_tech_updated", handleUpdate);
      window.removeEventListener("siggy_custodias_updated", handleUpdate);
    };
  }, []);

  const handleCrearDispositivo = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formCodigo.trim() || !formNombre.trim() || !formSerial.trim()) return;

    const nuevo: DispositivoTecnologico = {
      id: "disp-" + Date.now().toString(36),
      codigo_activo: formCodigo.trim().toUpperCase(),
      nombre_dispositivo: formNombre.trim(),
      tipo_tecnologia: formTipo,
      marca_modelo: formMarca.trim(),
      serial: formSerial.trim(),
      codigo_qr: formQr.trim() || `QR-${formCodigo.trim().toUpperCase()}`,
      estado_operativo: "DISPONIBLE",
      nivel_bateria_pct: formBateria,
      ubicacion_actual: formUbicacion.trim(),
      ultimo_check_in: new Date().toISOString(),
      creado_por: actorName || "Dirección General",
    };

    await InventarioTechService.saveDispositivo(nuevo);
    setShowModalCrear(false);
    setFormCodigo("");
    setFormNombre("");
    setFormSerial("");
    setFormQr("");
    loadData();
  };

  const handleRetornarBodega = async (disp: DispositivoTecnologico) => {
    await InventarioTechService.retornarDispositivoABodega(disp);
    await loadData();
  };

  const handleAsignarCustodia = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!custodyModalDevice || !custodyFacilitatorId) return;
    const fac = facilitadoresList.find((f) => f.id === custodyFacilitatorId);
    if (!fac) return;
    setSavingCustody(true);
    try {
      await InventarioTechService.saveDispositivo({
        ...custodyModalDevice,
        estado_operativo: "EN_CUSTODIA_CAMPO",
        custodio_actual_id: fac.id,
        custodio_actual_nombre: fac.nombre_completo,
        ubicacion_actual: custodyUbicacion.trim() || `En campo con ${fac.nombre_completo}`,
        ultimo_check_in: new Date().toISOString(),
      });
      setCustodyModalDevice(null);
      setCustodyFacilitatorId("");
      setCustodyEventId("");
      setCustodyUbicacion("");
      await loadData();
    } finally {
      setSavingCustody(false);
    }
  };

  const filteredDispositivos = dispositivos.filter((d) => {
    if (filtroTipo === "REALIDAD_VIRTUAL" && d.tipo_tecnologia !== "REALIDAD_VIRTUAL") return false;
    if (filtroTipo === "TABLET_EVALUACION" && d.tipo_tecnologia !== "TABLET_EVALUACION") return false;
    if (filtroTipo === "DISPONIBLES" && d.estado_operativo !== "DISPONIBLE") return false;
    if (filtroTipo === "EN_CUSTODIA" && d.estado_operativo !== "EN_CUSTODIA_CAMPO" && d.estado_operativo !== "RESERVADO") return false;

    if (exactCode) return d.codigo_activo===exactCode;
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      return (
        (d.nombre_dispositivo || "").toLowerCase().includes(q) ||
        (d.codigo_activo || "").toLowerCase().includes(q) ||
        (d.codigo_qr || "").toLowerCase().includes(q) ||
        (d.marca_modelo || "").toLowerCase().includes(q) ||
        (d.serial || "").toLowerCase().includes(q) ||
        (d.custodio_actual_nombre && d.custodio_actual_nombre.toLowerCase().includes(q))
      );
    }
    return true;
  });

  const totalVr = dispositivos.filter((d) => d.tipo_tecnologia === "REALIDAD_VIRTUAL");
  const vrDisponibles = totalVr.filter((d) => d.estado_operativo === "DISPONIBLE").length;

  const totalTablets = dispositivos.filter((d) => d.tipo_tecnologia === "TABLET_EVALUACION");
  const tabletsDisponibles = totalTablets.filter((d) => d.estado_operativo === "DISPONIBLE").length;

  const enCustodia = dispositivos.filter((d) => d.estado_operativo === "EN_CUSTODIA_CAMPO").length;

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
      <section className="work-panel">
        {/* CABECERA PRINCIPAL */}
        <div className="panel-header">
          <div>
            <span className="panel-step-badge">
              GESTIÓN DE ACTIVOS · SAMUEL HENRÍQUEZ
            </span>
            <h2 style={{ fontSize: 17, marginTop: 4 }}>
              Inventario Tecnológico &amp; Custodia Móvil (Flutter App)
            </h2>
            <p className="text-muted" style={{ margin: "4px 0 0 0", fontSize: 12.5 }}>
              Control y trazabilidad de visores VR, tablets y sensores. Sincronizado en tiempo real con escaneo QR de la App Flutter y reservas automáticas del Cotizador.
            </p>
          </div>
          <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
            <DailyHistory section="devices" label="Registro de equipos"
              title={formNombre || formCodigo || "Nuevo equipo"} disabled={savingCustody}
              snapshot={showModalCrear && (formCodigo || formNombre || formSerial || formQr)
                ? {formCodigo,formNombre,formTipo,formMarca,formSerial,formQr,formBateria,formUbicacion} : null}
              recover={copy => {
                if (dispositivos.some(row => row.codigo_activo === copy.formCodigo.trim().toUpperCase() ||
                  (copy.formSerial && row.serial === copy.formSerial.trim())))
                  throw new Error("Ya hay un activo con este código o serial.");
                setFormCodigo(copy.formCodigo); setFormNombre(copy.formNombre); setFormTipo(copy.formTipo);
                setFormMarca(copy.formMarca); setFormSerial(copy.formSerial); setFormQr(copy.formQr);
                setFormBateria(copy.formBateria); setFormUbicacion(copy.formUbicacion); setShowModalCrear(true);
              }} />
            <button
              type="button"
              className={subTab === "ACTIVOS_TECH" ? "action-btn-primary" : "action-btn-outline"}
              onClick={() => setSubTab("ACTIVOS_TECH")}
              style={{ fontSize: 12, padding: "6px 12px" }}
            >
              Dispositivos &amp; Custodia Tech
            </button>
            <button
              type="button"
              className={subTab === "PEDIDOS_BODEGA" ? "action-btn-primary" : "action-btn-outline"}
              onClick={() => setSubTab("PEDIDOS_BODEGA")}
              style={{ fontSize: 12, padding: "6px 12px" }}
            >
              Carrito &amp; Pedidos de Bodega
            </button>
            {subTab === "ACTIVOS_TECH" && (
              <>
                <button
                  type="button"
                  className="action-btn-outline"
                  onClick={loadData}
                  title="Refrescar datos desde Supabase"
                  style={{ fontSize: 12, padding: "6px 12px" }}
                >
                  Actualizar
                </button>
                <button
                  type="button"
                  className="action-btn-primary"
                  onClick={() => setShowModalCrear(true)}
                  style={{ fontSize: 12, padding: "6px 12px" }}
                >
                  + Registrar Dispositivo
                </button>
              </>
            )}
          </div>
        </div>

        {subTab === "ACTIVOS_TECH" && (
          <div className="panel-body">
            {/* TARJETAS DE INDICADORES EN VIVO */}
            <div className="kpi-grid-four">
              <div className="kpi-metric-box">
                <span className="kpi-eyebrow">VISORES REALIDAD VIRTUAL</span>
                <div className="kpi-value">
                  {vrDisponibles} / {totalVr.length}
                </div>
                <span className="kpi-caption">Meta Quest 3 disponibles en bodega</span>
              </div>

              <div className="kpi-metric-box">
                <span className="kpi-eyebrow">TABLETS DE EVALUACIÓN</span>
                <div className="kpi-value" style={{ color: "var(--state-safe-ink)" }}>
                  {tabletsDisponibles} / {totalTablets.length}
                </div>
                <span className="kpi-caption">Samsung Tab S9 listas para campo</span>
              </div>

              <div className="kpi-metric-box">
                <span className="kpi-eyebrow">DISPOSITIVOS EN CAMPO</span>
                <div className="kpi-value" style={{ color: enCustodia > 0 ? "var(--state-warning)" : "var(--ink-muted)" }}>
                  {enCustodia}
                </div>
                <span className="kpi-caption">En custodia activa de facilitadores</span>
              </div>

              <div className="kpi-metric-box">
                <span className="kpi-eyebrow">ACTAS DE CUSTODIA</span>
                <div className="kpi-value" style={{ color: "var(--ink-primary)" }}>
                  {custodias.length}
                </div>
                <span className="kpi-caption">Histórico digital registrado</span>
              </div>
            </div>

            {/* BARRA DE FILTROS Y BÚSQUEDA */}
            <div className="filter-search-bar">
              <div className="chip-cloud">
                {[
                  ["TODOS", "Todos"],
                  ["REALIDAD_VIRTUAL", "Visores VR"],
                  ["TABLET_EVALUACION", "Tablets"],
                  ["DISPONIBLES", "Disponibles"],
                  ["EN_CUSTODIA", "En Custodia / Reservados"],
                ].map(([id, label]) => (
                  <button
                    key={id}
                    type="button"
                    className="interactive-chip"
                    data-active={filtroTipo === id}
                    onClick={() => setFiltroTipo(id)}
                  >
                    {label}
                  </button>
                ))}
              </div>

              <input
                type="text"
                className="input-clean"
                style={{ maxWidth: 320 }}
                placeholder="Activo, QR, serial, modelo o custodio"
                value={searchQuery}
                onChange={(e) => {setExactCode(undefined);setSearchQuery(e.target.value);}}
              />
              <InventoryReader find={value=>{
                const row=findInventoryCode(dispositivos,value,d=>[d.codigo_qr,d.codigo_activo]);
                if(!row)return false;
                setFiltroTipo("TODOS");setExactCode(row.codigo_activo);setSearchQuery(row.codigo_activo);return true;
              }}/>
            </div>

            {/* TABLA PRINCIPAL DE INVENTARIO */}
            <div className="table-touch-container">
              <table className="financial-breakdown-table">
                <thead>
                  <tr>
                    <th>Código / QR</th>
                    <th>Dispositivo &amp; Modelo</th>
                    <th>Tipo</th>
                    <th>Estado Operativo</th>
                    <th>Batería (Flutter Sync)</th>
                    <th>Custodio / Ubicación</th>
                    <th>Acción</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredDispositivos.length === 0 ? (
                    <tr>
                      <td colSpan={7} style={{ textAlign: "center", padding: "24px 0" }}>
                        No se encontraron activos tecnológicos con este criterio.
                      </td>
                    </tr>
                  ) : (
                    filteredDispositivos.map((d) => {
                      const batColor =
                        d.nivel_bateria_pct > 60
                          ? "var(--state-safe-ink)"
                          : d.nivel_bateria_pct > 25
                          ? "var(--state-warning)"
                          : "var(--state-danger-ink)";

                      return (
                        <tr key={d.id}>
                          <td>
                            <strong>{d.codigo_activo}</strong>
                            <div className="mono-code" style={{ fontSize: 10.5, color: "var(--area-ink)" }}>
                              {d.codigo_qr}
                            </div>
                            <InventoryLabel value={d.codigo_qr||d.codigo_activo}/>
                          </td>
                          <td>
                            <strong>{d.nombre_dispositivo}</strong>
                            <div className="text-muted" style={{ fontSize: 11 }}>
                              {d.marca_modelo} · Serial: {d.serial}
                            </div>
                          </td>
                          <td>
                            <span className="mono-code" style={{ fontSize: 11 }}>
                              {d.tipo_tecnologia === "REALIDAD_VIRTUAL" ? "VR Inmersiva" : d.tipo_tecnologia === "TABLET_EVALUACION" ? "Tablet SST" : d.tipo_tecnologia}
                            </span>
                          </td>
                          <td>
                            <span
                              className="status-pill"
                              data-tone={
                                d.estado_operativo === "DISPONIBLE"
                                  ? "safe"
                                  : d.estado_operativo === "EN_CUSTODIA_CAMPO"
                                  ? "primary"
                                  : d.estado_operativo === "RESERVADO"
                                  ? "warning"
                                  : "danger"
                              }
                            >
                              {d.estado_operativo === "DISPONIBLE"
                                ? "DISPONIBLE EN BODEGA"
                                : d.estado_operativo === "EN_CUSTODIA_CAMPO"
                                ? "EN CAMPO CON FACILITADOR"
                                : d.estado_operativo === "RESERVADO"
                                ? "RESERVADO POR COTIZACIÓN"
                                : d.estado_operativo}
                            </span>
                          </td>
                          <td>
                            <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                              <div style={{ width: 44, height: 8, background: "var(--bg-surface-subtle)", borderRadius: 4, overflow: "hidden", border: "1px solid var(--border-hairline)" }}>
                                <div style={{ width: `${d.nivel_bateria_pct}%`, height: "100%", background: batColor }} />
                              </div>
                              <span style={{ fontSize: 11.5, fontWeight: 700, color: batColor }}>
                                {d.nivel_bateria_pct}%
                              </span>
                            </div>
                          </td>
                          <td>
                            <div>{d.custodio_actual_nombre ? <strong>{d.custodio_actual_nombre}</strong> : <span className="text-muted">Sin custodio</span>}</div>
                            <small className="text-muted">{d.ubicacion_actual}</small>
                          </td>
                          <td>
                            {d.estado_operativo === "EN_CUSTODIA_CAMPO" || d.estado_operativo === "RESERVADO" ? (
                              <button
                                type="button"
                                className="action-btn-outline"
                                style={{ fontSize: 11, padding: "4px 8px" }}
                                onClick={() => handleRetornarBodega(d)}
                              >
                                Check-in a Bodega
                              </button>
                            ) : (
                              <button
                                type="button"
                                className="action-btn-outline"
                                style={{ fontSize: 11, padding: "4px 8px" }}
                                onClick={() => {
                                  setCustodyModalDevice(d);
                                  setCustodyFacilitatorId("");
                                  setCustodyEventId("");
                                  setCustodyUbicacion("");
                                }}
                              >
                                Entregar custodia
                              </button>
                            )}
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </section>

      {subTab === "PEDIDOS_BODEGA" && <ModuloCarritoBodega />}

      {/* MODAL ENTREGAR EN CUSTODIA A FACILITADOR / SERVICIO */}
      {custodyModalDevice && (
        <div
          className="modal-backdrop-clean"
          onClick={() => !savingCustody && setCustodyModalDevice(null)}
        >
          <div
            className="modal-surface-clean"
            style={{ maxWidth: 480 }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="panel-header">
              <div>
                <span className="panel-step-badge">CUSTODIA DE EQUIPO · {custodyModalDevice.codigo_activo}</span>
                <h3 style={{ margin: "4px 0 0", fontSize: 15 }}>
                  {custodyModalDevice.nombre_dispositivo}
                </h3>
              </div>
              <button
                type="button"
                className="action-btn-outline"
                disabled={savingCustody}
                onClick={() => setCustodyModalDevice(null)}
              >
                Cerrar
              </button>
            </div>
            <form
              className="panel-body"
              style={{ display: "grid", gap: 12 }}
              onSubmit={(e) => void handleAsignarCustodia(e)}
            >
              <label style={{ display: "flex", flexDirection: "column", gap: 5, fontSize: 12, fontWeight: 600 }}>
                <span>Actividad agendada (opcional · autocompleta custodio y destino)</span>
                <select
                  className="input-clean"
                  value={custodyEventId}
                  onChange={(e) => {
                    const id = e.target.value;
                    setCustodyEventId(id);
                    const ev = scheduledEventsList.find((x) => x.id === id);
                    if (!ev) return;
                    if (ev.assigned_worker_id) {
                      setCustodyFacilitatorId(ev.assigned_worker_id);
                    } else if (ev.assigned_worker_name) {
                      const matched = facilitadoresList.find(
                        (f) => f.nombre_completo.toLowerCase() === ev.assigned_worker_name!.toLowerCase(),
                      );
                      if (matched) setCustodyFacilitatorId(matched.id);
                    }
                    setCustodyUbicacion(
                      [ev.company_name_snapshot, ev.location_address].filter(Boolean).join(" · "),
                    );
                  }}
                >
                  <option value="">Seleccionar actividad de la Agenda…</option>
                  {scheduledEventsList.map((ev) => (
                    <option key={ev.id} value={ev.id}>
                      {ev.consecutivo_siggy ? `${ev.consecutivo_siggy} · ` : ""}
                      {ev.company_name_snapshot} · {ev.title}
                    </option>
                  ))}
                </select>
              </label>

              <label style={{ display: "flex", flexDirection: "column", gap: 5, fontSize: 12, fontWeight: 600 }}>
                <span>Facilitador / Custodio responsable *</span>
                <select
                  className="input-clean"
                  required
                  value={custodyFacilitatorId}
                  onChange={(e) => setCustodyFacilitatorId(e.target.value)}
                >
                  <option value="">Seleccionar facilitador…</option>
                  {facilitadoresList.map((f) => (
                    <option key={f.id} value={f.id}>
                      {f.nombre_completo} · CC {f.documento_identidad}
                    </option>
                  ))}
                </select>
              </label>

              <label style={{ display: "flex", flexDirection: "column", gap: 5, fontSize: 12, fontWeight: 600 }}>
                <span>Ubicación / empresa destino</span>
                <input
                  type="text"
                  className="input-clean"
                  placeholder="Ej. Planta Mamonal · Cartagena"
                  value={custodyUbicacion}
                  onChange={(e) => setCustodyUbicacion(e.target.value)}
                />
              </label>

              <div style={{ display: "flex", justifyContent: "flex-end", gap: 8, marginTop: 4 }}>
                <button
                  type="button"
                  className="action-btn-outline"
                  disabled={savingCustody}
                  onClick={() => setCustodyModalDevice(null)}
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="action-btn-primary"
                  disabled={savingCustody || !custodyFacilitatorId}
                >
                  {savingCustody ? "Guardando..." : "Confirmar entrega en custodia"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL REGISTRAR NUEVO ACTIVO TECNOLÓGICO */}
      {showModalCrear && (
        <div className="modal-backdrop-clean" onClick={() => setShowModalCrear(false)}>
          <div
            className="modal-surface-clean"
            onClick={(e) => e.stopPropagation()}
          >
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 16 }}>
              <h3 style={{ margin: 0, fontSize: 16 }}>Registrar Nuevo Activo Tecnológico</h3>
              <button type="button" className="action-btn-outline" onClick={() => setShowModalCrear(false)}>Cerrar</button>
            </div>
            <form onSubmit={handleCrearDispositivo} style={{ display: "flex", flexDirection: "column", gap: 12 }}>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
                <label style={{ fontSize: 12, fontWeight: 700 }}>
                  Código de Activo *
                  <input
                    required
                    type="text"
                    className="input-clean"
                    value={formCodigo}
                    onChange={(e) => setFormCodigo(e.target.value)}
                    placeholder="Ej. ACT-VR-05"
                  />
                </label>
                <label style={{ fontSize: 12, fontWeight: 700 }}>
                  Tipo de Tecnología
                  <select
                    className="input-clean"
                    value={formTipo}
                    onChange={(e) => setFormTipo(e.target.value as TipoTecnologia)}
                  >
                    <option value="REALIDAD_VIRTUAL">Visor Realidad Virtual (VR)</option>
                    <option value="TABLET_EVALUACION">Tablet de Evaluación SST</option>
                    <option value="EQUIPO_MEDICION_ONAC">Equipo Medición ONAC</option>
                    <option value="SIMULADOR_BIOMECANICO">Simulador Biomecánico</option>
                    <option value="AUDIOVISUAL_PROYECTOR">Proyector / Audiovisual</option>
                  </select>
                </label>
              </div>

              <label style={{ fontSize: 12, fontWeight: 700 }}>
                Nombre del Dispositivo *
                <input
                  required
                  type="text"
                  className="input-clean"
                  value={formNombre}
                  onChange={(e) => setFormNombre(e.target.value)}
                  placeholder="Ej. Visor Realidad Virtual Meta Quest 3 128GB"
                />
              </label>

              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
                <label style={{ fontSize: 12, fontWeight: 700 }}>
                  Marca y Modelo
                  <input
                    type="text"
                    className="input-clean"
                    value={formMarca}
                    onChange={(e) => setFormMarca(e.target.value)}
                    placeholder="Ej. Meta Quest 3 / Samsung Tab S9"
                  />
                </label>
                <label style={{ fontSize: 12, fontWeight: 700 }}>
                  Serial de Fábrica *
                  <input
                    required
                    type="text"
                    className="input-clean"
                    value={formSerial}
                    onChange={(e) => setFormSerial(e.target.value)}
                    placeholder="Ej. MQ3-9984102"
                  />
                </label>
              </div>

              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
                <label style={{ fontSize: 12, fontWeight: 700 }}>
                  Código QR (Escaneo Flutter)
                  <input
                    type="text"
                    className="input-clean"
                    value={formQr}
                    onChange={(e) => setFormQr(e.target.value)}
                    placeholder="Auto o Ej. QR-SOL-VR-05"
                  />
                </label>
                <label style={{ fontSize: 12, fontWeight: 700 }}>
                  Batería Inicial %
                  <input
                    type="number"
                    min={0}
                    max={100}
                    className="input-clean"
                    value={formBateria}
                    onChange={(e) => setFormBateria(Number(e.target.value))}
                  />
                </label>
              </div>

              <label style={{ fontSize: 12, fontWeight: 700 }}>
                Ubicación Inicial
                <input
                  type="text"
                  className="input-clean"
                  value={formUbicacion}
                  onChange={(e) => setFormUbicacion(e.target.value)}
                  placeholder="Sede El Nuevo Bosque (Bodega Tech)"
                />
              </label>

              <div style={{ display: "flex", justifyContent: "flex-end", gap: 8, marginTop: 12 }}>
                <button type="button" className="action-btn-outline" onClick={() => setShowModalCrear(false)}>
                  Cancelar
                </button>
                <button type="submit" className="action-btn-primary">
                  Guardar en Inventario
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
