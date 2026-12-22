# Guía Operativa Real — Cómo Llevar un Proyecto en Línea B · Técnica (SIGGY)

Esta guía explica el paso a paso real para operar cualquier proyecto o servicio puntual en **Línea B · Técnica** ([TechnicalLineModule.tsx](../src/components/technical/TechnicalLineModule.tsx)), cómo se mueve la información entre las distintas áreas de SIGGY y en qué momento interviene cada formato oficial de SOLPROSIG (`GPS-FOR-009`, `GPS-FOR-003`, `GPS-FOR-011`, `GPS-FOR-001`, `GPS-FOR-004`, `GPS-FOR-005`).

Los formatos son la base de los campos del proyecto: se diligencian datos, actividades y seguimientos en la aplicación. Las descargas son una salida de esos registros. El estado vigente de implementación y servidor está en [Datos del proyecto y formatos oficiales](technical-project-data-model.md).

---

## Paso 0 (Una sola vez): Preparar el Directorio en «Consultores y tarifas»

Antes de asignar horas en un proyecto, entra a **Línea B · Técnica → `Consultores`**:

1. Verifica que cada profesional técnico esté activo con su rol (`Consultor` o `Director`) y su **Tarifa / hora pactada (COP)**.
2. Si necesitas consultar el tope que soporta cada nivel según la hoja `TARIFAS` de `GPS-FOR-009`:
   - **Básico** (Facturación \$46.000/h) → Tope consultor: **\$22.315/h**
   - **Intermedio** (Facturación \$58.100/h) → Tope consultor: **\$28.184/h**
   - **Avanzado** (Facturación \$66.000/h) → Tope consultor: **\$32.017/h**
   - **Especialista / Líder** (Facturación \$79.184/h) → Tope consultor: **\$38.412/h**

---

## Paso 1: Cómo Nace el Proyecto en SIGGY (3 caminos reales)

En **Línea B · Técnica → Operación y proyectos**, la vista interna compartida abre **Planeación por cliente**. La hoja y los detalles técnicos usan el mismo proyecto. En el área externa los consultores conservan su vista de trabajo asignado.

**Empresa usuaria** recibe el servicio y **Empresa cliente** lo paga. Si coinciden, elige solo la usuaria y deja **Misma empresa usuaria**. Si paga una ARL, una caja u otra empresa, selecciónala en el segundo campo. Puedes crear cualquiera de las dos desde su botón sin salir del formulario.

La primera actividad puede tomar de la cotización el título, la duración, los requisitos, la metodología y los entregables. En proyectos de un solo mes, el presupuesto nuevo propone el recurso disponible y los gastos de origen. Se descuentan las cantidades registradas con la misma descripción en los períodos del proyecto. Revisa cada importe antes de guardar.

1. **Pase de Línea A.** Abre **Recibir pase de Línea A**, consulta las entradas y selecciona la cotización. Revisa las dos empresas, los recursos y las horas antes de indicar la vigencia y el director. Las empresas del pase aprobado aparecen en modo de lectura. Pulsa **Recibir y planificar**.
2. **Orden ARL.** En **Bandeja y gestión** pulsa **+ Crear proyecto o servicio**. Elige las empresas y revisa la ARL, el período y el director. **Completar datos de la empresa** abre la ficha de la usuaria.
3. **Servicio directo.** Pulsa **+ Proyecto o servicio directo**. Elige las empresas y define el alcance en la misma ventana. Si aún falta formalizar una orden, el formulario de gestión admite el origen provisional.

La barra de la hoja permanece visible al desplazarte. Usa **Ir a cuadro** para saltar a una tabla en el orden de tu distribución, **Organizar** para moverla y **+ Cuadro** para añadir tablas, notas o módulos propios. A la derecha puedes ajustar el zoom.

- **Proyecto** abre el resumen, el plan 003 / 011, las órdenes, el control 009 y la facturación y cierre.
- **Seguimiento** reúne equipo y agenda, ejecución, actas, riesgos, informes e historial del proyecto.
- **Archivo** permite importar hojas y descargar el proyecto.
- **Herramientas** reúne las plantillas, las automatizaciones, el análisis y Gantt, el historial del día y el recorrido guiado.
- **Vista** permite buscar cuadros, ajustar el espaciado, mover tablas, ampliar la hoja o cambiar su distribución.

Sobre la barra aparecen el recurso, el compromiso económico, la disponibilidad o proyección del mes y las horas comprometidas. En **Ver detalle** se consultan el saldo por distribuir y su porcentaje, pagos, saldo de caja, horas libres, reserva del mes, duración cotizada cuando existe y máximo medio por hora.

Elige la empresa y, si tiene varios servicios, usa el selector **Servicio**. La barra del proyecto abre sus detalles sobre la hoja. **Cerrar detalle** regresa a la posición de trabajo. Para volver a la bandeja desde un proyecto abre **Resumen técnico → Todos los proyectos**. Los formularios conservan los campos complementarios en **Datos adicionales**.

En **Resumen → Requiere atención**, los vencimientos y seguimientos prioritarios aparecen primero. Abre un pendiente para ir a su sección o al registro correspondiente. Las ejecuciones y documentos pendientes de revisión se muestran a quienes tienen permiso para revisarlos. Los avisos de revisión también abren el registro si sigue disponible. Cuando el último expediente abierto aparece en la lista, **Retomar** vuelve a la sección que consultaste con esa cuenta en este navegador.

En **Ejecución** y **Servicios y seguimiento**, usa los filtros de estado para encontrar registros en revisión, devueltos o aceptados. **Me toca revisar** reúne las revisiones que te corresponden. Los conteos tienen en cuenta la búsqueda y el mes seleccionados. Los registros devueltos muestran el motivo al abrir la tarjeta.

Las tarjetas muestran un resumen. Usa **Ver detalle** o **Abrir para revisar** para consultar campos, soportes, formatos y acciones. Desde una ejecución puedes abrir sus documentos vinculados y, si el documento tiene una ejecución específica, volver a ella. Los avisos abren la tarjeta con el detalle visible.

---

