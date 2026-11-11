# Línea técnica: operación real y alcance de implementación

Revisión del 10 de noviembre de 2026. Fuente: transcripción de reunión entregada por Samuel, mensajes entre 08:09 y 09:44. Este documento describe lo entendido y lo contrasta con el repositorio local. No constituye una validación del entorno remoto ni sustituye los formatos oficiales que se recibirán después.

**Este documento conserva el análisis inicial de la reunión. La implementación local posterior y sus límites están en [Implementación de la línea técnica](technical-line-implementation.md).** Los apartados de propuesta y pendientes de este análisis deben leerse junto con ese estado actualizado. No se crean clientes, consultores, tarifas, horas, órdenes ni proyectos de ejemplo dentro de la aplicación. La activación remota y los formatos oficiales siguen pendientes.

## 1. Qué hace realmente la línea técnica

La línea técnica administra un servicio desde su entrada comercial o por ARL hasta su ejecución, comprobación documental, facturación y liquidación. Puede tratarse de una actividad puntual o de un proyecto con acompañamiento, distribución de horas y seguimiento durante varios meses.

El trabajo se organiza en tres planos relacionados:

1. **Comercial y financiero:** venta, impuestos y descuentos aplicables, recurso operativo autorizado, gastos, pagos, facturas y balance de cierre.
2. **Planeación y ejecución:** alcance, meses, actividades, horas administrativas y operativas, responsables, lugares, calendario, cambios y cancelaciones.
3. **Control técnico y documental:** diagnóstico, PDT, requisitos, hallazgos, acciones, entregables, actas/reportes, compromisos, riesgos, revisión del director y respuesta del cliente.

Estos planos comparten identificadores y versiones. Un cambio de agenda no puede cambiar por sí solo la tarifa de la orden, el presupuesto comercial o un resultado ya revisado.

## 2. Entradas y recorrido

```mermaid
flowchart TD
    C[Cotización comercial] --> A[Aprobación y entrega del recurso operativo]
    O[Orden de servicio de ARL] --> R[Control de órdenes y condiciones]
    P[Entrada provisional] --> R
    A --> D{Tratamiento del servicio}
    R --> D
    D --> U[Actividad puntual]
    D --> J[Proyecto independiente o vinculado a órdenes]
    J --> B[Presupuesto operativo y distribución por mes]
    B --> T[Diagnóstico y plan de trabajo cuando corresponda]
    T --> L[Actividades, entregables y asignaciones]
    U --> L
    L --> G[Agenda compartida Web y Flutter]
    G --> E[Ejecución real o cancelación justificada]
    E --> V[Acta de visita o reporte semanal según el caso]
    V --> K[Entregables, compromisos, riesgos y evidencias]
    K --> X[Revisión del director y respuesta del cliente]
    X --> I[Informe de avance consolidado]
    I --> F[Informe final, facturación y liquidación]
    K --> T
```

La posición de facturación en el diagrama es una agrupación visual; la reunión también menciona su control durante la operación. Su calendario y requisitos exactos deben salir de los formatos y del procedimiento de cobro.

### 2.1 Desde comercial — 08:09 a 08:53 y 09:35 a 09:42

- Yazzlin prepara la cotización y su estructura comercial de precios.
- La aprobación debe hacer llegar a Yaina la información necesaria para operar. La reunión dice que recibe el recurso operativo, no toda la estructura de venta.
- El cálculo debe conservar visibles sus componentes para quien tenga atribución comercial: venta, impuestos, deducciones, costos fijos y recurso de intervención, según se confirme la fórmula.
- A partir de ese recurso se crea la planeación. Aprobar una cotización no equivale a asignar automáticamente un consultor ni a dar por ejecutado un servicio.
- Se necesita traspaso con trazabilidad: cotización y versión aprobada, recurso autorizado, alcance, entregables, responsable que entrega y responsable que recibe.

Los nombres identifican funciones relatadas en la reunión; no se convierten en cuentas precargadas ni permisos concedidos por nombre.

### 2.2 Desde una ARL — 08:53 y 09:09 a 09:44

