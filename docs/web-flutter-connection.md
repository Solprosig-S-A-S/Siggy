# Conexión entre SIGGY y Flutter

## Planes de campo

La migración posterior `20261221000006_field_control.sql` añade `field_control()` para los totales por visita de Gerencia y Operaciones y `field_alerts()` para avisos individuales. El segundo devuelve hasta 100 referencias recientes sin datos comerciales. Incluye planes por leer de visitas abiertas, decisiones de las últimas 24 horas y solicitudes pendientes para encargados designados distintos del solicitante.

Flutter consulta los avisos al iniciar o reanudar el panel de campo y cada dos minutos mientras esté montado. El aviso local del dispositivo depende de los permisos. La bandeja permite abrir el plan o consultar las autorizaciones de la visita y resolverlas con los permisos vigentes. Se vuelve a verificar la versión del plan al abrir y al confirmar. No hay entrega remota garantizada con la aplicación cerrada.

Consulta [el procedimiento de campo y transporte](campo-y-transportes.md) para la activación conjunta. La migración `20261221000005_field_coordination.sql` añade `field_plan(p_action,p_data)`. Operaciones y Gerencia consultan una visita con `list` y publican por persona con `publish`, enviando la versión de la agenda y la revisión individual. Flutter consulta `mine` en lotes de hasta 200 identificadores y usa `ack` con la revisión leída. Solo se devuelve el plan vigente de la sesión. Las copias de lectura se aíslan por cuenta y perfil, y se filtran por horario y destino.

La app adjunta `visit` con inicio, fin, dirección y coordenadas a los informes y solicitudes. Si existe un plan, `save_field_visit` exige `planRevision`. La solicitud de transporte envía el nuevo total en `amount` y la diferencia en `increase`. El servidor contrasta ambos valores con el tope vigente. Las copias antiguas sin instantánea de ruta no permiten comprobar el recorrido de un primer envío pendiente.

Para la revisión local, `node scripts/check-field-coordination.mjs` usa Chrome, Playwright Core de `tmp/siggy-browser-test` y respuestas simuladas. `node scripts/check-technical-db.cjs` verifica reglas de acceso, versiones, cobros, cambios de pin y recuperación de solicitudes en PostgreSQL aislado.

## Inventario y etiquetas QR

En SIGGY, abre **Bodega** o **Inventario tecnológico** y usa **Etiqueta QR → Descargar QR**. En Flutter, abre una actividad y entra en **Materiales de la actividad**, el carrito de insumos o la pantalla de inventario tecnológico. Toca el lector de QR. Puedes fotografiar una etiqueta con el teléfono, seleccionar una foto o escribir el código. Usa **Ver QR** en la ficha de un equipo o en el carrito para mostrar la etiqueta a SIGGY. El lector web acepta una foto del código.

- Para materiales, la etiqueta usa `codigo_barras_qr` o, si falta, el SKU. Para un equipo usa `codigo_qr` o el código del activo. Se compara el código completo sin distinguir mayúsculas y tras quitar espacios exteriores. Las coincidencias ambiguas se rechazan. Usa una sola etiqueta por foto. El lector Flutter procesa la imagen localmente, admite JPG, PNG y WebP y limita la imagen procesada a 12 MB y 16 megapíxeles.
- En la actividad, la coincidencia se muestra arriba y se resalta. **Quitar** devuelve la presentación anterior. En el carrito y en inventario tecnológico la lectura filtra la lista. Es necesario confirmar por separado solicitudes, entregas, devoluciones y cambios de custodia. No se ejecutan enlaces contenidos en los QR.
- En el carrito de los perfiles internos, el filtro **En el mínimo o por debajo** compara el stock actual con el mínimo configurado en SIGGY. Se consulta al abrir la actividad. Los facilitadores conservan el catálogo limitado, sin precios ni existencias.

Para activar las etiquetas personalizadas en las cuentas de campo, aplicar en el backend de SIGGY la migración `20261221000001_material_catalog_qr.sql` después de la de movimientos de bodega. La nueva función `get_facilitator_material_catalog_qr` amplía la proyección anterior. Si el servidor todavía no la conoce, Flutter consulta el catálogo anterior y permite localizar por SKU. Las etiquetas personalizadas requieren que el catálogo esté actualizado.

Para reproducir la verificación local con los dos repositorios hermanos y Chrome, ejecutar `node scripts/check-inventory-qr.mjs` en SIGGY. En Flutter ejecutar `$env:SIGGY_QR_BRIDGE='1'; flutter test --no-pub test/inventory_qr_test.dart` desde PowerShell. Volver a SIGGY y ejecutar `node scripts/check-inventory-qr.mjs --verify-flutter`. Se usan etiquetas ficticias en `tmp/verification/qr`. Este intercambio comprueba la compatibilidad de las imágenes. Queda por probar la captura con una cámara física y el acceso al catálogo desplegado.