## Paso 2: Registrar la Orden y Distribuir el Presupuesto (`GPS-FOR-009`)

### A. Administración → Órdenes de servicio
1. Haz clic en **`+ Añadir orden`** (arriba a la derecha).
2. Registra el **Número de orden / contrato**, **Horas autorizadas**, **Valor facturado por hora antes de IVA** y el **Tope máximo de pago por hora al consultor**.

### B. Administración → Control del proyecto · 009
1. Dirección u Operaciones abre **Control del proyecto · 009**. Si existe una ficha autorizada, comprueba la base, el IVA y la retención de origen. El monto que puedes distribuir es el **recurso autorizado**. Las horas corresponden a todo el equipo. Estos datos se consultan al abrir el control y permanecen bloqueados. Un error de consulta requiere reintentar antes de continuar.
   - Al preparar el pase, usa hasta dos decimales para los importes, tres para el porcentaje de retención y cuatro para las horas de equipo. El IVA de un cliente directo y la retención se redondean al centavo después de aplicar el porcentaje. El 009 conserva los importes autorizados. La sección de consultores distingue lo pendiente y lo pagado por encima de lo aprobado por asignación, también al exportar.
2. Para un expediente antiguo sin ficha, revisa los parámetros manuales antes de autorizar una distribución. Los valores iniciales del modelo histórico son referencias de planeación. Si existe una tarifa de IVA registrada en la cotización, el 009 la utiliza.
3. Define los meses, la reserva de imprevistos y los importes que se aparten por suvenires o comisiones. En un pase nuevo la reserva comienza en cero. Registra cada concepto una sola vez. **Guardar datos del control financiero** conserva los parámetros sin generar presupuestos.
4. En **Vista previa del reparto mensual**, compara lo autorizado con la propuesta. El reparto distribuye los centavos restantes entre los meses. El saldo previsto descuenta reserva, gastos fijos y asignaciones. El tope por hora se redondea hacia abajo sobre las horas del equipo y el recurso disponible después de los gastos fijos. Si hay compromisos que el nuevo reparto no cubre, ajusta la distribución.
5. Revisa los cambios de importes, reservas y topes ya autorizados y marca la confirmación cuando aparezca. **Generar / actualizar** guarda el control y los meses juntos. Se conservan las notas y partidas del período. Para cambiar los gastos detallados vuelve a **Planeación por cliente → Presupuesto y cobros**.
6. En **Ver Sábanas GPS-FOR-009**, revisa las tarifas de referencia y la oferta. Para agregar viáticos, elige la zona de Logística o la referencia GPS-FOR-009 y selecciona el mes. Una tarifa registrada en cero se conserva. Completa las tarifas por hora de traslado y noche si corresponden. Actualizar la partida de viáticos mantiene los demás gastos del mes. Los promedios mensuales muestran centavos y el reparto ajusta los restos para conservar el total.
7. En **Exportar GPS-FOR-009** obtienes los valores que ves en el editor. La exportación de Finanzas toma el último control guardado. En Excel, **Gastos previstos** alimenta los costos fijos de **Recurso mensual**. La liquidación cuenta únicamente recursos autorizados y movimientos pagados. Editar la descarga no cambia los registros de SIGGY.

---

---

### Crear tus propios módulos en la hoja

1. Abre un proyecto en **Planeación por cliente**. Pulsa **+ Cuadro → Crear módulo personalizado**.
2. Ponle un nombre y explica qué hace y cómo se usa. El equipo técnico interno comparte el módulo. Dirección y Operaciones pueden restringir el acceso a esos dos perfiles. Los facilitadores externos no reciben módulos personalizados.
3. Crea las columnas con **+ Columna**. Elige texto, número, moneda en COP, fecha, casilla, lista o fórmula. Para una lista, separa las opciones con `|`. Puedes mostrar suma, promedio, mínimo, máximo o conteo según el tipo de dato.
4. En una columna de fórmula escribe, por ejemplo, `[Horas] * [Valor hora]` si has creado esas dos columnas numéricas. También puedes pulsar sus nombres para insertarlos. Para calcular un porcentaje usa `[Importe] * 19%`. Las fórmulas operan sobre la misma fila y pueden usar otros resultados. Un dato numérico en blanco deja el resultado vacío. Una casilla marcada vale 1 y una desmarcada vale 0.
5. **Crear fórmula con IA** envía a Gemini tu instrucción y los nombres y tipos de las columnas numéricas disponibles. Omite datos sensibles al escribir. Revisa la propuesta antes de pulsar **Usar fórmula** y comprueba los resultados. El simulador ofrece **Ayuda de cálculo local** para instrucciones sencillas, como «Multiplica Horas por Valor hora». Si el servicio de IA falla en la web, puede aparecer una sugerencia identificada como local.
6. Introduce datos o pega un bloque de Excel en columnas editables contiguas. Escribe los números sin separadores de miles. Pulsa **Ampliar tabla** para concentrarte en las filas. Arrastra los controles numerados para reordenar columnas y filas o usa las flechas.
7. Pulsa **Crear módulo**. Puedes editar los datos directamente en la hoja y pulsar **Guardar cambios del módulo**. **Configurar módulo** permite cambiar su diseño, duplicarlo con sus filas o eliminarlo del proyecto previa confirmación. Los resultados son auxiliares y no modifican presupuestos, pagos ni asignaciones oficiales.
8. Con **Organizar** puedes mover, redimensionar u ocultar el módulo. **+ Cuadro** permite volver a mostrarlo. La distribución y las notas son personales en ese navegador. Los borradores se recuperan en la misma pestaña. Si otra persona modificó el módulo, revisa la versión actual o conserva tu borrador como copia.

En SIGGY conectado, los cambios confirmados se guardan con el proyecto. En el simulador permanecen en el navegador de prueba. Una fórmula inválida, una referencia circular o una división por cero impiden guardar hasta que se corrijan.

Antes de eliminar una columna usada por una fórmula o cambiarla a texto, modifica las operaciones que dependen de ella. Al cambiar el nombre se actualizan las referencias de la misma hoja. En los empates, `REDONDEAR` redondea en sentido contrario a cero. Así, `REDONDEAR(10,075;2)` da `10,08` y `REDONDEAR(-10,075;2)` da `-10,08`.

