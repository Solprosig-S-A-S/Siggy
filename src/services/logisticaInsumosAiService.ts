// ==============================================================================
// SIGGY SST ENTERPRISE v4.5 — SERVICIO DE LOGÍSTICA, COMPRAS Y EMPAQUE DE CAMPO
// Gestiona la lista de insumos a comprar, equipos de bodega y checklist de campo
// para una orden aprobada, sin inventar datos falsos ni tiendas ficticias.
// ==============================================================================

import { getSupabaseClient, isLiveSupabaseConfigured } from "../lib/supabase";
import { appStorage as localStorage, captureAccountGuard } from "../lib/accountStorage";
import { requestGeminiJson } from "./geminiClient";

export interface ItemInsumoComprar {
  id: string;
  nombre: string;
  categoria:
    | "PAPELERIA"
    | "BIOSEGURIDAD"
    | "CONSUMIBLE_LUDICO"
    | "PREMIOS_INCENTIVOS"
    | "FERRETERIA_SST"
    | "ALIMENTACION_HIDRATACION";
  cantidad: number;
  unidad: string;
  costoUnitarioEstimado: number;
  costoTotalEstimado: number;
  proveedorSugerido: string;
  justificacion: string;
  comprado: boolean;
  compradoPor?: string;
  fechaCompra?: string;
}

export interface ItemLogisticaLlevar {
  id: string;
  nombre: string;
  categoria:
    | "EQUIPOS_TECH"
    | "MATERIAL_LUDICO"
    | "SEGURIDAD_BOTIQUIN"
    | "AUDIO_MULTIMEDIA"
    | "INFRAESTRUCTURA_ELECTRICA"
    | "DOCUMENTAL";
  cantidad: number;
  origen: "BODEGA_SOLPROSIG" | "CUSTODIA_FACILITADOR" | "PROVEEDOR_EXTERNO";
  codigoActivo?: string;
  verificadoSalida: boolean;
  verificadoRetorno: boolean;
  estadoRetorno?: "OPTIMO" | "USADO" | "DANADO" | "EXTRAVIADO";
  observaciones?: string;
}

export interface ChecklistCampoPaso {
  id: string;
  fase: "PREVIO_SALIDA" | "MONTAJE_EN_SITIO" | "CIERRE_Y_DESMONTE";
  tarea: string;
  responsable: "FACILITADOR" | "COORDINADOR_LOGISTICA" | "COMPRADOR";
  completado: boolean;
}

export interface PlanLogisticoOrden {
  id: string;
  consecutivoCotizacion: string;
  empresaNombre: string;
  tematicaSst: string;
  aforoPersonas: number;
  duracionHoras: number;
  facilitadorNombre: string;
  facilitadorId?: string;
  fechaEvento?: string;
  lugarDireccion: string;
  resumenEjecutivoIA: string;
  itemsComprar: ItemInsumoComprar[];
  itemsLlevar: ItemLogisticaLlevar[];
  checklistOperativo: ChecklistCampoPaso[];
  presupuestoTotalCompras: number;
  estadoPlan: "BORRADOR" | "LISTO_PARA_EMPAQUE" | "EN_CAMPO" | "RETORNADO_BODEGA";
  generadoPor: "GEMINI_AI" | "MANUAL";
  actualizadoEn: string;
}

export interface GenerarPlanLogisticoInput {
  consecutivoCotizacion: string;
  empresaNombre: string;
  tematicaSst: string;
  aforoPersonas: number;
  duracionHoras: number;
  facilitadorNombre: string;
  facilitadorId?: string;
  fechaEvento?: string;
  lugarDireccion?: string;
  canal?: string;
  requiereEquiposTech?: boolean;
  tipoEquipoTech?: string;
  cantidadEquiposTech?: number;
  insumosPropuesta?: Array<{
    nombre_insumo: string;
    cantidad?: number;
    costo_unitario?: number;
  }>;
  customInstructions?: string;
}

const STORAGE_KEY_PREFIX = "siggy_plan_logistico_";

const DEMO_ASSET_CODES = new Set([
  "ACT-BOT-01",
  "ACT-PEN-01",
  "ACT-AUD-01",
  "ACT-EXT-01",
  "ACC-TECH-01",
  "KIT-SST-VIAL",
  "KIT-SST-ERGO",
  "KIT-SST-LUDICA",
  "DOC-CAMPO-01",
  "ACT-VR-01 al 04",
  "ACT-TAB-01 al 03",
]);

