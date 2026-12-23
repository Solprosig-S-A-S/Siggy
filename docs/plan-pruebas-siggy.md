# Plan de pruebas de SIGGY

Fecha de referencia: 2 de diciembre de 2026, hora de Bogotá.

El objetivo es comprobar el recorrido completo desde la propuesta hasta el cierre y corregir los errores encontrados. El usuario eligió usar el entorno actual con registros identificados como **PRUEBA**. Las pruebas automáticas usan datos aislados; los recorridos manuales siguientes siguen pendientes hasta registrar evidencia de ejecución.

## 1. Preparar la ejecución

Usa un identificador para relacionar todos los registros, por ejemplo `PRUEBA-20261202-01`. Inclúyelo en el nombre de empresa, tema de propuesta, título del proyecto y notas donde corresponda. Conserva los identificadores que asigne el servidor.

Usa cuentas existentes autorizadas de Dirección, Operaciones, Línea A, Línea B y dos facilitadores, con ventanas o perfiles separados. Un facilitador permite comprobar el recorrido propio y el segundo permite verificar que no pueda consultar el trabajo ajeno. No cambies los permisos de personas ajenas a la prueba. Los correos de prueba deben pertenecer a destinatarios controlados por el responsable; no uses contactos operativos para comprobar envíos.

Registra cada caso como `APROBADO`, `FALLIDO` o `BLOQUEADO`. Una prueba sin cuenta, dispositivo o servicio disponible queda bloqueada. Guarda: fecha, perfil, pasos, identificador del registro, resultado esperado, resultado observado y captura o mensaje de error. No incluyas contraseñas, claves ni enlaces privados completos en la evidencia compartida.

## 2. Ejecutar las comprobaciones automáticas

Desde PowerShell en la raíz del proyecto:

```powershell
npm.cmd test
npm.cmd run build
```

`npm test` ejecuta 11 comprobaciones: TypeScript web, TypeScript de funciones, secretos en fuentes, propuestas, calendario, flujo técnico y exportaciones, cuentas de cobro, imágenes y PDF, seguridad HTTP/SQL, conexión aislada de calendario y contratos SQL técnicos/facilitadores. Continúa después de los fallos para mostrar el resultado de cada comprobación y termina con un código de error si alguna falla.

El informe se guarda en `tmp/verification/local-checks.json`; se sobrescribe en cada ejecución. Copia ese archivo antes de repetir si necesitas conservar el historial. Las exportaciones de prueba quedan en `tmp/technical-export-checks`.

En una copia nueva instala primero las dependencias:

```powershell
npm.cmd ci
npm.cmd install --prefix tmp/technical-db-runtime --no-save --ignore-scripts @electric-sql/pglite@0.5.16
```

También se necesita Python accesible con el comando `python`. El motor PostgreSQL aislado es obligatorio para la suite completa, incluida seguridad; si falta, `npm test` se detiene y muestra cómo instalarlo.

Para repetir solamente los contratos de base de datos:

```powershell
npm.cmd run test:db
```

El análisis opcional de sintaxis SQL se ejecuta con `python scripts/check-technical-sql.py` cuando `pglast` está instalado en `tmp/technical-sql-runtime`. No forma parte de `npm test`.

**Resultado esperado:** todas las comprobaciones aprobadas y compilación con código de salida cero. Esto verifica lógica y contratos seleccionados en un entorno aislado; el siguiente paso comprueba la aplicación y sus servicios reales.

## 3. Comprobar acceso y conexiones

1. Abre la aplicación actual. Si vas a probar el código local, ejecuta `npm.cmd run dev` y abre `http://127.0.0.1:5173`. Conserva la configuración privada existente. La publicación actual puede tener una versión distinta del código local: anota cuál estás probando.
2. Entra con Dirección. Comprueba que aparecen el perfil correcto y los módulos autorizados.
3. Abre **Sincronización → Comprobar servicios** (en otras versiones, **Conexiones → Comprobar conexiones**). Registra el resultado de Supabase, agenda, propuestas, Gemini y correo.
4. Recarga la página y comprueba que conserva la sesión. Abre otra ventana sin sesión: debe mostrar el acceso y no los registros operativos.
5. Prueba una contraseña incorrecta en una cuenta de prueba: debe mostrar un error y permitir corregirlo.

