# Refuerzo de seguridad del 25 de noviembre de 2026

Cambios de código; no acreditan que el entorno publicado esté actualizado.

- La migración `20261125000001_security_access_fences.sql` añade políticas restrictivas que exigen un perfil activo en las tablas operativas y Storage, aunque sobrevivan políticas permisivas antiguas. Revoca los permisos de tablas operativas para `anon` y `PUBLIC`.
- La agenda y el inventario de sus eventos quedan limitados a la línea autorizada o las asignaciones del usuario. Custodias y pedidos personales se filtran por identidad. Las escrituras directas de catálogo, inventario, custodia, pedidos y elementos del evento quedan reservadas a Dirección y Operaciones. Las acciones de campo que modificaban esas tablas directamente requieren un flujo autorizado en el servidor antes de habilitarse de nuevo; esta migración las bloquea deliberadamente.
- Las funciones autenticadas consumen un contador atómico en PostgreSQL: 10 peticiones por minuto y cuenta para generación de IA y lotes; 120 para otras funciones. El contador solo puede invocarse con el rol de servicio. Se comprueba el perfil activo antes de consumirlo y los errores del control bloquean la operación. No sustituye cuotas diarias de proveedor ni protección de red contra ataques distribuidos.
- Las funciones aceptan el origen HTTPS de `APP_SITE_URL`; no reflejan orígenes arbitrarios. Los clientes nativos sin Origin conservan la comprobación de sesión y permisos. Respuestas sin caché ni envío de referencias.
- Los cuerpos se limitan por bytes durante su lectura, incluidos streams sin Content-Length; se cancela la lectura que excede el límite. Los rechazos de lectura usan el manejo de errores de cada función.
- Cloudflare Pages y Workers Static Assets reciben cabeceras en `public/_headers`: CSP sin scripts inline, protección contra marcos, MIME sniffing, referencias y transporte inseguro. Se permiten estilos inline por el diseño actual y conexiones HTTPS/WSS por los proveedores configurables; no es una lista cerrada de destinos. `wrangler.jsonc` publica `dist` mediante Static Assets; estas reglas no se aplican automáticamente a respuestas de código Worker personalizado.
- Los adjuntos locales se sirven en sandbox y los tipos activos como HTML/SVG se descargan como adjuntos. El resolvedor de soportes rechaza esquemas ejecutables y URL con credenciales. Esto no equivale a analizar los archivos con antivirus ni a cifrar los datos del navegador.
- Vite escucha por defecto solo en la interfaz local.

## Activación

1. Aplicar el historial de migraciones, incluida esta migración, antes de publicar las funciones nuevas: su autorización depende del contador SQL y falla de forma cerrada si no está disponible.
2. Configurar `APP_SITE_URL` con el origen HTTPS exacto de Cloudflare y desplegar las funciones. Otros dominios de vista previa quedan bloqueados por diseño.
3. Publicar la web y comprobar las cabeceras del documento, el nuevo service worker, el inicio de sesión y los soportes PDF. Confirmar que se retiró la versión anterior del service worker.
4. Probar con cuentas activas, desactivadas, sin perfil y facilitadores distintos. Confirmar que Flutter presenta correctamente los rechazos de acciones de bodega que ahora requieren Operaciones.

### Publicación en el Worker existente

Destino confirmado: `https://siggy.devsolprotech.workers.dev`, Worker `siggy`. `APP_SITE_URL` ya tiene ese valor en el archivo local privado y en el ejemplo. El archivo privado no se incluye en Git.

`wrangler.jsonc` configura archivos estáticos de `dist`, navegación SPA y desactiva URL de vista previa. Wrangler debe autenticarse con la cuenta `devsolprotech`; comprobar la cuenta con `npx wrangler whoami` antes de publicar. Si hay varias cuentas, seleccionar la correcta mediante `CLOUDFLARE_ACCOUNT_ID` en el entorno privado.

Configurar `VITE_SUPABASE_URL` y `VITE_SUPABASE_ANON_KEY` con los valores públicos del mismo proyecto que ya usa la aplicación. El comando `npm run check:cloudflare` comprueba su presencia y formato sin publicar ni revelar valores. No usar claves `service_role` ni secretas: el script las rechaza.

Ejecutar primero `npm run check:deployment` y completar el despliegue Supabase descrito anteriormente. Luego `npm run deploy:cloudflare -- --dry-run` prepara y valida la publicación sin enviarla; `npm run deploy:cloudflare` compila y publica al Worker existente. El script comprueba que las cabeceras se copiaron y detiene el despliegue si falta configuración pública. No publicar una compilación sin conexión configurada sobre la aplicación actual.

La consulta pública previa devolvió HTTP 200 sin las seis cabeceras revisadas. No se ha actualizado el servidor durante esta preparación: faltan la configuración Supabase y una sesión Cloudflare comprobada. Después de publicar deben volver a comprobarse las cabeceras desde la URL real; la compilación local no acredita su activación.

## Comprobaciones repetibles

`npm run check:types`, `npm run test:security`, `npm run test:calendar`, `npm run test:billing`, `npm run test:technical` y `npm run build`.

La prueba de seguridad requiere `@electric-sql/pglite@0.5.16` en `tmp/technical-db-runtime`, como las otras pruebas SQL del repositorio. Ejecuta la migración real sobre un esquema mínimo con políticas antiguas deliberadamente abiertas y verifica aislamiento, usuarios revocados, escrituras, anonimato y límites. No reproduce el historial completo ni el entorno de Supabase remoto. Las pruebas HTTP cubren orígenes, límites de streams y aislamiento del HTML adjunto.

En esta revisión pasaron tipos de aplicación/funciones, seguridad HTTP/SQL, calendario, cobros, flujo técnico y compilación de producción. La instalación con `npm ci --ignore-scripts` informó cero vulnerabilidades conocidas en su auditoría. La compilación necesitó ejecución con permisos de lectura ampliados por la restricción del entorno de Windows; conservó avisos de tamaño de paquetes e importaciones compartidas. No se ejecutó una revisión visual en navegador ni se enviaron peticiones operativas al despliegue remoto.

Quedan fuera de esta validación: una auditoría integral de todos los RPC SECURITY DEFINER históricos, pruebas de penetración, restauración de copias de seguridad, configuración de MFA/Auth, reglas WAF, cuotas diarias y comprobación del despliegue real.

Referencias de implementación: [políticas restrictivas PostgreSQL](https://www.postgresql.org/docs/17/ddl-rowsecurity.html), [cabeceras de Cloudflare Pages](https://developers.cloudflare.com/pages/configuration/headers/) y [cabeceras de Workers Static Assets](https://developers.cloudflare.com/workers/static-assets/headers/).
