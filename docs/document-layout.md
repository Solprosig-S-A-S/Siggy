# Editor y diseño del PDF

En el paso **Revisa tu propuesta**, la salida metodológica y la económica disponen de un editor por páginas. El diseño base utiliza papel blanco, cabecera discreta, márgenes uniformes, títulos en azul oscuro, texto legible y numeración. Los párrafos extensos continúan en páginas adicionales; las fases cortas del cronograma se mantienen agrupadas. El formato horizontal utiliza las dimensiones reales de la hoja, conservando tamaños de letra legibles.

## Redactar antes de confirmar el presupuesto

Pulsa **Generar borrador con Gemini** para preparar el documento y usa **Editar todo** o el editor visual para ajustarlo. Este borrador se conserva en el espacio de trabajo del navegador. La generación previa no confirma cifras ni emite una cotización. Tras confirmar el presupuesto, comprueba que el contenido corresponde a los recursos y pulsa **Vincular presupuesto y conservar documento** si aparece. Se conservan los textos editados y las imágenes sin volver a pedir la redacción. Los controles de aprobación, exportación y envío siguen vigentes.

## Herramientas de la propuesta por línea

En el documento metodológico completo, Lúdica y Técnica disponen de diseño, importación, imágenes, revisión y exportación. En Técnica, **Creatividad con IA** organiza el alcance, los insumos, el procedimiento y las evidencias. La revisión compartida comprueba el perfil activo y la línea de la cotización en el servidor mediante la migración `20261222000002_proposal_review_lines.sql`.

**Referencias → Mis fotos** guarda imágenes autorizadas en el navegador por cuenta y perfil. Al insertar una foto se crea una copia en la propuesta. Quitar la foto del álbum conserva esa copia. En Línea A se pueden asociar enlaces HTTPS directos a una experiencia compartida. El servidor de imágenes debe permitir la descarga desde SIGGY.

En **Banco de experiencias**, elige una propuesta aprobada, revisa y anonimiza la copia pedagógica, organiza etapas y confirma antes de guardar. **Cargar en Cotizador** inicia una propuesta con esa base. La IA recibe la metodología y las etapas al basarse en esa experiencia. Las coincidencias de frases con el catálogo, las actividades repetidas, los tiempos y los materiales sin cantidad generan sugerencias en **Revisar y exportar**. Son comprobaciones locales y requieren criterio profesional.

## Controles

Añade contenido directamente con **+ Texto**, **+ Imagen** y **+ Página**. La barra superior permite abrir **Referencias**, **Importar**, **Revisión en equipo** y **Revisar y exportar** en un clic. Haz doble clic para editar un texto. **Opciones de diseño** muestra los textos ocultos o restaura el diseño. Selecciona un objeto para bloquearlo, eliminarlo o deseleccionarlo. Con dos o más objetos aparecen las opciones de alineación.

### Herramientas integradas de Línea A

En el cotizador, abre **3. Documento**, selecciona la salida metodológica sin precios y deja **Detalle del documento** en **Completo**. Usa **Ampliar editor** si quieres más espacio. Estas herramientas aparecen en la barra del mismo documento y utilizan su panel de propiedades, sus versiones y sus controles de deshacer y rehacer.

1. Selecciona un bloque de la hoja y pulsa **Creatividad con IA**. Puedes cambiar la sección, el enfoque narrativo y la extensión, o escribir instrucciones adicionales. En una actividad, la IA propone el desarrollo sin cambiar su nombre, objetivo ni minutos. En objetivos específicos y requerimientos trabaja con la lista completa.
2. **Varias secciones en conjunto** solicita título, objetivos, metodología, resultados, logística y el desarrollo de las actividades. Las extensiones son orientativas. El modo **Guía completa** pide de 550 a 850 palabras para la metodología. Revisa los datos antes de aceptarlos.
3. Compara con el texto actual, edita la sugerencia y marca las secciones que quieras incorporar. La selección se aplica en un solo cambio. Si el borrador ha cambiado, vuelve a generar la sugerencia. Las sugerencias pendientes no se guardan en el documento. **Volver a formato** recupera los controles de diseño.
4. **Referencias** incorpora imágenes [con su procedencia](document-images.md). Revisa los créditos y la disposición de las páginas.
5. En **Revisar y exportar** comprueba los avisos y recorre las diapositivas. **Presentar** muestra la proyección sin notas. Usa las flechas, Inicio, Fin o los botones y sal con Escape. El DOCX contiene párrafos editables y cronograma en tabla. El PPTX de pantalla ancha utiliza extractos de los textos de la propuesta y conserva el desarrollo en las notas del presentador. Revisa las notas antes de compartir. Estos archivos se generan en el navegador sin otra consulta de IA. El PDF es la salida que respeta la posición exacta de los elementos.
6. En **Editar texto**, abre **Buscar y reemplazar en este texto**. El número indica las coincidencias literales en el bloque. Comprueba los cambios antes de pulsar **Aplicar texto** o Ctrl + Enter.

