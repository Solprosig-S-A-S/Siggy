# Línea técnica: implementación local

La corrección funcional vigente está en [Datos del proyecto y formatos oficiales](technical-project-data-model.md): los formatos definen las entidades y campos del proyecto. Se retiraron el catálogo/simulador independiente y el guardado de información previa/oferta como documentos paralelos. Las notas siguientes conservan el contexto de las entregas anteriores.

## Actualización del 18 de noviembre de 2026

Se completaron las cuatro mejoras del cierre técnico: integración de horas reconocidas con cuentas de cobro, descargas HTML/XLSX/DOCX de los seis formatos, persistencia y recarga de Información Previa y Característica de la Oferta, y generación/copia de revisión externa desde cada documento aprobado. El detalle de alcance y comprobaciones está en [Estado de cierre técnico](technical-completion-status.md).

La comprobación visual fue excluida por instrucción del usuario. El texto siguiente conserva el contexto de la entrega inicial del 10 de noviembre; sus menciones a formatos pendientes y exportación solo HTML son históricas y quedan sustituidas por esta actualización. El despliegue remoto no forma parte de esta comprobación local.

Actualizado el 10 de noviembre de 2026. Esta entrega desarrolla el proceso de la reunión en el repositorio. **No se han aplicado migraciones ni desplegado funciones en Supabase.** La activación remota se mantiene pendiente por decisión del usuario. Los formatos oficiales se incorporarán cuando se reciban.

La interpretación de la reunión está en [Proceso de la línea técnica](technical-line-process.md) y su cobertura en [Trazabilidad T01–T55](technical-line-traceability.md).

## Dónde se utiliza

En **Línea B · Técnica → Operación y proyectos** se reciben cotizaciones técnicas aprobadas o se crea un proyecto/servicio con origen ARL o provisional. No se crean clientes, personal, órdenes, tarifas ni proyectos de demostración.

El expediente tiene secciones separadas: Resumen, Órdenes de servicio, Presupuesto, Planeación y PDT, Equipo y agenda, Ejecución, Documentos, Riesgos y compromisos, Informes, Facturación y cierre e Historial. La navegación lateral y los acentos azul, violeta, verde azulado y ámbar distinguen los grupos. Los expedientes, observaciones y entradas comerciales tienen búsqueda en servidor y páginas de 25 registros, ampliables mediante «Cargar más resultados». Los filtros de estado/tipo se aplican antes de paginar; no hay un corte fijo de 500 registros. En modo local se pagina la copia disponible. Las secciones del expediente también admiten filtros por mes. La sección principal de la web conserva su diseño.

La línea también ofrece **Observaciones y alertas**, **Consultores**, portafolio, herramienta de diagnóstico y equipos. El diagnóstico existente se identifica como simulación: sus resultados no se convierten automáticamente en un diagnóstico real.

En el **Portal del facilitador → Mis proyectos técnicos**, cada persona consulta sus asignaciones y registra sus ejecuciones, documentos y aportes de informe. Puede registrar observaciones importantes sin crear un proyecto ficticio.

## Recorrido conectado

