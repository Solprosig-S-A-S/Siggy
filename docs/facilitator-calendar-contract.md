# Facilitadores, calendario y trabajo técnico

Estado local: 11 de noviembre de 2026. Implementación en SIGGY y en el repositorio vecino `02_CalendarioSolprosig`. La activación de Supabase sigue pendiente; no se aplicaron migraciones ni se modificaron cuentas o datos remotos.

## Una persona, dos referencias

| Referencia | Uso |
| --- | --- |
| `app_user_access.user_id` / Auth UUID | Sesión aprobada, permisos, `assigned_worker_id` y avisos privados. |
| `facilitadores.id` | Ficha del consultor, línea operativa, nivel, PILA, pago pactado y `facilitador_id`. |
| `facilitadores.user_id` | Relación entre la ficha y su cuenta. No intercambiar ambos UUID. |
| `technical_workspace_id` / `technical_activity_id` / `technical_assignment_id` | Expediente, actividad y visita; sobreviven a la lectura, edición, caché y escritura de Flutter. |
| `technical_execution_id` | Resultado parcial aceptado que respalda un ítem de cobro técnico. Dos resultados de una visita no son el mismo ítem. |

`get_mobile_calendar_users()` devuelve personas y cuentas reales aprobadas, su ficha, línea, estado y tarifa de referencia. Una tarifa de referencia no sustituye el pago pactado de la asignación. La app ya no crea un administrador ficticio cuando falta la sesión o falla la consulta de acceso.

## Desde la agenda

La visita técnica abre una vista propia en Flutter, con alcance, planificación, lugar, coordenadas, horas, resultados, documentos y revisiones. También se pueden buscar proyectos compartidos y abrir sus avisos. Las entradas comerciales y observaciones independientes continúan gestionándose en SIGGY; la app lo indica expresamente.

El facilitador puede reportar su trabajo y presentar documentos de sus asignaciones. Coordinación puede modificar la visita y cambiar de consultor desde esa vista. Al sustituirlo se cancela la asignación anterior con motivo y se crea otra: se conservan el trabajo reconocido y el pago anterior. El director o Gerencia revisa ejecuciones y entregables; los informes aceptados conservan su versión. El estado general de la agenda no concede por sí solo horas técnicas reconocidas.

Los formularios nativos conservan un borrador separado por cuenta y perfil y ofrecen recuperarlo explícitamente. Una copia sin conexión permite consultar o preparar trabajo, pero exige actualizar antes de compartirlo. Un conflicto conserva el borrador y pide recuperar la revisión vigente. Los avisos dentro de la app están conectados al servidor; no se añadió envío push del flujo técnico.

La planificación pendiente permite registrar una visita aún sin PILA. Confirmarla o informar ejecución exige la ficha activa y la PILA verificada del período de esa visita. El servidor también valida la PILA del período de una ejecución técnica presentada. Las fechas anteriores no sirven para crear o reprogramar visitas; se conserva la consulta y documentación del trabajo histórico.

## Planes individuales

En una visita sin plan publicado, Operaciones y Dirección pueden revisar sugerencias antes de guardar. La ficha vinculada aporta la tarifa personal. Para usar los minutos o la tarifa común del presupuesto, la composición y los totales deben coincidir con la cotización aceptada. Cuando hay varias personas no se copia el importe completo del transporte a cada una. Estas sugerencias no autorizan pagos.

## Horas y cobros

En cuentas de cobro, la agenda y el CSV conservan la duración programada sin redondearla a décimas ni imponer una media hora mínima. La columna de honorarios consulta el trabajo disponible del período y muestra por separado las horas asignadas o reconocidas. La creación del borrador vuelve a consultar los datos vigentes.

`get_my_calendar_work_items(periodo)` consulta el período completo del usuario. `get_calendar_facilitator_work_items(periodo, facilitador)` permite a Operaciones y Gerencia consultar a otra persona; los demás consultan sus propios registros.

