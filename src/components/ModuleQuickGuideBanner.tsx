import React, { useEffect, useState } from "react";
import { appStorage as localStorage } from "../lib/accountStorage";

interface ModuleGuideConfig {
  eyebrow: string;
  title: string;
  steps: Array<{ label: string; detail: string }>;
}

const MODULE_GUIDES: Record<string, ModuleGuideConfig> = {
  COTIZADOR_TRI_PANEL: {
    eyebrow: "Guía rápida · Cotizador",
    title: "Prepara y envía propuestas técnicas y económicas",
    steps: [
      { label: "1. Cliente y ARL", detail: "Define canal (ARL o Particular), empresa, NIT, aforo y horas." },
      { label: "2. Propuesta", detail: "Genera el borrador técnico (sin precios) y la liquidación económica." },
      { label: "3. Diseño y PDF", detail: "Ajusta bloques e imágenes antes de aprobar el documento." },
      { label: "4. Aceptación", detail: "Tras despachar y confirmar aceptación, pasa a proyecto." },
    ],
  },
  BATCH_MASIVO_SURA: {
    eyebrow: "Guía rápida · Lotes masivos",
    title: "Procesa múltiples cotizaciones en bloque",
    steps: [
      { label: "1. Cargar filas", detail: "Importa o pega solicitudes con empresa, NIT, municipio, aforo y horas." },
      { label: "2. Validar datos", detail: "Confirma el cruce con el catálogo vigente y la zona de transporte." },
      { label: "3. Liquidar lote", detail: "Genera las salidas técnicas (sin precios) y económicas." },
      { label: "4. Exportar", detail: "Descarga los PDF y el resumen CSV por consecutivo." },
    ],
  },
  LUDICA_ESTUDIO_PEDAGOGICO: {
    eyebrow: "Guía rápida · Línea Lúdica y Agenda",
    title: "Administra experiencias y programa actividades",
    steps: [
      { label: "1. Catálogo", detail: "Consulta o crea experiencias con metodología y duración." },
      { label: "2. Por agendar", detail: "Toma solicitudes aprobadas desde la bandeja pendiente." },
      { label: "3. Programación", detail: "Elige fecha, hora de Cartagena, facilitador y punto en el mapa." },
      { label: "4. Cambios", detail: "Registra el motivo al reprogramar o cancelar." },
    ],
  },
  OPERACIONES_PILA_AUDITORIA: {
    eyebrow: "Guía rápida · Operaciones y PILA",
    title: "Audita seguridad social, evidencias y cobros",
    steps: [
      { label: "1. PILA", detail: "Verifica planilla, período y ARL para habilitar facilitadores." },
      { label: "2. Evidencias", detail: "Revisa actas y fotos de campo antes de cerrar auditoría." },
      { label: "3. Cuentas de cobro", detail: "Aprueba, devuelve con observación o registra pagos." },
      { label: "4. Control", detail: "Confirma la habilitación vigente antes de nuevas asignaciones." },
    ],
  },
  LOGISTICA_TRANSPORTE: {
    eyebrow: "Guía rápida · Logística y Bodega",
    title: "Coordina transporte, insumos y equipos",
    steps: [
      { label: "1. Transporte", detail: "Gestiona despachos y tarifas base por zona." },
      { label: "2. Equipos", detail: "Controla disponibilidad, batería y custodias en campo." },
      { label: "3. Bodega", detail: "Arma pedidos por actividad, despacha y recibe devoluciones." },
      { label: "4. Plan logístico", detail: "Organiza compras y alistamiento por cotización." },
    ],
  },
  FACILITADOR_PORTAL: {
    eyebrow: "Guía rápida · Portal de Facilitadores",
    title: "Gestiona tu PILA, agenda y cobros",
    steps: [
      { label: "1. Planilla PILA", detail: "Sube tu soporte vigente al inicio de cada mes." },
      { label: "2. Agenda", detail: "Consulta visitas asignadas, horarios y evidencias." },
      { label: "3. Línea técnica", detail: "Reporta horas reales, avances y entregables." },
      { label: "4. Cobros", detail: "Radica tu cuenta y sigue su aprobación y pago." },
    ],
  },
  DIRECCION_GOBERNANZA_RAG: {
    eyebrow: "Guía rápida · Dirección",
    title: "Supervisa indicadores, catálogo y aprobaciones",
    steps: [
      { label: "1. Indicadores", detail: "Consulta cotizaciones, operación y estado general." },
      { label: "2. Catálogo", detail: "Administra experiencias y servicios que usa la IA." },
      { label: "3. Aprobaciones", detail: "Autoriza cuentas de cobro, compras y presupuestos." },
      { label: "4. Trazabilidad", detail: "Revisa cambios entre las líneas operativas." },
    ],
  },
  USUARIOS_ACCESOS: {
    eyebrow: "Guía rápida · Usuarios y permisos",
    title: "Administra cuentas, perfiles y vinculaciones",
    steps: [
      { label: "1. Solicitudes", detail: "Aprueba o rechaza solicitudes de acceso pendientes." },
      { label: "2. Vinculación", detail: "Asocia cada cuenta de facilitador a su ficha activa." },
      { label: "3. Estado", detail: "Activa, suspende o reenvía enlaces de contraseña." },
      { label: "4. Alcance", detail: "Cada perfil ve solo sus módulos y datos autorizados." },
    ],
  },
};

