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

1. **Pase de Línea A.** Abre **Recibir un pase autorizado de Línea A**, consulta las entradas y selecciona la cotización. Comprueba la empresa usuaria, los recursos y las horas antes de indicar la vigencia y el director. Pulsa **Recibir y planificar**. Para consultar otras entradas comerciales usa **Bandeja y gestión**.
2. **Orden ARL.** En **Bandeja y gestión** pulsa **+ Crear proyecto o servicio**. Selecciona el origen de la orden, la empresa usuaria, la ARL, el período y el director.
3. **Servicio directo.** Pulsa **+ Proyecto o servicio directo** para crear o elegir la empresa y definir el alcance. Si aún falta formalizar una orden, el formulario de gestión admite el origen provisional.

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
2. Para un expediente antiguo sin ficha, revisa los parámetros manuales antes de autorizar una distribución. Los valores iniciales del modelo histórico son referencias de planeación. Si existe una tarifa de IVA registrada en la cotización, el 009 la utiliza.
3. Define los meses, la reserva de imprevistos y los importes que se aparten por suvenires o comisiones. En un pase nuevo la reserva comienza en cero. Registra cada concepto una sola vez. **Guardar datos del control financiero** conserva los parámetros sin generar presupuestos.
4. En **Vista previa del reparto mensual**, compara lo autorizado con la propuesta. El reparto distribuye los centavos restantes entre los meses. El saldo previsto descuenta reserva, gastos fijos y asignaciones. El tope por hora se redondea hacia abajo sobre las horas del equipo y el recurso disponible después de los gastos fijos. Si hay compromisos que el nuevo reparto no cubre, ajusta la distribución.
5. Revisa los cambios de importes, reservas y topes ya autorizados y marca la confirmación cuando aparezca. **Generar / actualizar** guarda el control y los meses juntos. Se conservan las notas y partidas del período. Para cambiar los gastos detallados vuelve a **Planeación por cliente → Presupuesto y cobros**.
6. En **Ver Sábanas GPS-FOR-009**, revisa las tarifas de referencia y la oferta. Para agregar viáticos, selecciona el mes. Actualizar la partida de viáticos mantiene los demás gastos del mes.
7. En **Exportar GPS-FOR-009** obtienes los valores que ves en el editor. La exportación de Finanzas toma el último control guardado. En Excel, **Gastos previstos** alimenta los costos fijos de **Recurso mensual**. La liquidación cuenta únicamente recursos autorizados y movimientos pagados. Editar la descarga no cambia los registros de SIGGY.

---

---

### Crear tus propios módulos en la hoja

1. Abre un proyecto en **Planeación por cliente**. Pulsa **+ Módulo** o **+ Cuadro → Crear módulo personalizado**.
2. Ponle un nombre y explica qué hace y cómo se usa. El equipo técnico interno comparte el módulo. Dirección y Operaciones pueden restringir el acceso a esos dos perfiles. Los facilitadores externos no reciben módulos personalizados.
3. Crea las columnas con **+ Columna**. Elige texto, número, moneda en COP, fecha, casilla, lista o fórmula. Para una lista, separa las opciones con `|`. Puedes mostrar suma, promedio, mínimo, máximo o conteo según el tipo de dato.
4. En una columna de fórmula escribe, por ejemplo, `[Horas] * [Valor hora]` si has creado esas dos columnas numéricas. También puedes pulsar sus nombres para insertarlos. Para calcular un porcentaje usa `[Importe] * 19%`. Las fórmulas operan sobre la misma fila y pueden usar otros resultados. Un dato numérico en blanco deja el resultado vacío. Una casilla marcada vale 1 y una desmarcada vale 0.
5. **Crear fórmula con IA** envía a Gemini tu instrucción y los nombres y tipos de las columnas numéricas disponibles. Omite datos sensibles al escribir. Revisa la propuesta antes de pulsar **Usar fórmula** y comprueba los resultados. El simulador ofrece **Ayuda de cálculo local** para instrucciones sencillas, como «Multiplica Horas por Valor hora». Si el servicio de IA falla en la web, puede aparecer una sugerencia identificada como local.
6. Introduce datos o pega un bloque de Excel en columnas editables contiguas. Escribe los números sin separadores de miles. Pulsa **Ampliar tabla** para concentrarte en las filas. Arrastra los controles numerados para reordenar columnas y filas o usa las flechas.
7. Pulsa **Crear módulo**. Puedes editar los datos directamente en la hoja y pulsar **Guardar cambios del módulo**. **Configurar módulo** permite cambiar su diseño, duplicarlo con sus filas o eliminarlo del proyecto previa confirmación. Los resultados son auxiliares y no modifican presupuestos, pagos ni asignaciones oficiales.
8. Con **Organizar** puedes mover, redimensionar u ocultar el módulo. **+ Cuadro** permite volver a mostrarlo. La distribución y las notas son personales en ese navegador. Los borradores se recuperan en la misma pestaña. Si otra persona modificó el módulo, revisa la versión actual o conserva tu borrador como copia.