1. **Recepción:** cotización técnica aprobada, sin revisión económica pendiente, u orden/entrada provisional. Se conserva la referencia técnica de la cotización: objetivo, metodología, requisitos, entregables explícitos, horas y ubicación disponibles. No se convierten requisitos del cliente en entregables del consultor ni se copia la estructura comercial privada.
2. **Proyecto y órdenes:** servicio puntual o proyecto; varias órdenes, vigencias y niveles por expediente. Una orden puede cubrir varios meses. Canceladas y retiradas se conservan y dejan de ser ejecutables.
3. **Recurso mensual:** importe operativo autorizado, reserva y costos fijos explícitos. Dirección u Operaciones autorizan el recurso. El pago por hora del consultor, su nivel y el valor/tope de la orden son datos distintos; cambiar de persona no recalcula el precio de la orden.
4. **Planeación y PDT:** actividades generales con acciones desglosadas, requisito, hallazgo, acción, horas, entregables y plazo. Las horas administrativas y documentales se registran aunque no sean facturables. Se evita contar dos veces las horas del desglose.
5. **Asignación y agenda:** personas reales, horas, tarifa operativa, horario y ubicación con coordenadas. Es posible preparar visitas individuales repetidas en los días elegidos dentro de un mes; se comprueban todas antes de guardar el grupo. Cada visita puede exigir un tipo de documento y una fecha de entrega.
6. **Ejecución:** fecha y horas reales, resultado, avance reportado y justificación de diferencias. El director revisa las horas reconocidas y verifica por separado el porcentaje de avance técnico. Las ejecuciones aceptadas conservan sus datos; no se reescriben con otra revisión.
7. **Documentación:** actas, reportes semanales, entregables, informe final y anexos ARL, vinculados a actividad/visita/ejecución. Archivos reales y versiones; una versión aprobada se conserva y su corrección crea otra. El formato pendiente se muestra expresamente y bloquea su aprobación documental definitiva.
8. **Seguimiento:** compromisos, riesgos, observaciones, responsables, origen de la responsabilidad, fechas y acciones. Los vencimientos se calculan sobre registros reales, incluso cuando el documento esperado todavía no se ha creado.
9. **Informes:** cortes editables semanales, mensuales, bimestrales o finales, con personas realmente asignadas. Cada aporte conserva su autor; todos los seleccionados deben presentarse antes de aprobar. La aprobación congela empresa, nombre del proyecto y métricas del corte. Las ediciones posteriores no alteran esa copia aprobada.
10. **Facturación y cierre:** movimientos manuales documentados de gastos, pagos a consultores, recursos adicionales y facturas al cliente/ARL con referencia, valor y estado. Se muestran recurso, compromisos y saldos operativos; no se inventa una fórmula de utilidad. El cierre exige resolver pendientes técnicos, documentales, económicos y de revisión del cliente.

## Calendario y contrato con Flutter

Las visitas compartidas utilizan `calendar_events`, las coordenadas existentes y los identificadores `technical_workspace_id`, `technical_activity_id` y `technical_assignment_id`. La asignación y el evento usan el mismo UUID de visita. Una escritura técnica y sus cambios de calendario se confirman en una transacción; un fallo revierte ambas partes.

Los movimientos directos de agenda actualizan la asignación del proyecto, su revisión y el historial. Deben permanecer dentro de su mes, vigencia y horas autorizadas. Cambiar de mes, alcance o consultor requiere revisar la planificación desde el proyecto. No se eliminan visitas vinculadas: se cancelan con motivo. No se programan nuevas visitas en fechas pasadas. Actualizar los datos de una actividad no reinicia el estado operativo ya registrado en el calendario.

La app Flutter vecina ya incluye pantallas de proyectos, visitas, ejecuciones, documentos y revisiones conectadas al mismo contrato. También se corrigieron cuentas, custodia e identidades. El detalle está en [Facilitadores y calendario](facilitator-calendar-contract.md). Esta implementación local no demuestra una sincronización real con un dispositivo.

## Permisos

| Perfil | Alcance técnico |
| --- | --- |
| Dirección | Gestión, recurso, movimientos económicos, directorio, revisiones y cierre. |
| Operaciones | Gestión y autorización económica; revisiones técnicas/cierre cuando figura como director del proyecto. |
| Técnica | Coordinación, planificación, recurso operativo y seguimiento; revisión/cierre cuando figura como director. No recibe el detalle comercial ni las facturas al cliente. |
| Facilitador | Sus asignaciones, ejecuciones, documentos y aportes; observaciones independientes propias. Sin presupuestos, tarifas de asignación, facturas ni historial privado del equipo. |

Solo Dirección u Operaciones cambian activación, nivel o tarifa de referencia del consultor, con motivo. Nivel y tarifa no se deducen uno del otro. Las cuentas y fichas se crean por los flujos reales ya existentes. El servidor comprueba de nuevo cuenta activa, perfil, consultor habilitado y PILA del período antes de compartir una ejecución real.

El expediente completo y su auditoría no se exponen directamente por REST a cuentas autenticadas: la función verifica el acceso y devuelve la proyección de su perfil. Las notificaciones solo se consultan para su destinatario. Las funciones SQL de escritura están reservadas al servicio del servidor.

## Trabajo local, errores y conflictos

**Trabajar en este navegador** conserva los registros en IndexedDB, separados por cuenta y perfil. No constituye una asignación compartida ni dispara notificaciones de otros usuarios. Sin una conexión configurada se explica este alcance; no se anuncia sincronización en vivo.

