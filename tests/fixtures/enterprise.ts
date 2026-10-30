import type { ZonaTransporte, InsumoHomologado, DinamicaRagItem, FacilitadorConPila } from "../../src/types/enterprise";

export const ZONAS_TRANSPORTE_SEED: ZonaTransporte[] = [
  {
    id: "11111111-1111-4111-8111-000000000001",
    codigo_zona: "ZONA-01-CARTAGENA-BASE",
    nombre_zona: "Zona 1: Cartagena Urbana (Sede Base: El Nuevo Bosque)",
    municipios_incluidos: [
      "El Nuevo Bosque",
      "Nuevo Bosque",
      "Cartagena",
      "El Bosque",
      "Manga",
      "Bocagrande",
      "Pie de la Popa",
      "Castillogrande",
      "Crespo",
      "Centro Histórico",
    ],
    tarifa_base_transporte: 0,
    peajes_estimados: 0,
    viaticos_alimentacion: 0,
    tiempo_desplazamiento_min: 20,
    proveedor_transporte_nombre: "Flota Interna Sede El Nuevo Bosque",
    proveedor_telefono: "+57 300 411 8890",
  },
  {
    id: "11111111-1111-4111-8111-000000000002",
    codigo_zona: "ZONA-02-MAMONAL",
    nombre_zona: "Zona 2: Corredor Industrial Mamonal & Pasacaballos (desde Nuevo Bosque)",
    municipios_incluidos: [
      "Mamonal",
      "Pasacaballos",
      "Albornoz",
      "Puerta de Hierro",
      "Ceballos",
      "Policarpa",
    ],
    tarifa_base_transporte: 35000,
    peajes_estimados: 0,
    viaticos_alimentacion: 0,
    tiempo_desplazamiento_min: 30,
    proveedor_transporte_nombre: "Logística Industrial Mamonal S.A.S.",
    proveedor_telefono: "+57 310 522 9011",
  },
  {
    id: "11111111-1111-4111-8111-000000000003",
    codigo_zona: "ZONA-03-CONURBACION",
    nombre_zona: "Zona 3: Conurbación Bolívar (Turbaco / Arjona)",
    municipios_incluidos: [
      "Turbaco",
      "Arjona",
      "Bayunca",
      "Santa Rosa de Lima",
      "Clemencia",
    ],
    tarifa_base_transporte: 85000,
    peajes_estimados: 18000,
    viaticos_alimentacion: 35000,
    tiempo_desplazamiento_min: 60,
    proveedor_transporte_nombre: "Líneas Terrestres Bolívar Express",
    proveedor_telefono: "+57 314 780 3321",
  },
  {
    id: "11111111-1111-4111-8111-000000000004",
    codigo_zona: "ZONA-04-INSULAR-CARIBE",
    nombre_zona: "Zona 4: Zona Insular & Corredor Caribe",
    municipios_incluidos: [
      "Barú",
      "Tierrabomba",
      "Barranquilla",
      "Santa Marta",
      "Magangué",
    ],
    tarifa_base_transporte: 220000,
    peajes_estimados: 32000,
    viaticos_alimentacion: 65000,
    tiempo_desplazamiento_min: 120,
    proveedor_transporte_nombre: "Flota Marítima & Terrestre del Caribe S.A.S.",
    proveedor_telefono: "+57 315 900 1122",
  },
];

