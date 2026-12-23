# Del cotizador al cobro en SIGGY

## Qué debe poder hacer una jefa de línea

Una sola actividad puede necesitar varias personas, materiales y viajes. Cada dato tiene un lugar donde se confirma. El consecutivo permite encontrar el servicio y la versión permite saber si algo cambió.

| Momento | Datos que se aprovechan | Decisión de la persona |
| --- | --- | --- |
| Cotización | Empresa cliente y usuaria, línea, lugar, aforo, duración, idea y cantidades | Confirmar qué incluye el servicio. Dirección y Operaciones revisan precios y condiciones comerciales. |
| Documento | Idea, pasos, turnos, grupos, roles, materiales y minutos | Usar la idea para distribuir los minutos o editar el cronograma. Antes del despacho se requiere la revisión económica. |
| Lúdica | Recursos de la cotización aceptada, minutos, tarifa y plazas | Asignar a cada facilitador una tarea, revisar los gastos y guardar. El plan conserva versiones en Supabase. |
| Técnica | Cotización de origen, recurso operativo, alcance y horas | Recibir el proyecto y distribuirlo por órdenes, actividades y consultores mediante el flujo técnico existente. |
| Agenda | Solicitud pendiente, duración del servicio y equipo propuesto | Verificar cuenta, PILA, disponibilidad, fecha, responsable y apoyos. Un cambio en el plan no reprograma una visita existente. |
| Campo | Plan de Lúdica y personal efectivamente agendado | Operaciones revisa el tiempo, tarifa, instrucciones y transporte atribuible. La publicación es por persona. |
| Logística | Aforo, minutos y materiales visibles en la cotización | Comparar lo pedido con el inventario y revisar la sugerencia antes de guardarla. Se protege el avance ya registrado. |
| Cobro | Ejecución y condiciones vigentes autorizadas | Revisar evidencias y aprobar novedades. El presupuesto, la sugerencia de IA y la estimación de ARL no generan pagos. |

## Recorrido breve para el piloto

1. En **Mis precios**, crea una tarifa por hora y márcala como predeterminada. Actualiza la página. El precio pertenece a tu cuenta, perfil y línea. Otra persona puede tener un valor diferente.
2. En una cotización de Lúdica, registra la duración y el aforo. Pide dos facilitadores. Agrega materiales y el transporte de la ruta. En el presupuesto, revisa las cantidades y los conceptos pendientes.
3. Al comparar ideas, usa **Usar solo la idea y conservar mis partidas** si ya trabajaste los costos. El reemplazo de matriz pide confirmación cuando sustituye partidas. Conserva transporte y hospedaje.
4. En el documento, compara **Servicio** con **Tiempo del equipo**. Dos personas que trabajan 91 minutos en paralelo suman 182 minutos de trabajo, con un cronograma de 91 minutos. El cálculo de personal por hora en la matriz redondea por persona antes de multiplicar por plazas.
5. En **Lúdica → Planificación y gastos**, selecciona la cotización aceptada, asigna una plaza a la vez, revisa el disponible y guarda el equipo. Comprueba que al volver a cargar aparece la misma versión.
6. Abre la agenda, confirma al equipo y comprueba el plan de campo de cada persona. Si una tarifa difiere entre tareas o un traslado es compartido, decide cómo repartirlo. Evita aplicar el total del servicio en cada visita.
7. Compara el gasto previsto con lo pagado, lo legalizado y lo devuelto. Solo lo devuelto reduce el gasto neto. La compra de materiales y el cobro de un facilitador tienen comprobantes distintos.

## Qué hace la IA con los datos

