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