**Resultado esperado:** sesión y permisos correctos, sin exponer datos a visitantes. Un indicador de configuración de Gemini o correo no acredita una generación o entrega real; se comprueban después. Si falta una tabla o función, registra el error y revisa el historial remoto antes de aplicar migraciones. `check:deployment` solo valida configuración local.

## 4. Crear y recuperar una cotización

1. Entra al **Cotizador** con Dirección u Operaciones. Crea una propuesta con el identificador PRUEBA, una fecha futura y datos controlados.
2. Selecciona canal, línea, municipio, ubicación en el mapa, temática, aforo y duración. Completa el presupuesto con cantidades y tarifas conocidas.
3. Anota el cálculo esperado antes de guardar: cantidades, horas, costos, impuestos según el canal y total.
4. Guarda y recarga. Abre el mismo registro y compara los valores.
5. Deja vacío un campo obligatorio e intenta continuar. Corrige el campo y repite.
6. Crea una segunda propuesta del otro canal para comprobar las reglas de ARL y particular.

**Resultado esperado:** guardado confirmado, mismos datos al reabrir, importes coherentes y mensajes que indiquen qué corregir. Un borrador local debe identificarse como local.

## 5. Probar IA, editor y documentos

1. Sobre la propuesta PRUEBA, genera contenido con Gemini. Comprueba que corresponde a la temática, aforo y duración solicitados.
2. Edita un párrafo y el cronograma. Añade una imagen de prueba, cambia su tamaño y guarda.
3. Recarga y descarga las salidas técnica y económica con Dirección u Operaciones.
4. Abre los PDF y revisa página por página: texto, tildes, imágenes, cortes, cronograma e importes.
5. Abre la propuesta con el perfil de su línea. Comprueba que la salida técnica no contiene venta, margen ni detalle comercial restringido.

**Resultado esperado:** edición conservada y documentos legibles. Un fallo de Gemini debe comunicarse y conservar el borrador. Las pruebas automáticas simulan las respuestas de generación; este caso acredita el proveedor real.

## 6. Probar versiones, aceptación y correo

1. Guarda una versión de la propuesta y consulta su historial.
2. Prepara el despacho únicamente hacia buzones de prueba controlados. El responsable ejecuta el envío y comprueba recepción y comprobante de entrega.
3. Abre el enlace recibido en otra ventana. Comprueba empresa, número, versión y documentos disponibles antes de registrar la aceptación de prueba.
4. Para un caso con ARL, comprueba por separado las decisiones de empresa y ARL que exija el flujo.
5. Modifica la propuesta y comprueba que la versión anterior conserva su contenido y sus decisiones.
6. Reintenta un despacho ya confirmado y comprueba que conserva los comprobantes sin repetir los destinatarios confirmados de esa versión.

**Resultado esperado:** cada decisión corresponde a su versión y destinatario; un envío parcial aparece como parcial. Preparar o copiar un enlace no equivale a enviarlo. La autorización para crear registros PRUEBA no identifica por sí sola un destinatario de correo.

## 7. Probar agenda y conflictos