- **Redacción.** El cotizador prepara un resumen con los campos útiles. El generador metodológico no necesita el NIT, la razón social ni las tarifas como campos de entrada. El borrador actual solo se incluye al pedir que se mejore. El editor puede enviar el texto elegido para su revisión.
- **Presupuesto.** La solicitud económica puede usar el monto disponible, tarifas aplicadas, transporte, hospedaje y coberturas previstas. Las referencias históricas se eligen por línea, canal, tema y cercanía de aforo, hasta cuatro ejemplos de matrices revisadas. Se omiten las rutas históricas. Ninguna referencia se convierte por sí sola en tarifa oficial.
- **Compras.** La sugerencia recibe cantidades, duración y condiciones de la actividad. Se excluyen los campos de identidad del cliente, dirección, consecutivo, nombre del facilitador y precio del material. Los importes sugeridos son estimaciones. El código calcula los totales y exige confirmar el guardado.
- **Privacidad.** Escribir instrucciones sin datos de contacto, secretos o detalles clínicos. El filtrado de texto libre es parcial. Las funciones de lectura de documentos, como PILA, siguen su propio flujo y envían el archivo cuando se solicita ese análisis.
- **Aprendizaje.** SIGGY selecciona ejemplos y suministra contexto a cada petición. Guardar una tarifa no entrena un modelo. Las reglas locales de cálculo y los permisos de la base siguen vigentes aunque falle Gemini.

## Repartir, ejecutar y comparar

En ambas líneas se eligen varias personas y se revisan tarea, minutos, tarifa, costo y saldo. Al cambiar los integrantes se reparte el tiempo por igual. Para un reparto desigual, ajusta los minutos después de elegir el equipo. Cada línea conserva sus propios permisos y presupuesto.

- **Lúdica.** En Planificación y gastos abre Repartir sobre una fila de personal pendiente. Aplica el reparto, revisa los traslados y guarda el equipo y el plan. En cada visita, comprueba el tiempo sugerido según su duración y el transporte atribuido a cada persona. La publicación es individual y descuenta lo ya publicado. Si cambió otra visita, actualiza antes de confirmar.
- **Técnica.** En Actividades y cronograma abre Repartir horas por actividad y consultor. Las asignaciones se guardan juntas contra la actividad del PDT. Se mantienen las restricciones de orden, mes, tarifa, disponibilidad y horas ya reconocidas. La proyección de gastos por sí sola no asigna consultores.
- **Tarifas compartidas.** Dirección y Operaciones mantienen precios por línea, empresa, convenio, proveedor y vigencia. Aplicar una tarifa copia el importe. Cambiar la tarifa después no modifica presupuestos anteriores.
- **Bodega.** Confirma el código y la unidad de cada material antes de comprar. El cálculo agrupa cantidades por código, descuenta reservas de otras actividades y tiene en cuenta lo ya despachado. Las sugerencias de compra para materiales cotizados solo incluyen faltantes compatibles. Revisa manualmente cantidades pendientes, equivalencias y precios sin confirmar. El cálculo no mueve inventario.
- **Cierre.** Contrasta lo cotizado, lo planificado, los pagos registrados y los reintegros reconocidos y recibidos. Evita sumar un pago registrado tanto en el plan como en cuentas. La devolución de la ARL no cambia el presupuesto inicial.
- **Referencias.** El cotizador busca hasta 30 ejecuciones con visitas completas de la misma línea y canal, tema relacionado y aforo y duración entre la mitad y el doble. Una valoración desde 4/5 permite destacar experiencias sin quejas abiertas registradas. La referencia de gasto requiere tres planes con pagos completos y acceso financiero. Puedes retirar casos del cálculo actual o excluirlos desde el cierre. El uso de indicadores agregados en la IA es opcional. Los textos de informes de campo y nombres de las personas no se incluyen en estos indicadores.

## Dónde revisar el código

- Propuesta y precios en `quoteScope.ts`, `quoteAiContext.ts`, `geminiProposalService.ts`, `QuoteBudgetPlanner.tsx` y `LinePrices.tsx`.
- Plan y pase a campo en `linePlanning.ts`, `LinePlanning.tsx`, `LudicaCalendar.tsx`, `FieldCoordination.tsx` y la migración `20261223000003_saved_line_prices.sql`.
- Compras en `ModuloLogisticaInsumosIA.tsx` y `logisticaInsumosAiService.ts`. La comparación usa StockComparison.tsx y operationalLinks.ts.
- Repartos y cierres en TeamSplit.tsx, ServiceWorkbook.tsx, SettlementComparison.tsx y la migración 20261223000004_operational_links.sql.
- Pruebas aisladas en check-operational-links.cjs, `check-proposal-flow.cjs`, `check-ludica-planning.mjs`, `check-field-coordination.mjs` y `check-technical-db.cjs`. Las llamadas simuladas verifican los datos enviados y la aplicación de respuestas. No validan el criterio del modelo real.