Las órdenes de edición pendientes se guardan con revisiones. Al sincronizar, el servidor compara la versión y rechaza sobrescrituras de otro dispositivo. La recuperación del servidor conserva antes una copia local exportable; no mezcla silenciosamente dos planes diferentes. Las colas extensas se envían en bloques y mantienen lo que falte por confirmar. Se distinguen la revisión de la caché del navegador y la revisión remota.

Los archivos locales se deben sincronizar antes de compartir sus documentos. Se conservan referencias permanentes de Storage; el servidor comprueba su existencia y pertenencia al expediente. Los enlaces temporales se renuevan al leer. Un fallo de red, permiso o migración muestra un error; no se presenta como guardado compartido.

## Avisos y revisión del cliente

La bandeja de avisos abre el proyecto, entrada comercial u observación correspondiente. Se generan avisos reales para recepción comercial, asignaciones, ejecuciones, documentos, riesgos prioritarios, aportes de informe y respuesta del cliente. La interfaz consulta los 50 avisos recientes y el contador real de no leídos al entrar, volver al foco o cada minuto. Los vencimientos del proyecto se muestran al consultar el expediente: **no hay un servicio de notificaciones push ni un cron de recordatorios por correo**.

Un director puede preparar un enlace privado para una versión documental aprobada y con formato recibido. El enlace usa un token aleatorio, guardado como hash en la base, con vencimiento y revocación. Se muestra la copia de esa versión y sus archivos; se registra aprobación o rechazo conservando la primera respuesta. Tener el enlace concede acceso a esa revisión; no equivale a firma digital ni a una identidad del cliente verificada mediante login.

Se puede registrar la entrega manual con una nota o enviar mediante Resend cuando estén configurados `APP_SITE_URL`, `RESEND_API_KEY` y `RESEND_FROM`. La entrega manual no acredita recepción del destinatario; la confirmación del proveedor tampoco acredita lectura. No se han enviado correos reales en esta entrega. La caducidad de un enlace no aprueba ni rechaza un documento automáticamente.

## Estabilización posterior a la estructura inicial

- Corregido un efecto de React anidado en Observaciones que podía impedir abrir la pantalla. `test:technical` comprueba ahora la colocación de los hooks del módulo, además del dominio.
- Paginación mediante fecha y UUID para no perder empates de fecha; búsquedas parametrizadas de empresa, proyecto, orden y seguimiento. Los registros abiertos desde avisos se consultan por identificador aunque estén fuera de la primera página. Las entradas recibidas se excluyen en servidor, con independencia de la página de proyectos cargada.
- Formulario separado en modelos y grupos de campos: proyecto, planeación, ejecución/documentación, economía y seguimiento. El renderizado común conserva validaciones y permisos.
- Borradores sin guardar conservados por cuenta, perfil, expediente, formulario y sesión de edición. Dos pestañas conservan copias distintas; al reabrir se puede elegir cuál recuperar. Se muestra si cambió el registro de origen. La recuperación es explícita y no sustituye la información actual automáticamente. Un cierre abrupto del navegador puede interrumpir una escritura en curso; no equivale a una copia de seguridad remota.
- Comparación entre base local, versión compartida y cambio propuesto. Se pueden seleccionar los cambios para preparar una cola local sobre la revisión vigente. Los no seleccionados se mantienen en una copia exportable. Se vuelven a validar relaciones, horas y permisos; un cambio del servidor durante la comparación obliga a actualizarla. Preparar la conciliación no confirma una escritura remota: después se sincroniza. Los borradores antiguos sin base de comparación requieren revisión manual.
- Diálogos con foco contenido, cierre mediante Escape cuando no hay una escritura en curso y recuperación del foco al salir. El formulario distingue el borrador local del registro confirmado.

Las comprobaciones de PostgreSQL aislado incluyen páginas con fechas iguales, búsquedas literales con caracteres de filtro, alcance del consultor y cuenta inactiva. Las comprobaciones de dominio cubren edición concurrente del mismo registro y de registros distintos, conservación de cambios del servidor y copias de borrador independientes. Sigue pendiente una revisión visual interactiva y una prueba remota con varias cuentas reales.

La estructura conserva el expediente como agregado JSON y su revisión global. La conciliación mejora la recuperación, pero no convierte sus apartados en transacciones independientes. Normalizar las entidades del expediente y separar los componentes de vistas que siguen siendo grandes son mejoras posteriores, que conviene validar con un caso real antes de ampliar el modelo.

