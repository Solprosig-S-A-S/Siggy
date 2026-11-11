-- Permitir lectura anónima de inventario para el Cotizador y consulta de disponibilidad
DROP POLICY IF EXISTS inv_tech_read_anon ON public.inventario_tecnologico;
CREATE POLICY inv_tech_read_anon ON public.inventario_tecnologico
FOR SELECT TO anon
USING (true);

DROP POLICY IF EXISTS custodia_read_anon ON public.custodia_dispositivos;
CREATE POLICY custodia_read_anon ON public.custodia_dispositivos
FOR SELECT TO anon
USING (true);
