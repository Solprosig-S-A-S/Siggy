# Agenda y propuestas

La [revisión de conexión web–Flutter](web-flutter-connection.md) documenta la bandeja compartida, el RPC transaccional, los conflictos entre dispositivos y la migración adicional pendiente de activación.

## Extensión local para línea técnica

La revisión de la reunión del 10 de noviembre está en [Proceso de la línea técnica](technical-line-process.md), con [55 necesidades trazadas a la reunión](technical-line-traceability.md). La extensión está implementada en código y pendiente de activación remota: conecta proyecto, órdenes ARL, PDT, meses, visitas y entregables mediante identificadores propios. El consecutivo de una cotización se conserva como referencia de origen.

La visita técnica y su evento de `calendar_events` comparten UUID y coordenadas, con `technical_workspace_id`, `technical_activity_id` y `technical_assignment_id`. Proyecto y agenda se guardan en una transacción. Los movimientos directos actualizan la asignación y el historial; un cambio de mes, alcance o consultor se revisa desde el proyecto. Los estados operativos y motivos de cancelación se conservan. No se borran eventos vinculados ni se reprograman visitas en fechas pasadas. Las visitas canceladas mantienen sus horas ya aceptadas para no liberar recursos consumidos.

Flutter ya incluye pantallas nativas para proyectos, visitas, reportes, documentos y revisiones. El contrato de facilitadores, PILA, cobros y custodia está en [Facilitadores y calendario](facilitator-calendar-contract.md). Las ocho migraciones, funciones y límites están en [Implementación técnica](technical-line-implementation.md). Sigue pendiente activar y verificar el entorno compartido con un dispositivo real.

La agenda se abre dentro de Línea A · Lúdica (`/?modulo=ludica`). La vista principal es mensual; el panel derecho muestra el día seleccionado o las solicitudes pendientes. La vista semanal queda disponible en el selector.

El flujo comparte los mismos registros:

1. El banco de experiencias entrega al cotizador la experiencia seleccionada, su duración y su metodología. Se limpian las respuestas de la propuesta anterior.
2. Las ediciones estructuradas se conservan en el historial local. Un borrador pendiente de sincronización tiene prioridad sobre una copia antigua de Supabase.
3. «Guardar en Bandeja Por Agendar» guarda la versión actual de la propuesta y entrega su título, metodología, duración y facilitador a la solicitud. Abre la agenda con esa solicitud seleccionada.
4. «Elegir fecha y hora» precarga la solicitud. La actividad conserva el consecutivo original.
5. Al guardar, la actividad sale de la bandeja. Con Supabase, `schedule_ludica_activity` realiza ambas escrituras en una transacción. Si falla, la solicitud permanece pendiente.
6. «Ver propuesta» abre el borrador asociado. En el cotizador, «Ver actividad en la agenda» vuelve al día programado. El portal del facilitador recibe las actividades asignadas desde la misma agenda.
7. Los lotes crean borradores reales en el historial; ya no se limitan a mostrar una notificación. Cada ejecución usa consecutivos nuevos.

Sin conexión configurada, la persistencia es de este navegador. Los mensajes distinguen este estado de una escritura en Supabase; no se anuncia sincronización en vivo.

El cotizador define la línea del servicio. Operaciones o Dirección confirma el presupuesto comercial. Al completarse la aceptación, las cotizaciones de Lúdica aparecen en **Presupuesto y equipo** y en **Por agendar**. Las de Técnica se reciben en **Entradas comerciales por recibir**. Allí se reparten las horas y tareas, se guarda el plan y se abre la agenda. La solicitud propone primero al responsable habilitado y luego al equipo de apoyo con cuenta y PILA vigentes. La asignación se confirma en agenda.

Técnica recibe las cotizaciones técnicas y mixtas en **Recibir cotización de Técnica**. La programación sigue vinculada a su proyecto. Se conservan los expedientes anteriores que ya tienen trabajo.

La migración `20261210000004_accepted_quote_exact_duration.sql` conserva los minutos de la propuesta en las nuevas solicitudes automáticas y recupera esa duración en las solicitudes automáticas pendientes que todavía tienen el redondeo anterior. En **Técnica → Alcance y condiciones**, el presupuesto de origen muestra la cantidad de personas, sus honorarios previstos y, cuando constan en la propuesta, el tiempo por persona y la tarifa por hora.

