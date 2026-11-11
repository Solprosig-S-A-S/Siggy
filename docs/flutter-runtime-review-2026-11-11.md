# Flutter: revisión funcional y lógica · 11 de noviembre de 2026

Proyecto revisado: `02_CalendarioSolprosig`, junto a SIGGY. Los cambios se aplicaron directamente a su código. No se modificaron cuentas ni datos operativos remotos, ni se ejecutaron migraciones o despliegues.

La revisión posterior de [conexión web–Flutter](web-flutter-connection.md) amplía estos 57 casos iniciales a 65 pruebas y comprueba el recorrido de una fila entre ambos SDK y PostgreSQL aislado. Incluye la bandeja compartida, la recuperación tras fallos de conexión y la migración adicional necesaria para activarla.

## Fallos corregidos

| Situación | Comportamiento corregido |
| --- | --- |
| Cambiar de mes o cerrar sesión mientras una consulta seguía pendiente. | Las consultas conservan la cuenta y la revisión de pantalla que las inició. Una respuesta antigua no sustituye el mes nuevo ni repuebla una sesión cerrada. Un fallo de autenticación antiguo tampoco borra una cuenta nueva. |
| Una lectura antigua terminaba después de un guardado. | La consulta se repite al detectar cambios confirmados. La escritura atómica de caché vuelve a comprobar la revisión: no borra trabajo recién guardado aunque después se pierda la conexión. Los reintentos de lectura tienen un límite. |
| Consultar febrero borraba la copia disponible de enero; las escrituras simultáneas perdían registros. | Se actualiza solo el intervalo y la persona consultados, conservando los demás meses. Las modificaciones de caché y los reconocimientos de la cola se serializan por cuenta y clave. |
| Un rechazo del servidor se presentaba como éxito desde caché o un error quedaba invisible. | Los rechazos de permisos y de esquema se muestran. Ante un fallo de transporte, la copia local se identifica con un aviso visible y deja de anunciar sincronización en vivo. El aviso se puede cerrar o actualizar. |
| Un fallo local posterior hacía parecer fallido un guardado ya confirmado. | Se conserva la respuesta canónica del servidor y se informa del problema local sin volver a crear la actividad. |
| La agenda podía omitir registros después de los primeros 1000. | La consulta de fechas pagina los resultados con un orden estable. El flujo de cambios vuelve a consultar el intervalo; su instantánea inicial sin filtros no reemplaza los datos de la agenda. Se prueba un intervalo con 1005 visitas. |
| Abrir una actividad sin ARL rompía el desplegable. | Se admite ARL vacía y se conservan valores existentes distintos de los sugeridos. Crear una actividad no asigna Sura por defecto. |
| Editar reconstruía la actividad sin todos sus datos. | Se conservan versión esperada, autor original, recurrencia, serie, notas de ubicación, cancelación, acompañantes y datos de contacto y NIT de la empresa. La actualización exige la versión vigente. |
| Elegir otra sede podía conservar las coordenadas anteriores o modificar la empresa equivocada. | El autocompletado selecciona el objeto y su identificador, muestra nombre y dirección y distingue empresas con el mismo nombre. Una sede sin coordenadas exige seleccionar el punto real; no hereda el anterior. |
| Reintentar podía duplicar actividades o esconder parte de una serie creada. | El editor conserva el identificador de su borrador. Las repeticiones usan identificadores estables y muestran cada visita confirmada y el número pendiente. Un identificador ya existente solo se reconoce como reintento si coincide el contenido enviado; una solicitud distinta se rechaza. |
| Un movimiento fallido generaba un deshacer; un deshacer fallido se perdía. | Se registra el movimiento después de confirmarse y se conserva la opción de deshacer hasta completarla. Se comprueban versión y permisos. Se rechazan intervalos invertidos. |
| Limpiar filtros ocultaba las categorías técnicas y quitaba el filtro personal del facilitador. | Se restauran todas las categorías y se conserva el alcance personal del trabajador. Las visitas canceladas no generan conflictos de agenda. |
| El widget mostraba visitas antiguas o finalizadas como pendientes. | Se excluyen visitas pasadas, completadas y canceladas. Su actualización no puede restaurar información de la cuenta anterior. Los datos ausentes no se sustituyen por una dirección o un contacto inventados. |
| La bandeja creaba avisos ficticios y compartía datos entre sesiones. | No se crean avisos de demostración. La bandeja, sus lecturas y sus recordatorios se separan por cuenta. Cerrar sesión limpia las vistas y los trabajos pendientes conservan una comprobación de identidad. El botón de prueba crea un aviso explícitamente identificado como prueba local. |

