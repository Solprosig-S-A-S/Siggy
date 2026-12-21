# Imágenes en la propuesta

## Referencias de Línea A

En el paso 3 del cotizador, en la salida metodológica completa, **Referencias** permite incorporar una ilustración propia o buscar una imagen en Wikimedia Commons. Solo se envía a Commons la consulta escrita. Evita nombres, direcciones y datos del servicio. El navegador consulta la API de Commons y descarga las miniaturas desde Wikimedia. Si la conexión falla sigue disponible la carga local.

El selector limita los resultados a imágenes compatibles con metadatos de dominio público, CC0, CC BY o CC BY-SA. Comprueba en la ficha original la autoría, la licencia y el contexto. Una imagen de referencia no se debe presentar como evidencia del servicio. Al incluirla se guarda la copia normalizada con su crédito en el nombre del recurso. La búsqueda por sí sola no guarda la foto.

**Elegir e insertar por tema** identifica palabras clave en el título, la temática y el objetivo dentro del navegador. Consulta Commons con una frase genérica de una lista cerrada y elige el primer resultado compatible que no se hubiera incluido. Si la temática no se reconoce, busca seguridad industrial. Revisa siempre la pertinencia visual. Se puede deshacer la inserción o buscar de forma manual.

El PDF metodológico sitúa por defecto cada referencia en una página adicional, con un crédito vinculado a la imagen. Se puede mover la imagen en el editor. Las referencias no se incluyen en el PDF económico. Word y PowerPoint incluyen créditos en la sección de referencias. La opción general **+ Imagen** conserva su comportamiento de diseño compartido entre salidas.

En el editor del documento, **+ Imagen** admite JPG, PNG y WebP. Puedes añadir hasta 40 imágenes y elegir su página. Las nuevas imágenes se seleccionan en la página activa; si cubren texto, el editor señala la superposición para ajustarlas.

Selecciona una imagen, arrástrala y cambia su tamaño desde la esquina o el campo de ancho. Se mantiene la proporción. Supr o **Eliminar** quitan la imagen; **Deshacer** la recupera mientras esté abierto el editor. Los cambios de posición se guardan en puntos de la página dentro de DocumentLayout, separados para la salida metodológica y la económica.

Los archivos normalizados siguen guardándose en cotizaciones.document_images. Las imágenes de versiones anteriores con anclas de sección siguen siendo compatibles; sus posiciones se convierten al componer las páginas. Mover una imagen no redistribuye los párrafos y los controles de edición no se imprimen.

Cada archivo de entrada admite hasta 10 MB. Se prepara sobre fondo blanco y con un máximo de 1400 píxeles en su lado mayor. El PDF incorpora el JPEG real como imagen vectorialmente posicionada, sin depender de una URL externa que pueda caducar.

Para persistencia compartida se requiere la migración existente 20261029000003_document_image_layout.sql. Para que los PDF enviados desde el servidor respeten el editor nuevo, despliega **render-pdf** actualizado. El detalle de controles, guardado y limitaciones de verificación está en [Editor del PDF](document-layout.md).
