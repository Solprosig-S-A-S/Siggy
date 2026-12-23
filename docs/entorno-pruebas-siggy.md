# SIGGY QA local

Este documento conserva evidencia de un ensayo local. El recorrido operativo acordado usa SIGGY publicado con datos ficticios. El piloto separa la planificación de Lúdica y la de Técnica según el destino de la cotización. Las cuentas ficticias de la prueba publicada se retiraron. Consulta [Agenda y propuestas](calendar-flow.md).

## Abrir la prueba

1. Abre [SIGGY QA](https://localhost:5188/) en Chrome o Edge. El certificado se generó para esta máquina. Si el navegador advierte sobre él, comprueba que la barra de direcciones indica exactamente `https://localhost:5188` antes de continuar.
2. Abre `tmp/siggy-qa/accesos.txt` desde el editor. Está fuera de Git y reúne las cuentas de Dirección, Operaciones, Línea A, Línea B y los facilitadores A y B. Usa perfiles de navegador separados para mantener varias sesiones.
3. Abre el [buzón de prueba](https://localhost:5188/qa/buzon) en otra pestaña. Los destinatarios del ejercicio tienen el dominio `example.test`. El buzón captura los mensajes localmente y muestra sus enlaces. Para probar el clic de la empresa, abre el enlace en una sesión sin acceso a SIGGY.
4. Ten a mano `tmp/siggy-qa/soporte-ficticio.pdf` y `tmp/siggy-qa/evidencia-ficticia.png`. Son archivos de prueba para las cargas y carecen de validez operativa.
5. Si se compiló el cliente Flutter, abre [Calendario Flutter Web QA](https://localhost:5188/flutter/) e inicia sesión con el Facilitador A. Ambos clientes consumen la misma base local.

## Recorrido principal de Línea A

| Paso | Perfil | Qué hacer y comprobar |
| --- | --- | --- |
| 1. Crear | Línea A | Abre Cotizador y pulsa Nueva cotización. Usa una razón social con prefijo `PRUEBA`, un NIT sintético como `990001001-1`, `empresa@example.test`, Cliente particular, Línea A, Pausas activas y autocuidado, 20 personas, espacio cerrado y 1 hora. Selecciona Cartagena y un punto ficticio en el mapa. Genera la propuesta y guarda el consecutivo. |
| 2. Revisar | Operaciones | Abre ese mismo consecutivo. Usa el recurso ficticio `QA-PAUSAS`, el insumo `QA-PAPEL` y la zona `QA-CTG` si corresponde. Revisa el presupuesto, genera o actualiza la propuesta con la matriz confirmada y descarga las dos salidas. La técnica debe conservar el cronograma y excluir los importes. |
| 3. Despachar | Operaciones | Vincula `PRUEBA Facilitador A` antes del despacho si vas a probar las evidencias de esa asignación. Pulsa Enviar propuesta y abre su mensaje en el buzón local. Comprueba el consecutivo y la versión, y acepta como la empresa ficticia. Para el caso ARL posterior usa `arl@example.test` como gestor y comprueba las dos aceptaciones. |
| 4. Programar | Línea A | Abre Línea A → Agenda → Por agendar. Busca el consecutivo y selecciona fecha, hora, Facilitador A y ubicación. Debe haber una sola solicitud y pasar a un único evento en la agenda lúdica. |
| 5. Cruzar agendas | Facilitadores y Línea A | Comprueba la visita en Portal Facilitador y en Flutter Web con A. Repite la consulta con B para verificar el alcance de su agenda. Reprograma un caso distinto con una justificación y comprueba que los clientes conservan solo el nuevo horario. |
| 6. Verificar PILA y logística | Operaciones y Facilitador | A tiene una validación ficticia del mes vigente y B empieza bloqueado. Sobre B, usa el soporte ficticio para probar radicación y revisión. Para la visita de A, prueba un pedido asociado si procede, y la entrega y devolución de la tableta `QA-TAB-01`. |
| 7. Ejecutar | Facilitador A | Selecciona un horario de hoy que ya haya transcurrido si quieres probar el recorrido completo en una sola sesión. El servidor comprueba la fecha de Cartagena y la PILA asociada. Marca la actividad como completada en el calendario, y desde Seguridad Social PILA y Evidencias presenta el acta PDF y la imagen ficticias. |
| 8. Radicar y revisar | Facilitador A y Operaciones | En Cuentas de Cobro, selecciona la visita completada, declara la tarifa del ejercicio y verifica el subtotal. Radica, devuelve con una observación, corrige y vuelve a radicar. Aprueba desde Operaciones y confirma la liquidación desde el facilitador. Comprueba que el mismo trabajo queda excluido de una segunda cuenta. |
| 9. Cerrar | Operaciones | Registra la auditoría interna con la propuesta, la aceptación y las evidencias ya guardadas. Comprueba el número de referencia y el estado final de la cotización. Este cierre es una operación local en QA. |

Para probar **Línea B**, crea otro consecutivo con `QA-DIAGNOSTICO`, acepta la cotización y abre **Asignar desde Técnica**. El Facilitador A tiene ficha mixta para probar también este flujo. Usa entregables y horas propios del nuevo caso. El cliente nativo de Android requiere una compilación QA y un dispositivo conectado. El APK publicado apunta al backend habitual.

## Arranque y verificación

Desde PowerShell, en la raíz del repositorio:

```powershell
node scripts/qa/prepare.mjs
$qaRepo = (wsl -d Ubuntu -- wslpath -a -u (Get-Location).Path).Trim()
wsl -d Ubuntu -u root -- bash "$qaRepo/scripts/qa/start-wsl.sh"
```

El host debe tener Ubuntu en WSL, Docker iniciado dentro de esa distribución y la CLI oficial instalada en `/opt/siggy-qa/supabase`. El instalador para la CLI está en `scripts/qa/install-cli.sh`. El arranque separa el ID de proyecto, red y puertos, y guarda sus archivos de conexión en la carpeta ignorada `tmp/siggy-qa`. Las migraciones mantienen sus políticas. Las semillas operativas identificadas se omiten en la copia.

Deja la terminal de las funciones abierta y corre los demás pasos desde otra:

```powershell
wsl -d Ubuntu -u root -- bash "$qaRepo/scripts/qa/serve-functions-wsl.sh"
```

```powershell
node scripts/qa/seed.mjs
node node_modules/vite/bin/vite.js --config scripts/qa/vite.config.mjs --mode qa
```

`scripts/qa/build-flutter.ps1` compila el proyecto hermano contra la misma URL de QA. Para repetir la verificación automatizada de Línea A, ejecuta `node scripts/qa/verify-ludica.mjs` mientras la pila esté activa. Añade `--arl` para comprobar las dos aceptaciones del convenio. Ambos comandos guardan un consecutivo y sus comprobaciones en `tmp/siggy-qa/resultado-ludica*.json`. Los importes, contactos y documentos de QA son sintéticos. El generador web devuelve un ejemplo determinista de propuesta. El buzón local reemplaza a Resend y los servicios de pago, almacenamiento externo y notificaciones de dispositivos se verifican por separado.

## Resultado comprobado

En el entorno local, los casos de Línea A `PRUEBA-QA-686169` (particular) y `PRUEBA-QA-616483` (ARL) recorrieron cotización, PDF, despacho al buzón, aceptación, agenda, ejecución, evidencias privadas, radicación, devolución, corrección, confirmación del cobro y cierre interno. La verificación comprobó la separación entre los facilitadores A y B y el rechazo de un cobro duplicado. En Chrome se confirmó el acceso al Cotizador y al buzón. Flutter Web inició sesión como Facilitador A y leyó las visitas ficticias de la misma base.