- Registrar la orden con su referencia, empresa, contacto, observaciones, horas, vigencia y condiciones económicas correspondientes.
- Poder tratarla como actividad puntual o como parte de un proyecto. El origen ARL no determina por sí solo ese tratamiento.
- Vincular varias órdenes al mismo proyecto, incluso cuando llegan mes a mes.
- Una sola orden también puede financiar o respaldar una planeación de varios meses. El ejemplo de 108 horas en dos meses explica esta posibilidad; **no es un valor predeterminado**.
- La ejecución debe poder conciliarse con las órdenes asociadas: qué se realizó, qué se canceló, cuánto se completó y cuánto queda pendiente.
- Conservar separadas la referencia y el estado de SIGGY y los de la ARL. La pantalla no debe anunciar una radicación externa por haber guardado un registro interno.
- Las provisionales requieren identificación y alerta. La reunión no define todavía quién las autoriza ni qué acciones habilitan.

### 2.3 Qué se considera proyecto

La reunión relaciona proyecto con horas y acompañamiento. No fija un umbral numérico ni una duración mínima. Debe existir elección explícita entre orden/servicio puntual y proyecto, con posibilidad de vincular órdenes posteriores y conservar los cambios.

**Por confirmar:** criterio definitivo de clasificación, quién autoriza el cambio de tratamiento y cómo se trasladan horas/gastos ya ejecutados. No se aplicará una regla como «más de X horas = proyecto» sin esa definición.

## 3. Presupuesto, tiempos y tarifas

### 3.1 Valores que no se deben confundir

| Concepto | Qué representa en el proceso relatado |
| --- | --- |
| Venta | Valor comercial del servicio; no es automáticamente el presupuesto del coordinador. |
| Recurso operativo autorizado | Límite disponible para planificar y ejecutar el servicio/proyecto. |
| Recurso de intervención por mes | Distribución temporal del recurso; puede contemplar costos fijos. |
| Reserva de imprevistos | Rubro interno mencionado para ciertos proyectos; falta confirmar base y condiciones. |
| Horas autorizadas de la orden | Capacidad respaldada por la orden, que puede repartirse en varios meses. |
| Horas planificadas | Distribución prevista en actividades y responsables. |
| Horas ejecutadas | Tiempo efectivamente realizado, incluida ejecución parcial. |
| Horas administrativas/documentales | Trabajo que debe quedar controlado aunque no se cobre al cliente. |
| Horas reconocidas por entregable | Equivalencia o reconocimiento asociado a un resultado aceptado; no basta el paso del tiempo. |
| Horas pagables/pagadas | Resultado de la revisión y del pago; no se deducen del estado del calendario. |
| Valor facturable y facturado | Cobro al cliente/ARL y su factura; distintos del pago al consultor. |
| Valor pactado y pagado al consultor | Costo de la asignación y su desembolso real. |

Conviene calcular saldos en su unidad: dinero con dinero y horas con horas. Cuando haya conversión, debe conservar tarifa, base, vigencia y regla utilizadas. Un saldo de horas no expresa por sí solo rentabilidad ni cumplimiento técnico.

### 3.2 Presupuesto del proyecto — 08:53 y 09:07 a 09:08

- Planificación por mes y, cuando corresponda, por año.
- Distribución por actividad, responsable y tipo de hora.
- Comparación entre autorizado, planificado, comprometido en asignaciones, consumido y pagado. Esta separación es una propuesta técnica para poder representar los controles pedidos.
- Seguimiento de imprevistos y adicionales sin gastarlos dos veces.
- Replanificación y reasignaciones con motivo e historial; conservar lo ya ejecutado.
- Vista de cierre: recurso operativo, consumo, adicionales pagados, saldo y resultado positivo/negativo según la definición contable que se confirme.
- Posibles decisiones sobre un remanente: nueva actividad, cobro adicional o liquidación/cierre. Deben registrarse como decisiones autorizadas, no ejecutarse automáticamente.

### 3.3 Niveles y tarifas — 09:15 a 09:34