Las exportaciones editables requieren el documento completo, la matriz habilitada, un cronograma consistente y los textos visibles sin importes. No sustituyen la aceptación ni el envío de la cotización. Las descargas locales no representan versiones guardadas en el servidor.

El recorrido local de Chrome se ejecuta con `npm run test:proposal:studio` y requiere Chrome, Playwright Core en `tmp/siggy-browser-test` y Python. Utiliza respuestas de Gemini y Commons simuladas. Comprueba también `npm run test:images` para las dos salidas PDF. Para activar los cambios se requieren la web y el compilador compartido de las funciones que generan PDF. El editor reutiliza el gateway de Gemini configurado en el servidor.

### Creación y edición avanzada

En Lúdica, **Creatividad con IA** ofrece diez enfoques narrativos. **Diseñar experiencia completa** pide una propuesta coherente y una guía con apertura, pista, decisión, evidencia y cierre. Revisa las cifras, el alcance y cada apartado antes de aceptar. Los cuadros de la guía se agregan al final de la composición y se pueden editar con doble clic. La generación mantiene las horas y los nombres del cronograma existente. Al activar **Sugerir imagen de Wikimedia Commons** se muestra la consulta genérica antes de enviarla. La imagen se revisa junto al guion y puede descartarse sin perder el texto.

Los cronogramas largos se procesan en grupos de hasta doce actividades. Se indica el máximo de consultas antes de empezar. Las consultas siguientes reciben el contexto de la metodología y la actividad anterior. Puedes detener las consultas siguientes durante la generación. Cambiar de herramienta también detiene los grupos pendientes. Si una consulta falla, revisa los apartados recibidos. Nada se incorpora al borrador hasta pulsar **Aplicar**.

**Tres alternativas** trabaja con un apartado por consulta y permite escoger una opción. **Corregir ortografía y redacción** comprueba la secuencia de cifras y descarta la corrección si cambia. Esta comprobación no valida por sí sola el sentido de un texto. La revisión editorial no sustituye la verificación profesional.

**Diseño y tablas** adapta la tipografía y los títulos al volumen de contenido. El color puede elegirse a mano o extraerse localmente de un logotipo. Se oscurecen los colores demasiado claros para conservar el contraste. La redistribución es opcional. Conserva los elementos bloqueados y los contenidos ocultos. Comprueba posibles cruces de cuadros al terminar.

Se pueden agregar tablas de hasta 16 filas y 6 columnas, diagramas de hasta seis pasos, recuadros, flechas e indicadores. Una figura debe caber en una hoja. Las tablas se pueden iniciar con una copia de hasta 15 actividades. La copia es independiente del cronograma. Para editar, haz doble clic sobre el bloque. El documento y la presentación conservan tablas editables. La presentación crea formas para los pasos, flechas, recuadros e indicadores y añade una barra de tiempo a cada actividad. El documento los adapta a párrafos y listas.

En **Editar texto**, selecciona palabras del texto guardado y aplica negrita parcial, color, subrayado o resaltado. Puedes combinar marcas. **Quitar marcas del bloque** deja intacto el contenido. El formato se aplica a la hoja y el PDF. El documento conserva las marcas en títulos, párrafos principales y descripciones. Las plantillas conservan el color de marca sin transferir las selecciones entre clientes.

