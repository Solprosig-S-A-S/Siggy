BEGIN;

-- Keep the original RPC for older clients. Only the printable identifier
-- is added to the existing projection, never stock, costs or internal notes.
CREATE FUNCTION public.get_facilitator_material_catalog_qr()
RETURNS TABLE(sku text, nombre_insumo text, categoria text, unidad_medida text,
              es_retornable boolean, ubicacion_bodega text, codigo_barras_qr text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT m.sku,m.nombre_insumo,m.categoria,m.unidad_medida,m.es_retornable,
         m.ubicacion_bodega,c.codigo_barras_qr::text
    FROM public.get_facilitator_material_catalog() m
    JOIN public.insumos_catalogo c ON c.sku=m.sku AND c.activo
   WHERE public.current_app_role() IS NOT NULL
   ORDER BY m.nombre_insumo,m.sku;
$$;
REVOKE ALL ON FUNCTION public.get_facilitator_material_catalog_qr() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_facilitator_material_catalog_qr() TO authenticated;

COMMIT;