Al reordenar filas o columnas, las fórmulas siguen a los mismos registros. **Mover** traslada el valor y deja libre el origen. **Intercambiar** cambia los dos valores de lugar. Las referencias siguen apuntando a las celdas y vuelven a calcularse. Los resultados que se copian como valores y las operaciones rápidas usan el mismo redondeo que `REDONDEAR`, hasta ocho decimales. Pulsa **Guardar cambios del módulo** para confirmar el borrador.

Antes de aplicar una operación o pegar un bloque, SIGGY comprueba las fórmulas de los módulos guardados que dependen de esos datos, incluso cuando hay una tabla intermedia. Si otra tabla usa una fila, una columna o un módulo que intentas eliminar, el aviso identifica dónde modificar la fórmula.

### Automatizaciones con IA

En **Planeación por cliente → Automatizaciones IA**, escribe por ejemplo «Avisar si el saldo mensual baja del 10 %». En el simulador, **Interpretar localmente** reconoce ejemplos frecuentes. En la web, **Proponer con IA** usa el servidor de Gemini y recibe únicamente la instrucción y el catálogo de condiciones. Evita nombres de personas y datos reservados en la instrucción.

1. Comprueba indicador, comparación, umbral, acción y coincidencias actuales. Puedes ajustar la propuesta o preparar la regla manualmente. Los porcentajes usan la escala de 0 a 100. El saldo porcentual compara el saldo de caja con el recurso mensual aprobado más los adicionales pagados. Solo se calcula con base positiva.
2. Elige **Añadir regla** y **Guardar automatizaciones**. La regla queda en el proyecto. Puedes editarla, pausarla, reactivarla o quitarla. Se admiten 40 por proyecto. Si otra persona cambió las reglas, vuelve a abrir el editor para revisar su versión.
3. Los avisos, tareas calculadas y resaltados se actualizan con la información guardada al consultar la hoja. Pulsa un aviso para ir al cuadro. Los indicadores muestran siempre su valor cuando hay datos. Las tareas desaparecen cuando se resuelve su condición. Dirección, Operaciones y quien dirige el proyecto pueden configurar bloqueos de cierre que también se evalúan al intentar cerrar.
4. Para una condición basada en cálculos propios, abre **Acciones de celda → Nombre y comentario compartido**, da un nombre único a una celda numérica de un cuadro compartido, por ejemplo `HorasBase`, aplica y guarda el módulo. Escribe «Avisar si @HorasBase es menor que 7». Si el valor está vacío no hay comparación. Pausa la regla antes de eliminar la celda o cambiarle el acceso. Las celdas financieras restringidas quedan fuera de las reglas del equipo.

Para importes en pesos escribe la cifra completa, por ejemplo «Avisar si el saldo es menor que $100.000» o «Avisar si @Costo supera $125.500,50». En una celda con nombre usa el signo de pesos para distinguir los miles de los decimales. Para porcentajes puedes escribir «10,5 %». La revisión comprueba cifras explícitas de dinero y porcentajes frente a la propuesta de IA. Si hay ambigüedad, introduce el umbral manualmente y revisa la vista previa.

Mientras editas una regla, volver a interpretar la instrucción modifica esa propuesta y conserva su estado de pausa. Aplica o descarta la propuesta antes de pasar a otra. Si cierras con cambios pendientes, puedes cancelar el cierre para seguir editando. Para mover un nombre a otra celda, pausa y guarda primero sus reglas. Reordenar las filas conserva los vínculos.

El porcentaje de horas reconocidas sobre el plan vigente es independiente del avance verificado por la dirección. Las asignaciones canceladas con horas reconocidas siguen contando para las tarifas pendientes. Una ejecución de cancelación pendiente de revisión sigue requiriendo revisión. Al abrir un aviso mensual desde la barra, la hoja selecciona el mes correspondiente.

Las reglas admiten los indicadores y las acciones que muestra el editor. Se ejecutan en la hoja y en la validación del flujo. No ejecutan código de la IA, no envían correos ni registran asignaciones, movimientos o aprobaciones por sí mismas.

### Importar hojas y descargar el proyecto

- En **Archivo → Importar hoja**, elige un archivo `.xlsx`, `.xls` o `.xlsb` de hasta 12 MB. Se lee en el navegador sin ejecutar macros. Marca las hojas visibles, comprueba los encabezados sugeridos y, si hace falta, abre **Ajustar filas y columnas** para delimitar cada tabla con los números de fila y columna, empezando por 1. Se analizan las primeras 650 filas y 64 columnas por hoja, con un máximo de 120.000 celdas con datos por libro. Cada cuadro admite hasta 500 filas y 32 columnas. Se pueden agregar hasta 40 cuadros por lote y 60 por proyecto.
- Revisa el acceso de cada hoja, especialmente las de control financiero. En cuentas financieras las tablas importadas nacen reservadas. Para conservar vínculos, incluye las tablas de origen y destino con el mismo acceso. Revisa las advertencias de valores fijos o vacíos cuando una fórmula no sea compatible. Elige **Importar como cuadros nuevos** para agregar copias independientes de los registros oficiales.
- Para pasar actividades a los formatos 003 y 011, selecciona antes el mes y la orden en la hoja. Elige una tabla de hasta 40 filas y marca **Añadir filas como actividades del plan**. Revisa la correspondencia de actividad, horas, fecha programada, entrega, proceso, hallazgos y acciones. Usa fechas de Excel o texto AAAA-MM-DD. El lote crea actividades sin asignación ni facturación. Los pagos, aprobaciones y soportes continúan en su flujo habitual.
- **Descargar proyecto (.xlsx)** reúne los registros guardados del cronograma, gestión, semana, avance y control mensual, además de los cuadros a los que tienes acceso. Conserva las fórmulas compatibles. Las vistas, reglas, colores, protecciones y notas de SIGGY no se trasladan al archivo. Las descargas oficiales individuales mantienen su diseño propio. Guarda los borradores antes de exportar.
- **Análisis y Gantt** reúne el cronograma, dos escenarios de horas, tarifas y gastos, saldos mensuales y la comparación con otro proyecto cargado. Pulsa una actividad del cronograma para abrir su editor. La media diaria usa los días calendario restantes del mes dentro de la vigencia. Los escenarios son proyecciones sin efecto sobre el presupuesto.

