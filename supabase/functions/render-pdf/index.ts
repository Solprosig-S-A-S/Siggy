import { readRequestText } from "../_shared/requestBody.ts";
import { hasCoordinates, normalizeMapLocation } from "../_shared/location.ts";
import { requireAccess, assertLine, AccessError } from "../_shared/authorization.ts";
import { handleCorsPreflight, jsonResponse } from "../_shared/cors.ts";
import { canSeeEconomics } from "../_shared/accessControl.ts";
import { generateBinaryPdfSalida1A, generateBinaryPdfSalida1B, DualDocumentCompilerInput } from "../_shared/pdfCompiler.ts";

Deno.serve(async req => {
  const preflight = handleCorsPreflight(req);
  if (preflight) return preflight;
  if (req.method !== "POST") return jsonResponse({ message: "Método no permitido." }, 405);
  try {
    const accessContext = await requireAccess(req, ["gerencia_general", "admin_operaciones", "ludica_vivencial", "tecnica_higiene"]);
    const body = JSON.parse(await readRequestText(req, 8000));
    if (!/^[\da-f-]{36}$/i.test(body.cotizacion_id || "")) return jsonResponse({ message: "Identificador de propuesta no válido." }, 400);
    const client = accessContext.admin;
    const { data: quote, error } = await client.from("cotizaciones").select("*, empresas(*), facilitadores(*)").eq("id", body.cotizacion_id).single();
    if (error || !quote) return jsonResponse({ message: "No se encontró la propuesta guardada." }, 404);
    assertLine(accessContext.role, quote.linea_operativa);
    const includeEconomic = canSeeEconomics(accessContext.role, quote.linea_operativa);
    const technical = quote.propuesta_tecnica_payload || {}, economic = quote.propuesta_economica_payload || {};
    const venue = normalizeMapLocation(quote.activity_location || technical.ubicacion_actividad);
    if (!hasCoordinates(venue)) throw new Error("Selecciona y guarda la ubicación de la actividad en el mapa antes de emitir el documento.");
    const company = quote.empresas || {}, person = quote.facilitadores || {};
    const methodology = technical.ficha_metodologica || {}, logistics = technical.logistica_sin_compras_manuales || {};
    const fees = economic.desglose_honorarios || {}, supplies = economic.desglose_insumos_domicilio || {}, transport = economic.desglose_transporte_parametrico || {}, totals = economic.liquidacion_final || {};
    const phases = technical.cronograma_minutos || technical.cronograma || [];
    const title = methodology.titulo_intervencion || technical.titulo;
    const objective = methodology.objetivo_general_pedagogico || technical.objetivo;
    const narrative = methodology.metodologia_vivencial_detalle || technical.metodologia;
    if (!company.nombre_razon_social || !company.nit || !title || !objective || !narrative || phases.length < 2) throw new Error("Completa empresa, objetivo, metodología y cronograma antes de emitir el documento.");
    const number = (value: unknown, field: string) => {
      if (value === null || value === undefined || !Number.isFinite(Number(value)) || Number(value) < 0) {
        if (!includeEconomic) return 0;
        throw new Error(`Falta un importe válido: ${field}.`);
      }
      return Number(value);
    };
    const input: DualDocumentCompilerInput = {
      consecutivo: quote.codigo_consecutivo, canal: quote.canal,
      nombreArl: quote.nombre_arl || technical.nombre_arl || economic.nombre_arl || (quote.canal === "ARL_SURA" ? "ARL SURA" : "Particular"),
      empresaNombre: company.nombre_razon_social, empresaNit: company.nit,
      contactoEmail: company.contacto_email || "", gestorSuraEmail: company.gestor_sura_email || "", municipioDestino: quote.municipio_destino || "Por completar",
      activityLocation: venue,
      aforo: quote.aforo, duracionHoras: quote.duracion_horas, espacio: quote.espacio,
      dinamica: {
        titulo: title, objetivo_pedagogico: objective, normativa_sst_referencia: methodology.marco_normativo_sst || "Por completar",
        requerimientos_empresa: logistics.requerimientos_locativos_empresa_usuaria || technical.requerimientos_empresa || [], fotos_referencia_urls: technical.galeria_referencia_storage || [], linea: quote.linea_operativa
      } as any,
      cronogramaEscalado: phases, notasMetodologicas: narrative, objetivosEspecificos: methodology.objetivos_especificos || [], impactoEsperado: methodology.impacto_esperado_indicadores || "",
      insumosIncluidos: (supplies.items_valorizados || []).map((item: any) => ({ sku: item.sku, nombre_insumo: item.nombre_insumo, cantidad: item.cantidad, proveedor_principal: item.proveedor_principal || supplies.proveedor_homologado || "Por asignar", subtotal: number(item.subtotal ?? item.subtotal_item, "insumo") })),
      zonaTransporte: { codigo_zona: transport.codigo_zona || "Por asignar", nombre_zona: quote.municipio_destino || "Por completar", proveedor_transporte_nombre: transport.proveedor_transporte || "Por asignar", proveedor_telefono: "" } as any,
      facilitador: { nombre_completo: person.nombre_completo || "Por asignar", licencia_sst_numero: person.licencia_sst_numero || "Por verificar", numero_planilla_pila: "Consultar soporte vigente", pila_periodo: "Por verificar", arl_afiliada: "Por verificar" } as any,
      images: quote.document_images || [],
      layout: { ...technical.document_layout, commercial: economic.document_layout_commercial || technical.document_layout?.commercial },
      liquidacion: {
        tarifaHora: number(economic.tarifaHora ?? fees.tarifa_hora_aplicada, "tarifa"), factorAforo: number(economic.factorAforo ?? fees.factor_aforo_aplicado, "factor de aforo"),
        subtotalHonorarios: number(quote.subtotal_honorarios ?? fees.subtotal_honorarios, "honorarios"), subtotalInsumos: number(quote.subtotal_insumos ?? supplies.subtotal_insumos, "insumos"),
        costoTransporte: number(quote.costo_transporte ?? transport.costo_total_transporte, "transporte"), subtotalOperativo: number(quote.subtotal_operativo ?? totals.subtotal_operativo, "subtotal"),
        margenPorcentaje: number(quote.margen_comercial_porcentaje ?? totals.margen_comercial_porcentaje, "margen"), valorMargen: number(quote.valor_margen_comercial ?? totals.valor_margen_comercial, "administración"),
        baseGravable: number(quote.base_gravable ?? totals.base_gravable, "base"), ivaPorcentaje: number(quote.iva_porcentaje ?? totals.iva_porcentaje, "IVA"),
        valorIva: number(quote.valor_iva ?? totals.valor_iva, "impuesto"), totalPropuesta: number(quote.total_propuesta ?? totals.total_neto_pagar, "total"),
      },
    };
    const technicalBytes = generateBinaryPdfSalida1A(input);
    const bucket = client.storage.from("propuestas-pdf");
    async function upload(bytes: Uint8Array, name: string) {
      const path = `${quote.codigo_consecutivo}/${name}`;
      const { error } = await bucket.upload(path, bytes, { contentType: "application/pdf", upsert: true });
      if (error) throw new Error(`No se pudo guardar el PDF: ${error.message}`);
      const { data, error: signedError } = await bucket.createSignedUrl(path, 60 * 60 * 24 * 7);
      if (signedError || !data?.signedUrl) throw new Error("No se pudo crear el acceso al documento.");
      return data.signedUrl;
    }
    const technicalUrl = await upload(technicalBytes, "PROPUESTA_METODOLOGICA.pdf");
    const economicBytes = includeEconomic ? generateBinaryPdfSalida1B(input) : null;
    const economicUrl = economicBytes ? await upload(economicBytes, "PROPUESTA_ECONOMICA.pdf") : null;
    const { error: saveError } = await client.from("cotizaciones").update({ pdf_tecnico_url: technicalUrl, ...(includeEconomic ? { pdf_economico_url: economicUrl } : {}) }).eq("id", quote.id);
    if (saveError) throw new Error("Los PDF se generaron, pero no se pudo actualizar la propuesta.");
    return jsonResponse({ status: "BINARY_PDF_RENDERED", pdf_tecnico_url: technicalUrl, ...(includeEconomic ? { pdf_economico_url: economicUrl, bytes_salida_1b: economicBytes!.length } : {}), bytes_salida_1a: technicalBytes.length });
  } catch (error) {
    if (error instanceof AccessError) return jsonResponse({ message: error.message }, error.status); return jsonResponse({ message: error instanceof Error ? error.message : "No se pudo generar el PDF." }, 422);
  }
});