Una cotización aceptada puede tener varias visitas del mismo proyecto técnico. La primera visita compartida consume la solicitud pendiente. Las siguientes conservan el mismo consecutivo y tienen su propio identificador de asignación. Técnica puede reprogramarlas dentro de las reglas del proyecto, incluidos los pases históricos que ya tenían expediente. La migración `20261209000004_quotation_technical_calendar_visits.sql` aplica estas reglas también a la agenda consumida por Flutter.

La fecha de una visita técnica vinculada debe quedar dentro de la vigencia de su orden. Una visita con trabajo reconocido o incluida en un reporte semanal presentado conserva su horario. Para planear trabajo adicional se registra otra asignación. Al cancelar una visita, se conserva el horario que tenía registrado. La migración `20261204000004_guard_technical_calendar_moves.sql` aplica estas reglas también al mover la visita directamente desde la agenda.

## Cambios remotos necesarios

Para una base existente, aplicar las migraciones en su orden habitual:

- `20261029000001_remove_demo_data_and_native_calendar.sql`: limpieza identificada de ejemplos, coordenadas opcionales, auditoría y control de disponibilidad.
- `20261029000002_connect_quote_scheduling_requests.sql`: solicitudes compartidas y transferencia transaccional al calendario. Requiere una sesión autenticada con permisos de gestión para escribir.

Desplegar también la versión actual de `ingest-rag-dinamica` para mantener los identificadores de experiencias y utilizar las columnas reales del catálogo técnico. El código local no ejecuta ni despliega automáticamente estos cambios remotos.

## Comprobación

`npm run test:technical` comprueba el dominio técnico y la cola local aislada. `node scripts/check-technical-db.cjs`, con su dependencia temporal opcional, comprueba las ocho migraciones técnicas contra un PostgreSQL embebido con esquema mínimo: transacciones, conflictos, movimientos, revisión del cliente y avisos. No sustituye comprobar las políticas, Storage y dispositivos del entorno real.

`npm run test:calendar` comprueba limpieza, conservación de borradores, flujo de solicitudes, fallos de transferencia, Bogotá, asignaciones, distribución de actividades y formulario. Las llamadas de Supabase están simuladas en la prueba; no escribe datos en producción.

`npm run test:proposal` comprueba la propuesta estructurada, las instrucciones de generación, la edición y el PDF.

`npm run build` comprueba TypeScript y produce la versión de distribución.

## Plan de Lúdica y plan de campo

Cada plaza cotizada conserva sus minutos por persona. La solicitud pendiente propone los facilitadores del plan guardado. El horario se confirma en agenda. Operaciones recibe sugerencias por identidad para personas sin plan publicado cuando no hay consumos registrados de otras visitas. Las tareas compatibles se suman en minutos y una tarifa única se sugiere si cabe en el contrato de campo. El transporte sin responsable queda para revisión. La revisión de origen forma parte del control de publicación. Ver [recorrido y límites](flujo-cotizacion-piloto.md).

## Reparto por visita de Lúdica

El presupuesto de campo incorpora las visitas activas de la misma cotización. Se descuentan minutos y traslados publicados por persona. Los minutos disponibles se reparten según la duración de las visitas pendientes y el transporte asignado se divide en pesos enteros. Las visitas completadas no reciben nuevas sugerencias. Se valida la versión al publicar. Las asignaciones de proyectos técnicos se registran en el PDT.

## Aviso de cobro

