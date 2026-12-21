# Campo, autorizaciones y cuenta de cobro

## Configuración

Después de verificar las migraciones previas, aplica en orden `20261221000002_field_visits.sql`, `20261221000003_transport_approval.sql` y `20261221000005_field_coordination.sql` respetando las migraciones intermedias en el backend de SIGGY. Publica los dos clientes juntos. Los clientes anteriores no incluyen las versiones de los gastos de campo ni muestran las solicitudes. Revisa las cuentas históricas devueltas antes de activar los límites y comunica a los facilitadores dónde solicitar sus viáticos. Los documentos de campo utilizan el depósito privado `documentos-firmados` y las políticas de acceso por usuario de la agenda.

Gerencia abre **Cuentas de cobro → Transporte y otros viáticos → Encargados de aprobar** en SIGGY. Selecciona a la persona autorizada entre las cuentas activas de Operaciones y Gerencia. La lista empieza vacía. No hay aprobación automática por perfil. El servidor verifica la designación en cada decisión. Si también se requiere que un encargado solicite un viaje propio, designa a otra persona que pueda revisarlo.

## Plan individual y seguimiento

En **Agenda → Personal de apoyo** agrega a los acompañantes habilitados y guarda la visita. En **Planes de campo y seguimiento por persona**, Operaciones o Gerencia selecciona la visita. Revisa la metodología de la cotización aceptada si está disponible, adapta la tarea y publica los minutos, la tarifa por hora y el transporte previsto para cada integrante. Las instrucciones quedan visibles para esa persona. Evita incluir datos comerciales. El cálculo de honorarios usa minutos × tarifa / 60. Los planes individuales aplican a visitas fuera del espacio de Línea Técnica. Las ejecuciones técnicas mantienen su propia aprobación.

En Flutter cada persona consulta sus tareas en **Campo y cobros** y confirma la lectura de la versión vigente. La copia local se distingue de un plan verificado. La confirmación requiere conexión. Los informes incluyen una evaluación opcional con lo que funcionó, cambios sugeridos, recursos y minutos reales. Operaciones revisa estos comentarios al planificar la siguiente visita. Los comentarios y los minutos informados no modifican tarifas, horas pactadas ni propuestas automáticamente.

Al cambiar el horario, la dirección, el pin, el equipo o el vínculo de la visita, se invalidan el plan, el informe y las autorizaciones anteriores. Se cierran las solicitudes pendientes. Volver a la ubicación previa no restaura el tope. Publica de nuevo y revisa los soportes antes de reenviar. Si se vuelve a publicar solo el plan, la persona debe confirmar la nueva lectura y revisar el informe. Las cuentas ya presentadas mantienen sus importes. La migración identifica cambios históricos por horario inicial, dirección y asignación. Los cambios de solo pin previos a la migración no se pueden reconstruir.

## Solicitud desde Flutter

En la planificación, el resumen de aprendizaje usa hasta 20 evaluaciones vigentes de visitas completadas anteriores con igual título y categoría. Muestra el promedio de minutos informados y el número de informes con observaciones sobre recursos o mejoras. Son referencias para revisar, sin enviar notas al modelo de IA.

1. En la vista de día abre **Campo y cobros**, elige la visita y entra a **Transporte y evidencias**. Las visitas futuras muestran **Solicitar transporte**. La ficha debe estar activa. Un acompañante necesita un plan individual publicado para registrar evidencias, solicitar transporte o cobrar.
2. Consulta el monto autorizado. Si no hay uno, el límite individual es cero. El importe comercial cotizado puede incluir varias personas o vehículos. No se divide ni se considera un reembolso individual.
3. Pide el total de ida y regreso si aún no hay tope. Si tienes $20.000 y necesitas $26.500, solicita **solo el aumento de $6.500**. Verifica el nuevo total y justifica el trayecto. Los demás viáticos requieren una solicitud aparte. Se necesita conexión para enviar, retirar o resolver una solicitud.
4. El encargado revisa en la web o en **Campo y cobros → Solicitudes de transporte** en Flutter, indica un motivo y confirma. Solo se admite una solicitud pendiente por concepto, visita y persona. La decisión es única y conserva el importe anterior si se rechaza. Una solicitud pendiente se puede retirar. Consulta la bandeja con **Actualizar**. Un cambio de fecha de inicio o de dirección de la visita requiere revisar de nuevo el límite.
5. En el registro de campo elige quién pagó. Para un viaje compartido registra únicamente tu parte. Si la empresa cubrió el viaje, el importe personal es cero. La autorización es un tope. El cobro incorpora lo pagado y registrado. Se pueden guardar gastos por encima del tope para documentarlos. Su radicación queda bloqueada hasta que se autoricen.
6. Completa el registro con los soportes autorizados y envíalo a SIGGY. La llegada con GPS es voluntaria. Los códigos de asistencia son referencias registradas por el usuario, sin verificación externa de identidad. Las firmas manuscritas se adjuntan como imágenes. El registro no sustituye el cambio de estado de la visita ni los movimientos oficiales de bodega.
7. Cierra la visita desde la agenda. En **Preparar cuenta** revisa el período, las horas, la tarifa, el transporte por visita, otros viáticos y el total. Solo introduce los otros viáticos efectivamente incurridos. Los valores declarados de ida y vuelta ya están incluidos. Verifica los datos bancarios, la PILA y los soportes y confirma la radicación. Operaciones revisa la cuenta y sus evidencias antes de pagar.