- Trabajo técnico: cada ejecución aceptada aporta sus horas reconocidas y la tarifa pactada de su asignación, incluso si posteriormente se cancela la visita. Un reporte pendiente no genera un cobro.
- En visitas completadas con plan individual vigente, `rate_source=field_plan` identifica la tarifa acordada y las horas se obtienen de los minutos publicados. El servidor verifica ambos importes. Un acompañante necesita su propio plan para figurar en la cuenta. La mera inclusión en `co_workers` no genera honorarios.
- Las visitas ordinarias sin plan conservan el procedimiento de asignación principal, duración programada y tarifa declarada para revisión. Las visitas con planes o informes invalidados requieren revisión antes de volver a liquidarse.
- No se atribuyen todas las horas a cada acompañante, ni a personas sin asignación. Se excluyen actividades futuras y unidades ya presentadas en otra cuenta vigente.
- El servidor valida identidad, ejecución, horas, tarifa técnica, subtotales y totales. Un facilitador no puede aprobar su propia cuenta ni modificar una cuenta ya presentada fuera de una devolución.

Una cuenta presentada conserva su historial y no se elimina para liberar el trabajo. Una cuenta pagada conserva estado y valores. El historial de cobros se consulta entre períodos y contempla las identidades antiguas; si un cobro antiguo no identifica ejecuciones, no se vuelve a ofrecer automáticamente toda la visita. La primera definición de una tarifa pendiente sigue disponible incluso tras cancelar trabajo parcialmente aceptado, sin reactivar esa visita.

La migración `20261218000003_billing_calendar_overlap.sql` amplía la protección contra cobros repetidos en las cuentas presentadas por Dirección y Operaciones. La comprobación usa la misma clave de bloqueo por persona que el flujo de facilitadores. Se comprueban ambos identificadores del facilitador y las referencias de agenda `evento_id` y `event_id`, incluso entre meses. Dos ejecuciones distintas de una misma visita pueden cobrarse por separado. Una referencia a la visita completa entra en conflicto con cualquier ejecución de esa visita. Los borradores y las cuentas rechazadas no reservan trabajo. La regla aplica al guardar, sin modificar el historial anterior ni las importaciones con rol de servicio.

SIGGY y Flutter usan ese contrato. La radicación requiere confirmación de la base; no se anuncia éxito ante un fallo de red. La consulta personal de cuentas y notificaciones no importa cachés compartidas de otras sesiones.

La migración `20261219000001_billing_review_version.sql` debe aplicarse antes de desplegar la revisión web de cuentas. PostgreSQL actualiza `actualizado_en` en cada modificación de la fila y conserva su precisión de microsegundos. La web envía ese valor sin convertirlo a una fecha de JavaScript y comprueba que coincida al escribir. Si se sustituyen soportes entre la consulta y la revisión, se exige actualizar la lista. La migración no cambia saldos ni reescribe las cuentas existentes. La lista solicita todas las páginas y descarta el resultado si cambia la cantidad de filas o encuentra identificadores repetidos durante la carga.

## Archivos y equipos

Los soportes se suben realmente a buckets privados y se guardan como referencias `storage://…`. Abrirlos genera una URL temporal con los permisos del usuario. Un fallo de subida no se sustituye por una URL pública ni por un contenido local presentado como archivo compartido.

La migración corrige el bucket que una versión anterior volvía público y permite al facilitador subir sus propios soportes. Los documentos de otras personas no quedan expuestos por compartir el bucket; el acceso técnico exige además pertenecer al proyecto o gestionarlo.

El inventario nativo dejó de crear equipos de demostración y de presentar movimientos locales como préstamos confirmados. La entrega selecciona una visita y un facilitador de la agenda. La base normaliza persona, empresa y consecutivo y bloquea préstamos simultáneos del mismo equipo. Dirección y Operaciones registran las entregas y devoluciones de custodia. La devolución modifica el préstamo existente y el trigger actualiza el activo en la misma transacción.

Flutter y el portal web consultan los materiales de las actividades asignadas y radican solicitudes adicionales en `solicitudes_insumos_facilitador`. PostgreSQL valida una asignación activa, identifica al solicitante desde su cuenta y guarda el estado inicial pendiente. Dirección y Operaciones revisan en **Solicitudes de Campo**. El RPC actualiza la solicitud, el inventario y el pedido en la misma transacción al aprobar.

