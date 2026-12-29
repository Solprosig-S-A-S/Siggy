# Cantidades de Lúdica y presupuesto

Guardar cantidades conserva el presupuesto, los importes y la asignación registrados. El presupuesto queda pendiente de revisión. La cuenta con Operaciones y Lúdica puede editar cantidades y revisar los costos en la misma sesión. Si la versión cambia, vuelve a abrir el borrador antes de guardar.

# Conexiones, borradores y emisión

La portada mantiene su diseño. El acceso ahora requiere una cuenta real habilitada por administración; consulta [Usuarios y permisos](access-control.md) para activar el login y las solicitudes.

## IA

Todas las llamadas de generación, análisis de archivos y embeddings usan el mismo gateway. En desarrollo, Vite atiende `/api/gemini` y lee `GEMINI_API_KEY` desde `.env.local`. El navegador no recibe la clave. Tanto el gateway local como `gemini-gateway` comprueban la sesión de Supabase y el registro de accesos activo antes de procesar la petición.

El modelo principal es `gemini-3.5-flash-lite`. Si no está disponible, agota la cuota o supera el tiempo de espera, se intenta `gemini-3.8-flash`. Si el respaldo no existe, se conserva el error original. La generación admite 45 segundos por modelo y la revisión de soportes 15 segundos. En producción hay que publicar las funciones que importan el gateway para activar los cambios.

## Conservación y sincronización

El borrador activo, incluidos los parámetros incompletos y las imágenes, se conserva en IndexedDB por cuenta y perfil. Se recupera al abrir la web con esa identidad. Los datos anónimos de versiones anteriores permanecen intactos y no se asignan automáticamente a quien inicie sesión. El estado bajo la barra del cotizador distingue guardado, recuperación y errores de almacenamiento.

Los archivos pendientes se guardan como binarios en IndexedDB. `local-files-sw.js` permite abrirlos después de recargar desde su enlace local estable. Son accesibles solo en el mismo navegador y origen; no equivalen a una copia compartida. No borres los datos del sitio antes de sincronizarlos.

En **Conexiones → Sincronizar pendientes** se reintentan las subidas y después los registros de PILA, evidencias y cotizaciones. Nunca se envía un enlace local como si fuera un documento disponible en Supabase.

El perfil **Línea A · Lúdica** puede registrar partidas y cantidades en **Cotizador → Cantidades para cotizar**. **Guardar borrador para Operaciones** lo deja disponible con el mismo consecutivo en el historial compartido. Operaciones o Dirección abre ese borrador y completa costos en la matriz. Una corrección de cantidades requiere volver a confirmar el presupuesto. El guardado compara la versión abierta con Supabase para evitar que dos cuentas se sobrescriban. El flujo requiere la migración `20261204000003_ludica_quotation_handoff.sql` antes de publicar la interfaz que la usa.

Cuando Operaciones o Dirección cambia la línea de un borrador, el guardado conserva el consecutivo, las cantidades de origen y la versión abierta. El cambio exige revisar el presupuesto bajo la nueva línea. El cálculo del cotizador conserva centavos como PostgreSQL. Antes de emitir un PDF o despachar, el servidor recalcula el total a partir de las partidas confirmadas y comprueba que coincida con los importes guardados.

## PDF y correo

El PDF local y el remoto usan `supabase/functions/_shared/pdfCompiler.ts`: misma paginación, imágenes y codificación de caracteres españoles. Los documentos incompletos no se rellenan con empresas, tarifas ni proveedores de ejemplo.

El editor por páginas comparte las medidas y posiciones del PDF. Permite mover textos e imágenes, cambiar tamaño y tipografía, ajustar el ancho, añadir cuadros libres y páginas, y deshacer o restaurar. Los ajustes se guardan con la propuesta, sin una columna adicional de base de datos. Despliega también `render-pdf` para que los envíos desde Supabase apliquen esta versión del diseño. Consulta [Editor del PDF](document-layout.md).

El correo requiere `RESEND_API_KEY` y `RESEND_FROM`, con un remitente verificado en Resend. Cada entrega se guarda en `cotizaciones.dispatch_receipts`, separada de la aprobación del cliente. Los reintentos de la misma versión no repiten destinatarios confirmados. Un envío parcial se comunica como parcial.

## Estado del despliegue

La [verificación del 26 de noviembre de 2026](verification-2026-11-26.md) confirma 43 migraciones remotas de las 44 locales y 12 funciones activas en su versión anterior. Falta aplicar la migración de seguridad 20261125000001 y desplegar después las funciones actualizadas. La configuración privada de despliegue está presente. Quedan pendientes el flujo autorizado de bodega/custodia para facilitadores, la publicación del frontend revisado, la alineación de Auth, el correo y las pruebas con los demás perfiles y Flutter. No se hicieron cambios remotos ni se enviaron correos durante esa revisión. Para despliegues posteriores, configura las variables privadas de `.env.example` y ejecuta:

```text
npm run deploy:supabase
```

El comando enlaza el proyecto, consulta las migraciones pendientes, las aplica, configura los secretos y despliega las funciones. Se detiene si el historial remoto difiere; no ejecuta reparaciones automáticas.

La migración de buckets se renombró a `20261026000005_storage_buckets.sql` para eliminar la versión duplicada `20261026000002`. Si la base ya registró aquella versión, compara el historial remoto antes de aplicar: el script no supone cuál de los dos archivos se ejecutó.

La migración `20261030000001_dispatch_receipts_and_past_dates.sql` añade los comprobantes de entrega y bloquea también en la base las fechas anteriores al día actual de Bogotá.

Las migraciones `20261030000002_verified_users_and_access.sql` y `20261030000003_access_requests.sql` añaden el registro de permisos, las restricciones de datos y las solicitudes públicas con revisión administrativa. No crean un administrador predeterminado. La configuración de invitaciones y la primera cuenta administrativa se completan según [Usuarios y permisos](access-control.md).

`20261030000004_complete_workflow_guards.sql` añade las proyecciones de cotizaciones por perfil, el guardado autorizado, la comprobación de PILA al confirmar agenda, las referencias verificadas de evidencias y la recuperación de aprobaciones interrumpidas. El frontend actualizado requiere esta migración antes de compartirse.

`20261030000005_coordinate_locations.sql` conecta el punto seleccionado en el mapa con la propuesta, la solicitud por agendar y el calendario. Después de programar, los cambios de lugar se realizan desde la agenda y actualizan la propuesta. Consulta [Ubicaciones de actividades](map-locations.md) para los proveedores, las coordenadas y el funcionamiento de las sugerencias.

`20261030000006_mobile_calendar_enums.sql` y `20261030000007_shared_flutter_calendar.sql` alinean el calendario Flutter con esta misma tabla y registro de usuarios: identidad Auth separada de ficha/PILA, coordenadas y propuesta conservadas, estado `on_site`, políticas compartidas y Realtime. Estas migraciones figuran en el historial remoto. Falta confirmar la distribución actualizada de Flutter y verificar la integración entre dispositivos en el servidor real. Véase el contrato y los pasos de activación en [Calendario Flutter compartido](map-locations.md#calendario-flutter-compartido).

Los cambios de logística y tarifas solo se muestran como confirmados después de una escritura remota que devuelve el registro actualizado. Si otra persona cambió el mismo dato, se pide actualizar antes de sobrescribirlo. El formulario conserva la tarifa escrita cuando falla su guardado. La reindexación solo cuenta fichas cuya escritura fue confirmada por Supabase.

En **Conexiones → Comprobar conexiones** se consulta la configuración del gateway y las estructuras necesarias de Supabase. No consume una generación ni envía correo.