- En Lúdica, abre una visita **completada** en la agenda y pulsa **Aviso de cobro**. Si participaron varias personas, elige a quién le corresponde el aviso.
- En Técnica, abre **Actividades y cronograma** dentro del proyecto. Junto a la ejecución aprobada con horas reconocidas, pulsa **Aviso de cobro**.
- Usa **Avisar ahora** o **Programar aviso** con fecha y hora de Cartagena. Desde la misma ventana puedes cambiar la hora o cancelar mientras esté programado. El facilitador ve el aviso en el buzón de cuentas de cobro en la web y en el calendario.
- Al entregar el aviso, SIGGY comprueba las horas, la tarifa cuando corresponde, la seguridad social del período y que el trabajo siga disponible. Si se radicó antes, cambió la asignación o se retiró una aprobación requerida, el aviso queda marcado como no disponible. Las cuentas siguen el proceso de radicación y revisión.
- Un traslado de horario o cambio de vinculación retira los avisos pendientes afectados, incluso si la nueva fecha pertenece al mismo mes. Cambiar horas reconocidas, revisión, fecha o asignación en Técnica retira el aviso de esa ejecución. Una vez verificados los cambios se puede programar otro aviso.

## Recurso autorizado en campo

La publicación en Lúdica contrasta los honorarios y el transporte con sus partidas y utiliza los minutos y el recurso del pase comercial cuando existe. Compara plan de gastos y publicaciones vigentes por concepto. Las devoluciones efectivas se descuentan una sola vez. Si todavía no se guardó un plan, conserva el subtotal de insumos como referencia. La confirmación de un exceso requiere el perfil de Operaciones o Dirección. La consulta de planificación devuelve a la línea únicamente minutos, honorarios y transporte agregados de campo. Consulta el [recorrido del piloto](flujo-cotizacion-piloto.md) para interpretar los saldos.

## Citas por asignar en Lúdica y Técnica

Al aprobar manualmente una cotización se puede indicar la primera visita acordada en hora de Cartagena. La decisión y la cita se guardan juntas en Supabase. La agenda lee el campo visitAt de la solicitud pendiente. Una aprobación sin horario conserva el flujo de Por agendar.

En órdenes ARL se requiere supervisión. Se usa la fecha de visita explícita o el día único con hora de inicio. En SURA la fecha de entrega no sirve como día de visita. Para una vigencia de varios días hay que indicar el día concreto. El horario se puede revisar al asignar.

El marcador Por asignar se deriva de la solicitud compartida. No bloquea personal ni crea horas de cobro. Solo al guardar la programación se genera el evento para campo. En Técnica se mantiene el vínculo con la orden o el proyecto y se completa la ubicación. Una vez programada la primera visita, las jornadas adicionales se planifican por separado.

## Ficha operativa de orden

La ficha se abre en la bandeja ARL supervisada, en la planificación de cotizaciones, en las órdenes técnicas y en la actividad de la agenda. El número operativo puede sustituir al provisional sin reescribir el documento original, las referencias de auditoría ni las versiones comerciales. La fecha documental se calcula por mes calendario desde la recepción. Las órdenes manuales históricas sin fecha de recepción acreditada no reciben una fecha retroactiva.

En Gerencia se configuran porcentajes de referencia. Cada ficha guarda sus ajustes por revisión. Los importes porcentuales son simulaciones independientes sobre el valor indicado, no alteran el presupuesto autorizado. La ficha del trabajador excluye importes y porcentajes comerciales. El aviso interno se genera al añadir una cuenta activa a la agenda. La publicación del plan individual conserva sus controles de Operaciones y Dirección.

## Trabajo del operador

El menú superior Recepción de órdenes centraliza las órdenes directas y de ARL. La persona que registra elige Lúdica o Técnica. Un segundo usuario autorizado supervisa los datos y confirma el destino. Cada línea consulta solamente sus órdenes aprobadas. Las cotizaciones siguen llegando desde el cotizador tras su aprobación.

En Línea A, Órdenes y asignaciones reúne las órdenes revisadas y las solicitudes del cotizador. Se puede crear cada actividad con fecha, horario y lugar, dejarla sin asignar y añadir el equipo después. Las horas programadas corresponden a la duración de las jornadas. Operaciones y Dirección publican los planes individuales de campo desde Horas y tarifas por persona.

En Línea B, seleccionar un servicio o proyecto en Órdenes, asignaciones y proyectos. Seleccionar la orden recibida, vincularla al servicio y crear las actividades. Por actividad se indican horas planificadas y se añade cada consultor con sus propias horas. Programar visita completa los datos de campo necesarios para publicar la asignación. Las órdenes ARL se supervisan y vinculan al servicio antes de este paso.