const DEMO_ITEM_NAMES = [
  "esferos negros punta fina",
  "alcohol glicerinado 500ml",
  "papelógrafos adhesivos",
  "botellas de agua mineral 600ml",
  "pliegos de papel bond",
  "marcadores borrables y permanentes surtidos",
  "botiquín portátil tipo a con dotación reglamentaria",
  "pendón roll-up corporativo solprosig",
  "bafle portátil recargable bluetooth 120w",
  "bafle recargable bluetooth 120w",
];

const DEMO_PROVIDERS = [
  "papelería panamericana",
  "almacén éxito",
];

export function isDemoPlanLogistico(plan: Partial<PlanLogisticoOrden> | null | undefined): boolean {
  if (!plan || typeof plan !== "object") return false;
  if ((plan as any).generadoPor === "MOTOR_SST_ALGORITMICO" || (plan as any).generado_por === "MOTOR_SST_ALGORITMICO") {
    return true;
  }
  const emp = String(plan.empresaNombre || (plan as any).empresa_nombre || "").trim();
  const fac = String(plan.facilitadorNombre || (plan as any).facilitador_nombre || "").trim();
  if (emp === "Empresa Cliente" && fac === "Facilitador Solprosig") {
    return true;
  }
  const comprar: any[] = Array.isArray(plan.itemsComprar)
    ? plan.itemsComprar
    : Array.isArray((plan as any).items_comprar)
    ? (plan as any).items_comprar
    : [];
  for (const item of comprar) {
    const nombre = String(item?.nombre || "").toLowerCase().trim();
    const prov = String(item?.proveedorSugerido || "").toLowerCase().trim();
    if (DEMO_ITEM_NAMES.some((n) => nombre.includes(n))) return true;
    if (DEMO_PROVIDERS.some((p) => prov.includes(p))) return true;
  }
  const llevar: any[] = Array.isArray(plan.itemsLlevar)
    ? plan.itemsLlevar
    : Array.isArray((plan as any).items_llevar)
    ? (plan as any).items_llevar
    : [];
  for (const item of llevar) {
    const code = String(item?.codigoActivo || "").trim();
    const nombre = String(item?.nombre || "").toLowerCase().trim();
    if (DEMO_ASSET_CODES.has(code)) return true;
    if (DEMO_ITEM_NAMES.some((n) => nombre.includes(n))) return true;
  }
  return false;
}

export class LogisticaInsumosAiService {
  /**
   * Purga planes demostrativos o autogenerados con datos falsos en LocalStorage y Supabase
   */
  static async purgarPlanesDemo(consecutivosConocidos: string[] = []): Promise<void> {
    const keysToCheck = new Set<string>(
      consecutivosConocidos.filter(Boolean).map((c) => `${STORAGE_KEY_PREFIX}${c}`)
    );

    if (typeof window !== "undefined" && window.localStorage) {
      for (let i = 0; i < window.localStorage.length; i++) {
        const k = window.localStorage.key(i);
        if (k && k.includes(STORAGE_KEY_PREFIX)) {
          keysToCheck.add(k.slice(k.indexOf(STORAGE_KEY_PREFIX)));
        }
      }
    }

    for (const key of keysToCheck) {
      try {
        const raw = localStorage.getItem(key);
        if (raw) {
          const parsed = JSON.parse(raw);
          if (isDemoPlanLogistico(parsed)) {
            localStorage.removeItem(key);
          }
        }
      } catch {
        // Ignorar
      }
    }

    if (isLiveSupabaseConfigured()) {
      try {
        const client = getSupabaseClient();
        if (client) {
          const { data } = await client
            .from("logistica_ordenes_insumos")
            .select("id, consecutivo_cotizacion, empresa_nombre, facilitador_nombre, generado_por, items_comprar, items_llevar");
          if (Array.isArray(data)) {
            for (const row of data) {
              if (isDemoPlanLogistico(row)) {
                await client.from("logistica_ordenes_insumos").delete().eq("id", row.id);
                localStorage.removeItem(`${STORAGE_KEY_PREFIX}${row.consecutivo_cotizacion}`);
              }
            }
          }
        }
      } catch {
        // Ignorar si no hay sesión
      }
    }
  }

