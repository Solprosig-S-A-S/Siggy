# Guía para agentes — SIGGY SST

Estas instrucciones aplican a todo el repositorio. Antes de modificar una zona, revisa el código y la documentación pertinente: algunos documentos describen decisiones propuestas o verificaciones históricas, no necesariamente el estado actual de producción. Prioriza las instrucciones actuales del usuario, el código y las migraciones vigentes; ante diferencias, comprueba el estado y explica la incertidumbre.

## Qué es SIGGY

SIGGY SST es una aplicación empresarial de SOLPROSIG para gestionar servicios de seguridad y salud en el trabajo: acceso por perfiles, cotizaciones y propuestas, agenda, línea lúdica, proyectos de línea técnica, facilitadores, cuentas de cobro, logística, inventario y gobernanza de conocimiento e IA. La interfaz está en español y utiliza conceptos operativos colombianos, incluidos ARL y PILA. Cartagena es la base operativa y la referencia para el mapa inicial y los rótulos de horario. El código usa `America/Bogota` como identificador IANA de la hora local. Conserva el lenguaje del negocio y evita inventar clientes, personal, tarifas, ubicaciones, entregables, datos o resultados.

La aplicación web usa React 18, TypeScript, Vite y CSS modular propio; no presupongas Tailwind. Supabase proporciona autenticación, PostgreSQL, Storage y Edge Functions. Gemini se consume a través de un gateway de servidor. Cloudflare Workers sirve los archivos compilados de la SPA. El proyecto Flutter es independiente y no está incluido en este repositorio; aquí se mantienen la web, el backend y contratos compartidos.

## Mapa del repositorio

- `src/main.tsx` y `src/App.tsx`: entrada, composición y navegación principal. `App.tsx` coordina numerosos módulos, varios cargados de forma diferida.
- `src/components/`: pantallas y componentes por dominio; `src/components/technical/` contiene la línea técnica, formularios, diálogos y áreas de consultores.
- `src/services/`: integración con backend, reglas y servicios de propuestas, calendario, cotizaciones, archivos, persistencia y dominio técnico. `src/lib/` contiene utilidades de cuenta, acceso y navegación; `src/hooks/`, hooks; `src/types/`, tipos; `src/styles/`, CSS.
- `supabase/functions/`: Edge Functions; `_shared/` contiene reglas y contratos compartidos entre servidor y, en algunos casos, web. Comprueba ambos consumidores al modificarlos.
- `supabase/migrations/`: historial ordenado de esquema, políticas y funciones SQL. `supabase/config.toml` define configuración local y verificación JWT por función. Hay funciones públicas por diseño que requieren sus propias validaciones.
- `public/`: recursos estáticos, cabeceras HTTP, calendario y service worker para archivos locales. `wrangler.jsonc` configura los assets del Worker y el fallback de SPA.
- `scripts/`: comprobaciones, herramientas de revisión y despliegue. `tests/fixtures/` contiene datos de prueba. `docs/` conserva guías, decisiones, planes y evidencia; `Linea tecnica docs/` contiene formatos de referencia.
- `.env.example` documenta nombres de configuración sin secretos. `node_modules/`, `dist/`, `dist-review/`, `tmp/`, `.wrangler/` y archivos de entorno privados son locales y están ignorados.

## Cómo trabajar aquí

1. Lee `README.md`, esta guía y los documentos del área afectada. Examina el código y los scripts correspondientes antes de asumir que una función existe o que está desplegada.
2. Revisa `git status` antes de editar; puede haber trabajo del usuario sin confirmar. Consérvalo, no lo reviertas ni lo incluyas accidentalmente en un commit o despliegue.
3. Haz cambios acotados, coherentes con los patrones existentes, la accesibilidad y la interfaz en español. Mantén la compatibilidad entre UI, servicios, reglas compartidas, SQL y funciones cuando el cambio cruce capas.
4. Valida los casos relevantes y comunica lo probado, los fallos y los límites. Una prueba local o un informe anterior no demuestran que el entorno remoto, el correo o un dispositivo Flutter funcionen.
5. Si cambian contratos, activación o comportamiento operativo, actualiza la documentación correspondiente. No presentes datos simulados, borradores locales o resultados de IA como hechos confirmados.

## Invariantes importantes

