import React, { useEffect, useState } from "react";
import { appStorage as localStorage } from "../lib/accountStorage";

interface ModuleGuideConfig {
  eyebrow: string;
  title: string;
  steps: Array<{ label: string; detail: string }>;
}

const MODULE_GUIDES: Record<string, ModuleGuideConfig> = {
  COTIZADOR_TRI_PANEL: {
    eyebrow: "Guía rápida · Cotizador Tri-Panel",
    title: "Cómo cotizar y despachar propuestas técnicas y económicas",
    steps: [
      {
        label: "1. Cliente y ARL",
        detail:
          "Elige convenio ARL (SURA u otra ARL editable) o Particular, e ingresa empresa, NIT, aforo y horas.",
      },
      {
        label: "2. Generación con IA",
        detail:
          "Ajusta metodología o enfoque y genera la propuesta técnica (sin precios) y la económica.",
      },
      {
        label: "3. Editor y PDF",
        detail:
          "Revisa bloques, imágenes y diseño en la vista previa antes de aprobar el documento.",
      },
      {
        label: "4. Aceptación y proyecto",
        detail:
          "Cuando la propuesta es aceptada y despachada, pasa a convertirse en proyecto con presupuesto operativo.",
      },
    ],
  },
  BATCH_MASIVO_SURA: {
    eyebrow: "Guía rápida · Lotes masivos ARL",
    title: "Cómo procesar cotizaciones masivas por lote",
    steps: [
      {
        label: "1. Carga de filas",
        detail:
          "Importa o pega solicitudes con ARL/canal, empresa, NIT, municipio, aforo y horas.",
      },
      {
        label: "2. Validación previa",
        detail:
          "Verifica que cada fila cruce con un servicio/dinámica vigente y una zona de transporte.",
      },
      {
        label: "3. Procesamiento",
        detail:
          "Genera en bloque las salidas técnicas (sin precios) y económicas respetando las tarifas.",
      },
      {
        label: "4. Descarga y envío",
        detail:
          "Exporta los PDFs binarios y el resumen CSV o revisa el estado de cada consecutivo.",
      },
    ],
  },
  LUDICA_ESTUDIO_PEDAGOGICO: {
    eyebrow: "Guía rápida · Línea Lúdica y Agenda",
    title: "Cómo administrar experiencias y programar actividades",
    steps: [
      {
        label: "1. Banco de experiencias",
        detail:
          "Consulta o crea dinámicas con objetivos, metodología, duración y tarifas de referencia.",
      },
      {
        label: "2. Solicitudes por agendar",
        detail:
          "Abre la pestaña Por agendar para tomar órdenes enviadas desde el cotizador.",
      },
      {
        label: "3. Programación",
        detail:
          "Asigna fecha, horario en hora Bogotá, facilitador habilitado y ubicación exacta en el mapa.",
      },
      {
        label: "4. Cambios y control",
        detail:
          "Edita o cancela indicando motivo para mantener sincronizada la agenda de campo.",
      },
    ],
  },
  OPERACIONES_PILA_AUDITORIA: {
    eyebrow: "Guía rápida · Operaciones y PILA",
    title: "Cómo auditar seguridad social, evidencias y pagos",
    steps: [
      {
        label: "1. Verificación PILA",
        detail:
          "Revisa planilla, periodo y ARL de cada facilitador para habilitarlo o bloquearlo.",
      },
      {
        label: "2. Soportes de campo",
        detail:
          "Valida las evidencias cargadas tras cada jornada antes de autorizar novedades.",
      },
      {
        label: "3. Cuentas de cobro",
        detail:
          "Aprueba, devuelve con observación o registra pagos de las cuentas radicadas.",
      },
      {
        label: "4. Trazabilidad",
        detail:
          "Controla el estado de habilitación antes de confirmar nuevas asignaciones.",
      },
    ],
  },
  LOGISTICA_TRANSPORTE: {
    eyebrow: "Guía rápida · Logística y Bodega",
    title: "Cómo coordinar transporte, insumos y tecnología",
    steps: [
      {
        label: "1. Despachos y zonas",
        detail:
          "Gestiona órdenes a domicilio y actualiza tarifas base por zona geográfica.",
      },
      {
        label: "2. Inventario tecnológico",
        detail:
          "Controla disponibilidad, batería y custodias entregadas o devueltas de equipos VR/tablets.",
      },
      {
        label: "3. Carrito y bodega",
        detail:
          "Arma pedidos por actividad, despacha insumos y registra devoluciones con estado físico.",
      },
      {
        label: "4. Plan logístico IA",
        detail:
          "Genera o edita listas de compras y equipos obligatorios por cotización.",
      },
    ],
  },
  FACILITADOR_PORTAL: {
    eyebrow: "Guía rápida · Portal de Facilitadores y Consultores",
    title: "Cómo gestionar tu habilitación, entregas y cobros",
    steps: [
      {
        label: "1. Planilla PILA",
        detail:
          "Carga tu soporte vigente al inicio de cada periodo para mantener habilitada tu agenda.",
      },
      {
        label: "2. Agenda y campo",
        detail:
          "Consulta tus actividades asignadas, horarios y ubicaciones, y sube evidencias.",
      },
      {
        label: "3. Proyectos técnicos",
        detail:
          "Si tienes asignaciones técnicas, reporta horas reales, avances y entregables.",
      },
      {
        label: "4. Cuentas de cobro",
        detail:
          "Radica tus cuentas por actividades ejecutadas y haz seguimiento a su aprobación y pago.",
      },
    ],
  },
  DIRECCION_GOBERNANZA_RAG: {
    eyebrow: "Guía rápida · Dirección y Gobernanza",
    title: "Cómo supervisar indicadores, conocimiento y aprobaciones",
    steps: [
      {
        label: "1. Tablero gerencial",
        detail:
          "Monitorea cotizaciones pendientes, actividad operativa y estado general.",
      },
      {
        label: "2. Base de conocimiento",
        detail:
          "Administra el banco de experiencias y servicios que alimenta las propuestas con IA.",
      },
      {
        label: "3. Revisión financiera",
        detail:
          "Autoriza decisiones clave, cuentas de cobro y seguimiento presupuestal.",
      },
      {
        label: "4. Trazabilidad",
        detail:
          "Supervisa cambios y consistencia operativa entre las distintas líneas.",
      },
    ],
  },
  USUARIOS_ACCESOS: {
    eyebrow: "Guía rápida · Usuarios y Accesos",
    title: "Cómo administrar cuentas, roles y vinculaciones",
    steps: [
      {
        label: "1. Crear usuarios",
        detail:
          "Registra integrantes internos, facilitadores o consultores con su rol operativo.",
      },
      {
        label: "2. Vincular perfiles",
        detail:
          "Asocia cada cuenta a su ficha de facilitador o consultor para habilitar su agenda.",
      },
      {
        label: "3. Estado de acceso",
        detail:
          "Activa, suspende o restablece accesos según la operación vigente.",
      },
      {
        label: "4. Aislamiento por cuenta",
        detail:
          "Cada perfil visualiza únicamente los módulos y datos autorizados.",
      },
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
            <p
              style={{
                margin: "4px 0 0",
                fontSize: 12,
                color: "var(--ink-secondary, #526576)",
              }}
            >
              <strong>Flujo general:</strong> Propuesta → Aceptación → Proyecto
              → Presupuesto → Compras, pagos y operación
            </p>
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