  /**
   * Crea un plan logístico en blanco para registrar compras y equipos manualmente
   */
  static async crearPlanVacio(input: GenerarPlanLogisticoInput): Promise<PlanLogisticoOrden> {
    const plan: PlanLogisticoOrden = {
      id: `plan-${input.consecutivoCotizacion}`,
      consecutivoCotizacion: input.consecutivoCotizacion,
      empresaNombre: input.empresaNombre.trim() || "Sin empresa asignada",
      tematicaSst: input.tematicaSst.trim() || "Por definir",
      aforoPersonas: Math.max(1, input.aforoPersonas || 1),
      duracionHoras: Math.max(1, input.duracionHoras || 1),
      facilitadorNombre: input.facilitadorNombre.trim() || "Sin asignar",
      facilitadorId: input.facilitadorId,
      fechaEvento: input.fechaEvento,
      lugarDireccion: input.lugarDireccion?.trim() || "Por definir",
      resumenEjecutivoIA: "",
      itemsComprar: [],
      itemsLlevar: [],
      checklistOperativo: [],
      presupuestoTotalCompras: 0,
      estadoPlan: "BORRADOR",
      generadoPor: "MANUAL",
      actualizadoEn: new Date().toISOString(),
    };
    await this.guardarPlan(plan);
    return plan;
  }

  /**
   * Genera el plan logístico para una orden usando Gemini AI cuando el usuario lo solicita explícitamente.
   * No recurre a ningún generador falso determinístico si la IA falla.
   */
  static async generarPlanLogisticoParaCotizacion(
    input: GenerarPlanLogisticoInput
  ): Promise<PlanLogisticoOrden> {
    if (!input.consecutivoCotizacion?.trim()) {
      throw new Error("Selecciona una cotización válida antes de generar el plan logístico.");
    }
    const aforo = Math.max(1, input.aforoPersonas || 1);
    const duracion = Math.max(1, input.duracionHoras || 1);
    const direccion = input.lugarDireccion?.trim() || "Por definir";

    const plan = await this.generarConGemini(input, aforo, duracion, direccion);
    await this.guardarPlan(plan);
    return plan;
  }

