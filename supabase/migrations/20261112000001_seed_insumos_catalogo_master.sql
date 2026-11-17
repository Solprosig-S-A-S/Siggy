-- Migration: 20261112000001_seed_insumos_catalogo_master.sql
-- Description: Catálogo Maestro Homologado de Insumos, Equipos de Medición y Kits en Bodega Solprosig SST.

BEGIN;
-- 1. Asegurar políticas de lectura para authenticated y anon
DROP POLICY IF EXISTS "insumos_catalogo_public_select" ON public.insumos_catalogo;
CREATE POLICY "insumos_catalogo_public_select" ON public.insumos_catalogo
  FOR SELECT TO anon, authenticated, service_role
  USING (true);
-- 2. Insertar o actualizar el catálogo maestro oficial completo
INSERT INTO public.insumos_catalogo (
    sku, nombre_insumo, categoria, unidad_medida, costo_unitario,
    proveedor_principal, proveedor_contacto_pedido, stock_actual, stock_seguridad,
    ubicacion_bodega, es_retornable, codigo_barras_qr, descripcion, activo
) VALUES
-- 1. Dispositivos Tecnológicos e Inmersivos (Ambas Líneas)
('ACT-VR-QUEST3', 'Visor Realidad Virtual Meta Quest 3 Inmersivo SST', 'TECNOLOGIA', 'UNIDAD', 3200000, 'Meta Colombia Tech', 'ventas@solprosig.com', 4, 1, 'Bodega Tech - Armario Seguridad 1', TRUE, 'QR-ACT-VR-QUEST3', 'Visor VR de alta resolución con simulaciones inmersivas de trabajo en alturas, espacios confinados, riesgo eléctrico y evacuación de incendios.', TRUE),
('ACT-TAB-S9', 'Tablet Samsung Galaxy Tab S9 FE Evaluación Digital', 'TECNOLOGIA', 'UNIDAD', 1850000, 'Samsung B2B Colombia', 'contacto@samsungb2b.co', 6, 2, 'Bodega Tech - Armario Seguridad 2', TRUE, 'QR-ACT-TAB-S9', 'Tablet para toma de asistencia biométrica en campo, encuestas de clima de seguridad, evaluaciones de riesgo psicosocial y firmas digitales.', TRUE),
('EQ-PRO-01', 'Proyector Epson BrightLink HD 3600lm + Telón Portátil 100"', 'AUDIOVISUAL', 'KIT', 2400000, 'Epson Colombia', 'proyeccion@epson.com.co', 3, 1, 'Bodega Audiovisual - Estante B1', TRUE, 'QR-EQ-PRO-01', 'Proyector HD de alto brillo para auditorios y salones de capacitación con telón retráctil, trípode reforzado y cables HDMI extendidos.', TRUE),

-- 2. Equipos de Medición y Consultoría Técnica (Línea B · Técnica SST)
('EQ-SON-01', 'Sonómetro Integrador Tipo 2 con Calibrador Acústico ONAC', 'MEDICION_TECNICA', 'UNIDAD', 4500000, 'Instrumentación Ambiental S.A.S.', 'soporte@instambientales.com', 2, 1, 'Laboratorio Técnico - Estuche Rígido 1', TRUE, 'QR-EQ-SON-01', 'Sonómetro integrador de precisión clase 2 con calibrador acústico 94/114 dB para sonometrías, dosimetrías y estudios de ruido ocupacional con informe técnico normativo.', TRUE),
('EQ-LUX-01', 'Luxómetro Digital Profesional Rango 0-200.000 Lux', 'MEDICION_TECNICA', 'UNIDAD', 1200000, 'Instrumentación Ambiental S.A.S.', 'soporte@instambientales.com', 3, 1, 'Laboratorio Técnico - Estuche Rígido 2', TRUE, 'QR-EQ-LUX-01', 'Medidor digital de niveles de iluminación y confort visual para puestos de trabajo en oficinas, plantas de producción y bodegas industriales según RETILAP y Res. 2400.', TRUE),
('EQ-GAS-01', 'Detector Multigas Portátil 4 Gases (O2, LEL, CO, H2S) Certificado', 'MEDICION_TECNICA', 'UNIDAD', 3800000, 'Seguridad Industrial & Detección', 'gases@seguridadindustrial.co', 2, 1, 'Laboratorio Técnico - Maletín Especial 3', TRUE, 'QR-EQ-GAS-01', 'Monitor de gases para permiso de entrada y trabajo seguro en espacios confinados con alarma sonora, visual y vibratoria homologada.', TRUE),
('EQ-TER-01', 'Monitor de Confort y Estrés Térmico TGBH / WBGT con Trípode', 'MEDICION_TECNICA', 'UNIDAD', 3100000, 'Instrumentación Ambiental S.A.S.', 'soporte@instambientales.com', 2, 1, 'Laboratorio Técnico - Estuche Rígido 4', TRUE, 'QR-EQ-TER-01', 'Equipo de medición de índice de calor WBGT para evaluación ergonómica y ambiental de estrés térmico en trabajadores expuestos a altas temperaturas en el Caribe.', TRUE),

