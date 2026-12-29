# Datos del proyecto y formatos oficiales

## Módulos personalizados

Cada módulo auxiliar se guarda en `projectData.modules` del expediente, con identidad, versión, acceso, título, descripción, columnas y filas. Se usa el comando `project_data` con campo `modules`, identificador, `expectedVersion` y el módulo actualizado. La creación parte de versión 0 y guarda la 1. La eliminación envía un valor nulo. La comparación de conflictos se hace por identificador de módulo y sigue vigente la revisión del expediente. La función `technical-workflow` debe incorporar las reglas compartidas antes de activar la web. El cambio usa el JSON del proyecto y el gateway de Gemini existente.

Coordinación técnica puede modificar los módulos internos. Los módulos restringidos solo se entregan y admiten cambios de Dirección y Operaciones. La proyección del facilitador excluye ambos. Las expresiones admiten únicamente operaciones numéricas, comparaciones y funciones de la lista permitida en `technicalModules.ts`. Los valores calculados se derivan en cada lectura y se validan en el servidor. Las celdas de entrada se identifican por columna. Los módulos no forman parte de la liquidación ni de los formatos oficiales.

Los límites son 60 módulos por proyecto, 32 columnas y 500 filas por módulo, 500 caracteres por fórmula y 2000 por celda. Rige además el límite total del expediente. Los borradores se separan por cuenta, perfil, proyecto y módulo en la pestaña. El orden y las dimensiones usan la misma distribución local de los cuadros actuales.

Las operaciones persistentes se guardan en `rows[].formulas` por identificador de columna numérica o de moneda. Cada operación almacena una expresión con referencias indexadas y hasta 64 referencias a identificadores de fila y columna. Si se vincula otro módulo se incluye su identificador. La notación de pantalla se genera a partir de las posiciones actuales. La misma celda no puede contener simultáneamente un valor escrito y una fórmula. Las referencias se evalúan con el mismo intérprete restringido de las columnas. El servidor valida todas las operaciones del proyecto en cada cambio y bloquea dependencias circulares, rotas o con distinto nivel de acceso. No se guarda la instrucción de IA en la operación. El simulador usa el intérprete y sugerencias locales.

## Historial diario de módulos

La acción `module_history` de `technical-workflow` usa la migración `20261218000001_technical_module_history.sql`. Para activar el historial conectado se aplica primero esa migración, después la función y finalmente la web. La consulta proyecta las versiones anteriores de `technical_workflow_audit` del día actual en `America/Bogota`. No persiste un segundo historial en el servidor ni altera la auditoría. La RPC se reserva a `service_role`. La función toma la identidad de la sesión y la RPC exige cuenta activa, perfil interno autorizado, proyecto y autor del cambio. Solo se entrega el módulo solicitado después de verificar de nuevo el acceso y la fecha. El listado contiene metadatos.

El navegador usa IndexedDB con separación por entorno, cuenta, perfil y proyecto. Al cambiar de fecha se purgan las copias locales y los metadatos anteriores. Si la pestaña estaba cerrada o suspendida, se limpian al volver a abrir o activar la aplicación. Las consultas vuelven a validar el día al recuperar. El guardado de un módulo existente, el descarte de borradores y la eliminación de una nota con texto requieren confirmar la copia temporal. No se pretende capturar cada tecla. Se documenta el uso en la guía operativa.

La reposición compara identificadores de módulo, columna y fila. Conserva los valores actuales, respeta tipos y acceso, valida dependencias y guarda con el control normal de versiones. Las copias recuperadas reciben identificadores nuevos. Una copia con vínculos rotos debe corregirse antes de guardar.

## Formatos oficiales

Los seis formatos definen los datos y la operación del proyecto. Los archivos exportados se obtienen de esos registros. La implementación anterior trataba una parte como documentos y simuladores independientes; ese enfoque se corrigió.

| Base oficial | Datos y operación dentro del proyecto |
| --- | --- |
| GPS-FOR-009 | Control financiero del contrato, parámetros de cálculo guardados, distribución mensual, características de la oferta y control de consultores. |
| GPS-FOR-003 | Información previa de auditorías y accidentalidad, requisitos, hallazgos, acciones, horas, entregables y cronograma. La información previa se guarda directamente en el proyecto. |
| GPS-FOR-011 | Actividades por proceso, descripción, acción, procesos participantes, fecha programada, horas y recomendaciones; vinculadas a asignaciones y ejecución. |
| GPS-FOR-001 | Servicio o reunión: modalidad, lugar, fecha, duración, responsable, asistentes, actividades del PDT, temas tratados, compromisos del cliente/SOLPROSIG, horas documentales, documentación a entregar y riesgos. |
| GPS-FOR-004 | Seguimiento semanal: semana, período, objetivo, responsable, actividades, horas presenciales/virtuales, resultados, compromisos, evidencias, atrasos y puntos de preocupación. |
| GPS-FOR-005 | Corte de avance: alcance, seguimiento, avance esperado, resultados, pendientes, atrasos, problemas, riesgos, gestión, recomendaciones, conclusiones y aportes. |

