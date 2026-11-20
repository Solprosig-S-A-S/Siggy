# Guía Operativa Real — Cómo Llevar un Proyecto en Línea B · Técnica (SIGGY)

Esta guía explica el paso a paso real para operar cualquier proyecto o servicio puntual en **Línea B · Técnica** ([TechnicalLineModule.tsx](../src/components/technical/TechnicalLineModule.tsx)), cómo se mueve la información entre las distintas áreas de SIGGY y en qué momento interviene cada formato oficial de SOLPROSIG (`GPS-FOR-009`, `GPS-FOR-003`, `GPS-FOR-011`, `GPS-FOR-001`, `GPS-FOR-004`, `GPS-FOR-005`).

Los formatos son la base de los campos del proyecto: se diligencian datos, actividades y seguimientos en la aplicación. Las descargas son una salida de esos registros. El estado vigente de implementación y servidor está en [Datos del proyecto y formatos oficiales](technical-project-data-model.md).

---

## Paso 0 (Una sola vez): Preparar el Directorio en «Consultores y tarifas»

Antes de asignar horas en un proyecto, entra a **Línea B · Técnica → pestaña superior `Consultores y tarifas`**:

1. Verifica que cada profesional técnico esté activo con su rol (`Consultor` o `Director`) y su **Tarifa / hora pactada (COP)**.
2. Si necesitas consultar el tope que soporta cada nivel según la hoja `TARIFAS` de `GPS-FOR-009`:
   - **Básico** (Facturación \$46.000/h) → Tope consultor: **\$22.315/h**
   - **Intermedio** (Facturación \$58.100/h) → Tope consultor: **\$28.184/h**
   - **Avanzado** (Facturación \$66.000/h) → Tope consultor: **\$32.017/h**
   - **Especialista / Líder** (Facturación \$79.184/h) → Tope consultor: **\$38.412/h**

---

## Paso 1: Cómo Nace el Proyecto en SIGGY (3 caminos reales)

En **Línea B · Técnica → `Operación técnica`**, todo proyecto arranca por uno de estos 3 orígenes:

1. **Viene del Cotizador Comercial (`Propuestas aprobadas para iniciar operación`)**:
   - Cuando una cotización técnica se aprueba en el **Cotizador**, aparece automáticamente en la bandeja superior **`Propuestas aprobadas para iniciar operación`**.
   - Haz clic en **`Recibir en operación →`**. SIGGY trae la empresa, el NIT, el alcance, las horas cotizadas y la referencia de la cotización sin volver a digitarlos.
2. **Viene de una Orden de Servicio de ARL (SURA, Colmena, Bolívar, Positiva, etc.)**:
   - Haz clic en **`+ Nuevo proyecto o servicio`**, elige origen **`Orden ARL`**, indica la ARL, la empresa usuaria, la vigencia (`Inicio` y `Vencimiento`) y el director del proyecto.
3. **Arranca como Servicio Provisional (mientras llega la orden formal)**:
   - Elige origen **`Provisional`** para empezar a planear el PDT sin frenar la operación; cuando llegue la orden definitiva de la ARL o contrato, la registras en el Paso 2.

Al crearlo, haz clic en la tarjeta del proyecto para entrar a su **Espacio de Trabajo** (menú izquierdo numerado del `01` al `08`).

---

## Paso 2: Registrar la Orden y Distribuir el Presupuesto (`GPS-FOR-009`)

### A. Menú `01 · Órdenes ARL` (o contrato base)
1. Haz clic en **`+ Añadir orden`** (arriba a la derecha).
2. Registra el **Número de orden / contrato**, **Horas autorizadas**, **Valor facturado por hora antes de IVA** y el **Tope máximo de pago por hora al consultor**.

### B. Menú `02 · Presupuesto mensual` (Motor `GPS-FOR-009`)
Aquí gobierna el formato **`GPS-FOR-009 · Control de Proyectos`**:
1. En la tarjeta superior **`1. Control Financiero del Proyecto y Distribución Automática`**, verifica o ajusta:
   - `Valor Antes de IVA`, `Número de meses`, `Retención (11,8%)`, `Utilidad (20% o 30%)`, `Gasto Administrativo (20%)`, `Imprevisto (10%)`, `Horas operativas / mes` y si aplica `IVA 19% (Particular)`.
2. Revisa en la tira de indicadores el cálculo automático:
   - **`Recurso Intervención (Máx.)`**, **`Disponible Neto`**, **`Mes Operativo`**, **`Imprevisto Mes`** y **`Valor Máx. Hora`**.
3. Pulsa **`Guardar datos del control financiero`** para conservar los parámetros del contrato. Después, usa **`Generar / actualizar los N mes(es) del proyecto con este cálculo (GPS-FOR-009)`** para distribuirlos.
   - SIGGY crea y autoriza automáticamente las tarjetas de cada mes (`AAAA-MM`) con su techo operativo y su reserva del `10%`.
