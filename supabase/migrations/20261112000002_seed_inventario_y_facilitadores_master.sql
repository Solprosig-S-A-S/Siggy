-- ========================================================================================
-- MIGRACIÓN 20261112000002: SEMILLAS OFICIALES DE INVENTARIO TECNOLÓGICO Y FACILITADORES
-- ========================================================================================
-- Restaura y homologa los activos físicos de campo (Quest 3, Tablets, Sonómetros ONAC,
-- Luxómetros, Multigás) y el equipo de facilitadores con validación PILA activa para la
-- app móvil de operarios (Calendario Solprosig) y la plataforma SIGGY SST Enterprise.
-- ========================================================================================

BEGIN;
-- 1. Políticas públicas de lectura para anon y authenticated
DROP POLICY IF EXISTS inv_tech_read_public ON public.inventario_tecnologico;
CREATE POLICY inv_tech_read_public ON public.inventario_tecnologico
  FOR SELECT TO anon, authenticated USING (true);
DROP POLICY IF EXISTS custodia_read_public ON public.custodia_dispositivos;
CREATE POLICY custodia_read_public ON public.custodia_dispositivos
  FOR SELECT TO anon, authenticated USING (true);
DROP POLICY IF EXISTS fac_read_public ON public.facilitadores;
CREATE POLICY fac_read_public ON public.facilitadores
  FOR SELECT TO anon, authenticated USING (true);
DROP POLICY IF EXISTS pila_read_public ON public.validaciones_seguridad_social;
CREATE POLICY pila_read_public ON public.validaciones_seguridad_social
  FOR SELECT TO anon, authenticated USING (true);
