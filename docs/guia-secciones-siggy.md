# Guía completa a profundidad — Secciones de SIGGY v4.5 Enterprise

## Tutorial dentro de SIGGY

En **Mi cuenta → Abrir tutorial** encontrarás las guías agrupadas por área. En el teléfono usa **Elegir guía**. Busca por tarea o formato, por ejemplo «transporte personal», «control 009» o «historial de hoy». Las capturas desplegables usan ejemplos de prueba. Desactivar el filtro de perfil permite leer otras guías y conserva los permisos de cada módulo.

**Ayuda rápida** incluye las mismas respuestas automáticas del chat. Consulta el cupo y la sincronización de preferencias en [Mi centro](mi-centro.md). En **Transporte** encontrarás los pasos para estimar el viaje y revisar el personal. En **Propuestas** puedes consultar el [editor de documentos](document-layout.md). **Cuadrícula técnica** explica los controles de la [hoja por cliente](guia-operativa-linea-tecnica.md). La guía **Calendario móvil** explica la coordinación entre la web y la app. Consulta también [Planes de campo y autorización de transportes](campo-y-transportes.md). Para verificar los accesos del tutorial por perfil con Chrome, ejecuta `node scripts/check-tutorial.mjs`.

Consulta [Mi centro de trabajo](mi-centro.md) para localizar los expedientes de empresa, organizar el seguimiento comercial, consultar el mapa del día y preparar reglas personales.

En el inicio, **Mi centro** está junto a los accesos rápidos, encima de tus pendientes. En los demás módulos de escritorio lo encontrarás en la cabecera. También puedes abrirlo con **Ctrl + Mayús + K**. Para buscar en SIGGY, usa la lupa junto al logo o **Ctrl + K**. En Mac puedes usar ⌘ en lugar de Ctrl.

La línea de color indica el módulo activo. Si los módulos no caben en la barra, usa las flechas de los extremos. En el teléfono, abre **Menú**. Los contadores de la barra solo aparecen cuando hay registros.

Documento de referencia operativa y técnica sobre cada pantalla visible de `http://localhost:5173/`. Todas las capturas fueron tomadas en modo de solo lectura bajo sesión autenticada de **Dirección** (`gerencia_general`).

Flujo transversal de la operación:
`Propuesta -> Aceptación -> Proyecto / Agenda -> Presupuesto y Bodega -> Compras, pagos de seguridad social y Cierre`

---

## Recuperar un cambio accidental el mismo día

Abre **Historial de hoy** en la sección donde estabas trabajando. Para una ficha, un proyecto, una actividad o una cuenta, abre primero el mismo contexto. Localiza la copia por hora y nombre, pulsa **Recuperar** y revisa el contenido antes de guardarlo. Si el editor ya contiene cambios, se conserva una copia previa al reemplazo.

- **Cotizador** abre la propuesta, las cantidades, el diseño y el presupuesto como una copia nueva. Revisa los importes antes de guardarla. Un consecutivo eliminado permanece retirado. Los gastos del panel de costos y el texto de entrada de Lotes tienen su propio historial.
- **Agenda** reabre el formulario. Si ya se guardó ese borrador, abre la actividad desde la agenda para editarla. Al recuperar una actividad eliminada revisa la programación y guarda la nueva actividad pendiente. Las visitas de proyectos técnicos siguen gestionándose en Técnica.
- **Clientes y Técnica** permiten recuperar borradores de fichas, alcance, registros, distribución de horas, asignaciones, plan de trabajo y previsión de gastos. Se mantienen las validaciones de versión y permisos. Los módulos personalizados y las notas conservan su historial por proyecto.
- En un **formulario técnico**, al deshacer todos los cambios de esta edición se retira su borrador automático. Las versiones anteriores siguen disponibles en **Historial de hoy** hasta el cambio de fecha, siempre que el navegador haya podido almacenarlas. Al reabrir el formulario en la misma pestaña, SIGGY espera a que termine la escritura pendiente.
- **Logística** permite recuperar la preparación de una cotización, compromisos, zonas de transporte y el carrito de bodega. También se guardan borradores del registro de equipos y de solicitudes de materiales por actividad. Comprueba el destino y el inventario antes de enviar un pedido.
- **Mapa de procesos y Gobernanza** permiten recuperar objetivos retirados y ejemplos eliminados de la memoria local, incluido su texto procesado.
- **Cuentas de cobro** permite recuperar el período, la tarifa declarada, los viáticos y las observaciones. Al recuperar y antes de radicar, SIGGY vuelve a consultar el trabajo disponible. Si las actividades, las horas o las tarifas cambiaron, genera una cuenta nueva. Revisa la información bancaria y vuelve a adjuntar el PDF. En Operaciones, abre la misma cuenta y el mismo tipo de devolución o rechazo para recuperar el motivo.

Las copias de estos editores se guardan en este navegador, separadas por cuenta y perfil. Vencen a medianoche de Colombia. Con el navegador cerrado o suspendido, el borrado físico termina al volver a abrir SIGGY. Evita incluir credenciales o datos bancarios en texto libre. Si el navegador bloquea el almacenamiento o se queda sin espacio, comprueba el aviso antes de cerrar. El historial no revierte radicaciones, envíos, autorizaciones, pagos, versiones oficiales ni auditorías.


## 0. Acceso a la plataforma (`Iniciar sesión en SIGGY`)

![Pantalla de inicio de sesión](./screenshots/00_login.png)

**Propósito operativo:**
Es la puerta obligatoria (`AuthBoundary` + `AuthGateModal`) antes de montar la aplicación y consultar datos en PostgreSQL. Ninguna vista operativa carga si el usuario no tiene sesión válida en Supabase Auth y registro activo en `public.app_user_access`.

**Roles y reglas de acceso:**
- `gerencia_general` (**Dirección**): acceso total a los 10 módulos, finanzas, gobernanza IA y gestión de usuarios.
- `admin_operaciones` (**Operaciones**): acceso comercial, agenda, línea técnica, revisión de seguridad social, cuentas de cobro, logística y portal operativo (sin gestión de usuarios ni gobernanza IA).
- `ludica_vivencial` (**Línea A · Lúdica**): cotizador limitado a Línea A, lotes de su línea, agenda y catálogo lúdico (sin métricas económicas comerciales).
- `tecnica_higiene` (**Línea B · Técnica**): cotizador limitado a Línea B, agenda de Línea B y módulo completo de operación técnica y consultores (sin márgenes comerciales).
- `facilitador_externo` (**Facilitador**): accede al **Portal del Facilitador** para consultar su agenda y gestionar sus soportes, cuentas de cobro y solicitudes de materiales.

**Controles visibles y funcionamiento:**
- **Inicio de sesión / recuperación**: correo, contraseña (`Ver` para alternar visibilidad), `¿Olvidaste tu clave?` y `Continuar`. Al autenticar, `verifyCurrentIdentity()` consulta el RPC `get_my_app_access()` para verificar rol, estado `active = true` y ficha de facilitador vinculada.
- **Solicitud de acceso (`Solicitar acceso a Dirección`)**: invoca la Edge Function `request-access` para registrar solicitudes de nuevas cuentas con nombre, correo, rol solicitado y motivo, quedando en cola de aprobación para Dirección.
- **Estado inferior (`Cloud conectado`, `Parámetros Cloud`)**: muestra conectividad con Supabase y permite revisar/ajustar la URL y clave pública `anon` sin exponer claves privadas del servidor.

---

## 1. Mapa de Procesos (`Mapa de Procesos`)

![Mapa de procesos](./screenshots/01_mapa_procesos.png)

**Propósito operativo:**
Funciona como tablero ejecutivo de entrada (`MapaProcesosSolprosig`) bajo enfoque del **Sistema Integrado de Gestión**. Conecta las entradas del cliente con los macroprocesos internos y sus salidas medibles, sirviendo además como lanzador directo hacia cada módulo.

**Estructura visible y qué resuelve cada bloque:**
- **Entradas (columna izquierda)**: `CONTEXTO`, `REQUISITOS` y `Necesidades de las partes interesadas` (solicitudes ARL, empresas usuarias, requerimientos normativos).
- **Procesos Estratégicos**:
  - `Gestión estratégica y comercial`: enlaza hacia la planeación comercial, cotización y control estratégico.
  - `Gestión de mejora`: seguimiento a calidad, aprendizaje continuo de la IA (`ai_training_diffs`) y actualización documental.
