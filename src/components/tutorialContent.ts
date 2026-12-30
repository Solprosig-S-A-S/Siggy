import { assistantHelp } from "../services/assistantHelp";
import { availableAreas } from "../services/workAreas";
import { localDay } from "../services/workCenter";
import type { AppRole } from "../../supabase/functions/_shared/accessControl";
import { ASSISTANT_LIMIT } from "../../supabase/functions/_shared/assistantLimit";

export interface TutorialChapter {
  id: string;
  title: string;
  module?: string;
  audience: string;
  introduction: string;
  steps: Array<[string, string]>;
  cards?: {title:string;answer:string}[];
  verification: string;
  help: string;
}

const baseChapters: TutorialChapter[] = [
  {
    id: "inicio", title: "Primer ingreso y navegación", audience: "Todos los perfiles",
    introduction: "SIGGY conecta la solicitud del cliente, la propuesta, la planificación, la ejecución, los soportes y el seguimiento económico. Empieza confirmando la cuenta con la que vas a trabajar.",
    steps: [
      ["Confirma tu acceso", "Inicia sesión con el correo invitado por Dirección. Si recibiste una invitación o recuperación, abre su enlace y completa la contraseña. Si necesitas acceso, usa Solicitar acceso a Dirección e indica tu nombre, correo, perfil solicitado y motivo."],
      ["Edita tu perfil", "Abre Mi cuenta y elige Mi perfil. Puedes añadir una foto, cambiar el nombre visible, completar el teléfono y el municipio o registrar tu cumpleaños y un contacto de emergencia. Pulsa Guardar cambios."],
      ["Actualiza tu acceso", "En Mi cuenta abre Correo y seguridad. Para cambiar el correo, confirma los enlaces de ambas bandejas. Para cambiar la contraseña, introduce la actual y repite la nueva. También puedes cerrar tus sesiones en otros dispositivos."],
      ["Comprueba tu perfil", "Abre Mi cuenta en la barra superior. Revisa el correo y el perfil operativo. Un facilitador debe tener su ficha vinculada. Dirección administra perfiles y fichas en Usuarios y accesos."],
      ["Abre el módulo", "Usa la barra superior o el menú de navegación en el teléfono. Los módulos disponibles corresponden a tu perfil. En Mapa de procesos puedes abrir los procesos y sus pantallas relacionadas."],
      ["Consulta tu trabajo", "Abre Mi centro para buscar registros o pulsa la burbuja de chat para ver recomendaciones y tarjetas de ayuda. Usa Ctrl + K para buscar en SIGGY."],
      ["Regresa al tutorial", "Abre Mi cuenta, entra en Accesos y pulsa Abrir tutorial. Busca una palabra, como presupuesto, acta o cobro, y selecciona un capítulo del índice. Desactiva Mostrar guías de mi perfil para consultar el recorrido de las otras áreas."],
      ["Lee las confirmaciones", "Después de guardar, revisa el mensaje y el estado del registro. El asterisco rojo identifica campos obligatorios. Algunos se vuelven obligatorios al elegir un tipo de operación, por ejemplo la asignación de un pago a consultor."],
    ],
    verification: "Tu correo y perfil son los esperados y puedes abrir el módulo de tu trabajo.",
    help: "Si una pantalla aparece restringida, pide a Dirección revisar el perfil de tu cuenta. Para cerrar tu sesión usa Mi cuenta o el menú móvil.",
  },
  {
    id:"panel-operativo",title:"Panel operativo, órdenes y documentos",audience:"Dirección, Operaciones y coordinación de las líneas",module:"COTIZADOR_TRI_PANEL",
    introduction:"Mi centro reúne las órdenes pendientes, la agenda de hoy y las alertas de tu perfil.",
    steps:[
      ["Recibir","Pulsa Recibir orden. Selecciona la ARL o registra una orden directa. Revisa los datos extraídos y el destino. Si falta el número, SIGGY genera una referencia provisional."],
      ["Configurar","En Gestionar ARL y formatos indica los documentos por defecto. Si el original trae otros requisitos, revisa ambas listas y añade los que falten. En Mi cuenta → Mis listas puedes guardar sugerencias personales o compartirlas si tu perfil lo permite."],
      ["Supervisar","Otra persona autorizada abre Por supervisar, comprueba el PDF si está disponible, revisa los documentos y confirma la línea. El historial muestra los cambios registrados desde su activación."],
      ["Asignar","En Por planificar abre la orden de tu línea y crea sus actividades. Reparte las horas por persona y revisa cada fecha antes de confirmar."],
      ["Revisar","En Agenda de hoy verifica el equipo. El facilitador consulta Mi visita en Calendario. Usa Alertas para revisar pendientes de soportes y Cobros abiertos si tienes acceso financiero."]
    ],verification:"Comprueba que la orden esté en su línea y que la actividad muestre la fecha y las personas correctas.",
    help:"Si un PDF quedó pendiente, quien recibió la orden puede volver a adjuntarlo desde la ficha antes de aprobar.",
  },
  {
    id: "flutter-calendario", title: "Agenda compartida y calendario móvil", audience: "Todos los perfiles, coordinación y equipo de campo",
    introduction: "SIGGY funciona junto con la app Flutter de calendario de SOLPROSIG. La planificación de la web y el trabajo de campo se relacionan mediante la misma agenda compartida. Cada persona entra con su cuenta y consulta las actividades que le corresponden.",
    steps: [
      ["Comprueba el entorno y tu cuenta", "El administrador debe mantener SIGGY y la app Flutter actualizados y conectados al mismo entorno de Supabase. Inicia sesión en la app con tu cuenta autorizada. Coordinación revisa que esa cuenta tenga la ficha correcta del facilitador o consultor."],
      ["Prepara el servicio en SIGGY", "El responsable revisa la propuesta y la envía a planificación. Para Línea B crea o recibe el proyecto, completa presupuesto y PDT y asigna actividad, consultor, horas y precio pactado. Los campos detallados de los formatos oficiales se diligencian en el expediente de SIGGY."],
      ["Agenda desde la web o Flutter", "Coordinación puede tomar una solicitud en Por agendar desde SIGGY o la app Flutter. Selecciona fecha, horario, persona y punto del mapa. En una visita técnica, conserva la relación con el proyecto y su actividad. Espera la confirmación del guardado y consulta la agenda actualizada."],
      ["Consulta la visita en el teléfono", "El consultor abre su agenda en Flutter y selecciona la actividad asignada. Comprueba cliente, fecha, horario, dirección, coordenadas, observaciones y responsable. La agenda web usa la hora de Cartagena. Confirma esa hora acordada antes de desplazarte."],
      ["Consulta tu plan de campo", "En Campo y cobros abre las instrucciones de la visita y confirma la lectura de la versión vigente con conexión. Comprueba tu tarea, el tiempo y el transporte previsto. Si la visita cambió, revisa la nueva versión antes de presentar el informe."],
      ["Revisa el trabajo técnico", "Para una asignación de Línea B, consulta Mis proyectos técnicos en el portal web. Revisa alcance, horas y entregables. La ejecución técnica mantiene su propia revisión."],
      ["Registra ejecución y soportes", "Desde las pantallas de trabajo de Flutter registra lo realizado y presenta los documentos disponibles para tu asignación. Completa en SIGGY los datos del acta, semanal o informe que corresponda. Comprueba la confirmación de subida de cada archivo. Operaciones verifica la seguridad social aplicable antes de compartir una ejecución."],
      ["Continúa la revisión y el cobro", "El director consulta las ejecuciones y soportes del expediente y revisa horas y resultados. Las horas reconocidas y la tarifa pactada respaldan el trabajo cobrable que el consultor consulta en su cuenta. Revisa el período y las unidades incluidas antes de radicar."],
      ["Comprueba cambios entre dispositivos", "Después de una reprogramación, actualiza la agenda de SIGGY y Flutter y compara fecha, lugar y persona. Si otro dispositivo modificó el registro, recupera la versión vigente y concilia el borrador antes de guardar de nuevo. Conserva los cambios pendientes si se pierde la conexión."],
    ],
    verification: "La misma visita aparece en SIGGY y en la app Flutter con el responsable, horario, ubicación y proyecto esperados. Las ejecuciones y archivos confirmados se pueden consultar por el director con su cuenta.",
    help: "Si una visita aparece solo en un dispositivo, comprueba conexión, fecha y filtros, cuenta autenticada, ficha asignada y entorno compartido. Pide al administrador revisar las versiones publicadas de ambas aplicaciones y la configuración del servidor. Los avisos se consultan dentro de la aplicación.",
  },
  {
    id: "guardado", title: "Guardado, conexión y recuperación", audience: "Todos los perfiles",
    introduction: "Un borrador conservado en el navegador y un registro confirmado en el servidor tienen estados diferentes. Comprueba el estado antes de pedir a otra persona que continúe.",
    steps: [
      ["Identifica dónde guardaste", "Lee los avisos de borrador local, pendiente de sincronización o registro compartido. En Línea B, Trabajar en este navegador permite preparar el expediente localmente. Usa ese modo cuando el responsable de pruebas lo indique."],
      ["Conserva los archivos", "Adjunta los soportes desde el formulario correspondiente y espera la confirmación de carga. Un enlace de archivo local solo está disponible en ese navegador hasta sincronizarse."],
      ["Consulta Historial de hoy", "Cuando retires un soporte o canceles un borrador recuperable, abre el historial del área correspondiente con la misma cuenta, perfil y navegador. Revisa la copia antes de recuperarla. El historial del día se vacía a medianoche en Cartagena."],
      ["Recupera una edición", "Si al abrir un formulario aparece un borrador recuperable, revisa su contenido y elige recuperarlo o comenzar con el registro actual. Comprueba proyecto, actividad y versión antes de enviarlo."],
      ["Sincroniza", "Abre Sincronización para ver el estado y las acciones disponibles para tu cuenta. Los demás perfiles deben comunicar los pendientes a su responsable cuando necesiten ayuda. El expediente técnico dispone además de sus acciones de sincronización."],
      ["Resuelve un conflicto", "Cuando otro dispositivo cambió el expediente, actualiza y abre la comparación. Lee Antes de editar, Versión compartida y Tu propuesta. Selecciona los cambios que corresponde conservar. Después de preparar la conciliación, sincroniza y vuelve a comprobar el expediente."],
      ["Verifica con el destinatario", "Para un trabajo compartido, pide al siguiente responsable que abra el proyecto con su propia cuenta. Debe ver la asignación o versión confirmada. Guarda el mensaje de error si la operación sigue pendiente."],
    ],
    verification: "El registro compartido muestra la versión esperada y los adjuntos abren desde la cuenta autorizada que los necesita.",
    help: "Si falla una operación, conserva el formulario y lee el error antes de repetirla. En un envío de correo con confirmación incierta, revisa su constancia y el proveedor con el administrador.",
  },
  {
    id: "mapa", title: "Mapa de procesos e indicadores", module: "MAPA_PROCESOS", audience: "Dirección, Operaciones y responsables de línea",
    introduction: "El mapa sitúa las entradas del cliente, la gestión comercial, la prestación del servicio y los procesos de apoyo. Sus tarjetas permiten abrir el área relacionada.",
    steps: [
      ["Selecciona un proceso", "Abre Mapa de procesos y pulsa el proceso que deseas revisar. Lee su explicación y utiliza el acceso al módulo disponible para tu perfil."],
      ["Consulta los indicadores", "Revisa cotizaciones, líneas, canales, actividades agendadas, facilitadores y demás cifras de los registros disponibles. Confirma que los datos compartidos estén actualizados antes de tomar una decisión."],
      ["Da seguimiento a objetivos", "Dirección y Operaciones pueden registrar el texto del objetivo y su meta y marcar su seguimiento. Estos objetivos se conservan en el navegador de la cuenta. Comunica al equipo las decisiones que necesiten continuidad compartida."],
      ["Continúa el recorrido", "Abre Cotizador para preparar una solicitud, agenda para programar o Línea B para gestionar un proyecto técnico. Conserva el consecutivo o nombre del expediente que vas a operar."],
    ],
    verification: "El proceso elegido te lleva al módulo correspondiente y los indicadores se interpretan con los registros disponibles.",
    help: "Si una cifra parece incompleta, actualiza la información compartida y revisa filtros, estado y permisos de tu cuenta.",
  },
  {
    id: "catalogo-ludico", title: "Banco de experiencias de Línea A", module: "LUDICA_ESTUDIO_PEDAGOGICO", audience: "Responsable de Línea A y perfiles de consulta autorizados",
    introduction: "El banco reúne servicios y dinámicas con sus objetivos y metodología. El responsable de línea conserva el contenido que se utilizará al preparar una propuesta.",
    steps: [
      ["Reparte el trabajo en Lúdica", "En Planificación y gastos abre Repartir en una partida de personal pendiente. Añade a cada facilitador y ajusta su tarea, minutos y tarifa. Verifica el saldo y pulsa Aplicar al plan. Si el traslado es compartido, puedes repartirlo entre el equipo. Guarda el plan antes de pasar a la agenda."],
      ["Planifica la actividad", "En Planificación y gastos selecciona la cotización aceptada de Lúdica. Elige un facilitador por plaza, ajusta la tarea, los minutos y la tarifa. Registra quién asume cada traslado y el hospedaje. Pulsa Guardar equipo y plan y abre la agenda para confirmar el horario y el equipo habilitado."],
      ["Encuentra la experiencia", "Abre Línea A · Lúdica y consulta el banco de experiencias. Busca por el tema o servicio que requiere el cliente y revisa su ficha."],
      ["Comprueba las condiciones", "Lee objetivo, descripción metodológica, duración, aforo, espacio, materiales y requisitos. Valora si corresponde a las condiciones de la solicitud."],
      ["Reutiliza una propuesta", "En Crea una dinámica elige una propuesta aprobada o empieza desde cero. Revisa los textos y elimina datos privados antes de compartir la experiencia."],
      ["Organiza las etapas", "Añade pasos con objetivos, materiales y minutos. Puedes cambiar el orden o repartir el tiempo. Guarda y usa Cargar en Cotizador para recuperar el cronograma."],
      ["Registra contenido autorizado", "Con el perfil responsable de Línea A utiliza el formulario para añadir una dinámica. Completa sus datos reales y guarda. Comprueba la confirmación y su disponibilidad en el catálogo."],
      ["Lleva la experiencia al Cotizador", "Selecciona la dinámica para cotizar. Revisa los datos trasladados y completa empresa, municipio, participantes y duración del servicio. Ajusta la propuesta al caso y continúa su revisión comercial."],
    ],
    verification: "La ficha seleccionada corresponde al servicio y el Cotizador permite revisar su metodología con los datos del cliente.",
    help: "La creación del catálogo requiere el permiso de la línea. Si consultas la agenda de Línea B, utiliza los módulos técnicos para planificar su PDT.",
  },
  {
    id: "cotizar", title: "Crear y revisar una cotización", module: "COTIZADOR_TRI_PANEL", audience: "Dirección, Operaciones y responsables de línea",
    introduction: "El Cotizador reúne la configuración del servicio, el contenido metodológico y la revisión de documentos. La propuesta aprobada puede originar la planificación operativa.",
    steps: [
      ["Completa la solicitud", "Elige la línea de servicio y el canal comercial. Selecciona las empresas desde el directorio o crea la que falta. Distingue la empresa cliente que paga y la usuaria que recibe el servicio. Revisa NIT, contacto, municipio, tema, espacio, participantes y duración. Revisa las unidades de horas y minutos."],
      ["Consulta servicios similares", "Indica tema, aforo y duración para ver ejecuciones comparables de tu línea y canal. Puedes excluir casos o desactivar el uso de sus indicadores en las sugerencias. Si tienes acceso financiero, verás una referencia de gasto cuando haya al menos tres planes con pagos completos."],
      ["Elige quién ejecuta", "En el cotizador elige A para una dinámica o B para una auditoría o consultoría. Puedes reutilizar el tema, duración, espacio y aforo de una actividad anterior. Revisa los datos del cliente y los costos de esta versión."],
      ["Prepara el pase", "Guarda el alcance y confirma la matriz. Pulsa Finalizar cotización y registra si fue aprobada. Si participa una ARL, confirma solo cuando ambas partes hayan aprobado. Una negativa conserva la versión sin programarla. Si esperas respuesta, elige Decidir después. La línea ve el total con IVA y utiliza como presupuesto el total sin IVA. La retención comercial queda aparte."],
      ["Programa la actividad", "En Lúdica selecciona la cotización aceptada, guarda el equipo y pulsa Elegir fecha y hora. En Técnica recibe el proyecto y distribuye horas, visitas y responsables en Actividades y cronograma. La agenda muestra cada visita vinculada al mismo proyecto."],
      ["Usa una tarifa vigente", "En Precios del equipo busca la empresa, convenio o proveedor. Revisa la vigencia antes de aplicar un valor. Dirección y Operaciones pueden actualizar el catálogo de cada línea. Los cambios conservan los importes de las cotizaciones anteriores."],
      ["Reutiliza tus precios", "Si tu perfil gestiona el presupuesto, abre Precios guardados y pulsa Guardar precio en Mis precios. Elige el concepto, escribe el valor y marca la tarifa por hora que prefieras para filas nuevas. Cada cuenta tiene su lista por línea. También puedes hacerlo en Planificación y gastos."],
      ["Conecta la idea con el documento", "Puedes conservar tus partidas al elegir una idea. Revisa duración del servicio y tiempo del equipo por separado. En el documento usa la idea para distribuir sus pasos en los minutos disponibles. Evita incluir datos de contacto en indicaciones para la IA. Revisa los recursos antes de confirmar."],
      ["Revisa ubicación, transporte y personal", "Comprueba los puntos de salida y llegada, el regreso si aplica y el importe que pasa al presupuesto. Revisa las cantidades de facilitadores, su tiempo y las tarifas disponibles."],
      ["Selecciona cómo generar", "En las opciones de IA elige una propuesta nueva, un servicio del catálogo o mejorar el documento actual. Describe el objetivo, condiciones y entregables. El modo de parámetros estrictos conserva las condiciones solicitadas. El flexible permite sugerencias que debes revisar."],
      ["Genera y revisa", "Pulsa la acción de generación y espera su resultado. Comprueba título, objetivo general, objetivos específicos, metodología, normativa, requerimientos y fases. Revisa los valores sugeridos de duración, aforo, espacio y línea antes de continuar."],
      ["Edita el documento", "Ajusta el contenido en el editor. Comprueba que las fases sean consecutivas y sumen la duración del servicio. Revisa imágenes, textos y distribución en la vista previa. Las modificaciones deben aparecer en el documento descargado."],
      ["Revisa el costeo con el perfil autorizado", "Dirección y Operaciones comprueban honorarios, insumos, transporte, base, impuestos, margen y total. Confirma las condiciones económicas del caso antes de aprobar. El equipo técnico recibe el alcance y el recurso operativo correspondiente."],
      ["Aprueba y entrega al siguiente proceso", "Guarda la propuesta y verifica su consecutivo y estado. Usa las acciones de aprobación o despacho disponibles en tu perfil. Para una cotización técnica aprobada, continúa desde la bandeja de recepción de Línea B. Para programar un servicio de agenda, abre su solicitud por agendar."],
    ],
    verification: "La propuesta tiene consecutivo, contenido revisado, duración coherente y estado confirmado. El PDF contiene los cambios del editor.",
    help: "Si Gemini devuelve un error, revisa las instrucciones y la conexión. Conserva el documento previo y vuelve a generar cuando el error esté resuelto.",
  },
  {
    id: "lotes", title: "Procesar solicitudes por lote", module: "BATCH_MASIVO_SURA", audience: "Perfiles internos que procesan cotizaciones",
    introduction: "Lotes permite preparar varias solicitudes. Cada fila necesita revisión y debe conservar su relación con una propuesta guardada.",
    steps: [
      ["Prepara las filas", "Abre Lotes Masivos. Importa o pega las solicitudes con sus datos de empresa, NIT, canal o ARL, municipio, servicio, participantes y horas. Revisa el encabezado y el resultado de la importación."],
      ["Corrige los datos", "Comprueba coincidencias de catálogo, zona de transporte y línea de cada fila. Completa los datos señalados antes de procesar. Evita repetir consecutivos de una solicitud ya registrada."],
      ["Procesa y comprueba cada resultado", "Genera el lote y consulta el estado individual de las filas. Si algunas escrituras fallan, conserva los borradores y revisa cuáles quedaron pendientes antes de reintentar."],
      ["Abre una propuesta", "Carga la fila guardada en el Cotizador para revisar metodología, condiciones y documentos. Si se indica que falta el borrador, vuelve al lote y recupera su guardado."],
      ["Entrega la solicitud", "Después de la revisión, usa el flujo de aprobación y planificación correspondiente a la línea. Conserva el consecutivo para relacionar agenda, soportes y cobros."],
    ],
    verification: "Cada fila que se continuará operando tiene una cotización guardada y se puede abrir por su consecutivo.",
    help: "Un resumen de lote puede contener filas pendientes. Comprueba el resultado de cada fila antes de comunicar que el lote completo está listo.",
  },
  {
    id: "agenda", title: "Programar y modificar la agenda", module: "LUDICA_ESTUDIO_PEDAGOGICO", audience: "Coordinación de línea, Operaciones y Dirección",
    introduction: "La agenda de SIGGY funciona junto con la app Flutter de calendario. Ambas consultan las actividades compartidas, con su persona asignada, fecha, horario y ubicación. La agenda web usa la hora de Cartagena.",
    steps: [
      ["Prepara el equipo de Lúdica", "En Presupuesto y equipo elige el consecutivo. Compara el recurso y el tiempo autorizados con el plan. Distribuye las plazas, revisa los desplazamientos y guarda antes de abrir la agenda. El desglose muestra los gastos y las devoluciones recibidas."],
      ["Abre la solicitud", "En Agenda o Línea A abre Por agendar y selecciona la solicitud por consecutivo. Comprueba cliente, servicio y línea. Para una asignación técnica ya existente, ábrela desde el proyecto de Línea B."],
      ["Escoge responsable y horario", "Selecciona una persona activa y habilitada para el servicio. Indica fecha, inicio y fin. Comprueba que las horas coincidan con las autorizadas y revisa los conflictos que indique el sistema."],
      ["Indica ubicación exacta", "Selecciona el punto del mapa y confirma dirección, municipio y coordenadas. Revisa observaciones, contacto y necesidades de materiales antes de guardar."],
      ["Confirma la programación", "Guarda y comprueba el evento en el calendario de SIGGY. El consultor debe verlo en la app Flutter de calendario o en su portal web al consultar el mismo entorno. Para visitas técnicas recurrentes, distribuye las horas de cada mes en el PDT antes de programar las visitas de ese mes."],
      ["Revisa lo publicado", "Operaciones y Dirección confirman el plan de campo de cada persona. Al volver a Presupuesto y equipo pulsa Actualizar para comparar todas las visitas con tu plan."],
      ["Avisa del cobro", "En la visita completada pulsa Aviso de cobro y elige a la persona. Envía ahora o programa la hora de Cartagena. Si cambias el horario o retiras a la persona, revisa los avisos pendientes antes de continuar."],
      ["Reprograma o cancela", "Abre el evento o la asignación de origen y registra la modificación con su motivo. Una asignación con ejecuciones, pagos o reportes presentados conserva sus relaciones históricas y puede requerir cancelar el saldo y crear otra asignación."],
    ],
    verification: "La actividad figura en la fecha colombiana correcta, con el responsable previsto y un mapa que abre la ubicación acordada.",
    help: "Si la agenda técnica rechaza un cambio, abre el proyecto relacionado y comprueba su mes, horas, estado y documentos antes de volver a programar.",
  },
  {
    id: "entrada-tecnica", title: "Línea B · Crear o recibir un proyecto", module: "TECNICA_CONSULTORIA_SST", audience: "Coordinación técnica, Operaciones y Dirección",
    introduction: "Los datos de los formatos oficiales forman parte del expediente. El recorrido empieza identificando la entrada, el cliente, la vigencia y quién dirigirá el proyecto.",
    steps: [
      ["Recibe una cotización aprobada", "En Planeación por cliente abre Recibir cotización de Técnica. Elige la cotización aceptada de Línea B o mixta. Si estás en la bandeja de gestión, revisa las entradas comerciales. Revisa empresa, NIT, contacto, alcance, entregables, horas, ubicación y recurso operativo de origen. Confirma las fechas reales y el director antes de pulsar Recibir y planificar."],
      ["Crea desde una orden o entrada provisional", "Pulsa + Proyecto o servicio directo. En la bandeja usa + Crear proyecto o servicio. Selecciona o crea ahí mismo la empresa usuaria y la empresa cliente. Identifica quién solicita el servicio y quién paga. Indica si se manejará como proyecto o servicio puntual. Completa título, empresa, contacto, alcance, inicio y fin. Una entrada provisional debe identificarse y formalizarse durante el seguimiento."],
      ["Relaciona las órdenes", "En Proyecto → Órdenes de servicio registra referencia, aseguradora o convenio, programa, contacto, observaciones, vigencia, horas, valor autorizado por hora y máximo de pago cuando esté pactado. Una orden puede respaldar varios meses y el proyecto puede tener varias órdenes."],
      ["Identifica los estados", "Registra el estado operativo de SIGGY y, cuando se conozca, el estado de la plataforma ARL. Para cancelar o retirar una orden indica el motivo. El historial conserva sus registros y sus horas aceptadas."],
      ["Asigna dirección y activa", "Confirma la cuenta interna que dirige el proyecto. Revisa el resumen y activa el servicio cuando cumpla sus condiciones. Continúa con Control del proyecto y Plan de trabajo."],
    ],
    verification: "El expediente abre con el cliente, origen, director, vigencia y órdenes correctos. El asistente muestra el siguiente paso pendiente.",
    help: "Si una cotización ya fue recibida, busca su expediente existente. Si una orden no tiene horas definitivas, consérvala como provisional con explicación y revisa su alerta.",
  },
  {
    id: "presupuesto", title: "Línea B · Presupuesto y control 009", module: "TECNICA_CONSULTORIA_SST", audience: "Dirección y Operaciones autorizan, Técnica consulta el recurso operativo",
    introduction: "En la cuadrícula, abre Proyecto → Control 009. Allí se reúne el modelo económico, la oferta y los recursos de cada mes. La disponibilidad mensual limita los compromisos que puedes asumir.",
    steps: [
      ["Diligencia el cálculo", "Con Dirección u Operaciones, registra valor antes de IVA, tratamiento de IVA, retención, utilidad, administración, imprevistos, meses, horas operativas mensuales y horas administrativas. Revisa suvenires o comisiones si corresponden al contrato."],
      ["Comprueba cada resultado", "Lee retención, recurso de intervención, reserva, disponible, recurso por mes y máximo por hora. Usa las condiciones autorizadas del contrato. Las tablas de referencia del original son una ayuda para revisar el cálculo."],
      ["Guarda y distribuye", "Guarda los datos del control y genera los períodos mensuales. Revisa el importe de cada mes, reserva, fijos y estado de autorización. Si el cálculo queda por debajo de compromisos existentes, corrige la distribución o tramita la autorización correspondiente."],
      ["Diligencia la oferta", "En Característica de la Oferta registra descripción, cantidad por mes, evidencia, cantidad total y observaciones. Guarda y vuelve a abrir para comprobar que aparecen los valores del proyecto."],
      ["Registra fijos y viáticos", "En el mes correspondiente registra sus fijos y reserva. Al establecer viáticos como costo fijo comprueba el importe total de esa casilla para incorporar los demás fijos que deban permanecer. Revisa el saldo antes de confirmar."],
      ["Consulta el control", "La matriz por consultor y mes muestra compromisos y recurso libre. Para estimar horas disponibles utiliza el precio que vas a pactar. Exporta el 009 cuando necesites revisar o entregar el control con el perfil autorizado."],
    ],
    verification: "Los períodos autorizados cubren la vigencia y el recurso acordado. La oferta y las cantidades se conservan al reabrir el expediente.",
    help: "Si una asignación supera el presupuesto, revisa horas, tarifa, reserva y fijos del mes. La autorización del presupuesto corresponde a Dirección u Operaciones.",
  },
  {
    id: "pdt", title: "Línea B · Diagnóstico y plan de trabajo 003 y 011", module: "TECNICA_CONSULTORIA_SST", audience: "Coordinación técnica con el cliente y la dirección del proyecto",
    introduction: "El diagnóstico explica qué requiere atención. El PDT convierte esos hallazgos en actividades, horas, responsables y entregables. Las exportaciones 003 y 011 toman estos datos.",
    steps: [
      ["Guarda la información previa", "En Plan de trabajo abre Información previa. Registra revisión, comentario y acción de auditoría interna, auditoría externa y accidentalidad. Completa autor, fecha, resultado esperado y observaciones. Usa Añadir hallazgo para criterios adicionales."],
      ["Crea las actividades", "Añade título, descripción, mes, orden que respalda el trabajo y horas programadas. Completa requisito, hallazgo, acción acordada, procesos participantes, fecha programada, entregable y plazo. Identifica horas operativas, administrativas o documentales y si son facturables."],
      ["Desglosa cuando haga falta", "Registra una actividad general y sus acciones como hijas. Las horas del desglose deben caber en la actividad general. Asigna a los consultores en las acciones que se ejecutarán, para conservar la relación entre alcance y horas."],
      ["Define cómo se aceptará", "Si el reconocimiento depende de una entrega, marca Reconocer horas únicamente con el entregable aprobado. En el alta rápida, escribir un entregable activa esta condición. El director revisará el soporte antes de reconocer horas."],
      ["Edita y verifica el alcance", "Puedes corregir el PDT en línea o mediante el formulario completo. Cambiar el alcance limpia el porcentaje verificado y requiere nueva revisión del director. El trabajo aceptado conserva su mes y orden. Planifica el trabajo adicional en otra actividad."],
      ["Revisa las salidas", "Exporta el Cronograma 003 o la Gestión de actividades 011 en el menú correspondiente. Comprueba responsables, fechas, entregables y horas. Desde el PDT, el director puede preparar la revisión del cliente del 011 cuando el expediente esté compartido."],
    ],
    verification: "Cada acción tiene alcance, horas, mes, orden cuando aplica y un resultado que se puede comprobar. El diagnóstico se conserva al reabrir el panel.",
    help: "Si el sistema indica que el desglose supera el plan o las órdenes, corrige las horas de las actividades de origen antes de asignar consultores.",
  },
  {
    id: "asignar", title: "Línea B · Asignar, pagar por hora y reasignar", module: "TECNICA_CONSULTORIA_SST", audience: "Coordinación técnica, Operaciones y Dirección",
    introduction: "La asignación identifica quién hace cada actividad, sus horas, la tarifa pactada y las condiciones de visita. El precio por hora se escribe en cada asignación.",
    steps: [
      ["Comprueba la ficha", "En el directorio confirma que el consultor esté activo y vinculado a la cuenta correcta. Revisa nivel y tarifa de referencia. Operaciones debe comprobar la habilitación de seguridad social para la ejecución compartida."],
      ["Reparte en grupo", "En Actividades y cronograma abre Repartir horas por actividad y consultor. Selecciona una actividad del PDT y añade al equipo. Revisa la tarea, los minutos, la tarifa y el saldo antes de guardar las asignaciones. El reparto respeta la orden de Técnica."],
      ["Elige actividad y persona", "Desde el PDT o Asignaciones selecciona una actividad activa y un consultor. Indica las horas que le corresponden. Si participan varias personas, divide las horas entre sus asignaciones."],
      ["Escribe el precio", "En Valor hora pactado introduce el valor acordado en COP. Si se propone una tarifa del directorio, revísala y modifícala cuando corresponda. El nivel del consultor y el precio pactado son campos separados."],
      ["Comprueba los límites", "Revisa el máximo de la orden, el máximo operativo autorizado y el saldo del mes. Si aparece un exceso, corrige el valor o las horas, o solicita la autorización del cambio en el origen. Guarda y verifica la asignación confirmada."],
      ["Prepara materiales si hacen falta","En Materiales pulsa Elegir de bodega y escribe la cantidad. También puedes anotar un material libre. Puedes asignar aunque falten unidades. En Bodega selecciona la visita para añadir lo pendiente al carrito. Solo el despacho descuenta existencias."],
      ["Ajusta el mapa de asignaciones", "En Organizar actividades usa − y + para cambiar el tamaño. Ajustar muestra las ramas al ancho disponible. Pulsa el porcentaje para volver al 100 %."],
      ["Programa las visitas", "Para asignar fecha y mapa usa Programar visita con fecha y mapa o el formulario completo. Selecciona el documento requerido y su plazo. Para seguimiento semanal elige Reporte semanal. Revisa cada visita generada cuando uses repetición."],
      ["Reasigna conservando lo realizado", "Abre la asignación y selecciona el nuevo consultor. Si ya tiene ejecuciones, pagos o visitas documentadas, conserva el registro anterior y crea la continuación. Comprueba cuánto trabajo aceptado se retiene y cuántas horas quedan disponibles."],
    ],
    verification: "La persona correcta ve su asignación. Las horas totales caben en el PDT y los pagos anteriores siguen asociados a su responsable original.",
    help: "Una tarifa del trabajo aceptado conserva su acuerdo. Registra las condiciones nuevas en una asignación nueva para el trabajo pendiente.",
  },
  {
    id: "ejecutar", title: "Línea B · Ejecución y revisión de horas", module: "TECNICA_CONSULTORIA_SST", audience: "Consultor que ejecuta y director que verifica",
    introduction: "Horas planificadas, horas reales, horas reconocidas y porcentaje de avance describen aspectos distintos del trabajo. Diligencia cada dato en su momento.",
    steps: [
      ["Abre la asignación", "Selecciona la actividad que realizaste. Confirma proyecto, consultor y fecha programada antes de crear una ejecución."],
      ["Registra lo ocurrido", "Indica fecha real, horas reales, resultados y avance reportado cuando lo conozcas. Selecciona ejecución completa, parcial o cancelada. Explica las diferencias frente a la fecha o las horas previstas."],
      ["Documenta una cancelación", "Si no hubo trabajo, registra cero horas y el motivo. Si hubo trabajo parcial, registra el resultado parcial con sus horas reales. Conserva la comunicación y los soportes relacionados."],
      ["Presenta los soportes", "Completa el acta o reporte semanal de la visita y adjunta evidencias. Si la actividad requiere entrega aprobada, presenta su entregable vinculado a la ejecución o asignación."],
      ["Compara el presupuesto", "En Presupuesto y cobros abre Gastos y reembolsos de esta cotización. Allí ves el total del proyecto, incluidos los honorarios comprometidos y las reservas de meses aprobados. En el 009 revisa cada mes."],
      ["Revisa como director", "Abre la ejecución pendiente, comprueba resultado y soportes y registra una nota. Introduce explícitamente las horas reconocidas. Puedes devolver para corrección o aprobar. La suma reconocida debe caber en las horas asignadas."],
      ["Programa el aviso de cobro", "En Actividades y cronograma abre Aviso de cobro junto a la ejecución aprobada. Una corrección en las horas reconocidas retira el aviso pendiente de esa ejecución. Cuando corresponda, programa uno nuevo."],
      ["Verifica el avance técnico", "En la actividad revisa el cumplimiento del entregable y registra el porcentaje verificado. Este porcentaje se comprueba por el resultado del trabajo. Una aceptación de horas ya registrada conserva su revisión."],
    ],
    verification: "La ejecución muestra autor, fecha, resultado, revisión y horas reconocidas. El avance del director refleja el alcance comprobado.",
    help: "Si no puedes compartir la ejecución, pide a Operaciones que verifique el soporte de seguridad social del período de la visita. Conserva el reporte pendiente mientras se resuelve.",
  },
  {
    id: "actas", title: "Línea B · Acta de servicios 001", module: "TECNICA_CONSULTORIA_SST", audience: "Consultor y director del proyecto",
    introduction: "El acta se diligencia dentro del proyecto y se relaciona con el trabajo de la visita. Se puede preparar desde la asignación, desde la ejecución o desde Servicios y seguimiento.",
    steps: [
      ["Relaciona la visita", "Crea un Acta de Servicios 001. Elige asignación, actividad y ejecución cuando exista. Comprueba nombre del acta, período y plazo. Revisa los datos recuperados del contacto y de la ejecución."],
      ["Diligencia la reunión", "Completa modalidad, lugar, fecha, hora, duración, responsable de empresa, cargo, correo, teléfono, objetivos y temas. Añade asistentes con sus cargos."],
      ["Describe los servicios", "Añade filas con actividad del PDT, trabajo desarrollado, estado, criticidad, responsable, quién atendió y observaciones. Vincula solo las actividades que realmente se trabajaron."],
      ["Registra acuerdos y documentación", "Añade compromisos del cliente y de SOLPROSIG, responsable y fecha. Registra horas documentales acordadas, documentos a entregar, medio y plazo. Completa la próxima reunión y los riesgos con sus acciones."],
      ["Guarda y presenta", "Guarda como borrador durante el diligenciamiento. Adjunta los soportes y presenta al director cuando esté completo. Comprueba que el archivo generado se abra y que el contenido corresponda a esta visita."],
      ["Aprueba y da seguimiento", "El director aprueba o devuelve con nota. Desde los compromisos o riesgos aprobados puede abrir un seguimiento con responsable y fecha. Para corregir un acta aprobada crea una versión nueva relacionada con la anterior."],
    ],
    verification: "El acta y sus adjuntos contienen la visita correcta. Los compromisos que necesitan seguimiento aparecen en el proyecto.",
    help: "Si cambias la asignación antes de guardar, comprueba las filas del servicio y los datos de ejecución recuperados. Revisa también las evidencias que adjuntaste.",
  },
  {
    id: "semanal", title: "Línea B · Reporte semanal 004", module: "TECNICA_CONSULTORIA_SST", audience: "Consultores de acompañamiento y director del proyecto",
    introduction: "El reporte semanal se puede completar progresivamente. Puede cubrir varias visitas del mismo consultor y semana cuando sus asignaciones requieren reporte semanal.",
    steps: [
      ["Define la cobertura", "Crea un Reporte Semanal 004 y selecciona la asignación principal. Marca las visitas incluidas en la sección correspondiente. Comprueba que pertenecen a la misma persona y semana."],
      ["Completa la cabecera", "Registra semana, mes y año, horas programadas, cumplimiento del plan, objetivo del acompañamiento y contacto del cliente."],
      ["Añade el trabajo de cada día", "En las filas de trabajo indica fecha, actividad del PDT, horas presenciales, horas virtuales, resultados, actividades pendientes y evidencia o documento entregado. Consulta los totales de horas de la tabla."],
      ["Registra compromisos y atrasos", "Añade compromiso, responsable, fecha, estado y comentarios de seguimiento. Para actividades atrasadas registra actividad, causa, criticidad, acción y plazo. Completa los puntos de preocupación de la semana."],
      ["Conserva el avance", "Guarda el borrador durante la semana. Adjunta fotografías y documentos reales del trabajo. Reabre el mismo reporte para completar los días pendientes."],
      ["Presenta el cierre semanal", "Al finalizar la semana revisa todas las visitas cubiertas, presenta al director y atiende sus observaciones. Una vez presentado, sus visitas conservan horario y responsable para proteger la relación documental."],
    ],
    verification: "El reporte aprobado cubre las visitas seleccionadas y esas visitas dejan de aparecer como entregas documentales pendientes.",
    help: "Si una visita sigue pendiente, comprueba que exija reporte semanal, esté incluida en la cobertura y que el documento esté presentado o aprobado con archivos disponibles.",
  },
  {
    id: "seguimiento", title: "Línea B · Riesgos, compromisos y observaciones", module: "TECNICA_CONSULTORIA_SST", audience: "Equipo técnico, coordinación y director",
    introduction: "El seguimiento registra quién debe actuar, qué debe hacer y para cuándo. También puedes registrar una observación importante que aún carece de proyecto.",
    steps: [
      ["Define el contexto", "En el proyecto abre Seguimiento. Si el asunto es independiente, usa Observaciones de Línea B. Selecciona compromiso, riesgo u observación y describe el asunto."],
      ["Asigna responsabilidad", "Indica la persona responsable y si corresponde a SOLPROSIG, al cliente o a un tercero. Relaciona la actividad cuando aplique y señala la criticidad y el vencimiento."],
      ["Indica cómo actuar", "Describe la acción preventiva o inmediata. Para un punto extraído de un acta aprobada usa Abrir seguimiento en su fila y conserva el vínculo con el documento de origen."],
      ["Atiende las alertas", "Consulta el resumen del proyecto y la bandeja de avisos. Los puntos de alta criticidad y los vencidos requieren revisión. Actualiza el estado a en curso cuando comience su atención."],
      ["Cierra con evidencia del resultado", "Coordinación registra el resultado y justificación de cierre. Comprueba que se completó el compromiso antes de marcarlo cerrado. Revisa los puntos abiertos antes de liquidar el proyecto."],
    ],
    verification: "El asunto tiene responsable, acción y plazo. El estado y la resolución permiten saber qué ocurrió.",
    help: "Un consultor puede reportar sobre sus actividades asignadas. La coordinación registra el cierre del seguimiento.",
  },
  {
    id: "informes", title: "Línea B · Avance 005 e informe final", module: "TECNICA_CONSULTORIA_SST", audience: "Consultores aportan y director consolida",
    introduction: "El informe reúne los aportes individuales y los resultados del corte. El sistema propone seguimiento bimestral con una persona y mensual con varias, según las asignaciones del período.",
    steps: [
      ["Abre el corte", "En Avance del proyecto crea un informe. Revisa inicio, fin y periodicidad propuesta. Confirma que cubre el período correcto. Completa nombre, alcance, resultados y obstáculos."],
      ["Comprueba el equipo", "Revisa los aportantes obtenidos de las asignaciones y ejecuciones del corte. El servidor incorpora a las personas que deben participar. Cada consultor debe presentar su aporte con su propia cuenta."],
      ["Diligencia el análisis", "Completa número y total de seguimientos, avance esperado, resultados con horas presenciales y virtuales, atrasos, problemas, riesgos, recomendaciones, optimización y conclusiones."],
      ["Recibe los aportes", "Cada persona guarda su avance y pulsa la acción para presentarlo. Comprueba cuáles están pendientes. Un corte con aportes presentados conserva sus fechas. Para otro período crea otro informe."],
      ["Finaliza con el director", "El director comprueba resultados, alcance y aportes y finaliza el informe. La aprobación conserva una copia del contenido y las métricas de ese momento. Elige entre una versión para imprimir, una hoja de cálculo o un documento editable."],
      ["Prepara el informe final", "Para la entrega gerencial crea un corte con periodicidad Final. Revisa el alcance completo, resultados y entregas aprobadas del proyecto. Después de la revisión del director puedes compartir el informe con el cliente."],
    ],
    verification: "El informe aprobado contiene todos los aportes y el corte esperado. Su exportación conserva la información revisada aunque después cambie el PDT.",
    help: "Si la aprobación indica que falta alguien, revisa asignaciones nuevas o trabajo registrado dentro del corte y actualiza los aportantes antes de finalizar.",
  },
  {
    id: "cliente", title: "Línea B · Enviar documentos y recibir respuesta", module: "TECNICA_CONSULTORIA_SST", audience: "Director del proyecto y destinatario del cliente",
    introduction: "La revisión externa comparte una versión específica del acta, el informe o la gestión de actividades. El destinatario registra aprobación o rechazo desde un enlace privado.",
    steps: [
      ["Comprueba el expediente", "Confirma que el proyecto está compartido y sincronizado. Selecciona un acta aprobada con sus archivos, un informe aprobado o el botón de revisión del 011 desde el PDT."],
      ["Prepara el enlace", "Pulsa Generar / copiar enlace de revisión. Escribe el correo correcto y los días de acceso. Revisa qué versión se compartirá y crea el enlace privado."],
      ["Elige la condición de respuesta", "Puedes activar aceptación por plazo después de 72 horas desde el primer envío registrado. Comprueba esta condición con el responsable del servicio antes de seleccionarla. El enlace debe disponer al menos de tres días de acceso."],
      ["Comparte y deja constancia", "Copia el enlace para el medio acordado y registra el envío manual en las revisiones del cliente, o usa Enviar enlace por correo cuando el servicio de correo esté configurado. Revisa destinatario, constancia de envío y fecha límite."],
      ["Respuesta del cliente", "El destinatario abre el enlace, revisa contenido y adjuntos y confirma que está autorizado para responder. Puede aprobar o rechazar. El rechazo requiere observaciones para que el equipo pueda actuar."],
      ["Atiende el resultado", "Consulta la revisión y sus avisos. Una respuesta expresa anterior se conserva. Si se habilitó la condición de 72 horas y vence sin respuesta, se identifica la aceptación por plazo. Un enlace que caduca sin esa condición requiere gestionar una respuesta o revocación motivada."],
    ],
    verification: "La revisión muestra versión, destinatario, constancia de envío y decisión o plazo pendiente. El cliente puede consultar los archivos autorizados.",
    help: "Si el enlace caducó, el responsable puede preparar uno nuevo. Si hay un cambio documental, emite y revisa una versión nueva antes de compartirla.",
  },
  {
    id: "finanzas", title: "Línea B · Facturas, pagos y liquidación", module: "TECNICA_CONSULTORIA_SST", audience: "Dirección y Operaciones con revisión del director",
    introduction: "Finanzas compara recursos, compromisos, horas reconocidas, pagos, gastos, facturación y saldo del proyecto. Cada movimiento necesita referencia y soporte o explicación.",
    steps: [
      ["Registra cada concepto", "Selecciona gasto, pago a consultor, factura al cliente o recurso adicional. Completa referencia, fecha, mes de imputación, importe, estado y observaciones. Relaciona la orden cuando corresponda."],
      ["Vincula el pago", "Para un pago a consultor selecciona su asignación. Revisa persona, tarifa y horas reconocidas. Los pagos históricos sin vínculo se muestran como pendientes de conciliación. Un excedente pagado a una persona conserva la deuda que exista con otra."],
      ["Completa las bases netas", "Para gastos y facturas indica el importe sin impuestos si vas a consultar el resultado operativo. Revisa que la base sea coherente con el total. El resultado utiliza facturas netas, gastos netos y honorarios por horas reconocidas."],
      ["Revisa cada mes", "Consulta recurso autorizado, adicionales recibidos, gastos y pagos, saldo del mes, acumulado y facturas cobradas. Comprueba también el devengado y pendiente por consultor. Exporta el control 009 o el CSV de cumplimiento cuando lo necesites."],
      ["Resuelve los pendientes", "Antes del cierre revisa provisionales, ejecuciones, documentos, aportes, movimientos, compromisos y tarifas. Formaliza o justifica lo pendiente y atiende las revisiones del cliente."],
      ["Liquida y cierra", "El director revisa la liquidación y registra una nota de cierre con el resultado y las decisiones sobre remanentes. Usa Registrar liquidación y cerrar cuando estén resueltos los bloqueos. El expediente cerrado conserva su historial."],
    ],
    verification: "Puedes explicar el saldo con sus registros y cada consultor tiene sus pagos conciliados. El cierre conserva revisión y justificación.",
    help: "Un saldo operativo positivo puede coexistir con honorarios pendientes. Comprueba el devengado, los pagos y el recurso disponible antes de decidir sobre el remanente.",
  },
  {
    id: "portal", title: "Portal del facilitador", module: "FACILITADOR_PORTAL", audience: "Facilitadores y consultores externos",
    introduction: "Consulta tus visitas en el portal web y en la app Flutter. Usa tu cuenta para registrar los soportes y cobros vinculados a tu ficha.",
    steps: [
      ["Revisa tu identidad", "Abre Mi cuenta y confirma tu ficha vinculada. Si aparece que falta la ficha, solicita a Dirección que revise la relación antes de cargar información."],
      ["Carga la planilla", "En el apartado de seguridad social registra período, número de planilla y los datos solicitados. Adjunta el soporte y envíalo a Operaciones. Consulta si sigue pendiente, habilitado o bloqueado."],
      ["Consulta tu agenda", "Abre tu agenda en Flutter o en el portal web. Selecciona la actividad y comprueba fecha, horario acordado, cliente, lugar y observaciones. Usa la navegación del mapa para revisar las coordenadas. Comunica cualquier dificultad antes de la visita."],
      ["Verifica el transporte", "Si el traslado requiere un valor mayor, envía la solicitud con su justificación desde la aplicación de campo. Espera la decisión del responsable y comprueba el importe autorizado antes de radicar."],
      ["Gestiona el cobro", "Abre el apartado de cuentas de cobro disponible. Revisa el período y las actividades cobrables con horas reconocidas. Comprueba el importe y los soportes antes de radicar. Si el transporte registrado en campo ya aparece en viáticos y movilidad, evita sumarlo otra vez. Consulta las observaciones de devolución y el estado de revisión o pago."],
      ["Comprueba lo compartido", "Después de enviar, revisa la confirmación y el estado. Si estás trabajando con pendientes locales, coordina su sincronización. Avisa al responsable si la asignación o documento esperado no aparece."],
    ],
    verification: "Tus cobros corresponden a trabajo reconocido y al período correcto.",
    help: "Si no ves una visita, comprueba la asignación y la ficha con coordinación.",
  },
  {
    id: "operaciones", title: "Operaciones, seguridad social y revisión de cobros", module: "OPERACIONES_PILA_AUDITORIA", audience: "Operaciones y Dirección",
    introduction: "Operaciones comprueba la habilitación del equipo, soportes y cuentas radicadas. La revisión se registra con la cuenta que la realiza.",
    steps: [
      ["Revisa la persona y el período", "Selecciona al facilitador y comprueba el documento de identidad, el número y período de la planilla de seguridad social, la EPS y la ARL. Abre el archivo para verificar los datos."],
      ["Comprueba el análisis", "Cuando haya análisis OCR, compara sus resultados con el archivo y los datos registrados. Si hay diferencias de pago o período, corrige o devuelve para aclaración antes de habilitar."],
      ["Aprueba o bloquea", "Registra la verificación cuando la documentación corresponda. Para bloquear o revocar usa la acción de Operaciones y explica el motivo. Comprueba la confirmación del servidor y el estado resultante."],
      ["Publica el plan de campo", "En Planes de campo y seguimiento por persona selecciona una visita fuera de Línea B. Revisa la tarea, los minutos, la tarifa por hora y el transporte previsto de cada integrante. Pulsa Publicar plan individual. El importe previsto es una referencia."],
      ["Revisa el transporte solicitado", "En Cuentas de cobro → Transporte y otros viáticos, Dirección designa a los encargados de aprobar. Solo un encargado distinto del solicitante puede decidir. Comprueba la visita vigente y el tope autorizado. Si cambió el horario, el punto o el equipo, revisa las autorizaciones de nuevo."],
      ["Revisa evidencias", "Consulta los paquetes o soportes del servicio por consecutivo y responsable. Comprueba que correspondan al trabajo realizado y registra observaciones de corrección cuando haga falta."],
      ["Revisa la cuenta de cobro", "Abre la cuenta radicada, comprueba actividades, período, horas, importes y soportes. Aprueba o devuelve con explicación. Registra el pago con su referencia cuando se haya realizado."],
    ],
    verification: "El estado de habilitación y de cada cuenta refleja la revisión realizada y conserva sus observaciones.",
    help: "Si la operación falla, conserva el mensaje y consulta el registro actual antes de repetirla. Un cambio de estado local puede quedar pendiente de confirmación compartida.",
  },
  {
    id: "logistica", title: "Logística, materiales y equipos", module: "LOGISTICA_TRANSPORTE", audience: "Operaciones y Dirección",
    introduction: "La logística relaciona las necesidades del servicio con transporte, materiales y disponibilidad de equipos.",
    steps: [
      ["Identifica el servicio", "Abre la orden logística por consecutivo. Comprueba cliente, dirección, fecha, responsable y necesidades provenientes de la propuesta."],
      ["Contrasta con bodega", "En el plan logístico vincula cada material con su código y comprueba la unidad. Revisa las reservas y lo ya despachado. Las compras sugeridas solo incluyen faltantes compatibles. Revisa aparte los materiales sin vínculo o cantidad."],
      ["Revisa transporte e insumos", "Selecciona la zona o condición de transporte aplicable. Confirma cantidades de materiales y existencias disponibles. Comprueba precios y costos con la autorización que corresponda."],
      ["Prepara y entrega", "Organiza los materiales de la actividad, registra el despacho y su responsable. Conserva las observaciones necesarias para recepción y devolución."],
      ["Identifica el artículo por QR", "En el inventario, usa Etiqueta QR para descargar el código del artículo. Con Leer foto de QR carga una imagen y comprueba el artículo filtrado antes de registrar el movimiento."],
      ["Registra custodia de equipos", "Comprueba disponibilidad y estado de equipos tecnológicos. Registra quién recibe, cantidad, estado de entrega y devolución. Atiende incidencias y mantenimiento antes de otra asignación."],
      ["Cierra el movimiento", "Confirma devoluciones, estado físico y diferencias de inventario. Relaciona sus soportes y revisa el estado final de la orden."],
    ],
    verification: "El servicio tiene transporte y recursos confirmados. Las entregas y devoluciones identifican responsable y estado.",
    help: "Si hay una diferencia de cantidad o estado, registra la incidencia y revisa el movimiento de origen antes de modificar existencias.",
  },
  {
    id: "usuarios", title: "Invitar usuarios y administrar accesos", module: "USUARIOS_ACCESOS", audience: "Dirección",
    introduction: "Dirección administra las cuentas y el perfil necesario para cada función. La ficha del facilitador identifica a la persona que recibe actividades y presenta soportes.",
    steps: [
      ["Revisa solicitudes", "Abre Usuarios y accesos. Consulta nombre, correo, rol solicitado y motivo. Confirma con el responsable qué perfil necesita la persona."],
      ["Prepara la ficha", "Si será facilitador externo, crea o selecciona su ficha real activa. Comprueba identificación, correo, línea y especialidad. Elige una ficha disponible para vincular con esa cuenta."],
      ["Invita o aprueba", "Completa el rol y los datos requeridos y confirma la invitación o aprobación. La persona debe abrir el correo recibido y completar su acceso."],
      ["Verifica la cuenta", "En el directorio busca por nombre o correo. Comprueba rol, estado y ficha vinculada. Pide a la persona iniciar sesión y consultar su perfil en Mi cuenta."],
      ["Suspende o reactiva", "Usa el control Activo o Suspendido con el usuario correcto. Revisa la confirmación. Para reactivar un facilitador comprueba primero su ficha. La cuenta actual conserva las protecciones que indique el formulario."],
      ["Recupera una invitación interrumpida", "Si una solicitud muestra error o una operación interrumpida, lee la nota y utiliza el reintento disponible. Consulta si la cuenta ya fue creada antes de solicitar otra invitación."],
    ],
    verification: "El usuario tiene el rol solicitado, una ficha correcta cuando aplica y acceso comprobado desde su propia cuenta.",
    help: "Si el envío de invitaciones falla, revisa con el administrador la configuración de Auth, dominio de la aplicación y servicio de correo.",
  },
  {
    id: "gobernanza", title: "Catálogos, conocimiento y mejora de propuestas", module: "DIRECCION_GOBERNANZA_RAG", audience: "Dirección",
    introduction: "El conocimiento de referencia y las correcciones de propuestas apoyan la generación posterior. Cada contenido incorporado necesita revisión del responsable.",
    steps: [
      ["Revisa las fuentes", "En Gobernanza consulta los documentos, elementos del catálogo y cambios registrados. Comprueba vigencia, origen y pertinencia para los servicios de la empresa."],
      ["Actualiza el contenido autorizado", "Completa o corrige los campos del registro correspondiente. Usa descripciones que permitan identificar objetivos, metodología y requisitos del servicio."],
      ["Comprueba su uso", "Abre el Cotizador y selecciona la fuente o servicio cuando corresponda. Genera una propuesta y revisa que las instrucciones y la metodología esperadas aparezcan en el resultado."],
      ["Da seguimiento a las correcciones", "Consulta las modificaciones entre propuesta generada y editada para identificar mejoras recurrentes. Verifica cada documento comercial antes de su aprobación."],
    ],
    verification: "Las referencias están actualizadas y el responsable puede comprobar cómo se utilizan en una propuesta revisada.",
    help: "Si una generación sigue usando condiciones incorrectas, revisa fuente elegida, modo de generación, parámetros e instrucciones antes de cambiar el catálogo.",
  },
  {
    id: "prueba-integral", title: "Recorrido completo para pruebas", audience: "Responsable de pruebas y usuarios de cada perfil",
    introduction: "El responsable de pruebas debe indicar el entorno y las cuentas que se utilizarán. Registra el proyecto o consecutivo y el resultado de cada paso para poder reproducir un error.",
    steps: [
      ["Comprueba los perfiles", "Entra con las cuentas preparadas de Dirección, Operaciones, Técnica y consultor. Revisa módulos disponibles, director del proyecto y ficha del consultor. Confirma la configuración del entorno y qué operaciones externas se van a probar."],
      ["Prueba la ayuda", "Abre el chat con cada perfil y usa una tarjeta de Ayuda rápida. Comprueba que los resultados estén permitidos y que las respuestas automáticas no consuman cupo."],
      ["Prueba la entrada", "Crea o recibe una cotización técnica aprobada. Revisa datos de origen. En otro expediente prueba una entrada por orden ARL y relaciona una segunda orden. Confirma que ambos aparecen por su búsqueda y filtros."],
      ["Prueba la cuadrícula", "Desde Ir a cuadro revisa el resumen, las órdenes y el presupuesto. Crea un módulo de prueba, guarda el cálculo y vuelve a abrirlo. Usa Archivo para descargar el proyecto y confirma los valores."],
      ["Prueba la planificación", "Diligencia el 009, distribuye meses, registra oferta y diagnóstico y crea actividades del PDT. Asigna horas y un precio escrito manualmente. Intenta superar un tope para comprobar el mensaje y corrige el valor antes de guardar."],
      ["Prueba el trabajo de campo", "Desde la app Flutter de calendario y la cuenta del consultor abre la visita creada en SIGGY. Compara horario, ubicación y proyecto. Registra ejecución parcial y comprueba que se pueda revisar en SIGGY. Completa el acta y adjunta evidencia. Devuelve una versión con el director, corrígela y apruébala. Prueba también un semanal con varias visitas."],
      ["Prueba informes y respuesta", "Abre un corte con varias personas, presenta sus aportes desde sus cuentas y aprueba con el director. Descarga el informe en HTML, XLSX y DOCX. Prueba el enlace externo y sus adjuntos con el destinatario preparado para pruebas."],
      ["Prueba conciliación y cierre", "Registra los movimientos de prueba, revisa deudas por persona, saldo mensual y acumulado. Comprueba una reasignación y una cancelación con historial. Resuelve pendientes y cierra con nota del director."],
      ["Registra cada incidencia", "Anota perfil, expediente, paso, valor ingresado, resultado esperado, resultado observado y mensaje mostrado. Para un fallo compartido comprueba también la versión guardada y el estado de conexión."],
    ],
    verification: "Cada área puede completar su parte y el siguiente responsable recibe los datos y archivos correctos. Las incidencias se pueden reproducir con los pasos registrados.",
    help: "Los formatos externos SURA, Colmena, tipos A/B y AT28 se pueden adjuntar y clasificar. La generación propia de esos documentos requiere sus plantillas. La revisión del entorno debe confirmar servidor, correo y dispositivos antes de comprobar esas integraciones.",
  },
];