## Archivos y activación remota pendiente

Dominio compartido: `supabase/functions/_shared/technicalWorkflow.ts`; servicios: `technicalWorkflowService.ts` y `technicalExportService.ts`; interfaz: `src/components/technical/`; funciones: `technical-workflow` y `technical-client-review`.

Aplicar las migraciones del repositorio en orden y sin omitir sus dependencias previas. Las ocho migraciones del módulo son:

- `20261110000001_technical_project_workflow.sql`: expedientes, versiones, auditoría y agenda transaccional.
- `20261110000002_technical_directory_and_observations.sql`: nivel, directorio y observaciones independientes.
- `20261110000003_technical_client_reviews.sql`: revisión externa por versión y cierre condicionado.
- `20261110000004_technical_commercial_privacy.sql`: separación del recurso operativo y la economía comercial.
- `20261110000005_technical_notifications.sql`: bandeja privada de avisos.
- `20261110000006_technical_receipts_and_standalone_alerts.sql`: recepción comercial y observaciones prioritarias independientes.
- `20261110000007_technical_collection_pagination.sql`: búsqueda parametrizada y páginas por fecha/UUID, con permisos y exclusión de cotizaciones ya recibidas.
- `20261110000008_technical_facilitator_calendar_contract.sql`: directorio móvil, permisos y PILA por período, cobros por ejecución aceptada, custodia y archivos privados.

Desplegar las funciones actuales del repositorio, **incluidas las que consumen el permiso compartido `canSeeEconomics`** (`generate-quote`, `batch-quote-sura`, `render-pdf`), además de las dos nuevas. `npm.cmd run deploy:supabase` despliega todas las funciones después de revisar/aplicar el historial; este comando no se ha ejecutado en esta entrega. No aplicar solo las dos funciones nuevas dejando permisos antiguos en otras.

La revisión de código no sustituye comprobar en un entorno remoto de ensayo los perfiles, Storage, correo, transacciones, concurrencia y movimientos Web/Flutter con los datos reales autorizados.

## Formatos y decisiones que siguen pendientes

- Plantillas y campos oficiales SURA/Colmena, tipos A/B/AT28, actas, reportes, PDT e informe gerencial Word. La exportación actual ofrece JSON del expediente, CSV de cumplimiento y HTML imprimible de trabajo; no se presenta como formato oficial ni como Word final.
- Confirmar bases y significado de los porcentajes y de la unidad «31» mencionados en la reunión. Se registran recursos y topes explícitos; no se codifican repartos 60/40, 50/40, 12%, 50% o 10% por suposición.
- Reglas definitivas de liquidación anual, utilidad/pérdida, traslado de saldos entre meses y autorización de adicionales. Hay seguimiento manual verificable, no contabilidad ni facturación electrónica.
- Procedimiento de aceptación tácita a tres días, calendario de cómputo y validez. No se automatiza sin confirmación.
- Acceso oficial y autorizado a plataformas ARL. No hay robot que consulte o radique trámites en ellas.
- Push del flujo técnico, comprobación visual interactiva y validación remota de un caso completo Web/Flutter con los formatos reales.

## Comprobaciones locales

- `npm.cmd run check:types`: tipos de frontend y Edge Functions.
- `npm.cmd run test:technical`: dominio, presupuestos, horas, topes, cancelación, permisos, progreso verificado, informes congelados, aportes, versiones documentales, privacidad, revisiones locales y separación de cuentas; datos aislados sin red.
- `python scripts/check-technical-sql.py`: sintaxis SQL y PL/pgSQL de las ocho migraciones, con el analizador opcional instalado en `tmp`. No verifica por sí solo el esquema remoto.
- `node scripts/check-technical-db.cjs`: ejecución de las ocho migraciones en PostgreSQL embebido, con dependencias mínimas aisladas. Comprueba rollback conjunto, conflictos, movimientos, conservación de estados y motivos, revisión externa y avisos. Usa `@electric-sql/pglite` instalado únicamente en `tmp/technical-db-runtime`; no añade dependencias a la aplicación ni reproduce todo el esquema/RLS de Supabase.
- `npm.cmd run build`: distribución normal en `dist`. No actualiza `dist-review`, ngrok ni la sesión de revisión de la jefa.