En SIGGY conectado, los cambios confirmados se guardan con el proyecto. En el simulador permanecen en el navegador de prueba. Una fórmula inválida, una referencia circular o una división por cero impiden guardar hasta que se corrijan.

### Recuperar un borrado del día

En **Planeación por cliente**, abre el proyecto y pulsa **Historial de hoy**, junto a **+ Módulo**. Busca el módulo, la nota o el tipo de cambio y comprueba la hora. El historial personal corresponde al día de Cartagena. Se vacía al cambiar de fecha, incluso si han transcurrido pocos minutos desde el borrado.

- **Reponer faltantes** incorpora filas y columnas eliminadas y completa celdas vacías de una versión compatible. Revisa las cantidades antes de aceptar. Si tienes un borrador visible, los cambios se aplican ahí y debes guardarlo. Si no hay borrador, se guardan en el módulo del proyecto. Los valores existentes y las fórmulas actuales se respetan.
- **Recuperar copia** permite revisar el contenido anterior sin sustituir nada. Úsala si eliminaste un módulo completo, cambiaste un valor o necesitas recuperar solo una parte. Comprueba sus fórmulas y pulsa **Guardar copia recuperada** para crear un módulo independiente.
- **Recuperar nota** agrega una nueva nota personal al navegador. Los cuadros ocultos siguen disponibles en **+ Cuadro**.

Las notas, los cambios sin guardar y las pruebas del simulador se recuperan en el navegador donde se hicieron. Borrar los datos del navegador elimina esas copias. Los cambios confirmados en la web conectada también se pueden consultar desde el servidor con la misma cuenta y los permisos adecuados. Este historial corresponde a los módulos personalizados y las notas de la hoja. No cambia pagos, documentos aprobados, asignaciones ni la auditoría del proyecto.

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
   - El menú de exportación permite elegir **HTML / imprimir PDF**, **Excel (.xlsx)** o **Word (.docx)**. Las mismas opciones están disponibles para el cronograma, la gestión de actividades, el control financiero y los informes de avance.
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

1. **En `Administración → Control del proyecto · 009 → Ver Sábanas GPS-FOR-009 → Matriz Consultor × Mes`**:
   - Revisa la tabla cruzada con lo devengado por cada consultor en cada mes, el **`RECURSO SIN USAR`**, el **`TOTAL SIN USAR`** y las **`HORAS SIN USAR`**.
   - Haz clic en **`Exportar GPS-FOR-009`** para descargar la sábana financiera completa del proyecto.
2. **En el menú `Facturación y cierre`**:
   - Dirección u Operaciones registra los movimientos de **`Pago a consultor`** (vinculados a la asignación aprobada) y **`Factura al cliente / ARL`**, alimentando las métricas de **`Pagado a consultores`**, **`Pendiente por pagar (aprobado)`** y **`Facturado al cliente / ARL`** del resumen del proyecto.
   - Al generar una cuenta de cobro desde el calendario del facilitador en conexión compartida, el sistema incorpora las ejecuciones técnicas con horas reconocidas por el director y conserva la tarifa pactada de cada asignación. El servidor excluye las ejecuciones ya radicadas en otra cuenta. Registrar un pago dentro del proyecto y tramitar una cuenta de cobro siguen siendo operaciones distintas.
3. **Cierre del proyecto**:
   - Cuando todas las actividades, documentos e informes están cumplidos, en el encabezado superior del proyecto pulsa **`Activar proyecto`** (al iniciar ejecución) y **`Cerrar proyecto`** al finalizar el contrato para conservar todo el expediente técnico de forma auditable.
