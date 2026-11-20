# Estado de cierre técnico

**Informe histórico, sustituido por [Datos del proyecto y formatos oficiales](technical-project-data-model.md).** Se corrigió el enfoque: los formatos definen los datos del proyecto. Información Previa y Oferta se guardan directamente en el proyecto; los servicios y seguimientos tienen campos y tablas propios. La actualización del servidor está pendiente por falta de credenciales privadas.

Actualizado el 18 de noviembre de 2026.

Se completó en el repositorio el alcance de las cuatro mejoras solicitadas. La comprobación visual en Chrome fue excluida expresamente por el usuario.

| Mejora | Resultado |
| --- | --- |
| Cuentas de cobro | El módulo genera cuentas mediante `get_calendar_facilitator_work_items`: usa las horas reconocidas por el director, la tarifa original de la asignación y el identificador de ejecución. El contrato SQL impide cobros duplicados, cantidades alteradas y cambios de tarifa. Requiere conexión compartida y las migraciones existentes aplicadas. |
| Formatos nativos | Los menús de exportación permiten HTML imprimible, Excel `.xlsx` y Word `.docx` para GPS-FOR-001, 003, 004, 005, 009 y 011. Excel incluye las fórmulas editables del modelo financiero GPS-FOR-009. Las descargas financieras del generador conservan sus parámetros actuales. |
| Información Previa y Oferta | Se guardan por proyecto con el documento y se recuperan al volver a abrir los paneles. Se mantienen lectores compatibles con los documentos anteriores. Guardar actualiza el borrador; modificar una versión aprobada crea otra y conserva su origen. La Oferta admite cantidades mensuales/totales, descripciones, evidencias y observaciones. Las exportaciones leen lo guardado. |
| Revisión desde documento | Cada tarjeta aprobada, con formato recibido y proyecto sincronizado, permite crear un enlace privado para esa versión y copiarlo. Mantiene destinatario, vencimiento, permisos y validación del servidor. Crear/copiar no envía correos. |

Los documentos generados se materializan como archivos DOCX reales mediante el almacenamiento privado existente. Las ediciones generan otra ruta; los soportes adjuntados se conservan. El modo local conserva archivos pendientes y no los presenta como compartidos.

Comprobaciones ejecutadas sin datos operativos ni llamadas remotas:

- `npm run check:types`: TypeScript de la aplicación y de las funciones.
- `npm run test:technical`: motor, versiones, horas, permisos, exportaciones y formularios persistidos. Incluye 30 descargas HTML/XLSX/DOCX y el guardado de archivos generados.
- `npm run test:billing`: cálculo con horas reconocidas, tarifa pactada, identidad y errores de guardado.
- `node scripts/check-technical-db.cjs`: ocho migraciones en PostgreSQL aislado, horas parciales, exclusión de cobros duplicados, revisiones, permisos y archivos privados.
- Integridad ZIP/CRC y análisis XML de los 20 archivos Office nativos generados por las pruebas.
- `vite build --configLoader runner`: compilación de producción. Se usa el cargador de configuración runner para evitar la restricción de lectura de directorios superiores del entorno de ejecución.

Estas comprobaciones verifican el código local y el contrato de base de datos aislado. No acreditan despliegue ni ejecución contra Supabase remoto, correo real o sincronización con un dispositivo Flutter.