- Consultores activables y desactivables, conservando sus asignaciones históricas.
- Nivel del servicio/orden separado del nivel del consultor y de su precio pactado.
- Una reasignación a una persona de mayor nivel no debe modificar automáticamente el valor autorizado de la orden.
- La asignación debe respetar el máximo aplicable cuando esté establecido.
- Condiciones por ARL y por servicio: SURA y Colmena no se deben reducir a una tabla universal con la misma fórmula.
- Admitir valores específicos acordados para actividades concretas y conservar su procedencia y cambios autorizados.
- Registrar valor facturado, número y estado de factura.

### 3.4 Fórmulas que quedan pendientes

La transcripción menciona 60/40, 50/40, 12%, 50%, 10% para «proyecto funcional» y un corte de «31». No alcanza para determinar bases, unidades, orden de operaciones ni excepciones. El ejemplo 1.400/1.680/280 también necesita sus unidades y significado exacto.

**No se codifican estos porcentajes ni se interpreta «31» como $31.000.** Tampoco se supone qué impuesto se descuenta o que todas las ARL tienen un mismo IVA. Hace falta el cuadro de costos real y un cálculo completo validado de principio a fin.

## 4. Planeación, PDT y asignaciones — 08:53 a 08:59

### Planeación del proyecto

Debe relacionar título, descripción, alcance, fechas de inicio y vencimiento, meses, actividades, consultores, horas por actividad, total y entregables esperados. La asignación pasa al espacio del consultor y a la agenda compartida, conservando la relación con proyecto y orden.

«Asignar automáticamente» se entiende aquí como transmitir una asignación confirmada por quien planifica. La reunión también pide elegir a quién se asigna. No define un algoritmo que decida qué persona contratar o qué tarifa ofrecer.

### Diagnóstico y plan de trabajo

El PDT se construye con el cliente a partir del diagnóstico cuando el servicio lo requiera. Una actividad general del proyecto puede desglosarse en varias acciones del PDT.

Datos mencionados: requisito, comentario/hallazgo, acción a ejecutar, responsable o responsables, peso u horas reconocibles, entregable, estado y avance. Se menciona revisar 4.1 y 4.2; el instrumento, norma y estructura exacta se definirán con el formato, sin precargar requisitos inventados.

Cada asignación debe indicar qué persona realiza qué actividad. Compartir una actividad entre varias personas no debe duplicar su presupuesto, sus horas reconocidas o su avance.

### Ejecución y verificación

- Comparar horas específicas/previstas con las reales.
- El consultor informa ejecución y aporta resultados; el director comprueba el avance real.
- Registrar ejecución parcial, no ejecución, cancelación y justificación frente a lo planificado.
- Cumplimiento por entregable: un trabajo estimado en horas no queda automáticamente aceptado por reportar esas horas.
- Los cambios de responsable y de plan conservan trazabilidad y no borran documentos previos.
- Separar el responsable de ejecutar de quien debe aportar información o atender por parte del cliente. Un impedimento atribuible al cliente debe quedar registrado con su compromiso y acción de seguimiento; no convertirse automáticamente en incumplimiento del consultor.
- Mostrar gráficas por proyecto con base en registros reales. Evitar un único porcentaje que mezcle ejecución, aceptación, presupuesto y pago.

## 5. Documentos conectados y pendientes de recibir