Se retiraron la pestaña independiente de formatos, el simulador exterior al proyecto y los controles que cargaban datos/horas de ejemplo como si fueran el plan del cliente. Los datos de control financiero tienen un único editor en el proyecto. La Oferta y la Información Previa ya no crean documentos paralelos al guardarse. Los registros anteriores se conservan y se leen mediante los lectores de compatibilidad.

Los registros de servicios y reportes usan campos y tablas con validación, no textos con instrucciones de plantilla. Las exportaciones HTML/XLSX/DOCX y la revisión externa utilizan esos datos. Los archivos privados generados se conservan como versiones del registro.

El contrato de cuentas de cobro mantiene las horas reconocidas y la tarifa pactada de la asignación, con prevención de cobros duplicados.

## Comprobación local

- `npm run check:types`: aplicación y funciones.
- `npm run test:technical`: motor, permisos, versiones, recuperación y exportaciones. Incluye pruebas de datos canónicos del proyecto sin creación de documentos paralelos, conflictos de edición y campos/tablas de servicios, seguimiento semanal e informes.
- `npm run test:billing`: horas reconocidas, tarifa pactada, identidad y errores de guardado.
- `vite build --configLoader runner`: compilación de producción.

La comprobación visual fue excluida por el usuario.

## Tutorial y preparación de pruebas del 20 de noviembre

Mi cuenta contiene el apartado Tutorial con acceso al manual integrado. Dispone de 25 capítulos, 142 pasos, búsqueda por texto, filtro por perfil, índice y navegación al módulo autorizado. Incluye ingreso, mapa de procesos, catálogo lúdico, cotizador, lotes, agenda, recorrido técnico completo, portal de campo, PILA, cobros, logística, usuarios, conocimiento y un recorrido de prueba integral. Siete capturas de referencia de la web ilustran los capítulos relacionados, con texto alternativo, pie explicativo y ampliación. La portada destaca el funcionamiento conjunto con la app Flutter de calendario y un capítulo propio explica entorno, acceso, planificación, visitas, ejecución, soportes, revisión, cobro y recuperación entre dispositivos.

La comprobación local se amplió a propuestas, calendario, conexión de calendario, imágenes y cuentas de cobro. La base de datos aislada ejecutó las nueve migraciones técnicas y los contratos de pagos. El tutorial se renderizó para los cinco perfiles y el escaneo del código fuente terminó sin hallazgos de credenciales. La compilación mantiene avisos de tamaño de algunos paquetes e importaciones compartidas.

Las pruebas locales pueden comenzar con los controles automatizados y el modo de trabajo del navegador. Para pruebas compartidas debe prepararse el entorno privado, desplegar migraciones y funciones, publicar el frontend y comprobar las cuentas de cada perfil. Las pruebas de invitación, recuperación y revisión por correo requieren el dominio HTTPS, sus redirecciones de Auth y el proveedor configurado. La validación Web y campo debe comprobar agenda, PILA, archivos privados, ejecuciones, revisión del director y radicación de cuentas con las cuentas preparadas para pruebas.

## Servidor y comprobación remota

Los datos operativos residen en el expediente JSON. La recepción comercial, la planeación agrupada y las revisiones de informes, del 011 y de actas utilizan las funciones technical-workflow y technical-client-review. Ambas figuran activas en el servidor. La migración 20261119000001_technical_review_deadlines.sql incorpora los plazos y avisos y figura en el historial remoto. La matriz de la reunión detalla las reglas por proceso.

`npm run check:deployment` pasa con la configuración privada actual. La [verificación del 26 de noviembre de 2026](verification-2026-11-26.md) confirma 43 migraciones remotas de 44 locales y 12 funciones activas en su versión anterior. Falta la migración de seguridad 20261125000001 y el despliegue de funciones posterior a ella. También faltan el flujo autorizado de bodega/custodia de campo, el frontend revisado, la configuración final de Auth y correo, y las pruebas compartidas con los demás perfiles y Flutter. La presencia de migraciones y funciones no acredita todavía el recorrido de guardado con una sesión real. El modo explícito «Trabajar en este navegador» permite conservar y probar los datos localmente.

## Planificación de proyectos independientes

Un proyecto fijo de origen provisional sin cotización ni órdenes permite crear actividades y asignaciones desde el proyecto. Al incorporar órdenes se conservan las actividades independientes previas y las nuevas se vinculan a una orden. Los servicios puntuales y las órdenes de ARL conservan su flujo. La cotización aceptada mantiene su propio vínculo.

El saldo previsto del 009 descuenta la reserva, gastos fijos y honorarios comprometidos del recurso autorizado. Si faltan tarifas, las reglas de proyección esperan. El porcentaje usa el recurso autorizado como base. Las reglas existentes de caja siguen usando ingresos y salidas pagadas. Revisa el indicador al recuperar automatizaciones antiguas.

Las ediciones de datos de un módulo con autoguardado activo se sincronizan tras 900 ms sin cambios si hay conexión y no hay conflictos. La pestaña avisa antes de salir con cambios pendientes. Los diseños y borradores recuperados requieren guardado explícito.
