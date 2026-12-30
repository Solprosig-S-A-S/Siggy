# Usuarios y permisos

La conciliación de campo por visita está restringida en servidor a Gerencia y Operaciones mediante `field_control()`. El personal de campo consulta sus avisos en `field_alerts()`. La designación como encargado se verifica de nuevo al decidir una solicitud. Una coincidencia entre dos recorridos requiere comprobación manual.

El flujo es: **solicitud pública → revisión administrativa → invitación por correo → contraseña personal → acceso según perfil**. Enviar una solicitud no crea una sesión ni concede permisos. La persona solicita un área; Dirección decide el perfil final.

No hay contraseñas compartidas de la aplicación, selección manual de roles, administrador de demostración ni permisos deducidos del correo. La contraseña de la revisión por ngrok es una protección adicional del enlace, independiente de estas cuentas.

## Accesos simultáneos

Dirección abre **Usuarios → Editar accesos** para combinar Operaciones con Lúdica, Técnica o ambas. Operaciones coordina ambas líneas. Cada acceso de línea añade las herramientas de su catálogo. La cuenta utiliza sus permisos simultáneamente y los consulta en **Mi cuenta → Accesos**. Los permisos de Dirección y Facilitador permanecen separados. Una suspensión conserva los permisos adicionales sin permitir su uso hasta la reactivación. Sustituir el perfil principal retira los permisos adicionales anteriores.

## Perfiles

En [Mi centro de trabajo](mi-centro.md), cada consulta conserva los permisos de su origen. El seguimiento comercial se consulta por línea y las solicitudes recibidas por enlace solo están disponibles para Dirección y Operaciones. Las nuevas tablas tienen RLS y carecen de acceso directo para los perfiles de la web. El envío público emplea el enlace de aceptación vigente y la identidad del destinatario determinada por el servidor. Los avisos de los facilitadores se limitan a su propia ficha, actividades y cuentas.

| Perfil | Acceso y acciones |
| --- | --- |
| Dirección | Todos los módulos, aprobación de solicitudes, invitaciones, activación y perfiles. |
| Operaciones | Propuestas de ambas líneas, agenda, despacho, PILA, logística y auditoría. No administra cuentas. |
| Línea A · Lúdica | Catálogo lúdico, propuestas de su línea y programación de experiencias lúdicas y pausas activas. |
| Línea B · Técnica | Propuestas técnicas y operación de proyectos, recurso operativo, PDT, equipo y seguimiento. Revisión y cierre cuando dirige el proyecto. Sin detalle comercial ni facturas al cliente. |
| Facilitador | Su agenda asignada, sus soportes PILA, evidencias y cobros. Puede consultar los materiales de sus actividades y pedir adicionales para revisión. |

El servidor comprueba el usuario real de Supabase y `app_user_access.active` en cada solicitud protegida. Las políticas RLS consultan el mismo registro. El navegador vuelve a comprobar permisos al recuperar el foco y cada minuto; al cambiar de perfil se remonta el espacio de trabajo. Las tareas pendientes se detienen si cambia la identidad o el perfil.

El panel **Mis tareas por atender** vincula actividades atrasadas a la cuenta o ficha de la persona responsable. En el portal del facilitador también muestra sus soportes PILA por cargar y sus cuentas de cobro por corregir.

En el portal del facilitador, **Materiales de mis actividades** muestra el material previsto, entregado y devuelto y el estado de sus propias solicitudes. Se pueden pedir insumos de catálogo o por nombre para una visita asignada. Dirección y Operaciones gestionan pedidos, despachos, devoluciones de Bodega, custodia y aprobación. Los perfiles autorizados para cada línea crean y eliminan actividades de la agenda. Aplica `20261214000001` y `20261214000002` en orden para habilitar el flujo compartido con Flutter y aplicar sus permisos en base de datos.

El directorio compartido de facilitadores ofrece los campos operativos. El RPC `get_facilitator_payment_profiles` entrega los datos de pago a Dirección, Operaciones y al facilitador de su propia ficha activa. Dirección y Operaciones registran las evaluaciones, con autor y período asignados por PostgreSQL. `get_facilitator_scores` calcula la puntuación en el servidor. El desglose financiero se devuelve a Dirección y Operaciones. Aplica las migraciones `20261209000001` y `20261209000002` antes de publicar los clientes que usan esos RPC.