- **Proceso Misional (`Prestación de servicios`)**: núcleo operativo que articula tanto **Línea A · Lúdica vivencial** como **Línea B · Consultoría técnica**.
- **Procesos de Apoyo**: `Gestión administrativa` (logística, inventario, presupuestos, despachos) y `Gestión humana` (verificación de seguridad social, consultores, cuentas de cobro).
- **Salidas (columna derecha)**: `SATISFACCIÓN`, `RESULTADOS` y `Productos y servicios`.
- **Acciones y métricas en vivo**: incluye botón superior `+ Crear cotización`, visualización de indicadores reales calculados desde `App.tsx` (cotizaciones por línea/canal, ARL distintas, PDFs emitidos, facilitadores habilitados, agenda activa) y objetivos editables por proceso guardados en el navegador (`siggy_process_objectives_v1`).
- **Pendientes y Seguimiento de servicios (`WebHomeQueue` + `ServiceLifecycleTracker`)**: justo encima del mapa, muestra los pendientes accionables del perfil activo y una vista por servicio con buscador y filtro por etapa. Cada fila señala quién tiene el siguiente paso y qué falta para avanzar. **Ver expediente** reúne las citas vinculadas, los responsables y los soportes disponibles. Los perfiles autorizados consultan allí las aceptaciones, los movimientos de bodega y las cuentas de cobro. Una actividad con varias visitas pasa a ejecutada cuando finalizan todas las visitas activas.

**Acceso por rol:** todos los perfiles internos (`Dirección`, `Operaciones`, `Línea A · Lúdica`, `Línea B · Técnica`).

---

## 2. Cotizador de Servicios (`Cotizador`)

### Clientes y alcance del servicio

1. Abre el directorio y elige **Empresa usuaria**. Si también paga, deja **Misma empresa usuaria** en **Empresa cliente**. Si paga una caja de compensación, ARL, aseguradora u otro intermediario, elígelo como cliente. Puedes crear empresas por NIT y escribir otros tipos.
2. Al seleccionar la usuaria se completan sus datos de contacto. Revisa el tratamiento tributario de la propuesta por separado. El tipo de empresa no fija la tarifa de IVA.
3. Guarda la cotización y usa **Guardar clientes y alcance** para registrar la modalidad, el tipo de servicio y la descripción. Dirección u Operaciones puede aprobar la empresa y solicitar sus datos por correo. La solicitud se dirige al correo aprobado. Los documentos privados se gestionan por empresa.
4. En una versión aprobada y sincronizada, Dirección u Operaciones indica la retención sobre la base antes de IVA, las horas totales del equipo y el recurso operativo. El límite es el menor valor entre el presupuesto operativo y la base menos la retención. El IVA se muestra por separado. El pase confirmado queda asociado a esa versión. La aceptación del cliente sigue su curso habitual.

![Cotizador de servicios](./screenshots/02_cotizador.png)

**Propósito operativo:**
Es el núcleo comercial (`CotizadorTriPanel`). Construye propuestas duales separando estrictamente la **Salida 1A (Propuesta Técnica sin precios)** de la **Salida 1B (Propuesta Económica y Presupuesto)** mediante un firewall comercial verificado por hash SHA-256.

**Flujo tri-panel a profundidad:**
1. **Barra de borradores y navegación interna**:
   - Muestra borradores locales recientes (como `COT-SURA-280418` y `COT-SURA-671159`) con porcentaje de avance y estado de sincronización.
   - Permite ocultar el panel izquierdo (`Ocultar Configuración`) para enfocarse en el editor/documento o saltar directamente a `Ver propuesta`.
2. **Panel 01 · Configuración (`Define el servicio`)**:
   - **Canal y ARL**: permite escoger convenio ARL (incluyendo `ARL SURA` o ARL editable) o cliente `PARTICULAR` (con cálculo automático de IVA 19% en particular vs exento 0% en ARL).
   - **Empresa y contacto**: Razón Social, NIT, correo de empresa y correo del gestor ARL cuando aplica.
   - **Parámetros técnicos**: línea (`Lúdica` o `Técnica`), temática SST libre o sugerida desde catálogo, espacio (`ABIERTO`, `CERRADO`, `MIXTO`), aforo, duración en horas, ubicación geográfica con mapa y cálculo de tarifa de transporte por zona, insumos y tecnología (por ejemplo visores VR).
   - **Asignación de facilitador y verificación de seguridad social**: impide compilar/despachar si el facilitador seleccionado tiene `bloqueado_para_servicio = true` o no está verificado en Operaciones.
3. **Panel 02 · Asistente Gemini (`Propuesta Metodológica`)**:
   - Genera títulos, objetivo general, objetivos específicos, metodología, impacto esperado, requerimientos, referencia legal y cronograma minuto a minuto.
   - Permite escoger modo de origen (crear propuesta nueva, apoyarse en catálogo existente o mejorar propuesta actual), nivel de estrictez de IA (`strict_params` vs `ai_flexible`) y edición manual por bloques.
4. **Panel 03 · Documento, Finanzas y Cierre**:
   - **Pestaña Salida 1A (Sin Precios)**: documento técnico limpio para el cliente con editor visual de bloques e imágenes (`DocumentLayoutEditor`).
   - **Pestaña Salida 1B (Financiera)** y **Presupuesto de Gastos** (visibles solo para **Dirección** y **Operaciones**): desglose de honorarios, insumos, transporte, subtotal operativo, margen comercial, IVA y total neto.
   - **Traza Multi-Agente / JSON**: auditoría paso a paso del pipeline de IA, similitud coseno RAG y hash del firewall.
   - **Acciones finales**: generación de PDF binario (`render-pdf`), guardado en Supabase (`save_app_quotation`), envío de aprobación hacia **Agenda** o **Línea B · Técnica**, y despacho por correo (`dispatch-quote`).

**Acceso por rol:** todos los perfiles internos, filtrando la línea permitida y ocultando valores económicos para `Línea A` y `Línea B`.

---

## 3. Lotes Masivos ARL (`Lotes Masivos`)

![Lotes masivos ARL](./screenshots/03_lotes_masivos.png)

**Propósito operativo:**
Módulo de ingesta rápida (`ModuloBatchSura`) pensado para recibir listados extensos de requerimientos (por ejemplo programaciones mensuales ARL o matrices CSV/texto) y convertirlos en múltiples cotizaciones válidas en una sola operación.

**Cómo opera internamente:**
- **Entrada por archivo o pegado directo (`01 · IMPORTAR SOLICITUDES`)**:
  - Acepta archivos o líneas delimitadas por punto y coma con la estructura exacta:
    `CANAL;Empresa Usuaria;NIT;Email;Municipio;LINEA;Temática SST;Aforo;Espacio;Horas`
- **Cruce automático por fila (`batch-quote-sura` / `batchRowToQuote`)**:
  - Empareja cada fila contra el catálogo de experiencias/servicios (`bancoRag`), identifica la zona de transporte según municipio, calcula costos e insumos homologados y genera el par de salidas `1A` (sin precios) y `1B` (financiera) respetando la línea operativa del rol activo.
- **Resultado y edición posterior**:
  - Cada fila procesada crea o actualiza su borrador en el historial compartido (`cotizacionesGuardadas`), permite exportar resumen/PDFs y puede cargarse individualmente al **Cotizador Tri-Panel** para ajuste fino, diseño o despacho.

**Acceso por rol:** perfiles internos (`Dirección`, `Operaciones`, `Línea A`, `Línea B`), validando en backend y frontend que cada fila corresponda a una línea autorizada para el rol.

---

### Paso de Comercial a operación

Comercial fija la línea en la cotización y registra los datos de las empresas, el alcance y los valores aprobados. Desde una cotización guardada, **Abrir en Lúdica** o **Abrir en Técnica** lleva al servicio correspondiente. Las entradas operativas requieren la aceptación aplicable.

- En **Lúdica → Presupuesto y equipo**, elige un servicio para distribuir horas, tareas y gastos. El resumen muestra el recurso y las horas autorizados por Comercial si existe un pase. En las cotizaciones históricas sin pase muestra el recurso estimado. Desde la agenda asigna la visita y desde la coordinación de campo publica las condiciones para el facilitador.
- En la misma ficha, **Tablas y cálculos del servicio** permite crear módulos con fórmulas y guardar versiones compartidas. Un servicio sin módulos puede copiar los datos y fórmulas de otro servicio lúdico. Estos cuadros sirven para cálculos internos.
- En **Técnica**, recibe la entrada comercial y abre su proyecto. **Presupuesto y cobros** reúne el control 009 y el acceso a los gastos y reembolsos de esa cotización. Usa el PDT para órdenes, actividades, horas, consultores y entregables.
- **Mixta** entra por Técnica. Si ambas líneas van a ejecutar y controlar recursos por separado, emite un servicio por línea con sus propios recursos y horas.