export const ModuleQuickGuideBanner: React.FC<{
  moduleKey: string;
  identityId: string;
}> = ({ moduleKey, identityId }) => {
  const guide = MODULE_GUIDES[moduleKey];
  const [open, setOpen] = useState(false);
  const [permanentlyDismissed, setPermanentlyDismissed] = useState(false);

  useEffect(() => {
    if (!guide) {
      setOpen(false);
      setPermanentlyDismissed(false);
      return;
    }
    const dismissedKey = `siggy_guide_dismissed:${moduleKey}`;
    const seenKey = `siggy_guide_seen:${moduleKey}`;
    const isDismissed = localStorage.getItem(dismissedKey) === "1";
    const isSeen = localStorage.getItem(seenKey) === "1";
    setPermanentlyDismissed(isDismissed);
    if (!isDismissed && !isSeen) {
      setOpen(true);
      localStorage.setItem(seenKey, "1");
    } else {
      setOpen(false);
    }
  }, [moduleKey, identityId, Boolean(guide)]);

  if (!guide || permanentlyDismissed) return null;

  const handleDismissForever = () => {
    localStorage.setItem(`siggy_guide_dismissed:${moduleKey}`, "1");
    setPermanentlyDismissed(true);
    setOpen(false);
  };

  if (!open) {
    return (
      <div
        style={{
          boxSizing: "border-box",
          display: "flex",
          justifyContent: "flex-end",
          padding: "12px 32px 0",
          maxWidth: 1440,
          margin: "0 auto",
          width: "100%",
        }}
      >
        <button
          type="button"
          className="action-btn-outline"
          style={{ fontSize: 12, padding: "5px 12px" }}
          onClick={() => setOpen(true)}
        >
          Guía rápida
        </button>
      </div>
    );
  }

  return (
    <section
      aria-label={guide.eyebrow}
      style={{
        boxSizing: "border-box",
        maxWidth: 1440,
        margin: "16px auto 0",
        padding: "0 32px",
        width: "100%",
      }}
    >
      <div
        style={{
          background: "var(--bg-surface-subtle, #f4f7fa)",
          border: "1px solid var(--border-hairline, #dce3e9)",
          borderLeft: "4px solid var(--area-ink, #22394b)",
          borderRadius: 10,
          padding: "14px 18px",
        }}
      >
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "flex-start",
            gap: 12,
            marginBottom: 10,
          }}
        >
          <div>
            <div
              style={{
                fontSize: 11,
                fontWeight: 700,
                letterSpacing: "0.07em",
                textTransform: "uppercase",
                color: "var(--ink-secondary, #526576)",
              }}
            >
              {guide.eyebrow} · Primer uso
            </div>
            <h3
              style={{
                margin: "2px 0 0",
                fontSize: 15,
                color: "var(--ink-primary, #22394b)",
              }}
            >
              {guide.title}
            </h3>
          </div>
          <button
            type="button"
            className="action-btn-outline"
            style={{ padding: "4px 10px", fontSize: 13 }}
            aria-label="Cerrar guía rápida"
            onClick={() => setOpen(false)}
          >
            ×
          </button>
        </div>
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))",
            gap: 10,
            marginBottom: 12,
          }}
        >
          {guide.steps.map((step) => (
            <div
              key={step.label}
              style={{
                background: "var(--bg-surface, #ffffff)",
                border: "1px solid var(--border-hairline, #dce3e9)",
                borderRadius: 8,
                padding: "9px 12px",
                fontSize: 12.5,
                lineHeight: 1.5,
                color: "var(--ink-primary, #22394b)",
              }}
            >
              <strong>{step.label}:</strong> {step.detail}
            </div>
          ))}
        </div>
        <div
          style={{
            display: "flex",
            justifyContent: "flex-end",
            gap: 8,
            flexWrap: "wrap",
          }}
        >
          <button
            type="button"
            className="action-btn-outline"
            style={{ fontSize: 12, padding: "6px 12px" }}
            onClick={() => setOpen(false)}
          >
            Cerrar
          </button>
          <button
            type="button"
            className="action-btn-outline"
            style={{ fontSize: 12, padding: "6px 12px" }}
            onClick={handleDismissForever}
          >
            No volver a mostrar
          </button>
        </div>
      </div>
    </section>
  );
};