1. Completa la aceptación de la versión despachada. En convenio ARL hacen falta las aceptaciones de empresa y ARL; una aceptación parcial no crea la solicitud. Comprueba que aparece una sola tarjeta en **Agenda → Por agendar** con empresa, título, duración, ubicación y referencia. También puede seleccionarse desde **Agendar actividad → Actividad de una cotización aprobada**.
2. Pulsa **Asignar desde Técnica** para abrir la entrada comercial o su proyecto existente. Recibe la planificación, completa orden y recurso, y registra la actividad y su asignación con persona, fecha y ubicación. El calendario se crea al compartir la asignación; una solicitud sin fecha conserva su estado pendiente.
3. Comprueba que la persona está vinculada a una cuenta activa de SIGGY. La base impide crear o reprogramar una visita técnica sin un destinatario habilitado; una ficha de consultor sola no basta para enviarla al calendario personal.
4. Comprueba el evento en calendario, la persona asignada y su vínculo con la propuesta y el proyecto. La solicitud debe dejar de aparecer en Por agendar. Reintenta el guardado: debe conservar un evento por asignación.
5. Abre el evento en dos ventanas. Guarda un cambio en la primera; intenta guardar desde la segunda sin actualizar.
6. Intenta crear una asignación que se solape para la misma persona. Comprueba el bloqueo o aviso que corresponda y evita confirmar un conflicto sin resolver.
7. Reprograma con una justificación, actualiza ambas ventanas y comprueba fecha, ubicación e historial.

**Resultado esperado:** no sobrescribe silenciosamente una versión antigua y los cambios confirmados coinciden al actualizar. Compara las horas en zona de Bogotá.

## 8. Completar el recorrido técnico

1. Con Dirección u Operaciones, crea o recibe un proyecto PRUEBA de Línea B. Completa información previa, oferta, vigencia, director y orden.
2. Registra recurso autorizado, período y actividad del PDT. Comprueba horas y topes antes de asignar un consultor.
3. Con el facilitador asignado, reporta una ejecución y adjunta un soporte de prueba. Usa una fecha de ejecución permitida por el flujo y una PILA válida del período; no fuerces un evento futuro como ejecutado.
4. Con el revisor que corresponda, revisa el soporte. Con el director, devuelve una ejecución para corregirla, vuelve a presentarla y registra explícitamente las horas reconocidas.
5. Completa los formatos aplicables GPS-FOR-001, 003, 004, 005, 009 y 011. Guarda, recarga y exporta Word o Excel cuando corresponda.
6. Registra seguimiento, aportes e informe de avance. Comprueba pendientes antes de solicitar cierre.
7. Intenta cerrar con pendientes, resuélvelos y repite con la nota de cierre del director.

**Resultado esperado:** respeta presupuesto, horas, permisos y revisiones; conserva documentos y versiones; impide el cierre mientras existan bloqueos. El facilitador no recibe presupuestos ni tarifas privadas en su expediente.

## 9. Probar PILA y cuentas de cobro

1. Con el facilitador de prueba, presenta su soporte PILA; Operaciones revisa el período y registra su decisión.
2. Comprueba que el estado de habilitación coincide con la decisión y que el soporte puede volver a abrirse con permisos.
3. Desde trabajo efectivamente ejecutado y aceptado, prepara una cuenta de cobro PRUEBA.
4. Compara horas reconocidas × tarifa original de la asignación con el valor calculado. Las horas planificadas no bastan para generar el cobro.
5. Intenta incluir de nuevo la misma ejecución y comprueba que evita el duplicado.
6. Desde una ejecución cobrable de cada línea, abre **Aviso de cobro**. Programa, cambia la hora y cancela un aviso. Envía otro de inmediato y comprueba que llegue a la persona elegida en SIGGY y Flutter. En un tercero, radica antes de la hora programada y confirma que el aviso quede como no disponible.
7. Revisa devolución, corrección, recepción y archivo usando únicamente los registros de prueba.

**Resultado esperado:** respeta identidad, PILA del período, tarifa pactada y horas reconocidas. No genera cobros duplicados ni presenta como compartido un guardado fallido.

## 10. Probar logística, inventario y lotes