function assistantGuide(role: AppRole): TutorialChapter {
  const local = role === "facilitador_externo";
  return {
    cards: assistantHelp(availableAreas(role),localDay()),
    id: "asistente", title: "Asistente personal y ayuda rápida", audience: "Todos los perfiles",
    introduction: "Abre la burbuja de chat de la esquina inferior derecha. Las sugerencias usan tu perfil, el área actual y los pendientes que puedes consultar.",
    steps: [
      ["Elige por dónde empezar", "Escribe «¿Qué hago hoy?» o «Mis pendientes». Pulsa una recomendación para revisar los registros en Mi centro. Si ves Vista parcial, comprueba qué fuentes faltan antes de sacar conclusiones."],
      ["Despliega una tarjeta", "En Ayuda rápida pulsa una pregunta. Usa Más respuestas para ver el resto. Cuando aparezca Ver registros, púlsalo para abrir la lista filtrada. Estas tarjetas y las Consultas directas son ilimitadas."],
      ["Ajusta tus recomendaciones", "En Mis preferencias selecciona el área que quieres priorizar. Mi frase resume esa prioridad y el área que más utilizas. Solo esa frase viaja entre dispositivos de la misma cuenta y perfil. Puedes pausar el aprendizaje o borrar los hábitos sin perder tu prioridad."],
      local
        ? ["Consulta sin gastar IA", "Tu perfil usa ayuda automática ilimitada. Prueba «¿Qué tengo mañana?» o «¿Cómo corrijo una cuenta?». Abre el registro para confirmar sus datos."]
        : ["Consulta el cupo de IA", `Tienes ${ASSISTANT_LIMIT} consultas libres con IA al día por cuenta, entre todos tus dispositivos. Mira el contador bajo la pregunta. El cupo se renueva a medianoche en Cartagena. Después del límite siguen disponibles las respuestas automáticas. El cupo del chat es independiente de las herramientas de otros módulos.`],
      ...(local ? [] : [["Protege la información", "Usa una pregunta breve, por ejemplo «¿Qué actividades hay mañana en Mamonal?». Gemini recibe la consulta libre, la fecha, las áreas permitidas y tu frase. Evita datos sensibles. Una consulta reservada cuenta aunque falle el proveedor."] as [string,string]]),
    ],
    verification: "Al abrir una recomendación, los filtros de Mi centro corresponden a tu consulta. Las tarjetas de ayuda funcionan sin consumir IA.",
    help: "Si tu frase cambió en otro dispositivo, abre Mis preferencias y compara las versiones antes de elegir cuál conservar. Si no hay conexión, reintenta cuando se restablezca.",
  };
}