- **Seguridad:** los permisos se aplican también en servidor y base de datos, no solo ocultando controles. Conserva las restricciones de perfil, cuenta activa, RLS y proyecciones de datos; revisa `docs/access-control.md` y `docs/security-hardening-2026-11-25.md`. En funciones sin verificación JWT, conserva la autenticación o validación específica de su flujo, como tokens de enlaces públicos.
- **Secretos:** nunca agregues credenciales, archivos `.env`, claves privadas ni volcados sensibles al repositorio o a la salida de comandos. Las variables `VITE_` llegan al navegador; los secretos pertenecen al servidor. Conserva `.env.example` sin valores privados y ejecuta `npm run check:secrets` cuando corresponda.
- **Persistencia:** los borradores y archivos locales se aíslan por cuenta y perfil. Un archivo o cambio local no equivale a contenido compartido en Supabase. Conserva la cola de sincronización, la gestión explícita de errores y conflictos, y las copias recuperables; evita sobrescrituras silenciosas.
- **Cotización y documentos:** respeta las validaciones de presupuesto, versiones y aceptación. El PDF y el editor comparten reglas de diseño; comprueba los consumidores locales y remotos al alterar su compilación. No completes información ausente con ejemplos ficticios.
- **Agenda y línea técnica:** preserva los vínculos entre cotización aceptada, solicitud por agendar, proyecto, asignación y evento, así como identidades, fechas, coordenadas, horas autorizadas y cancelaciones. Los cambios que afectan asignación técnica y calendario deben respetar su consistencia transaccional y contrato compartido. Revisa el código y las migraciones vigentes antes de modificar este flujo.
- **Revisiones y finanzas:** mantén la separación entre información comercial y operativa, las restricciones por rol, las versiones y los registros aprobados. No infieras tarifas, utilidades, aprobaciones ni entregables que no estén sustentados.
- **Base de datos:** agrega migraciones nuevas y ordenadas para cambios compartidos; no reescribas migraciones ya aplicadas sin una razón explícita. Comprueba dependencias, políticas, permisos y efectos sobre datos existentes. No apliques migraciones ni ejecutes scripts de despliegue o modificaciones sobre servicios compartidos sin autorización para esa acción.

## Desarrollo y verificación

Desde la raíz, instala con `npm ci` cuando sea necesario y ejecuta `npm run dev`. En PowerShell puede ser necesario usar `npm.cmd`. Configura el entorno privado a partir de `.env.example` sin sobrescribir valores existentes.

- `npm run check:types`: comprueba TypeScript web y Edge Functions.
- `npm run check:secrets`: busca patrones conocidos de secretos en fuentes; no garantiza detectar todos los secretos.
- `npm run test:proposal`, `test:calendar`, `test:connection`, `test:technical`, `test:billing`, `test:images`, `test:security` y `test:db`: comprobaciones por área.
- `npm test`: suite local coordinada por `scripts/run-local-checks.mjs`; requiere Python y PGlite aislado en `tmp/technical-db-runtime`. Escribe `tmp/verification/local-checks.json`. Para preparar el motor, el README indica `npm install --prefix tmp/technical-db-runtime --no-save --ignore-scripts @electric-sql/pglite@0.5.16`.
- `npm run build`: verifica TypeScript web y genera `dist/`. `npm run build:review` y `npm run review` preparan una revisión local.
- `npm run check:cloudflare` y `npm run check:deployment` son comprobaciones de configuración; revisa sus scripts y requisitos antes de ejecutarlas. `deploy:cloudflare` y `deploy:supabase` publican cambios y no son pruebas locales.

Selecciona las comprobaciones proporcionales al cambio; ejecuta la suite y compilación cuando el alcance lo justifique. Consulta `docs/plan-pruebas-siggy.md` si está disponible para recorridos funcionales y resultados esperados. Las pruebas aisladas no sustituyen la validación de navegador, servicios remotos, correo o Flutter real.

## Índice de documentación

- Visión de módulos y uso: `docs/guia-secciones-siggy.md`; `README.md` para arranque y comandos.
- Acceso y seguridad: `docs/access-control.md`, `docs/security-hardening-2026-11-25.md`.
- Cotizaciones, IA, persistencia y emisión: `docs/production-readiness.md`; diseño y archivos: `docs/document-layout.md` y `docs/document-images.md`.
- Agenda, ubicaciones y conexión móvil: `docs/calendar-flow.md`, `docs/map-locations.md`, `docs/facilitator-calendar-contract.md` y `docs/web-flutter-connection.md`.
- Línea técnica: `docs/guia-operativa-linea-tecnica.md`, `docs/technical-line-implementation.md`, `docs/technical-line-process.md`, `docs/technical-line-traceability.md`, `docs/technical-project-data-model.md` y `docs/technical-completion-status.md`.
- Comprobaciones y límites históricos: `docs/logical-review-2026-11-11.md`, `docs/flutter-runtime-review-2026-11-11.md`, `docs/verification-2026-11-26.md` y `docs/maintenance-progress.md`. Sus fechas y afirmaciones de despliegue deben verificarse antes de reutilizarlas.
- Revisión temporal: `docs/share-review.md`. Los documentos Word y formatos de `Linea tecnica docs/` son material de referencia; verifica su versión y relación con el código antes de modificarlos.
