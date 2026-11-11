# Conexión entre SIGGY y Flutter

Revisión local del 11 de noviembre de 2026. Los cambios están en `05_Siggy` y `02_CalendarioSolprosig`. La configuración de `.env` de la web y el proyecto predeterminado de Flutter apuntan al mismo proyecto de Supabase. Los ajustes de Conexiones y los valores de compilación de Flutter pueden sustituirlos: ambos deben conservar el mismo proyecto. No se han publicado claves ni modificado registros remotos durante esta revisión.

## Flujo compartido

1. SIGGY guarda la solicitud de una propuesta en `activity_scheduling_requests`. Su `payload` contiene título, metodología, empresa, duración, ubicación y ficha del facilitador.
2. Flutter consulta esa misma tabla, con paginación y permisos de coordinación. «Por agendar» está disponible también en la vista móvil y permite abrir el formulario para elegir fecha, persona y punto del mapa. El identificador de la solicitud se conserva como identificador estable de su nueva actividad.
3. Ambos clientes llaman a `schedule_calendar_request`. Una transacción bloquea la propuesta y su solicitud, guarda la actividad y retira la solicitud de pendientes. Devuelve la fila confirmada por PostgreSQL, con la identidad normalizada y `updated_at`.
4. Ambos calendarios consultan `calendar_events`. Los eventos de creación, modificación y borrado invalidan la vista; al volver a conectarse se recupera el intervalo actual. La web también actualiza las solicitudes pendientes cuando las agenda Flutter.
5. Una edición exige el `updated_at` que se leyó al abrir el formulario. Si otro dispositivo cambió el registro, la escritura se rechaza y se conserva la edición para revisarla. El formulario web conserva su instantánea inicial aunque el calendario reciba cambios mientras está abierto.

## Correcciones realizadas

| Desconexión | Corrección |
| --- | --- |
| La bandeja nativa era una lista local sin lectura de solicitudes de SIGGY. | Lectura paginada de la tabla compartida, formulario móvil, suscripción de cambios y agendamiento transaccional. La duración y el nombre mostrados proceden de la solicitud, sin valores de ejemplo. |
| La web hacía `upsert` sin comprobar versiones. | Creación separada de actualización; las ediciones y eliminaciones usan la versión esperada. Una sesión configurada no se considera por sí sola una sesión autenticada. |
| La web guardaba en caché lo que había enviado, aunque la base normalizara persona, ficha y versión. | Se usa la fila canónica devuelta por el servidor. La interfaz conserva esa respuesta incluso si falla la copia local posterior. |
| Campos de Flutter podían desaparecer al pasar por el editor web. | Se conservan sede, ARL, cotización, recurrencia, serie, notas, acompañantes y referencias técnicas; los campos ausentes de clientes antiguos no se convierten automáticamente en valores nulos. |
| Un cambio de GPS o asignación en Flutter evitaba la comprobación de versión. | Esas acciones usan la actualización con versión y la ficha real del directorio. No sustituyen una revisión posterior de la web. |
| Una solicitud ya consumida podía volver a pendiente por un formulario antiguo. | La base rechaza esa transición, incluso si un cliente anterior utiliza directamente `upsert`. Un reintento reconoce el mismo contenido y UUID; otra actividad o un contenido diferente se rechaza. |
| Un rechazo del RPC podía terminar en un guardado directo alternativo. | Se eliminó ese desvío. Si falla la transacción, no se consume la solicitud ni se anuncia éxito. La función anterior `schedule_ludica_activity` delega a las mismas reglas. |
| Un borrado desde Flutter podía reaparecer como borrador desconocido en la web. | Se registra el origen compartido desde la primera confirmación y se conservan las eliminaciones remotas. Una eliminación compartida no se presenta como completada sin confirmación. |
| La primera consulta podía truncar calendarios grandes o perder un cambio mientras se guardaba. | Consultas por páginas y comprobación de revisión antes de actualizar la caché. Una respuesta anterior no reemplaza el guardado confirmado ni la pantalla actual. |
| El stream nativo dependía de una instantánea inicial limitada. | Se reciben las señales de cambios directamente. Un borrado con solo el UUID provoca una consulta del intervalo, y una reconexión recupera los cambios perdidos. Se cierra el canal al abandonar la suscripción. |
| Una cola offline antigua podía sobrescribir trabajo de la web. | Los `upsert` antiguos no reemplazan registros existentes. Actualizar o eliminar exige conservar la versión esperada; una operación antigua sin ella queda pendiente de revisión. |