const extraChapters: TutorialChapter[] = [
  {
    id: "centro", title: "Mi centro, pendientes y reglas", audience: "Todos los perfiles",
    introduction: "Mi centro reúne los registros de las áreas que tienes autorizadas. Puedes encontrar una actividad, revisar sus avisos y abrir el módulo de origen.",
    steps: [
      ["Abre Mi centro", "Pulsa Mi centro o usa Ctrl + Mayús + K. En el chat también puedes pulsar Mi centro. Con Ctrl + K abres la búsqueda general de SIGGY."],
      ["Encuentra el registro", "En Registros elige el área y filtra por fecha, estado o texto. Usa Con pendientes para revisar incidencias. Selecciona una fila y comprueba los datos de origen."],
      ["Organiza lo que consultas", "Marca con la estrella los registros que revisas a menudo. Guarda una vista si repites la misma combinación de filtros. En Reglas configura los avisos disponibles para tu perfil."],
      ["Consulta la jornada", "En Mapa del día elige fecha y consulta las visitas. Si falta una ubicación, verifica el punto en la agenda antes de organizar el traslado."],
    ],
    verification: "Puedes volver a Registros, limpiar los filtros y encontrar la actividad correcta.",
    help: "Los favoritos, vistas y reglas se guardan para tu cuenta y perfil en este navegador. Ante una vista parcial, pulsa Actualizar fuentes.",
  },
  {
    id: "transporte", title: "Transporte y costos de personal", module: "COTIZADOR_TRI_PANEL", audience: "Responsables de cotización y revisión económica",
    introduction: "Aprovecha la ubicación, la duración del servicio y las cantidades de la cotización. Los valores pendientes requieren revisión antes de confirmar el presupuesto.",
    steps: [
      ["Marca salida y llegada", "En Ubicación y transporte revisa el destino de la actividad. Busca el punto de salida o márcalo en el mapa. Confirma ambos puntos. Si la llegada ya está agendada, se modifica desde el calendario."],
      ["Comprueba el estimado", "Marca Incluir regreso si corresponde. Revisa el precio de cada tramo y su fuente. En Ajustes comprueba vehículos, días y cargos adicionales. Una estimación de ruta no garantiza el precio del viaje."],
      ["Lleva el transporte al presupuesto", "Pulsa Añadir al presupuesto o Actualizar presupuesto. Si hay varias partidas, elige en Ajustes la que corresponde para evitar duplicados."],
      ["Revisa el personal", "En Presupuesto comprueba el número de facilitadores, el tiempo de cada uno y la tarifa por hora. Revisa los minutos de la actividad. Usa Completar para corregir datos pendientes y pulsa Confirmar costo cuando corresponda."],
      ["Confirma el presupuesto", "Con el perfil autorizado revisa personal, transporte, demás costos directos, margen e impuestos. Si cambias los datos vuelve a revisar el total y pulsa Confirmar presupuesto."],
    ],
    verification: "El estimado está incluido una sola vez y la cantidad de personas, horas y tarifas coincide con el servicio.",
    help: "Si no hay estimado, confirma que los puntos sean distintos. Revisa los avisos del mapa y los datos pendientes de la partida.",
  },
  {
    id: "editor", title: "Editar, importar y exportar propuestas", module: "COTIZADOR_TRI_PANEL", audience: "Personas que preparan propuestas",
    introduction: "En Diseño del documento trabaja sobre la misma cotización. Elige la herramienta según lo que quieras modificar.",
    steps: [
      ["Recorre el documento", "La rueda desplaza las páginas. Al llegar al principio o al final continúa por el cotizador. Ampliar editor deja el fondo fijo. Usa el zoom para revisar el detalle."],
      ["Compón las páginas", "Selecciona un elemento para moverlo o ajustar su tamaño. Haz doble clic para editar texto. Usa + Texto, + Imagen o + Página para agregar contenido. En Páginas y Diseño y tablas ajusta la presentación."],
      ["Prepara el contenido", "Abre Importar para incorporar material. En Creatividad con IA indica el objetivo y revisa las sugerencias. Usa Referencias para comprobar el origen y los permisos de las imágenes."],
      ["Reutiliza fotos", "En Referencias abre Mis fotos. El álbum queda en tu perfil en este navegador. Inserta una copia en la propuesta solo si tienes permiso."],
      ["Revisa y descarga", "Usa Revisión en equipo para consultar comentarios. Abre Revisar y exportar, comprueba el contenido de cada página y descarga el formato necesario. Verifica el resultado antes de enviarlo."],
    ],
    verification: "La propuesta mantiene los datos del servicio y el documento descargado refleja los cambios.",
    help: "Si no puedes modificar un dato calculado, vuelve a la configuración del servicio. Usa Deshacer para revertir la última edición mientras sigues en el editor.",
  },
  {
    id: "hoja", title: "Línea B · Trabajar en la cuadrícula", module: "TECNICA_CONSULTORIA_SST", audience: "Coordinación técnica, Operaciones y Dirección",
    introduction: "En Planeación por cliente selecciona la empresa usuaria y el servicio. La barra reúne las acciones de la hoja en una sola fila en escritorio.",
    steps: [
      ["Revisa el resumen", "Comprueba el recurso, el importe comprometido, la disponibilidad o proyección del mes y las horas. Ver detalle despliega pagos, reserva, saldo y horas libres."],
      ["Ve al cuadro que necesitas", "En Ir a cuadro elige la tabla. En Vista puedes cambiar el espaciado, ajustar a pantalla o mostrar una columna. Usa los botones de zoom para acercar, alejar o restablecer el tamaño."],
      ["Gestiona el proyecto", "Proyecto reúne el resumen, el plan 003 / 011, las órdenes, el control 009 y la facturación y cierre. En Seguimiento encontrarás Equipo y agenda, Ejecución, Actas y soportes, riesgos, informes e historial."],
      ["Personaliza la hoja", "Pulsa Organizar para mover y redimensionar cuadros. Termina con Listo. Usa + Cuadro para añadir una nota o crear un módulo personalizado. La distribución y las notas son personales en este navegador."],
      ["Usa Plantillas", "En la barra de la hoja elige Plantillas. Selecciona una tabla, revisa sus fórmulas y pulsa Añadir al proyecto. También puedes guardar la estructura de módulos confirmados y pedir una tabla al asistente."],
      ["Usa las herramientas", "Herramientas incluye Recorrido guiado, Automatizaciones IA, Análisis y Gantt e Historial de hoy. El recorrido te lleva por los cuadros sin modificar el expediente."],
    ],
    verification: "Al cambiar de cuadro sigues en la misma empresa y servicio. Revisa el mes y la orden antes de editar valores.",
    help: "Usa Vista → Mapa y vistas o Ctrl + Mayús + F para encontrar un cuadro. Si estás en enfoque, sal con Esc.",
  },
  {
    id: "modulos", title: "Línea B · Hojas de cálculo y automatizaciones", module: "TECNICA_CONSULTORIA_SST", audience: "Personas que editan proyectos técnicos",
    introduction: "Añade una tabla propia al proyecto o importa una hoja de cálculo. Conserva el archivo original hasta verificar el resultado.",
    steps: [
      ["Importa una hoja de Excel", "En Archivo → Importar hoja elige el libro y las hojas que necesitas. Revisa encabezados y rangos en Ajustar filas y columnas. Importa como cuadros nuevos y comprueba los datos."],
      ["Crea un módulo", "En + Cuadro → Crear módulo personalizado indica el nombre y la finalidad. Define columnas, tipos y fórmulas. Guarda y comprueba el resultado antes de usarlo como referencia."],
      ["Haz un cálculo", "Selecciona la celda, revisa su nombre y elige las operaciones disponibles. Si arrastras una celda a otra, comprueba el origen, destino y la operación antes de confirmar. Con Calcular con IA revisa siempre la fórmula propuesta."],
      ["Configura avisos", "En Herramientas → Automatizaciones IA define una condición y el resultado esperado. Revisa la vista previa antes de guardar. Las reglas usan los datos guardados del proyecto."],
      ["Descarga o recupera cambios", "En Archivo → Descargar proyecto (.xlsx) revisa los cuadros guardados a los que tienes acceso. Si borraste algo por error, busca el cambio en Herramientas → Historial de hoy antes de que termine el día en Cartagena."],
    ],
    verification: "Al reabrir el proyecto, comprueba que los valores y las fórmulas guardadas coincidan con lo previsto.",
    help: "Si hay un conflicto, compara la versión guardada y tus cambios antes de continuar. El historial del día se conserva en el navegador de tu perfil.",
  },
];

