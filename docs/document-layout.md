# Editor y diseño del PDF

En el paso **Revisa tu propuesta**, la salida metodológica y la económica disponen de un editor por páginas. El diseño base utiliza papel blanco, cabecera discreta, márgenes uniformes, títulos en azul oscuro, texto legible y numeración. Los párrafos extensos continúan en páginas adicionales; las fases cortas del cronograma se mantienen agrupadas. El formato horizontal utiliza las dimensiones reales de la hoja, conservando tamaños de letra legibles.

## Controles

- Selecciona un texto o una imagen y arrástralo dentro de la hoja o hacia otra página. Las coordenadas X/Y y el selector de página permiten colocarlo con precisión.
- El selector **Elemento** permite elegir textos e imágenes aunque otro elemento los cubra.
- La esquina amplía o reduce el elemento. En los textos, el control lateral ajusta el ancho del cuadro y redistribuye las líneas.
- El panel de propiedades ofrece tamaño de letra de 7 a 42 puntos, fuente sans serif o serif, negrita, color, alineación e interlineado. El texto continúa en otra página si su contenido no cabe.
- Haz doble clic o pulsa **Editar texto** para cambiar contenido. Pulsa **Aplicar texto** para conservarlo; los datos del servicio y los importes calculados se cambian desde su configuración.
- **+ Texto** añade un cuadro libre. **+ Página** crea un cuadro en una página nueva. Los cuadros nuevos comienzan vacíos, sin textos de ejemplo que se impriman por accidente.
- **+ Imagen** incorpora JPG, PNG o WebP, normalizados como JPEG para el PDF. Las imágenes se pueden mover, redimensionar y eliminar. Su proporción se conserva.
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