### Edición y trabajo en equipo

Usa **Ctrl + clic** para elegir entradas numéricas separadas, incluso de cuadros guardados con el mismo acceso. Pulsa **ƒx Editar operación** en la barra. La hoja admite referencias fijas como `$A$1`, rangos numéricos como `SUMA(B1:B50)`, `CONTAR.SI(B1:B5;">0")`, `SUMAR.SI(B1:B5;">0";C1:C5)` y búsqueda numérica exacta con `BUSCARX(B1;C1:C5;D1:D5)`. Los rangos conservan las identidades originales al reordenar. Revisa su extensión al insertar datos nuevos. En una entrada, Intro baja una fila y Ctrl + D duplica la fila.

**Filtrar y ordenar** modifica la vista y conserva las referencias y los totales generales. Quita los filtros antes de pegar bloques. El menú de selección permite continuar series de fechas, números y textos numerados. En **Formato, color y alineación** puedes resaltar cifras inferiores a un umbral y combinar horizontalmente celdas de texto si las situadas a la derecha están vacías. **Quitar formato** vuelve a separarlas.

Los comentarios se guardan al confirmar el cuadro. Las menciones con @ son texto y no envían notificaciones. **Proteger para el equipo** reserva los cambios de la celda a Dirección y Operaciones, que deben quitar la protección antes de editar. Los resultados de fórmulas siguen respondiendo a sus entradas. La presencia se consulta cada seis segundos en la web conectada y caduca tras veinte segundos de inactividad. El simulador muestra otras pestañas de la misma dirección. La presencia es orientativa. Si cambia la versión del módulo, revisa el borrador y usa **Guardar como copia** para conservar ambas versiones.

En **Historial de hoy → Versiones de los cuadros del proyecto**, Dirección y Operaciones pueden guardar una copia personal de hasta 40 módulos confirmados con fórmulas y comentarios. Al recuperar se agregan cuadros nuevos. Los nombres de celda repetidos reciben un sufijo. Estas copias locales vencen a medianoche en Cartagena y no revierten pagos ni aprobaciones.

Para activar las funciones compartidas se necesita publicar la web, actualizar `technical-workflow` con sus reglas compartidas y aplicar las migraciones pendientes en orden, incluidas `20261219000002_technical_cell_activity.sql` y `20261219000003_technical_workbook_presence.sql`. El simulador se compila por separado.

### Comprobaciones al editar la hoja

- Al repartir horas entre consultores, la hoja suma las filas de cada actividad y descuenta las horas asignadas y las reconocidas tras una cancelación. Solo las actividades nuevas aumentan la planeación de la orden. Revisa el tope de la tarifa, el saldo y las horas antes de confirmar.
- Si aparece un aviso de preferencias dañadas en un módulo, revisa sus bloqueos y tamaños. El autoguardado queda pausado en ese módulo. Puedes consultar los datos guardados y confirmar los cambios manualmente. Un borrador ilegible no se aplica al proyecto.
- Corrige los errores de cálculo o de entrada antes de copiar un rango numérico a Excel.

### Trabajar con rangos, vistas y plantillas

1. En **Planeación por cliente**, usa **Vista → Mapa y vistas** o `Ctrl + Mayús + F` para localizar un cuadro por nombre o buscar en los textos y valores presentes en la hoja. Selecciona el cuadro para ir a él. El botón de enfoque amplía ese cuadro. Sal con `Esc`. El selector de espaciado ofrece vista compacta, normal y amplia.
2. En **Organizar**, marca dos o más cuadros y mueve uno para desplazar el grupo. Las flechas del teclado también sirven sobre el botón de mover. Usa el selector de color para distinguir secciones. En **Mapa y vistas**, guarda varias distribuciones personales del proyecto. Los colores, las vistas, las notas, los bloqueos y los tamaños permanecen en este navegador y perfil.
3. Selecciona varias celdas de un módulo personalizado arrastrando o con Mayús y las flechas. Pulsa el botón derecho, `Mayús + F10` o **Acciones de celda**. Puedes insertar filas y columnas, copiar el rango a Excel, inmovilizar columnas, bloquear la escritura, revisar su historial o repartir un total. Para pegar, usa `Ctrl + V` en la primera celda editable. Los importes se reparten en centavos y el resto se asigna a las primeras celdas.
4. Para extender un valor o una fórmula individual arrastra el cuadrado verde hasta otra fila de la misma columna. Comprueba la vista previa. Las referencias internas se desplazan con las filas. Los vínculos con otros módulos siguen apuntando al dato original. Al arrastrar el control de operación entre dos celdas también puedes vincularlas o repartir el valor entre varias filas de destino. Los resultados calculados se distinguen por el fondo y el indicador de fórmula.
5. Ajusta los tamaños arrastrando el borde del encabezado o usando las flechas sobre el control de tamaño. Al insertar, eliminar o mover filas o columnas, la selección se reduce a la celda activa si todavía existe. La barra superior y **Acciones de celda** muestran su nueva posición. Vuelve a seleccionar el rango antes de una operación en bloque. Los bloqueos personales evitan cambios accidentales en la entrada o fórmula de la celda. El resultado de una fórmula protegida puede variar al cambiar sus entradas. Los permisos de los demás usuarios los determina su perfil.
6. Tras cuatro segundos de pausa, **Autoguardar datos** intenta confirmar las ediciones nuevas de un módulo ya creado. Conserva abierta la hoja hasta que desaparezca el aviso de borrador. El guardado se pausa al abrir una ventana, si falta conexión o si hay errores. Las copias recuperadas, los cambios de estructura y las ediciones deshechas requieren revisión y guardado manual. Una pestaña recargada conserva el borrador local si el navegador lo permite. Si cambió la versión remota, revisa el aviso antes de descartar o guardar una copia.
7. Usa `Ctrl + Z`, `Ctrl + Y` o los botones de edición en el módulo, el presupuesto, la distribución de actividades, el plan, los movimientos y la asignación que estás editando. Se conservan hasta 30 pasos por editor abierto. El historial de ediciones es temporal. En operaciones oficiales, el cambio queda en borrador hasta que confirmes. Para anular un pago ya registrado utiliza **Facturación y cierre**.
8. En **Plantillas**, desde la barra de la hoja, selecciona una estructura inicial o crea una plantilla personal a partir de módulos guardados. Incluye sus dependencias. Conserva encabezados, opciones y fórmulas. Revisa que estos elementos estén libres de datos de clientes antes de reutilizarlos. Se generan identificadores nuevos y celdas de datos vacías. Las tablas añadidas son auxiliares y requieren confirmación. Las plantillas se guardan en el navegador por perfil.
   Elige **Proyecto fijo**, **Orden de servicio**, **Seguimiento semanal** o **Tabla en blanco**. Las plantillas se revisan antes de añadirlas. **Revisar proyecto** permite consultar pagos, tarifas y distribución de horas. **Pedir al asistente** permite describir una tabla y comprobar su estructura antes de guardarla.
