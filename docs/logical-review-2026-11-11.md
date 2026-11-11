# Revisión lógica · 11 de noviembre de 2026

Alcance: dominio técnico, persistencia de cobros, reglas SQL y formularios de visita de la app Flutter vecina. Se usaron datos aislados; no se migró Supabase ni se modificaron cuentas o registros operativos remotos.

| Fallo encontrado | Corrección y comprobación |
| --- | --- |
| Cancelar una actividad general cancelaba sus hijos en el expediente pero dejaba sus visitas activas en la agenda. Cambiar los datos del proyecto tampoco actualizaba sus datos en las visitas. | La transacción incluye las asignaciones de los hijos y las correcciones de metadatos. Informar ejecución sigue sin reescribir el horario. Se prueban los tres casos con el mismo selector de cambios utilizado por la función del servidor. |
| Eliminar una cuenta presentada liberaba sus actividades para otro cobro. | Solo se eliminan borradores propios o administrados. Las cuentas presentadas conservan su historial. La regresión SQL falló antes de la corrección y ahora bloquea la eliminación. |
| Una cuenta pagada podía volver a otro estado o cambiar sus importes desde Operaciones. | Se conservan estado, identidad, período, actividades y valores pagados. El pago requiere aprobación previa. La interfaz no ofrece revisar de nuevo una cuenta pagada. |
| Un cobro antiguo sin UUID de ejecución o con la identidad Auth anterior no bloqueaba las ejecuciones actuales; otro período también podía volver a ofrecer el mismo trabajo. | La exclusión consulta el historial completo de esa persona y ambas identidades. Un ítem antiguo sin ejecución identificada reserva la visita completa para revisión manual; no se inventa su reparto entre ejecuciones. La comprobación incluye cuentas antiguas de otro período. |
| Cancelar una actividad liberaba las horas ya aceptadas de su orden; ocurría también con hijos del PDT. | Se libera la parte no realizada y se conserva el trabajo aceptado dentro del tope del padre y de la orden. La reproducción falló antes del cambio al aceptar una planeación excesiva. Ahora se rechaza. |
| Aceptar trabajo con tarifa pendiente impedía registrar después el pago acordado. Si se cancelaba, esa tarifa podía desaparecer de las alertas y del bloqueo de cierre. | Se permite definir la tarifa inicialmente ausente; después queda protegida para trabajo aceptado. Las cancelaciones con trabajo reconocido conservan la alerta. Flutter ofrece registrar el acuerdo sin reactivar ni cambiar la visita cancelada. |
| Una revisión documental podía enlazarse a un documento aprobado de otro tipo, actividad o asignación. | La cadena conserva tipo, actividad, asignación y autor autorizado. Una revisión existente conserva su referencia anterior. Se comprueba también que una revisión válida siga funcionando. |
| Elegir al mismo consultor borraba su tarifa; el editor usaba la zona del dispositivo y ofrecía fechas que el servidor rechazaba por mes o vigencia. | La misma selección conserva el valor. El editor convierte expresamente entre horario de Colombia e instantes UTC y acota fechas por hoy, inicio/fin del proyecto y mes de la actividad. Hay pruebas de interacción del formulario y de cruce de medianoche. |
| Una actualización iniciada antes de guardar podía sustituir en pantalla la revisión recién confirmada. | Guardar invalida las consultas anteriores en curso. El servidor sigue exigiendo la revisión esperada. |
| Los historiales antiguos podían no aparecer en la consulta personal; un reenvío podía usar el UUID equivocado. Un fallo de caché después de confirmar en el servidor también podía anunciar un fallo de radicación. | Las consultas contemplan las referencias antiguas verificadas. El reenvío resuelve ficha y cuenta reales y devuelve los campos canónicos confirmados por el servidor. Un fallo local posterior no invalida un envío confirmado; un borrador sin conexión sí debe persistir antes de anunciar éxito. |

## Verificaciones

- `npm.cmd run test:technical`: reglas del dominio, incluidos topes con cancelación, tarifas pendientes y cadenas documentales.
- `npm.cmd run test:billing`: rechazo del servidor, respuesta canónica, almacenamiento local lleno, borrador sin conexión y cambio de sesión mientras se guarda. Las respuestas del SDK están aisladas; no se realiza una radicación real.
- `node scripts/check-technical-db.cjs`: ocho migraciones contra PostgreSQL embebido y comprobaciones de operaciones permitidas y rechazadas, historial de cobros, PILA, custodia y políticas privadas. No reproduce todo el entorno de Supabase.
- Flutter: `flutter test --no-pub test/technical_assignment_logic_test.dart test/facilitator_calendar_contract_test.dart test/cuentas_cobro_test.dart`: 21 casos, incluidos dos de interacción del formulario.

También se revisan los tipos TypeScript y el analizador de Dart. Compilar es una comprobación adicional; no demuestra estas reglas de negocio.

## Límites

Falta activar y comprobar el historial completo de migraciones, funciones, permisos y Storage en el entorno remoto con usuarios autorizados. Los formatos oficiales y las fórmulas de negocio sin confirmar siguen pendientes. Las pruebas de interacción de Flutter no sustituyen revisar visualmente el sitio en el navegador ni verificar sincronización con un dispositivo real.