  /**
   * Generación con Gemini AI en formato JSON estricto
   */
  private static async generarConGemini(
    input: GenerarPlanLogisticoInput,
    aforo: number,
    duracion: number,
    direccion: string
  ): Promise<PlanLogisticoOrden> {
    const systemPrompt = `Actúa como el Director de Logística Operativa y Aprovisionamiento SST de Solprosig S.A.S.
Tu misión es estructurar el plan de compras y empaque para el servicio SST descrito.

REGLAS ESTRICTAS:
1. No inventes nombres de comercios minoristas ni marcas comerciales para proveedorSugerido; usa categorías de proveedor reales como 'Proveedor homologado de papelería', 'Proveedor de bioseguridad', 'Bodega interna' o 'Por asignar'.
2. ITEMS A COMPRAR (Consumibles fungibles estrictamente necesarios para la temática '${input.tematicaSst}'):
   - Calcula cantidades según el aforo de ${aforo} personas y duración de ${duracion} horas.
   - Incluye: nombre, categoria ('PAPELERIA'|'BIOSEGURIDAD'|'CONSUMIBLE_LUDICO'|'PREMIOS_INCENTIVOS'|'FERRETERIA_SST'|'ALIMENTACION_HIDRATACION'), cantidad (entero > 0), unidad, costoUnitarioEstimado (COP), proveedorSugerido y justificacion.
3. ITEMS A LLEVAR (Equipos o materiales de bodega requeridos por la actividad):
   - Incluye únicamente lo necesario para la temática '${input.tematicaSst}'${input.requiereEquiposTech ? ` y ${input.cantidadEquiposTech || 1}x ${input.tipoEquipoTech}` : ""}.
4. CHECKLIST OPERATIVO:
   - Tareas ordenadas en fases: 'PREVIO_SALIDA', 'MONTAJE_EN_SITIO' y 'CIERRE_Y_DESMONTE'.

Devuelve EXCLUSIVAMENTE un objeto JSON válido con la estructura:
{
  "resumenEjecutivo": "string",
  "itemsComprar": [
    {
      "nombre": "string",
      "categoria": "PAPELERIA",
      "cantidad": 1,
      "unidad": "unidades",
      "costoUnitarioEstimado": 10000,
      "proveedorSugerido": "Por asignar",
      "justificacion": "string"
    }
  ],
  "itemsLlevar": [
    {
      "nombre": "string",
      "categoria": "MATERIAL_LUDICO",
      "cantidad": 1,
      "origen": "BODEGA_SOLPROSIG",
      "observaciones": "string"
    }
  ],
  "checklistOperativo": [
    {
      "fase": "PREVIO_SALIDA",
      "tarea": "string",
      "responsable": "FACILITADOR"
    }
  ]
}`;

    const promptText = `Cotización: ${input.consecutivoCotizacion}
Empresa: ${input.empresaNombre}
Temática SST: ${input.tematicaSst}
Aforo: ${aforo} participantes
Duración: ${duracion} horas
Facilitador: ${input.facilitadorNombre}
Lugar: ${direccion}
Requiere Equipos Tech: ${input.requiereEquiposTech ? `SÍ (${input.cantidadEquiposTech}x ${input.tipoEquipoTech})` : "NO"}
${input.customInstructions ? `Instrucciones adicionales: ${input.customInstructions}` : ""}`;

    const parsed = await requestGeminiJson(systemPrompt, [{ text: promptText }]);

    const itemsComprar: ItemInsumoComprar[] = (parsed.itemsComprar || []).map(
      (raw: any, index: number) => {
        const qty = Math.max(1, Number(raw.cantidad) || 1);
        const unitCost = Math.max(0, Number(raw.costoUnitarioEstimado) || 0);
        return {
          id: `compra-${index + 1}-${Date.now()}`,
          nombre: String(raw.nombre || "Insumo"),
          categoria: raw.categoria || "CONSUMIBLE_LUDICO",
          cantidad: qty,
          unidad: String(raw.unidad || "unidades"),
          costoUnitarioEstimado: unitCost,
          costoTotalEstimado: qty * unitCost,
          proveedorSugerido: String(raw.proveedorSugerido || "Por asignar"),
          justificacion: String(raw.justificacion || ""),
          comprado: false,
        };
      }
    );

    const itemsLlevar: ItemLogisticaLlevar[] = (parsed.itemsLlevar || []).map(
      (raw: any, index: number) => ({
        id: `llevar-${index + 1}-${Date.now()}`,
        nombre: String(raw.nombre || "Equipo de bodega"),
        categoria: raw.categoria || "MATERIAL_LUDICO",
        cantidad: Math.max(1, Number(raw.cantidad) || 1),
        origen: raw.origen || "BODEGA_SOLPROSIG",
        codigoActivo: raw.codigoActivo,
        verificadoSalida: false,
        verificadoRetorno: false,
        observaciones: raw.observaciones,
      })
    );

    const checklistOperativo: ChecklistCampoPaso[] = (parsed.checklistOperativo || []).map(
      (raw: any, index: number) => ({
        id: `check-${index + 1}-${Date.now()}`,
        fase: raw.fase || "PREVIO_SALIDA",
        tarea: String(raw.tarea || "Verificación operativa"),
        responsable: raw.responsable || "FACILITADOR",
        completado: false,
      })
    );

    const presupuestoTotalCompras = itemsComprar.reduce(
      (acc, it) => acc + it.costoTotalEstimado,
      0
    );

    return {
      id: `plan-${input.consecutivoCotizacion}`,
      consecutivoCotizacion: input.consecutivoCotizacion,
      empresaNombre: input.empresaNombre,
      tematicaSst: input.tematicaSst,
      aforoPersonas: aforo,
      duracionHoras: duracion,
      facilitadorNombre: input.facilitadorNombre,
      facilitadorId: input.facilitadorId,
      fechaEvento: input.fechaEvento,
      lugarDireccion: direccion,
      resumenEjecutivoIA: parsed.resumenEjecutivo || "",
      itemsComprar,
      itemsLlevar,
      checklistOperativo,
      presupuestoTotalCompras,
      estadoPlan: "LISTO_PARA_EMPAQUE",
      generadoPor: "GEMINI_AI",
      actualizadoEn: new Date().toISOString(),
    };
  }