| Documento mencionado | Cuándo interviene | Información/relación confirmada | Pendiente del formato |
| --- | --- | --- | --- |
| Cuadro interno del proyecto/costos | Costeo y planeación | Recurso de intervención, distribución y gastos/imprevistos. | Fórmulas, bases, autorizaciones y todas las columnas. |
| Control/gestión de actividades | Servicios sencillos y puntuales | Actividades, horas para el cliente y entregables específicos. | Aclarar las tres modalidades/documentos mencionados y sus nombres oficiales. |
| Cronograma del proyecto | Planeación y seguimiento | Actividades generales, distribución de horas y fechas. | Desglose, periodicidad y aprobación. |
| Diagnóstico y PDT | Antes de planificar acciones detalladas, según servicio | Requisito, hallazgo/comentario, acción, peso/horas, responsable, estado y avance. | Instrumento de diagnóstico, campos, ponderación y versiones. |
| Acta SOLPROSIG por visita | Ejecución de visitas | Trabajo realizado del PDT, resultados, responsables, atención del cliente, criticidad, compromisos y justificaciones. | Plantilla, campos obligatorios, plazo de carga y destinatarios. |
| Acta/formato SURA | Servicios ARL SURA según corresponda | Documentación relacionada con la ejecución. | Plantilla oficial, anexos y reglas de radicación. |
| Formato Colmena | Servicios Colmena según corresponda | Salida distinta de la de SURA. | Plantilla y condiciones particulares. |
| Informe tipo A / tipo B / AT28 | Cuando aplique | La reunión los menciona al explicar las salidas por ARL. | Nombre completo, significado, obligatoriedad, emisor y destino. No equipararlos a «Salida 1A/1B» del cotizador actual. |
| Reporte semanal | Casos con seguimiento semanal | Diligenciamiento durante la semana, cierre semanal, actividades, resultados y fotografías. | Casos exactos que sustituyen acta, corte y revisión. |
| Informe de avance | Seguimiento del proyecto | Horas, alcance, resultados, obstáculos y aportes de los consultores. | Formato, fecha de corte, quién cuenta como integrante y distribución. |
| Informe final gerencial | Entrega/cierre | Consolidación representativa del proyecto y entregas. | Plantilla Word, contenido y aprobaciones. |
| Liquidación | Cierre de proyecto o período | Recursos, consumo, adicionales y resultado económico. | Fórmulas, conciliación, soportes y autorizaciones. |

Los documentos deben consumir la misma información operativa y conservar una versión de lo emitido. Actualizar el PDT después no debe alterar silenciosamente un acta enviada.

No basta con cargar un PDF: hay que relacionarlo con proyecto, actividad/visita, autor, período, versión y revisión. La política de acceso a los archivos debe seguir esos vínculos.

### Actas, respuesta del cliente y alertas — 08:53 a 08:59

- Alerta si una visita que debía tener acta llega a su plazo sin documento. La reunión ilustra visita el día 10 y ausencia el día 12; no define una regla universal de 48 horas.
- Vincular al acta los puntos del PDT trabajados y los compromisos resultantes.
- Registrar envío, medio, destinatario, entrega y respuesta.
- Se pide aprobación/rechazo del cliente mediante enlace, evitando firma directa.
- Se propone que transcurran tres días sin respuesta y se tome como aprobado. Falta definir días hábiles/calendario, inicio del plazo, entregas fallidas, recordatorios y validación del procedimiento. La plataforma no debe registrar aprobación tácita hasta tener esas reglas acordadas y el mecanismo de entrega real.
- Una observación puede existir sin proyecto; debe poder relacionarse con empresa o actividad sin crear un proyecto ficticio.
- Riesgos, acciones preventivas e inmediatas, alertas y compromisos necesitan responsable y seguimiento. Notificar es distinto de resolver.

### Informes consolidados — 09:00 a 09:06

- La reunión pide avance bimestral cuando hay una persona y mensual cuando hay varias.
- Si intervienen varias, cada una diligencia su aporte y se consolida un solo documento.
- No finalizar mientras falten aportes obligatorios del período. Debe conservarse quién tenía que informar en ese corte, incluso si después cambia el equipo.
- El director del proyecto revisa y aprueba el informe.
- El reporte semanal admite diligenciamiento progresivo y fotos; no debe sustituirse por una carga obligatoria de acta en todos los casos.

## 6. Propuesta de organización visual

Es una propuesta de navegación derivada del flujo, no pantallas ya construidas. La sección principal de la web permanece fuera de este rediseño.

### Dentro de Línea B