Los borradores, archivos y colas del navegador se separan por cuenta y perfil. No se importan automáticamente los borradores anónimos de versiones anteriores. Esto no elimina esos datos anteriores ni convierte el almacenamiento local en una copia compartida.

## Activación del entorno

1. Configura las variables privadas de `.env.example` en `.env.local` o en el entorno de despliegue. `APP_SITE_URL` debe ser el origen HTTPS real, por ejemplo `https://tu-dominio.example`, sin rutas. Las credenciales de administración no deben tener prefijo `VITE_`.
2. Ejecuta `npm.cmd run deploy:supabase`. Se revisa el historial, se aplican las migraciones pendientes y se despliegan las funciones, incluidas `request-access` y `manage-users`. No repares un historial remoto diferente sin revisar antes qué migraciones se aplicaron.
3. En Supabase, **Authentication → URL Configuration**, configura el Site URL real y permite las redirecciones `https://tu-dominio.example/?establecer=1` y `https://tu-dominio.example/?recuperar=1`. Añade también las de localhost si desarrollarás allí. Mantén deshabilitado el registro directo de usuarios: las solicitudes públicas utilizan su propio servicio y no necesitan `signUp`.
4. Configura el correo de Supabase Auth para los destinatarios reales. Las invitaciones y recuperaciones utilizan ese servicio; `RESEND_API_KEY` y `RESEND_FROM` sirven para el despacho de propuestas y enlaces de revisión técnica, y son opcionales para desplegar el acceso.
5. Crea tu cuenta real desde **Authentication → Users**, con tu correo y una contraseña personal, o mediante la invitación del panel de Supabase. Aplica después [bootstrap-first-admin.sql](../supabase/bootstrap-first-admin.sql) en el SQL Editor del propietario del proyecto, sustituyendo el correo de ejemplo por el de esa cuenta. El script se detiene si ya existe Dirección activa y no incluye contraseñas predeterminadas.
6. Entra con esa cuenta y abre **Usuarios → Solicitudes por revisar**. Para un facilitador, crea primero su ficha con sus datos reales y vincúlala al aprobar. La aprobación envía la invitación; la persona establece su contraseña desde ese correo.

La primera cuenta requiere al propietario del proyecto: una solicitud pública nunca puede nombrarse administradora a sí misma. El script local no cambia automáticamente los ajustes remotos de Supabase Auth.

## Revisión y recuperación

Una cuenta desactivada no puede leer ni escribir los registros protegidos aunque conserve un token anterior. El panel impide cambiar los propios permisos o desactivarse; la base conserva al menos una cuenta de Dirección activa. Para cambiar a una persona a Facilitador, puedes vincular su ficha activa directamente desde su fila en el directorio de cuentas.

Desde el directorio de **Usuarios y permisos**, Dirección también puede consultar la fecha del último ingreso (`last_sign_in_at`), filtrar cuentas por perfil o estado, y enviar un enlace de establecimiento o recuperación de contraseña con un clic (**Enviar enlace de clave**). Cada usuario autenticado puede además rotar su contraseña personal de 8+ caracteres desde **Mi cuenta → Cambiar contraseña**.

La invitación y la base de datos son dos servicios distintos. Si falla un paso posterior, la solicitud aparece como **Requiere revisión**, con el motivo y la acción **Reintentar y completar**. El servidor comprueba si la cuenta ya existe, conserva el avance y termina su vinculación antes de habilitarla. Si existe una cuenta pendiente de activar, solicita un enlace de contraseña en lugar de crear otra invitación. Si la cuenta ya está activa con el perfil elegido, completa la solicitud conservando sus permisos. Cambiar el perfil de una cuenta activa exige la acción explícita de la lista de usuarios.

Una operación en estado **Procesando** tiene una reserva de 15 minutos. Actualiza para consultar su resultado; si quedó interrumpida, después de ese plazo podrás recuperarla. Cada intento tiene un identificador propio para que un resultado antiguo no sobrescriba el intento actual. Una cuenta de Auth sin un registro activo no obtiene permisos. Las solicitudes duplicadas muestran una confirmación genérica para no revelar quién tiene cuenta.