## 4. Línea A · Lúdica (`Experiencias y agenda`)

Módulo dedicado a la gestión pedagógica de dinámicas experienciales y a la programación unificada de actividades en calendario (`LineaLudicaStudio`).

### 4.1 Sub-pestaña `Agenda`

![Línea A - Agenda y programación](./screenshots/04a_ludica_agenda.png)

**Qué resuelve a profundidad:**
- **Calendario unificado multílínea (`LudicaCalendar`)**: muestra en vistas `Mes` y `Semana` (en zona horaria `America/Bogota`) las actividades programadas tanto de Línea A como de Línea B, sincronizadas en tiempo real con PostgreSQL (`calendar_events`) y la app móvil Flutter.
- **Bandeja `Por agendar`**: recibe solicitudes enviadas desde el Cotizador (`activity_scheduling_requests`), permitiendo tomarlas para fijar fecha, hora inicio/fin, facilitador habilitado y ubicación exacta en mapa (`latitude`, `longitude`, dirección).
- **Validaciones en base de datos**: triggers de PostgreSQL (`guard_calendar_facilitator_compliance` y `guard_calendar_past_schedule`) impiden agendar en fechas pasadas o asignar facilitadores sin seguridad social verificada del período correspondiente.
- **Edición, cancelación y exportación**: permite reprogramar o cancelar registrando motivo obligatorio (`event_reschedule_logs`) y descargar la programación en CSV.

### 4.2 Sub-pestaña `Banco de experiencias (Línea A)`

![Línea A - Banco de experiencias](./screenshots/04b_ludica_banco.png)

**Qué resuelve a profundidad:**
- **Catálogo vivo (`124 Experiencias Activas`)**: listado paginado (`Tanda 1 / 13`) con código (`SOL-LUD-001`), tipo de espacio, duración sugerida, objetivos y descripción metodológica, con buscador instantáneo.
- **Creación y vectorización RAG (`Crea una dinámica`)**: al crear una nueva experiencia (`onAddDinamica`), genera embedding vectorial de 768 dimensiones con Gemini y lo persiste vía Edge Function `ingest-rag-dinamica` en `dinamicas_ludicas`, quedando inmediatamente disponible para búsquedas semánticas del Cotizador.
- **Paso directo al Cotizador**: cada ficha puede enviarse con un clic al Cotizador Tri-Panel precargando temática, duración, espacio y notas metodológicas.

**Acceso por rol:** todos los perfiles internos ven Agenda; el catálogo lúdico se habilita para `Dirección`, `Operaciones` y `Línea A · Lúdica`.

---

## 5. Línea B · Técnica (`Operación técnica y proyectos`)

Al entrar en Línea Técnica se abre **Planeación por cliente**. Elige un proyecto, crea un servicio directo o consulta las cotizaciones aceptadas que Comercial destinó a Técnica. Para un servicio directo, registra el pagador y los valores autorizados en **Clientes y alcance**. En la hoja puedes agregar órdenes con vigencia, horas y tope por hora, filtrar por mes y revisar los cobros vinculados a cada orden.

Pulsa **Recorrido guiado** con el proyecto abierto. Usa **Siguiente** y **Anterior** dentro del cuadro resaltado o elige una sección de la barra. La guía explica los ocho cuadros y, para perfiles financieros, vuelve al presupuesto para revisar movimientos. Avanzar o salir de la guía no guarda datos. Los botones de edición y guardado siguen operativos.

La barra numerada refleja el orden de tus cuadros. Pulsa **Organizar** y elige la posición de cada cuadro con su número. Arrastra **Mover** al centro de otro cuadro para intercambiar posiciones o usa **Tamaño** para ajustar las dimensiones. También puedes enfocar esos controles y utilizar las flechas del teclado. **Deshacer** y **Rehacer** afectan solo a la distribución. **Listo** oculta los controles. **Alinear cuadros** compacta la distribución y **Restablecer distribución** recupera los ocho cuadros originales. Durante el recorrido guiado se muestran esos ocho cuadros temporalmente.

**Tablas completas** muestra los cuadros visibles a todo el ancho en el orden elegido. **Volver a mi distribución** recupera las posiciones y tamaños anteriores. En el modo automático las tablas crecen con sus filas. **Ajustar a pantalla** limita la altura de las tablas para comparar secciones y **Mostrar todas las filas** desactiva esa vista compacta.

**+ Cuadro** añade carga por consultor, gastos previstos, actividades sin asignar o notas personales. **Quitar** oculta un cuadro y recuerda su posición en el orden de la hoja. Al recuperarlo con **+ Cuadro**, también se recuperan sus dimensiones si el espacio sigue libre. Solo **Eliminar nota** borra su contenido. La distribución y las notas se guardan por proyecto, cuenta y perfil en este navegador. Si faltan dimensiones de una distribución anterior, la hoja conserva el orden y las notas y vuelve a alinear los cuadros. Las notas no se comparten con el equipo ni se sincronizan con Supabase. El mes y la orden se eligen en **Presupuesto y cobros**. Los gastos previstos corresponden al mes completo.

La hoja de cada cliente y la operación técnica comparten el proyecto, la revisión y el guardado. **Actividades y cronograma** muestra una fila por asignación. Desde ella puedes abrir la asignación, ir al evento de Agenda si está agendado, registrar las horas reales y consultar el estado de revisión. Al registrar un resultado, la fila ofrece el acta 001 asociada. La revisión sigue a cargo del perfil autorizado.

Usa **Resumen técnico** para consultar los pendientes. La barra del proyecto abre los detalles de equipo, actas, riesgos, informes, facturación, cierre e historial en la misma pantalla. **Cerrar detalle** conserva el mes, la orden y la distribución de los cuadros. Los enlaces de Agenda y cotizaciones abren la asignación o entrada correspondiente. La vista de consultores externos mantiene su acceso restringido.

Cada servicio reúne ocho cuadros en la misma hoja. En escritorio, la primera fila muestra la ficha, el diagnóstico y las órdenes. La segunda muestra el presupuesto y las asignaciones. El plan ocupa el ancho completo y los dos últimos cuadros reúnen los recursos de cada mes y los informes. **Ajustar a pantalla** calcula el zoom para la ventana actual, con un mínimo del 45 %. En pantallas estrechas los cuadros se apilan. Las tablas largas tienen desplazamiento propio. Puedes alternar entre **Una columna** y **Ver en cuadrícula**.

En **Plan de trabajo · 003 / 011**, usa **+ Fila del plan** para crear una actividad y el número de fila para editarla con sus fechas. Para cambiar varias filas, elige **Editar celdas**. Pega un rectángulo desde Excel empezando por la primera celda que quieras cambiar, con las columnas en el orden de los encabezados azules. Se admiten hasta 40 filas existentes por guardado. La tecla Tab avanza y Enter baja una fila. Las horas aceptan punto o coma decimal. Los contadores incluyen todo el proyecto, incluso mientras buscas una actividad. **Guardar filas** aplica los cambios en conjunto. Al detectar cambios en la versión de origen, copia tus ediciones antes de cancelar. La cuadrícula conserva los borradores de la sesión por cuenta y proyecto.

En **Control mensual · 009** revisa el presupuesto y los pagos de todos los meses. Selecciona un mes para abrirlo en **Presupuesto y cobros** con todas sus órdenes. Dirección y Operaciones pueden abrir el reparto financiero y descargar el 009 desde este mismo cuadro.

En **Seguimiento · 004 / 005** crea o consulta reportes semanales e informes de avance. Las horas presenciales y virtuales del 004 se toman de las filas que registras. Las horas del 005 salen de las ejecuciones del período. **Ver 005** incluye los aportes, entregables y riesgos. Los documentos aprobados se consultan sin modificar su contenido. La revisión formal continúa en el expediente.

Los botones de creación y edición abren ventanas sobre la hoja. Guarda antes de cerrarlas con **Esc** o **Cerrar ventana**. En **Abrir directorio** puedes crear empresas usuarias o pagadoras y actualizar sus contactos desde **Ver ficha**. Con permisos financieros puedes abrir **Documentos de** cada empresa y adjuntar archivos PDF, DOCX, XLSX, JPG o PNG de hasta 25 MB por archivo. El simulador usa el almacenamiento del navegador. Dropbox sigue pendiente.