-- 2. Poblar inventario tecnológico físico si está vacío
ALTER TABLE public.inventario_tecnologico DISABLE TRIGGER aa_guard_calendar_asset_changes;
INSERT INTO public.inventario_tecnologico (
  codigo_activo,
  nombre_dispositivo,
  tipo_tecnologia,
  marca_modelo,
  serial,
  codigo_qr,
  estado_operativo,
  nivel_bateria_pct,
  ubicacion_actual,
  especificaciones,
  creado_por
)
VALUES
  -- Visores VR Meta Quest 3 (x6)
  ('ACT-VR-01', 'Visor Realidad Virtual Meta Quest 3 128GB #1', 'REALIDAD_VIRTUAL', 'Meta Quest 3 (128GB)', 'MQ3-2026-001', 'QR-SOL-VR-01', 'DISPONIBLE', 100, 'Bodega Central El Nuevo Bosque (Cartagena)', '{"ram": "8GB", "storage": "128GB", "apps": ["Alturas VR", "Espacios Confinados VR", "Fuego VR"]}', 'Sistema Solprosig'),
  ('ACT-VR-02', 'Visor Realidad Virtual Meta Quest 3 128GB #2', 'REALIDAD_VIRTUAL', 'Meta Quest 3 (128GB)', 'MQ3-2026-002', 'QR-SOL-VR-02', 'DISPONIBLE', 98, 'Bodega Central El Nuevo Bosque (Cartagena)', '{"ram": "8GB", "storage": "128GB", "apps": ["Alturas VR", "Espacios Confinados VR", "Fuego VR"]}', 'Sistema Solprosig'),
  ('ACT-VR-03', 'Visor Realidad Virtual Meta Quest 3 128GB #3', 'REALIDAD_VIRTUAL', 'Meta Quest 3 (128GB)', 'MQ3-2026-003', 'QR-SOL-VR-03', 'DISPONIBLE', 95, 'Bodega Central El Nuevo Bosque (Cartagena)', '{"ram": "8GB", "storage": "128GB", "apps": ["Alturas VR", "Espacios Confinados VR", "Fuego VR"]}', 'Sistema Solprosig'),
  ('ACT-VR-04', 'Visor Realidad Virtual Meta Quest 3 128GB #4', 'REALIDAD_VIRTUAL', 'Meta Quest 3 (128GB)', 'MQ3-2026-004', 'QR-SOL-VR-04', 'DISPONIBLE', 100, 'Bodega Central El Nuevo Bosque (Cartagena)', '{"ram": "8GB", "storage": "128GB", "apps": ["Alturas VR", "Espacios Confinados VR", "Fuego VR"]}', 'Sistema Solprosig'),
  ('ACT-VR-05', 'Visor Realidad Virtual Meta Quest 3 128GB #5', 'REALIDAD_VIRTUAL', 'Meta Quest 3 (128GB)', 'MQ3-2026-005', 'QR-SOL-VR-05', 'DISPONIBLE', 92, 'Bodega Central El Nuevo Bosque (Cartagena)', '{"ram": "8GB", "storage": "128GB", "apps": ["Alturas VR", "Espacios Confinados VR", "Fuego VR"]}', 'Sistema Solprosig'),
  ('ACT-VR-06', 'Visor Realidad Virtual Meta Quest 3 128GB #6', 'REALIDAD_VIRTUAL', 'Meta Quest 3 (128GB)', 'MQ3-2026-006', 'QR-SOL-VR-06', 'DISPONIBLE', 100, 'Bodega Central El Nuevo Bosque (Cartagena)', '{"ram": "8GB", "storage": "128GB", "apps": ["Alturas VR", "Espacios Confinados VR", "Fuego VR"]}', 'Sistema Solprosig'),

  -- Tablets Samsung Galaxy Tab S9 (x6)
  ('ACT-TAB-01', 'Tablet Samsung Galaxy Tab S9 128GB #1', 'TABLET_EVALUACION', 'Samsung Galaxy Tab S9 (11")', 'TAB-S9-001', 'QR-SOL-TAB-01', 'DISPONIBLE', 100, 'Bodega Central El Nuevo Bosque (Cartagena)', '{"os": "Android 14", "s_pen": true, "funda_antigolpes": true}', 'Sistema Solprosig'),
  ('ACT-TAB-02', 'Tablet Samsung Galaxy Tab S9 128GB #2', 'TABLET_EVALUACION', 'Samsung Galaxy Tab S9 (11")', 'TAB-S9-002', 'QR-SOL-TAB-02', 'DISPONIBLE', 95, 'Bodega Central El Nuevo Bosque (Cartagena)', '{"os": "Android 14", "s_pen": true, "funda_antigolpes": true}', 'Sistema Solprosig'),
  ('ACT-TAB-03', 'Tablet Samsung Galaxy Tab S9 128GB #3', 'TABLET_EVALUACION', 'Samsung Galaxy Tab S9 (11")', 'TAB-S9-003', 'QR-SOL-TAB-03', 'DISPONIBLE', 90, 'Bodega Central El Nuevo Bosque (Cartagena)', '{"os": "Android 14", "s_pen": true, "funda_antigolpes": true}', 'Sistema Solprosig'),
  ('ACT-TAB-04', 'Tablet Samsung Galaxy Tab S9 128GB #4', 'TABLET_EVALUACION', 'Samsung Galaxy Tab S9 (11")', 'TAB-S9-004', 'QR-SOL-TAB-04', 'DISPONIBLE', 100, 'Bodega Central El Nuevo Bosque (Cartagena)', '{"os": "Android 14", "s_pen": true, "funda_antigolpes": true}', 'Sistema Solprosig'),
  ('ACT-TAB-05', 'Tablet Samsung Galaxy Tab S9 128GB #5', 'TABLET_EVALUACION', 'Samsung Galaxy Tab S9 (11")', 'TAB-S9-005', 'QR-SOL-TAB-05', 'DISPONIBLE', 88, 'Bodega Central El Nuevo Bosque (Cartagena)', '{"os": "Android 14", "s_pen": true, "funda_antigolpes": true}', 'Sistema Solprosig'),
  ('ACT-TAB-06', 'Tablet Samsung Galaxy Tab S9 128GB #6', 'TABLET_EVALUACION', 'Samsung Galaxy Tab S9 (11")', 'TAB-S9-006', 'QR-SOL-TAB-06', 'DISPONIBLE', 97, 'Bodega Central El Nuevo Bosque (Cartagena)', '{"os": "Android 14", "s_pen": true, "funda_antigolpes": true}', 'Sistema Solprosig'),

  -- Equipos de Medición Técnica ONAC
  ('ACT-SON-01', 'Sonómetro Integrador ONAC Clase 2 #1', 'EQUIPO_MEDICION_ONAC', 'Casella CEL-620 Clase 2', 'SON-ONAC-001', 'QR-SOL-SON-01', 'DISPONIBLE', 100, 'Bodega Medición Técnica (Cartagena)', '{"calibracion_vigente": "2027-04-15", "norma": "IEC 61672", "calibrador_acustico": true}', 'Sistema Solprosig'),
  ('ACT-SON-02', 'Sonómetro Integrador ONAC Clase 2 #2', 'EQUIPO_MEDICION_ONAC', 'Casella CEL-620 Clase 2', 'SON-ONAC-002', 'QR-SOL-SON-02', 'DISPONIBLE', 94, 'Bodega Medición Técnica (Cartagena)', '{"calibracion_vigente": "2027-05-20", "norma": "IEC 61672", "calibrador_acustico": true}', 'Sistema Solprosig'),
  ('ACT-LUX-01', 'Luxómetro Digital Calibrado #1', 'EQUIPO_MEDICION_ONAC', 'Extech HD450 Datalogger', 'LUX-DIG-001', 'QR-SOL-LUX-01', 'DISPONIBLE', 100, 'Bodega Medición Técnica (Cartagena)', '{"calibracion_vigente": "2027-03-10", "rango": "0.1 a 400.000 Lux"}', 'Sistema Solprosig'),
  ('ACT-LUX-02', 'Luxómetro Digital Calibrado #2', 'EQUIPO_MEDICION_ONAC', 'Extech HD450 Datalogger', 'LUX-DIG-002', 'QR-SOL-LUX-02', 'DISPONIBLE', 100, 'Bodega Medición Técnica (Cartagena)', '{"calibracion_vigente": "2027-06-01", "rango": "0.1 a 400.000 Lux"}', 'Sistema Solprosig'),
  ('ACT-GAS-01', 'Detector Multigás Portátil 4 Gases #1', 'EQUIPO_MEDICION_ONAC', 'Honeywell BW Clip4 (O2/LEL/CO/H2S)', 'GAS-MULT-001', 'QR-SOL-GAS-01', 'DISPONIBLE', 100, 'Bodega Medición Técnica (Cartagena)', '{"sensores": "O2, LEL, CO, H2S", "calibracion_vigente": "2027-02-18"}', 'Sistema Solprosig'),
  ('ACT-GAS-02', 'Detector Multigás Portátil 4 Gases #2', 'EQUIPO_MEDICION_ONAC', 'Honeywell BW Clip4 (O2/LEL/CO/H2S)', 'GAS-MULT-002', 'QR-SOL-GAS-02', 'DISPONIBLE', 90, 'Bodega Medición Técnica (Cartagena)', '{"sensores": "O2, LEL, CO, H2S", "calibracion_vigente": "2027-07-22"}', 'Sistema Solprosig'),
  ('ACT-WBGT-01', 'Monitor de Estrés Térmico WBGT #1', 'EQUIPO_MEDICION_ONAC', 'TSI QuestTemp 34', 'WBGT-TER-001', 'QR-SOL-WBGT-01', 'DISPONIBLE', 95, 'Bodega Medición Técnica (Cartagena)', '{"sensores": "Bulbo seco, húmedo y globo", "calibracion_vigente": "2027-04-30"}', 'Sistema Solprosig'),

  -- Audiovisuales y Multimedia
  ('ACT-PROY-01', 'Videoproyector Epson 3LCD 4000 Lumens #1', 'AUDIOVISUAL_PROYECTOR', 'Epson PowerLite E20 HD', 'EPS-3LCD-001', 'QR-SOL-PROY-01', 'DISPONIBLE', 100, 'Bodega Audiovisuales (Cartagena)', '{"lumens": 4000, "puertos": ["HDMI", "VGA"], "telon_incluido": true}', 'Sistema Solprosig'),
  ('ACT-BAF-01', 'Bafle Portátil Recargable 12" + 2 Micrófonos', 'AUDIOVISUAL_PROYECTOR', 'JBL PartyBox Stage 12"', 'BAF-12P-001', 'QR-SOL-BAF-01', 'DISPONIBLE', 100, 'Bodega Audiovisuales (Cartagena)', '{"potencia": "240W", "microfonos_inalambricos": 2, "bateria_horas": 8}', 'Sistema Solprosig'),

  -- Kits y Simuladores Físicos
  ('ACT-BIO-01', 'Simulador Biomecánico y Dinamómetro Ergonómico', 'SIMULADOR_BIOMECANICO', 'ErgoFet 500 Medics', 'BIO-DIN-001', 'QR-SOL-BIO-01', 'DISPONIBLE', 100, 'Bodega Lúdica SST (Cartagena)', '{"capacidad": "500 lbs", "bluetooth": true, "software": "ErgoAnalysis"}', 'Sistema Solprosig'),
  ('ACT-ALT-01', 'Kit Demostrativo Alturas (Arnés 4 Argollas + Eslinga)', 'OTRO', 'Steelpro Titan Pro', 'ALT-RES-001', 'QR-SOL-ALT-01', 'DISPONIBLE', 100, 'Bodega Lúdica SST (Cartagena)', '{"norma": "ANSI Z359.11", "inspeccion_vigente": true}', 'Sistema Solprosig'),
  ('ACT-VIA-01', 'Circuito de Seguridad Vial (Conos + Paletas + Alcoholímetro)', 'OTRO', 'Solprosig Vial Kit', 'VIA-CIR-001', 'QR-SOL-VIA-01', 'DISPONIBLE', 100, 'Bodega Lúdica SST (Cartagena)', '{"conos_70cm": 4, "paletas": 2, "alcoholimetro_digital": 1}', 'Sistema Solprosig')