1. Para la actividad PRUEBA, crea un pedido de insumos. Comprueba cantidades, estado y relación con la actividad desde bodega.
2. Registra entrega y devolución de un dispositivo de prueba. Comprueba responsable, disponibilidad y trazabilidad de custodia.
3. Prepara transporte y compara actividad, fecha, lugar y estado del despacho.
4. En lotes, carga una fila válida y otra incompleta usando el formato que indica el módulo. Comprueba el resultado individual y corrige solamente la fallida.
5. Desde Dirección, abre gobernanza y comprueba consulta del catálogo y permisos. Cualquier ingesta que se pruebe debe usar contenido PRUEBA controlado y quedar identificada.

**Resultado esperado:** movimientos coherentes, trazabilidad y errores por fila sin duplicar los éxitos. Consulta los registros de prueba desde el siguiente perfil responsable.

## 11. Probar permisos y recuperación

1. Repite la consulta de los registros PRUEBA con Dirección, Operaciones, Línea A y Línea B. Comprueba los alcances de [Usuarios y permisos](access-control.md).
2. Con el facilitador A, abre su agenda y trabajo asignado. Con el facilitador B, intenta abrir ese mismo registro: no debe revelar información ajena.
3. Prueba una ruta directa de un módulo restringido con un perfil sin permiso; ocultar el botón no es prueba suficiente.
4. En el código local, guarda un borrador, desconecta temporalmente la red desde las herramientas del navegador y modifica datos. Recarga y comprueba qué conserva como pendiente.
5. Recupera la conexión. Reintenta la sincronización con el perfil autorizado y comprueba el resultado desde otra ventana.
6. Cierra sesión y entra con otra cuenta: no debe recuperar borradores privados de la anterior. Vuelve a la primera y comprueba su recuperación.

**Resultado esperado:** aislamiento por identidad y perfil, sin pérdidas silenciosas ni duplicados al reintentar. El guardado local de archivos no acredita su disponibilidad en otro equipo.

## 12. Probar Flutter y cerrar la revisión

1. Usa la aplicación Flutter actual con la cuenta del facilitador asignado. Anota la versión de la app y comprueba que utiliza el mismo proyecto Supabase.
2. Comprueba en el teléfono la asignación creada en web: persona, fecha, horas, ubicación y estado.
3. Reprograma desde web y verifica la actualización en el teléfono.
4. Realiza desde Flutter un cambio permitido por su perfil y comprueba el resultado en web.
5. Desconecta y reconecta el teléfono; verifica recuperación y ausencia de duplicados.

**Resultado esperado:** ambas interfaces muestran el registro confirmado. Los fuentes Flutter no están en este repositorio; su revisión de código necesita el proyecto correspondiente. Sin dispositivo y sesión disponibles, el caso queda bloqueado.

La revisión termina cuando cada caso tiene evidencia, todos los fallos se corrigieron y volvieron a probarse, y los bloqueos se resolvieron. Conserva los registros PRUEBA para auditoría de esta revisión; cualquier limpieza debe respetar sus vínculos y el mecanismo de recuperación disponible.

## Resultado de las comprobaciones locales del 2 de diciembre