La migración `20261214000003_warehouse_movements.sql` añade el catálogo de consulta para facilitadores y centraliza los movimientos de bodega en `record_warehouse_movement`. Las solicitudes se cierran al completar o cancelar la visita. Una aprobación posterior a un despacho crea o amplía un pedido pendiente. Las devoluciones registran el total acumulado de cada línea y dejan abierta una novedad cuando faltan retornables. El servidor verifica la versión del pedido antes de descontar o reintegrar existencias. Publica los clientes web y Flutter junto con la migración para que ambos usen ese contrato.

## Activación y límites

La [conexión web–Flutter](web-flutter-connection.md) añade `20261111000001_calendar_bridge_integrity.sql`: ambos clientes consumen las solicitudes con el mismo RPC y usan las versiones confirmadas para evitar sobrescrituras entre dispositivos. Esta migración también está pendiente de activación remota.

Aplicar el historial completo y después desplegar las funciones actuales. La migración añadida es `20261110000008_technical_facilitator_calendar_contract.sql`; depende de los módulos previos de acceso, calendario, PILA, cuentas, inventario y proyectos técnicos. Hay que desplegar también los cambios de Flutter para que la interfaz use el contrato nuevo. Esto no se ha ejecutado en el entorno remoto.

Las plantillas oficiales pendientes mantienen su indicación de formato por recibir y no se aprueban como documentos oficiales inventados. No se añadieron fórmulas de reparto, reglas contables o trámites ARL sin confirmar.

Los originales del calendario modificados se respaldaron en `tmp/calendar-integration/before` dentro de SIGGY. `scripts/apply-calendar-integration.cjs` comprueba hashes y rutas antes de copiar cambios revisados; no despliega ni elimina archivos.

## Comprobación

Las verificaciones de dominio y PostgreSQL aislado cubren identidad, privacidad, períodos, ejecuciones parciales, cobros duplicados, tarifas, permisos, PILA y custodia. Los tests Flutter comprueban serialización, coordenadas, conflictos y modelos de cobro. No acreditan una migración remota, una sincronización con un dispositivo real ni una revisión visual interactiva. La lista y el resultado de las comprobaciones están en [implementación técnica](technical-line-implementation.md).

La [revisión lógica del 11 de noviembre](logical-review-2026-11-11.md) documenta fallos reproducidos y correcciones adicionales, con pruebas de interacción del editor, cancelación de horas, versiones y persistencia de cobros.

La [revisión funcional de Flutter](flutter-runtime-review-2026-11-11.md) amplía la comprobación a formularios, consultas simultáneas, cambios de cuenta, caché, reintentos, filtros, bandeja e inventario. Documenta 57 pruebas aprobadas y distingue el transporte aislado de la sincronización y las notificaciones pendientes de verificar en un dispositivo real.

## Agenda y cobros · 24 de diciembre de 2026

- Comercial entrega el total y la base sin IVA. Con `full_net_handoff` la retención es informativa y puede faltar. Los pases previos mantienen su tope original. El 009 y el cierre consultan el recurso aprobado.
- En Lúdica se publican tarifas en pesos enteros. Los honorarios del plan individual se redondean por persona y visita al peso más cercano tras multiplicar minutos por tarifa y dividir entre 60. Las ejecuciones de Técnica conservan las horas reconocidas y la tarifa pactada.
- Un cambio de equipo mantiene los registros del personal que sigue asignado. Los cambios de actividad, horario o ruta exigen revisar planes, informes, autorizaciones y avisos. La invalidación del transporte no elimina horas técnicas ya reconocidas.
- En Calendario, el consultor asignado solicita transporte desde Campo y cobros. El valor estimado orienta la solicitud. Solo un encargado designado distinto del solicitante puede aprobarla. Una visita con varias ejecuciones comparte un único transporte y un único tope de otros viáticos por persona. Se debe registrar el viaje antes de radicar la primera cuenta de esa visita.
- Los pagos de la línea se contrastan con el cierre sin duplicar gastos. Si faltan soportes o el importe pagado en la línea supera los pagos del cierre, se deja pendiente la utilidad hasta conciliar.

