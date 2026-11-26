# Verificación del 26 de noviembre de 2026

La aplicación compila y supera las comprobaciones locales indicadas abajo. El servidor de desarrollo responde HTTP 200 en http://127.0.0.1:5173/. Esta comprobación no incluye una revisión visual, excluida por el usuario.

## Corrección realizada

La guía técnica ya tenía controles para avanzar, pero conservaba el CSS de cuadrícula. Se cambió a una tarjeta por paso con desplazamiento horizontal, ajuste al inicio de la tarjeta, flechas, contador y navegación con las teclas de dirección. Una línea separa el título del contenido. El texto largo tiene desplazamiento vertical limitado para mantener compacto el panel.

## Comprobaciones locales aprobadas

- `npm.cmd run check:types`, aplicación y funciones de Supabase.
- `npm.cmd run test:technical`, motor, permisos, versiones, datos del proyecto y 30 exportaciones HTML/XLSX/DOCX de los seis formatos oficiales.
- `npm.cmd run test:proposal`, `test:calendar`, `test:connection`, `test:billing` y `test:images`.
- `npm.cmd run test:security`, comprobaciones HTTP, políticas restrictivas, perfiles, escrituras, límites y rechazo de claves privadas en el despliegue.
- `node scripts/check-technical-db.cjs`, nueve migraciones técnicas y contratos en PostgreSQL aislado.
- Comprobación del tutorial para cinco perfiles, 25 capítulos y 142 pasos.
- `npm.cmd run check:secrets`, sin hallazgos en los archivos revisados.
- `vite build --configLoader runner`, compilación de producción. Persisten avisos de tamaño de paquetes, anotaciones de Zod e importaciones compartidas.
- `npm.cmd run check:deployment`, presencia de configuración privada. Este comando por sí solo no comprueba el servidor.
- `npm.cmd run check:cloudflare` y `npm.cmd run deploy:cloudflare -- --dry-run`, configuración pública y preparación del paquete sin publicación. El ensayo no acredita una sesión Cloudflare con permiso de despliegue.

Después de integrar c4958b9 se reinstalaron las dependencias del lockfile con `npm ci --ignore-scripts`, que informó cero vulnerabilidades conocidas. Se repitieron tipos, seguridad, pruebas técnicas, cotizador, calendario, conexiones, cobros, imágenes, SQL aislado, tutorial y compilación. El servidor local se reinició después de la instalación.

## Comprobación remota sin modificaciones

Se consultó la API de administración de Supabase con las credenciales privadas del entorno. Las consultas SQL leyeron únicamente el historial de migraciones y cantidades de cuentas por perfil. No se imprimieron claves, contraseñas ni identidades, ni se enviaron mensajes.

| Comprobación | Resultado |
| --- | --- |
| Historial SQL | Tras integrar el commit de seguridad c4958b9 de GitHub, hay 44 versiones locales y 43 remotas. Falta aplicar 20261125000001_security_access_fences.sql. No hay versiones exclusivas del remoto. |
| Funciones | Las 12 funciones del proyecto figuran activas en su versión anterior. Falta desplegar las funciones con el refuerzo de seguridad después de aplicar su migración. Esto no acredita que se haya ejecutado cada función con una sesión real. |
| Secretos de funciones | Existen los nombres GEMINI_API_KEY y APP_SITE_URL. No existen RESEND_API_KEY ni RESEND_FROM. No se consultaron sus valores. |
| Cuentas habilitadas | Dos cuentas de Dirección. No aparecen cuentas activas de los demás perfiles en app_user_access. |
| Auth | La Site URL difiere de APP_SITE_URL. Hay redirecciones configuradas; no se verificó todo su alcance. No aparece configurado un SMTP propio. |
| Web publicada | El dominio configurado responde HTTP 200 e identifica SIGGY. El archivo JavaScript de entrada difiere del de la compilación local revisada. |

Se corrigió también una línea aislada sin asignación en el archivo privado `.env`, conservándola como comentario. Ese archivo permanece fuera del repositorio.

## Trabajo pendiente para pruebas compartidas completas

1. Completar las acciones autorizadas de bodega/custodia para facilitadores antes de activar el nuevo control de permisos. Los servicios actuales todavía escriben directamente en tablas que la nueva migración reserva a Dirección y Operaciones. El refuerzo de seguridad documenta ese bloqueo deliberado; el flujo de campo completo sigue pendiente.
2. Aplicar 20261125000001_security_access_fences.sql y después desplegar las funciones actualizadas. Su nuevo control de solicitudes depende de esa migración y rechaza operaciones si falta.
3. Publicar la compilación revisada del frontend y confirmar la versión distribuida de Flutter.
4. Alinear la URL predeterminada de Auth y sus redirecciones con el dominio que se utilizará para invitaciones y recuperación.
5. Configurar el proveedor de correo comercial/revisiones mediante RESEND_API_KEY y RESEND_FROM. Preparar el correo de Auth para invitaciones y recuperación, y comprobar las entregas reales.
6. Habilitar cuentas de prueba de Operaciones, Técnica, Lúdica y Facilitador, con las fichas y PILA necesarias para los recorridos correspondientes.
7. Ejecutar con esas identidades el recorrido compartido de proyecto, agenda Web/Flutter, archivo privado, ejecución, revisión, cobro y cierre. Comprobar también conflictos y reconexión entre dispositivos.

Las pruebas aisladas no acreditan todavía las políticas completas del entorno existente, el transporte entre dispositivos, la recepción de correos ni el recorrido real con esos perfiles. No se hicieron cambios remotos durante esta revisión.