  /**
   * Guarda o actualiza el plan en LocalStorage y en Supabase
   */
  static async guardarPlan(plan: PlanLogisticoOrden): Promise<void> {
    const assertAccount = captureAccountGuard();
    const key = `${STORAGE_KEY_PREFIX}${plan.consecutivoCotizacion}`;

    if (isLiveSupabaseConfigured()) {
      const client = getSupabaseClient();
      if (!client) throw new Error("No hay conexión con Supabase para guardar el plan logístico.");
      const payload = {
        consecutivo_cotizacion: plan.consecutivoCotizacion,
        empresa_nombre: plan.empresaNombre,
        tematica_sst: plan.tematicaSst,
        aforo_personas: plan.aforoPersonas,
        duracion_horas: plan.duracionHoras,
        facilitador_id: plan.facilitadorId || null,
        facilitador_nombre: plan.facilitadorNombre || null,
        lugar_direccion: plan.lugarDireccion,
        resumen_ejecutivo_ia: plan.resumenEjecutivoIA,
        items_comprar: plan.itemsComprar,
        items_llevar: plan.itemsLlevar,
        checklist_operativo: plan.checklistOperativo,
        presupuesto_total_compras: plan.presupuestoTotalCompras,
        estado_plan: plan.estadoPlan,
        generado_por: plan.generadoPor,
        actualizado_en: new Date().toISOString(),
      };

      const { error } = await client
        .from("logistica_ordenes_insumos")
        .upsert(payload, { onConflict: "consecutivo_cotizacion" });
      assertAccount();
      if (error) {
        throw new Error(error.message || "No se pudo guardar el plan logístico en Supabase.");
      }
    }

    localStorage.setItem(key, JSON.stringify(plan));
  }

  /**
   * Obtiene el plan logístico de una cotización (filtrando y eliminando cualquier registro falso/demo)
   */
  static async obtenerPlanLogistico(
    consecutivo: string
  ): Promise<PlanLogisticoOrden | null> {
    const assertAccount = captureAccountGuard();
    if (!consecutivo) return null;

    if (isLiveSupabaseConfigured()) {
      try {
        const client = getSupabaseClient();
        if (client) {
          const { data, error } = await client
            .from("logistica_ordenes_insumos")
            .select("*")
            .eq("consecutivo_cotizacion", consecutivo)
            .maybeSingle();
          assertAccount();

          if (!error && data) {
            if (isDemoPlanLogistico(data)) {
              await client.from("logistica_ordenes_insumos").delete().eq("id", data.id);
              localStorage.removeItem(`${STORAGE_KEY_PREFIX}${consecutivo}`);
              return null;
            }
            let localPlan: PlanLogisticoOrden | null = null;
            try {
              const rawLocal = localStorage.getItem(`${STORAGE_KEY_PREFIX}${consecutivo}`);
              if (rawLocal) localPlan = JSON.parse(rawLocal) as PlanLogisticoOrden;
            } catch {}
            const plan: PlanLogisticoOrden = {
              id: data.id,
              consecutivoCotizacion: data.consecutivo_cotizacion,
              empresaNombre: data.empresa_nombre,
              tematicaSst: data.tematica_sst,
              aforoPersonas: data.aforo_personas,
              duracionHoras: Number(data.duracion_horas),
              fechaEvento: data.fecha_evento || localPlan?.fechaEvento,
              facilitadorNombre: data.facilitador_nombre,
              facilitadorId: data.facilitador_id,
              lugarDireccion: data.lugar_direccion,
              resumenEjecutivoIA: data.resumen_ejecutivo_ia,
              itemsComprar: (data.items_comprar as ItemInsumoComprar[]) || [],
              itemsLlevar: (data.items_llevar as ItemLogisticaLlevar[]) || [],
              checklistOperativo:
                (data.checklist_operativo as ChecklistCampoPaso[]) || [],
              presupuestoTotalCompras: Number(data.presupuesto_total_compras) || 0,
              estadoPlan: data.estado_plan,
              generadoPor: data.generado_por === "GEMINI_AI" ? "GEMINI_AI" : "MANUAL",
              actualizadoEn: data.actualizado_en,
            };
            localStorage.setItem(
              `${STORAGE_KEY_PREFIX}${consecutivo}`,
              JSON.stringify(plan)
            );
            return plan;
          }
        }
      } catch {
        // Fallback to local
      }
    }

    try {
      const raw = localStorage.getItem(`${STORAGE_KEY_PREFIX}${consecutivo}`);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (isDemoPlanLogistico(parsed)) {
          localStorage.removeItem(`${STORAGE_KEY_PREFIX}${consecutivo}`);
          return null;
        }
        return parsed;
      }
    } catch {
      return null;
    }