| Sección | Pregunta que resuelve | Vista adecuada |
| --- | --- | --- |
| Resumen | ¿Qué necesita atención? | Bandejas por causa: sin asignar, provisional, documento vencido, revisión pendiente. Cada cifra abre los registros que la sustentan. |
| Entradas y órdenes | ¿Qué llegó y qué respaldo tiene? | Lista filtrable con detalle lateral; referencia ARL/SIGGY, contacto y observaciones visibles. |
| Proyectos | ¿Qué estamos ejecutando? | Tarjetas o lista por empresa, director, estado y período; búsqueda y filtros sin una tabla interminable. |
| Agenda y asignaciones | ¿Quién hace qué, cuándo y dónde? | Calendario ya compartido y bandeja de pendientes; acceso desde la actividad del proyecto. |
| Entregas y seguimiento | ¿Qué falta entregar, revisar o atender? | Bandejas de documentos, aportes, compromisos y riesgos; filtro por proyecto y responsable. |
| Facturación y cierres | ¿Qué se cobra, paga y liquida? | Conciliaciones por proyecto/orden, factura y período, con acceso restringido. |
| Catálogos y recursos | ¿Con qué personas, servicios y condiciones trabajamos? | Consultores activos/inactivos, servicios, tarifas por convenio y equipos. |

### Dentro de un proyecto

Ruta visible: **Línea B → Proyectos → proyecto seleccionado → sección**.

Pestañas propuestas: **Resumen · Presupuesto · Planeación/PDT · Equipo y agenda · Ejecución y documentos · Riesgos y compromisos · Informes · Facturación y liquidación · Historial**. Mostrar las disponibles por responsabilidad, evitando exponer márgenes al consultor.

Composición para lectura en Z:

```text
┌────────────────────────────────────────────────────────────────┐
│ Proyecto / empresa / origen          Estado + acción principal │
│ Director / vigencia / referencias                              │
├────────────────────────────────────────────────────────────────┤
│ Secciones del proyecto                                         │
├──────────────────────────────────────────┬─────────────────────┤
│ Trabajo de la sección seleccionada       │ Resumen contextual  │
│ Mes → actividad → responsable → entrega   │ Horas / presupuesto │
│ Desplegar detalle cuando se necesita     │ Alertas del contexto│
├──────────────────────────────────────────┴─────────────────────┤
│ Historial o siguiente paso relacionado                         │
└────────────────────────────────────────────────────────────────┘
```

Diseño sobrio: fondo neutro, tipografía y espacios consistentes, acentos diferenciados para entrada, planeación, ejecución y cierre. Reservar rojo/ámbar para situaciones que requieren atención, siempre con texto/ícono. Evitar arcoíris en calendario, bloques con todo en mayúsculas, avisos verdes permanentes, paneles simultáneos con scroll interno y métricas de ejemplo.

En móvil: identidad y acción primero, navegación de secciones compacta, contenido en una columna y resumen plegable. El usuario debe conservar el proyecto y filtro al abrir un documento y volver.

## 7. Lo que existe hoy y lo que falta