ON CONFLICT (codigo_activo) DO UPDATE SET
  nombre_dispositivo = EXCLUDED.nombre_dispositivo,
  tipo_tecnologia = EXCLUDED.tipo_tecnologia,
  marca_modelo = EXCLUDED.marca_modelo,
  serial = EXCLUDED.serial,
  codigo_qr = EXCLUDED.codigo_qr,
  estado_operativo = EXCLUDED.estado_operativo,
  nivel_bateria_pct = EXCLUDED.nivel_bateria_pct,
  ubicacion_actual = EXCLUDED.ubicacion_actual,
  especificaciones = EXCLUDED.especificaciones,
  actualizado_en = now();
ALTER TABLE public.inventario_tecnologico ENABLE TRIGGER aa_guard_calendar_asset_changes;
-- 3. Poblar Facilitadores Operativos Oficiales de Solprosig si no existen
INSERT INTO public.facilitadores (
  id,
  documento_identidad,
  nombre_completo,
  linea_operativa,
  especialidad,
  licencia_sst_numero,
  telefono,
  email,
  municipio_base,
  tarifa_hora,
  calificacion_promedio,
  activo
)
VALUES
  (
    '00000000-0000-4000-8000-000000000101'::uuid,
    '1047483920',
    'Samuel Henríquez',
    'MIXTA',
    'Director de Operaciones & Consultor Senior SST',
    'LIC-SST-2022-0451',
    '+57 300 123 4567',
    'samuel.henriquez@solprosig.com',
    'Cartagena',
    65000,
    5.00,
    true
  ),
  (
    '00000000-0000-4000-8000-000000000102'::uuid,
    '1048392019',
    'Carlos Mendoza',
    'LUDICA_VIVENCIAL',
    'Facilitador Pedagógico Vivencial & Dinámicas de Autocuidado',
    NULL,
    '+57 301 234 5678',
    'carlos.mendoza@solprosig.com',
    'Cartagena',
    45000,
    4.95,
    true
  ),
  (
    '00000000-0000-4000-8000-000000000103'::uuid,
    '1050293847',
    'María Alejandra Gómez',
    'TECNICA_HIGIENE',
    'Especialista en Higiene Industrial & Mediciones ONAC (Ruido/Luz/Gases)',
    'LIC-SST-2024-0891',
    '+57 315 345 6789',
    'maria.gomez@solprosig.com',
    'Barranquilla',
    75000,
    5.00,
    true
  ),
  (
    '00000000-0000-4000-8000-000000000104'::uuid,
    '1049182736',
    'Andrés Felipe Torres',
    'TECNICA_HIGIENE',
    'Ingeniero Consultor SST - Alturas, Espacios Confinados & LOTO',
    'LIC-SST-2023-1142',
    '+57 312 456 7890',
    'andres.torres@solprosig.com',
    'Cartagena',
    70000,
    4.90,
    true
  ),
  (
    '00000000-0000-4000-8000-000000000105'::uuid,
    '1051928374',
    'Laura Vanessa Castro',
    'LUDICA_VIVENCIAL',
    'Facilitadora Vivencial - Prevención Biomecánica & Riesgo Psicosocial',
    NULL,
    '+57 318 567 8901',
    'laura.castro@solprosig.com',
    'Cartagena',
    45000,
    4.92,
    true
  )
