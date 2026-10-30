import { DinamicaRagItem, FacilitadorConPila, ZonaTransporte } from "../types/enterprise";

// Form placeholders, never persisted as operational records.
export const EMPTY_DINAMICA: DinamicaRagItem = {
  id: "", codigo_dinamica: "", linea: "LUDICA_VIVENCIAL", titulo: "", objetivo_pedagogico: "", descripcion_metodologica: "",
  normativa_sst_referencia: "", fases_cronograma: [], requerimientos_empresa: [], insumos_skus: [], fotos_referencia_urls: [],
  tarifa_hora_sura: 0, tarifa_hora_particular: 0,
};
export const EMPTY_FACILITADOR: FacilitadorConPila = {
  id: "", documento_identidad: "", nombre_completo: "", linea_operativa: "LUDICA_VIVENCIAL", especialidad: "", licencia_sst_numero: "", telefono: "", email: "",
  tarifa_hora: 0, pila_periodo: "", numero_planilla_pila: "", arl_afiliada: "", eps_afiliada: "", soporte_pago_url: "", verificado_por_operaciones: false, bloqueado_para_servicio: true,
};
export const EMPTY_ZONA: ZonaTransporte = {
  id: "", codigo_zona: "", nombre_zona: "", municipios_incluidos: [], tarifa_base_transporte: 0, peajes_estimados: 0,
  viaticos_alimentacion: 0, tiempo_desplazamiento_min: 0, proveedor_transporte_nombre: "", proveedor_telefono: "",
};
