-- Migration: 20261107000003_pedidos_bodega_y_catalogo_insumos.sql
-- Description: Sistema de Catálogo Codificado de Bodega, Carrito de Requisición y Pedidos de Dotación para Actividades SST.

BEGIN;

-- 1. Ampliar insumos_catalogo con control de stock, ubicación y código QR
ALTER TABLE public.insumos_catalogo ADD COLUMN IF NOT EXISTS stock_actual INTEGER NOT NULL DEFAULT 50;
ALTER TABLE public.insumos_catalogo ADD COLUMN IF NOT EXISTS ubicacion_bodega VARCHAR(100) DEFAULT 'Bodega Central Cartagena - Estante A';
ALTER TABLE public.insumos_catalogo ADD COLUMN IF NOT EXISTS es_retornable BOOLEAN NOT NULL DEFAULT TRUE;
ALTER TABLE public.insumos_catalogo ADD COLUMN IF NOT EXISTS codigo_barras_qr TEXT;
ALTER TABLE public.insumos_catalogo ADD COLUMN IF NOT EXISTS descripcion TEXT;

-- 2. Poblar Catálogo Maestro con Códigos SKU Oficiales de Solprosig SST
INSERT INTO public.insumos_catalogo (
    sku, nombre_insumo, categoria, unidad_medida, costo_unitario,
    proveedor_principal, proveedor_contacto_pedido, stock_actual, stock_seguridad,
    ubicacion_bodega, es_retornable, codigo_barras_qr, descripcion
) VALUES
-- Dispositivos Tecnológicos y Simuladores
('ACT-VR-QUEST3', 'Visor Realidad Virtual Meta Quest 3 Inmersivo SST', 'TECNOLOGIA', 'UNIDAD', 3200000, 'Meta Colombia Tech', 'ventas@solprosig.com', 4, 1, 'Bodega Tech - Armario Seguridad 1', TRUE, 'QR-ACT-VR-QUEST3', 'Visor VR de alta fidelidad con apps de simulación de alturas, espacios confinados y riesgos químicos.'),
('ACT-TAB-S9', 'Tablet Samsung Galaxy Tab S9 FE Evaluación Digital', 'TECNOLOGIA', 'UNIDAD', 1850000, 'Samsung B2B', 'contacto@samsungb2b.co', 3, 1, 'Bodega Tech - Armario Seguridad 2', TRUE, 'QR-ACT-TAB-S9', 'Tablet 10.9 pulgadas para toma de asistencias biométricas, evaluaciones de riesgo psicosocial y encuestas.'),
('EQ-PRO-01', 'Proyector Epson BrightLink HD 3600lm + Telón Portátil', 'AUDIOVISUAL', 'KIT', 2400000, 'Epson Colombia', 'proyeccion@epson.com.co', 2, 1, 'Bodega Audiovisual - Estante B1', TRUE, 'QR-EQ-PRO-01', 'Proyector de alta luminosidad con cableado HDMI 15m, trípode y telón retráctil 100 pulgadas.'),
('EQ-SON-01', 'Sonómetro Integrador Tipo 2 ONAC con Calibrador Acústico', 'MEDICION_HIGIENE', 'UNIDAD', 4500000, 'Instrumentación Ambiental S.A.S.', 'soporte@instambientales.com', 2, 1, 'Laboratorio Higiene - Estuche Rígido 1', TRUE, 'QR-EQ-SON-01', 'Sonómetro clase 2 con calibrador acústico 94/114 dB para evaluaciones ocupacionales de ruido.'),
('EQ-LUX-01', 'Luxómetro Digital Profesional Rango 0-200.000 Lux', 'MEDICION_HIGIENE', 'UNIDAD', 1200000, 'Instrumentación Ambiental S.A.S.', 'soporte@instambientales.com', 2, 1, 'Laboratorio Higiene - Estuche Rígido 2', TRUE, 'QR-EQ-LUX-01', 'Medidor de iluminancia de alta precisión para inspección de puestos de trabajo y bodegas.'),