## Comprobaciones ejecutadas

- `flutter test --no-pub --timeout 60s`: **57 pruebas aprobadas**, incluyendo las existentes de cobros, inventario, logística, fechas, contrato compartido y planificación técnica.
- Las pruebas nuevas recorren el controlador, repositorio, almacenamiento y SDK de Supabase instalado. El transporte HTTP es simulado y está aislado: ninguna solicitud de esas pruebas llega al proyecto remoto. Los cambios en tiempo real se prueban como señales controladas, sin abrir una conexión externa.
- Dos pruebas interactúan con el formulario real: editar y recuperar la versión confirmada; seleccionar sedes con el mismo nombre, rechazar una ubicación sin punto y conservar las identidades y los contactos correctos. Las pruebas del editor técnico continúan cubriendo tarifa, cancelación y horario de Colombia.
- Las pruebas de inventario antiguas esperaban equipos y préstamos ficticios. Se sustituyeron por casos de inventario vacío, lectura por QR de una respuesta explícita, rechazo sin sesión, validación de batería y solicitudes de custodia con persona y visita verificadas. Esas pruebas del cliente comprueban las solicitudes y respuestas; los triggers de inventario se comprueban aparte en PostgreSQL aislado.
- `flutter analyze --no-pub --no-fatal-infos`: **sin errores ni advertencias**. Quedan 337 diagnósticos informativos de estilo y APIs deprecadas; no equivalen a una limpieza total del código.
- `flutter build web --no-pub --no-wasm-dry-run`: compilación local de la app en `build/web`.

Las pruebas de controles sustituyen las fuentes con una fuente local del SDK para evitar descargas. No son una revisión visual de la tipografía o de todos los tamaños de pantalla.

## Lo que todavía no está acreditado

1. **Supabase real y dos dispositivos.** Falta aplicar y verificar el historial remoto y las funciones con cuentas autorizadas, y comprobar cambios entre SIGGY y un teléfono. El SDK con HTTP aislado no acredita políticas remotas ni entrega de eventos por WebSocket.
2. **Notificaciones del sistema y segundo plano.** El entorno de pruebas no implementa el canal nativo de notificaciones; el aviso dentro de la app sí está cubierto. El método actual comprueba recordatorios al ejecutarse y no acredita una alarma que despierte la aplicación cerrada a la hora prevista. El flujo técnico sigue sin envío push. Esto necesita implementación o validación específica en Android/iOS según el comportamiento requerido.
3. **Prueba visual en dispositivo y navegador.** La compilación y las interacciones de formularios no garantizan la apariencia de todas las pantallas, permisos de GPS, apertura de aplicaciones externas o comportamiento del widget de Android.
4. **Formatos oficiales.** Siguen pendientes los formatos y reglas de negocio que se acordó recibir; no se sustituyen por formatos oficiales inventados.

Los originales modificados se conservan en `05_Siggy/tmp/calendar-integration/before`. El aplicador comprueba rutas y hashes antes de copiar archivos revisados. El contrato común de visitas, cobros y custodia se documenta en [facilitator-calendar-contract.md](facilitator-calendar-contract.md).