La barra de atajos lleva a cada sección. En **Ficha y alcance** se consultan las empresas, documentos e insumos de origen. En **Diagnóstico y oferta** se editan auditorías, accidentalidad, hallazgos y partidas. **Órdenes** reúne las vigencias y el seguimiento de horas. **Presupuesto y cobros** y **Actividades y cronograma** comparten los filtros de mes y orden. Los cambios alimentan también los formatos GPS-FOR-003 y GPS-FOR-009.

En **Crear proyecto o servicio**, selecciona **Empresa usuaria** y **Empresa cliente** o crea cada una desde el mismo formulario. Si coinciden, basta con elegir la usuaria. Si el proyecto viene de una cotización aprobada, **Completar datos de la empresa** permite agregar la dirección, el municipio, los datos del contacto y el correo de facturación de la empresa vinculada. El formulario toma el contacto guardado y el directorio conserva el resto de la ficha. En la web conectada se requiere la migración `20261216000001_technical_company_details.sql`.

Los botones **−** y **+** ajustan el tamaño de la hoja. Pulsa el porcentaje para volver al 100 %. **Ampliar vista** ocupa la ventana y se cierra con **Esc** o con el mismo botón. Activa **Mover tablas** para arrastrar desde una celda o un encabezado con el ratón. Los campos siguen disponibles para editar y las pantallas táctiles conservan el desplazamiento con el dedo.

En **Actividad del plan** puedes tomar una acción del diagnóstico o una partida de la oferta guardados como punto de partida. Las partidas de oferta empiezan como incluidas en la oferta y puedes ajustar la facturación por fila. Elegir una sugerencia rellena el borrador. Las horas y costos se registran al guardar, con las mismas validaciones del servicio.

En **Previsión de gastos e imprevistos**, distribuye el recurso mensual, reserva imprevistos y detalla insumos, transporte y obsequios. El botón de importación copia las partidas de origen al mes elegido. Revisa las cantidades antes de guardar. El saldo proyectado considera reserva, costos previstos y honorarios comprometidos. El saldo real usa los recursos aprobados y los movimientos pagados.

Registra una fila por consultor y día. **Guardar plan sin asignar** conserva las actividades antes de elegir al equipo. Con **Guardar y asignar**, una capacitación incluida en la oferta puede tener costo interno. La referencia PNP se guarda con las nuevas actividades. Al indicar hora de inicio, la cuenta vinculada y la ubicación permiten crear la visita en la agenda. Para programar más tarde, guarda la asignación sin hora y abre el expediente. Los borradores del presupuesto y de las filas de trabajo se conservan en la pestaña actual por cuenta, perfil, mes y proyecto.

En **Movimientos**, Dirección y Operaciones pueden registrar gastos, facturas, pagos a consultores y recursos adicionales. Si hay órdenes activas, selecciona primero la orden correspondiente. La columna de facturación recoge las facturas vigentes y el importe por cobrar considera las pendientes del mes seleccionado.

La activación requiere la migración `20261215000001_service_clients_and_resources.sql`, la función `quotation-logistics-mail` actualizada y la configuración de correo del servidor. El almacenamiento privado admite PDF, DOCX, XLSX, JPG y PNG de hasta 25 MB por archivo para Dirección y Operaciones.

Módulo especializado (`TechnicalLineModule`) para la gestión técnica y económica de proyectos y servicios de consultoría SST: recepción de órdenes comerciales, presupuestos operativos, liquidación por consultor, programación en calendario, bitácora, entregables y cierre sin mezclar precios comerciales con costos operativos.

### 5.1 Sub-pestaña `Operación y proyectos`

![Línea B - Operación y proyectos](./screenshots/05a_tecnica_operacion.png)

**Qué resuelve a profundidad:**
- **Recepción desde comercial (`Entradas comerciales por recibir`)**: toma cotizaciones aprobadas de Línea B y las convierte en un `technical_workspace` operativo.
- **Creación directa (`+ Crear proyecto o servicio`)**: permite abrir proyectos técnicos propios con datos reales de empresa, orden, responsable y tratamiento.
- **Gestión interna por proyecto**: al abrir un proyecto (gestionado por la Edge Function `technical-workflow`), integra pestañas de resumen, **presupuesto técnico** (horas, tarifas por consultor y cálculo económico en vivo), **programación en calendario** sincronizada con `calendar_events` (con co-responsables, `arl_name` y consecutivo), bitácora operativa, revisión del cliente por enlace seguro (`technical-client-review`) y cierre.
- **Modo local o nube (`Trabajar en este navegador` / `Actualizar`)**: controla si se trabaja con borrador local o sincronizado directamente con Supabase.

### 5.2 Sub-pestaña `Observaciones y alertas`

![Línea B - Observaciones y alertas](./screenshots/05b_tecnica_observaciones.png)

**Qué resuelve a profundidad:**
- **Seguimiento independiente (`+ Registrar seguimiento`)**: permite documentar riesgos, compromisos o hallazgos incluso antes de que exista un proyecto abierto o sin estar atado a una orden puntual.
- **Trazabilidad y notificaciones**: cada observación tiene estado (`Abierto`, `En curso`, `Cerrado`), tipo y alertas automáticas que llegan a la campana `Avisos técnicos` de la barra superior.

### 5.3 Sub-pestaña `Consultores`

![Línea B - Consultores técnicos](./screenshots/05c_tecnica_consultores.png)

**Qué resuelve a profundidad:**
- **Directorio de consultores técnicos**: lista cada especialista activo con su nivel registrado (`Pendiente`, `INTERMEDIO`, etc.), tarifa de referencia por hora y estado de vinculación a cuenta de usuario.
- **Actualización con auditoría (`Administrar ficha`)**: cualquier ajuste de nivel, tarifa o estado activo exige ingresar el **motivo del cambio** y guarda historial sin alterar retroactivamente tarifas pactadas en asignaciones anteriores.

**Acceso por rol:** `Dirección`, `Operaciones` y `Línea B · Técnica`.

---

## 6. Operaciones y Auditoría (`Operaciones`)

Centro de control administrativo, legal y financiero en terreno (`ModuloOperacionesAuditoria`).

### 6.1 Sub-pestaña `Cuentas de Cobro y Liquidación Facilitadores`

**Retención y Purga** muestra los soportes que retiraste hoy en cuentas pagadas. Usa **Recuperar soportes** con la misma cuenta activa de Operaciones o Dirección y el mismo perfil. La operación restaura las referencias y los adjuntos de la misma cuenta sin repetir el pago. Si los soportes cambiaron, se bloquea el reemplazo. Los archivos eliminados fuera de SIGGY no se reconstruyen.

La recuperación de soportes requiere la migración `20261218000002_billing_daily_recovery.sql`. La copia queda privada en PostgreSQL y vence a medianoche de Colombia. Con `pg_cron` se limpia a las 05:00 UTC. Sin ese complemento la siguiente operación de retención limpia las copias vencidas. Si falta la migración o falla la conexión, la interfaz informa el error y conserva la caché.


![Operaciones - Cuentas de Cobro](./screenshots/06a_operaciones_cuentas_cobro.png)

- **Mesa de Control** muestra la lista y los indicadores del mes elegido. Marca **Ver cuentas de todos los períodos** para incluir otros meses. Los filtros de estado se aplican a la lista. Las cuentas en revisión aparecen con las radicadas y las que requieren detalles con las devueltas.
- **Total radicado** excluye los borradores. El porcentaje indica qué parte del importe radicado está aprobada o pagada. Las cuentas rechazadas siguen en el total presentado.
- **Revisión** comprueba la versión al aprobar, rechazar o devolver. Si otra persona cambió la cuenta, incluso si solo reemplazó un soporte y el importe sigue igual, actualiza la lista y revisa la nueva versión. Si el aviso falla después de confirmar la revisión, comprueba el estado guardado antes de repetir una acción.
- **Descargar agenda (.csv)** descarga la agenda del período elegido en CSV. **Retención y Purga** se aplica a los soportes de las cuentas pagadas que cumplen el plazo, independientemente del mes mostrado.

### 6.2 Sub-pestaña `Seguridad social y facilitadores`

El soporte de seguridad social es el comprobante de pago de la planilla integrada de liquidación de aportes (PILA) del período correspondiente.

![Operaciones - Seguridad social y facilitadores](./screenshots/06b_operaciones_pila.png)

