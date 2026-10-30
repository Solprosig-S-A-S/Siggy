# Imágenes en la propuesta

En el editor del documento, **+ Imagen** admite JPG, PNG y WebP. Puedes añadir hasta 40 imágenes y elegir su página. Las nuevas imágenes se seleccionan en la página activa; si cubren texto, el editor señala la superposición para ajustarlas.

Selecciona una imagen, arrástrala y cambia su tamaño desde la esquina o el campo de ancho. Se mantiene la proporción. Supr o **Eliminar** quitan la imagen; **Deshacer** la recupera mientras esté abierto el editor. Los cambios de posición se guardan en puntos de la página dentro de DocumentLayout, separados para la salida metodológica y la económica.

Los archivos normalizados siguen guardándose en cotizaciones.document_images. Las imágenes de versiones anteriores con anclas de sección siguen siendo compatibles; sus posiciones se convierten al componer las páginas. Mover una imagen no redistribuye los párrafos y los controles de edición no se imprimen.

Cada archivo de entrada admite hasta 10 MB. Se prepara sobre fondo blanco y con un máximo de 1400 píxeles en su lado mayor. El PDF incorpora el JPEG real como imagen vectorialmente posicionada, sin depender de una URL externa que pueda caducar.

Para persistencia compartida se requiere la migración existente 20261029000003_document_image_layout.sql. Para que los PDF enviados desde el servidor respeten el editor nuevo, despliega **render-pdf** actualizado. El detalle de controles, guardado y limitaciones de verificación está en [Editor del PDF](document-layout.md).
