# Ubicaciones de actividades

El cotizador y la agenda usan el mismo selector: **Leaflet con cartografía OpenStreetMap**. Escribe al menos tres caracteres para ver sugerencias de lugares, selecciona una y el mapa se centra en sus coordenadas. Puedes ajustar la entrada arrastrando el marcador, hacer clic en el mapa o pegar latitud y longitud. La ubicación del dispositivo solo se consulta al pulsar su botón.

No se asigna ningún marcador por defecto. La vista inicial de Colombia sirve para navegar y no se guarda como lugar de la actividad. El nombre y el municipio pueden confirmarse por separado. Las coordenadas son el punto seleccionado; consultar una dirección cercana no lo desplaza ni certifica que allí exista una entrada concreta.

## Datos y conexión con la agenda

- Las propuestas guardan `activity_location`: latitud, longitud, nombre, municipio y origen de la selección.
- La solicitud por agendar transporta ese mismo objeto. El formulario del calendario lo recupera y permite ajustar el punto.
- La agenda conserva `latitude`, `longitude` y `activity_location`. La base normaliza el punto y rechaza coordenadas inválidas o ausentes en actividades nuevas que no estén canceladas.
- Una actividad vinculada actualiza la ubicación de su propuesta dentro de la misma transacción. Después de agendar, el punto se cambia desde el calendario; el cotizador muestra esa ubicación sin permitir una edición contradictoria.
- La copia local de la propuesta también recibe los cambios del calendario. Si no hay conexión, el evento queda en su cola de sincronización; no se anuncia como compartido.
- La agenda y el portal del facilitador abren OpenStreetMap con el marcador en esas coordenadas. Los documentos muestran el lugar y las coordenadas.

La ubicación no crea una tarifa de transporte. El municipio debe coincidir con una zona real registrada; si el nombre geográfico difiere del catálogo, confirma el municipio utilizado por la operación. Un cambio de lugar queda pendiente de revisión económica antes del despacho.

## Proveedores

