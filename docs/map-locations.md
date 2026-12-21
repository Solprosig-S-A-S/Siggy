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

El municipio debe coincidir con una zona real registrada. Si el nombre geográfico difiere del catálogo, confirma el municipio utilizado por la operación. Un cambio de lugar queda pendiente de revisión económica antes del despacho.

## Presupuesto de transporte en Cartagena

En **Cotizador → Ubicación y transporte → Estimar transporte → Cuota diaria**, Operaciones o Dirección selecciona el tipo de recorrido, la cantidad de vehículos, los trayectos diarios y los días. El estimador está junto al mapa de la actividad y registra el importe en la matriz. La referencia inicial es **$50.000 COP por vehículo al día** para dos carreras urbanas habituales. Puedes usarla antes de definir el punto exacto. Si el destino ya está identificado como Mamonal, se sugiere su referencia industrial.

| Tipo de recorrido | Por trayecto | Por día con dos trayectos | Referencia usada para presupuestar |
| --- | ---: | ---: | --- |
| Urbano corto | $15.000 | $30.000 | El decreto fija $12.250 de Centro a Manga o Bocagrande. inDrive publica de $10.000 a $15.000 de la Ciudad Amurallada a San Felipe. |
| Urbano habitual | $25.000 | **$50.000** | El decreto fija $18.250 de Centro a Nuevo Bosque, $23.500 a Los Alpes y $25.500 a El Recreo. Es una referencia de presupuesto de SIGGY. |
| Urbano extendido | $35.000 | $70.000 | El decreto fija $30.600 de Centro a La Boquilla o El Pozón. El trayecto Aeropuerto–Bocagrande, de $34.400, sirve como comparación, aunque para el aeropuerto se consulta el precio específico. |
| Mamonal o Pasacaballos | $50.000 | $100.000 | El decreto fija $47.300 desde el Centro a la zona industrial y $51.600 desde la Terminal. |