**Páginas** abre una tira de miniaturas. Arrástralas o usa los botones de desplazamiento. Este orden se aplica al editor y al PDF. El documento y la presentación conservan el orden lógico de los apartados. Los cambios de extensión pueden redistribuir los párrafos entre páginas, por lo que conviene comprobar las continuaciones al finalizar.

**Importar** abre DOCX o PPTX de hasta 20 MB en el navegador. Puedes seleccionar y corregir bloques, añadir tablas o sustituir un apartado. Las diapositivas se leen en el orden de la presentación. Las tablas largas se dividen y las irregulares se convierten en texto. Elige individualmente las imágenes JPG, PNG o WebP incrustadas, verifica sus derechos y completa su procedencia. Se excluyen estilos originales, macros, notas y vínculos externos. Se admiten hasta 40 cuadros adicionales y 40 imágenes por documento. Si se excede el espacio, desmarca bloques o imágenes antes de volver a importar.

### Revisión en equipo

Con las migraciones `20261221000004_proposal_review.sql` y `20261222000002_proposal_review_lines.sql`, guarda la cotización de tu línea en el servidor y usa **Revisión en equipo → Compartir versión guardada**. Cada revisión corresponde a la fecha de actualización del registro en Supabase. Pulsar de nuevo sin guardar otra versión no genera un duplicado. La operación ignora los cambios locales sin sincronizar. Los comentarios se vinculan a la versión y al bloque seleccionado. Pulsa **Actualizar** para ver cambios del equipo. Marcar un comentario como resuelto no aprueba la propuesta.

**Recuperar en el borrador** trae el contenido metodológico, el cronograma, la configuración visual y las imágenes. Se conserva la configuración comercial actual. Revisa las horas y el presupuesto antes de guardar de nuevo. La recuperación en el editor no reemplaza automáticamente la cotización guardada. El acceso se comprueba en servidor para cuentas activas de Lúdica, Operaciones y Gerencia con acceso a la línea. Este historial se mantiene separado del historial local y de las versiones comerciales.

### Composición de páginas

- Selecciona un texto o una imagen y arrástralo dentro de la hoja o hacia otra página. Las coordenadas X/Y y el selector de página permiten colocarlo con precisión.
- El selector **Elemento** permite elegir textos e imágenes aunque otro elemento los cubra.
- La esquina amplía o reduce el elemento. En los textos, el control lateral ajusta el ancho del cuadro y redistribuye las líneas.
- El panel de propiedades ofrece tamaño de letra de 7 a 42 puntos, fuente sans serif o serif, negrita, color, alineación e interlineado. El texto continúa en otra página si su contenido no cabe.
- Haz doble clic o pulsa **Editar texto** para cambiar contenido. Pulsa **Aplicar texto** para conservarlo; los datos del servicio y los importes calculados se cambian desde su configuración.
- **+ Texto** añade un cuadro libre. **+ Página** crea un cuadro en una página nueva. Los cuadros nuevos comienzan vacíos, sin textos de ejemplo que se impriman por accidente.
- **+ Imagen** incorpora JPG, PNG o WebP, normalizados como JPEG para el PDF. Las imágenes se pueden mover, redimensionar y eliminar. Su proporción se conserva.
- La rueda desplaza primero el documento. Al llegar a la primera o la última página, el resto del giro mueve la página del cotizador sin sacar el cursor del documento. En la vista ampliada, el fondo queda fijo.
- **Ampliar editor** abre una vista amplia. El zoom y las guías sirven para trabajar y no aparecen en el PDF.
- Flechas: mover un punto; Mayús + flecha: diez puntos; Supr: eliminar una imagen/cuadro adicional u ocultar un texto de la estructura. **Mostrar textos ocultos** los recupera.
- **Deshacer/Rehacer** conserva hasta veinte pasos mientras está abierto el editor. **Restaurar elemento** recupera un ajuste individual; **Restaurar diseño** recupera la composición automática sin borrar los textos adicionales ni las imágenes.

Los elementos se mantienen dentro del papel, con un borde de seguridad. La colocación manual permite solapamientos; el editor los señala para revisión. La cabecera y el pie conservan la identidad y referencia del documento. Si una posición manual ocupa esas zonas también se avisa del solapamiento.

## Guardado y exportación