export const INSUMOS_CATALOGO_SEED: InsumoHomologado[] = [
  {
    id: "22222222-2222-4222-8222-000000000001",
    sku: "INS-CUERDA-01",
    nombre_insumo: "Cuerda Dinámica Polipropileno Alta Tenacidad (Rollo 30m)",
    categoria: "ELEMENTOS_CAMPO",
    unidad_medida: "UNIDAD",
    costo_unitario: 48000,
    proveedor_principal:
      "Suministros Industriales y Pedagógicos del Caribe S.A.S.",
    proveedor_contacto_pedido: "pedidos@suministrospedagogicos.co",
    sla_entrega_horas: 12,
    entrega_a_domicilio: true,
  },
  {
    id: "22222222-2222-4222-8222-000000000002",
    sku: "INS-BALDE-02",
    nombre_insumo:
      "Kit de Baldes Polímero Anti-Impacto + Esferas de Precisión (x6)",
    categoria: "GAMIFICACION",
    unidad_medida: "KIT",
    costo_unitario: 62000,
    proveedor_principal:
      "Suministros Industriales y Pedagógicos del Caribe S.A.S.",
    proveedor_contacto_pedido: "pedidos@suministrospedagogicos.co",
    sla_entrega_horas: 12,
    entrega_a_domicilio: true,
  },
  {
    id: "22222222-2222-4222-8222-000000000003",
    sku: "INS-GACHE-03",
    nombre_insumo:
      "Gafas de Simulación de Fatiga y Alcoholimetría Pedagógica",
    categoria: "SEGURIDAD_VIAL",
    unidad_medida: "PAR",
    costo_unitario: 85000,
    proveedor_principal: "TecnoSeguridad Vial Colombia S.A.S.",
    proveedor_contacto_pedido: "despachos@tecnoseguridadvial.com",
    sla_entrega_horas: 24,
    entrega_a_domicilio: true,
  },
  {
    id: "22222222-2222-4222-8222-000000000004",
    sku: "INS-LIENZO-04",
    nombre_insumo:
      "Kit Mural Colectivo (Lienzo 3x1.5m + Acrílicos Ecológicos + Pinceles)",
    categoria: "PSICOSOCIAL",
    unidad_medida: "KIT",
    costo_unitario: 74000,
    proveedor_principal: "Papelería Corporativa Panamericana Express",
    proveedor_contacto_pedido: "corporativo@panamericana.com.co",
    sla_entrega_horas: 12,
    entrega_a_domicilio: true,
  },
  {
    id: "22222222-2222-4222-8222-000000000005",
    sku: "INS-ERGO-05",
    nombre_insumo:
      "Bandas Elásticas Terapéuticas + Tapetes Antifatiga Sanitizados (x25)",
    categoria: "ERGONOMIA",
    unidad_medida: "KIT_GRUPAL",
    costo_unitario: 92000,
    proveedor_principal: "BioSalud Dotaciones SST S.A.S.",
    proveedor_contacto_pedido: "logistica@biosaludsst.co",
    sla_entrega_horas: 18,
    entrega_a_domicilio: true,
  },
];