4. Si el proyecto incluye desplazamientos fuera de la ciudad, abre **`Ver Sábanas GPS-FOR-009 → 3. Característica de la Oferta y Viáticos`**, calcula `Transporte`, `Alimentación`, `Horas de traslado` y `Hotel`, y pulsa **`Aplicar viáticos al mes`**.
5. En esa misma pestaña, ajusta cantidades mensuales, totales, evidencias y observaciones de **Característica de la Oferta** y pulsa **`Guardar característica de la oferta`**. Al volver al proyecto se recuperan sus valores guardados; la exportación GPS-FOR-009 también los utiliza.

---

## Paso 3: Armar el Cronograma PDT (`GPS-FOR-003`) o la Gestión de Actividades (`GPS-FOR-011`)

Entra al menú **`03 · PDT`**:

1. **Si el proyecto tiene diagnóstico o auditorías previas (`Hoja 1 de GPS-FOR-003`)**:
   - Haz clic en **`ÍTEM A: Información Previa (Hoja 1 · GPS-FOR-003)`**.
   - Diligencia los hallazgos de **Última Auditoría Interna**, **Última Auditoría Externa** y **Accidentalidad**, y pulsa **`Guardar información previa del proyecto`**.
   - Al regresar se recuperan los datos. No es necesario crear ni cargar otro documento para conservarlos.
2. **Para diligenciar el plan real del proyecto**:
   - Añade cada actividad con sus requisitos, hallazgos, acción, procesos participantes, horas, entregable y fechas. Las actividades de diagnóstico y gestión usan el mismo plan y se vinculan a sus asignaciones y ejecuciones.
   - Puedes crear la actividad y asignarla mediante **`+ Crear actividad y asignar consultor en 1 paso`**. No se cargan automáticamente las horas ni los datos de un proyecto de ejemplo.
3. **Edición cómoda en cada tarjeta del PDT**:
   - En cualquier actividad puedes pulsar **`Editar en línea`** para ajustar horas (`PROG`), mes, requisito, entregable o acción sin abrir ventanas emergentes.

---

## Paso 4: Asignar o Reasignar Consultores (`GPS-FOR-009`)

Puedes asignar profesionales desde dos lugares según te resulte más cómodo:

1. **Directamente dentro de cada tarjeta del menú `03 · PDT`**:
   - En la franja **`Asignación rápida de consultor en esta actividad`**, elige el **Consultor**, las **Horas** y el **Valor hora**, y pulsa **`+ Asignar consultor`**.
2. **Desde el menú `04 · Asignaciones`**:
   - Usa la barra superior **`Asignación rápida de consultor (sin pasos intermedios)`** para asignar cualquier actividad del PDT en un clic.
   - Si la visita requiere fecha/hora exacta en el calendario y ubicación en mapa, pulsa **`Programar visita con fecha y mapa →`** (esto sincroniza automáticamente la visita con la **Agenda General** de SIGGY).

### ¿Qué pasa si hay que cambiar de consultor a mitad del proyecto?
- En la tarjeta de la actividad (`03 · PDT`) o en la tarjeta de la asignación (`04 · Asignaciones`), selecciona al nuevo profesional y guarda:
  - Si el primer consultor **no había ejecutado horas**, SIGGY reemplaza al consultor directamente.
  - Si el primer consultor **ya tenía horas ejecutadas y aprobadas** (por ejemplo, hizo `2 h` de `8 h`), SIGGY cancela automáticamente la asignación anterior **conservando sus `2 h` y su pago reconocido**, y le crea al nuevo consultor la asignación por las **`6 h` restantes** sin descuadrar el presupuesto del mes.

---

## Paso 5: Ejecución del Consultor y Aprobación del Director (`05 · Ejecución`)

1. **Registro de horas ejecutadas (Consultor o Coordinación)**:
   - Desde la tarjeta del consultor en **`04 · Asignaciones`** (o desde **`Área del consultor`** cuando inicia sesión un facilitador externo), haz clic en **`+ Registrar ejecución`**.
   - Indica la fecha real, las horas ejecutadas (`Completa`, `Parcial` o `Cancelada`), el porcentaje de avance y el resultado obtenido.
2. **Aprobación en 1 clic por el Director del Proyecto**:
   - En el menú **`05 · Ejecución`** (o en **`Revisiones del director`**), cada ejecución pendiente muestra una fila rápida con **`Horas reconocidas`** y **`Nota de revisión`**.
   - El director pulsa **`Aprobar horas en 1 clic`**.
   - En ese instante:
     - Suben las horas **`EJE`** y baja **`PENDIENTES`** en el PDT (`GPS-FOR-003` / `GPS-FOR-011`).
     - Se actualiza el **`Valor devengado aprobado`** y el **`Recurso sin usar`** en la matriz financiera (`GPS-FOR-009`).
3. **Verificación del `%` de avance técnico de la actividad**:
   - En **`03 · PDT`**, el director confirma el porcentaje real de la actividad (`0%` a `100%`) y pulsa **`Verificar % en 1 clic`**.

---

## Paso 6: Actas de Servicio (`GPS-FOR-001`) y Reportes Semanales In Situ (`GPS-FOR-004`)