9. Para pedir una fórmula, selecciona entradas numéricas y pulsa **Calcular con IA**. Para proponer una tabla o consultar pagos, usa **Plantillas y asistente**. El simulador utiliza reglas locales. En la web conectada la propuesta de tabla usa Gemini a través del servidor. Evita datos personales en las instrucciones. Comprueba los resultados y las fórmulas antes de aplicarlos.
10. La barra fija muestra compromisos del proyecto con reservas y gastos fijos autorizados, salidas pagadas y saldo de caja. La proyección del mes incluye sus honorarios, reserva y gastos previstos. Los pagos realizados y los compromisos se presentan por separado para evitar descontarlos dos veces. El máximo medio considera las horas libres de la ficha y los topes de la orden y el mes. En **Actividades y cronograma**, elige las personas y sus tarifas, abre **Repartir horas entre estas filas**, revisa la proyección y aplica al borrador. Confirma fechas, horas, saldos y ubicación antes de guardar la asignación.

**Historial de la celda** muestra copias personales disponibles y las últimas 100 ediciones directas confirmadas de hoy en el servidor con hora de Cartagena y autor disponible. Los recálculos indirectos no constituyen ediciones directas. Para habilitar la consulta compartida se necesitan la migración `20261219000002_technical_cell_activity.sql` y la versión correspondiente de `technical-workflow`. La consulta de actividad devuelve metadatos. Las copias recuperables siguen siendo personales.

### Recuperar un borrado del día

En **Planeación por cliente**, abre el proyecto y pulsa **Herramientas → Historial de hoy**. Busca el módulo, la nota o el tipo de cambio y comprueba la hora. El historial personal corresponde al día de Cartagena. Se vacía al cambiar de fecha, incluso si han transcurrido pocos minutos desde el borrado.

- **Reponer faltantes** incorpora filas y columnas eliminadas y completa celdas vacías de una versión compatible. Revisa las cantidades antes de aceptar. Si tienes un borrador visible, los cambios se aplican ahí y debes guardarlo. Si no hay borrador, se guardan en el módulo del proyecto. Los valores existentes y las fórmulas actuales se respetan.
- **Recuperar copia** permite revisar el contenido anterior sin sustituir nada. Úsala si eliminaste un módulo completo, cambiaste un valor o necesitas recuperar solo una parte. Comprueba sus fórmulas y pulsa **Guardar copia recuperada** para crear un módulo independiente.
- **Recuperar nota** agrega una nueva nota personal al navegador. Los cuadros ocultos siguen disponibles en **+ Cuadro**.

Si una columna cambió de nombre, **Reponer faltantes** vincula las fórmulas recuperadas a la columna original, aunque otra use ahora el nombre anterior. Si el tipo de dato es incompatible o una referencia resulta ambigua, usa **Recuperar copia** y revisa las columnas antes de guardar.

Las notas, los cambios sin guardar y las pruebas del simulador se recuperan en el navegador donde se hicieron. Borrar los datos del navegador elimina esas copias. Los cambios confirmados en la web conectada también se pueden consultar desde el servidor con la misma cuenta y los permisos adecuados. Este historial corresponde a los módulos personalizados y las notas de la hoja. No cambia pagos, documentos aprobados, asignaciones ni la auditoría del proyecto.

Si falla el guardado de una distribución, la hoja conserva las posiciones anteriores. Si falla la recuperación de una nota, el historial permanece abierto para reintentar. Ante un aviso al escribir una nota, copia el texto visible antes de recargar.

### Operar con dos celdas

Al seleccionar una celda de un módulo personalizado, la barra superior muestra su referencia, el nombre de la columna, la fila y el módulo. Por ejemplo, **C2 · Valor hora · fila 2**. También resalta la fila y la columna. Si la celda contiene una fórmula, la barra muestra la expresión junto a **ƒx**. La referencia sigue al dato cuando cambias el orden de las filas o las columnas.

1. Arrastra el control de seis puntos de la celda de origen sobre la de destino. También puedes pulsar el control de origen y después el de destino con el ratón, el teclado o la pantalla táctil. Para cancelar, usa **Esc** o **Cancelar**.
2. Revisa los valores y elige la operación. **Restar** y **Dividir** usan primero el destino. **Invertir orden** cambia el cálculo y mantiene la misma celda de destino. **Porcentaje** toma el origen como porcentaje del destino. Si arrastras 10 sobre 200, el resultado es 20.
3. **Copiar** conserva el origen. **Mover** lo vacía e **Intercambiar** cambia un valor por el otro. Estas dos últimas opciones requieren celdas editables del mismo módulo. En textos puedes **Unir texto**. Las fórmulas pueden aportar su resultado, pero se protegen contra sobrescrituras.
4. Revisa la vista previa y pulsa **Aplicar al borrador**. Se escribe un valor fijo y se recalculan las fórmulas y los totales del módulo. Pulsa **Guardar cambios del módulo** o **Crear módulo** para confirmar.