Son importes internos de presupuesto de diciembre de 2026, elegidos a partir de tarifas por zona y referencias de mercado. El taxi regulado tiene un recargo nocturno de $1.100 por carrera entre las 7 p. m. y las 5 a. m. En mayo de 2026, un usuario de DiDi reportó unos $9.000 de Manga al Centro fuera de hora pico y $29.000 del aeropuerto a Manga. En diciembre de 2024, El Universal documentó una cotización de inDrive de $24.000 para un desplazamiento que el usuario solía pagar a $12.000. Son observaciones puntuales. Uber indica que el precio de UberX depende del punto y de las condiciones del viaje. [Decreto 0051 de 2026, págs. 3, 6–9, 11–12 y 20](https://www.transitocartagena.gov.co/links/decretos_resoluciones/DECRETO%20%20No%200051-FEB%20%20%20-20-2026.pdf) · [Alcaldía de Cartagena](https://www.cartagena.gov.co/noticias/distrito-fija-nuevas-tarifas-para-el-servicio-publico-taxi-cartagena) · [Uber en Cartagena](https://www.uber.com/global/es-es/r/cities/cartagena-de-indias-bolivar-co/) · [inDrive Cartagena](https://indrive.com/es-co/cities/cartagena-de-indias) · [Foro r/cartagena](https://www.reddit.com/r/cartagena/comments/1toleq2/ubers_in_cartegena_getting_from_the_airport_to_el/) · [El Universal](https://www.eluniversal.com.co/cartagena/2024/12/28/plataformas-de-transportes-cobrando-el-doble-usuarios-se-quejan/)

**Estimar transporte** abre **Por ruta**. En el mismo mapa se seleccionan **A · Salida** y **B · Llegada** por dirección, ubicación actual o pulsación en el mapa. La búsqueda cubre Cartagena aunque el mapa esté centrado en el primer punto. La llegada es el lugar de la actividad y respeta su bloqueo cuando ya está agendada. **Calcular ruta por carretera** obtiene distancia y duración de cada tramo. Si el proveedor devuelve el trazado, SIGGY comprueba que sus extremos correspondan a los puntos elegidos. Elige **Solo ida** o **Ida y regreso** antes de calcular. Si cambias a ida y regreso después de calcular la ida, vuelve a calcular para obtener ambos sentidos. Los datos de los tramos se resumen antes de aplicar el costo. Usa **Ajustar tarifas y ruta** para modificar las referencias. Si el proveedor falla, **Usar cuota diaria** permite cambiar de método. El cambio conserva vehículos, días, cantidad de trayectos y cargos diarios. La cuota diaria no equivale a una ruta medida. Si cambia un punto, se borran las medidas, los precios y los cargos diarios de esa ruta. Si el proveedor solo encuentra un sentido al recalcular, el otro conserva únicamente las medidas ingresadas a mano. Puedes completar el dato faltante desde Google Maps. SIGGY precarga su referencia para tramos urbanos con ambos puntos identificados en Cartagena. Clasifica como corto hasta 5 km y 20 minutos, habitual hasta 10 km y 35 minutos, y extendido hasta 20 km y 60 minutos. La clasificación usa la distancia y el tiempo antes de redondear lo que se muestra en pantalla. Fuera de esos límites se requiere un precio consultado.

En **Por ruta → Taxi de Cartagena** puedes seleccionar una ruta oficial de 2026 si coinciden ambos extremos. Confirma los dos sectores antes de aplicar el valor, incluso si el mapa solo tiene coordenadas. Si los nombres de los sectores identificados contradicen la ruta, SIGGY pide elegir otra ruta o ingresar el precio consultado. Cada carrera conserva su precio exacto y el recargo nocturno se aplica al tramo marcado. Por ejemplo, Centro–Mamonal son $47.300 de día y $48.400 de noche. El decreto publica $51.600 desde la Terminal de Transporte, con un origen distinto. Aeropuerto–Centro también distingue el Centro y Getsemaní ($20.200) de la zona hotelera del Centro Histórico ($24.300). [Decreto 0051, págs. 9, 11 y 20](https://www.transitocartagena.gov.co/links/decretos_resoluciones/DECRETO%20%20No%200051-FEB%20%20%20-20-2026.pdf)

**Tarifario Alto Bosque** usa el catálogo interno de SOLPROSIG. Su estimación para Mamonal parte de $35.000 por tramo diurno. La cuota diaria genérica para Mamonal y Pasacaballos reserva $50.000 por tramo cuando todavía no se conoce la portería ni el horario. Si Operaciones escribe el precio consultado de una carrera, ese valor es final para el cálculo y se conserva al desactivar y volver a activar el regreso. Cada peaje adicional se registra cuando la ruta pasa por la estación y el proveedor lo cobra por separado. La estimación histórica por proximidad no determina el cruce de un peaje. [Tarifas y estaciones, Resolución 20263040027835 de 2026](https://sidn.ramajudicial.gov.co/SIDN/NORMATIVA/TEXTOS_COMPLETOS/5_DECRETOS/DECRETOS%202026/Decreto%200785%20de%202026.pdf#page=7)

Para confirmar una carrera, consulta **UberX**, **inDrive en carro**, **DiDi Express** o el **taxi regulado** para el punto de recogida, destino y horario. Registra el precio de cada sentido por separado. Para una ruta específica de Mamonal, utiliza el precio de la portería exacta. Si el mapa solo muestra coordenadas, activa **Zona industrial, aeropuerto o viaje fuera de la ciudad**. [Estimador de Uber](https://www.uber.com/co/es/price-estimate/) · [Tarifas de inDrive](https://indrive.com/es-co/help/passengers/how-fares-are-calculated) · [Ayuda de DiDi](https://web.didiglobal.com/co/centro-de-ayuda/pasajero/)

Operaciones y Dirección pueden abrir **Historial de precios** en cada tramo para registrar un precio consultado de UberX, inDrive o DiDi Express. Guarda el precio de la carrera sin cargos registrados por separado. Se puede registrar fuera del promedio o cambiar después entre **Excluir** e **Incluir**. El promedio usa todos los precios incluidos de los últimos 90 días para el mismo proveedor y sentido, con una tolerancia de hasta 0,002° en cada coordenada. La lista se recorre en páginas de 50. Con al menos tres precios incluidos, **Usar promedio** aplica la referencia al tramo. Cada cuenta puede guardar el mismo importe una vez al día por ruta exacta y proveedor. El estimado que resulta del promedio se identifica en la partida. El historial compartido requiere las migraciones `20261210000001` y `20261210000002`.

La cuota diaria suma el valor de los trayectos y los cargos identificados por vehículo al día. La modalidad por ruta suma el importe de la ida, el regreso si aplica y los cargos diarios por vehículo. Ambas multiplican este subtotal por los días y los vehículos. Por ejemplo, dos trayectos de $25.000 y $2.500 de cargos diarios dan $52.500 por vehículo al día. Para tres días y dos vehículos, la matriz registra dos unidades de $157.500 y un total de $315.000 COP. La partida entra como estimada y requiere confirmar su costo y después el presupuesto. Al guardar una cotización con matriz, el costo se vuelve a calcular a partir de sus partidas. Cuando se fija el primer destino, se cambia o se quita, el sistema retira el importe de la partida vinculada y conserva la cantidad y la salida registrada para volver a cotizar.

En **Matriz de presupuesto → Facilitadores y personal**, Operaciones o Dirección indica la tarifa estándar por hora de la cotización y el número de personas de cada perfil. Las partidas nuevas usan la duración de la actividad. Cada perfil puede tener minutos o tarifa propios. SIGGY multiplica la tarifa por los minutos por persona y divide por 60, redondea el costo por persona al peso y multiplica por la cantidad. Si cambia una tarifa o duración vinculada, se recalcula el costo y se requiere nueva revisión. Los importes fijos de partidas históricas admiten **Desglosar por hora**. Las tarifas quedan en el presupuesto interno.

Las opciones de presupuesto muestran la cantidad, las horas por persona, la tarifa aplicada y el subtotal de personal. Si falta la tarifa, el precio queda parcial. Al comparar o cargar una opción, se conserva el transporte registrado desde el mapa y se incluye en su precio. La validación en base de datos del costo por hora requiere la migración `20261210000003`.

Una vez aceptada la cotización, **Preparación de cotizaciones aceptadas** muestra el costo y las partidas de transporte a Operaciones y Dirección. El total procede de la versión aceptada y queda disponible al volver a abrir un plan guardado. La base compara el costo aprobado con la suma de las partidas al guardar una matriz confirmada. Si una versión histórica tiene importes que difieren o una partida asociada a otro destino, Logística muestra un aviso de revisión. La migración `20261209000003_quotation_logistics_transport.sql` activa estas comprobaciones. En **Técnica → Alcance y condiciones**, quien tiene acceso al presupuesto operativo ve el subtotal de esas partidas. Antes de emitir los PDF, despachar y crear un proyecto desde una cotización con matriz, el servidor comprueba también la base gravable, el margen, el IVA y el total. El PDF económico conserva los centavos cuando corresponden y presenta el subtotal de transporte de la matriz.

### Alto Bosque y Mamonal

Se usó el Parque Alto Bosque como salida y dos puntos públicos de referencia en el corredor de Mamonal. Las distancias y duraciones son rutas en carro por la red vial, consultadas el 9 de diciembre de 2026 con OSRM. Los tiempos corresponden al perfil del motor y pueden cambiar con el tráfico y la portería. [Parque Alto Bosque, EPA](https://epacartagena.gov.co/web/wp-content/uploads/2022/10/INFORME%20DE%20GESTI%C3%93N%201%20de%20julio%20al%2015%20de%20septiembre%202021.pdf#page=19) · [Puntos en Mamonal, EPA](https://epacartagena.gov.co/web/wp-content/uploads/2025/08/INFORME-DE-GESTION-DE-INVERSION-A-JUNIO-30-DE-2025-%20EPA%20CARTAGENA.pdf#page=118) · [Datos © OpenStreetMap contributors](https://www.openstreetmap.org/copyright) · [Mejorar el mapa](https://www.openstreetmap.org/fixthemap)

| Referencia en Mamonal | Ida | Regreso | Ruta de ida en carro |
| --- | ---: | ---: | --- |
| Km 3 · Transporte del Caribe | 7,17 km / 16 min | 6,21 km / 14 min | [OpenStreetMap](https://www.openstreetmap.org/directions?engine=fossgis_osrm_car&route=10.3958333%2C-75.52%3B10.359107%2C-75.505031) |
| Polideportivo Mexichem | 12,11 km / 21 min | 12,00 km / 21 min | [OpenStreetMap](https://www.openstreetmap.org/directions?engine=fossgis_osrm_car&route=10.3958333%2C-75.52%3B10.328728%2C-75.504651) |

En diciembre de 2022, un representante de conductores de inDrive reportó $30.000 COP para una carrera habitual hacia Mamonal y $40.000 con los trancones. El artículo no identifica un origen o una portería para esos importes. Uber publicó en 2016 un recargo histórico para Mamonal sobre tiempo y distancia. Las dos referencias ayudan a explicar por qué conviene cotizar este corredor por acceso y horario. Para confirmar el presupuesto usa una consulta reciente en cada sentido. [El Universal](https://www.eluniversal.com.co/cartagena/2022/12/22/por-las-nubes-quejas-por-costos-de-indriver-en-temporada-navidena/?outputType=amp) · [Uber, publicación de 2016](https://www.uber.com/co/es/newsroom/nuevas-tarifas-en-cartagena/)

La consulta automática requiere desplegar la función `transport-route` y configurar `OSRM_ROUTING_URL` en Supabase con un servicio HTTPS compatible con [OSRM](https://project-osrm.org/docs/v26.6.1/http), habilitado para uso comercial y con cobertura vial en Cartagena. La función envía únicamente ambos puntos al proveedor al pulsar el botón. Los tiempos del motor representan el perfil de conducción configurado. Si el proveedor aún no está activo, los enlaces de Google Maps y la entrada manual siguen disponibles.

## Proveedores

En **Ubicación y transporte** del cotizador, la búsqueda de la actividad, la salida y la llegada se limita a Cartagena y sus alrededores. El mapa abre centrado en Cartagena. Desplazarlo o cambiar el zoom conserva el área de búsqueda. Puedes marcar manualmente un punto para servicios fuera de la zona.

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
