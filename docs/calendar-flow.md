# Agenda y propuestas

La agenda se abre dentro de Línea A · Lúdica (`/?modulo=ludica`). La vista principal es mensual; el panel derecho muestra el día seleccionado o las solicitudes pendientes. La vista semanal queda disponible en el selector.

El flujo comparte los mismos registros:

1. El banco de experiencias entrega al cotizador la experiencia seleccionada, su duración y su metodología. Se limpian las respuestas de la propuesta anterior.
2. Las ediciones estructuradas se conservan en el historial local. Un borrador pendiente de sincronización tiene prioridad sobre una copia antigua de Supabase.
3. «Guardar en Bandeja Por Agendar» guarda la versión actual de la propuesta y entrega su título, metodología, duración y facilitador a la solicitud. Abre la agenda con esa solicitud seleccionada.
4. «Elegir fecha y hora» precarga la solicitud. La actividad conserva el consecutivo original.
5. Al guardar, la actividad sale de la bandeja. Con Supabase, `schedule_ludica_activity` realiza ambas escrituras en una transacción. Si falla, la solicitud permanece pendiente.
6. «Ver propuesta» abre el borrador asociado. En el cotizador, «Ver actividad en la agenda» vuelve al día programado. El portal del facilitador recibe las actividades asignadas desde la misma agenda.
7. Los lotes crean borradores reales en el historial; ya no se limitan a mostrar una notificación. Cada ejecución usa consecutivos nuevos.

Sin conexión configurada, la persistencia es de este navegador. Los mensajes distinguen este estado de una escritura en Supabase; no se anuncia sincronización en vivo.

## Cambios remotos necesarios

Para una base existente, aplicar las migraciones en su orden habitual:

- `20261029000001_remove_demo_data_and_native_calendar.sql`: limpieza identificada de ejemplos, coordenadas opcionales, auditoría y control de disponibilidad.
- `20261029000002_connect_quote_scheduling_requests.sql`: solicitudes compartidas y transferencia transaccional al calendario. Requiere una sesión autenticada con permisos de gestión para escribir.

Desplegar también la versión actual de `ingest-rag-dinamica` para mantener los identificadores de experiencias y utilizar las columnas reales del catálogo técnico. El código local no ejecuta ni despliega automáticamente estos cambios remotos.

## Comprobación

`npm run test:calendar` comprueba limpieza, conservación de borradores, flujo de solicitudes, fallos de transferencia, Bogotá, asignaciones, distribución de actividades y formulario. Las llamadas de Supabase están simuladas en la prueba; no escribe datos en producción.

`npm run test:proposal` comprueba la propuesta estructurada, las instrucciones de generación, la edición y el PDF.

`npm run build` comprueba TypeScript y produce la versión de distribución.