En la hoja puedes operar entre módulos del mismo proyecto. Un dato de acceso restringido no puede pasar a un módulo de acceso más amplio.

### Guardar una fórmula entre celdas

En el editor, las etiquetas de arriba identifican las celdas de entrada con el mismo color que tienen en la cuadrícula. La flecha verde indica dónde se escribirá el resultado. Si hay muchas referencias, desliza las etiquetas horizontalmente para revisarlas.

1. Arrastra una celda numérica sobre otra del mismo módulo o de otro módulo del proyecto con el mismo acceso. También puedes pulsar **ƒx Hacer operación** sobre la tabla. Las letras de las cabeceras y los números de fila forman las direcciones de las celdas.
2. Pulsa **Hacer operación**. Elige la columna y la fila de resultado en el módulo de destino. Si ambas celdas ya tienen valores, se propone una celda libre o una fila nueva. Si eliges una celda ocupada, revisa la confirmación antes de sustituirla.
3. Pulsa las celdas en la cuadrícula de selección o escribe, por ejemplo, `B1 * C1`. Para combinar filas puedes usar `SUMA(B1;B2;B3)`. Una dirección como `M1!C2` se refiere a la celda C2 del módulo identificado como M1 en el selector. Para vincular otro módulo guarda primero sus datos.
4. Con **Hacerlo con IA** escribe una instrucción como «Multiplica B1 por C1 y descuenta el 10 %». También puedes tocar celdas para insertar sus direcciones. La web envía a Gemini tu instrucción, las direcciones y sus tipos, sin los valores de la tabla. Evita incluir información sensible. En el simulador puedes probar operaciones sencillas como «Multiplica B1 por C1» con la ayuda local.
5. Revisa el resultado, pulsa **Aplicar fórmula** y después **Guardar cambios del módulo** o **Crear módulo**. La celda queda marcada con **ƒx**. Pulsa ahí para editar la fórmula o quitarla. Quitarla deja la celda vacía.

Los datos de la tabla actual recalculan el borrador en cuanto los cambias. Los vínculos a otros módulos toman su última versión guardada. Mover filas o columnas actualiza las direcciones y conserva los vínculos. Antes de eliminar una celda o módulo del que dependa otro cálculo, modifica o quita esa fórmula.

### Controles de la hoja y de Facturación

- Al distribuir los meses con el 009, **Editar presupuesto y gastos** muestra los montos guardados. Si ya estabas editando y la base cambió, copia lo que necesites antes de pulsar **Volver al presupuesto guardado**. Después podrás aplicar tus ajustes sobre la versión actual.
- Dentro del mismo proyecto, usa una referencia distinta por tipo de movimiento y orden. La hoja y **Facturación y cierre** detectan la misma referencia aunque cambien las mayúsculas o haya espacios en los extremos. Para marcar un gasto pendiente como pagado, edita el registro existente. Un movimiento anulado conserva su historial y libera la referencia.
- El importe mínimo de un movimiento es **0,01 COP**. Al elegir una asignación en **Facturación y cierre**, SIGGY toma la orden de esa actividad. La hoja también localiza pagos antiguos guardados solo con la asignación. Si la actividad pertenece directamente al proyecto, el pago aparece en **Todas las órdenes**.
- Con un pago o gasto vinculado, incluso pendiente, la actividad conserva su orden. Si necesitas programar trabajo adicional bajo otra orden, crea una actividad nueva. Para corregir un error, Dirección u Operaciones debe comprobar el soporte en **Facturación y cierre → Abrir / modificar**. Si procede anular, selecciona **Cancelado**, añade el motivo y guarda. La anulación conserva el importe, la referencia y la orden originales, incluso si antes se había trasladado la actividad. Comprueba el saldo y las demás referencias antes de registrar una corrección. El trabajo ya aceptado conserva su mes y su orden.
- Al cancelar o retirar la orden seleccionada, el cronograma y los movimientos vuelven a **Todas las órdenes**. Selecciona una orden activa antes de registrar un nuevo movimiento cuando corresponda. Los registros anteriores siguen disponibles para consulta.
- Los filtros de **Bandeja y gestión** solo afectan a esa lista. En la hoja, usa **Buscar proyecto** para buscar otra empresa, servicio u orden.

## Paso 3: Armar el Cronograma PDT (`GPS-FOR-003`) o la Gestión de Actividades (`GPS-FOR-011`)

La hoja del cliente reúne los ocho cuadros del proyecto. En **Plan de trabajo · 003 / 011** pulsa **Editar celdas** para modificar hasta 40 filas en una operación. Pega datos en el orden de las columnas azules. Los campos calculados y el avance verificado se actualizan desde la ejecución y las revisiones. Las fechas y los detalles adicionales se editan pulsando el número de fila. El filtro de texto busca actividades, meses, órdenes y consultores. Los totales abarcan todo el proyecto.

La **fecha programada de la actividad** debe caer en el mes de planeación y dentro de la vigencia del proyecto y de la orden elegida. Si acortas la vigencia, revisa antes las fechas de las actividades afectadas. Los registros antiguos con fechas fuera de rango se pueden abrir para corregirlos.

En **Seguimiento · 004 / 005** abre el formato de la semana o del período, diligencia los datos y pulsa **Guardar registro**. Vuelve a abrirlo con **Ver 004** o **Ver 005**. Los borradores se pueden editar. Pulsa **Gestionar 004** o **Gestionar 005** para abrir el registro correspondiente y revisar las acciones disponibles según su estado y tus permisos.

Desde **Planeación por cliente → Actividades y cronograma → + Actividades y consultores**, elige el origen en **Actividad del plan**. Al editar la tarea puntual se conservan la acción original, el criterio, la revisión y el hallazgo. Una partida de oferta conserva las evidencias y observaciones y comienza sin cobro adicional. Si cambia la fila de origen mientras tienes un borrador, vuelve a seleccionarla.