La vista y el PDF vectorial utilizan el mismo cálculo de páginas, medidas de fuente, saltos de línea y coordenadas en `supabase/functions/_shared/documentLayout.ts`. Las fuentes estándar del PDF incluyen Helvetica y Times en regular y negrita, con codificación que conserva los caracteres españoles.

El borrador local conserva `DocumentLayout`, las imágenes y el contenido. Las cotizaciones guardan el diseño metodológico en `propuesta_tecnica_payload.document_layout`. Los cuadros exclusivos de la salida económica se guardan en `propuesta_economica_payload.document_layout_commercial`, que conserva los controles de acceso económicos existentes. El renderizado remoto reconstruye ambas partes. No hace falta añadir una columna de base de datos para estos ajustes.

El filtro de precios revisa también los cuadros libres del documento metodológico. Los importes de la propuesta económica siguen procediendo de la liquidación, independientemente de sus ajustes de diseño.

Para activar la versión enviada desde el servidor, despliega el frontend y la función **`render-pdf`** actualizados. La descarga local utiliza inmediatamente el compilador nuevo. Compilar `dist` no actualiza la revisión compartida que sirve `dist-review`.

## Verificación de esta entrega

Se compila TypeScript y el frontend y se renderizan PDF de revisión con salida metodológica, económica, horizontal, edición libre e imágenes, y contenido extenso. Se inspeccionan las páginas rasterizadas y los márgenes del texto.

La comprobación interactiva con el navegador quedó bloqueada por la revisión automática: no pudo verificar con suficiente confianza la URL de la ventana de Windows. Por ello no se da por comprobado el arrastre mediante interacción real de navegador en esta sesión.

## Inspiración automática en Línea A

El cotizador prepara ejemplos para Gemini desde **Ideas**, las alternativas de presupuesto, la propuesta metodológica y el editor al desarrollar una experiencia, una actividad o la metodología. No hay que adjuntar documentos ni elegir previamente una actividad. La corrección ortográfica conserva su tarea original.

SIGGY guarda 88 mecánicas adaptadas y 124 conjuntos pedagógicos. Un cálculo local aprende cuáles aparecen juntas. Cuenta una vez cada combinación distinta y reduce el peso de las actividades muy frecuentes. El tema y las instrucciones determinan la primera coincidencia. Para elegir una segunda, se consideran la afinidad aprendida y la pertinencia temática. Cuando faltan coincidencias se usan estrategias narrativas generales. La selección automática aporta hasta dos mecánicas sin sus títulos. La IA recibe instrucciones para crear situaciones nuevas, decisiones con consecuencias, variantes accesibles y un cierre aplicable al trabajo. Debe respetar el aforo, el espacio, el tiempo y los recursos confirmados.

La biblioteca funciona con ejemplos durante la generación. No hace un ajuste de los pesos de Gemini, no requiere recuperar los PDF y no aporta a la solicitud archivos, páginas, nombres de clientes ni importes de las propuestas históricas. Los datos de la cotización actual y las reglas de presupuesto se manejan por separado. El equipo debe revisar las sugerencias antes de ofrecerlas al cliente.

### Para orientar el resultado

- En **Propuesta metodológica → Biblioteca de experiencias** puedes buscar por actividad, tema o recurso. Elige hasta ocho actividades y cambia su orden. La selección manual sustituye a la automática y se conserva en el borrador.
- **Ocultar referencias previas de esta empresa** filtra el buscador si hay otras cotizaciones visibles del mismo NIT que registren selecciones y estén aprobadas por el líder, despachadas o auditadas. Una selección anterior no acredita ejecución.
- **Añadir al borrador** agrega las consignas a la metodología. Para cambiar también el cronograma, revisa los tiempos sugeridos y confirma la sustitución.
- **Descargar guía para revisión** prepara un texto local para que el equipo compruebe los recursos, los tiempos y las condiciones antes de facilitar la actividad.

Al ampliar la biblioteca, conserva los identificadores y el orden de los conjuntos de `src/data/experiences.ts` para mantener la compatibilidad con los códigos existentes. Comprueba los ejemplos mediante `node scripts/check-experience-library.mjs` y la interfaz mediante `npm.cmd run test:proposal:library`.