-- 3. Kits Lúdicos y Material de Dinámica (Línea A · Lúdica y Vivencial)
('KIT-ALT-01', 'Kit Simulador Trabajo en Alturas (Arnés + Línea + Mosquetones)', 'MATERIAL_LUDICO', 'KIT', 1100000, 'Dotaciones Industriales del Caribe', 'comercial@dotacionescaribe.com', 5, 2, 'Bodega Lúdica - Módulo A1', TRUE, 'QR-KIT-ALT-01', 'Kit demostrativo y práctico con arnés multipropósito certificado ANSI, línea de vida con absorbedor de impacto y conectores de anclaje para dinámicas vivenciales.', TRUE),
('KIT-ERG-01', 'Kit Pausas Activas Biomecánicas (Bandas, Mancuernas, Pelotas Antiestrés)', 'MATERIAL_LUDICO', 'KIT', 350000, 'Fitness & Salud Laboral', 'pedidos@saludlaboral.com', 14, 3, 'Bodega Lúdica - Módulo A2', TRUE, 'QR-KIT-ERG-01', 'Set completo para talleres de ergonomía e higiene postural con 10 bandas elásticas Theraband de resistencia graduada, pelotas antiestrés y mancuernas de vinilo.', TRUE),
('KIT-PRI-01', 'Botiquín Táctico Brigadista Tipo B + Camilla Rígida Pediátrica/Adulto', 'BRIGADA_EMERGENCIA', 'KIT', 850000, 'Emergencias y Rescate S.A.S.', 'rescate@emergencias.com.co', 6, 2, 'Bodega Emergencias - Estante C1', TRUE, 'QR-KIT-PRI-01', 'Botiquín reglamentario según Resolución 0705 con inmovilizadores cervicales, férulas moldeables, apósitos estériles, tensiómetro, oxímetro y camilla plástica de rescate.', TRUE),
('KIT-EXT-01', 'Kit Extintores de Entrenamiento Práctico (Agua + CO2 Presurizados)', 'BRIGADA_EMERGENCIA', 'KIT', 620000, 'Seguridad Contra Incendios Cartagena', 'ventas@incendioscartagena.com', 5, 1, 'Patio Operativo - Estación Extintores', TRUE, 'QR-KIT-EXT-01', 'Extintores recargables presurizados para simulacros reales de combate de conatos de fuego y uso del extintor con trabajadores.', TRUE),
('KIT-VIAL-01', 'Kit Circuito Seguridad Vial y Reflejos (Simulador Fatiga + Señales)', 'SEGURIDAD_VIAL', 'KIT', 520000, 'Señalización Vial Bolívar', 'ventas@vialbolivar.com', 6, 2, 'Bodega Lúdica - Módulo A3', TRUE, 'QR-KIT-VIAL-01', 'Gafas de simulación de fatiga/somnolencia, tarjetas de dilemas viales, señales reglamentarias portátiles y tapete de circuito vial.', TRUE),
('KIT-LOTO-01', 'Kit Bloqueo y Etiquetado LOTO Demostrativo (Candados, Aldabas, Tarjetas)', 'MATERIAL_LUDICO', 'KIT', 480000, 'Dotaciones Industriales del Caribe', 'comercial@dotacionescaribe.com', 6, 2, 'Bodega Lúdica - Módulo A4', TRUE, 'QR-KIT-LOTO-01', 'Estación didáctica de bloqueo de energías peligrosas con candados dieléctricos, tarjetas de advertencia y pinzas múltiples.', TRUE),
('KIT-JENGA-01', 'Torre Jenga Gigante SST de Decisiones y Autocuidado', 'MATERIAL_LUDICO', 'KIT', 280000, 'Maderas & Juegos Pedagógicos', 'juegos@pedagogicos.co', 8, 2, 'Bodega Lúdica - Módulo A5', TRUE, 'QR-KIT-JENGA-01', 'Torre de madera de 1.2m con bloques grabados con preguntas y dilemas de seguridad para dinámicas de trabajo en equipo.', TRUE),
('KIT-SST-GENERAL', 'Kit Metodológico Maestro SST (Dinámicas Grupales y Liderazgo)', 'MATERIAL_LUDICO', 'KIT', 390000, 'Solprosig Operaciones', 'operaciones@solprosig.com', 10, 3, 'Bodega Lúdica - Módulo A6', TRUE, 'QR-KIT-SST-GENERAL', 'Maletín maestro del facilitador con dinámicas rompehielos, cuerdas de telaraña, pelotas de integración y tarjetas reflexivas.', TRUE),

