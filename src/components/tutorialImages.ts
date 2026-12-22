import top from "../../docs/screenshots/guia-navegacion.png";
import chat from "../../docs/screenshots/guia-asistente.png";
import calendar from "../../docs/screenshots/guia-agenda.png";
import projects from "../../docs/screenshots/guia-tecnica.png";
import sheet from "../../docs/screenshots/guia-hoja.png";
import editor from "../../docs/screenshots/guia-editor.png";
import batches from "../../docs/screenshots/guia-lotes.png";
import knowledge from "../../docs/screenshots/guia-gobernanza.png";
import logistics from "../../docs/screenshots/guia-logistica.png";

interface TutorialImage { src:string; alt:string; caption:string }
const navigation = {src:top,alt:"Barra superior con el buscador, los módulos, Sincronización y Mi cuenta",caption:"Vista de Dirección. Los accesos dependen del perfil."};
const agenda = {src:calendar,alt:"Página de Línea A con Agenda y programación y Banco de experiencias",caption:"Accesos de la agenda en la web para Dirección."};
const technical = {src:projects,alt:"Accesos a Operación y proyectos, Observaciones y alertas y Consultores",caption:"Bandeja de gestión de Línea B con el perfil de Dirección."};
const workbook = {src:sheet,alt:"Resumen del proyecto, barra de herramientas y cuadros de la hoja técnica",caption:"Proyecto ficticio del simulador de Línea B."};
const tools = {src:editor,alt:"Herramientas de Diseño del documento, desde añadir texto hasta Revisar y exportar",caption:"Barra de diseño de la propuesta."};

export const TUTORIAL_IMAGES: Record<string,TutorialImage[]> = {
  inicio:[navigation], mapa:[navigation],
  asistente:[{src:chat,alt:"Panel del asistente con recomendaciones, tarjetas y contador de consultas",caption:"Ejemplo con datos de prueba y perfil de Dirección."}],
  "flutter-calendario":[agenda], agenda:[agenda], "catalogo-ludico":[agenda],
  cotizar:[tools], editor:[tools],
  lotes:[{src:batches,alt:"Carga de solicitudes por lote desde un archivo o texto",caption:"El formato de las filas aparece sobre la zona de carga."}],
  "entrada-tecnica":[technical], seguimiento:[technical], hoja:[workbook], modulos:[workbook],
  logistica:[{src:logistics,alt:"Preparación de cotizaciones y accesos a despachos y bodega",caption:"Vista de referencia de Logística sin conexión a datos de producción."}],
  gobernanza:[{src:knowledge,alt:"Centro de conocimiento con accesos a logística, inventario y gobernanza",caption:"Selecciona Gobernanza RAG y Memoria IA para revisar las fuentes."}],
  "prueba-integral":[workbook],
};
