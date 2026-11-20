import mapImage from "../../docs/screenshots/01_mapa_procesos.png";
import batchesImage from "../../docs/screenshots/03_lotes_masivos.png";
import calendarImage from "../../docs/screenshots/04a_ludica_agenda.png";
import projectsImage from "../../docs/screenshots/05a_tecnica_operacion.png";
import observationsImage from "../../docs/screenshots/05b_tecnica_observaciones.png";
import logisticsImage from "../../docs/screenshots/07a_logistica_despachos.png";
import knowledgeImage from "../../docs/screenshots/09c_gobernanza_rag_ia.png";

interface TutorialImage {
  src: string;
  alt: string;
  caption: string;
}

const calendar: TutorialImage = {
  src: calendarImage,
  alt: "Agenda de SIGGY con vistas Mes y Semana, búsqueda, filtro de facilitador y solicitudes Por agendar",
  caption: "Agenda en SIGGY. La web y la app Flutter de calendario consultan las actividades compartidas del mismo entorno.",
};
const projects: TutorialImage = {
  src: projectsImage,
  alt: "Línea B de SIGGY con Crear proyecto o servicio, entradas comerciales, búsqueda y filtros de estado",
  caption: "Entrada a los proyectos en SIGGY. Desde el expediente se planifican las actividades y visitas que se consultan en la agenda compartida.",
};
const map: TutorialImage = {
  src: mapImage,
  alt: "Mapa de procesos de SIGGY con la navegación superior y el botón Mi cuenta",
  caption: "Mapa de procesos y barra de navegación. Mi cuenta permite volver al Tutorial durante la operación.",
};

/** Reference screenshots already used in the operating manual. */
export const TUTORIAL_IMAGES: Record<string, TutorialImage[]> = {
  inicio: [map],
  "flutter-calendario": [calendar, projects],
  mapa: [map],
  lotes: [{ src: batchesImage, alt: "Lotes masivos con selector de archivo, área para solicitudes y botón de procesamiento", caption: "Carga del lote. Revisa los datos importados antes de procesar las solicitudes." }],
  agenda: [calendar],
  "entrada-tecnica": [projects],
  seguimiento: [{ src: observationsImage, alt: "Observaciones y alertas de Línea B con Registrar seguimiento, estados y búsqueda", caption: "Seguimiento independiente. Puedes registrar un asunto importante y consultar su estado desde esta sección." }],
  portal: [calendar],
  logistica: [{ src: logisticsImage, alt: "Logística y transporte con pestañas de despachos y bodega y filtros de estado", caption: "Despachos y transporte en SIGGY. Identifica la orden y comprueba su estado antes de preparar la entrega." }],
  gobernanza: [{ src: knowledgeImage, alt: "Centro de conocimiento con referencias para Gemini y Subir documento", caption: "Referencias del centro de conocimiento. Revisa los documentos que apoyan la preparación de propuestas." }],
  "prueba-integral": [projects, calendar],
};
