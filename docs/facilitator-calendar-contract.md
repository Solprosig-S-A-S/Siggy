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
