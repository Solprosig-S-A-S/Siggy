# SIGGY SST

Publicación en Cloudflare Workers: [configuración y activación de seguridad](docs/security-hardening-2026-11-25.md#publicación-en-el-worker-existente). `npm run check:cloudflare` verifica la configuración pública y `npm run deploy:cloudflare` compila y publica el Worker `siggy` con las cabeceras de seguridad.

Aplicación de gestión de servicios SST con React, TypeScript y Supabase. Incluye cotizaciones, propuestas y documentos, planificación técnica, calendario operativo, facilitadores, inventario, custodia y cuentas de cobro.

## Desarrollo local

1. Instalar las dependencias con `npm ci`.
2. Crear la configuración privada a partir de `.env.example`, conservando los valores ya configurados. Las claves privadas pertenecen al servidor; las variables `VITE_` se incluyen en el navegador.
3. Ejecutar `npm run dev`.

En PowerShell puede utilizarse `npm.cmd` en lugar de `npm`. `npm run build` genera la distribución web en `dist/`.

### Simulador de Línea Técnica

Ejecuta `npm.cmd run tecnica:simular` y abre [Línea Técnica de prueba](http://127.0.0.1:5194/). Los botones generan una cotización técnica aprobada, un pase de Línea A desde Agenda, una orden ARL o un caso con caja de compensación. Usa solo información y archivos ficticios.

- **Caja de compensación y usuaria** abre la recepción en **Planeación por cliente**. Elige la vigencia y pulsa **Recibir y planificar**. La caja paga y la usuaria recibe. Son cuatro horas de duración con dos personas, ocho horas de equipo y $1.000.000 de recursos. Los porcentajes e importes del ejemplo son ficticios.
- **Preparar pase de Línea A** permite crear un caso desde cero. Selecciona o registra las empresas, define el alcance y completa base, IVA, retención, duración, horas del equipo y recurso. Al confirmar se simula la aceptación y aparece la entrada para recibirla en Técnica. Si sales antes de recibirla, recupérala desde **Recibir un pase autorizado de Línea A → Consultar entradas**.
- La hoja de **Planeación por cliente** aparece al abrir el simulador. Con un proyecto abierto, pulsa **Ajustar a pantalla** para comparar los ocho cuadros. Las ventanas de edición se abren en la misma pestaña. En ella puedes crear órdenes, prever gastos y obsequios, distribuir horas y registrar cobros y pagos. El cronograma permite registrar la ejecución por asignación, consultar las horas reales y reconocidas y crear el acta 001. La barra de operación abre los detalles de la misma ficha. **Cerrar detalle** conserva la vista, el mes y la orden. Cada pase puede recibirse una sola vez.
- En **Plan de trabajo · 003 / 011**, prueba **Editar celdas** con varias filas existentes de Excel y guarda el bloque. **Control mensual · 009** compara el saldo previsto con los pagos de cada mes. **Seguimiento · 004 / 005** permite crear, consultar, editar borradores y descargar los formatos sin salir de la hoja.
- Para probar el alta manual, abre **Planeación por cliente → + Proyecto o servicio directo → Abrir directorio**. Crea o selecciona una empresa y, si corresponde, un pagador distinto. Después de crear el servicio, abre su ficha para confirmar base, IVA, retención, horas y recursos. La aprobación de empresa y la solicitud de datos son simuladas. Los documentos se guardan por empresa en este navegador.

La práctica usa los formularios, cálculos, validaciones y exportaciones de Línea Técnica con un perfil ficticio de Dirección. Puedes continuar en el mismo navegador. Agenda y Bodega muestran una vista previa del pase. La sincronización con Supabase y Flutter, las revisiones externas y el correo requieren el entorno conectado de SIGGY.

`npm.cmd run tecnica:empaquetar` genera `tmp/technical-simulation-package/`. Copia esa carpeta completa para usarla por separado. Con Python 3 instalado, ejecuta **Abrir simulador.cmd** y abre la misma dirección local. El paquete funciona por su cuenta y mantiene los casos existentes si usas el mismo navegador y la misma dirección.

La configuración `scripts/technical-simulation.wrangler.jsonc` apunta exclusivamente a los archivos de ese paquete y al Worker de pruebas. El sitio de pruebas y la versión local tienen almacenes de navegador independientes. Cambiar de dispositivo, perfil o dirección no transfiere los datos.

Para verificar la planeación en Chrome, instala la herramienta aislada con `npm install --prefix tmp/siggy-browser-test --no-save --ignore-scripts playwright-core@1.65.2`. Con el simulador en marcha en el puerto 5194, ejecuta `node scripts/check-technical-simulation.mjs`. Se usa un perfil temporal con datos ficticios.

## Verificación

Con Chrome y `playwright-core` instalados como se indica arriba, ejecuta `node scripts/check-daily-history.mjs` desde la raíz. El recorrido usa componentes reales con datos ficticios en un navegador temporal, intercepta las solicitudes y funciona sin servidor de desarrollo. Cubre el cambio de ficha, los filtros de cobro, la recuperación de formularios y los límites de almacenamiento y de fecha. Para validar las reglas de cobro en PostgreSQL local usa `npm.cmd run test:db`.

El [plan de pruebas paso a paso](docs/plan-pruebas-siggy.md) incluye preparación, resultados esperados y recorrido por perfiles desde cotización hasta cierre y Flutter.

El [acceso de la agenda de Línea A](docs/demos/agenda-ludica.html) redirige al módulo correspondiente cuando se sirve desde el mismo dominio que SIGGY.

Las cotizaciones aceptadas generan automáticamente una solicitud en **Agenda → Por agendar**. **Asignar desde Técnica** abre la entrada o proyecto correspondiente; al compartir una asignación con fecha y una cuenta activa vinculada se crea el evento personal y se consume la solicitud. Las migraciones `20261202000001` y `20261202000002` conectan este recorrido en la base de datos.

Ejecuta la suite local completa con `npm.cmd test` y después compila con `npm.cmd run build`. La suite requiere Python y el motor PostgreSQL aislado indicado abajo; guarda el resultado en `tmp/verification/local-checks.json`. No realiza cambios en la base operativa ni acredita un despliegue remoto. `npm.cmd run test:db` repite los contratos SQL técnicos, los de facilitadores y los de empresas y recursos de servicios.

```sh
npm run check:types
npm run check:secrets
npm run test:calendar
npm run test:technical
npm run test:billing
npm run build
```

Las comprobaciones de PostgreSQL se ejecutan en una base embebida aislada. Son necesarias para `npm test`, `test:security`, `test:connection` y `test:db`. Para instalarlas en una copia nueva:

```sh
npm install --prefix tmp/technical-db-runtime --no-save --ignore-scripts @electric-sql/pglite@0.5.16
npm run test:connection
node scripts/check-technical-db.cjs
```

Las pruebas no acreditan un despliegue remoto ni la sincronización con un teléfono real. La revisión funcional y sus límites están en [Conexión web–Flutter](docs/web-flutter-connection.md) y [Revisión lógica](docs/logical-review-2026-11-11.md).

## Calendario Flutter

Este repositorio contiene la web, el backend y el contrato compartido del calendario. Los fuentes de la aplicación Flutter se mantienen aparte y no están incluidos aquí. El recorrido que reproduce la salida del SDK Dart requiere también ese proyecto y sus pruebas, según la documentación de conexión.

## Supabase

Las migraciones se conservan en `supabase/migrations/` y las funciones en `supabase/functions/`. Aplicar el historial completo y desplegar las funciones actuales antes de utilizar los módulos nuevos en el entorno compartido. La migración `20261111000001_calendar_bridge_integrity.sql` añade el agendamiento transaccional compartido y depende de las anteriores.

La activación y la validación remotas siguen pendientes. Las instrucciones y dependencias están en [Implementación técnica](docs/technical-line-implementation.md) y [Control de acceso](docs/access-control.md). Los formatos oficiales por recibir mantienen esa indicación en la aplicación.

No se incluyen `.env`, credenciales, dependencias instaladas, distribuciones compiladas ni archivos temporales en Git.
