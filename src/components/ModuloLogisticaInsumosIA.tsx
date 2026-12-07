// ========================================================================================
// MÓDULO DE LOGÍSTICA OPERATIVA, APROVISIONAMIENTO E INVENTARIO IA (SOLPROSIG S.A.S.)
// ========================================================================================
// Generador y gestor autónomo de:
// 1. Insumos consumibles a comprar (con cálculo paramétrico por aforo y costos COP).
// 2. Equipos y herramientas a llevar de bodega (incluyendo equipos tech en custodia).
// 3. Checklist operativo de campo en 3 momentos de ejecución.
// ========================================================================================

import React, { useState, useEffect, useMemo } from "react";
import {
  LogisticaInsumosAiService,
  PlanLogisticoOrden,
  ItemInsumoComprar,
  ItemLogisticaLlevar,
} from "../services/logisticaInsumosAiService";
import { CotizacionGuardadaRecord } from "../types/enterprise";

interface ModuloLogisticaInsumosIAProps {
  consecutivoSeleccionado?: string;
  cotizaciones?: CotizacionGuardadaRecord[];
  onSeleccionarCotizacion?: (codigo: string) => void;
  onOpenBodega?: (quote: CotizacionGuardadaRecord) => void;
  onVolver?: () => void;
}

export const ModuloLogisticaInsumosIA: React.FC<ModuloLogisticaInsumosIAProps> = ({
  consecutivoSeleccionado,
  cotizaciones = [],
  onSeleccionarCotizacion,
  onOpenBodega,
  onVolver,
}) => {
  const [consecutivoActual, setConsecutivoActual] = useState<string>(
    consecutivoSeleccionado || cotizaciones[0]?.codigo_consecutivo || ""
  );
  const [plan, setPlan] = useState<PlanLogisticoOrden | null>(null);
  const [cargando, setCargando] = useState<boolean>(false);
  const [generandoIA, setGenerandoIA] = useState<boolean>(false);
  const [tabActiva, setTabActiva] = useState<"comprar" | "llevar" | "checklist">("comprar");
  const [mensajeBanner, setMensajeBanner] = useState<{ tipo: "exito" | "info" | "error"; texto: string } | null>(null);

  // Modal para agregar ítem manual
  const [showModalAgregar, setShowModalAgregar] = useState<boolean>(false);
  const [tipoAgregar, setTipoAgregar] = useState<"COMPRAR" | "LLEVAR">("COMPRAR");
  const [nuevoNombre, setNuevoNombre] = useState<string>("");
  const [nuevoCantidad, setNuevoCantidad] = useState<number>(1);
  const [nuevoUnidad, setNuevoUnidad] = useState<string>("unidades");
  const [nuevoCostoUnitario, setNuevoCostoUnitario] = useState<number>(0);
  const [nuevoProveedor, setNuevoProveedor] = useState<string>("");
  const [nuevoJustificacion, setNuevoJustificacion] = useState<string>("");
  const [nuevoCategoria, setNuevoCategoria] = useState<string>("PAPELERIA");

  // Requerimientos personalizados para regeneración IA
  const [showModalPrompt, setShowModalPrompt] = useState<boolean>(false);
  const [promptPersonalizado, setPromptPersonalizado] = useState<string>("");

  // Buscar la cotización en memoria si está disponible
  const cotizacionActual = useMemo(() => {
    return cotizaciones.find((c) => c.codigo_consecutivo === consecutivoActual);
  }, [cotizaciones, consecutivoActual]);

  const cargarPlan = async (codigo: string) => {
    if (!codigo) {
      setPlan(null);
      return;
    }
    setCargando(true);
    try {
      await LogisticaInsumosAiService.purgarPlanesDemo(cotizaciones.map((c) => c.codigo_consecutivo));
      const planCargado = await LogisticaInsumosAiService.obtenerPlanLogistico(codigo);
      setPlan(planCargado || null);
    } finally {
      setCargando(false);
    }
  };

  useEffect(() => {
    if (consecutivoSeleccionado && consecutivoSeleccionado !== consecutivoActual) {
      setConsecutivoActual(consecutivoSeleccionado);
    }
  }, [consecutivoSeleccionado]);

  useEffect(() => {
    if (!consecutivoActual && cotizaciones.length > 0) {
      setConsecutivoActual(cotizaciones[0].codigo_consecutivo);
    }
  }, [cotizaciones, consecutivoActual]);

  useEffect(() => {
    cargarPlan(consecutivoActual);
  }, [consecutivoActual]);

  const handleIniciarPlanVacio = async () => {
    const codigo = consecutivoActual || cotizacionActual?.codigo_consecutivo;
    if (!codigo) return;
    const planVacio = await LogisticaInsumosAiService.crearPlanVacio({
      consecutivoCotizacion: codigo,
      empresaNombre: cotizacionActual?.empresa_nombre || "Sin empresa asignada",
      tematicaSst: cotizacionActual?.tematica || "Por definir",
      aforoPersonas: cotizacionActual?.aforo || 1,
      duracionHoras: cotizacionActual?.duracion_horas || 1,
      facilitadorNombre: cotizacionActual?.facilitador_nombre || "Sin asignar",
      lugarDireccion: cotizacionActual?.activity_location?.label || cotizacionActual?.municipio_destino || "Por definir",
    });
    setPlan(planVacio);
  };

  const ejecutarGeneracion = async (
    cot: CotizacionGuardadaRecord,
    conInstrucciones: boolean = false
  ) => {
    if (!cot.empresa_nombre?.trim()) {
      setMensajeBanner({
        tipo: "error",
        texto: "Asigna el nombre real de la empresa en la cotización antes de generar un plan logístico con IA.",
      });
      return;
    }
    setGenerandoIA(true);
    setMensajeBanner({ tipo: "info", texto: "Google Gemini está estructurando el plan logístico para esta cotización..." });
    try {
      const nuevoPlan = await LogisticaInsumosAiService.generarPlanLogisticoParaCotizacion({
        consecutivoCotizacion: cot.codigo_consecutivo,
        empresaNombre: cot.empresa_nombre.trim(),
        tematicaSst: cot.tematica || "Intervención SST",
        aforoPersonas: cot.aforo || 1,
        duracionHoras: cot.duracion_horas || 1,
        facilitadorNombre: cot.facilitador_nombre?.trim() || "Sin asignar",
        lugarDireccion: cot.activity_location?.label || cot.municipio_destino || "Por definir",
        canal: cot.canal || "ARL_SURA",
        requiereEquiposTech: cot.requiere_equipos_tech || false,
        tipoEquipoTech: cot.tipo_equipo_tech,
        cantidadEquiposTech: cot.cantidad_equipos_tech,
        customInstructions: conInstrucciones ? promptPersonalizado : undefined,
      });
      setPlan(nuevoPlan);
      setShowModalPrompt(false);
      setPromptPersonalizado("");
      setMensajeBanner({
        tipo: "exito",
        texto: "Plan logístico generado con Google Gemini AI.",
      });
    } catch (err: any) {
      setMensajeBanner({
        tipo: "error",
        texto: `Error al generar plan: ${err.message || "Error inesperado"}`,
      });
    } finally {
      setGenerandoIA(false);
    }
  };

  const handleToggleComprado = async (itemId: string) => {
    if (!plan) return;
    const actualizado = await LogisticaInsumosAiService.toggleItemComprado(
      plan.consecutivoCotizacion,
      itemId,
      "Logística Solprosig"
    );
    if (actualizado) setPlan(actualizado);
  };

  const handleToggleLlevarSalida = async (itemId: string, actual: boolean) => {
    if (!plan) return;
    const actualizado = await LogisticaInsumosAiService.actualizarVerificacionLlevar(
      plan.consecutivoCotizacion,
      itemId,
      "salida",
      !actual
    );
    if (actualizado) setPlan(actualizado);
  };

  const handleToggleLlevarRetorno = async (itemId: string, actual: boolean) => {
    if (!plan) return;
    const actualizado = await LogisticaInsumosAiService.actualizarVerificacionLlevar(
      plan.consecutivoCotizacion,
      itemId,
      "retorno",
      !actual
    );
    if (actualizado) setPlan(actualizado);
  };

  const handleToggleChecklist = async (pasoId: string) => {
    if (!plan) return;
    const actualizado = await LogisticaInsumosAiService.toggleChecklistPaso(
      plan.consecutivoCotizacion,
      pasoId
    );
    if (actualizado) setPlan(actualizado);
  };

  const handleGuardarManual = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!plan || !nuevoNombre.trim()) return;

    if (tipoAgregar === "COMPRAR") {
      const nuevo: Partial<ItemInsumoComprar> = {
        nombre: nuevoNombre.trim(),
        categoria: nuevoCategoria as any,
        cantidad: nuevoCantidad,
        unidad: nuevoUnidad.trim(),
        costoUnitarioEstimado: nuevoCostoUnitario,
        proveedorSugerido: nuevoProveedor.trim(),
        justificacion: nuevoJustificacion.trim() || "Insumo complementario de terreno.",
      };
      const res = await LogisticaInsumosAiService.agregarItemManual(plan.consecutivoCotizacion, "COMPRAR", nuevo);
      if (res) setPlan(res);
    } else {
      const nuevo: Partial<ItemLogisticaLlevar> = {
        nombre: nuevoNombre.trim(),
        categoria: nuevoCategoria as any,
        cantidad: nuevoCantidad,
        origen: "BODEGA_SOLPROSIG",
        observaciones: nuevoJustificacion.trim(),
      };
      const res = await LogisticaInsumosAiService.agregarItemManual(plan.consecutivoCotizacion, "LLEVAR", nuevo);
      if (res) setPlan(res);
    }

    setShowModalAgregar(false);
    setNuevoNombre("");
    setNuevoJustificacion("");
  };

  const handleCopiarWhatsApp = () => {
    if (!plan) return;
    const lineas = [
      `*ORDEN DE COMPRAS E INSUMOS SOLPROSIG*`,
      `*Cotización:* ${plan.consecutivoCotizacion}`,
      `*Empresa:* ${plan.empresaNombre}`,
      `*Aforo:* ${plan.aforoPersonas} personas | *Duración:* ${plan.duracionHoras}h`,
      `*Lugar:* ${plan.lugarDireccion}`,
      `*Facilitador:* ${plan.facilitadorNombre}`,
      `---------------------------------------`,
      `*LISTA DE COMPRAS (CONSUMIBLES):*`,
      ...plan.itemsComprar.map(
        (i, idx) =>
          `${idx + 1}. [${i.comprado ? "COMPRADO" : "PENDIENTE"}] ${i.nombre} - ${i.cantidad} ${i.unidad} (Aprox: $${(i.costoTotalEstimado ?? 0).toLocaleString("es-CO")}) en ${i.proveedorSugerido}`
      ),
      `---------------------------------------`,
      `*TOTAL PRESUPUESTO COMPRAS:* $${(plan.presupuestoTotalCompras ?? 0).toLocaleString("es-CO")} COP`,
      `\n*EQUIPOS OBLIGATORIOS DE BODEGA:*`,
      ...plan.itemsLlevar.map(
        (l, idx) => `${idx + 1}. ${l.nombre} (Cant: ${l.cantidad}) - ${l.observaciones || "Bodega Solprosig"}`
      ),
    ];

    navigator.clipboard.writeText(lineas.join("\n"));
    setMensajeBanner({
      tipo: "exito",
      texto: "Lista de compras copiada al portapapeles en formato limpio para WhatsApp.",
    });
  };

  // Métricas
  const totalItemsComprar = plan?.itemsComprar.length || 0;
  const compradosCount = plan?.itemsComprar.filter((i) => i.comprado).length || 0;
  const pctComprado = totalItemsComprar > 0 ? Math.round((compradosCount / totalItemsComprar) * 100) : 0;

  const totalItemsLlevar = plan?.itemsLlevar.length || 0;
  const salidaVerificadosCount = plan?.itemsLlevar.filter((i) => i.verificadoSalida).length || 0;

  const totalChecklist = plan?.checklistOperativo.length || 0;
  const checklistCompletados = plan?.checklistOperativo.filter((c) => c.completado).length || 0;

  return (
    <section className="work-panel">
      {/* HEADER DE CONTROL */}
      <div className="panel-header">
        <div>
          <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
            <span className="panel-step-badge">
              DIRECCIÓN DE LOGÍSTICA &amp; APROVISIONAMIENTO
            </span>
            {cotizacionActual && onOpenBodega && (
            <button
              type="button"
              className="action-btn-outline"
              onClick={() => onOpenBodega(cotizacionActual)}
              style={{ fontSize: 12, padding: "6px 12px" }}
              title="Abrir Carrito de Bodega precargado con esta cotización"
            >
              Abrir en Bodega ↗
            </button>
          )}

          {plan && (
              <span
                className="status-pill"
                data-tone={plan.generadoPor === "GEMINI_AI" ? "safe" : "neutral"}
                style={{ fontSize: 10 }}
              >
                {plan.generadoPor === "GEMINI_AI" ? "SINTETIZADO POR GOOGLE GEMINI" : "REGISTRO MANUAL"}
              </span>
            )}
          </div>
          <h2 style={{ fontSize: 17, marginTop: 4 }}>
            Plan Logístico &amp; Compras de Terreno
          </h2>
          <p className="text-muted" style={{ margin: "4px 0 0 0", fontSize: 12.5 }}>
            Dimensionamiento real de compras, consumibles fungibles y empaque de bodega para servicios aprobados.
          </p>
        </div>

        {/* ACCIONES Y SELECTOR DE COTIZACIÓN */}
        <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
          {onVolver && (
            <button
              type="button"
              className="action-btn-outline"
              onClick={onVolver}
              style={{ fontSize: 12, padding: "6px 12px" }}
            >
              Volver a Cotizador
            </button>
          )}

          {cotizaciones.length > 0 && (
            <select
              className="input-clean"
              value={consecutivoActual}
              onChange={(e) => {
                setConsecutivoActual(e.target.value);
                if (onSeleccionarCotizacion) onSeleccionarCotizacion(e.target.value);
              }}
              style={{ width: "auto", minWidth: 220, height: 36, fontSize: 12, padding: "4px 10px" }}
            >
              {cotizaciones.map((c) => (
                <option key={c.codigo_consecutivo} value={c.codigo_consecutivo}>
                  {c.codigo_consecutivo} - {c.empresa_nombre || "Sin empresa asignada"} ({c.tematica?.slice(0, 22) || "Sin temática"})
                </option>
              ))}
            </select>
          )}

          {cotizacionActual && (
            <button
              type="button"
              className="action-btn-primary"
              onClick={() => setShowModalPrompt(true)}
              disabled={generandoIA || !cotizacionActual.empresa_nombre?.trim()}
              style={{ fontSize: 12, padding: "6px 14px" }}
              title={!cotizacionActual.empresa_nombre?.trim() ? "Asigna el nombre de la empresa en la cotización antes de generar con IA" : undefined}
            >
              {generandoIA ? "Sintetizando IA..." : "Generar Plan con IA"}
            </button>
          )}

          {cotizacionActual && onOpenBodega && (
            <button
              type="button"
              className="action-btn-outline"
              onClick={() => onOpenBodega(cotizacionActual)}
              style={{ fontSize: 12, padding: "6px 12px" }}
              title="Abrir Carrito de Bodega precargado con esta cotización"
            >
              Abrir en Bodega ↗
            </button>
          )}

          {plan && (
            <button
              type="button"
              className="action-btn-outline"
              onClick={handleCopiarWhatsApp}
              style={{ fontSize: 12, padding: "6px 12px" }}
            >
              Copiar para WhatsApp
            </button>
          )}
        </div>
      </div>

      <div className="panel-body">
        {/* BANNER DE MENSAJE */}
        {mensajeBanner && (
          <div
            className="surface-card"
            style={{
              padding: "12px 16px",
              borderRadius: 8,
              fontSize: 12.5,
              fontWeight: 600,
              background:
                mensajeBanner.tipo === "exito"
                  ? "var(--state-safe-bg)"
                  : mensajeBanner.tipo === "error"
                  ? "var(--state-danger-bg)"
                  : "var(--area-tint)",
              color:
                mensajeBanner.tipo === "exito"
                  ? "var(--state-safe-ink)"
                  : mensajeBanner.tipo === "error"
                  ? "var(--state-danger-ink)"
                  : "var(--area-ink)",
              border: `1px solid ${
                mensajeBanner.tipo === "exito"
                  ? "var(--state-safe)"
                  : mensajeBanner.tipo === "error"
                  ? "var(--state-danger)"
                  : "var(--area-edge)"
              }`,
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              gap: 12,
            }}
          >
            <span>{mensajeBanner.texto}</span>
            <button
              type="button"
              onClick={() => setMensajeBanner(null)}
              style={{
                background: "transparent",
                border: "none",
                color: "inherit",
                cursor: "pointer",
                fontWeight: 700,
                fontSize: 13,
              }}
            >
              Cerrar
            </button>
          </div>
        )}

        {/* DETALLE PRINCIPAL */}
        {cargando ? (
          <div style={{ textAlign: "center", padding: "48px 20px", color: "var(--ink-muted)" }}>
            <p style={{ fontSize: 14, fontWeight: 600 }}>Cargando plan logístico...</p>
          </div>
        ) : !plan ? (
          <div
            className="surface-card"
            style={{
              borderRadius: 10,
              padding: "40px 20px",
              textAlign: "center",
              border: "1px dashed var(--border-strong)",
              background: "var(--bg-surface-elevated)",
            }}
          >
            <h3 style={{ margin: "0 0 8px 0", fontSize: 16, color: "var(--ink-primary)" }}>
              {cotizaciones.length === 0
                ? "No hay cotizaciones registradas todavía"
                : "No hay un plan logístico registrado para esta cotización"}
            </h3>
            <p style={{ color: "var(--ink-muted)", maxWidth: 500, margin: "0 auto 18px auto", fontSize: 13 }}>
              {cotizaciones.length === 0
                ? "Guarda primero una cotización real en el Cotizador para asociarle una lista de compras y empaque de bodega."
                : "Inicia el plan en blanco para añadir insumos y equipos reales manualmente, o genera una sugerencia con IA si la cotización ya tiene empresa asignada."}
            </p>
            {cotizacionActual && (
              <div style={{ display: "flex", gap: 10, justifyContent: "center", flexWrap: "wrap" }}>
                <button
                  type="button"
                  className="action-btn-outline"
                  onClick={handleIniciarPlanVacio}
                >
                  + Iniciar Plan en Blanco (Manual)
                </button>
                {cotizacionActual.empresa_nombre?.trim() && (
                  <button
                    type="button"
                    className="action-btn-primary"
                    onClick={() => ejecutarGeneracion(cotizacionActual, false)}
                    disabled={generandoIA}
                  >
                    {generandoIA ? "Generando con Gemini..." : "Generar Plan con IA"}
                  </button>
                )}
              </div>
            )}
          </div>
        ) : (
          <>
            {/* RESUMEN EJECUTIVO Y DATOS CLAVE */}
            <div className="grid-three-cards">
              {/* Card Presupuesto Compras */}
              <div className="kpi-metric-box">
                <span className="kpi-eyebrow">PRESUPUESTO TOTAL DE COMPRAS</span>
                <div className="kpi-value">
                  ${(plan.presupuestoTotalCompras ?? 0).toLocaleString("es-CO")} COP
                </div>
                <span className="kpi-caption">
                  {compradosCount} de {totalItemsComprar} insumos adquiridos ({pctComprado}%)
                </span>
                <div
                  style={{
                    width: "100%",
                    height: 6,
                    background: "var(--bg-surface-subtle)",
                    borderRadius: 3,
                    marginTop: 10,
                    overflow: "hidden",
                    border: "1px solid var(--border-hairline)",
                  }}
                >
                  <div
                    style={{
                      width: `${pctComprado}%`,
                      height: "100%",
                      background: pctComprado === 100 ? "var(--state-safe)" : "var(--area-color)",
                      transition: "width 0.3s ease",
                    }}
                  />
                </div>
              </div>

              {/* Card Equipos Bodega & Tech */}
              <div className="kpi-metric-box">
                <span className="kpi-eyebrow">EQUIPOS DE BODEGA &amp; CUSTODIA TECH</span>
                <div className="kpi-value" style={{ color: "var(--state-safe-ink)" }}>
                  {totalItemsLlevar} Activos
                </div>
                <span className="kpi-caption">
                  {salidaVerificadosCount} listos para salida de bodega
                </span>
              </div>

              {/* Card Contexto Operativo */}
              <div className="kpi-metric-box">
                <span className="kpi-eyebrow">PARÁMETROS DE SERVICIO</span>
                <div style={{ fontSize: 15, fontWeight: 800, color: "var(--ink-primary)", margin: "8px 0 4px" }}>
                  {plan.empresaNombre}
                </div>
                <div style={{ fontSize: 12, color: "var(--ink-secondary)" }}>
                  Aforo: <strong>{plan.aforoPersonas} personas</strong> · Duración: <strong>{plan.duracionHoras}h</strong>
                </div>
                <div style={{ fontSize: 12, color: "var(--ink-muted)", marginTop: 4 }}>
                  Facilitador: <strong style={{ color: "var(--area-ink)" }}>{plan.facilitadorNombre}</strong>
                </div>
              </div>
            </div>

            {/* DIAGNÓSTICO METODOLÓGICO IA */}
            {plan.resumenEjecutivoIA?.trim() && (
              <div className="ai-assistant-card" style={{ borderRadius: 10 }}>
                <strong style={{ display: "block", fontSize: 11.5, textTransform: "uppercase", letterSpacing: "0.05em", marginBottom: 6 }}>
                  Diagnóstico Logístico y Justificación Pedagógica (IA)
                </strong>
                <p style={{ margin: 0, fontSize: 13, lineHeight: 1.65, color: "var(--ink-secondary)" }}>
                  {plan.resumenEjecutivoIA}
                </p>
              </div>
            )}

            {/* BARRA DE PESTAÑAS INTERNAS */}
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 12 }}>
              <nav className="module-subnav" style={{ marginBottom: 0, flex: "1 1 auto" }} aria-label="Secciones del Plan Logístico">
                <button
                  type="button"
                  className="module-subnav-btn"
                  aria-pressed={tabActiva === "comprar"}
                  onClick={() => setTabActiva("comprar")}
                >
                  <span>Materiales a Comprar</span>
                  <span className="module-subnav-badge">{totalItemsComprar}</span>
                </button>

                <button
                  type="button"
                  className="module-subnav-btn"
                  aria-pressed={tabActiva === "llevar"}
                  onClick={() => setTabActiva("llevar")}
                >
                  <span>Equipos de Bodega &amp; Tech</span>
                  <span className="module-subnav-badge">{totalItemsLlevar}</span>
                </button>

                <button
                  type="button"
                  className="module-subnav-btn"
                  aria-pressed={tabActiva === "checklist"}
                  onClick={() => setTabActiva("checklist")}
                >
                  <span>Checklist de Campo</span>
                  <span className="module-subnav-badge">
                    {checklistCompletados}/{totalChecklist}
                  </span>
                </button>
              </nav>

              <button
                type="button"
                className="action-btn-outline"
                onClick={() => {
                  setTipoAgregar(tabActiva === "llevar" ? "LLEVAR" : "COMPRAR");
                  setShowModalAgregar(true);
                }}
                style={{ fontSize: 12, padding: "6px 14px" }}
              >
                + Añadir Ítem Manual
              </button>
            </div>

            {/* CONTENIDO TAB 1: MATERIALES A COMPRAR */}
            {tabActiva === "comprar" && (
              <div className="table-touch-container">
                <table className="financial-breakdown-table">
                  <thead>
                    <tr>
                      <th style={{ width: 44 }}>Est.</th>
                      <th>Descripción del Consumible &amp; Justificación</th>
                      <th>Categoría</th>
                      <th>Cantidad</th>
                      <th>Proveedor Sugerido</th>
                      <th style={{ textAlign: "right" }}>Costo Est. (COP)</th>
                    </tr>
                  </thead>
                  <tbody>
                    {plan.itemsComprar.length === 0 ? (
                      <tr>
                        <td colSpan={6} style={{ padding: "28px", textAlign: "center", color: "var(--ink-muted)" }}>
                          No hay consumibles requeridos para esta orden.
                        </td>
                      </tr>
                    ) : (
                      plan.itemsComprar.map((item) => (
                        <tr key={item.id}>
                          <td>
                            <input
                              type="checkbox"
                              checked={item.comprado}
                              onChange={() => handleToggleComprado(item.id)}
                              style={{ cursor: "pointer", width: 16, height: 16, accentColor: "var(--area-color)" }}
                            />
                          </td>
                          <td>
                            <strong
                              style={{
                                fontSize: 13,
                                color: item.comprado ? "var(--ink-muted)" : "var(--ink-primary)",
                                textDecoration: item.comprado ? "line-through" : "none",
                                display: "block",
                              }}
                            >
                              {item.nombre}
                            </strong>
                            <small style={{ color: "var(--ink-secondary)", fontSize: 11.5 }}>
                              {item.justificacion}
                            </small>
                            {item.comprado && item.compradoPor && (
                              <div style={{ fontSize: 11, color: "var(--state-safe-ink)", marginTop: 2, fontWeight: 600 }}>
                                Adquirido por {item.compradoPor}
                              </div>
                            )}
                          </td>
                          <td>
                            <span className="status-pill" data-tone="neutral" style={{ fontSize: 10 }}>
                              {item.categoria}
                            </span>
                          </td>
                          <td className="mono-code">
                            <strong>
                              {item.cantidad} {item.unidad}
                            </strong>
                          </td>
                          <td style={{ fontSize: 12, color: "var(--ink-secondary)" }}>
                            {item.proveedorSugerido}
                          </td>
                          <td style={{ textAlign: "right" }}>
                            <strong className="mono-code" style={{ fontSize: 13, color: "var(--area-ink)" }}>
                              ${(item.costoTotalEstimado ?? 0).toLocaleString("es-CO")}
                            </strong>
                            <div className="text-muted" style={{ fontSize: 10.5 }}>
                              (${(item.costoUnitarioEstimado ?? 0).toLocaleString("es-CO")} c/u)
                            </div>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            )}

            {/* CONTENIDO TAB 2: EQUIPOS Y MATERIALES DE BODEGA */}
            {tabActiva === "llevar" && (
              <div className="table-touch-container">
                <table className="financial-breakdown-table">
                  <thead>
                    <tr>
                      <th>Categoría / Activo</th>
                      <th>Equipo o Herramienta de Bodega</th>
                      <th>Origen</th>
                      <th>Cantidad</th>
                      <th>Control de Salida y Retorno</th>
                    </tr>
                  </thead>
                  <tbody>
                    {plan.itemsLlevar.map((item) => {
                      const esTech = item.categoria === "EQUIPOS_TECH";
                      const esBotiquin = item.categoria === "SEGURIDAD_BOTIQUIN";
                      return (
                        <tr key={item.id}>
                          <td>
                            <span
                              className="status-pill"
                              data-tone={esBotiquin ? "warning" : esTech ? "safe" : "neutral"}
                              style={{ fontSize: 10 }}
                            >
                              {item.categoria}
                            </span>
                            {item.codigoActivo && (
                              <div className="mono-code" style={{ fontSize: 10.5, marginTop: 4, color: "var(--area-ink)" }}>
                                {item.codigoActivo}
                              </div>
                            )}
                          </td>
                          <td>
                            <strong>{item.nombre}</strong>
                            {item.observaciones && (
                              <div className="text-muted" style={{ fontSize: 11 }}>
                                {item.observaciones}
                              </div>
                            )}
                          </td>
                          <td className="mono-code" style={{ fontSize: 11 }}>
                            {item.origen}
                          </td>
                          <td className="mono-code">
                            <strong>{item.cantidad}</strong>
                          </td>
                          <td>
                            <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                              <button
                                type="button"
                                className={item.verificadoSalida ? "action-btn-primary" : "action-btn-outline"}
                                onClick={() => handleToggleLlevarSalida(item.id, item.verificadoSalida)}
                                style={{ fontSize: 11, padding: "4px 10px" }}
                              >
                                {item.verificadoSalida ? "Salida Verificada" : "Marcar Salida"}
                              </button>
                              <button
                                type="button"
                                className={item.verificadoRetorno ? "action-btn-primary" : "action-btn-outline"}
                                onClick={() => handleToggleLlevarRetorno(item.id, item.verificadoRetorno)}
                                style={{ fontSize: 11, padding: "4px 10px" }}
                              >
                                {item.verificadoRetorno ? "Retornado a Bodega" : "Marcar Retorno"}
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}

            {/* CONTENIDO TAB 3: CHECKLIST DE CAMPO */}
            {tabActiva === "checklist" && (
              <div className="grid-three-cards">
                {(
                  [
                    ["PREVIO_SALIDA", "1. Previo a la Salida (48h / 24h Antes)"],
                    ["MONTAJE_EN_SITIO", "2. Montaje en Sitio (30 min Antes)"],
                    ["CIERRE_Y_DESMONTE", "3. Cierre, Firmas & Desmonte"],
                  ] as const
                ).map(([faseKey, faseTitulo]) => (
                  <div key={faseKey} className="timeline-card" style={{ display: "flex", flexDirection: "column", gap: 12 }}>
                    <strong style={{ fontSize: 12.5, color: "var(--area-ink)", textTransform: "uppercase", letterSpacing: "0.04em" }}>
                      {faseTitulo}
                    </strong>
                    <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                      {plan.checklistOperativo
                        .filter((p) => p.fase === faseKey)
                        .map((paso) => (
                          <label
                            key={paso.id}
                            style={{
                              display: "flex",
                              alignItems: "flex-start",
                              gap: 10,
                              padding: "10px 12px",
                              background: paso.completado ? "var(--state-safe-bg)" : "var(--bg-surface)",
                              borderRadius: 8,
                              border: `1px solid ${paso.completado ? "var(--state-safe)" : "var(--border-hairline)"}`,
                              cursor: "pointer",
                            }}
                          >
                            <input
                              type="checkbox"
                              checked={paso.completado}
                              onChange={() => handleToggleChecklist(paso.id)}
                              style={{ marginTop: 2, width: 15, height: 15, accentColor: "var(--area-color)" }}
                            />
                            <div style={{ flex: 1 }}>
                              <div
                                style={{
                                  fontSize: 12.5,
                                  color: paso.completado ? "var(--state-safe-ink)" : "var(--ink-primary)",
                                  fontWeight: 600,
                                  textDecoration: paso.completado ? "line-through" : "none",
                                  lineHeight: 1.4,
                                }}
                              >
                                {paso.tarea}
                              </div>
                              <div style={{ fontSize: 11, color: "var(--ink-muted)", marginTop: 3 }}>
                                Responsable: {paso.responsable}
                              </div>
                            </div>
                          </label>
                        ))}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </>
        )}
      </div>

      {/* MODAL PARA AGREGAR ÍTEM MANUAL */}
      {showModalAgregar && (
        <div className="modal-backdrop-clean" onClick={() => setShowModalAgregar(false)}>
          <div className="modal-surface-clean" onClick={(e) => e.stopPropagation()}>
            <h3 style={{ margin: "0 0 14px 0", fontSize: 16, color: "var(--ink-primary)" }}>
              Añadir Ítem Manual ({tipoAgregar === "COMPRAR" ? "Compra" : "Empaque Bodega"})
            </h3>
            <form onSubmit={handleGuardarManual} style={{ display: "flex", flexDirection: "column", gap: 12 }}>
              <div className="field-group">
                <label className="field-label">Nombre del Ítem</label>
                <input
                  type="text"
                  className="input-clean"
                  value={nuevoNombre}
                  onChange={(e) => setNuevoNombre(e.target.value)}
                  placeholder="Ej: Marcadores punta biselada"
                  required
                />
              </div>

              <div className="grid-responsive-two" style={{ gap: 10 }}>
                <div className="field-group">
                  <label className="field-label">Cantidad</label>
                  <input
                    type="number"
                    className="input-clean"
                    min="1"
                    value={nuevoCantidad}
                    onChange={(e) => setNuevoCantidad(Number(e.target.value))}
                    required
                  />
                </div>
                {tipoAgregar === "COMPRAR" && (
                  <div className="field-group">
                    <label className="field-label">Unidad</label>
                    <input
                      type="text"
                      className="input-clean"
                      value={nuevoUnidad}
                      onChange={(e) => setNuevoUnidad(e.target.value)}
                      placeholder="paquetes / cajas"
                    />
                  </div>
                )}
              </div>

              {tipoAgregar === "COMPRAR" && (
                <div className="grid-responsive-two" style={{ gap: 10 }}>
                  <div className="field-group">
                    <label className="field-label">Costo Unitario ($ COP)</label>
                    <input
                      type="number"
                      className="input-clean"
                      min="0"
                      value={nuevoCostoUnitario}
                      onChange={(e) => setNuevoCostoUnitario(Number(e.target.value))}
                    />
                  </div>
                  <div className="field-group">
                    <label className="field-label">Proveedor Sugerido</label>
                    <input
                      type="text"
                      className="input-clean"
                      value={nuevoProveedor}
                      onChange={(e) => setNuevoProveedor(e.target.value)}
                      placeholder="Proveedor asignado"
                    />
                  </div>
                </div>
              )}

              <div className="field-group">
                <label className="field-label">Justificación / Observaciones</label>
                <textarea
                  className="input-clean"
                  value={nuevoJustificacion}
                  onChange={(e) => setNuevoJustificacion(e.target.value)}
                  placeholder="Propósito pedagógico o logístico..."
                  rows={2}
                  style={{ minHeight: 72 }}
                />
              </div>

              <div style={{ display: "flex", justifyContent: "flex-end", gap: 10, marginTop: 6 }}>
                <button
                  type="button"
                  className="action-btn-outline"
                  onClick={() => setShowModalAgregar(false)}
                >
                  Cancelar
                </button>
                <button type="submit" className="action-btn-primary">
                  Guardar Ítem
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL PARA REGENERAR CON INSTRUCCIONES PERSONALIZADAS DE IA */}
      {showModalPrompt && (
        <div className="modal-backdrop-clean" onClick={() => setShowModalPrompt(false)}>
          <div className="modal-surface-clean" onClick={(e) => e.stopPropagation()}>
            <h3 style={{ margin: "0 0 8px 0", fontSize: 16, color: "var(--ink-primary)" }}>
              Regenerar Plan Logístico con Google Gemini
            </h3>
            <p style={{ color: "var(--ink-secondary)", fontSize: 12.5, margin: "0 0 14px 0" }}>
              Indica cualquier condición especial del cliente, del auditorio o de la dinámica para que la IA adapte los consumibles y empaque.
            </p>

            <textarea
              className="input-clean"
              value={promptPersonalizado}
              onChange={(e) => setPromptPersonalizado(e.target.value)}
              placeholder="Ej: El cliente no tiene sonido en el auditorio y solicitó 30 refrigerios secos y premios adicionales..."
              rows={4}
              style={{ marginBottom: 14, minHeight: 96 }}
            />

            <div style={{ display: "flex", justifyContent: "flex-end", gap: 10 }}>
              <button
                type="button"
                className="action-btn-outline"
                onClick={() => setShowModalPrompt(false)}
              >
                Cancelar
              </button>
              <button
                type="button"
                className="action-btn-primary"
                onClick={() => cotizacionActual && ejecutarGeneracion(cotizacionActual, true)}
              >
                Ejecutar con Gemini
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
};
