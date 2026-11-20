import React, { useState, useEffect } from "react";
import { appStorage as localStorage } from "../../lib/accountStorage";
import type { AuthenticatedIdentity } from "../../services/authService";
import type {
  CotizacionGuardadaRecord,
  FacilitadorConPila,
} from "../../types/enterprise";
import { TechnicalWorkspace } from "./TechnicalWorkspace";
import { TechnicalDirectory } from "./TechnicalDirectory";
import { TechnicalObservations } from "./TechnicalObservations";

interface Props {
  identity: AuthenticatedIdentity;
  quotes: CotizacionGuardadaRecord[];
  facilitators: FacilitadorConPila[];
  onOpenCalendar: (id: string) => void;
  focusWorkspace?: {
    id: string;
    request: string;
    tab?: "operation" | "observations";
    quoteId?: string;
    observationId?: string;
    assignmentId?: string;
  } | null;
}
const TECHNICAL_TUTORIAL_SEEN_KEY = "siggy_technical_tutorial_seen";
const TECHNICAL_TUTORIAL_DISMISSED_KEY = "siggy_technical_tutorial_dismissed";

export function TechnicalLineModule({
  identity,
  quotes,
  facilitators,
  onOpenCalendar,
  focusWorkspace,
}: Props) {
  const [view, setView] = useState<string>(focusWorkspace?.tab || "operation");
  const [tutorialOpen, setTutorialOpen] = useState(false);
  useEffect(() => {
    if (focusWorkspace) setView(focusWorkspace.tab || "operation");
  }, [focusWorkspace?.request]);
  useEffect(() => {
    const dismissed =
      localStorage.getItem(TECHNICAL_TUTORIAL_DISMISSED_KEY) === "1";
    const seen = localStorage.getItem(TECHNICAL_TUTORIAL_SEEN_KEY) === "1";
    if (!dismissed && !seen) {
      setTutorialOpen(true);
      localStorage.setItem(TECHNICAL_TUTORIAL_SEEN_KEY, "1");
    } else {
      setTutorialOpen(false);
    }
  }, [identity.id]);
  const handleDismissForever = () => {
    localStorage.setItem(TECHNICAL_TUTORIAL_DISMISSED_KEY, "1");
    setTutorialOpen(false);
  };
  return (
    <div className="technical-line-module">
      <nav
        className="technical-line-nav"
        aria-label="Áreas de la línea técnica"
      >
        {[
          ["operation", "Operación y proyectos"],
          ["observations", "Observaciones y alertas"],
          ["directory", "Consultores"],
        ].map(([id, label]) => (
          <button
            type="button"
            key={id}
            aria-current={view === id ? "page" : undefined}
            onClick={() => setView(id)}
          >
            {label}
          </button>
        ))}
        <button
          type="button"
          className="technical-tutorial-toggle"
          aria-expanded={tutorialOpen}
          onClick={() => setTutorialOpen((prev) => !prev)}
        >
          {tutorialOpen ? "Ocultar guía operativa" : "Guía operativa paso a paso"}
        </button>
      </nav>
      {tutorialOpen && (
        <section
          className="technical-tutorial-banner"
          aria-label="Guía operativa paso a paso de la Línea Técnica"
        >
          <header className="technical-tutorial-header">
            <div>
              <span className="technical-eyebrow">
                Guía Operativa en Vivo · Recorrido dentro de SIGGY
              </span>
              <h3>
                Cómo empezar un proyecto, moverte en SIGGY y qué hacer en cada
                etapa
              </h3>
              <p
                className="technical-muted"
                style={{ margin: "4px 0 0", fontSize: 12.5 }}
              >
                <strong>Ruta completa:</strong> 0. Directorio de Consultores → 1.
                Recibir de Cotizador u Orden ARL → 2. Presupuesto GPS-FOR-009 → 3.
                Cronograma PDT (GPS-FOR-003 / 011) → 4. Asignar / Reasignar → 5.
                Ejecutar y Aprobar → 6. Actas (GPS-FOR-001 / 004) e Informes
                (GPS-FOR-005) → 7. Finanzas y Cierre
              </p>
            </div>
            <button
              type="button"
              aria-label="Cerrar guía rápida"
              onClick={() => setTutorialOpen(false)}
            >
              ×
            </button>
          </header>
          <ol className="technical-tutorial-steps">
            <li>
              <strong>Paso 0 · Activar Consultores y Tarifas:</strong> entra a{" "}
              <em>Consultores</em> y verifica que cada profesional esté activo
              con su rol (<code>Consultor</code> o <code>Director</code>) y su
              tarifa/hora pactada (topes referencia <code>GPS-FOR-009</code>:
              Básico $22.315/h · Intermedio $28.184/h · Avanzado $32.017/h ·
              Especialista $38.412/h).
              <div style={{ marginTop: 6 }}>
                <button
                  type="button"
                  onClick={() => {
                    setView("directory");
                  }}
                >
                  Ir a Consultores →
                </button>
              </div>
            </li>
            <li>
              <strong>Paso 1 · Crear o Recibir el Proyecto:</strong> en{" "}
              <em>Operación y proyectos</em>, si viene del{" "}
              <strong>Cotizador</strong> pulsa{" "}
              <code>Recibir en operación →</code> en la bandeja superior{" "}
              <em>Propuestas aprobadas</em>; si viene de ARL o servicio directo,
              pulsa <code>+ Nuevo proyecto o servicio</code> y luego haz clic en
              la tarjeta del proyecto para abrir su menú lateral (<code>01</code>{" "}
              a <code>09</code>).
              <div style={{ marginTop: 6 }}>
                <button
                  type="button"
                  onClick={() => {
                    setView("operation");
                  }}
                >
                  Ir a Operación y proyectos →
                </button>
              </div>
            </li>
            <li>
              <strong>
                Paso 2 · Orden (01) y Presupuesto Mensual GPS-FOR-009 (02):
              </strong>{" "}
              en <code>01 · Órdenes ARL</code> registra la orden con sus horas
              autorizadas y tope/hora. Luego en{" "}
              <code>02 · Presupuesto mensual</code> coloca el Valor Antes de IVA
              y meses, y pulsa{" "}
              <code>
                Generar / actualizar los meses del proyecto (GPS-FOR-009)
              </code>
              . Si hay viajes, calcula y aplica viáticos en{" "}
              <code>Ver Sábanas GPS-FOR-009 → Pestaña 3</code>.
            </li>
            <li>
              <strong>
                Paso 3 · Armar el PDT en 1 clic (03 · GPS-FOR-003 y 011):
              </strong>{" "}
              en <code>03 · PDT</code> diligencia el{" "}
              <code>ÍTEM A: Información Previa</code> (auditorías y
              accidentalidad) y pulsa{" "}
              <code>Cargar 28 ítems completos Excel GPS-FOR-003 (187h)</code>{" "}
              para SGSST o{" "}
              <code>Cargar 5 acciones exactas Excel GPS-FOR-011 (20h)</code> para
              diagnóstico por proceso. Puedes pulsar <code>Editar en línea</code>{" "}
              en cualquier actividad.
            </li>
            <li>
              <strong>
                Paso 4 · Asignar o Reasignar Consultores (03 · PDT o 04 ·
                Asignaciones):
              </strong>{" "}
              asigna al profesional con sus horas y tarifa directamente en la
              tarjeta del PDT o en la barra rápida de{" "}
              <code>04 · Asignaciones</code>. Si necesitas cambiar de consultor a
              mitad del proyecto, selecciónalo y guarda: SIGGY conserva las horas
              ya aprobadas al anterior y asigna el saldo restante al nuevo.
            </li>
            <li>
              <strong>
                Paso 5 · Registrar Ejecución y Aprobar en 1 clic (05 ·
                Ejecución):
              </strong>{" "}
              el consultor (o coordinación) pulsa{" "}
              <code>+ Registrar ejecución</code> en su asignación. Luego el
              Director entra a <code>05 · Ejecución</code> y pulsa{" "}
              <code>Aprobar horas en 1 clic</code>, actualizando al instante las
              horas <code>EJE / PENDIENTES</code> y el{" "}
              <code>Devengado / Recurso sin usar</code>.
            </li>
            <li>
              <strong>
                Paso 6 · Actas (GPS-FOR-001), Reportes Semanales (GPS-FOR-004) e
                Informes (GPS-FOR-005):
              </strong>{" "}
              desde cada ejecución o en <code>06 · Documentos y actas</code>{" "}
              pulsa <code>+ Acta GPS-FOR-001</code> o{" "}
              <code>+ Reporte Semanal GPS-FOR-004</code> y descárgalos con{" "}
              <code>Exportar formato oficial</code>. Al cierre del corte, crea y
              exporta el informe gerencial en <code>08 · Informes</code> (
              <code>GPS-FOR-005</code>).
            </li>
            <li>
              <strong>
                Paso 7 · Matriz Consultor × Mes, Pagos y Cierre (09 · Finanzas):
              </strong>{" "}
              revisa en{" "}
              <code>
                02 · Presupuesto → Ver Sábanas GPS-FOR-009 → 1. Matriz Consultor
                × Mes
              </code>{" "}
              el gasto por profesional y el <code>RECURSO SIN USAR</code>,
              registra pagos y facturación en <code>09 · Finanzas</code> y
              controla hallazgos transversales en{" "}
              <em>Observaciones y alertas</em>.
              <div style={{ marginTop: 6, display: "flex", gap: 6, flexWrap: "wrap" }}>
                <button
                  type="button"
                  onClick={() => {
                    setView("observations");
                  }}
                >
                  Ver Observaciones →
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setView("operation");
                  }}
                >
                  Diligenciar proyecto →
                </button>
              </div>
            </li>
          </ol>
          <footer className="technical-tutorial-actions">
            <button type="button" onClick={() => setTutorialOpen(false)}>
              Ocultar guía por ahora
            </button>
            <button
              type="button"
              className="technical-tutorial-dismiss"
              onClick={handleDismissForever}
            >
              No abrir automáticamente al iniciar
            </button>
          </footer>
        </section>
      )}
      {view === "operation" ? (
        <TechnicalWorkspace
          focusWorkspace={focusWorkspace}
          identity={identity}
          quotes={quotes}
          facilitators={facilitators}
          onOpenCalendar={onOpenCalendar}
        />
      ) : view === "directory" ? (
        <TechnicalDirectory identity={identity} />

      ) : (
        <TechnicalObservations
          focusId={focusWorkspace?.observationId}
          identity={identity}
        />
      )}
    </div>
  );
}