export function tutorialChapters(role: AppRole): TutorialChapter[] {
  const after:Record<string,TutorialChapter[]> = {
    inicio:[assistantGuide(role),extraChapters[0]],
    cotizar:[extraChapters[1],extraChapters[2]],
    "entrada-tecnica":[extraChapters[3],extraChapters[4]],
  };
  const catalog = baseChapters.find(c=>c.id==="catalogo-ludico")!;
  after.lotes = [catalog];
  if(role==="gerencia_general") after.inicio.push({
    id:"diagnostico",title:"Diagnóstico operativo",audience:"Dirección",
    introduction:"En Mi centro abre Gerencia para consultar los avisos de la operación.",
    steps:[
      ["Filtra los avisos","Revisar datos señala posibles inconsistencias. Entregas agrupa soportes pendientes. Gestión reúne tareas como planificar una orden."],
      ["Consulta el registro","Busca por número o nombre. Usa Ver orden o Revisar para comprobar el origen del aviso."],
      ["Actualiza","Después de corregir el registro pulsa Volver a revisar."],
    ],
    verification:"Comprueba la hora de consulta y si hay resultados parciales.",
    help:"Los cambios pendientes de sincronización en el teléfono todavía no aparecen en el servidor."
  });
  return baseChapters.filter(c=>c!==catalog).flatMap(guide=>[guide,...(after[guide.id]??[])]);
}