## Dependencia de las actividades

Recepción envía la orden a Lúdica o Técnica. La línea crea una o varias actividades dentro de esa orden y asigna el personal por actividad. Una cotización aceptada sirve como orden comercial de su línea. Un proyecto solo no habilita actividades. Las subactividades conservan la orden y cada asignación conserva la actividad. Las reuniones internas y los despachos siguen siendo eventos de coordinación. En Lúdica se comprueba el vínculo al terminar la transacción que guarda la jornada y su detalle.

En recepción se leen todas las páginas del PDF SURA (hasta 15 MB). La opción «Completar con IA si hace falta» está activa por defecto. Si faltan datos, hay anexos o el formato no se reconoce, el gateway envía el texto o las imágenes a Gemini. Los escaneos se convierten en imágenes de página. Si exceden el tamaño admitido se intenta el PDF original (hasta 10 MB). Al desactivar la opción solo se extrae texto local. Revisa siempre identificadores, importes, fechas y anexos. La IA no aprueba ni asigna. Una discrepancia de tarifa por horas en SURA o Colmena requiere revisar adicionales y volver a introducir el total si solo lo aportó la IA.

Las sedes de Colmena se guardan en details.sites con una línea por sede en formato «Nombre: 10 h». Los atajos de Lúdica y Técnica se habilitan si el reparto coincide con las horas de la orden. Son sugerencias de actividad, sin reserva automática de fechas ni de profesionales. Colmena reconoce informes enumerados en los entregables y admite cabeceras sin número para el registro provisional. Si el texto no permite distinguir los campos principales, revisa los separadores. En Bolívar, Programa y Programación son etiquetas distintas. La secuencia puede quedar pendiente aunque haya pacto y cronograma. Una lectura fallida conserva el formulario anterior y muestra un aviso.

Las órdenes nuevas conservan en sessionStorage un borrador por cuenta, perfil y tipo (directa o ARL). Se recupera al abrir el mismo tipo de orden en esa pestaña. Incluye texto y campos extraídos, sin el archivo PDF. Descartar borrador lo elimina. Guardar y enviar a supervisión solicita el registro de vuelta a Supabase antes de limpiar el borrador. Las correcciones durante la supervisión se confirman al aprobar. La ficha muestra cliente, usuaria, informe, profesional solicitado, sedes, resumen de riesgos y datos del emisor.

En Recepción de órdenes → + Orden ARL → Gestionar ARL y formatos, el equipo puede crear formatos propios o partir de los lectores SURA, Colmena y Seguros Bolívar. Admite PDF, texto, ambos y carga manual. Añade campos de texto en líneas separadas y usa * al final para mostrar un aviso opcional cuando falte un dato. Los mensajes con «etiqueta: valor» permiten rellenar campos adicionales localmente. Gemini puede ayudar si faltan datos. Cada orden conserva su formato en details.formatSnapshot y los valores personalizados en details.arlExtraN. Ocultar retira la opción para nuevas selecciones y conserva el historial. Los borradores abiertos conservan el formato elegido. Para restaurar, selecciona la ARL oculta en el gestor.

En Gestionar ARL se pueden indicar documentos por defecto. Si el original contiene entregables, compara ambos antes de añadir los requisitos faltantes. Se guarda la lista final en la orden y una copia del formato en sus detalles. La recepción de un PDF guarda primero la orden y después intenta subir el archivo a siggy-order-originals. El autor puede reintentar desde Descargar PDF original mientras esté en supervisión. El borrador no almacena el archivo. El historial muestra los últimos 50 cambios de la orden y de su ficha por cuenta a partir de la activación del registro.

### Verificar y asignar órdenes recibidas

Si falla una lectura, comprueba los datos anteriores antes de enviarlos. En recepción se pueden guardar órdenes incompletas. Sin línea quedan en supervisión central, donde Dirección u Operaciones pueden elegir el destino. El número provisional mantiene la orden identificada. Al combinar texto y PDF, los valores escritos se conservan. Los avisos por datos ausentes no bloquean el guardado. Se mantienen las comprobaciones de formato, duplicados y coherencia, así como la revisión independiente y los requisitos de cobro. Si hay identificadores incompatibles, separa las órdenes y vuelve a leer una por vez. El prestador de SURA y el profesional solicitado son campos independientes. Al recuperar un borrador con PDF, selecciona el original con el mismo nombre y verifica su contenido. La supervisión exige que el archivo declarado ya esté en el almacenamiento privado.