1. **Registro del servicio y del seguimiento**:
   - En **Servicios y seguimiento · 001 / 004**, elige **Registrar servicio / reunión** o **Registrar seguimiento semanal** y diligencia los campos y tablas.
   - El servicio incluye responsable, asistentes, actividades realizadas, compromisos, entregables y riesgos. El seguimiento semanal incluye actividades, horas presenciales/virtuales, resultados, compromisos, evidencias y atrasos.
   - En la tarjeta de **`05 · Ejecución`** (o en **`04 · Asignaciones`**), haz clic en:
     - **`+ Generar Acta de Servicios (GPS-FOR-001) de esta ejecución`** (para visitas, reuniones, compromisos cliente/SOLPROSIG, horas documentales y firmas), o
     - **`+ Generar Reporte Semanal (GPS-FOR-004)`** (para proyectos in situ con control de horas presenciales/virtuales, actividades atrasadas y puntos de preocupación).
   - El formulario se abre ya vinculado a la actividad, asignación y ejecución correspondientes, con los bloques oficiales de `GPS-FOR-001 (V004)` o `GPS-FOR-004 (V003)`.
2. **Revisión y descarga oficial**:
   - En **`06 · Documentos y actas`**, el director aprueba el documento cuando pasa a estado `Presentado`.
   - En cualquier momento puedes pulsar **`Exportar formato oficial (GPS-FOR-001 / GPS-FOR-004 / GPS-FOR-011 / GPS-FOR-003)`** para descargar o imprimir el documento con el cabezote oficial de SOLPROSIG.
   - El menú de exportación permite elegir **HTML / imprimir PDF**, **Excel (.xlsx)** o **Word (.docx)**. Las mismas opciones están disponibles para el cronograma, la gestión de actividades, el control financiero y los informes de avance.
   - En una tarjeta aprobada de un proyecto compartido y sincronizado, pulsa **`Generar / copiar enlace de revisión`**, confirma el correo y la caducidad, crea el enlace privado y pulsa **`Copiar enlace`**. Crear el enlace no envía correo.

---

## Paso 7: Seguimientos (`07 · Seguimientos`) e Informe de Avance del Proyecto (`08 · Informes` · `GPS-FOR-005`)

1. **Menú `07 · Seguimientos`**:
   - Registra compromisos del cliente, compromisos de SOLPROSIG, problemas actuales o riesgos potenciales con su **Responsable**, **Criticidad (`Baja / Media / Alta`)** y **Plazo**.
   - Todos los compromisos y hallazgos también se consolidan en la pestaña superior **`Observaciones y hallazgos`**.
2. **Menú `08 · Informes` (`GPS-FOR-005 · Informe de Avance Proyecto V003`)**:
   - Haz clic en **`+ Añadir informe`**, define el corte (`Semanal`, `Mensual`, `Bimestral` o `Final`), selecciona las causas de atraso del catálogo oficial de 14 causas de `GPS-FOR-005` si hubo actividades pendientes, y selecciona los consultores aportantes.
   - Cada consultor registra su aporte técnico, el director aprueba el corte (lo cual congela una fotografía inmutable de las horas reales y reconocidas del período) y con **`Exportar Informe de Avance (GPS-FOR-005 V003)`** descargas el informe gerencial completo para el cliente o la ARL.

---

## Paso 8: Cierre Financiero, Pagos y Cuentas de Cobro (`09 · Finanzas` y Operaciones)

1. **En `Acuerdo y presupuesto → Ver Sábanas GPS-FOR-009 → 1. Matriz Consultor × Mes`**:
   - Revisa la tabla cruzada con lo devengado por cada consultor en cada mes, el **`RECURSO SIN USAR`**, el **`TOTAL SIN USAR`** y las **`HORAS SIN USAR`**.
   - Haz clic en **`Exportar GPS-FOR-009`** para descargar la sábana financiera completa del proyecto.
2. **En el menú `09 · Finanzas`**:
   - Dirección u Operaciones registra los movimientos de **`Pago a consultor`** (vinculados a la asignación aprobada) y **`Factura al cliente / ARL`**, alimentando las métricas de **`Pagado a consultores`**, **`Pendiente por pagar (aprobado)`** y **`Facturado al cliente / ARL`** del resumen del proyecto.
   - Al generar una cuenta de cobro desde el calendario del facilitador en conexión compartida, el sistema incorpora las ejecuciones técnicas con horas reconocidas por el director y conserva la tarifa pactada de cada asignación. El servidor excluye las ejecuciones ya radicadas en otra cuenta. Registrar un pago dentro del proyecto y tramitar una cuenta de cobro siguen siendo operaciones distintas.
3. **Cierre del proyecto**:
   - Cuando todas las actividades, documentos e informes están cumplidos, en el encabezado superior del proyecto pulsa **`Activar proyecto`** (al iniciar ejecución) y **`Cerrar proyecto`** al finalizar el contrato para conservar todo el expediente técnico de forma auditable.