-- Kits Lúdicos y de Capacitación Práctica
('KIT-ALT-01', 'Kit Simulador Trabajo en Alturas (Arnés + Línea + Mosquetones)', 'MATERIAL_LUDICO', 'KIT', 1100000, 'Dotaciones Industriales del Caribe', 'comercial@dotacionescaribe.com', 5, 2, 'Bodega Lúdica - Módulo A1', TRUE, 'QR-KIT-ALT-01', 'Kit demostrativo con arnés multipropósito certificado ANSI, línea de vida con absorbedor de impacto y conectores.'),
('KIT-ERG-01', 'Kit Pausas Activas Biomecánicas (Bandas, Mancuernas, Balón)', 'MATERIAL_LUDICO', 'KIT', 350000, 'Fitness & Salud Laboral', 'pedidos@saludlaboral.com', 12, 3, 'Bodega Lúdica - Módulo A2', TRUE, 'QR-KIT-ERG-01', 'Set de 10 bandas elásticas theraband, 6 pelotas antiestrés ergonómicas y par de mancuernas de vinilo.'),
('KIT-PRI-01', 'Botiquín Táctico Trauma Tipo B + Camilla Rígida Pediátrica/Adulto', 'BRIGADA_EMERGENCIA', 'KIT', 850000, 'Emergencias y Rescate S.A.S.', 'rescate@emergencias.com.co', 6, 2, 'Bodega Emergencias - Estante C1', TRUE, 'QR-KIT-PRI-01', 'Botiquín reglamentario con inmovilizadores cervicales, apósitos estériles, tensiómetro, oxímetro y camilla.'),
('KIT-EXT-01', 'Kit Práctico Extintores de Entrenamiento (Agua + CO2)', 'BRIGADA_EMERGENCIA', 'KIT', 620000, 'Seguridad Contra Incendios Cartagena', 'ventas@incendioscartagena.com', 4, 1, 'Patio Operativo - Estación Extintores', TRUE, 'QR-KIT-EXT-01', 'Extintores presurizados recargables para simulacros de combate de conatos de incendio.'),

-- Elementos de Delimitación y EPP de Campo
('MAT-CON-01', 'Juego de 10 Conos de Tráfico Reflectivos 70cm Seguridad Vial', 'SEGURIDAD_VIAL', 'SET', 280000, 'Señalización Vial Bolívar', 'ventas@vialbolivar.com', 8, 2, 'Bodega Señalización - Piso Zona D', TRUE, 'QR-MAT-CON-01', 'Conos flexibles de alta visibilidad con doble banda reflectiva grado ingeniería.'),
('MAT-CHL-01', 'Chalecos Reflectivos Alta Visibilidad Tipo Brigadista (Pack x10)', 'DOTACION_EPP', 'PAQUETE', 180000, 'Dotaciones Industriales del Caribe', 'comercial@dotacionescaribe.com', 15, 3, 'Bodega EPP - Gaveta 3', TRUE, 'QR-MAT-CHL-01', 'Chalecos de seguridad naranja/verde neón con cintas reflectivas 3M y bolsillo porta-carnet.'),
('MAT-CAS-01', 'Cascos de Seguridad Dieléctricos Tipo II con Barboquejo (Pack x5)', 'DOTACION_EPP', 'PAQUETE', 220000, 'Dotaciones Industriales del Caribe', 'comercial@dotacionescaribe.com', 10, 2, 'Bodega EPP - Gaveta 4', TRUE, 'QR-MAT-CAS-01', 'Cascos ergonómicos con suspensión tipo ratchet de 4 puntos y barboquejo elástico.'),

-- Consumibles y Papelería de Campo
('INS-MAR-01', 'Caja Marcadores Borrables Punta Biselada + Borrador Acrílico', 'CONSUMIBLE', 'CAJA', 45000, 'Papelería Escolar y Técnica', 'ventas@papeleriacartagena.com', 35, 10, 'Bodega Consumibles - Estante E1', FALSE, 'QR-INS-MAR-01', 'Caja por 12 marcadores borrables recargables 4 colores (negro, azul, rojo, verde).'),
('INS-BAL-01', 'Bolsa de 100 Globos R9 Látex para Dinámicas de Relajación', 'CONSUMIBLE', 'BOLSA', 32000, 'Distribuidora Lúdica del Norte', 'pedidos@ludicanorte.com', 40, 15, 'Bodega Consumibles - Estante E2', FALSE, 'QR-INS-BAL-01', 'Globos resistentes para ejercicios respiratorios, trabajo en equipo y lúdica de clima organizacional.'),
('INS-STI-01', 'Rollo x500 Stickers Adhesivos "Líder SST Certificado"', 'CONSUMIBLE', 'ROLLO', 75000, 'Artes Gráficas Modernas', 'produccion@graficasmodernas.com', 25, 5, 'Bodega Consumibles - Gaveta 1', FALSE, 'QR-INS-STI-01', 'Insignias adhesivas laminadas para premiar la participación en talleres de prevención.'),
('INS-HID-01', 'Termo Dispensador 20L + 200 Vasos Cónicos Biodegradables', 'CONSUMIBLE', 'KIT', 120000, 'Soluciones Eco Caribe', 'eco@solucionescaribe.com', 20, 5, 'Bodega Cafetería - Zona F', FALSE, 'QR-INS-HID-01', 'Kit de hidratación segura para jornadas lúdicas al aire libre bajo clima de Cartagena.')
ON CONFLICT (sku) DO UPDATE SET
    nombre_insumo = EXCLUDED.nombre_insumo,
    categoria = EXCLUDED.categoria,
    stock_actual = EXCLUDED.stock_actual,
    ubicacion_bodega = EXCLUDED.ubicacion_bodega,
    es_retornable = EXCLUDED.es_retornable,
    codigo_barras_qr = EXCLUDED.codigo_barras_qr,
    descripcion = EXCLUDED.descripcion;