Resultado local del 11 de noviembre: tipos, flujo técnico, calendario, propuestas, sintaxis de ocho migraciones/20 funciones PL/pgSQL, ejecución SQL aislada y compilación correctos. El escaneo de fuentes no detectó credenciales privadas. La compilación conserva avisos de tamaño del paquete general y de importaciones compartidas estáticas/dinámicas; la interfaz técnica y la página de revisión se cargan en archivos separados.

Ninguna de estas comprobaciones acredita un correo enviado, un login real, una migración remota o una prueba visual interactiva.

Flutter: 21 casos de modelos e integración aprobados; análisis sin errores ni advertencias y compilación web local correcta. Los avisos informativos de estilo y APIs antiguas del proyecto quedan fuera de esa comprobación. Storage y custodia se comprobaron también como contrato SQL aislado, sin ejecutar el servicio real de Supabase.

## Responsables y visto bueno para cuentas técnicas

En Línea B, Dirección puede elegir las cuentas activas encargadas de capacitaciones, asesorías y visto bueno de cobro. Las actividades de capacitación se asignan por su tipo de agenda. Para las asesorías, selecciona «Asesoría» en la ruta de revisión de la actividad. Los documentos enlazados a una ejecución, asignación o actividad siguen esa ruta. Dirección General conserva acceso de revisión.

Al configurar el responsable de cobro, las nuevas cuentas técnicas solo incluyen ejecuciones con horas reconocidas, soporte aprobado y visto bueno vigente. El visto bueno se vincula a la ejecución, su tarifa y los soportes aprobados. Las cuentas ya presentadas conservan su historial.

## Archivo de cuentas en Dropbox

El titular confirma su cuenta aprobada y SIGGY encola el PDF y los soportes asociados, si están en el almacenamiento de la propia cuenta. El estado se muestra en el detalle. Las cuentas sin PDF quedan pendientes de corrección. El destino es una carpeta autorizada de Contabilidad.

Configura una aplicación de Dropbox con acceso a su carpeta y permiso `files.content.write`. Autoriza acceso sin conexión y configura las variables `BILLING_DROPBOX_*` de `.env.example` como secretos de Edge Functions. Establece una clave aleatoria de al menos 32 caracteres en `BILLING_ARCHIVE_WORKER_KEY`. En Supabase Vault registra esa misma clave con el nombre `billing_archive_worker_key` y la URL HTTPS del proyecto como `billing_archive_project_url`. Activa `pg_cron` y `pg_net` antes de la migración de archivo. Si se habilitan después, programa `SELECT public.schedule_billing_archive_request()` cada minuto en Supabase Cron.

La revisión automática de escaneos de cuentas radicadas tiene una configuración independiente: establece `BILLING_SCAN_WORKER_KEY` (al menos 32 caracteres) como secreto de la Edge Function y guarda la misma clave en Vault como `billing_scan_worker_key`, junto con la URL HTTPS del proyecto en `billing_scan_project_url`. Requiere `pg_cron`, `pg_net`, Vault y la función `billing-scan` desplegada; si las extensiones se habilitan después de la migración, programa `SELECT public.schedule_billing_scan_request()` cada minuto. Sin estos requisitos la cuenta puede radicarse, pero el análisis automático no queda activado. Comprueba la cola y el resultado con datos de prueba, sin interpretar la radicación como revisión completada.

## Copia de archivos en Dropbox

La migración `20261203000001_dropbox_storage_backup.sql` y la función `dropbox-storage-backup` preparan una copia adicional de los objetos existentes y nuevos de Supabase Storage. Storage continúa siendo el origen para abrir archivos y aplicar permisos. El proceso reconcilia versiones, copia un objeto por ejecución y reintenta errores; conserva copias anteriores y no elimina archivos de Dropbox cuando se borran en Storage. Los nombres usan el bucket, una huella de la ruta y la versión, y el nombre original saneado. El panel de sincronización muestra recuentos de trabajos registrados solo a Dirección y Operaciones; cero trabajos no demuestra que la copia esté activa.