| Área | Evidencia en código | Cobertura frente a la reunión |
| --- | --- | --- |
| Catálogo técnico | `src/components/LineaTecnicaHigiene.tsx` y guardado RAG en `src/App.tsx` | Lista, creación y envío al cotizador. No es gestión de proyectos. |
| Cotización y costeo | `CotizadorTriPanel.tsx`, `geminiMultiAgentEngine.ts`, `quotationSnapshotService.ts`, `batchQuoteRecordService.ts` | Hay estructura comercial y PDF; no hay entrega formal del presupuesto operativo a un proyecto. |
| Aprobación | `CotizacionGuardadaRecord.estado`, repositorio de cotizaciones | Los estados son de cotización; no representan aprobación comercial, técnica, del director, del cliente y de la ARL por separado. |
| Agenda y ubicación | `ludicaCalendarService.ts`, `calendarBridgeService.ts`, mapa por coordenadas y migración de calendario compartido | Reutilizable para programación Web/Flutter. Falta vincular proyecto, actividad del PDT, período y orden sin reducirlo al consecutivo de cotización. |
| Asignación | Agenda con `facilitador_id`, `assigned_worker_id`, `co_workers` | Hay soporte de agenda; faltan asignaciones por actividad/entregable con tarifa, nivel, horas y aceptación técnica. |
| Portal de campo | `PortalFacilitadorExterno.tsx` | Agenda, PILA y carga de acta/foto vinculadas a cotización. Falta el espacio técnico con aportes, ejecución parcial y reporte semanal. |
| Cuenta de cobro | `cuentasCobroService.ts`, `ModuloCuentasCobroFacilitador.tsx` | Hay radicación/revisión del cobro del facilitador. No equivale a factura del cliente ni a liquidación del proyecto. |
| Auditoría SURA | Repositorio y `auditoria_sura_paquetes` | Hay soporte para evidencias y revisión del paquete actual. Falta el circuito técnico completo y la diferenciación de formatos por ARL. |
| Diagnóstico | Simulador de estándares en `LineaTecnicaHigiene.tsx` | Usa un conteo/slider. No contiene requisito, evidencia, hallazgo, acción ni PDT por cliente; no prueba cumplimiento técnico real. |
| Equipos | Control local de equipos/calibración en el módulo técnico; inventario y custodia en módulos propios | Hay piezas útiles. Necesitan identificación y relaciones comunes; registrar certificado no verifica por sí solo acreditación. |
| Usuarios | `accessControl.ts`, `AuthBoundary.tsx` y controles de acceso | Hay perfiles generales. Falta membresía por proyecto y atribuciones del director/revisor sin inventar otro rol global. |
| Proyectos/PDT/órdenes ARL | No se encontró un dominio persistente específico en servicios, tipos y migraciones revisados | Pendiente: entidades, operaciones transaccionales, permisos, vistas y relaciones. Las órdenes logísticas existentes no sustituyen órdenes ARL. |
| Informes/compromisos/cierre | No se encontró el flujo específico descrito | Pendiente: documentos versionados, aportes, aprobaciones, alertas, seguimiento y liquidación. |

### Desajustes que deben corregirse al implementar

1. **Finanzas:** existen márgenes 18/28 e IVA decidido por `ARL_SURA`/`PARTICULAR` en el motor y en partes del repositorio. No corresponden a una fórmula confirmada de esta reunión. Hace falta una política de costeo compartida y versionada; no reemplazar unos porcentajes supuestos por otros.
2. **Canal/ARL:** el tipo comercial actual distingue SURA y particular, aunque la interfaz permite nombres de varias ARL. El nuevo dominio debe separar origen comercial/ARL, aseguradora, convenio y condiciones; no guardar Colmena como si fuera SURA.
3. **Visibilidad:** `canSeeEconomics` permite a Técnica ver la economía de su línea. La reunión diferencia quien ve venta/margen de quien recibe recurso operativo. Hay que acordar y aplicar esa proyección también en servidor y exportaciones.
4. **Tiempo:** el catálogo técnico limita horas mínimas a ocho por jornada. Ese límite de servicio no puede trasladarse a las horas totales de un proyecto de varios meses.
5. **Diagnóstico:** el simulador actual no se puede presentar como diagnóstico validado ni porcentaje real de un proyecto.
6. **Evidencias:** el portal exige acta y fotografía para su cierre actual. El proceso semanal relatado necesita una ruta de reporte, con sus propias condiciones.
7. **Nombres:** «Salida 1A/1B» actual corresponde a documentos metodológico/económico; no asumir que son los informes tipo A/B mencionados en la reunión.
8. **Historial:** cancelación o retirada de una orden debe conservarse. No borrar la orden al desaparecer de la plataforma ARL ni reconstruir el historial a partir del calendario actual.
9. **Datos por defecto:** campos con perfil, entregable, norma o laboratorio precargados no deben tratarse como datos certificados del caso. Es preferible pendiente de registrar y validación explícita.
10. **Estado remoto:** una revisión local no demuestra que las migraciones estén aplicadas o que Web y Flutter estén ejecutando la misma versión de contrato.

## 8. Modelo de información propuesto

Propuesta de ingeniería; los nombres de tablas y campos definitivos dependen de los formatos y de revisar los contratos Web/Flutter. No se han generado migraciones a partir de suposiciones.