| Comprobación | Resultado observado | Alcance |
| --- | --- | --- |
| `npm.cmd test` | 11 comprobaciones aprobadas | Código, respuestas aisladas y contratos SQL seleccionados |
| `npm.cmd run build` | Aprobada | Compilación de producción; avisos de tamaño e importaciones mixtas |
| `python scripts/check-technical-sql.py` | Aprobada | Sintaxis de 12 migraciones y 31 funciones PL/pgSQL |
| `npm.cmd run check:deployment` | Configuración local completa | Sin consultar ni modificar el servidor |
| Sesión de Dirección y portada publicadas | Aprobada | Sesión existente recuperada en Edge; no acredita ingreso con contraseña ni otros perfiles |
| Comprobar servicios en la publicación actual | Parcial | Usuarios, propuestas, agenda, solicitudes e historial disponibles; Gemini configurado; correo sin proveedor o remitente |
| Borrador y presupuesto PRUEBA | Aprobada | Recuperación tras recargar; 2 × $10.000 = $20.000 de costo directo; confirmación de presupuesto |
| Generación real con Gemini | Aprobada | `COT-SURA-172123`, empresa `PRUEBA-20261202-01`; la interfaz informó respuesta de `gemini-3.1-flash-lite` en 6 segundos |
| Recuperación de la propuesta generada | Aprobada | Tras recargar conserva contenido generado, código, empresa y presupuesto |
| Sincronización de la propuesta PRUEBA | Aprobada | El panel confirmó 1 registro sincronizado con Supabase y ningún pendiente |
| Envío de correo real | Bloqueado | El diagnóstico del servidor requiere proveedor y remitente; no se envió correo |
| PDF técnico y financiero reales | Aprobada | Descarga desde la publicación; técnica de 2 páginas sin importes y financiera de 1 página con total $23.600; revisión visual de todas las páginas, tildes y paginación |
| Proyecto y orden técnica reales | Aprobada | `PRUEBA-20261202-TECNICA`, empresa `PRUEBA-20261202-01` y orden `PRUEBA-ORDEN-20261202` guardados en Supabase; 2 horas × $100.000 = $200.000 y tope de $50.000/h |
| Cierre con orden provisional | Aprobada | La interfaz mostró «Hay órdenes provisionales sin formalizar» y deshabilitó el cierre |
| Planificación y tarifas | Aprobada | Actividad PRUEBA con 2 horas; tarifa de $75.000/h rechazada por exceder el máximo y asignación de $40.000/h guardada sin fecha |
| Visita sin cuenta activa | Aprobada | Al intentar guardar fecha y ubicación, el servidor rechazó la operación y conservó la asignación sin agendar |
| Exportaciones JSON y CSV | Aprobada | Los archivos recuperados coinciden en horas, tarifa, valor previsto y ausencia de ejecución; el horario rechazado no quedó guardado |
| Guía de asignación | Corregida y publicada | Una asignación sin fecha, ubicación o cuenta vinculada queda pendiente de agenda; pruebas técnicas y compilación aprobadas. Worker versión `f269bef2-16f0-4a38-91cb-4ff2a183605d` |
| Aceptación y solicitud en Supabase real | Aprobada | Aceptación parcial sin solicitud, completa con datos y reintentos sin duplicación; fixture `PRUEBA-BRIDGE-*` ejecutada en transacción y revertida sin persistencia |
| Asignación y cuenta del calendario | Aprobada en PostgreSQL aislado | Enlace con cotización y persona, consumo de solicitud y reintentos sin duplicación; reprogramación bloqueada si la cuenta está inactiva |
| Activación remota de la conexión | Aprobada | Migraciones `20261202000001` y `20261202000002` aplicadas; cuatro triggers activos. Frontend publicado en el Worker `siggy`, versión `06dc3fd4-e5d5-46e6-997c-6795ca4835c2` |
| Resto del recorrido funcional | Pendiente o bloqueado por prerrequisitos | Entrega real, visita desde otra cuenta, ejecución, logística, cobros, otros perfiles y Flutter |

La cotización `COT-SURA-172123` quedó como borrador PRUEBA con punto de prueba y municipio Cartagena, sin NIT ni destinatarios de correo. Se volvió a generar después de confirmar ubicación y presupuesto; la interfaz informó 8 segundos en esa generación. Su existencia no acredita un despacho ni programación. El proyecto técnico y su orden son pruebas provisionales independientes; no representan la aceptación de esta cotización.

La consulta remota encontró dos cuentas activas de Dirección y ninguna de Técnica, Operaciones o Facilitador. También confirmó la ausencia de `RESEND_API_KEY`, `RESEND_FROM` y SMTP de Auth. Para cerrar las pruebas entre perfiles y con teléfono se necesitan las cuentas autorizadas correspondientes y la configuración de correo. No se crearon cuentas ni se cambiaron permisos para simular esas pruebas.