export const BANCO_RAG_SEED: DinamicaRagItem[] = [
  {
    id: "33333333-3333-4333-8333-000000000001",
    codigo_dinamica: "DIN-LUD-001",
    linea: "LUDICA_VIVENCIAL",
    titulo: "La Red Invisible: Cohesión Operativa y Comunicación en Crítico",
    tematica_sst: "Trabajo en Equipo y Prevención de Accidentes",
    normativa_sst_referencia:
      "Decreto 1072 de 2015 Art. 2.2.4.6.11 / Resolución 0312 de 2019",
    duracion_sugerida_min: 120,
    espacio_requerido: "ABIERTO",
    aforo_minimo: 10,
    aforo_maximo: 90,
    descripcion_metodologica:
      "Laboratorio vivencial de alta inmersión mediante sistemas de tensión compartida con cuerdas dinámicas y transporte de núcleo hidrodinámico sin contacto directo. Los equipos experimentan cómo una desviación no comunicada altera el equilibrio de toda la célula operativa.",
    objetivo_pedagogico:
      "Instalar hábitos de comunicación asertiva cruzada, verificación en par (doble chequeo) y corresponsabilidad frente al riesgo mecánico y locativo antes de iniciar maniobras críticas.",
    fases_cronograma: [
      {
        minuto_inicio: 0,
        minuto_fin: 20,
        fase: "1. Encuadre Neuro-Pedagógico y Activación Corporal",
        objetivo_momento: "Sintonización física y contrato de seguridad grupal",
        descripcion_vivencial:
          "Lectura del estado energético del turno y activación osteomuscular guiada sin impactos.",
      },
      {
        minuto_inicio: 20,
        minuto_fin: 65,
        fase: "2. Desafío de Tensión Sincronizada (La Red Invisible)",
        objetivo_momento: "Coordinación bajo restricción visual progresiva",
        descripcion_vivencial:
          "Maniobra colectiva con cuerdas de polipropileno y baldes anti-impacto; liderazgo rotativo de observadores SST.",
      },
      {
        minuto_inicio: 65,
        minuto_fin: 95,
        fase: "3. Re-Ingeniería del Proceso Tras Cuasi-Incidente",
        objetivo_momento: "Aprendizaje experimental desde el error seguro",
        descripcion_vivencial:
          "Los participantes rediseñan su protocolo de comunicación verbal y no verbal para lograr cero derrames.",
      },
      {
        minuto_inicio: 95,
        minuto_fin: 120,
        fase: "4. Debriefing Metodológico y Compromiso Visible SST",
        objetivo_momento: "Transferencia directa a la planta u operación",
        descripcion_vivencial:
          "Cierre reflexivo y firma de acta de compromisos preventivos auditable.",
      },
    ],
    requerimientos_empresa: [
      "Espacio abierto o cubierto despejado mínimo de 8x8 metros",
      "Punto de hidratación cercano para los colaboradores",
      "Ropa cómoda y calzado cerrado de seguridad",
    ],
    insumos_skus: ["INS-CUERDA-01", "INS-BALDE-02"],
    fotos_referencia_urls: [
      "https://images.unsplash.com/photo-1529156069898-49953e39b3ac?auto=format&fit=crop&w=900&q=80",
      "https://images.unsplash.com/photo-1517048676732-d65bc937f952?auto=format&fit=crop&w=900&q=80",
    ],
    tarifa_hora_sura: 125000,
    tarifa_hora_particular: 170000,
  },
  {
    id: "33333333-3333-4333-8333-000000000002",
    codigo_dinamica: "DIN-LUD-002",
    linea: "LUDICA_VIVENCIAL",
    titulo: "Arquitectos de la Calma: Teatro Vivencial y Regulación Psicosocial",
    tematica_sst: "Riesgo Psicosocial y Clima Laboral Seguro",
    normativa_sst_referencia:
      "Resolución 2646 de 2008 / Resolución 2764 de 2022 (Batería Riesgo Psicosocial)",
    duracion_sugerida_min: 120,
    espacio_requerido: "CERRADO",
    aforo_minimo: 8,
    aforo_maximo: 70,
    descripcion_metodologica:
      "Intervención escénico-pedagógica y creación plástica colectiva donde los participantes reconstruyen escenas reales de sobrecarga mental y fricción comunicativa, transformándolas en protocolos prácticos de primeros auxilios emocionales.",
    objetivo_pedagogico:
      "Desarrollar herramientas prácticas de autorregulación emocional, escucha activa y manejo constructivo de la presión operativa para mitigar factores intralaborales de riesgo psicosocial.",
    fases_cronograma: [
      {
        minuto_inicio: 0,
        minuto_fin: 25,
        fase: "1. Descompresión Sensorial y Pausa Consciente",
        objetivo_momento: "Reducción fisiológica del cortisol grupal",
        descripcion_vivencial:
          "Técnicas de respiración diafragmática aplicada y desconexión del ritmo operativo inmediato.",
      },
      {
        minuto_inicio: 25,
        minuto_fin: 70,
        fase: "2. Laboratorio de Teatro Foro SST",
        objetivo_momento: "Identificación de disparadores psicosociales",
        descripcion_vivencial:
          "Puesta en escena de situaciones cotidianas de tensión laboral; los asistentes intervienen la escena para cambiar el desenlace.",
      },
      {
        minuto_inicio: 70,
        minuto_fin: 100,
        fase: "3. Lienzo Colectivo de Factores Protectores",
        objetivo_momento: "Co-creación visual del entorno seguro",
        descripcion_vivencial:
          "Construcción en mural de 3 metros del mapa de apoyo mutuo y acuerdos del comité de convivencia.",
      },
      {
        minuto_inicio: 100,
        minuto_fin: 120,
        fase: "4. Anclaje Emocional y Decálogo de Equipo",
        objetivo_momento: "Compromiso verificable para el PVE Psicosocial",
        descripcion_vivencial:
          "Síntesis de acuerdos y evaluación cualitativa del impacto.",
      },
    ],
    requerimientos_empresa: [
      "Salón o auditorio ventilado con sillas móviles",
      "Dos mesas auxiliares para el lienzo colectivo",
      "Punto de hidratación disponible",
    ],
    insumos_skus: ["INS-LIENZO-04"],
    fotos_referencia_urls: [
      "https://images.unsplash.com/photo-1552664730-d307ca884978?auto=format&fit=crop&w=900&q=80",
      "https://images.unsplash.com/photo-1542744173-8e7e53415bb0?auto=format&fit=crop&w=900&q=80",
    ],
    tarifa_hora_sura: 130000,
    tarifa_hora_particular: 175000,
  },
  {
    id: "33333333-3333-4333-8333-000000000003",
    codigo_dinamica: "DIN-LUD-003",
    linea: "LUDICA_VIVENCIAL",
    titulo: "Radar Vital 360: Circuito Gamificado de Ergonomía y Seguridad Vial",
    tematica_sst: "Ergonomía, Higiene Postural y Seguridad Vial",
    normativa_sst_referencia:
      "Resolución 40595 de 2022 (PESV) / GTC 45 / Decreto 1072 de 2015",
    duracion_sugerida_min: 90,
    espacio_requerido: "MIXTO",
    aforo_minimo: 12,
    aforo_maximo: 150,
    descripcion_metodologica:
      "Estaciones rotativas gamificadas que combinan simulación óptica de fatiga/microsueño con entrenamiento biomecánico de levantamiento seguro de cargas y pausas activas neuro-musculares.",
    objetivo_pedagogico:
      "Corregir vicios posturales en tiempo real y sensibilizar mediante experiencia sensorial directa sobre los efectos de la fatiga y distracción en desplazamientos laborales.",
    fases_cronograma: [
      {
        minuto_inicio: 0,
        minuto_fin: 20,
        fase: "1. Diagnóstico Kinestésico Rápido",
        objetivo_momento: "Mapeo participativo osteomuscular y vial",
        descripcion_vivencial:
          "Identificación práctica de zonas de fatiga muscular y hábitos de conducción o desplazamiento.",
      },
      {
        minuto_inicio: 20,
        minuto_fin: 55,
        fase: "2. Circuito Óptico de Microsueño y Tiempo de Reacción",
        objetivo_momento: "Choque pedagógico sobre pérdida de reflejos",
        descripcion_vivencial:
          "Recorrido de obstáculos con gafas homologadas de simulación de fatiga severa.",
      },
      {
        minuto_inicio: 55,
        minuto_fin: 90,
        fase: "3. Biomecánica Aplicada con Bandas Terapéuticas y Cierre",
        objetivo_momento: "Entrenamiento de higiene columna-hombro",
        descripcion_vivencial:
          "Práctica con bandas elásticas sanitizadas y entrega de rutina para líderes de pausa activa.",
      },
    ],
    requerimientos_empresa: [
      "Salón amplio o cancha cubierta libre de obstáculos",
      "Punto de hidratación cercano",
    ],
    insumos_skus: ["INS-GACHE-03", "INS-ERGO-05"],
    fotos_referencia_urls: [
      "https://images.unsplash.com/photo-1571019614242-c5c5dee9f50b?auto=format&fit=crop&w=900&q=80",
      "https://images.unsplash.com/photo-1518611012118-696072aa579a?auto=format&fit=crop&w=900&q=80",
    ],
    tarifa_hora_sura: 120000,
    tarifa_hora_particular: 165000,
  },
  {
    id: "33333333-3333-4333-8333-000000000004",
    codigo_dinamica: "TEC-SST-001",
    linea: "TECNICA_HIGIENE",
    titulo:
      "Auditoría e Implementación Integral SG-SST (60 Estándares Mínimos Res. 0312)",
    tematica_sst: "Consultoría Técnica SG-SST, Higiene y Batería Psicosocial",
    normativa_sst_referencia:
      "Decreto 1072 de 2015 / Resolución 0312 de 2019 Ministerio del Trabajo",
    duracion_sugerida_min: 480,
    espacio_requerido: "AUDITORIO",
    aforo_minimo: 1,
    aforo_maximo: 200,
    descripcion_metodologica:
      "Intervención técnica formal ejecutada por especialista SST con licencia vigente. Incluye levantamiento en campo, verificación documental de los 60 estándares mínimos, evaluación de matriz IPEVR (GTC 45) y entrega de informe técnico firmado.",
    objetivo_pedagogico:
      "Garantizar el cumplimiento técnico-legal del Sistema de Gestión de Seguridad y Salud en el Trabajo ante el Ministerio del Trabajo y ARL SURA con trazabilidad documental completa.",
    fases_cronograma: [
      {
        minuto_inicio: 0,
        minuto_fin: 45,
        fase: "1. Apertura de Auditoría / Mesa Técnica con Responsable SG-SST",
        objetivo_momento: "Revisión de alcance normativo y matriz legal",
        descripcion_vivencial:
          "Verificación de evidencias iniciales, autoevaluación de estándares mínimos y plan anual.",
      },
      {
        minuto_inicio: 45,
        minuto_fin: 180,
        fase: "2. Inspección Técnica en Campo y Levantamiento IPEVR (GTC 45)",
        objetivo_momento: "Evaluación objetiva de peligros y controles",
        descripcion_vivencial:
          "Recorrido técnico por áreas operativas, aplicación de instrumentos normativos y verificación de controles de ingeniería.",
      },
      {
        minuto_inicio: 180,
        minuto_fin: 240,
        fase: "3. Cierre Técnico, Hallazgos y Plan de Mejoramiento",
        objetivo_momento: "Socialización de entregables formales firmados",
        descripcion_vivencial:
          "Consolidación del informe técnico con licencia SST y plan de acción correctivo/preventivo.",
      },
    ],
    requerimientos_empresa: [
      "Disponibilidad del responsable interno del SG-SST",
      "Acceso a la documentación vigente y áreas operativas a inspeccionar",
      "EPP específico en caso de ingreso a áreas clasificadas",
    ],
    insumos_skus: ["INS-ERGO-05"],
    fotos_referencia_urls: [
      "https://images.unsplash.com/photo-1454165804606-c3d57bc86b40?auto=format&fit=crop&w=900&q=80",
      "https://images.unsplash.com/photo-1581092160607-ee22621dd758?auto=format&fit=crop&w=900&q=80",
    ],
    tarifa_hora_sura: 135000,
    tarifa_hora_particular: 185000,
  },
  {
    id: "33333333-3333-4333-8333-000000000005",
    codigo_dinamica: "TEC-SST-002",
    linea: "TECNICA_HIGIENE",
    titulo:
      "Estudio Higiénico de Iluminación (Luxometría) y Dosimetría / Sonometría de Ruido",
    tematica_sst: "Higiene Industrial, Iluminación, Ruido y Mediciones ONAC",
    normativa_sst_referencia:
      "Resolución 2400 de 1979 / RETILAP / Resolución 8321 de 1983 / ACGIH",
    duracion_sugerida_min: 360,
    espacio_requerido: "MIXTO",
    aforo_minimo: 1,
    aforo_maximo: 200,
    descripcion_metodologica:
      "Toma de muestras ambientales en puesto de trabajo mediante luxómetros y sonómetros integradores Clase 1 con certificado de calibración ONAC vigente. Incluye cálculo de TWA y mapas de riesgo físico.",
    objetivo_pedagogico:
      "Cuantificar técnicamente la exposición ocupacional a factores de riesgo físico (iluminación y ruido) y diseñar medidas de control ingenieril bajo estándares ACGIH y RETILAP.",
    fases_cronograma: [
      {
        minuto_inicio: 0,
        minuto_fin: 40,
        fase: "1. Verificación de Certificados ONAC y Reconocimiento de Planta",
        objetivo_momento: "Validación metrológica de instrumentos",
        descripcion_vivencial:
          "Verificación en campo de calibración acústica/óptica y definición de grupos de exposición similar (GES).",
      },
      {
        minuto_inicio: 40,
        minuto_fin: 190,
        fase: "2. Medición Ambiental por Puestos y Dosimetría Integrada",
        objetivo_momento: "Captura de niveles Lux y dB(A) TWA",
        descripcion_vivencial:
          "Medición estacionaria y personal en ciclos representativos de operación industrial.",
      },
      {
        minuto_inicio: 190,
        minuto_fin: 240,
        fase: "3. Modelado de Mapas de Riesgo y Recomendaciones de Ingeniería",
        objetivo_momento: "Consolidación de informe firmado con licencia SST",
        descripcion_vivencial:
          "Cierre técnico con entregables normativos y anexos de calibración ONAC.",
      },
    ],
    requerimientos_empresa: [
      "Operación normal de los procesos productivos a evaluar",
      "Acompañamiento del delegado SST en planta",
    ],
    insumos_skus: ["INS-ERGO-05"],
    fotos_referencia_urls: [
      "https://images.unsplash.com/photo-1581092160607-ee22621dd758?auto=format&fit=crop&w=900&q=80",
      "https://images.unsplash.com/photo-1454165804606-c3d57bc86b40?auto=format&fit=crop&w=900&q=80",
    ],
    tarifa_hora_sura: 165000,
    tarifa_hora_particular: 230000,
  },
  {
    id: "33333333-3333-4333-8333-000000000006",
    codigo_dinamica: "TEC-SST-003",
    linea: "TECNICA_HIGIENE",
    titulo:
      "Aplicación y Diagnóstico Epidemiológico de Batería de Riesgo Psicosocial",
    tematica_sst: "Riesgo Psicosocial y Clima Laboral Seguro",
    normativa_sst_referencia:
      "Resolución 2646 de 2008 / Resolución 2764 de 2022 Ministerio del Trabajo",
    duracion_sugerida_min: 720,
    espacio_requerido: "CERRADO",
    aforo_minimo: 5,
    aforo_maximo: 500,
    descripcion_metodologica:
      "Aplicación formal bajo reserva legal y custodia de Psicólogo Especialista en SST de los instrumentos de evaluación intralaboral (Forma A y B), extralaboral y estrés, con informe epidemiológico y diseño del PVE Psicosocial.",
    objetivo_pedagogico:
      "Identificar y evaluar los factores de riesgo psicosocial intralaboral y extralaboral conforme a la Resolución 2764 de 2022 garantizando custodia confidencial de historia clínica ocupacional.",
    fases_cronograma: [
      {
        minuto_inicio: 0,
        minuto_fin: 45,
        fase: "1. Sensibilización Legal y Firma de Consentimiento Informado",
        objetivo_momento: "Garantizar reserva legal y participación voluntaria",
        descripcion_vivencial:
          "Explicación del alcance confidencial por Psicólogo Especialista SST y recolección de consentimientos.",
      },
      {
        minuto_inicio: 45,
        minuto_fin: 180,
        fase: "2. Aplicación Asistida de Cuestionarios Forma A / Forma B y Extralaboral",
        objetivo_momento: "Levantamiento psicométrico estandarizado",
        descripcion_vivencial:
          "Aplicación controlada por grupos operativos y administrativos bajo protocolo del Ministerio del Trabajo.",
      },
      {
        minuto_inicio: 180,
        minuto_fin: 240,
        fase: "3. Sistematización Epidemiológica y Estructuración del PVE",
        objetivo_momento: "Entrega de informe general sin vulnerar reserva individual",
        descripcion_vivencial:
          "Socialización gerencial de perfiles de riesgo y plan de intervención primaria/secundaria.",
      },
    ],
    requerimientos_empresa: [
      "Salón privado con puestos individuales para diligenciamiento confidencial",
      "Listado clasificado de cargos (Jefes/Profesionales Forma A vs Auxiliares/Operarios Forma B)",
    ],
    insumos_skus: ["INS-LIENZO-04"],
    fotos_referencia_urls: [
      "https://images.unsplash.com/photo-1454165804606-c3d57bc86b40?auto=format&fit=crop&w=900&q=80",
      "https://images.unsplash.com/photo-1552664730-d307ca884978?auto=format&fit=crop&w=900&q=80",
    ],
    tarifa_hora_sura: 155000,
    tarifa_hora_particular: 215000,
  },
  {
    id: "33333333-3333-4333-8333-000000000007",
    codigo_dinamica: "TEC-SST-004",
    linea: "TECNICA_HIGIENE",
    titulo:
      "Entrenamiento Técnico de Brigadas de Emergencia y Plan de Emergencias (PONs)",
    tematica_sst: "Brigadas de Emergencia, Evacuación y Primeros Auxilios",
    normativa_sst_referencia:
      "Decreto 1072 de 2015 Art. 2.2.4.6.25 / NFPA 1081 / Ley 1523 de 2012",
    duracion_sugerida_min: 480,
    espacio_requerido: "MIXTO",
    aforo_minimo: 5,
    aforo_maximo: 150,
    descripcion_metodologica:
      "Actualización del análisis de vulnerabilidad, diseño de Procedimientos Operativos Normalizados (PONs) y entrenamiento práctico de brigadistas en control de conatos de incendio, atención prehospitalaria e inmovilización.",
    objetivo_pedagogico:
      "Fortalecer la capacidad técnica de respuesta ante emergencias de la brigada empresarial mediante protocolos estandarizados y simulacros cronometrados.",
    fases_cronograma: [
      {
        minuto_inicio: 0,
        minuto_fin: 45,
        fase: "1. Revisión del Análisis de Vulnerabilidad y Cadena de Llamadas",
        objetivo_momento: "Estandarización del Comando de Incidentes (SCI)",
        descripcion_vivencial:
          "Verificación de roles de brigada, rutas de evacuación y puntos de encuentro.",
      },
      {
        minuto_inicio: 45,
        minuto_fin: 180,
        fase: "2. Maniobras Prácticas de Control de Incendios y Primeros Auxilios",
        objetivo_momento: "Entrenamiento con férulas, botiquines y extintores",
        descripcion_vivencial:
          "Práctica supervisada de empaquetamiento, traslado de lesionados y manejo de extintores.",
      },
      {
        minuto_inicio: 180,
        minuto_fin: 240,
        fase: "3. Simulacro Operativo y Evaluación de Tiempos de Respuesta",
        objetivo_momento: "Certificación técnica de brigadistas",
        descripcion_vivencial:
          "Ejecución de ejercicio práctico, evaluación de brechas y firma de acta de simulacro.",
      },
    ],
    requerimientos_empresa: [
      "Disponibilidad de los integrantes de la Brigada de Emergencia",
      "Acceso a camillas, botiquines y área externa autorizada para práctica",
    ],
    insumos_skus: ["INS-CUERDA-01", "INS-BALDE-02"],
    fotos_referencia_urls: [
      "https://images.unsplash.com/photo-1581092160607-ee22621dd758?auto=format&fit=crop&w=900&q=80",
      "https://images.unsplash.com/photo-1529156069898-49953e39b3ac?auto=format&fit=crop&w=900&q=80",
    ],
    tarifa_hora_sura: 140000,
    tarifa_hora_particular: 190000,
  },
];