- **Entrada:** origen, documento/referencia, responsable receptor, fecha, empresa, contacto, alcance y estado de revisión; vínculo con cotización aprobada o con orden ARL.
- **Orden de servicio:** ARL/convenio, referencia externa y SIGGY, observaciones/contacto, vigencia, horas, nivel autorizado, condiciones de facturación y estado, incluido provisional/cancelado/no ejecutable con motivo.
- **Proyecto:** identidad, empresa, director, vigencia, alcance, órdenes asociadas, fuente aprobada del recurso y versión vigente de planeación.
- **Presupuesto y períodos:** recurso aprobado, distribución mensual, conceptos de costos, imprevistos cuando apliquen, compromisos, movimientos y adicionales autorizados.
- **Actividad y acción del PDT:** relación jerárquica entre actividad general, requisito/hallazgo y acción; responsable, fechas, tipo de horas, entregables y avance reportado/revisado.
- **Asignación:** persona, actividad, período, horas, tarifa pactada, tope aplicable y fuente de autorización; cambios de responsable con vigencia y motivo.
- **Ejecución:** fecha, horas reales por persona, resultados, estado, justificación, agenda y orden/actividad relacionadas. Una ejecución parcial no se convierte en total por adjuntar un archivo.
- **Documento y versión:** tipo, plantilla/versión, proyecto/visita/período, campos estructurados, adjuntos, autor, revisión y copia emitida.
- **Aporte al informe:** persona y período esperado, contenido, obstáculos, estado y revisión; sirve para consolidación sin pérdida de autoría.
- **Compromiso/riesgo/observación:** alcance con o sin proyecto, responsable, criticidad, acción, vencimiento, atención y cierre.
- **Envío/respuesta:** documento exacto enviado, destinatario, canal, fechas, entrega, respuesta y evidencia; ningún correo supuesto como enviado.
- **Factura/pago/liquidación:** registros separados de venta al cliente y pago al consultor, con referencias, importes, estados y soportes conciliables.
- **Historial:** actor, fecha, operación, objeto, motivo y versión; preservar cambios, desasignaciones, cancelaciones y correcciones.

Relaciones indispensables: proyecto → varias órdenes; orden → varios períodos/ejecuciones; proyecto → actividades → acciones/entregables; actividad → varias asignaciones cuando corresponda; visita/ejecución → documentos y compromisos. **Queda por confirmar si una orden puede repartirse entre varios proyectos**; no debe asumirse y duplicar su cupo.

## 9. Reglas de conexión y control

1. El identificador del proyecto no reemplaza el de la cotización, orden, actividad o evento. Guardar relaciones, no enlaces por texto libre o nombre de empresa.
2. La transferencia de una cotización aprobada debe ser repetible sin duplicar proyectos/recursos; conservar la versión comercial de origen.
3. La asignación, actualización de agenda y saldo afectado deben confirmarse juntos o indicar un pendiente recuperable. Una notificación visible no demuestra recepción en otro dispositivo.
4. Web y Flutter consumen la misma fuente y coordenadas. Hace falta ampliar el contrato compartido antes de anunciar que el nuevo proyecto llega a la app.
5. No sobrescribir valor autorizado/nivel por cambiar consultor. Separar cambios de agenda, planeación, precio y aceptación técnica.
6. Provisionales identificadas; no presentarlas como orden emitida. Conciliación explícita al llegar la orden definitiva.
7. Cancelaciones y órdenes retiradas conservan horas previas, motivos, documentos e indicadores; la ejecución posterior se bloquea según la regla acordada.
8. Alertas basadas en plazos y estados reales: acta faltante, aporte pendiente, compromiso vencido, provisional sin formalizar, tope/presupuesto en riesgo. Aún falta definir destinatarios, escalamiento y plazos.
9. Director del proyecto y responsable de actividad son atribuciones del proyecto. Deben verificarse en servidor y archivos, además de ocultar botones.
10. El consultor ve su trabajo y datos necesarios. El cliente recibe la salida autorizada; la propuesta comercial completa no se entrega por arrastre del proyecto.
11. Los indicadores distinguen canceladas, ejecutadas, revisadas, facturadas y pagadas. Sus denominadores y fechas de corte se documentan antes de automatizar porcentajes.
12. La consulta a plataformas ARL mediante IA queda como posibilidad por evaluar. No existe autorización ni integración demostrada para extraer, modificar o dar por sincronizadas sus órdenes.