### Radicación desde Calendario 1.0.3

- Flutter envía las actividades solo en `detalles_actividades`. El campo histórico `items` se admite en lectura. La radicación nueva usa inserción para evitar reemplazar una cuenta existente.
- Cuando se corrige una cuenta devuelta o con solicitud de detalles, se comprueban el identificador, el estado y la versión de `actualizado_en` en UTC. Ante un conflicto hay que actualizar el listado. La respuesta se contrasta con el titular, el estado, el número de actividades y el total en centavos.
- En planes de campo, los honorarios se redondean por persona antes de sumar. El transporte conserva centavos. La presentación de duraciones en minutos enteros no modifica las horas reconocidas.

### Mi jornada, control de cobros e historial (Calendario 1.0.6)

- Con Mi jornada activo, el retorno de la conexión inicia la revisión de envíos. Un borrador no se radica por reconectar. Un rechazo de versión, permisos o reglas requiere revisión. Los avisos en pantalla dependen de la actualización de agenda recibida en la sesión.
- Después de confirmar un informe de transporte personal, la app conserva por cuenta una referencia local para la misma dirección y coordenadas. Se muestran hasta 30 destinos y se dejan de sugerir los importes después de 60 días. Al recuperar la referencia se descarta la zona GPS previa y se pide comprobar lo pagado. No cambia la autorización.
- Mis ingresos suma importes brutos de las cuentas consultadas por estado. No representa un extracto bancario. Preparar cuenta propone el mes actual y las ejecuciones elegibles. La vista previa se genera antes de cargar soportes y no envía el cobro. Android presenta el PDF por páginas y la web ofrece descargar el borrador.
- El cierre agrupa alertas por etapa y comprueba horas, sumas de honorarios y viáticos, importes de ida y regreso y repetición de transporte para la misma visita y persona. Las diferencias exigen revisión. El historial de planes y movimientos complementarios de cotizaciones aceptadas se consulta por página en Dirección y Operaciones mediante service_audit_timeline. Se muestra el nombre actual del autor cuando existe.
- En el mapa de Mi centro, al elegir una persona se puede contrastar el margen entre visitas con minutos consultados en Maps. La comparación manual es temporal y no altera la agenda.

### Presentación mensual (Calendario 1.0.7)

La aplicación envía al repositorio privado de auditoría un comprobante con ruta única de la cuenta. La función verify-pila-compliance distingue presentar, aprobar y bloquear explícitamente. La aprobación y el bloqueo requieren Dirección u Operaciones. Una carga sin archivo en la petición HTTP puede tener un soporte ya subido y no implica revocación. Se conserva la acción al reintentar y se comprueba el estado del registro anterior al escribir. Ver [primera jornada](piloto-operativo.md).

## Inicio de visita e historial · 28 de diciembre de 2026

SIGGY y Flutter permiten reportar el desplazamiento y la llegada antes de la hora programada. La base compartida compara el inicio de la visita con la hora del servidor. Hasta ese instante no permite completarla, incluirla entre las actividades cobrables, radicarla, aprobarla ni pagarla. Si la actividad se adelanta, coordinación debe ajustar el horario en la agenda. La aprobación de horas técnicas y el cierre de la visita siguen siendo pasos distintos.

El historial registra el alta como `AGENDADO`, la cancelación como `DESAGENDADO` y un cambio de inicio o fin como `REPROGRAMADO`. Sin cambio de horario, un cambio de estado se registra como `CAMBIO_ESTADO` y las demás ediciones como `ACTUALIZADO`. El historial anterior se conserva.

## Visitas pagadas

Cuando una cuenta pasa a Pagada, SIGGY conserva cada visita vinculada y el plan, el informe y las solicitudes de transporte de la persona pagada. Una visita compartida conserva su horario y su equipo. En Técnica también se conservan la asignación, las horas reconocidas de la ejecución pagada y el vínculo con la cotización. El trabajo adicional requiere otra asignación.