[Leaflet](https://leafletjs.com/reference.html) se instala como dependencia; no se carga una biblioteca ejecutable desde un CDN. La cartografía predeterminada usa `https://tile.openstreetmap.org/{z}/{x}/{y}.png`, con atribución visible, caché normal del navegador y solicitudes de las zonas que el usuario consulta. No se implementa descarga de mapas ni precarga fuera de la vista. Consulta la [política de teselas de OpenStreetMap](https://operations.osmfoundation.org/policies/tiles/).

Las sugerencias usan [Photon](https://github.com/komoot/photon), un geocodificador de código abierto que permite búsquedas mientras se escribe. Se espera una pausa de 700 ms, se cancelan consultas antiguas, se serializan las solicitudes y se conservan hasta 100 resultados en memoria para evitar repeticiones. La instancia pública es un servicio de demostración de uso moderado, sin garantía de disponibilidad. Para mayor tráfico utiliza una instancia propia o un proveedor adecuado. **No se utiliza la API pública de Nominatim para autocompletar.** Si falla el buscador, sigue disponible la selección directa del mapa.

Las variables públicas opcionales son `VITE_PHOTON_URL`, `VITE_MAP_TILE_URL` y `VITE_MAP_ATTRIBUTION`. Las dos primeras tienen los valores anteriores por defecto. Para cartografía distinta, configura la atribución que corresponda al proveedor. Las direcciones escritas se consultan al buscador y las teselas se cargan desde el proveedor de mapas; las coordenadas del dispositivo no se consultan automáticamente.

## Activación

Aplica `20261030000005_coordinate_locations.sql` después de las migraciones anteriores y despliega el frontend actualizado junto con `render-pdf`. No se rellenan ubicaciones antiguas con coordenadas inventadas: selecciona el punto al editar esas actividades. La revisión compartida existente no se actualiza al modificar el código o compilar `dist`.

## Calendario Flutter compartido

Se adaptó el proyecto vecino `02_CalendarioSolprosig`, que configura el mismo proyecto Supabase que Siggy. Ambas aplicaciones leen y escriben **la misma tabla `calendar_events`**; no se copia una agenda a otra.

| Dato | Contrato compartido |
| --- | --- |
| Actividad | `id` UUID, estable al editar y sincronizar |
| Propuesta de origen | `consecutivo_siggy` y `cotizacion_id`, conservados en el modelo, `copyWith`, caché y editor Flutter |
| Cuenta del facilitador | `assigned_worker_id` = UUID de Supabase Auth; colaboradores en `co_workers` |
| Ficha y PILA | `facilitador_id` = UUID de `facilitadores`, separado de la cuenta móvil |
| Punto | `latitude` y `longitude`, grados decimales WGS84; nunca se intercambian |
| Datos del lugar | `activity_location`: coordenadas, `label`, `municipality`, `source` |
| Horario | ISO 8601 con zona. Flutter envía UTC y la web agenda en hora de Cartagena (`America/Bogota`). |
| Ejecución | `pending`, `scheduled`, `confirmed`, `in_progress`, `on_site`, `completed`, `cancelled` |

Flutter conserva las coordenadas del calendario al abrir navegación en Google Maps, Waze o Uber. El selector utiliza OpenStreetMap y búsquedas reales de Photon, con espera de 700 ms, caché y solicitudes serializadas. Solo centra y selecciona un resultado al elegirlo; escribir no confirma automáticamente el primer lugar. Permite señalar el mapa, introducir coordenadas y usar GPS mediante una acción expresa. Las coordenadas ausentes no se sustituyen por Bogotá o Cartagena. La distancia calculada con GPS se identifica como **distancia en línea recta**, sin prometer tiempos de conducción.

En Flutter pueden configurarse `PHOTON_URL` y `MAP_TILE_URL` mediante `--dart-define`. Con otro proveedor de teselas debe adaptarse también su atribución visible.

Los cambios remotos se reciben mediante Supabase Realtime. La web recarga los eventos; Flutter aplica el intervalo solicitado y el filtro de facilitador también a las actualizaciones del stream. Las eliminaciones conocidas en la nube dejan de presentarse como borradores locales. Los borradores web anteriores cuya sincronización se desconoce se conservan para revisión.

La edición de una ubicación compartida actualiza la propuesta en la base. Si Flutter cambia solo las coordenadas sin confirmar municipio, la base descarta el municipio anterior y exige revisión económica; no reutiliza silenciosamente una tarifa del lugar anterior.

### Acceso y guardado móvil

Flutter comprueba la sesión y `get_my_app_access`; ya no inicia con un administrador de ejemplo. La solicitud de acceso utiliza `request-access`, revisada en Dirección, sin conceder permisos por el rol enviado desde el dispositivo. La lista de usuarios procede de `get_mobile_calendar_users`. Los antiguos selectores de simulación pasan a filtrar la agenda sin cambiar la identidad autenticada. El cierre de sesión invalida la sesión real.

La caché queda separada por cuenta y rol. No se importan las antiguas cachés globales con datos de demostración. Un rechazo de permisos o validación no se convierte en un supuesto guardado local exitoso. Los editores esperan la confirmación del servidor y mantienen abierto el formulario ante un error. Los nuevos guardados móviles requieren conexión; la consulta conserva caché. La cola separada por cuenta reconoce un cambio solamente después de una escritura confirmada; no se vacía por temporizador. Las colas globales antiguas no se envían con otra cuenta.

Se retiran los eventos y directorios de ejemplo como alternativa de carga, los administradores simulados, los destinos inventados de los editores y del widget, y las temperaturas calculadas únicamente a partir de la hora. El clima aparece sin datos hasta conectar un proveedor real. Esto no borra indiscriminadamente registros operativos de una base remota.

### Despliegue de esta integración

1. Revisa el historial remoto de migraciones y aplica las migraciones pendientes en orden. `20261030000006_mobile_calendar_enums.sql` debe confirmarse antes de `20261030000007_shared_flutter_calendar.sql`.
2. La migración 07 normaliza las asignaciones demostrables, separa ficha/cuenta, alinea políticas y comprobaciones de PILA, añade campos móviles y habilita la publicación Realtime de la tabla. Los permisos proceden del registro de accesos; los roles antiguos de `profiles` no autorizan por sí solos.
3. Vincula cada ficha a su cuenta real y aprobada mediante `facilitadores.user_id`. Sin esa vinculación, no se puede entregar una agenda personal al móvil. No se deduce la identidad por coincidencia de nombres.
4. Publica la web actualizada y una nueva compilación de Flutter, junto con los servicios de accesos indicados en [Usuarios y permisos](access-control.md).

**Estado de esta entrega:** cambios de código aplicados a los dos repositorios y análisis estático realizado. Las migraciones no se han ejecutado en Supabase y no se ha publicado una nueva versión web/móvil. Queda pendiente verificar con cuentas aprobadas el recorrido real de creación, edición de ubicación, recepción móvil y actualización de estado. La compilación web normal no modifica `dist-review` ni la revisión que utiliza la jefa.