En Lúdica, al programar o mover una jornada, respeta la vigencia en hora de Cartagena. Si el responsable no tiene cuenta vinculada y habilitada, deja la jornada sin asignar. En Técnica, el intervalo de la orden en el proyecto debe quedar dentro de la vigencia recibida y las horas no pueden superar las autorizadas cuando se indicaron. Revisa los límites durante la supervisión antes de aprobar.

Al seleccionar o sustituir una persona en una partida de personal o en un reparto, se carga la tarifa por hora de su ficha. La estimación comercial permanece en la cotización. Si falta tarifa, revisa el valor antes de publicar. El plan personal guardado para Lúdica y la asignación de Técnica conservan el precio acordado para esa actividad. Cambiar la ficha después no recalcula pagos anteriores.

## Entregas por asignación

En Mi centro → Gerencia → Configuración de órdenes, Dirección puede guardar un catálogo de documentos, un nombre por línea. En la ficha de cada orden, indica cuántas personas se esperan y selecciona los documentos que cada una debe presentar. El texto de la orden original se conserva por separado. La lista se puede adaptar antes de recibir entregas. Una lista vacía conserva las condiciones de cobro anteriores.

La ficha cuenta personas distintas en actividades de calendario activas. Suma los minutos publicados de cada persona en Lúdica o de la asignación vinculada en Técnica. Una jornada de tres horas compartida por tres personas con tres horas reconocidas a cada una consume nueve horas de personal. Las horas programadas en el calendario se muestran aparte. Revisa tanto el total de horas como los nombres, las tarifas y los tiempos por persona.

Desde Flutter, cada persona abre su actividad y adjunta un PDF, JPG o PNG de hasta 15 MB por requisito. El equipo responsable abre cada archivo en la ficha, verifica legibilidad y contenido, aprueba o pide una corrección indicando el motivo. La nueva versión reemplaza la devuelta en la revisión. Al aprobar todos los requisitos, pulsa Aprobar conclusión individual. La aprobación de una persona no habilita el cobro de otra, ni reemplaza las validaciones de ejecución, cierre de visita y facturación.

## Coordinación diaria de las dos líneas

En Mi centro → Panel operativo abre Coordinación y entregas para filtrar las visitas activas por línea, empresa, aseguradora, persona, estado y fecha límite. El filtro de fecha incluye la fecha elegida. Una actividad con varios integrantes tiene una fila por persona. El historial muestra cambios a partir de su activación. El rechazo conserva el turno hasta que coordinación cambie la asignación en la agenda o el proyecto. El cambio de horario vuelve a pedir confirmación.

La ficha usa las horas reconocidas en ejecuciones aprobadas de Técnica y los minutos publicados de las visitas completadas en Lúdica. El saldo mostrado descuenta del valor de la orden los honorarios previstos y los viáticos informados. No incluye impuestos ni otros gastos. La búsqueda de coincidencias consulta las empresas visibles y las órdenes cargadas. Comprueba las sedes antes de utilizar un contacto del directorio.

Los documentos sugeridos por el convenio se revisan y añaden a la lista de la orden. En Coordinación y entregas se puede establecer una lista específica para una actividad antes de recibir archivos. Se comparte entre sus integrantes, con revisión individual. El sistema compara las etiquetas de almacenamiento de los archivos del mismo usuario para señalar posibles duplicados. La alerta de nitidez y la comprobación básica del final del PDF en Flutter son orientativas. La revisión de integridad y contenido es humana.

Los avisos internos de documentos pendientes se programan a las 08:00 de Cartagena a tres días, un día y el día del vencimiento registrado. Los cambios de estado de cada documento se notifican al titular. La vista móvil permite reintentar una entrega que ya se subió y cuya confirmación falló, mientras permanezca abierta. La cifra mensual suma los honorarios con tarifa publicada y elegibles para cobrar en el mes de Cartagena.