Las cuentas que ya existían en Supabase Auth se pueden aprobar desde el mismo flujo, vinculando su ficha real si corresponde. No crees cuentas duplicadas ni compartas contraseñas para resolverlo. La recuperación utiliza [el envío de enlaces de contraseña de Supabase](https://supabase.com/docs/reference/javascript/auth-resetpasswordforemail).

## Reglas adicionales del flujo

La migración `20261030000004_complete_workflow_guards.sql` establece las reglas iniciales, y `20261110000004_technical_commercial_privacy.sql` restringe la economía comercial a Dirección y Operaciones. Las consultas utilizan `get_my_quotations`: Técnica y Lúdica reciben la proyección técnica de su línea. El recurso operativo autorizado se consulta en el expediente técnico; no expone por ello venta, margen ni facturas al cliente. Las columnas financieras y los PDF económicos tampoco se pueden leer directamente por REST desde un cliente autenticado. Los PDF económicos en Storage exigen el mismo alcance de permisos. Los enlaces firmados emitidos antes conservan su vencimiento original.

`save_app_quotation` valida la línea y conserva los importes existentes cuando un perfil sin permiso económico modifica una propuesta. Los cambios técnicos quedan pendientes de revisión económica; Operaciones debe recalcular y guardar antes de despachar. La interfaz y `render-pdf` usan la misma regla para decidir si se permite el documento económico. El cambio requiere aplicar la migración y desplegar todas las funciones que consumen el permiso compartido, no solo las nuevas.

Compartir una ejecución técnica real exige un consultor activo y PILA verificada del período de esa ejecución; el servidor vuelve a comprobarlo. La planificación pendiente no acredita ejecución ni horas reconocidas. Las reglas generales de confirmación de agenda y su aplicación conjunta con las migraciones previas deben comprobarse en el entorno remoto antes de dar por validado el uso Web/Flutter.

El [módulo técnico](technical-line-implementation.md) añade proyecciones por perfil: el facilitador recibe sus asignaciones y aportes, sin presupuestos, tarifas, facturas ni historial privado. La revisión corresponde al director asignado o Dirección; autorizar recursos y administrar el directorio corresponde a Dirección u Operaciones. Los enlaces externos de revisión permiten acceder solo a una versión documental y no conceden una cuenta de la aplicación.

Las evidencias guardan referencias permanentes `storage://bucket/ruta`. El servidor comprueba que cada objeto existe, su tipo de archivo y, para facilitadores, que la ruta pertenece a su cuenta. Al consultar los paquetes o preparar su auditoría se renueva el enlace temporal de acceso. Las evidencias anteriores deben volver a guardarse con este formato antes de cerrar su auditoría.

El cierre de auditoría lee el acta desde `auditoria_sura_paquetes`, donde se registró la evidencia. Genera una referencia **interna**; no constituye una entrega externa ante la ARL. Esa entrega debe realizarse por el canal oficial correspondiente.

No se ha verificado una invitación real ni un inicio de sesión completo contra la base remota mientras estas migraciones y funciones estén pendientes. Una compilación correcta comprueba el código; no sustituye esa activación.

La integración nativa exige una sesión aprobada y deja de usar un administrador ficticio ante errores o ausencia de sesión. El directorio distingue Auth UUID y ficha del facilitador. La migración `20261110000008_technical_facilitator_calendar_contract.sql` limita cobros y custodia propios, impide autoaprobaciones y exige PILA del período de la visita. Véase [contrato de facilitadores](facilitator-calendar-contract.md). Estos cambios todavía no se aplicaron a Supabase remoto.

## Cierre por servicio

Solo Gerencia y Operaciones pueden leer los cierres mediante service_settlements o registrar movimientos mediante record_service_movement. Ambas funciones verifican la sesión y la aceptación de la cotización. La tabla service_movement_history usa RLS sin acceso directo para cuentas de la aplicación. Cada revisión conserva autor, fecha y documento. La escritura bloquea la cotización y verifica la última versión. El registro de un pago complementario no otorga permisos para aprobar cuentas, modificar movimientos técnicos ni autorizar transporte.

## Mi cuenta y perfil personal

En la web, todas las cuentas activas pueden abrir **Mi cuenta** y editar su propio perfil. La función `my_account_profile` comprueba la identidad y la versión antes de guardar. El nombre visible actualiza el acceso y el nombre en el calendario. El teléfono se comparte con el directorio operativo. Si existe una ficha activa de facilitador, su teléfono, municipio y especialidad también se actualizan. El nombre legal, la identificación, la tarifa, la PILA, las cuentas bancarias, el rol y la autorización de acceso siguen bajo sus controles vigentes.

La foto, el cumpleaños, la dirección, el contacto de emergencia y la descripción personal permanecen en `account_details`, con RLS y sin acceso directo desde el navegador. Son datos voluntarios y pueden quitarse. La foto se convierte en una miniatura JPEG antes de guardarla.

En **Correo y seguridad** se comprueba la contraseña actual mediante una sesión temporal sin persistencia. El correo nuevo se solicita a Supabase Auth y solo se refleja al confirmarlo. Si la ficha tenía una dirección de contacto distinta, se conserva. El cierre de otras sesiones mantiene la sesión actual.

Para validar el contrato en PostgreSQL aislado ejecuta `node scripts/check-account-profile.cjs`. Requiere la misma instalación local de PGlite que las pruebas de base de datos.

## Precios por cuenta y planificación de compras

La migración 20261223000003 limita el catálogo personal a la RPC my_line_prices. El servidor contrasta usuario activo, perfil, línea y revisión. No se concede lectura directa de saved_line_prices. Las ayudas internas de presupuesto de campo no se exponen como RPC de usuario. La política restrictiva supplies_by_quote_line comprueba la cotización en las lecturas y escrituras de logística. Dirección y Operaciones conservan el acceso transversal. Los proyectos mixtos se tramitan en Técnica. La consulta de planes ya no borra registros por coincidencias de nombres de artículos o proveedores.

## Catálogo y referencias de ejecución

La migración 20261223000004 restringe las tarifas y muestras por línea. Dirección y Operaciones mantienen las tarifas compartidas, comparan cierres y administran exclusiones. Los demás perfiles habilitados de la línea ven tarifas vigentes y referencias de ejecución sin importes históricos. El cruce de inventario requiere acceso a los insumos de la cotización. Las tablas internas no permiten acceso directo desde el navegador.

El catálogo compartido arl_formats admite consulta, alta y modificación por gerencia_general, admin_operaciones, ludica_vivencial y tecnica_higiene con cuenta activa. El nombre es estable y los cambios del editor comparan la revisión. La baja es reversible mediante active. No se permite DELETE al cliente autenticado.

Mis listas usa option_library con políticas por cuenta y perfil para el ámbito personal. Las filas team pueden ser leídas por cuentas activas. Gerencia, Operaciones y las dos coordinaciones de línea pueden añadir y ocultar sugerencias compartidas. El catálogo de ARL se consulta por separado. El facilitador filtra por las ARL presentes en sus visitas.

Los PDF de recepción solo se consultan con acceso a la orden. El autor puede subir el PDF antes de la aprobación. Los clientes no pueden sobrescribir ni eliminar originales. El historial de las órdenes se filtra con los permisos de lectura de arl_intake y guarda nombres de campos modificados, sin copiar su contenido.

La migración 20261229000009 exige un destino operativo al insertar o actualizar la orden. Los registros previos sin línea siguen consultables hasta su corrección. La persona que recibió la orden puede editarla mientras siga pendiente, sin cambiar de autor ni reemplazar el original. La aplicación compara edit_version al corregir o supervisar para evitar sobrescribir cambios concurrentes. Desde la migración 20261229000010 la misma persona puede confirmar la orden si tiene permisos de la línea de destino o de Operaciones o Dirección. Se registra su identidad y fecha. Los planes previos de Técnica se guardan por orden con control de versión y solo se modifican hasta la vinculación. No conceden permisos de asignación ni cambian la revisión de entregas, transporte o pagos.


Mi centro → Gerencia → Diagnóstico operativo consulta pilot_integrity únicamente con una sesión de Dirección (gerencia_general). Devuelve hasta 250 avisos priorizados y el total. Los avisos requieren revisión humana y no modifican registros.


La función activity_stock permite que Dirección, Operaciones y ambas líneas consulten referencias activas y disponibilidad agregada. Solo Dirección y Operaciones pueden consultar por visita las líneas de material y cantidades ya solicitadas. Esta consulta no reserva existencias ni genera movimientos.