-- 4. Delimitación, Señalización y EPP (Línea A y B)
('MAT-CON-01', 'Juego de 10 Conos de Tráfico Reflectivos 70cm Seguridad Vial', 'SEGURIDAD_VIAL', 'SET', 280000, 'Señalización Vial Bolívar', 'ventas@vialbolivar.com', 8, 2, 'Bodega Señalización - Piso Zona D', TRUE, 'QR-MAT-CON-01', 'Conos flexibles de alta visibilidad con doble banda reflectiva grado ingeniería para delimitación de áreas operativas.', TRUE),
('MAT-CHL-01', 'Chalecos Reflectivos Alta Visibilidad Tipo Brigadista (Pack x10)', 'DOTACION_EPP', 'PAQUETE', 180000, 'Dotaciones Industriales del Caribe', 'comercial@dotacionescaribe.com', 15, 3, 'Bodega EPP - Gaveta 3', TRUE, 'QR-MAT-CHL-01', 'Chalecos de seguridad naranja y verde neón con cintas reflectivas 3M y bolsillo porta-carnet.', TRUE),
('MAT-CAS-01', 'Cascos de Seguridad Dieléctricos Tipo II con Barboquejo (Pack x5)', 'DOTACION_EPP', 'PAQUETE', 220000, 'Dotaciones Industriales del Caribe', 'comercial@dotacionescaribe.com', 12, 2, 'Bodega EPP - Gaveta 4', TRUE, 'QR-MAT-CAS-01', 'Cascos de protección industrial dieléctricos certificados con suspensión tipo ratchet de 4 puntos y barboquejo elástico.', TRUE),
('MAT-CIN-01', 'Cinta de Demarcación Perimetral Peligro No Pase Rollo 500m', 'DOTACION_EPP', 'ROLLO', 65000, 'Dotaciones Industriales del Caribe', 'comercial@dotacionescaribe.com', 22, 5, 'Bodega Señalización - Estante D2', FALSE, 'QR-MAT-CIN-01', 'Cinta perimetral amarilla/negra de polietileno resistente para acordonamiento de áreas de riesgo.', TRUE),

-- 5. Consumibles y Papelería de Campo (Línea A · Operativa)
('INS-MAR-01', 'Caja Marcadores Borrables Punta Biselada (x12) + Borrador Acrílico', 'CONSUMIBLE', 'CAJA', 45000, 'Papelería Escolar y Técnica', 'ventas@papeleriacartagena.com', 35, 10, 'Bodega Consumibles - Estante E1', FALSE, 'QR-INS-MAR-01', 'Marcadores de bajo olor para tableros acrílicos en 4 colores surtidos con borrador magnético.', TRUE),
('INS-BAL-01', 'Bolsa de 100 Globos R9 Látex para Dinámicas de Relajación y Clima', 'CONSUMIBLE', 'BOLSA', 32000, 'Distribuidora Lúdica del Norte', 'pedidos@ludicanorte.com', 40, 15, 'Bodega Consumibles - Estante E2', FALSE, 'QR-INS-BAL-01', 'Globos de látex biodegradables para dinámicas de respiración consciente, confianza grupal y gestión del estrés.', TRUE),
('INS-STI-01', 'Rollo x500 Stickers Adhesivos Laminados Líder SST Certificado', 'CONSUMIBLE', 'ROLLO', 75000, 'Artes Gráficas Modernas', 'produccion@graficasmodernas.com', 25, 5, 'Bodega Consumibles - Gaveta 1', FALSE, 'QR-INS-STI-01', 'Insignias adhesivas con acabado brillante para reconocer la participación en los talleres.', TRUE),
('INS-HID-01', 'Termo Dispensador 20L + 200 Vasos Cónicos Biodegradables', 'CONSUMIBLE', 'KIT', 120000, 'Soluciones Eco Caribe', 'eco@solucionescaribe.com', 20, 5, 'Bodega Cafetería - Zona F', FALSE, 'QR-INS-HID-01', 'Kit de hidratación segura para actividades de campo y pausas activas al aire libre.', TRUE),
('INS-PAP-01', 'Resma Papel Bond Carta + 30 Tablas con Gancho para Evaluaciones', 'CONSUMIBLE', 'SET', 95000, 'Papelería Escolar y Técnica', 'ventas@papeleriacartagena.com', 18, 4, 'Bodega Consumibles - Estante E3', FALSE, 'QR-INS-PAP-01', 'Tablas acrílicas portapapeles con gancho y resma para llenado de formatos físicos y actas de asistencia.', TRUE)
ON CONFLICT (sku) DO UPDATE SET
    nombre_insumo = EXCLUDED.nombre_insumo,
    categoria = EXCLUDED.categoria,
    unidad_medida = EXCLUDED.unidad_medida,
    costo_unitario = EXCLUDED.costo_unitario,
    stock_actual = EXCLUDED.stock_actual,
    stock_seguridad = EXCLUDED.stock_seguridad,
    ubicacion_bodega = EXCLUDED.ubicacion_bodega,
    es_retornable = EXCLUDED.es_retornable,
    codigo_barras_qr = EXCLUDED.codigo_barras_qr,
    descripcion = EXCLUDED.descripcion,
    activo = TRUE;
COMMIT;