**Qué resuelve a profundidad:**
- **Lectura documental con IA (`Planillas y evidencias de campo`)**: mediante `Subir Archivo para Auditoría`, Gemini Vision analiza planillas de seguridad social (PDF o imagen) para extraer cotizante, cédula, número de planilla, período, EPS, ARL, clase de riesgo y estado de pago.
- **Habilitación o bloqueo en PostgreSQL (`Habilitación de facilitadores`)**: tabla maestra donde Operaciones puede registrar nuevos facilitadores (`+ Registrar Facilitador`), habilitar una planilla vigente tras verificar soporte en Storage (`verify-pila-compliance`) o **revocar/bloquear** inmediatamente al facilitador en `validaciones_seguridad_social` (`bloqueado_para_servicio = true`), bloqueando su asignación tanto en Cotizador como en Agenda.

### 6.3 Sub-pestaña `Bandeja Despachos y Paquetes ARL`

![Operaciones - Bandeja de Despachos y Paquetes ARL](./screenshots/06c_operaciones_bandeja_arl.png)

**Qué resuelve a profundidad:**
- **Trazabilidad de correos y aprobaciones (`Bandeja de operaciones`)**: registra qué propuesta fue despachada al cliente (Salida 1A cero precios), qué copia recibió el gestor ARL (Salida 1B), identificador de aprobación del cliente y fecha de despacho.
- **Radicación de paquetes de auditoría (`Registrar auditoría`)**: compila actas de asistencia firmadas, evidencias fotográficas y planilla de seguridad social vigente del facilitador para generar paquetes auditables exigidos por la ARL.

**Acceso por rol:** `Dirección` y `Operaciones`.

---

## 7. Logística y Transporte (`Logística`)

Módulo de cadena de suministro física, tarifas geográficas y bodega (`ModuloLogisticaTransporte` + `ModuloCarritoBodega`).

### 7.1 Sub-pestaña `Despachos y tarifas`

![Logística - Despachos y transporte](./screenshots/07a_logistica_despachos.png)

**Qué resuelve a profundidad:**
- **Ciclo de entregas (`Despachos y transporte`)**: administra las órdenes logísticas vinculadas a cotizaciones (`ordenes_logistica_insumos`), permitiendo filtrar por estado (`Todas las órdenes`, `Programadas`, `Solicitadas`, `En ruta`, `Entregadas`) y avanzar el estado operativo de cada despacho.
- **Tabulador de zonas de transporte**: en la parte inferior permite crear zonas geográficas (`zonas_transporte`) con municipios incluidos, proveedor, peajes, viáticos y editar en línea la tarifa base de transporte que luego consume automáticamente el Cotizador.

### 7.2 Sub-pestaña `Bodega y pedidos`

![Logística - Bodega y SKU](./screenshots/07b_logistica_bodega.png)

**Qué resuelve a profundidad:**
- **Trazabilidad SKU / QR (`Bodega & Requisición de Dotación SST`)**: controla los elementos almacenados en **Bodega El Nuevo Bosque** (`Catálogo & Armar Carrito`, `Historial de Pedidos`, `+ Registrar Elemento (SKU)`).
- **Control de existencias y entregas**: muestra métricas de SKUs codificados, carrito actual, pedidos por despachar y unidades activas en campo, permitiendo armar requisiciones de salida y auditar el retorno físico de cada insumo o dotación.

**Acceso por rol:** `Dirección` y `Operaciones`.

---

## 8. Portal del Facilitador (`Portal Facilitador`)

Portal de campo (`PortalFacilitadorExterno`) diseñado con aislamiento estricto de privacidad: cuando ingresa un `facilitador_externo`, solo ve su propia ficha, sus propios soportes y sus actividades asignadas, sin acceso a tarifas de venta al cliente ni márgenes de la empresa.

### 8.1 Sub-pestaña `01 · Seguridad social y evidencias`

![Portal del Facilitador - Seguridad social y evidencias](./screenshots/08a_portal_facilitador_pila.png)

**Qué resuelve a profundidad:**
- **Presentación del soporte de seguridad social (`01 · SEGURIDAD SOCIAL`)**: el facilitador selecciona período, número de planilla, ARL y sube su comprobante en PDF o imagen al bucket privado `auditoria-operaciones` mediante `verify-pila-compliance`. Por seguridad, la carga propia del facilitador deja la planilla pendiente de revisión (`verificado_por_operaciones = false`) hasta que Operaciones la apruebe.
- **Cierre de servicio en campo (`02 · CIERRE DEL SERVICIO`)**: carga el listado/acta de asistencia firmada y la evidencia fotográfica real ligada al consecutivo ejecutado.

### 8.2 Sub-pestaña `02 · Mis Cuentas de Cobro y Liquidación`

![Portal del Facilitador - Cuentas de Cobro](./screenshots/08b_portal_facilitador_cobros.png)

**Qué resuelve a profundidad:**
- **Generar Cuenta desde mi Agenda** prepara un borrador con las visitas completadas disponibles y las ejecuciones técnicas reconocidas. Los honorarios de una visita ordinaria se estiman con la duración completa, incluidos los minutos, y la tarifa declarada. Las ejecuciones técnicas conservan la tarifa pactada. Comprueba las cifras antes de radicar en Operaciones.
- **Entendido** marca un aviso de cobro como leído. Los pendientes aparecen primero. Si la conexión falla, vuelve a intentar cuando SIGGY pueda confirmar la lectura.

**Sub-pestañas adicionales visibles en la barra del portal:**
- **`03 · Bodega, Códigos SKU y Carrito de Dotación`**: permite solicitar insumos o dotación requerida para sus jornadas.

**Acceso por rol:** `Facilitador` (bloqueado a su propia cuenta), `Dirección` y `Operaciones` (con selector de facilitador para supervisión).

---

## 9. Centro de Conocimiento y Gobernanza IA (`Gobernanza IA`)

Módulo exclusivo de **Dirección General** (`ModuloGobernanzaRag`) para aprovisionamiento logístico asistido, trazabilidad de equipos tecnológicos y entrenamiento del motor de IA.

### 9.1 Sub-pestaña `Plan Logístico & Compras IA`

![Gobernanza IA - Plan Logístico y Compras](./screenshots/09a_gobernanza_plan_compras.png)

**Qué resuelve a profundidad:**
- **Planeación de compras por cotización (`ModuloLogisticaInsumosIA`)**: toma una cotización (`COT-SURA-280418`), analiza aforo, duración y requerimientos con Gemini (`Generar Plan con IA`) y estima lista de consumibles, presupuesto total de compras y equipos requeridos de bodega.
- **Salida operativa rápida**: permite copiar el resumen de compras y logística listo para compartir por WhatsApp (`Copiar para WhatsApp`).

### 9.2 Sub-pestaña `Inventario Tecnológico & Custodia Móvil`

![Gobernanza IA - Inventario Tecnológico](./screenshots/09b_gobernanza_inventario_tech.png)

**Qué resuelve a profundidad:**
- **Trazabilidad QR integrada con Flutter (`ModuloInventarioTecnologico`)**: controla activos críticos como visores de Realidad Virtual (`VISORES REALIDAD VIRTUAL: 2 / 2`), tablets de evaluación (`3 / 3`), equipos actualmente en campo y actas digitales de custodia.
- **Control de préstamos y reservas**: sincroniza reservas automáticas del Cotizador con entregas/devoluciones físicas registradas desde web o desde el escáner QR móvil (`custodia_dispositivos` / `inventario_tecnologico`).

### 9.3 Sub-pestaña `Gobernanza RAG & Memoria IA`

![Gobernanza IA - RAG y Memoria IA](./screenshots/09c_gobernanza_rag_ia.png)

**Qué resuelve a profundidad:**
- **Aprendizaje continuo (`DIFFS COSECHADOS`)**: recolecta correcciones reales hechas por humanos sobre salidas de la IA (`ai_training_diffs`, midiendo distancia de edición Levenshtein) para usarlas como ejemplos *Few-Shot* en futuras propuestas.
- **Ingesta documental (`Documentos y plantillas` / `+ Subir documento`)**: procesa PDFs o fichas históricas reales para alinear el vocabulario técnico y estructura de cronogramas de Gemini, además de permitir reindexar embeddings 768-d de todo el catálogo.

**Acceso por rol:** exclusivamente `Dirección` (`gerencia_general`).

---

## 10. Usuarios y Accesos (`Usuarios`)