export const FACILITADORES_PILA_SEED: FacilitadorConPila[] = [
  {
    id: "44444444-4444-4444-8444-000000000001",
    documento_identidad: "1037612890",
    nombre_completo: "Líder Pedagógico (Línea A: Actividades Lúdicas y Vivenciales)",
    linea_operativa: "LUDICA_VIVENCIAL",
    especialidad: "Pedagogía Experiencial, Cuerdas, Teatro Vivencial y Gamificación SST",
    licencia_sst_numero: "LIC-SST-ANT-2019-4410",
    telefono: "+57 301 440 1122",
    email: "ludica.especialista@siggysst.co",
    tarifa_hora: 95000,
    pila_periodo: "2026-10",
    numero_planilla_pila: "PILA-SOI-99481203",
    arl_afiliada: "ARL SURA (Clase Riesgo III)",
    eps_afiliada: "EPS SURA",
    soporte_pago_url: "storage://auditoria-operaciones/2026-10/pila-ludica-99481203.pdf",
    verificado_por_operaciones: true,
    bloqueado_para_servicio: false,
  },
  {
    id: "44444444-4444-4444-8444-000000000002",
    documento_identidad: "1017209341",
    nombre_completo: "Dirección Técnica (Línea B: Servicios Técnicos SG-SST & Higiene)",
    linea_operativa: "TECNICA_HIGIENE",
    especialidad: "Consultoría Decreto 1072, Mediciones Higiénicas y Auditoría SG-SST",
    licencia_sst_numero: "LIC-SST-ANT-2018-8821",
    telefono: "+57 302 550 3344",
    email: "tecnica.especialista@siggysst.co",
    tarifa_hora: 135000,
    pila_periodo: "2026-10",
    numero_planilla_pila: "PILA-SOI-99481209",
    arl_afiliada: "ARL SURA (Clase Riesgo V)",
    eps_afiliada: "EPS SURA",
    soporte_pago_url: "storage://auditoria-operaciones/2026-10/pila-tecnica-99481209.pdf",
    verificado_por_operaciones: true,
    bloqueado_para_servicio: false,
  },
  {
    id: "44444444-4444-4444-8444-000000000003",
    documento_identidad: "71389450",
    nombre_completo: "Facilitador de Campo #102 (Facilitador Vivencial Externo)",
    linea_operativa: "LUDICA_VIVENCIAL",
    especialidad: "Dinámicas de Cuerdas, Trabajo en Equipo y Seguridad Vial",
    licencia_sst_numero: "LIC-SST-ANT-2021-1092",
    telefono: "+57 311 620 9988",
    email: "facilitador102@siggysst.co",
    tarifa_hora: 85000,
    pila_periodo: "2026-10",
    numero_planilla_pila: "PENDIENTE-PAGO-OCTUBRE",
    arl_afiliada: "ARL SURA (Clase Riesgo III)",
    eps_afiliada: "Sanitas EPS",
    soporte_pago_url: "storage://auditoria-operaciones/2026-10/pendiente-verificacion.pdf",
    verificado_por_operaciones: false,
    bloqueado_para_servicio: true,
  },
  {
    id: "44444444-4444-4444-8444-000000000004",
    documento_identidad: "43901234",
    nombre_completo: "Dra. Natalia Gómez (Psicóloga Especialista SST)",
    linea_operativa: "TECNICA_HIGIENE",
    especialidad: "Batería de Riesgo Psicosocial y Vigilancia Epidemiológica",
    licencia_sst_numero: "LIC-PSICO-SST-2020-3319",
    telefono: "+57 312 770 4455",
    email: "natalia.psico@siggysst.co",
    tarifa_hora: 125000,
    pila_periodo: "2026-10",
    numero_planilla_pila: "PILA-SOI-99481255",
    arl_afiliada: "ARL SURA (Clase Riesgo III)",
    eps_afiliada: "EPS SURA",
    soporte_pago_url: "storage://auditoria-operaciones/2026-10/pila-natalia-99481255.pdf",
    verificado_por_operaciones: true,
    bloqueado_para_servicio: false,
  },
];