**Actualización posterior:** a petición del usuario se creó una cuenta ficticia de facilitador y su ficha vinculada, ambas llamadas `PRUEBA Consultor Siggy`. Su contraseña aleatoria no se conservó. En `PRUEBA-20261202-TECNICA` se reasignó la actividad `PRUEBA-PDT-20261202` a esa ficha y se programó para el 10 de diciembre de 2026, de 09:00 a 11:00, hora de Bogotá. La aplicación confirmó el guardado y la agenda mostró la actividad y el consultor. Una consulta autenticada como el usuario ficticio devolvió exactamente un evento, con la misma persona y horario. El punto de mapa es ficticio y no debe usarse para una visita real. Esta prueba parte del proyecto provisional existente; no demuestra aún la aceptación de una cotización real ni el recorrido en Flutter.

Las evidencias locales están en `tmp/verification/local-checks.json`, `tmp/verification/pdf-real/` y `tmp/verification/remote-calendar-bridge.json`. Los archivos temporales no forman parte de Git. El informe remoto confirmó ambas migraciones, cuatro triggers, cero fixtures persistentes de aceptación y un proyecto técnico PRUEBA guardado.

La verificación de las exportaciones actualizadas está en `tmp/verification/live-project-exports.json`.

### Logística y bodega: recorrido en la publicación

1. Entra con Dirección en **Logística y transporte**. La pantalla mostró cero despachos y ninguna tarifa de zona registrada; la selección de cotizaciones aceptadas estaba vacía.
2. Abre **Bodega, Códigos SKU & Carrito de Pedidos** y verifica que el catálogo carga cuatro referencias.
3. Agrega `MAT-CIN-01`: el carrito muestra una unidad. Incrementa a dos y disminuye de nuevo hasta cero; el carrito queda vacío y no permite confirmar un pedido vacío.
4. Abre **Historial de Pedidos**: la pantalla informa que aún no hay pedidos registrados.

Estas comprobaciones cubren navegación y cambios locales del carrito. La creación y seguimiento de un pedido asociado a una actividad PRUEBA permanecen pendientes: no se confirmó un pedido sin relación con esa actividad. Tampoco se verificó un despacho, entrega o devolución.

Después de este recorrido se repitieron `npm test` y `npm run check:types`: ambos finalizaron correctamente. La suite incluye la aceptación de cotización, la solicitud de agenda, la identidad de la persona y el reintento sin duplicados en una base aislada; no sustituye una visita real con cuenta activa ni verifica correo o sincronización con dispositivos.

### Lotes, conocimiento e inventario: comprobaciones adicionales

1. En **Lotes masivos**, procesa el cuadro vacío: aparece «Carga un archivo o escribe solicitudes reales para procesar».
2. Introduce una fila `PRUEBA-LOTE-INCOMPLETO` sin columnas y otra `PRUEBA-LOTE-VALIDACION` con diez campos y datos ficticios. Al procesar, la aplicación indica «Fila 1: faltan columnas» y «Fila 2: falta experiencia, tarifa o zona de transporte registrada». Informa cero solicitudes procesadas y cero borradores guardados. La aceptación de una fila válida y el tratamiento mixto siguen pendientes de datos de catálogo y zona compatibles.
3. En **Centro de conocimiento → Gobernanza RAG**, Dirección puede abrir los contadores y el historial: se muestran cero documentos de referencia y cero correcciones. Esto no comprueba ingesta ni permisos de otros perfiles.
4. En **Inventario tecnológico**, espera la carga: aparecen activos y los indicadores muestran dos visores y tres tablets disponibles. Abre **Registrar dispositivo** e intenta guardar sin código: el navegador exige completar el campo. Cancela; no se creó un activo ficticio ni se cambió la custodia de uno real. La entrega y devolución de un dispositivo PRUEBA siguen pendientes.

La compilación y el analizador SQL necesitaron permisos fuera del entorno restringido por restricciones de lectura de carpetas locales. No se modificaron `.env` ni `.env.local` durante estas comprobaciones.
