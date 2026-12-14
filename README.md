# SIGGY SST

Publicación en Cloudflare Workers: [configuración y activación de seguridad](docs/security-hardening-2026-11-25.md#publicación-en-el-worker-existente). `npm run check:cloudflare` verifica la configuración pública y `npm run deploy:cloudflare` compila y publica el Worker `siggy` con las cabeceras de seguridad.

Aplicación de gestión de servicios SST con React, TypeScript y Supabase. Incluye cotizaciones, propuestas y documentos, planificación técnica, calendario operativo, facilitadores, inventario, custodia y cuentas de cobro.

## Desarrollo local

1. Instalar las dependencias con `npm ci`.
2. Crear la configuración privada a partir de `.env.example`, conservando los valores ya configurados. Las claves privadas pertenecen al servidor; las variables `VITE_` se incluyen en el navegador.
3. Ejecutar `npm run dev`.

En PowerShell puede utilizarse `npm.cmd` en lugar de `npm`. `npm run build` genera la distribución web en `dist/`.

### Simulador de Línea Técnica

Ejecuta `npm.cmd run tecnica:simular` y abre [Línea Técnica de prueba](http://127.0.0.1:5194/). Los botones generan una cotización técnica aprobada, un pase de Línea A desde Agenda o una orden ARL que abre el formulario de alta. Para las dos primeras, pulsa **Recibir y planificar** en **Entradas comerciales por recibir**.

La práctica usa los formularios, cálculos, validaciones y exportaciones de Línea Técnica con un perfil ficticio de Dirección. Puedes continuar en el mismo navegador. Agenda y Bodega muestran una vista previa del pase. La sincronización con Supabase y Flutter, las revisiones externas y el correo requieren el entorno conectado de SIGGY.

`npm.cmd run tecnica:empaquetar` genera `tmp/technical-simulation-package/`. Copia esa carpeta completa para usarla por separado. Con Python 3 instalado, ejecuta **Abrir simulador.cmd** y abre la misma dirección local. El paquete funciona por su cuenta y mantiene los casos existentes si usas el mismo navegador y la misma dirección.

## Verificación

El [plan de pruebas paso a paso](docs/plan-pruebas-siggy.md) incluye preparación, resultados esperados y recorrido por perfiles desde cotización hasta cierre y Flutter.

El [acceso de la agenda de Línea A](docs/demos/agenda-ludica.html) redirige al módulo correspondiente cuando se sirve desde el mismo dominio que SIGGY.

Las cotizaciones aceptadas generan automáticamente una solicitud en **Agenda → Por agendar**. **Asignar desde Técnica** abre la entrada o proyecto correspondiente; al compartir una asignación con fecha y una cuenta activa vinculada se crea el evento personal y se consume la solicitud. Las migraciones `20261202000001` y `20261202000002` conectan este recorrido en la base de datos.

Ejecuta la suite local completa con `npm.cmd test` y después compila con `npm.cmd run build`. La suite requiere Python y el motor PostgreSQL aislado indicado abajo; guarda el resultado en `tmp/verification/local-checks.json`. No realiza cambios en la base operativa ni acredita un despliegue remoto. `npm.cmd run test:db` repite únicamente los contratos SQL técnicos y de facilitadores.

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