    return null;
  }

  /**
   * Cambia el estado de compra de un ítem
   */
  static async toggleItemComprado(
    consecutivo: string,
    itemId: string,
    compradoPor?: string
  ): Promise<PlanLogisticoOrden | null> {
    const plan = await this.obtenerPlanLogistico(consecutivo);
    if (!plan) return null;

    plan.itemsComprar = plan.itemsComprar.map((item) => {
      if (item.id === itemId) {
        const nextState = !item.comprado;
        return {
          ...item,
          comprado: nextState,
          compradoPor: nextState ? compradoPor || "Compras Solprosig" : undefined,
          fechaCompra: nextState ? new Date().toISOString() : undefined,
        };
      }
      return item;
    });

    plan.actualizadoEn = new Date().toISOString();
    await this.guardarPlan(plan);
    return plan;
  }

  /**
   * Cambia el estado de verificación de un ítem de bodega (salida o retorno)
   */
  static async actualizarVerificacionLlevar(
    consecutivo: string,
    itemId: string,
    campo: "salida" | "retorno",
    valor: boolean,
    observaciones?: string
  ): Promise<PlanLogisticoOrden | null> {
    const plan = await this.obtenerPlanLogistico(consecutivo);
    if (!plan) return null;

    plan.itemsLlevar = plan.itemsLlevar.map((item) => {
      if (item.id === itemId) {
        return {
          ...item,
          verificadoSalida: campo === "salida" ? valor : item.verificadoSalida,
          verificadoRetorno: campo === "retorno" ? valor : item.verificadoRetorno,
          observaciones: observaciones !== undefined ? observaciones : item.observaciones,
        };
      }
      return item;
    });

    plan.actualizadoEn = new Date().toISOString();
    await this.guardarPlan(plan);
    return plan;
  }

  /**
   * Cambia el estado de un paso del checklist de campo
   */
  static async toggleChecklistPaso(
    consecutivo: string,
    pasoId: string
  ): Promise<PlanLogisticoOrden | null> {
    const plan = await this.obtenerPlanLogistico(consecutivo);
    if (!plan) return null;

    plan.checklistOperativo = plan.checklistOperativo.map((p) => {
      if (p.id === pasoId) {
        return { ...p, completado: !p.completado };
      }
      return p;
    });

    plan.actualizadoEn = new Date().toISOString();
    await this.guardarPlan(plan);
    return plan;
  }

  /**
   * Agrega un ítem de compra o de empaque de forma manual
   */
  static async agregarItemManual(
    consecutivo: string,
    tipo: "COMPRAR" | "LLEVAR",
    item: Partial<ItemInsumoComprar> | Partial<ItemLogisticaLlevar>
  ): Promise<PlanLogisticoOrden | null> {
    const plan = await this.obtenerPlanLogistico(consecutivo);
    if (!plan) return null;

    if (tipo === "COMPRAR") {
      const nuevo: ItemInsumoComprar = {
        id: `manual-c-${Date.now()}`,
        nombre: item.nombre || "Insumo de compra",
        categoria: (item as any).categoria || "PAPELERIA",
        cantidad: Math.max(1, Math.floor(Number((item as any).cantidad) || 1)),
        unidad: (item as any).unidad || "unidades",
        costoUnitarioEstimado: Math.max(0, Number((item as any).costoUnitarioEstimado) || 0),
        costoTotalEstimado:
          Math.max(1, Math.floor(Number((item as any).cantidad) || 1)) *
          Math.max(0, Number((item as any).costoUnitarioEstimado) || 0),
        proveedorSugerido: (item as any).proveedorSugerido || "Por asignar",
        justificacion: (item as any).justificacion || "Añadido manualmente por logística.",
        comprado: false,
      };
      plan.itemsComprar.push(nuevo);
      plan.presupuestoTotalCompras = plan.itemsComprar.reduce(
        (acc, it) => acc + it.costoTotalEstimado,
        0
      );
    } else {
      const nuevo: ItemLogisticaLlevar = {
        id: `manual-l-${Date.now()}`,
        nombre: item.nombre || "Equipo de bodega",
        categoria: (item as any).categoria || "MATERIAL_LUDICO",
        cantidad: Math.max(1, (item as any).cantidad || 1),
        origen: (item as any).origen || "BODEGA_SOLPROSIG",
        codigoActivo: (item as any).codigoActivo,
        verificadoSalida: false,
        verificadoRetorno: false,
        observaciones: (item as any).observaciones,
      };
      plan.itemsLlevar.push(nuevo);
    }

    plan.actualizadoEn = new Date().toISOString();
    await this.guardarPlan(plan);
    return plan;
  }
}
