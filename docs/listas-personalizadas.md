# Opciones reutilizables y revisión de presupuesto

## Crear y volver a usar

En campos con sugerencias, escribe el nuevo valor y sal del campo o pulsa Intro. El texto queda disponible para la misma cuenta y perfil. Se guarda como sugerencia aunque cierres el formulario sin guardar el registro. No incluyas datos personales en nombres de recursos o categorías.

En las listas de categorías de gastos, categorías de Bodega y unidades de medida, elige **+ Crear opción…**, escribe el nombre y pulsa **Guardar**. **Cancelar** mantiene la selección anterior. Se conservan los códigos de las opciones originales. Se ignoran espacios repetidos y diferencias de mayúsculas al comparar nombres.

| Dónde | Opciones personales |
| --- | --- |
| Lúdica y cotizador | Temática SST, nombre del recurso |
| Presupuesto y gastos | Categoría de presupuesto, grupo, nivel, turno, categoría del gasto |
| Directorio, inicio y Técnica | Tipo de empresa, tipo de servicio |
| Cotización y Técnica | ARL o convenio |
| Planeación y soportes | Concepto de gasto, formato de aseguradora |
| Bodega e inventario | Categoría de insumo, unidad de medida, ubicación, nombre del equipo, marca o modelo |
| Fichas y cuentas de cobro | Nombre de entidad bancaria |

Se conservan los límites de longitud de cada campo. Los nombres personales no crean registros empresariales, no reservan equipos ni cambian precios. Para que otros vean una empresa, un artículo o un servicio, guarda el registro correspondiente. Las categorías y unidades de artículos disponibles se incluyen también al crear o editar un insumo. En logística se muestran todas las coincidencias que devuelve el catálogo.

## Hojas de Técnica

En una columna de lista, selecciona **+ Crear opción…**, escribe el valor y pulsa **Añadir y usar**. La opción se incorpora a la columna y queda seleccionada en la celda. Guarda el módulo según el flujo de la hoja. Estas opciones pertenecen al proyecto y respetan sus permisos, versiones e historial. En el editor de columnas puedes modificar la lista separando las opciones con `|`. Se retiró el límite de 100 entradas. Se mantienen los límites técnicos de 65 536 caracteres por lista, 2000 por celda y el tamaño admitido para el documento.

Los estados, permisos, identidades, tipos de actividad vinculados con agenda, tipos de costo, tratamiento financiero, impuestos y tarifas mantienen sus reglas. Por ejemplo, usa **Otro equipo** y escribe el nombre y el modelo del dispositivo. El formato personalizado de una aseguradora sigue requiriendo el soporte externo al presentarlo.

## Presupuesto

El resumen enumera las partidas pendientes. **Completar** lleva al primer dato que falta y **Confirmar costo** acepta el estimado de una partida completa. Un costo sin calcular queda fuera del precio provisional. El resumen muestra los costos, el margen y el IVA cuando corresponde. **Confirmar presupuesto** aparece cuando las partidas y el total son válidos. Cualquier edición del presupuesto exige revisarlo de nuevo.

## Activación y comprobación

La web conserva las sugerencias personales en el navegador y sincroniza las altas con Supabase al entrar, al guardar y al recuperar la conexión. Si falla, el aviso permite reintentar. Si se borra el almacenamiento antes de sincronizar, se pierden las sugerencias pendientes. El simulador usa solo almacenamiento local separado.

Para la publicación, aplicar la migración `20261222000001_personal_options.sql`, actualizar las funciones que consumen `technicalModules.ts` y `technicalWorkflow.ts` y después publicar las interfaces. La función `sync_personal_options` verifica la identidad y el perfil activo en servidor. Solo admite los catálogos permitidos. Las altas viajan por lotes, sin límite fijo de entradas por catálogo personal.

La prueba `node scripts/check-budget-options.mjs` requiere Chrome y Playwright Core en `tmp/siggy-browser-test`. Usa un servidor simulado para comprobar el presupuesto, las opciones de columna, la recuperación y el aislamiento entre cuentas.