![Usuarios y accesos](./screenshots/10_usuarios_accesos.png)

**Propósito operativo:**
Panel administrativo exclusivo de **Dirección** (`UserAccessPanel` conectado a la Edge Function `manage-users`) para gobernar identidad, permisos RLS y vinculaciones de personal en Supabase.

**Capacidades detalladas:**
- **Resumen superior en tiempo real**: muestra cuentas activas (`1 / 1 registradas`), solicitudes pendientes por aprobar, invitaciones sin completar contraseña y fichas de facilitador disponibles sin cuenta vinculada (`5`).
- **Aprobación o rechazo de solicitudes (`Solicitudes por revisar`)**: permite asignar el rol definitivo y, si es `facilitador_externo`, vincular su ficha antes de aprobar y disparar la invitación o enlace de recuperación por correo (con protección contra doble procesamiento por *lease token*).
- **Altas y vinculaciones directas**: acordeones para crear primero una ficha real de facilitador en `public.facilitadores` o invitar directamente por correo sin esperar solicitud previa.
- **Directorio de cuentas y bloqueo inmediato**:
  - Permite filtrar por nombre/correo, rol y estado (`Activos`, `Suspendidos`, `Invitación pendiente`).
  - Permite cambiar perfil, cambiar o desvincular ficha de facilitador, reenviar enlace de clave (`resend_access_link`) y activar o **suspender/bloquear** una cuenta de inmediato: el bloqueo actualiza `app_user_access.active = false`, aplica `ban_duration` en Supabase Auth y cierra sesiones abiertas en tiempo real vía suscripción a `app_user_access` en `AuthBoundary`.
  - Incluye protección a nivel de trigger PostgreSQL (`guard_app_access_changes`) para impedir desactivar o eliminar la última cuenta activa de **Dirección**.

## Piloto de planificación y gastos

- **Operaciones → + Facilitador** guarda la ficha con documento, nombre, municipio, teléfono, correo, especialidad, línea y tarifa. La verificación de la seguridad social y la invitación de acceso desde Usuarios se hacen por separado.
- **Cotizador → Datos del servicio** define la línea que recibe la aceptación. En **Presupuesto → Transporte y hospedaje**, agrega noches y costo en la tabla. Para convenios registra solo lo que la ARL informó. El cálculo limita la recuperación estimada al gasto del concepto. Las opciones de IA reciben los importes sin aumentar el límite disponible ni modificar el precio al cliente.
- **Lúdica → Planificación y gastos** parte del costo directo y las horas de equipo de la cotización aceptada. Distribuye tareas, horas y tarifas por persona. Al guardar, las personas de las filas de personal se proponen en la solicitud pendiente. La agenda confirma quiénes tienen cuenta y habilitación. Para proyectos de **Técnica**, las asignaciones se confirman en el expediente. Su panel de gastos sirve para el seguimiento de la cotización.
- Registra el pago real, valor reconocido por la ARL y dinero devuelto. Para legalizar o registrar devoluciones se requiere una referencia de soporte. El disponible descuenta el mayor entre el valor previsto y el pagado por fila y suma solo lo devuelto. Se conserva cada versión. Estos registros de planificación no emiten una cuenta, autorizan un pago ni reemplazan los movimientos de tesorería.
- **Sugerencias** guarda reportes escritos de fallos e ideas junto con la sección abierta. La cuenta de desarrollo se verifica por separado y se configura en el servidor en `suggestion_destination`. Antes de configurarla cada persona ve solo sus mensajes. Tras la vinculación se muestran las conversaciones y un contador de pendientes a la cuenta elegida. El chat muestra los últimos cien mensajes por conversación.

## Precios, facilitadores y propuestas

Consulta el [recorrido de cotización a cobro](flujo-cotizacion-piloto.md). Mis precios permite crear, editar y retirar valores personales por línea y elegir una tarifa por hora para personal nuevo. Las sugerencias logísticas se revisan antes del guardado. Un plan con avances permite consultarlas sin sustituir el trabajo realizado.


### Buzón y agenda web

En SIGGY, abre Sugerencias desde el botón de escritorio o el menú móvil. En el calendario, usa el botón de sugerencias. Elige el apartado y la acción.

- **Sugerir mejora** envía un mensaje privado en SIGGY. La cuenta de desarrollo recibe el aviso en su buzón y puede contestar en el mismo hilo.
- **Reportar fallo** prepara el apartado y el texto para WhatsApp. La persona revisa el mensaje y confirma el envío en WhatsApp. El fallo no se duplica en el buzón. Evita datos privados y contraseñas.
- La función `suggestion_chat` recibe la identidad de la sesión. El destino se configura en `suggestion_destination`. El contacto de WhatsApp se entrega a cuentas activas que abren el buzón, sin incluirlo en los archivos públicos.

## Mis listas

En Mi cuenta → Mis listas se organizan las sugerencias de cada campo por catálogo. Las sugerencias personales se separan por cuenta y perfil. Los perfiles de dirección, operaciones y coordinación de línea pueden publicar una opción explícitamente para el equipo. Las compartidas son visibles para todos los perfiles activos, así que usa términos de trabajo, sin datos privados. Ocultar una sugerencia no cambia registros anteriores ni elimina una opción idéntica de otra lista o una opción base del sistema. Los estados, permisos y reglas financieras se conservan.

## Panel operativo

Al abrir Mi centro con un perfil interno, la bandeja reúne órdenes recibidas y pendientes de las fuentes autorizadas. Los botones filtran la lista. Una orden puede aparecer en varios filtros. Dirección y Operaciones pueden filtrar por línea. Las cuentas abiertas generales aparecen al consultar ambas líneas. En una orden pendiente el supervisor puede corregirla. En una aprobada, Abrir en Lúdica o Técnica lleva a la orden seleccionada. El vencimiento del panel se refiere a la vigencia indicada por la entidad emisora.

## Órdenes y asignaciones en Lúdica y Técnica

Selecciona la orden en tu línea. En **Mapa**, cada rama corresponde a una actividad. Abre una persona para consultar su horario, respuesta y entregas disponibles. **Elegir persona** permite seleccionar por nombre o especialidad. También puedes arrastrar a la persona a la actividad. El formulario se abre para revisar los datos y la asignación se confirma al guardar. En Lúdica se conserva el equipo de la visita y las horas individuales se ajustan en la coordinación de campo. En Técnica cada asignación se programa por separado.

**Tabla** compara las horas por persona y, con permiso, las tarifas y los honorarios estimados. La duración de una visita compartida puede diferir de la suma de las horas individuales. Las respuestas rechazadas se excluyen del total. **Calendario** muestra la semana en hora de Cartagena. Usa **Ampliar área** para ocultar la lista de órdenes. Para revisar archivos y aprobar la conclusión abre **Equipo, horas y documentos de la orden**. El avance móvil corresponde a los documentos de la persona en esa visita.

**Asignar con formulario** está disponible en las tres vistas cuando la orden tiene actividades que admiten nuevas asignaciones. Selecciona actividad y persona, pulsa **Continuar** y confirma los datos en el formulario de la línea. Desde **Tabla** también puedes pulsar **Asignar persona** en la fila de la actividad. Para modificar un trabajo existente usa **Editar asignación** en Técnica o **Horas y tarifa** en Lúdica. En Lúdica, **Editar equipo** permite cambiar integrantes y la visita conserva su horario común.

## Órdenes, horas y disponibilidad · diciembre de 2026

En cotizaciones, el total comercial queda como referencia. El saldo operativo usa el recurso autorizado por Comercial. Si falta la autorización, no se calcula el saldo sobre el importe con IVA. El saldo de asignaciones solo descuenta honorarios y viáticos. Consulta la planificación para los demás costos.

En el mapa de asignación, escribe las horas de cada persona en formato decimal o en horas y minutos. Por ejemplo, 1,5 y 1:30 equivalen a 90 minutos. Si una cifra es inválida, el reparto conserva la última distribución válida y la confirmación queda pendiente. **Repartir por igual** borra los ajustes de esa actividad y distribuye los minutos disponibles entre sus integrantes.

La duración en agenda corresponde al tiempo de la visita. Las horas-persona suman los minutos de cada integrante. Una visita de dos horas con tres personas asignadas dos horas cada una consume seis horas-persona. Los rechazos se excluyen del reparto. En Colmena comprueba las cantidades solicitada, ejecutada y pendiente. Revisa si las horas disponibles cubren las sedes y el equipo antes de enviar la orden.

