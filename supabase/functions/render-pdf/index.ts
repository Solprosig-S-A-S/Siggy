import { quotationDocumentHash, quotationPdfPath } from "../_shared/quotationAcceptanceToken.ts";
import { hasConfirmedQuotationBudget, quotationDurationHours } from "../_shared/quotationBudgetGate.ts";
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
    if (["DESPACHADO", "EJECUTADO_AUDITADO"].includes(quote.estado)) {
      if (!["1A", "1B"].includes(body.variant)) return jsonResponse({ message: "Elige un PDF de la versión despachada." }, 409);
      const kind = body.variant === "1A" ? "technical" : "economic";
      if (kind === "economic" && !includeEconomic) throw new AccessError("Tu perfil no permite descargar la propuesta económica.", 403);
      const { data: original, error } = await client.from("quotation_acceptance_links")
        .select("technical_pdf_url,economic_pdf_url").eq("quote_id", quote.id).eq("recipient_kind", "empresa").maybeSingle();
      if (error) throw new Error("No se pudo consultar el PDF archivado.");
      const reference = kind === "technical"
        ? original?.technical_pdf_url ?? quote.pdf_tecnico_url
        : original?.economic_pdf_url ?? quote.pdf_economico_url;
      if (!reference) return jsonResponse({ message: "Esta versión no tiene un PDF archivado." }, 404);
      const path = quotationPdfPath(reference, Deno.env.get("SUPABASE_URL") || "", quote.id, kind, quote.codigo_consecutivo);
      const options = body.download === true ? { download: quote.codigo_consecutivo + "_" + path.split("/").at(-1) } : undefined;
      const { data: signed, error: signError } = await client.storage.from("propuestas-pdf").createSignedUrl(path, 300, options);
      if (signError || !signed?.signedUrl) throw new Error("No se pudo abrir el PDF archivado.");
      return jsonResponse({ status: "ARCHIVED_PDF", url: signed.signedUrl });
    }
    if (!["DESPACHADO", "EJECUTADO_AUDITADO"].includes(quote.estado) && !hasConfirmedQuotationBudget(quote)) {
      return jsonResponse({ message: "Confirma el presupuesto y guarda la propuesta generada antes de emitir los PDF." }, 409);
    }
    const venue = normalizeMapLocation(quote.activity_location || technical.ubicacion_actividad);
    if (!hasCoordinates(venue)) throw new Error("Selecciona y guarda la ubicación de la actividad en el mapa antes de emitir el documento.");
    const company = quote.empresas || {}, person = quote.facilitadores || {};
    const methodology = technical.ficha_metodologica || {}, logistics = technical.logistica_sin_compras_manuales || {};
    const fees = economic.desglose_honorarios || {}, supplies = economic.desglose_insumos_domicilio || {}, transport = economic.desglose_transporte_parametrico || {}, totals = economic.liquidacion_final || {};
    const phases = technical.cronograma_minutos || technical.cronograma || [];
    const title = methodology.titulo_intervencion || technical.titulo;
    const objective = methodology.objetivo_general_pedagogico || technical.objetivo;
    const narrative = methodology.metodologia_vivencial_detalle || technical.metodologia;
    if (!company.nombre_razon_social || !company.nit || !title || !objective || !narrative || !Array.isArray(phases) || !phases.length) {
      throw new Error("Completa empresa, objetivo, metodología y al menos una fase del cronograma antes de emitir el documento.");
    }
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
      aforo: quote.aforo, duracionHoras: quotationDurationHours(quote.duracion_horas, technical) ?? quote.duracion_horas, espacio: quote.espacio,
      dinamica: {
        titulo: title, objetivo_pedagogico: objective, normativa_sst_referencia: methodology.marco_normativo_sst || "Por completar",
        requerimientos_empresa: logistics.requerimientos_locativos_empresa_usuaria || technical.requerimientos_empresa || [], fotos_referencia_urls: technical.galeria_referencia_storage || [], linea: quote.linea_operativa
      } as any,
      cronogramaEscalado: phases, notasMetodologicas: narrative, objetivosEspecificos: methodology.objetivos_especificos || [], impactoEsperado: methodology.impacto_esperado_indicadores || "",
      quoteFromBudget: technical.flujo_presupuesto === true,
      equipoPrevisto: Array.isArray(technical.equipo_previsto) ? technical.equipo_previsto.filter((value: unknown) => typeof value === "string") : [],
      insumosIncluidos: (supplies.items_valorizados || []).map((item: any) => ({ sku: item.sku, nombre_insumo: item.nombre_insumo, cantidad: item.cantidad, proveedor_principal: item.proveedor_principal || supplies.proveedor_homologado || "", subtotal: number(item.subtotal ?? item.subtotal_item, "insumo") })),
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
      const digest = await crypto.subtle.digest("SHA-256", bytes as BufferSource);
      const hash = Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, "0")).join("");
      const path = `${quote.id}/${hash}/${name}`;
      const { error } = await bucket.upload(path, bytes, { contentType: "application/pdf", upsert: true });
      if (error) throw new Error(`No se pudo guardar el PDF: ${error.message}`);
      const { data, error: signedError } = await bucket.createSignedUrl(path, 60 * 60 * 24 * 7);
      if (signedError || !data?.signedUrl) throw new Error("No se pudo crear el acceso al documento.");
      return data.signedUrl;
    }
    const technicalUrl = await upload(technicalBytes, "PROPUESTA_METODOLOGICA.pdf");
    const economicBytes = includeEconomic ? generateBinaryPdfSalida1B(input) : null;
    const economicUrl = economicBytes ? await upload(economicBytes, "PROPUESTA_ECONOMICA.pdf") : null;
    const budgetQuote = technical.flujo_presupuesto === true;
    let update = client.from("cotizaciones").update({ pdf_tecnico_url: technicalUrl, ...(includeEconomic ? { pdf_economico_url: economicUrl } : {}) }).eq("id", quote.id);
    if (budgetQuote) update = update.eq("actualizado_en", quote.actualizado_en);
    const { data: saved, error: saveError } = await update.select("id").maybeSingle();
    if (saveError || !saved) throw new Error("Los PDF se generaron, pero la propuesta cambió. Vuelve a preparar el envío.");
    const snapshotVersion = budgetQuote && includeEconomic ? await quotationDocumentHash(quote, company) : undefined;
    return jsonResponse({ status: "BINARY_PDF_RENDERED", snapshot_version: snapshotVersion, pdf_tecnico_url: technicalUrl, ...(includeEconomic ? { pdf_economico_url: economicUrl, bytes_salida_1b: economicBytes!.length } : {}), bytes_salida_1a: technicalBytes.length });
  } catch (error) {
    if (error instanceof AccessError) return jsonResponse({ message: error.message }, error.status); return jsonResponse({ message: error instanceof Error ? error.message : "No se pudo generar el PDF." }, 422);
  }
});