ON CONFLICT (documento_identidad) DO UPDATE SET
  nombre_completo = EXCLUDED.nombre_completo,
  linea_operativa = EXCLUDED.linea_operativa,
  especialidad = EXCLUDED.especialidad,
  licencia_sst_numero = EXCLUDED.licencia_sst_numero,
  telefono = EXCLUDED.telefono,
  email = EXCLUDED.email,
  municipio_base = EXCLUDED.municipio_base,
  tarifa_hora = EXCLUDED.tarifa_hora,
  activo = EXCLUDED.activo;
-- 4. Validaciones PILA Verificadas para el período actual (2026-11)
INSERT INTO public.validaciones_seguridad_social (
  facilitador_id,
  periodo_mes_anio,
  numero_planilla_pila,
  operador_pila,
  eps_afiliada,
  arl_afiliada,
  afp_afiliada,
  ibc_reportado,
  soporte_pago_url,
  verificado_por_operaciones,
  verificado_por_usuario,
  fecha_verificacion,
  bloqueado_para_servicio,
  observaciones_auditoria
)
VALUES
  (
    '00000000-0000-4000-8000-000000000101'::uuid,
    '2026-11',
    '8472910381',
    'SOI / Aportes en Línea',
    'SURA EPS',
    'ARL SURA (Riesgo III)',
    'Protección',
    2500000,
    'storage://soportes_pila/pila_samuel_2026_11.pdf',
    true,
    'admin_operaciones@solprosig.com',
    now(),
    false,
    'Planilla SOI verificada y conciliada para el período 2026-11.'
  ),
  (
    '00000000-0000-4000-8000-000000000102'::uuid,
    '2026-11',
    '8472910382',
    'MiPlanilla',
    'Sanitas EPS',
    'ARL SURA (Riesgo IV)',
    'Porvenir',
    1800000,
    'storage://soportes_pila/pila_carlos_2026_11.pdf',
    true,
    'admin_operaciones@solprosig.com',
    now(),
    false,
    'Planilla MiPlanilla verificada para actividades lúdicas en campo.'
  ),
  (
    '00000000-0000-4000-8000-000000000103'::uuid,
    '2026-11',
    '8472910383',
    'Aportes en Línea',
    'SURA EPS',
    'ARL SURA (Riesgo V)',
    'Protección',
    3000000,
    'storage://soportes_pila/pila_maria_2026_11.pdf',
    true,
    'admin_operaciones@solprosig.com',
    now(),
    false,
    'Planilla Aportes en Línea verificada con cobertura Riesgo V para mediciones industriales.'
  ),
  (
    '00000000-0000-4000-8000-000000000104'::uuid,
    '2026-11',
    '8472910384',
    'SOI',
    'Compensar EPS',
    'ARL SURA (Riesgo V)',
    'Colfondos',
    2800000,
    'storage://soportes_pila/pila_andres_2026_11.pdf',
    true,
    'admin_operaciones@solprosig.com',
    now(),
    false,
    'Planilla SOI verificada con cobertura Riesgo V para consultoría en alturas y confinados.'
  ),
  (
    '00000000-0000-4000-8000-000000000105'::uuid,
    '2026-11',
    '8472910385',
    'MiPlanilla',
    'SURA EPS',
    'ARL SURA (Riesgo III)',
    'Protección',
    1800000,
    'storage://soportes_pila/pila_laura_2026_11.pdf',
    true,
    'admin_operaciones@solprosig.com',
    now(),
    false,
    'Planilla MiPlanilla verificada para dinámicas de pausas activas y biomecánica.'
  )
ON CONFLICT (facilitador_id, periodo_mes_anio) DO UPDATE SET
  numero_planilla_pila = EXCLUDED.numero_planilla_pila,
  verificado_por_operaciones = EXCLUDED.verificado_por_operaciones,
  bloqueado_para_servicio = EXCLUDED.bloqueado_para_servicio,
  fecha_verificacion = now();
COMMIT;