En Lotes, usa un separador consistente y encierra entre comillas los textos que lo contengan. Las diez columnas son canal, empresa usuaria, NIT, correo, municipio, línea, temática, aforo, espacio y horas. Indica Lúdica o Técnica. Puedes añadir latitud y longitud de salida y latitud y longitud de llegada para estimar un viaje de ida y regreso en Cartagena. Sin coordenadas se muestra la tarifa de zona. Confirma fechas, equipo y trayectos al editar el borrador. El documento de lote no asigna personas. Si falta el detalle del cronograma se muestra la actividad como un solo bloque por su duración registrada.

En la cuadrícula técnica usa importes sin separadores de miles o el formato colombiano. Al confirmar una celda monetaria escrita como 25.000 se normaliza a 25000. En caso de duda verifica el importe antes de guardar.

## Recepción de órdenes

Abre **Recepción de órdenes** desde el menú principal, la búsqueda o el acceso de Operaciones. Tiene su propia página en `?modulo=recepcion`. Usa **Cotizador** para volver a la propuesta. Al salir de una edición, se pide confirmación. Los borradores de órdenes nuevas se conservan en la pestaña y las correcciones de supervisión sin enviar se descartan.

En Colmena, **Distribución por sede** permite añadir o quitar filas y cambiar horas por ubicación. El reparto se compara con las horas pendientes de programación. Puedes guardar un reparto incompleto para revisión. La agenda de Lúdica y el plan de Técnica ofrecen las sedes cuando la suma coincide y cada sede tiene un nombre único.

Comprueba el nombre, teléfono y correo del contacto. Cuando la orden trae un correo general distinto se conserva aparte. Cada entregable tiene un nombre y sus instrucciones. El nombre alimenta la lista de documentos para Flutter. Si la fuente está cortada, revisa las instrucciones antes de aprobar. Los registros anteriores se separan al abrir el formulario sin reescribirlos en bloque.

**SURA** separa el contacto, el teléfono, el responsable de empresa y el prestador. En el formato de orden de compra con centro de trabajo y horas, revisa el reparto sugerido y los informes de actividad y facturación. El anexo de riesgos se incorpora cuando la referencia coincide. Las fechas de entrega no fijan por sí solas la hora de la visita.

**Seguros Bolívar** conserva por separado pacto de empresa, cronograma y secuencia de orden. Si no hay secuencia, se asigna una referencia provisional al guardar. El código de centro no sustituye el nombre de sede. La cantidad programada de materiales o servicios no equivale a horas. El reparto solo se sugiere con horas explícitas. Verifica el cargo del contacto y los entregables antes de enviar a supervisión.

### Verificación contra el original

Al pegar una orden de ARL, la opción **Conservar el mensaje original** guarda el texto junto a la ficha. Puedes desmarcarla antes del envío. Supervisión y los perfiles con acceso a la orden pueden consultarlo en **Mensaje original recibido**. No se incorpora como texto de la actividad ni como entregable. Para PDF sigue disponible el adjunto original cuando se confirma la subida. Los datos que no se conservaron en órdenes anteriores no se recuperan automáticamente.

Despliega los grupos de datos de la ARL para comparar códigos y valores con la fuente. Revisa los campos vacíos y las instrucciones truncadas. Los valores cero se conservan. Si el portal presenta varias opciones sin indicar la elegida, verifica la selección antes de completar ese dato. El límite compartido del registro es de 20 000 bytes de datos adicionales. Si se supera, se avisa antes del envío.

### Órdenes pendientes y destino

Selecciona **Línea A · Lúdica** o **Línea B · Técnica** antes de enviar. Si sales antes de elegir, la orden nueva solo queda como borrador en esa pestaña. Las órdenes anteriores sin destino aparecen con **Asignar línea**. El autor usa **Editar orden** para corregir una pendiente y **Guardar cambios** para mantenerla en supervisión. Puedes confirmarla tú mismo si tienes acceso operativo a la línea de destino. Si alguien ya modificó la orden, actualiza la bandeja y revisa la versión nueva.

La tarjeta muestra empresa, actividad, vencimiento, horas y valor. Abre **Ver detalles y documentos** para consultar las indicaciones completas, soportes y datos del formato.

En **Órdenes recibidas** de Técnica y Lúdica se muestran por separado los conteos en supervisión y por planificar. Quien registró la orden puede editarla. Usa **Confirmar y planificar** en Técnica o **Confirmar y agendar** en Lúdica. También puede revisarla otra persona autorizada. Solo las aprobadas quedan disponibles para vincular proyectos o agendar actividades.

En Técnica abre **Actividades de la orden** y tendrás la primera actividad lista para editar con nombre, duración e indicaciones de la orden. Pulsa **Guardar actividad** directamente o usa **Crear por sede** antes de editar. Con **Otra actividad** agregas una fila con el tiempo disponible. Guarda los cambios para compartirlo con el equipo de Técnica. En el servicio, pulsa **Abrir actividades y asignar equipo**. Los campos de la orden están en **Revisar datos de la orden**. Crea las actividades preparadas juntas o individualmente. En el mapa, elige un facilitador por actividad y guarda su horario. Desde **Todas las recibidas**, usa **Actividades y equipo** para volver al tablero. Las tarjetas de preparación no reservan horas en agenda ni notifican a los facilitadores. Las asignaciones se hacen desde el tablero de la orden registrada.

En **Actividades**, cada fila tiene su propio nombre, horas y minutos. Usa **Descripción** para personalizar las indicaciones de una sola actividad. **Repartir por igual** distribuye todos los minutos autorizados entre las filas y asigna el sobrante de un minuto a cada una de las primeras filas que corresponda. **Deshacer** revierte el último reparto o eliminación antes de seguir editando. Guarda las actividades antes de salir.

En el mapa de Técnica selecciona la actividad y el facilitador. Revisa las horas individuales y el pago por hora. El formulario sugiere el saldo inferior a un día y calcula el fin a partir del inicio. Ajusta las horas si participan varias personas. **Asignar y agendar** envía la visita al calendario de la persona vinculada tras la sincronización. Una asignación sin horario queda pendiente de agendar. El mapa de ubicación, los documentos y la repetición se despliegan cuando se necesitan.

### Asignar desde una orden recibida en Técnica

Pulsa **Confirmar y asignar** o **Asignar facilitadores**. Elige a la persona en cada actividad y pulsa **Asignar**. Puedes repetir la misma persona en todas las sedes. SIGGY usa las actividades guardadas o propone una por sede si sus horas coinciden con el total. El servicio se crea con los datos de la orden. Para elegir un proyecto distinto antes de asignar, abre **Más opciones**.

Cada persona elegida recibe las horas de su actividad. Las filas sin persona quedan en el tablero. Si deseas dividir las horas entre varias personas, abre **Repartir horas con otra persona** y asigna las horas restantes en el tablero. Una asignación rápida conserva el estado **Por programar**. Para que aparezca en el calendario, abre la asignación y completa el horario y el punto en el mapa.

### Pago por asignación en Técnica

Al elegir una persona, SIGGY propone su tarifa por hora si está disponible. Para cada actividad puedes cambiar la tarifa y escribir el transporte estimado de esa persona en COP. Si el transporte queda vacío, solo se muestran los honorarios. Un cero indica que no prevés ese gasto. El total previsto suma los honorarios por los minutos asignados y el transporte individual una sola vez. El importe de transporte de la orden es una referencia independiente.

La estimación se guarda en la asignación y puede revisarse desde el mapa. El encargado conserva la autorización del transporte en Cuentas de cobro. Para calcular el saldo, SIGGY descuenta el mayor entre los viáticos totales de la orden y la suma del transporte estimado por persona. Incluye el transporte al registrar el total de viáticos.

### Requisitos de entrega y calendario

En Lúdica y Técnica, abre **Documentos a entregar**. Marca los documentos frecuentes o añade un nombre. Los nombres nuevos de hasta 200 caracteres se guardan en tu lista personal. Para compartirlos u ocultarlos, abre **Mi cuenta → Mis listas → Documentos de entrega**. Ocultarlos conserva las actividades anteriores. Las instrucciones extensas se conservan en el entregable. Cada integrante tiene su propia entrega e historial. Los archivos de la actividad se suman a los requisitos generales de la orden, sin repetir nombres idénticos. Una lista personalizada en Seguimiento tiene prioridad. Si hay entregas o cobros, se protege la lista utilizada.