Entra a **Plan de trabajo · 003 / 011** para revisar el plan y exportarlo. Los Excel permiten filtrar por mes, estado o consultor según las columnas del formato. Los totales suman las horas programadas de actividades principales vigentes y las horas ejecutadas válidas, incluidas las de subactividades. Se excluyen las ejecuciones canceladas o devueltas. El avance verificado se conserva independiente del porcentaje de horas ejecutadas.

1. **Si el proyecto tiene diagnóstico o auditorías previas (`Hoja 1 de GPS-FOR-003`)**:
   - Haz clic en **`ÍTEM A: Información Previa (Hoja 1 · GPS-FOR-003)`**.
   - Diligencia los hallazgos de **Última Auditoría Interna**, **Última Auditoría Externa** y **Accidentalidad**, y pulsa **`Guardar información previa del proyecto`**.
   - Al regresar se recuperan los datos. No es necesario crear ni cargar otro documento para conservarlos.
2. **Para diligenciar el plan real del proyecto**:
   - Añade cada actividad con sus requisitos, hallazgos, acción, procesos participantes, horas, entregable y fechas. Las actividades de diagnóstico y gestión usan el mismo plan y se vinculan a sus asignaciones y ejecuciones.
   - Usa **+ Fila del plan** en la hoja o abre **Plan 003 / 011** para consultar las opciones detalladas y los datos de la cotización.
   - Elige el tipo de actividad y el consultor. Marca **Agendar en el calendario del consultor** y selecciona la fecha y la hora de inicio de Cartagena. Siggy sugiere la hora de fin y muestra la ubicación de la cotización, si existe. Puedes ajustar ambos datos. Pulsa **Guardar actividad y agendar visita**. La visita aparece en el calendario cuando se confirma la sincronización. Si aún falta definir la visita, puedes guardar la actividad para asignarla después.
3. **Edición cómoda en cada tarjeta del PDT**:
   - En cualquier actividad puedes pulsar **`Editar en línea`** para ajustar horas (`PROG`), mes, requisito, entregable o acción sin abrir ventanas emergentes.

---

## Paso 4: Asignar o Reasignar Consultores (`GPS-FOR-009`)

Puedes asignar profesionales desde dos lugares según te resulte más cómodo:

1. **Directamente dentro de cada tarjeta del menú `Plan de trabajo · 003 / 011`**:
   - En la franja **`Asignación rápida de consultor en esta actividad`**, elige el **Consultor**, las **Horas** y el **Valor hora**, y pulsa **`+ Asignar consultor`**.
2. **Desde el menú `Equipo y agenda`**:
   - Usa la barra superior **`Asignación rápida de consultor (sin pasos intermedios)`** para asignar cualquier actividad del PDT en un clic.
   - Si la visita requiere fecha/hora exacta en el calendario y ubicación en mapa, pulsa **`Programar visita con fecha y mapa →`** (esto sincroniza automáticamente la visita con la **Agenda General** de SIGGY).

### ¿Qué pasa si hay que cambiar de consultor a mitad del proyecto?
- En la tarjeta de la actividad (`Plan de trabajo · 003 / 011`) o en la tarjeta de la asignación (`Equipo y agenda`), selecciona al nuevo profesional y guarda:
  - Si el primer consultor **no había ejecutado horas**, SIGGY reemplaza al consultor directamente.
  - Si el primer consultor **ya tenía horas ejecutadas y aprobadas** (por ejemplo, hizo `2 h` de `8 h`), SIGGY cancela automáticamente la asignación anterior **conservando sus `2 h` y su pago reconocido**, y le crea al nuevo consultor la asignación por las **`6 h` restantes** sin descuadrar el presupuesto del mes.

---

## Paso 5: Ejecución del Consultor y Aprobación del Director (`Ejecución`)

1. **Registro de horas ejecutadas (Consultor o Coordinación)**:
   - En **Actividades y cronograma** ubica la fila del consultor y pulsa **Registrar ejecución**. Verifica la asignación y la fecha. Introduce las horas reales y el resultado. El consultor externo accede desde **Área del consultor**.
   - La fila identifica cada ejecución por fecha y estado. **Crear acta 001** relaciona la ejecución, la asignación y la actividad. **Revisar ejecución** permite al revisor autorizado aceptar o devolver el resultado. Las horas reconocidas se registran expresamente.
   - En **Plan de trabajo · 003 / 011** el director puede **Verificar avance**. El porcentaje verificado se mantiene separado de las horas ejecutadas. El borrador 005 muestra horas reales y reconocidas del período. Un corte aprobado conserva sus cifras.
   - Indica la fecha real, las horas ejecutadas (`Completa`, `Parcial` o `Cancelada`), el porcentaje de avance y el resultado obtenido.
2. **Aprobación en 1 clic por el Director del Proyecto**:
   - En el menú **`Ejecución`** (o en **`Revisiones del director`**), cada ejecución pendiente muestra una fila rápida con **`Horas reconocidas`** y **`Nota de revisión`**.
   - El director escribe las horas reconocidas y la nota, y pulsa **`Aprobar horas registradas`**.
   - En ese instante:
     - Suben las horas **`EJE`** y baja **`PENDIENTES`** en el PDT (`GPS-FOR-003` / `GPS-FOR-011`).
     - Se actualiza el **`Valor devengado aprobado`** y el **`Recurso sin usar`** en la matriz financiera (`GPS-FOR-009`).
3. **Verificación del `%` de avance técnico de la actividad**:
   - En **`Plan de trabajo · 003 / 011`**, el director confirma el porcentaje real de la actividad (`0%` a `100%`) y pulsa **`Verificar % en 1 clic`**.

---

## Paso 6: Actas de Servicio (`GPS-FOR-001`) y Reportes Semanales In Situ (`GPS-FOR-004`)