Las visitas técnicas conservan sus tres referencias de expediente, actividad y asignación. Su planificación y ejecución mantienen el contrato documentado en [facilitator-calendar-contract.md](facilitator-calendar-contract.md); no se convierten en solicitudes ordinarias para eludir las reglas del proyecto.

## Comprobaciones

- **65 pruebas de Flutter aprobadas**, incluyendo lectura de una fila generada por el SDK web y PostgreSQL, modificación con el SDK Dart instalado, consumo de solicitudes, rechazo sin perder la solicitud, GPS desactualizado, protección de colas antiguas y señales de borrado/reconexión. La revisión adicional comprueba pérdida de conexión después de agendar, lecturas antiguas y fallos locales tras confirmar el guardado.
- `npm.cmd run test:connection`: usa el SDK JavaScript instalado y un PostgreSQL embebido aislado. Ejecuta la migración nueva y el normalizador real de identidad; comprueba versiones, borrado confirmado, solicitudes, reintento, cambio desde otro equipo y rollback.
- `node scripts/check-calendar-connection.cjs --verify-flutter`: reproduce la actualización emitida por Dart contra PostgreSQL, la vuelve a consultar desde el servicio web y rechaza una sobrescritura antigua. Comprueba coordenadas, municipio, sede, serie y notas. La fixture incluye un timestamp con seis decimales para comprobar su conservación.
- `npm.cmd run check:types`, `test:calendar`, `test:technical` y `test:billing`: tipos y regresiones del flujo existente.
- Compilaciones locales de la web y de Flutter web. El analizador Dart distingue errores y advertencias de los diagnósticos informativos de estilo y APIs deprecadas que quedan pendientes.

Para repetir el recorrido completo, ejecutar `npm.cmd run test:connection` desde SIGGY, `flutter test --no-pub` desde el calendario y después `node scripts/check-calendar-connection.cjs --verify-flutter` desde SIGGY. El test SQL utiliza la dependencia temporal `@electric-sql/pglite` instalada en `tmp/technical-db-runtime`. La fixture canónica se conserva en `scripts/fixtures/web-to-flutter.json` y su copia nativa en `test/fixtures/web-to-flutter.json`.

El transporte de estas pruebas está aislado. No acredita una conexión WebSocket real, las políticas completas de una base existente, las notificaciones del teléfono o la sincronización entre dos dispositivos físicos.

## Errores reproducidos en la revisión adicional

- El reintento nativo enviaba referencias de cotización o cuenta aún nulas. PostgreSQL las había completado al guardar, y el RPC confundía esa normalización con una edición diferente. El comparador aplica ahora las mismas referencias derivadas antes de comprobar el contenido. La reproducción SQL fallaba antes del cambio; ahora admite el reintento idéntico y sigue rechazando otro título.
- Flutter retiraba la solicitud de la pantalla, pero conservaba la lista pendiente en caché. Al perder la conexión podía reaparecer como pendiente. La confirmación retira también su copia local mediante una actualización atómica. Una consulta iniciada anteriormente no puede volver a escribir esa lista vieja. Las pruebas comprueban ambos recorridos y conservan como éxito la confirmación del servidor aunque falle la copia local.

Las comprobaciones adicionales de tipos, calendario, dominio técnico, cobros y PostgreSQL aislado también pasaron. El analizador Dart no reportó errores ni advertencias; permanecen diagnósticos informativos de estilo y APIs deprecadas. La revisión no equivale a eliminar todos los problemas posibles ni a verificar el despliegue remoto.

## Activación pendiente

Aplicar el historial de migraciones, incluida **`20261111000001_calendar_bridge_integrity.sql`**, y actualizar las dos aplicaciones. La migración añade el RPC compartido, protege solicitudes ya agendadas y publica sus cambios en tiempo real. Depende de las tablas, roles y reglas de los módulos anteriores; no debe aplicarse como un esquema independiente.

Después, comprobar con cuentas autorizadas una propuesta enviada desde SIGGY, su agendamiento en Flutter, una modificación de fecha o coordenadas, un conflicto entre ambos dispositivos y su cancelación. Esta activación remota sigue pendiente según la decisión de configurar Supabase posteriormente. Los cambios y las comprobaciones actuales son locales.