## Agenda y expediente técnico

Flutter muestra las partidas de transporte y su subtotal en el expediente técnico para los perfiles de coordinación autorizados por el servidor. El facilitador consulta el lugar y las indicaciones de su visita. Los importes se proyectan desde el presupuesto operativo recibido por Técnica y quedan fuera de `calendar_events`.

Al volver a Flutter, la agenda vuelve a consultar los cambios compartidos. Cuando está abierta la vista del expediente o de una cuenta de cobro, se recupera su estado vigente de SIGGY. Las partidas técnicas conservan la referencia al proyecto, la asignación y la ejecución reconocida para abrir el registro exacto desde la cuenta. El detalle de la visita y los períodos del cobro usan la hora de Cartagena.

Flutter consulta los datos de pago autorizados de la ficha y precarga la PILA del período elegido. La cuenta registra el PDF generado y el soporte PILA en referencias independientes. La precarga de datos de pago usa la migración `20261209000001_protect_facilitator_payment_profiles.sql`.

Al radicar desde Flutter, el PDF y el registro usan la misma selección de actividades, horas e importes. Si las actividades se recalculan durante la preparación, se pide revisar el período de nuevo. Un fallo de envío conserva el formulario disponible para reintentar.

## Jornada y seguimiento desde Flutter

Los avisos técnicos de Flutter abren el registro exacto que identifica SIGGY mediante `subject_id`. Desde una devolución, el facilitador ve la observación y puede corregir el mismo documento o ejecución. **Mi jornada** consulta los proyectos técnicos autorizados y muestra ejecuciones pendientes después de la visita, devoluciones y documentos que vencen hoy o ya vencieron, aunque la visita se haya realizado en otra fecha. Aplica la hora local de Cartagena y la cobertura de los reportes semanales. La agenda del día sigue disponible si falla la consulta de pendientes.

Flutter aplica los responsables de revisión configurados en SIGGY para capacitación y consultoría. Los adjuntos locales reutilizan su ruta privada al reintentar y recuperan la referencia si el contenido compartido coincide. La agenda de ambos clientes usa Cartagena para la fecha y la hora visibles y conserva el instante en UTC al sincronizar.

En la vista diaria, **Mi jornada** reúne las visitas asignadas a la cuenta para la fecha seleccionada; desde el detalle se abren las indicaciones, la ruta y el expediente técnico. El expediente muestra entregables y documentos devueltos, y permite registrar una novedad sobre una actividad asignada. Esa novedad utiliza el comando `issue` existente del proyecto: se confirma en el servidor con la revisión vigente y aparece en el seguimiento de SIGGY. No es un chat ni una notificación push.

El perfil consulta la cola real de cambios de agenda y empresas de la cuenta y permite reintentarla. Los borradores técnicos permanecen separados y se gestionan en cada proyecto. El formulario técnico también permite conservar archivos seleccionados en el dispositivo: se muestran como pendientes y, al presentar el documento con una versión actualizada, se suben antes de confirmar el registro. Si falla una subida, el archivo queda disponible para volver a intentarlo; no se envía una referencia local al servidor. El perfil muestra la cantidad de archivos técnicos locales y remite a su borrador para enviarlos. Cada archivo admite hasta 20 MB, pero el espacio disponible o el límite de almacenamiento del navegador pueden ser menores. Al borrar los datos de la aplicación también se pierden los borradores y archivos que no se hayan compartido.

Las cuentas muestran un resumen por estado y su exportación CSV solicita una ubicación real para guardar el archivo. El panel de conexión web verifica también si la cuenta continúa activa. Estas comprobaciones locales no sustituyen la revisión de permisos, sincronización y recordatorios en dispositivos y servicios reales.

## Actualización: cotizaciones aceptadas y planificación técnica

Las migraciones locales `20261202000001` y `20261202000002` crean una solicitud marcada `technicalPlanning` al aceptar una cotización y requieren una cuenta activa vinculada para compartir una nueva asignación técnica. SIGGY conduce esas solicitudes a Línea B · Técnica. Flutter conserva la marca en su bandeja y explica que la asignación se realiza en SIGGY; no intenta agendarla como solicitud ordinaria. La marca es metadato de la solicitud y no se envía como columna de `calendar_events`. Las solicitudes antiguas sin esa marca siguen usando el RPC compartido ordinario.