1. **Registro del servicio y del seguimiento**:
   - En **Servicios y seguimiento · 001 / 004**, elige **Registrar servicio / reunión** o **Registrar seguimiento semanal** y diligencia los campos y tablas.
   - El servicio incluye responsable, asistentes, actividades realizadas, compromisos, entregables y riesgos. El seguimiento semanal incluye actividades, horas presenciales/virtuales, resultados, compromisos, evidencias y atrasos.
   - En la tarjeta de **`Ejecución`** (o en **`Equipo y agenda`**), haz clic en:
     - **`+ Generar Acta de Servicios (GPS-FOR-001) de esta ejecución`** (para visitas, reuniones, compromisos cliente/SOLPROSIG, horas documentales y firmas), o
     - **`+ Generar Reporte Semanal (GPS-FOR-004)`** (para proyectos in situ con control de horas presenciales/virtuales, actividades atrasadas y puntos de preocupación).
   - El formulario se abre ya vinculado a la actividad, asignación y ejecución correspondientes, con los bloques oficiales de `GPS-FOR-001 (V004)` o `GPS-FOR-004 (V003)`.
2. **Revisión y descarga oficial**:
   - En **`Seguimiento → Servicios y seguimiento · 001 / 004`**, el director aprueba el documento cuando pasa a estado `Presentado`.
   - En cualquier momento puedes pulsar **`Exportar formato oficial (GPS-FOR-001 / GPS-FOR-004 / GPS-FOR-011 / GPS-FOR-003)`** para descargar o imprimir el documento con el cabezote oficial de SOLPROSIG.
   - El menú de exportación permite elegir **HTML / imprimir PDF**, **Hoja de cálculo (.xlsx)** o **Documento (.docx)**. Las mismas opciones están disponibles para el cronograma, la gestión de actividades, el control financiero y los informes de avance.
   - En una tarjeta aprobada de un proyecto compartido y sincronizado, pulsa **`Generar / copiar enlace de revisión`**, confirma el correo y la caducidad, crea el enlace privado y pulsa **`Copiar enlace`**. Crear el enlace no envía correo.

---

## Paso 7: Seguimientos (`Riesgos y compromisos`) e Informe de Avance del Proyecto (`Avance del proyecto · 005` · `GPS-FOR-005`)

1. **Menú `Riesgos y compromisos`**:
   - Registra compromisos del cliente, compromisos de SOLPROSIG, problemas actuales o riesgos potenciales con su **Responsable**, **Criticidad (`Baja / Media / Alta`)** y **Plazo**.
   - Todos los compromisos y hallazgos también se consolidan en la pestaña superior **`Observaciones y hallazgos`**.
2. **Menú `Avance del proyecto · 005` (`GPS-FOR-005 · Informe de Avance Proyecto V003`)**:
   - Haz clic en **`Crear informe de avance`**, define el corte (`Semanal`, `Mensual`, `Bimestral` o `Final`), selecciona las causas de atraso del catálogo oficial de 14 causas de `GPS-FOR-005` si hubo actividades pendientes, y selecciona los consultores aportantes.
   - Cada consultor registra su aporte técnico, el director aprueba el corte (lo cual congela una fotografía inmutable de las horas reales y reconocidas del período) y con **`Exportar Informe de Avance (GPS-FOR-005 V003)`** descargas el informe gerencial completo para el cliente o la ARL.

---

## Paso 8: Cierre Financiero, Pagos y Cuentas de Cobro (`Facturación y cierre` y Operaciones)

Al conciliar en Mi centro, la referencia de factura o gasto se distingue por proyecto, orden y tipo de documento. Una referencia que coincide con un movimiento complementario sin orden exige revisión. Los pagos de consultoría se contrastan con la identidad de la asignación, la ejecución reconocida y su tarifa.

1. **En `Administración → Control del proyecto · 009 → Ver Sábanas GPS-FOR-009 → Matriz Consultor × Mes`**:
   - Revisa la tabla cruzada con lo devengado por cada consultor en cada mes, el **`RECURSO SIN USAR`**, el **`TOTAL SIN USAR`** y las **`HORAS SIN USAR`**.
   - Haz clic en **`Exportar GPS-FOR-009`** para descargar la sábana financiera completa del proyecto.
2. **En el menú `Facturación y cierre`**:
   - Dirección u Operaciones registra los movimientos de **`Pago a consultor`** (vinculados a la asignación aprobada) y **`Factura al cliente / ARL`**, alimentando las métricas de **`Pagado a consultores`**, **`Pendiente por pagar (aprobado)`** y **`Facturado al cliente / ARL`** del resumen del proyecto.
   - SIGGY descuenta los abonos pagados de su propia asignación antes de sumar los pendientes por consultor. Si una asignación recibió más de lo aprobado, la diferencia aparece por separado y las demás conservan su saldo pendiente. Los movimientos anulados se excluyen del cálculo.
   - Al generar una cuenta de cobro desde el calendario del facilitador en conexión compartida, el sistema incorpora las ejecuciones técnicas con horas reconocidas por el director y conserva la tarifa pactada de cada asignación. El servidor excluye las ejecuciones ya radicadas en otra cuenta. Registrar un pago dentro del proyecto y tramitar una cuenta de cobro siguen siendo operaciones distintas.
3. **Cierre del proyecto**:
   - Cuando todas las actividades, documentos e informes están cumplidos, en el encabezado superior del proyecto pulsa **`Activar proyecto`** (al iniciar ejecución) y **`Cerrar proyecto`** al finalizar el contrato para conservar todo el expediente técnico de forma auditable.

## Horas del pase de Lúdica a Técnica

En **Cotizador → Clientes y alcance del servicio**, la matriz revisada propone las horas de equipo al confirmar el pase. Se suma la cantidad de personas por los minutos de cada partida de personal y se convierte el total a horas con cuatro decimales. La duración de la actividad se conserva por separado. Por ejemplo, dos personas durante cuatro horas consumen ocho horas del equipo.

Puedes autorizar menos horas y comprobar la diferencia antes de confirmar. **Usar horas de la matriz** restaura el cálculo. Si necesitas superar el tiempo cotizado, revisa el alcance y el presupuesto comercial. Las partidas sin minutos o las cotizaciones antiguas sin una matriz revisada requieren que la persona responsable indique el total. Los pases existentes conservan las horas autorizadas.

El control del servidor requiere la migración 20261221000009_service_team_hours.sql. La verificación local en Chrome se incluye en npm run test:field.
