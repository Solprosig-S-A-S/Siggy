# Trazabilidad de la reunión de línea técnica

Fuente: transcripción recibida el 10 de noviembre de 2026. Cada fila conserva una necesidad o distinción del relato. Estado actualizado después de la implementación local. «Implementado en código» no significa desplegado ni validado con el entorno o los formatos reales; «Parcial» indica el límite concreto que todavía falta resolver.

Implementación, uso y límites actuales: [Implementación de la línea técnica](technical-line-implementation.md).

Diseño funcional, evidencias de código y decisiones pendientes: [Proceso de la línea técnica](technical-line-process.md).

| ID | Hora del relato | Necesidad | Situación local / trabajo pendiente |
| --- | --- | --- | --- |
| T01 | 08:09–08:53 | Aprobación comercial que llega al responsable operativo. | Implementado en código: recepción de aprobadas y aviso al área técnica; referencia vinculada al expediente. Activación remota pendiente. |
| T02 | 08:09–08:53 | Fórmula comercial completa y separación del recurso operativo. | Parcial: economía comercial restringida y recurso operativo explícito. Fórmula comercial de la reunión pendiente de confirmar. |
| T03 | 08:09–08:53 | Imprevisto según tipo de proyecto y control de su consumo. | Parcial: reserva mensual explícita y balance operativo. Porcentaje, base y procedimiento de consumo pendientes. |
| T04 | 08:53 | Conversión de recurso a horas con diferentes valores y topes. | Parcial: horas, tarifa de asignación y tope separados con validación. Sin conversión automática mediante fórmulas no confirmadas. |
| T05 | 08:53 | Horas administrativas visibles aunque no se cobren. | Implementado en código: horas operativas, administrativas y documentales, facturables o no. |
| T06 | 08:53 | Presupuesto y actividades distribuidos por mes/año. | Implementado en código: presupuesto y actividades por mes dentro de la vigencia del expediente. |
| T07 | 08:53 | Actividad con título, descripción, consultor, horas y entregables. | Implementado en código: actividad/PDT, entregables, horas, asignaciones por consultor y plazos. |
| T08 | 08:53 | Transmisión de la asignación al operario. | Implementado en código: asignación en agenda compartida, portal y aviso privado. Pendiente comprobar sincronización remota/dispositivo. |
| T09 | 08:53 | Desasignar, cambiar y replanificar sin perder seguimiento. | Implementado en código: cancelación con motivo, reasignación controlada, revisiones, historial y conciliación de cambios seleccionados; conserva ejecución aceptada. |
| T10 | 08:53 | Comparar horas previstas, reales y resultados entregados. | Implementado en código: horas planificadas, reales y reconocidas distintas; resultado y revisión del director. |
| T11 | 08:53 | Remanentes, actividades adicionales, cobro adicional y cierre por año. | Parcial: recursos adicionales, gastos, pagos, saldos y cierre con pendientes. Liquidación anual y reglas de remanentes por confirmar. |
| T12 | 08:53 | Entrada por cotización o por orden ARL. | Implementado en código: entrada por cotización aprobada, ARL o provisional. |
| T13 | 08:53 | Una o varias órdenes asociadas a un proyecto. | Implementado en código: varias órdenes por proyecto, con referencias, horas y topes propios. |
| T14 | 08:53 | Orden que abarca varios meses. | Implementado en código: una orden puede respaldar actividades de varios meses dentro de su vigencia. |
| T15 | 08:53 | Proyecto independiente y órdenes posteriores del mismo servicio. | Implementado en código: proyecto independiente o servicio puntual y adición posterior de órdenes. Clasificación explícita del usuario. |
| T16 | 08:53 | Distinguir seguimiento comercial y del cliente/ARL. | Parcial: origen, director, contacto y recursos separados por permisos. Procedimientos comerciales y del cliente requieren validación con formatos. |
| T17 | 08:53 | Gastos/fijos y recurso mensual de intervención visibles en cálculo. | Parcial: recurso, reserva, fijos y costo comprometido mensuales. Fórmulas de costeo comercial pendientes. |
| T18 | 08:53 | Control de actividades para servicios sencillos al cliente. | Parcial: servicio puntual con actividades, asignaciones y documentación. Formato específico pendiente. |
| T19 | 08:53 | Diagnóstico que origina el PDT y desglosa actividades generales. | Parcial: PDT real con actividad general y desglose. Diagnóstico registrado manualmente; instrumento oficial pendiente, simulador identificado como tal. |
| T20 | 08:53 | Requisito, hallazgo/comentario y acción. | Parcial: requisito, hallazgo y acción editables en PDT. Instrumento y significado de numerales pendientes. |
| T21 | 08:53 | Peso/horas reconocibles condicionados a entregar un resultado. | Parcial: horas reales/reconocidas y aceptación distintas. Equivalencias o ponderaciones automáticas pendientes de regla validada. |
| T22 | 08:53 | Varias personas con responsabilidad identificable en una actividad. | Implementado en código: varias asignaciones por actividad con horas y costo propios; control del total sin duplicación. |
| T23 | 08:53 | Estado/avance reportado y verificación del director. | Implementado en código: porcentaje reportado y porcentaje verificado por director; no se deducen de horas de reloj. |
| T24 | 08:53 | Gráficas por proyecto. | Implementado en código: comparación visual de horas y avance verificado sobre registros del expediente. Indicadores oficiales por validar. |
| T25 | 08:53 | Acta por visita y alerta de acta no cargada. | Parcial: documento esperado por visita, plazo, carga y alerta aun sin archivo creado. Formato de acta pendiente. |
| T26 | 08:53 | Justificación de lo no ejecutado como estaba planeado. | Implementado en código: justificación de diferencias de fecha/horas y motivos de cancelación/reprogramación. |
| T27 | 08:53 | Acta con PDT trabajado, criticidad, responsables, atención y compromisos. | Parcial: vínculos PDT/visita/ejecución, resultados, compromisos y riesgos con responsables. Campos exactos y formato oficial pendientes. |
| T28 | 08:53 | Aprobación/rechazo del cliente por enlace y propuesta de tres días. | Parcial: enlace privado por versión, caducidad, revocación y primera respuesta conservada. Aceptación tácita a tres días y autenticidad por validar. |
| T29 | 08:56–08:57 | Relacionar documentación y registrar medio/envío. | Implementado en código: archivos versionados, nota de entrega manual o envío confirmado por proveedor configurado. Sin correo real comprobado. |
| T30 | 08:57–08:59 | Compromisos, alertas, acciones preventivas/inmediatas y riesgos. | Implementado en código: compromisos, riesgos, observaciones, responsables, acciones, vencimientos y avisos de prioridad. |
| T31 | 08:59 | Observación importante incluso sin proyecto. | Implementado en código: observaciones independientes con empresa opcional, sin proyecto ficticio y con avisos prioritarios. |
| T32 | 09:00–09:05 | Informe bimestral con una persona, mensual con varias. | Parcial: cortes mensuales/bimestrales editables y selección de equipo real. Calendario y procedimiento definitivo por confirmar. |
| T33 | 09:00–09:05 | Resumen de horas, alcance, resultados y obstáculos. | Implementado en código: alcance, resultados, obstáculos y horas del corte; copia de métricas al aprobar. |
| T34 | 09:01–09:05 | Aportes de todos antes de finalizar un único informe. | Implementado en código: aportes individuales, autoría y bloqueo de aprobación mientras falte cualquiera de los seleccionados. |
| T35 | 09:05 | Director revisa/aprueba, con autoría de quien realiza. | Implementado en código: director asignado, revisión, autoría e historial; coordinación no puede atribuirse unilateralmente una dirección existente. |
| T36 | 09:05 | Informe final gerencial en formato Word. | Parcial: consolidación e informe final como contenido/archivo vinculado. Plantilla gerencial Word pendiente; HTML imprimible solo de trabajo. |
| T37 | 09:05–09:06 | Reporte semanal progresivo, actividades y fotos; casos sin acta. | Parcial: reporte semanal con fotos/archivos y tipo documental esperado por visita. Regla de cuándo sustituye acta pendiente. |
| T38 | 09:07–09:08 | Liquidación de recurso, consumo, adicionales, saldo y ganancias/pérdidas. | Parcial: recurso, compromiso, gasto, pago, adicional y saldo operativo. Utilidad/pérdida y liquidación comercial definitiva pendientes. |
| T39 | 09:08 | Balance entre meses y seguimiento periódico. | Parcial: presupuesto y seguimiento por mes. Traslado de saldos y conciliación entre períodos sin automatizar hasta validar el método. |
| T40 | 09:09 | Evaluar revisión de plataformas ARL con IA. | Pendiente: no hay acceso ni integración oficial a plataformas ARL. No se simula consulta o radicación. |
| T41 | 09:10 | Mucha información: filtros y alternativas a tablas grandes. | Implementado en código: áreas separadas, navegación lateral, tarjetas, bandeja plegable, búsqueda en servidor, filtros y páginas sin corte fijo de 500. Revisión visual interactiva pendiente. |
| T42 | 09:15 | Activar/desactivar consultores. | Implementado en código: activación, nivel y tarifa con motivo y auditoría; referencias históricas conservadas. Acceso real pendiente de activación remota. |
| T43 | 09:16–09:20 | Separar nivel, precio, tope y persona asignada. | Implementado en código: nivel del consultor, valor de orden, tope y pago de asignación separados. |
| T44 | 09:17–09:20 | No alterar valor de orden intermedia por asignar consultor avanzado. | Implementado en código: cambiar de consultor no altera valor autorizado de orden; tarifa limitada por su tope explícito. |
| T45 | 09:20–09:21 | Valor facturado, número y estado de factura. | Implementado en código: factura al cliente/ARL con referencia, valor y estado; separada del pago al consultor y oculta a Técnica. |
| T46 | 09:22–09:23 | Cálculo de tiempos y contacto/observaciones de orden visibles al asignar. | Implementado en código: horario, horas disponibles y referencia/detalle de orden relacionados con asignaciones y agenda. |
| T47 | 09:23–09:26 | Horas/órdenes provisionales, alerta y distinción de asignada/sin asignar. | Implementado en código: orden provisional, horas opcionales, alertas y actividades/asignaciones pendientes; no se presenta lo provisional como autorización definitiva. |
| T48 | 09:27 | Ver lo cargado y lo pendiente de revisar; referencias SIGGY y ARL. | Implementado en código: documentos presentados, devueltos y aceptados; pendientes, historial y referencias de cotización/orden del expediente. |
| T49 | 09:27–09:28 | Varias ARL e informes por tipo, diferenciando promoción/cotización. | Parcial: ARL explícita por orden y tipos documentales diferenciados. Variaciones concretas de sus informes pendientes de plantillas. |
| T50 | 09:28–09:30 | Canceladas conservadas, no ejecutables e indicadores de cancelación. | Implementado en código: canceladas/retiradas conservadas, no ejecutables, con motivos y seguimiento; horas aceptadas no desaparecen. |
| T51 | 09:30 | Informes de cumplimiento y exportación. | Parcial: exportaciones JSON, CSV de cumplimiento y HTML imprimible por informe. Formatos e indicadores oficiales pendientes. |
| T52 | 09:30–09:34 | Variaciones SURA/Colmena, tarifas particulares y reglas por servicio. | Parcial: ARL, nivel, valores y topes explícitos por orden. Tarifarios particulares, unidad «31» y reglas por servicio pendientes. |
| T53 | 09:35–09:40 | Crear orden o proyecto y conectar de inmediato con planificación/asignación. | Implementado en código: creación/recepción abre el expediente y su navegación hacia presupuesto, PDT, equipo y agenda compartida. |
| T54 | 09:41–09:42 | Traer entregables, impuestos, inicio, vencimiento y duración. | Parcial: referencia técnica real con entregables explícitos, horas y ubicación; vigencia operativa editable. No copia impuestos privados ni inventa fechas faltantes. |
| T55 | 09:42–09:44 | PDT, actas, seguimiento y formatos SURA/Colmena/tipos A/B/AT28. | Parcial: PDT, visitas, documentos y seguimiento relacionados. Plantillas SURA/Colmena/tipos A/B/AT28 pendientes; no se confunden con PDF comerciales 1A/1B. |

La cobertura debe revisarse con los formatos y un caso completo del negocio antes de marcar un requisito como terminado. Los controles ya presentes en servidor, las migraciones locales y los contratos de Flutter requieren comprobación conjunta antes de desplegar cualquier extensión.