La revisión local incluye la suite Flutter, los contratos SQL aislados y el recorrido entre SDK. La presencia de las migraciones en el repositorio no confirma que estén aplicadas en Supabase. Falta validar las versiones desplegadas, el acceso con cuentas reales y el recorrido entre dispositivos.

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

## Control de versiones de campo

Al publicar un plan desde Agenda, la web devuelve la revisión del informe que vio Operaciones en `report_revision`. Si el facilitador lo envió o lo editó después de esa consulta, la publicación se detiene hasta actualizar y revisar. Una web anterior deberá actualizarse para cambiar planes con informe vigente. Publicar una revisión deliberada invalida la lectura y el informe anteriores.

Las cuentas nuevas basadas en un plan individual envían plan_revision además de field_revision cuando hay informe. La migración 20261221000007_field_revision_checks.sql comprueba la versión del plan antes de completar los datos de la cuenta. Los clientes anteriores que omiten la versión siguen sujetos a las validaciones previas. Las referencias event_id y evento_id deben coincidir cuando llegan juntas. El servidor rechaza la republicación de un plan vigente idéntico y conserva sus lecturas e informes.

En Flutter, una lectura solo se confirma tras la respuesta de SIGGY. Un conflicto de versión detiene el reenvío automático y permite contrastar la copia local con el informe remoto cuando hay conexión. Verifica el flujo con dos dispositivos antes de activar la actualización para el equipo.

## Reparto de una visita en Lúdica y tareas de Técnica

En Lúdica, guardar el plan de equipo actualiza las fichas previstas de la solicitud pendiente. En Por agendar, Flutter busca cada ficha en el directorio y conserva el orden sin duplicados. El titular queda en assigned_worker_id y los apoyos en co_workers. Si falta una cuenta activa o la línea no corresponde, revisa el equipo en SIGGY y actualiza la bandeja. Los proyectos de Técnica conservan su propia planificación. En el expediente móvil se ven las instrucciones de cada asignación autorizada incluso al abrir el proyecto sin seleccionar una visita.

Agendar da acceso a la visita. Para entregar las instrucciones, minutos, tarifa y transporte de Lúdica, Operaciones o Dirección debe publicar el plan de cada persona. En Campo y cobros abre la fecha y revisa Mi tarea. Confirmar lectura solo corresponde a esa versión. El transporte previsto no se suma a la cuenta sin autorización y registro del gasto. En Técnica, el cobro se basa en la ejecución reconocida.

Para reproducir la prueba sin usar cuentas reales, define SIGGY_FIELD_BRIDGE=1 en ambos procesos. Desde SIGGY ejecuta node scripts/check-technical-db.cjs para generar tmp/verification/field-pair.json en la base aislada. Desde el repositorio hermano de Flutter ejecuta flutter test --no-pub test/web_flutter_connection_test.dart test/technical_journey_test.dart. Se usan las respuestas SQL de titular y apoyo con transporte HTTP local simulado. El ensayo no mide entrega de notificaciones ni la red de un teléfono.


### Buzón y agenda web

En SIGGY, abre Sugerencias desde el botón de escritorio o el menú móvil. En el calendario, usa el botón de sugerencias. Elige el apartado y la acción.

- **Sugerir mejora** envía un mensaje privado en SIGGY. La cuenta de desarrollo recibe el aviso en su buzón y puede contestar en el mismo hilo.
- **Reportar fallo** prepara el apartado y el texto para WhatsApp. La persona revisa el mensaje y confirma el envío en WhatsApp. El fallo no se duplica en el buzón. Evita datos privados y contraseñas.
- La función `suggestion_chat` recibe la identidad de la sesión. El destino se configura en `suggestion_destination`. El contacto de WhatsApp se entrega a cuentas activas que abren el buzón, sin incluirlo en los archivos públicos.

Para publicar en el mismo origen autorizado, compila el calendario desde su proyecto con `flutter build web --no-pub --no-wasm-dry-run --base-href /calendario/ --no-web-resources-cdn`. Copia el contenido público de build/web en tmp/calendar-release de SIGGY antes de desplegar con npm run deploy:cloudflare. El despliegue valida la ruta y el proyecto Supabase. El Worker habilita la base local y WebAssembly únicamente en la página de arranque del calendario. La aplicación principal conserva sus cabeceras y el servidor conserva los orígenes autorizados.

Las cuentas activas de Técnica, Operaciones y Gerencia pueden asignar horas disponibles de una actividad planeada. Una cancelación conserva las horas ya reconocidas. El personal consulta sus propias visitas y pendientes desde la agenda. Al confirmar una versión del plan se cierra el aviso de esa persona y esa versión.
