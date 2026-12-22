import { fold, type Area } from "./workCenter";
import { dayOffset, startFilters, type Filters } from "./workCenterTools";

type Help = { title:string; answer:string; match:RegExp; filters?:Filters };
export function assistantHelp(areas:Area[],today:string) {
  const tomorrow=dayOffset(today,1);
  const cards:Help[]=[
    {
      title:"¿Qué tengo hoy?", match:/^(?:que tengo hoy|agenda(?: de)? hoy|mi agenda(?: de hoy)?|actividades de hoy)$/,
      answer:"Abre la agenda de hoy y selecciona una actividad para ver su horario y ubicación. La fecha corresponde a Cartagena.",
      filters:{...startFilters,area:"visit",from:today,to:today},
    },
    {
      title:"¿Dónde veo mis pendientes?", match:/^(?:mis pendientes|pendientes|que tengo pendiente|donde veo mis pendientes)$/,
      answer:"Abre los registros con pendientes. Selecciona uno para ver el motivo del aviso y entra al módulo de origen para resolverlo.",
      filters:{...startFilters,mode:"issues"},
    },
    {
      title:"¿Cómo corrijo una cuenta?", match:/^(?:como corrijo una cuenta|cuentas (?:devueltas|por corregir))$/,
      answer:"Abre la cuenta devuelta y revisa las observaciones. En Cuentas de cobro, corrige los datos o soportes indicados antes de volver a enviarla.",
      filters:{...startFilters,area:"bill",query:"Corregir cuenta"},
    },
    {
      title:"¿Qué cotizaciones esperan respuesta?", match:/^(?:cotizaciones enviadas|que cotizaciones esperan respuesta|respuestas pendientes)$/,
      answer:"Revisa las propuestas enviadas. En Seguimiento comercial puedes registrar el último contacto y programar cuándo retomarlo.",
      filters:{...startFilters,area:"quote",state:"Enviada"},
    },
    {
      title:"¿Dónde reviso documentos vencidos?", match:/^(?:documentos vencidos|donde reviso documentos vencidos)$/,
      answer:"Elige un proyecto con el aviso Documento vencido. En Técnica, abre Seguimiento y luego Actas y soportes para revisar el entregable.",
      filters:{...startFilters,area:"project",query:"Documento vencido"},
    },
    {
      title:"¿Qué despachos requieren atención?", match:/^(?:despachos pendientes|que despachos requieren atencion)$/,
      answer:"Abre los registros de Bodega con avisos. Revisa el detalle de cada despacho antes de confirmar movimientos en Logística.",
      filters:{...startFilters,area:"order",mode:"issues"},
    },
    {
      title:"¿Qué tengo mañana?", match:/^(?:que tengo manana|agenda(?: de)? manana|actividades de manana)$/,
      answer:"Estas son las actividades de mañana que puedes consultar en la agenda.",
      filters:{...startFilters,area:"visit",from:tomorrow,to:tomorrow},
    },
    {
      title:"¿Cómo personalizo el asistente?", match:/^(?:como personalizo el asistente|mis preferencias|como cambio mi prioridad)$/,
      answer:"Abre Mis preferencias. Selecciona tu prioridad o pausa el aprendizaje. Puedes borrar los hábitos y conservar el área elegida.",
    },
  ];
  return cards.filter(c=>!c.filters || c.filters.area==="all" || areas.includes(c.filters.area));
}

export const helpKey=(text:string)=>fold(text).replace(/[¿?¡!.]/g,"").replace(/\s+/g," ").trim();