## Conexión y límites

Los borradores locales quedan en el almacenamiento de la aplicación por cuenta y perfil. Los envíos sin confirmar se reintentan al abrir o reanudar el panel y cada dos minutos mientras está montado. Si SIGGY informa un conflicto de versión, los reintentos se pausan para revisar el informe. Apartar una copia local la retira de la cola. Cada copia conserva sus propias 24 horas de recuperación. La recuperación deja un borrador sin enviar y protege cualquier edición activa. Las solicitudes de autorización y la radicación requieren confirmación del servidor. Un cierre de la app no garantiza tareas en segundo plano. Si se modificó el registro desde otro equipo, aparta la copia local y revisa lo guardado en SIGGY antes de repetir el cambio.

Las autorizaciones llevan identidad, visita, importe, motivo y fecha de la decisión. Los transportes no se suman a las tarifas por hora. Las cuentas exclusivamente técnicas no admiten otros viáticos. El tope de otros viáticos de una cuenta mixta o de campo es la suma de los topes independientes aprobados para sus visitas. Las aprobaciones de transporte no autorizan por sí solas el pago de la cuenta. Antes de activar el flujo, verifica los dispositivos, la conectividad y las políticas de almacenamiento con perfiles de prueba.

## Revisión del plan y la cuenta

En **Agenda → Planes de campo y seguimiento por persona**, el presupuesto de campo compara honorarios, transporte y minutos de los planes vigentes de todas las visitas de campo de la misma cotización aceptada. Los cambios completos se reflejan mientras escribes y sustituyen la versión previa de la persona. Antes de publicar, SIGGY vuelve a calcular el efecto de ese plan individual sin incluir borradores ajenos. Si hay exceso, puedes cancelar y ajustar la propuesta o confirmar la publicación. Esta confirmación no cambia el presupuesto, los topes de viáticos ni la aprobación de cuentas.

El saldo es de planeación de campo. Los compromisos de Técnica se controlan en su hoja y el cierre consolida los gastos registrados. Si falta la aceptación, la referencia es ambigua o faltan importes, se informa que no hay comparación disponible. Una partida de personal sin minutos impide calcular el límite de tiempo. Si cambia otro plan desde que se abrió la visita, actualiza y revisa el nuevo saldo antes de confirmar.

La activación requiere las migraciones 20261221000009_service_team_hours.sql y 20261221000010_field_plan_budget.sql en orden y la versión actualizada de la web. Las pantallas antiguas deben recargarse antes de publicar sobre una cotización con presupuesto.

En Agenda, la vista previa suma los minutos por la tarifa horaria divididos entre 60 y el transporte previsto de cada persona. El resumen superior conserva las cifras publicadas. Reenviar los mismos valores de un plan vigente conserva la lectura y el informe. Si ya hay informe, la web advierte antes de cambiar el plan. Publicar un cambio real obliga a confirmar la nueva versión y registrar el nuevo informe.

En la cuenta se compara la versión del plan con la de la visita. Si cambió, vuelve a preparar la cuenta. El importe de transporte debe coincidir con ida más regreso en centavos y con quién pagó. Los otros viáticos admiten hasta dos decimales.

La protección adicional en servidor requiere aplicar 20261221000007_field_revision_checks.sql después de 20261221000006_field_control.sql. Para comprobar la interfaz localmente con Chrome y Playwright, ejecuta npm run test:field.