## 10. Orden de implementación y condiciones de aceptación

### Etapa 1 — Entrada, costos y proyecto

Recibir los formatos de costos/órdenes, definir reglas ambiguas y crear entradas, órdenes, proyecto y presupuesto con historial. Aceptación: crear un proyecto real desde cotización aprobada o desde orden; asociar varias órdenes y distribuir una orden en varios meses sin duplicar recurso; mostrar al coordinador únicamente la información acordada.

### Etapa 2 — Planeación y asignaciones

Diagnóstico/PDT, desglose por mes, entregables y asignaciones. Aceptación: cada responsable recibe exactamente sus actividades y lugar; reasignar conserva el historial; la tarifa de la orden no cambia al cambiar consultor; controles de tope y presupuesto usan las reglas aprobadas.

### Etapa 3 — Ejecución y control documental

Visitas, actas, reporte semanal, horas parciales, evidencias, compromisos/riesgos y revisión del director. Aceptación: no se reconoce un entregable pendiente por reportar tiempo; la alerta de documento faltante usa el plazo definido; el caso semanal no exige un acta que no le corresponde.

### Etapa 4 — Informes y comunicación

Formatos por ARL, aportes individuales y consolidación, informe final y respuesta del cliente. Aceptación: no finalizar un informe con aportes obligatorios pendientes; revisión trazable del director; envío real verificable y respuesta vinculada a la versión exacta del documento.

### Etapa 5 — Facturación, liquidación y balance

Conciliar órdenes, ejecución revisada, facturas, pagos, adicionales y cierres. Aceptación: explicar el saldo de cada proyecto con registros fuente; no pagar dos veces una entrega compartida; las canceladas permanecen en los indicadores; el cierre conserva sus documentos y autorizaciones.

Las comprobaciones deben utilizar casos proporcionados/validados por el negocio y datos de prueba aislados. Ninguna demostración se guarda en los registros operativos.

## 11. Qué pedir junto con los formatos

Primero: cuadro de costos con un cálculo ya resuelto, una orden SURA y una Colmena, y una planeación/PDT real. Después: control de actividades, actas, reporte semanal, informes de avance/final, tipos A/B/AT28 y liquidación. Identificar versión y caso de uso de cada formato; retirar datos personales que no hagan falta para definir la estructura.

Decisiones a resolver con esos documentos:

- Fórmula completa de comercial → recurso operativo; bases de cada porcentaje, impuestos, costos fijos e imprevistos y quién los autoriza.
- Significado/unidad de «31», niveles, máximos y excepciones por ARL/convenio.
- Cuándo es puntual/proyecto, quién puede convertirlo y si una orden puede cubrir varios proyectos.
- Reglas de provisionales, ejecución parcial, horas documentales, reconocimiento y pago por entregable.
- Quién dirige/revisa cada proyecto y qué información económica necesita cada función.
- Plazos de actas/reportes, regla semanal, aportantes del informe y cortes mensual/bimestral.
- Regla de transición de órdenes retiradas/canceladas cuando ya hubo ejecución, factura o pago, y tratamiento de los saldos asociados.
- Procedimiento de aprobación del cliente, cómputo de los tres días y tratamiento de no entrega/rechazo.
- Campos y significado exacto de cada formato, especialmente tipos A/B/AT28.
- Estados de factura, condiciones de liquidación/cierre y método de distribución de gastos compartidos.

## 12. Comprobación de esta revisión

Se leyó la transcripción completa, se revisaron tipos, servicios, componentes, permisos y migraciones locales relacionados. `npm.cmd run check:types` terminó correctamente para frontend y funciones. Esto comprueba tipado del estado local; no certifica cálculos comerciales, datos de producción, integración con plataformas ARL ni el comportamiento de Flutter.

Se conservaron los cambios locales previos. Esta entrega agrega la especificación y una matriz de trazabilidad; no altera procesos ni formatos en producción.