En Técnica elige al facilitador y pulsa **Agendar ahora** para confirmar el inicio en hora de Cartagena y el punto del mapa. SIGGY calcula el fin con las horas de esa persona. Las visitas deben terminar el mismo día. Si falta el horario o el lugar, puedes dejar la asignación pendiente y programarla desde el tablero. En las órdenes de Lúdica revisa **Archivos por persona** al agendar la jornada.

El facilitador abre la visita en Calendario y consulta los documentos que debe subir. Antes de enviar, verifica que estén completos, derechos y legibles. El equipo revisa las entregas por persona y puede aprobarlas o devolverlas con una observación. La persona puede corregir el archivo sin perder el historial.

En Lúdica, al agendar una orden directa o una cotización con equipo, revisa las horas, la tarifa y el transporte de cada persona. Al guardar se publican juntos la visita y los planes individuales. Si algún plan falla, corrige el dato y vuelve a guardar. En visitas existentes usa **Horas y tarifa**. Antes del cierre confirma las horas realizadas y aprueba los archivos requeridos.

### Asignar desde una orden técnica

La tarjeta de la orden reúne el origen, el número, la empresa y el servicio. En el cotizador se muestra la duración cotizada. Lúdica indica las horas programadas en agenda y Técnica, las asignadas al equipo. En Logística, pulsa el código de despacho para consultar su destino y estado.

Abre **Organizar actividades**. El mapa conecta la orden con sus actividades y el equipo de cada una. Usa **Editar actividad** para cambiar el nombre y la duración. Pulsa **Crear otra actividad** en la tarjeta para añadir una rama a la misma orden. Recibe las horas libres. Si no quedan, ajusta la duración de otra actividad o elige repartir las horas entre todas. En **Documentos a entregar** edita la lista de requisitos. Si corresponde, divide la actividad por sedes. Arrastra cada persona a la misma actividad o elige **Añadir facilitador** varias veces. Las horas se reparten en minutos entre las personas sin horas manuales. **Repartir por igual** en el equipo restablece el reparto de esa actividad. Ajusta el pago, el transporte y el calendario por persona. Si el equipo comparte una visita, completa el calendario de una persona y pulsa **Usar inicio y lugar**. Se copian la fecha, la hora de inicio y el punto del mapa a quienes aún no han abierto su horario en esa actividad. Cada persona conserva sus horas y su pago. Revisa las horas de salida antes de confirmar. Guardar actividades conserva el plan sin asignar personas. Confirma la asignación para registrar el equipo y abrir el tablero. Si la orden trae una fecha exacta o una hora, el mapa conserva cada dato disponible. Cuando solo hay un intervalo, elige el día de visita. El inicio de vigencia se puede elegir con un clic cuando corresponda. Las visitas sin horario y ubicación quedan por agendar.

**Nuevo servicio** toma la empresa usuaria y la cliente de la orden. Si falta una ficha en el directorio, se utiliza la información de la orden sin crear registros en el directorio. Puedes vincular una empresa existente o registrarla con sus datos completos.

En **Órdenes recibidas** puedes buscar tanto órdenes como cotizaciones aceptadas pendientes de la línea. En Técnica, pulsa **Organizar actividades** para una orden o **Planificar** para una cotización con recursos confirmados. **Proyectos y servicios** contiene la búsqueda de proyectos y el alta directa. En Lúdica, usa **Agendar** en las cotizaciones pendientes y abre **Actividades y equipo** para el seguimiento.

### Dónde trabajar con órdenes

- **Técnica → Órdenes y proyectos** abre la pestaña **Órdenes recibidas**. Usa las pestañas superiores para cambiar de sección. En **Proyectos y servicios** se filtra por estado o tipo, se retoma un proyecto y se crea un servicio directo. Abre la orden dentro del proyecto para distribuir horas y revisar entregas. La pestaña **Configuración** reúne el modo local y, para Gerencia, las reglas de revisión y cobro.
- **Lúdica → Órdenes** reúne solicitudes y cotizaciones. En **Actividades y equipo** se consultan las asignaciones. La agenda conserva el acceso a las órdenes cuando programas una actividad.
- **Mi centro → Panel operativo** permite revisar una orden y abrirla en su línea. En **Reglas**, Gerencia configura los documentos y porcentajes predeterminados. Los registros de consulta siguen en **Gerencia**.

En el mapa de Técnica puedes copiar el equipo a las actividades que siguen sin personas. Se reparten las horas de cada actividad por igual, con las tarifas de cada perfil. Revisa los ajustes individuales. **Agenda prevista** ordena las visitas por fecha y permite saltar a cada asignación. El estimado suma honorarios y transporte registrado.

### Materiales opcionales
En la orden, abre **Materiales** para elegir o escribir un recurso y su cantidad. Puedes dejarlo vacío. Las actividades nuevas toman las indicaciones de la orden y permiten ajustar sus materiales por separado. Para cambiarlos después, edita la actividad en Técnica o el evento en Lúdica. Se guardan en las indicaciones que recibe el calendario. Las sugerencias se gestionan en **Mi cuenta → Mis listas → Materiales y recursos**. Anotar materiales no reserva existencias ni modifica el presupuesto o los documentos exigidos.


En Organizar actividades, el mapa permite acercar y alejar del 25 % al 175 %, ajustar al ancho y volver al 100 % pulsando el porcentaje. La escala es local y conserva las asignaciones.


Materiales es opcional en la orden y la actividad. Elegir de bodega vincula una referencia y su cantidad. El disponible se calcula restando pedidos solicitados al stock físico. Se puede continuar aunque falten unidades o no haya conexión con Bodega. Editar el nombre libera el vínculo. En Bodega, al seleccionar la visita, se puede añadir al carrito la cantidad todavía pendiente. Las visitas de una misma actividad técnica comparten el cálculo. Los materiales libres quedan visibles para gestión manual. Solo el despacho descuenta inventario.

En Lúdica y Técnica, define los entregables al crear o editar cada actividad. La recepción de la orden y el análisis del documento omiten estos requisitos. Cada actividad puede tener una lista distinta o quedar sin documentos obligatorios.

En Documentos frecuentes escribe el nombre y pulsa + Añadir o Enter. Se incorpora a la actividad y se guarda en Mis listas para tu cuenta y perfil. Para reutilizar un requisito escrito en una actividad, pulsa Guardar en frecuentes. Quitar la selección de una actividad conserva la opción.

## Ayudas de asignación

En Lúdica, abre Órdenes recibidas para confirmar o agendar. Con Ver equipo pasas a la orden en Actividades y equipo para gestionar las visitas y personas. Los campos vacíos de una empresa se pueden completar desde una ficha o una orden anterior. Revisa siempre la sede.

Las sugerencias de equipo consideran la especialidad, los cruces visibles y la proximidad de una visita anterior con coordenadas. La sugerencia de horario mantiene la duración y busca intervalos de 15 minutos entre las 7 y las 18 del día elegido. El margen de traslado es orientativo. Antes de mostrar la propuesta se consulta el horario compartido. El servidor vuelve a validar al guardar.

La referencia de transporte sale de Alto Bosque, ida y vuelta. Se incorpora solo al pulsar Usar estimado. Los avisos comparan honorarios y transporte capturados con el valor de la orden y el transporte previsto cuando existen. El importe de la orden puede incluir impuestos y otros gastos.

Cada navegador recuerda por cuenta y perfil hasta 200 asignaciones recientes durante un máximo de 180 días de uso. Cuando se repiten en al menos dos de las diez últimas actividades del mismo nombre, línea y entidad, pueden sugerirse personas, documentos y materiales con sus cantidades. Se conservan identificadores, etiquetas y cantidades para estas sugerencias. No se envían a un modelo de IA. La cuenta se prepara con los registros del período disponibles en el servidor y vuelve a validarse al radicar.

### Mapa de órdenes recibidas

En Lúdica y Técnica abre **Organizar actividades**. Añade las actividades, marca sus entregables y arrastra o elige a cada facilitador. En Lúdica completa el horario y el punto de cada visita antes de publicar el equipo. Guardar las actividades conserva el plan sin asignar personas. En Técnica también se admiten asignaciones pendientes de fecha.

El estado rojo indica que la orden sigue sin asignar. Ámbar indica reparto parcial o una diferencia de horas. Verde indica asignación completa. La revisión de entregas se muestra por separado. Abre **Revisar archivos por facilitador**, comprueba cada archivo y confirma o solicita la corrección. Tras completar la visita y verificar las horas y documentos, aprueba la conclusión individual.