-- 3. Tabla Principal de Pedidos y Requisiciones de Bodega
CREATE TABLE IF NOT EXISTS public.pedidos_bodega_actividad (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    numero_pedido TEXT UNIQUE NOT NULL,
    event_id UUID REFERENCES public.calendar_events(id) ON DELETE SET NULL,
    consecutivo_siggy TEXT,
    facilitador_id UUID REFERENCES public.facilitadores(id) ON DELETE SET NULL,
    facilitador_nombre TEXT NOT NULL,
    empresa_cliente TEXT NOT NULL DEFAULT 'Cliente Solprosig',
    actividad_titulo TEXT NOT NULL,
    fecha_actividad TIMESTAMPTZ NOT NULL DEFAULT now(),
    estado_pedido TEXT NOT NULL DEFAULT 'SOLICITADO' CHECK (estado_pedido IN (
        'CARRITO_BORRADOR',
        'SOLICITADO',
        'DESPACHADO_BODEGA',
        'EN_CAMPO',
        'DEVUELTO_COMPLETO',
        'NOVEDAD_PENDIENTE',
        'CANCELADO'
    )),
    items_pedido JSONB NOT NULL DEFAULT '[]'::jsonb,
    total_items_planeados INTEGER NOT NULL DEFAULT 0,
    total_items_despachados INTEGER NOT NULL DEFAULT 0,
    total_items_devueltos INTEGER NOT NULL DEFAULT 0,
    responsable_bodega TEXT DEFAULT 'Samuel Henríquez (Operaciones)',
    fecha_despacho TIMESTAMPTZ,
    fecha_devolucion TIMESTAMPTZ,
    observaciones TEXT,
    codigo_qr_remision TEXT,
    creado_en TIMESTAMPTZ NOT NULL DEFAULT now(),
    actualizado_en TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_pedidos_bodega_event ON public.pedidos_bodega_actividad(event_id);
CREATE INDEX IF NOT EXISTS idx_pedidos_bodega_siggy ON public.pedidos_bodega_actividad(consecutivo_siggy);
CREATE INDEX IF NOT EXISTS idx_pedidos_bodega_estado ON public.pedidos_bodega_actividad(estado_pedido);

-- 4. Permisos universales para sincronización instantánea
GRANT ALL ON TABLE public.insumos_catalogo TO anon, authenticated, service_role;
GRANT ALL ON TABLE public.pedidos_bodega_actividad TO anon, authenticated, service_role;

ALTER TABLE public.insumos_catalogo ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "allow_all_insumos_catalogo" ON public.insumos_catalogo;
CREATE POLICY "allow_all_insumos_catalogo" ON public.insumos_catalogo
  FOR ALL TO anon, authenticated, service_role
  USING (true) WITH CHECK (true);

ALTER TABLE public.pedidos_bodega_actividad ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "allow_all_pedidos_bodega" ON public.pedidos_bodega_actividad;
CREATE POLICY "allow_all_pedidos_bodega" ON public.pedidos_bodega_actividad
  FOR ALL TO anon, authenticated, service_role
  USING (true) WITH CHECK (true);

-- 5. Publicación en Realtime para streaming simultáneo
DO $$
BEGIN
  BEGIN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.insumos_catalogo;
  EXCEPTION WHEN duplicate_object THEN END;
  BEGIN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.pedidos_bodega_actividad;
  EXCEPTION WHEN duplicate_object THEN END;
END $$;

COMMIT;