En Operaciones, abre la cuenta pagada y despliega **Correcciones de la cuenta pagada**. Operaciones y Dirección pueden guardar una nota permanente con el motivo. El servidor registra quién la escribió y cuándo. Las notas no modifican el pago, no generan transferencias y no reemplazan los ajustes contables que correspondan.

## Agendar en Lúdica sin cotización

En **Línea A → Agenda y programación → Agendar actividad** elige **Desde cotización** para recuperar una solicitud aceptada, **Orden ARL** si ya tienes el número de orden y la ARL, o **Actividad directa** para ingresar el servicio sin esos requisitos. Indica la empresa usuaria, el lugar, la fecha, la hora de inicio, la duración y el personal. La hora final se calcula al cambiar la duración.

El entregable se añade a las indicaciones compartidas con Flutter. El número de orden, el presupuesto y el transporte previsto se guardan junto con la visita en una sola transacción. Los datos de planificación se consultan por separado con permisos de Lúdica, Operaciones o Dirección. No generan una cotización, una autorización de transporte ni una cuenta de cobro por sí solos.

## Mis asignaciones

El portal identifica al titular y al personal de apoyo con el ID de la cuenta, y conserva la ficha como referencia secundaria para visitas antiguas. El listado excluye cancelaciones. Flutter móvil incluye las visitas cargadas de otras fechas y separa las completadas. Abrir una notificación nueva de asignación consulta la visita correspondiente. Los avisos anteriores sin enlace no cambian.

La función my_visit_brief exige sesión, cuenta activa, ficha activa y pertenencia actual al evento. Usa los minutos publicados del plan individual vigente o las horas de la asignación técnica vinculada al usuario. Si faltan, indica que siguen pendientes. No convierte automáticamente la duración del evento en horas para cobrar. La ficha distingue el plazo de actividad del vencimiento de la orden. Los cambios de planificación sin visita de calendario siguen en el espacio de la línea.

La ficha my_visit_brief combina la tarea individual con el resumen de riesgos de la orden supervisada. En Lúdica entrega el soporte de la jornada y en Técnica el de la actividad. El servidor comprueba la asignación actual y no entrega los campos personalizados ni el presupuesto de la ARL. Flutter vuelve a consultar al actualizar, reintentar o cambiar de visita.

## Archivos de la actividad (30 de diciembre de 2026)

Desde 20261230000001, activity_files resuelve la lista personalizada por actividad y origen si existe. Si no, reúne los títulos de la ficha de orden con requiredFiles de la actividad técnica o required_files de la jornada de Lúdica. Los campos opcionales contienen nombres separados por saltos de línea. No se convierten retroactivamente las descripciones de visitas antiguas en obligaciones. Se mantienen las RPC de Flutter, el historial por evento y persona y la revisión de entregas. Cambiar una lista con entregas o cobros vinculados se bloquea en la base. Una asignación técnica sin coordenadas y horario no crea evento.

### Publicación y seguimiento individual

Para nuevas visitas de Lúdica con equipo desde orden directa o solicitud de cotización, schedule_ludic_team guarda la visita y publica cada plan en la misma transacción. El cierre por persona exige minutos ejecutados reconocidos mayores que cero. La vista de archivos del calendario actualiza las revisiones cada 20 segundos mientras está activa y libre, y al regresar a la aplicación.


Para facilitador_externo, guard_field_progress valida los cambios de estado en el servidor. Desde pending o scheduled se permite confirmed o in_progress. Desde confirmed sigue in_progress, después on_site y por último completed. Los permisos y controles de cierre previos siguen vigentes.


### Entregables por actividad

La migración 20261230000007 conserva los requisitos heredados de la orden para actividades que ya tenían eventos vinculados. Las actividades nuevas toman sus propios requisitos. Una lista explícita de seguimiento, incluso vacía, tiene prioridad. Cada facilitador conserva sus propias entregas.