Para activarlo, configura la autorización Dropbox `BILLING_DROPBOX_APP_KEY`, `BILLING_DROPBOX_APP_SECRET` y `BILLING_DROPBOX_REFRESH_TOKEN`, una carpeta `DROPBOX_BACKUP_FOLDER` y un secreto aleatorio `DROPBOX_BACKUP_WORKER_KEY` de al menos 32 caracteres en las funciones. En Vault usa esa misma clave como `dropbox_backup_worker_key` y la URL HTTPS del proyecto como `dropbox_backup_project_url`. Requiere Vault, `pg_cron`, `pg_net`, la migración y el despliegue de la función; si las extensiones se activaron después de la migración, programa `SELECT public.schedule_dropbox_storage_backup()` cada minuto. Comprueba inicialmente la autorización, los recuentos y la apertura de copias con archivos de prueba. No se aplica ni configura nada remoto mediante esta documentación.

El proceso actual copia objetos de Storage de hasta 20 MB, no los archivos que solo existen como borradores locales, archivos embebidos en registros de base de datos o referencias externas. Tampoco es una copia de seguridad de PostgreSQL ni un sistema de restauración. Las cuentas de cobro confirmadas conservan además su proceso de archivo contable anterior. Verifica los límites y la cobertura antes de asumir que todos los documentos están respaldados.

## Actas de Teams

Guarda el enlace original para unirse a la reunión. En Logística, «Importar borrador desde Teams con IA» consulta la transcripción y agrega acuerdos editables al acta. Usa la cuenta organizadora configurada en las variables `TEAMS_*` y un registro de aplicación con `OnlineMeetings.Read.All` y `OnlineMeetingTranscript.Read.All`. Microsoft 365 debe autorizar la aplicación para esa cuenta y habilitar el acceso a las transcripciones. La importación conserva las notas y compromisos existentes.

## Almacenamiento y auditoría de las asignaciones

Desde 20261229000003_technical_history_deltas, cada revisión nueva se guarda completa o como cambios respecto a una base completa del mismo proyecto a menos de 20 revisiones. Si base_revision tiene valor, payload contiene reemplazos de rutas JSON. Solo se usan si ocupan menos de la cuarta parte del tamaño comparado y se comprueba la reconstrucción exacta antes de guardar. La vista technical_audit_complete reconstruye ambas versiones sin encadenar cambios. La migración previa 20261229000002_storage_efficiency también evita duplicar el estado anterior. Si previous_payload coincide con la versión inmediatamente anterior del mismo proyecto se guarda prior_revision con una referencia compuesta en su lugar. Si falta la revisión o no coincide se guarda el valor explícito. Para exportar o analizar la auditoría completa desde servidor usar public.technical_audit_complete. La consulta requiere permisos de servidor. Para revertir esta optimización hay que materializar primero payload y previous_payload desde la misma instantánea de la vista, limpiar base_revision y prior_revision y volver a enlazar ambos lectores antes de retirar las referencias. No se poda la auditoría. En propuestas, se omite la copia consecutiva del mismo autor con idéntico documento cuando solo avanzó la fecha de origen. Una versión anterior con notas sigue disponible.

En **Sincronización → Comprobar servicios**, Dirección y Operaciones pueden ver el tamaño de la base y de Storage. Los umbrales de 500 y 1000 MB son referencias de esta consulta. Ajustarlos según el presupuesto del proyecto. Al 70, 85 y 95 % se marcan avisos locales. Esta consulta no envía notificaciones ni determina la cuota de la organización.

### Migración futura a Google Drive

Los entregables se abren con el identificador privado del bucket y su ruta en Storage. Dropbox conserva copias si el respaldo está activado. Para cambiar de respaldo, inventariar bucket, ruta, versión, longitud y huella de contenido en un registro de servidor. Incluir por separado los archivos históricos exclusivos de Dropbox y las cuentas de cobro. Copiar a una unidad privada con cargas reanudables y guardar la correspondencia con los identificadores de Drive. Verificar cada copia descargándola y comparando su contenido. Probar recuperación, permisos, reintentos y nuevas versiones antes de desactivar el respaldo anterior. No exponer enlaces públicos ni credenciales al navegador. Cambiar el almacenamiento principal también requiere adaptar las lecturas, escrituras y validaciones de Storage del servidor y de ambos clientes. No borrar originales como parte de una copia.

La vista de una orden usa coordination_for_activities con los identificadores de sus actividades. El panel general usa coordination_board, que llama a la misma proyección con alcance completo. Ambas rutas aplican assignment_manager antes de devolver información. Un arreglo vacío devuelve cero actividades. La comprobación local se ejecuta con `node scripts/check-storage-efficiency.mjs` después de instalar PGlite como indica el README.
