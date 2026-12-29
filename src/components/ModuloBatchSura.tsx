import { batchLine, batchRows, batchRoute } from "../services/batchInput";
import { priceFromDirectCost } from "../../supabase/functions/_shared/quotationBudgetGate";
import { EMPTY_FACILITADOR } from "../lib/emptyEnterpriseData";
import { normalizeProposalTimeline } from "../services/proposalStructure";
import { bogotaDate } from "../services/ludicaCalendarService";
import { captureAccountGuard } from "../lib/accountStorage";
import { DailyHistory } from "./DailyHistory";
import { appStorage as localStorage } from "../lib/accountStorage";
import { quoteFieldErrors } from "../../supabase/functions/_shared/inputConstraints.ts";
// ========================================================================================
// PROCESADOR MASIVO POR LOTES PARA SOLICITUDES DE ARL (CIERRE DE BRECHA #4)
// ========================================================================================
// Cumple la directriz de la Sección III:
// "El pipeline de cotizaciones debe responder instantáneamente ante solicitudes masivas de
// ARL y empresas particulares".
// Permite a Coordinación de Operaciones o Gerencia pegar o cargar un archivo CSV/TSV con decenas de órdenes de
// servicio de SURA, procesándolas en lote con:
// - Asignación automática de tarifa de transporte fijo según municipio.
// - Escalamiento automático del kit de insumos a domicilio ("Cero Problema del Balde").
// - Verificación del Firewall Comercial Cero-Precios en cada fila.
// - Descarga individual de los archivos binarios `.pdf` (Salida 1A y Salida 1B).
// ========================================================================================

import React, { useState } from "react";
import { BANCO_RAG_SEED } from "../data/catalogSeed";
import {
  CanalCliente,
  DinamicaRagItem,
  FACILITADORES_PILA_SEED,
  FacilitadorConPila,
  INSUMOS_CATALOGO_SEED,
  InsumoHomologado,
  TipoEspacio,
  ZONAS_TRANSPORTE_SEED,
  ZonaTransporte,
} from "../types/enterprise";
import { formatCOPCurrency } from "../lib/supabase";
import { RolSistema } from "../types/enterprise";
import { canUseLine, normalizeRole } from "../../supabase/functions/_shared/accessControl.ts";
import {
  downloadOrOpenBinaryPdf,
  DualDocumentCompilerInput,
  generateBinaryPdfSalida1A,
  generateBinaryPdfSalida1B,
} from "../services/pdfVectorCompiler";

export interface BatchRowItem {
  dinamicaId?: string;
  route?: Awaited<ReturnType<typeof batchRoute>>;
  consecutivo: string;
  canal: CanalCliente;
  nombreArl?: string;
  empresaNombre: string;
  empresa?: string;
  nit: string;
  emailEmpresa: string;
  municipio: string;
  codigoZona: string;
  linea: "LUDICA" | "NO_LUDICA";
  tematica: string;
  aforo: number;
  espacio: TipoEspacio;
  horas: number;
  duracionHoras?: number;
  honorarios: number;
  insumosDomicilio: number;
  transporteFijo: number;
  ivaPct: number;
  totalPropuesta: number;
  firewallVerificado: boolean;
}

const DEFAULT_CSV_BATCH = "";

interface ModuloBatchSuraProps {
  onBatchGenerated: (items: BatchRowItem[]) => void | Promise<void>;
  onLoadRowToTriPanel?: (item: BatchRowItem) => void;
  onOpenRowInAgenda?: (item: BatchRowItem) => void;
  onOpenRowInTechnical?: (item: BatchRowItem) => void;
  bancoRag?: DinamicaRagItem[];
  zonasTransporte?: ZonaTransporte[];
  catalogoInsumos?: InsumoHomologado[];
  facilitadores?: FacilitadorConPila[];
  canSeeFinancials?: boolean;
  currentRole?: RolSistema;
}

export const ModuloBatchSura: React.FC<ModuloBatchSuraProps> = ({
  onBatchGenerated,
  onLoadRowToTriPanel,
  onOpenRowInAgenda,
  onOpenRowInTechnical,
  bancoRag = BANCO_RAG_SEED,
  zonasTransporte = ZONAS_TRANSPORTE_SEED,
  catalogoInsumos = INSUMOS_CATALOGO_SEED,
  facilitadores = FACILITADORES_PILA_SEED,
  canSeeFinancials = true,
  currentRole = "admin_operaciones",
}) => {
  const normalizedRole = normalizeRole(currentRole) ?? "admin_operaciones";
  const [csvText, setCsvText] = useState<string>(DEFAULT_CSV_BATCH);
  const [processedRows, setProcessedRows] = useState<BatchRowItem[]>(() => {
    try { return JSON.parse(localStorage.getItem("siggy_batch_prepared_rows") || "[]"); } catch { return []; }
  });
  const [isSavingBatch, setIsSavingBatch] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) {
      setStatusMessage("El archivo supera el límite de 5 MB para carga masiva.");
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") {
        setCsvText(reader.result.trim());
        setStatusMessage(
          `Archivo "${file.name}" cargado (${file.size} bytes). Listo para procesar lote.`,
        );
      }
    };
    reader.readAsText(file);
  };

  const handleExportBatchCsv = () => {
    if (processedRows.length === 0) return;
    const header = [
      "Consecutivo",
      "Canal",
      "Empresa_Usuaria",
      "NIT",
      "Email_Contacto",
      "Municipio",
      "Codigo_Zona_Transporte",
      "Linea_Misional",
      "Tematica_SST",
      "Aforo",
      "Espacio",
      "Horas",
      "Honorarios_COP",
      "Kit_Insumos_Domicilio_COP",
      "Transporte_Fijo_COP",
      "IVA_Porcentaje",
      "Total_Propuesta_COP",
      "Firewall_Cero_Precios_1A",
    ].filter((col, idx, arr) => arr.indexOf(col) === idx).join(";");

    const escapeCsv = (value: unknown) => {
      let str = String(value ?? "");
      if (/^[=+\-@\t\r]/.test(str)) str = "'" + str;
      return `"${str.replace(/"/g, '""')}"`;
    };

    const lines = processedRows.map((r) =>
      [
        escapeCsv(r.consecutivo),
        escapeCsv(r.canal === "ARL_SURA" ? (r.nombreArl || "ARL") : "PARTICULAR"),
        escapeCsv(r.empresaNombre),
        escapeCsv(r.nit),
        escapeCsv(r.emailEmpresa),
        escapeCsv(r.municipio),
        escapeCsv(r.codigoZona),
        escapeCsv(r.linea),
        escapeCsv(r.tematica),
        escapeCsv(r.aforo),
        escapeCsv(r.espacio),
        escapeCsv(r.horas),
        escapeCsv(canSeeFinancials ? r.honorarios : "Reservado"),
        escapeCsv(canSeeFinancials ? r.insumosDomicilio : "Reservado"),
        escapeCsv(canSeeFinancials ? r.transporteFijo : "Reservado"),
        escapeCsv(canSeeFinancials ? `${r.ivaPct}%` : "Reservado"),
        escapeCsv(canSeeFinancials ? r.totalPropuesta : "Reservado"),
        escapeCsv(r.firewallVerificado ? "VERIFICADO_SIN_PRECIOS" : "BLOQUEADO"),
      ].join(";"),
    );

    const csvContent = "\uFEFF" + [header, ...lines].join("\r\n");
    const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `SABANA_LIQUIDADA_SURA_${bogotaDate()}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    setTimeout(() => URL.revokeObjectURL(url), 5000);
  };

  const resolveDinamicaForRow = (
    linea: "LUDICA" | "NO_LUDICA",
    tematica: string,
  ): DinamicaRagItem | undefined => {
    const targetLinea =
      linea === "NO_LUDICA" ? "TECNICA_HIGIENE" : "LUDICA_VIVENCIAL";
    const lineItems = bancoRag.filter((d) => d.linea === targetLinea);
    const tematicaLower = tematica.trim().toLowerCase();
    const matches=lineItems.filter(d=>[d.titulo,d.tematica_sst,d.tematica,d.codigo_dinamica].some(v=>v?.trim().toLowerCase()===tematicaLower));
    if(matches.length)return matches.length===1?matches[0]:undefined;
    const related=lineItems.filter(d=>d.titulo.toLowerCase().includes(tematicaLower));
    return related.length===1?related[0]:undefined;
  };

  const handleExecuteMassiveBatch = async () => {
    if (isSavingBatch) return;
    let rawLines:string[][];
    try{rawLines=batchRows(csvText)}catch(e){setStatusMessage((e as Error).message);return}
    const guard=captureAccountGuard();
    const out: BatchRowItem[] = [];
    const routes=new Map<BatchRowItem,string[]>();
    const errors: string[] = [];
    if (!rawLines.length) { setStatusMessage("Carga un archivo o escribe solicitudes reales para procesar."); return; }

    rawLines.forEach((parts, idx) => {
      if (parts.length !== 10 && parts.length !== 14) { errors.push(`Fila ${idx + 1}: usa 10 columnas o 14 con coordenadas.`); return; }
      // Saltar fila de encabezado si el archivo CSV de Excel incluye títulos
      if (
        idx === 0 &&
        /^(canal|consecutivo|empresa)/i.test(
          parts[0].replace(/^["']|["']$/g, ""),
        )
      ) {
        return;
      }

      if(!parts[0]){errors.push(`Fila ${idx+1}: indica Particular o la ARL.`);return}
      const canal: CanalCliente =
        ((parts[0] || "").trim().toUpperCase() === "PARTICULAR" ? "PARTICULAR" : "ARL_SURA");
      const rawCanal = (parts[0] || "").replace(/_/g, " ").trim();
      const detectedArl = canal === "ARL_SURA"
        ? (/^ARL/i.test(rawCanal) ? rawCanal : (rawCanal && rawCanal.toUpperCase() !== "CONVENIO" ? `ARL ${rawCanal}` : "ARL"))
        : undefined;
      const empresaNombre = parts[1], nit = parts[2], emailEmpresa = parts[3], municipio = parts[4];
      const linea=batchLine(parts[5]);
      if(!linea){errors.push(`Fila ${idx+1}: elige Lúdica o Técnica.`);return}
      if (!canUseLine(normalizedRole, linea)) {
        errors.push(`Fila ${idx + 1}: tu perfil no tiene acceso para procesar solicitudes de la línea ${linea}.`);
        return;
      }
      const tematica = parts[6], aforo = Number(parts[7]), espacio = parts[8]?.toUpperCase() as TipoEspacio, horas = Number(parts[9].replace(",","."));
      const formatErrors = quoteFieldErrors({ company: empresaNombre, nit, email: emailEmpresa, location: municipio, participants: aforo, hours: horas });
      if (formatErrors.length) { errors.push(`Fila ${idx + 1}: ${formatErrors.join(" ")}`); return; }
      if (!empresaNombre || !nit || !emailEmpresa || !municipio || !tematica || !(aforo > 0) || !(horas > 0) || !["ABIERTO", "CERRADO", "MIXTO", "CANCHA", "AUDITORIO"].includes(espacio)) {
        errors.push(`Fila ${idx + 1}: completa los datos obligatorios sin valores de ejemplo.`); return;
      }
      const zona = zonasTransporte.find(z => z.municipios_incluidos.some(m => m.toLowerCase() === municipio.toLowerCase()));
      const matchedDinamica = resolveDinamicaForRow(linea, tematica);
      const tarifaRegistrada = canal === "ARL_SURA" ? matchedDinamica?.tarifa_hora_sura : matchedDinamica?.tarifa_hora_particular;
      if (!zona || !matchedDinamica || (typeof tarifaRegistrada !== "number" || !(tarifaRegistrada > 0))) { errors.push(`Fila ${idx + 1}: falta experiencia, tarifa o zona de transporte registrada.`); return; }

      const transporteFijo =
        zona.tarifa_base_transporte +
        zona.peajes_estimados +
        zona.viaticos_alimentacion;

      const factorAforo = Math.max(1, Math.ceil(aforo / 35));
      const multiplicadorInsumos = Math.max(1, Math.ceil(aforo / 30));
      const tarifaHora = tarifaRegistrada;

      const honorarios = Math.round(horas * tarifaHora * factorAforo);
      const matchedSkus = catalogoInsumos.filter((i) =>
        (matchedDinamica.insumos_skus ?? []).includes(i.sku),
      );
      if((matchedDinamica.insumos_skus??[]).some(sku=>!matchedSkus.some(item=>item.sku===sku))){
        errors.push(`Fila ${idx+1}: faltan insumos en el catálogo.`);return;
      }
      const baseKitCost =
        matchedSkus.length > 0
          ? matchedSkus.reduce((acc, i) => acc + i.costo_unitario, 0)
          : 0;
      const insumosDomicilio = multiplicadorInsumos * baseKitCost;
      const operativo = honorarios + insumosDomicilio + transporteFijo;
      const {ivaPorcentaje:ivaPct,totalPropuesta}=priceFromDirectCost(operativo,canal);
      const arlTag = canal === "ARL_SURA"
        ? ((detectedArl || "ARL").replace(/^ARL[\s_]*/i, "").replace(/[^a-zA-Z0-9]/g, "").slice(0, 4).toUpperCase() || "ARL")
        : "PART";
      out.push({
        consecutivo: `COT-${arlTag}-${crypto.randomUUID().slice(0, 8).toUpperCase()}`,
        dinamicaId: matchedDinamica.id,
        canal,
        nombreArl: detectedArl,
        empresaNombre,
        empresa: empresaNombre,
        nit,
        emailEmpresa,
        municipio,
        codigoZona: zona.codigo_zona,
        linea,
        tematica,
        aforo,
        espacio,
        horas,
        duracionHoras: horas,
        honorarios,
        insumosDomicilio,
        transporteFijo,
        ivaPct,
        totalPropuesta,
        firewallVerificado: true,
      });
      if(parts.slice(10).some(Boolean)){
        if(parts.slice(10).some(v=>!v)){out.pop();errors.push(`Fila ${idx+1}: completa las cuatro coordenadas.`);return}
        routes.set(out[out.length-1],parts);
      }
    });

    if(errors.length||!out.length){setStatusMessage(errors.join(" ")||"No hay filas de datos.");return}
    setIsSavingBatch(true);
    try {
      const cache=new Map<string,NonNullable<BatchRowItem["route"]>>();
      for(const [row,parts] of routes){
        const key=JSON.stringify([parts[4],...parts.slice(10)]);
        const route=cache.get(key)??await batchRoute(parts);
        guard();cache.set(key,route);
        row.route=route;
        row.transporteFijo=route.amount;
        row.totalPropuesta=priceFromDirectCost(row.honorarios+row.insumosDomicilio+route.amount,row.canal).totalPropuesta;
      }
      setProcessedRows(out);
      localStorage.setItem("siggy_batch_prepared_rows", JSON.stringify(out));
      await onBatchGenerated(out);
      setStatusMessage(`Solicitudes procesadas: ${out.length}. ${errors.join(" ")}`);
    } catch (error) { setStatusMessage(error instanceof Error ? error.message : "No se pudo guardar el lote."); }
    finally { setIsSavingBatch(false); }
  };

  const handleDownloadRowPdf = (row: BatchRowItem, tipo: "1A" | "1B") => {
    const dinamica = bancoRag.find(d=>d.id===row.dinamicaId);
    const zona =
      zonasTransporte.find((z) => z.codigo_zona === row.codigoZona);

    if (!dinamica || !zona) { setStatusMessage("Faltan registros reales para compilar el documento. Revisa el catálogo y la zona."); return; }
    const factorAforo = Math.max(1, Math.ceil(row.aforo / 35));
    const multiplicadorInsumos = Math.max(1, Math.ceil(row.aforo / 30));
    const tarifaHora =
      row.canal === "ARL_SURA"
        ? dinamica.tarifa_hora_sura
        : dinamica.tarifa_hora_particular;
    if (typeof tarifaHora !== "number" || !Number.isFinite(tarifaHora) || tarifaHora <= 0 ) { setStatusMessage("Completa la tarifa antes de emitir el documento."); return; }
    const subtotalOperativo =
      row.honorarios + row.insumosDomicilio + row.transporteFijo;
    const {margenPorcentaje,valorMargen,baseGravable,valorIva,totalPropuesta}=priceFromDirectCost(subtotalOperativo,row.canal);
    if(totalPropuesta!==row.totalPropuesta||Math.round(row.horas*tarifaHora*factorAforo)!==row.honorarios){
      setStatusMessage("La tarifa o el cálculo cambió. Revisa el borrador guardado antes de emitir.");return;
    }
    const minutes=Math.round(row.horas*60);
    let phases;
    try{
      phases=dinamica.fases_cronograma?.length?normalizeProposalTimeline(dinamica.fases_cronograma,minutes):
        [{minuto_inicio:0,minuto_fin:minutes,fase:row.tematica,objetivo_momento:dinamica.objetivo_pedagogico||"",descripcion_vivencial:dinamica.descripcion_metodologica||""}];
    }catch(e){setStatusMessage((e as Error).message);return}
    const matchedInsumos = catalogoInsumos.filter((i) =>
      (dinamica.insumos_skus ?? []).includes(i.sku),
    );
    const skusToRender =
      matchedInsumos.length > 0
        ? matchedInsumos
        : [];

    const compilerInput: DualDocumentCompilerInput = {
      consecutivo: row.consecutivo,
      nombreArl: row.canal === "ARL_SURA" ? (row.nombreArl || "ARL") : "Particular",
      canal: row.canal,
      empresaNombre: row.empresaNombre,
      empresaNit: row.nit,
      contactoEmail: row.emailEmpresa,
      gestorSuraEmail: "",
      municipioDestino: row.municipio,
      aforo: row.aforo,
      duracionHoras: row.horas,
      espacio: row.espacio,
      dinamica,
      cronogramaEscalado: phases,
      notasMetodologicas:
        `Intervención generada en procesamiento masivo por lotes bajo estándares del Firewall Comercial ${row.nombreArl || "ARL"}.`,
      insumosIncluidos: skusToRender.map((i) => ({
        sku: i.sku,
        nombre_insumo: i.nombre_insumo,
        cantidad: multiplicadorInsumos,
        proveedor_principal: i.proveedor_principal,
        subtotal: i.costo_unitario * multiplicadorInsumos,
      })),
      zonaTransporte: zona,
      facilitador:EMPTY_FACILITADOR,
      quoteFromBudget:true,
      equipoPrevisto:[`${factorAforo} por asignar · ${row.horas} h por persona`],
      liquidacion: {
        tarifaHora,
        factorAforo,
        subtotalHonorarios: row.honorarios,
        subtotalInsumos: row.insumosDomicilio,
        costoTransporte: row.transporteFijo,
        subtotalOperativo,
        margenPorcentaje,
        valorMargen,
        baseGravable,
        ivaPorcentaje: row.ivaPct,
        valorIva,
        totalPropuesta,
      },
    };

    const bytes =
      tipo === "1A"
        ? generateBinaryPdfSalida1A(compilerInput)
        : generateBinaryPdfSalida1B(compilerInput);

    downloadOrOpenBinaryPdf(
      bytes,
      `${row.consecutivo}_SALIDA_${tipo}.pdf`,
      "DOWNLOAD",
    );
  };

  return (
    <div className="module-container">
      <div className="work-panel" style={{ marginBottom: 18 }}>
        <div className="panel-header">
          <div>
            <span className="panel-step-badge">
              01 · IMPORTAR SOLICITUDES
            </span>
            <h2 style={{ marginTop: 4 }}>
              Carga tu lote de solicitudes
            </h2>
          </div>
          <DailyHistory<string> section="batch" label="Lotes de solicitudes" disabled={isSavingBatch}
            title={"Lote · " + csvText.trim().split("\n").length + " líneas"}
            hint="Recupera el texto de entrada. No vuelve a procesar ni enviar el lote."
            snapshot={csvText && csvText !== DEFAULT_CSV_BATCH ? csvText : null}
            recover={text => { setCsvText(text); setStatusMessage("Texto recuperado. Los resultados anteriores no se han recalculado."); }} />
          <input
            type="file"
            accept=".csv,.txt,.tsv"
            className="role-select"
            onChange={handleFileUpload}
          />
        </div>

        <div className="panel-body">
          <p className="text-muted" style={{ fontSize: 12.5 }}>
            Formato de cada fila:{" "}
            <code>
              CANAL;Empresa Usuaria;NIT;Email;Municipio;LINEA;Temática
              SST;Aforo;Espacio;Horas
            </code>
          </p>
          <p>Usa Lúdica o Técnica. Para estimar ida y regreso en Cartagena, agrega cuatro columnas al final con latitud y longitud de salida y luego de llegada. Sin puntos se usa la tarifa de zona.</p>
          <textarea
            rows={6}
            className="input-clean mono-code"
            value={csvText}
            onChange={(e) => setCsvText(e.target.value)}
          />
          <div className="flex-between">
            <button
              type="button"
              className="action-btn-primary"
              onClick={handleExecuteMassiveBatch}
              disabled={isSavingBatch}
            >
              Procesar Sábana Masiva y Compilar Salidas Duales (1A + 1B)
            </button>
            {statusMessage && (
              <span className="status-pill" data-tone="safe">
                {statusMessage}
              </span>
            )}
          </div>
        </div>
      </div>

      {processedRows.length > 0 && (
        <div className="work-panel">
          <div className="panel-header">
            <div>
              <span className="panel-step-badge">
                RESULTADO DEL LOTE · {processedRows.length} COTIZACIONES DUALES
              </span>
              <h2 style={{ marginTop: 4 }}>
                Cotizaciones del lote
              </h2>
            </div>
            <button
              type="button"
              className="action-btn-craft"
              onClick={handleExportBatchCsv}
            >
              Descargar sábana liquidada (.csv)
            </button>
          </div>
          <div className="panel-body">
            <div className="table-touch-container">
              <table className="financial-breakdown-table">
                <thead>
                  <tr>
                    <th>Consecutivo</th>
                    <th>Canal / Línea</th>
                    <th>Empresa Usuaria</th>
                    <th>Municipio (Zona)</th>
                    <th>Transporte Fijo</th>
                    <th>IVA</th>
                    <th>Total Liquidado</th>
                    <th>PDFs Binarios (.pdf)</th>
                  </tr>
                </thead>
                <tbody>
                  {processedRows.map((r) => (
                    <tr key={r.consecutivo}>
                      <td className="mono-code">
                        <strong>{r.consecutivo}</strong>
                      </td>
                      <td>
                        <span className="status-pill" data-tone="safe">
                          {r.canal === "ARL_SURA" ? (r.nombreArl || "ARL") : "PARTICULAR"} · {r.linea}
                        </span>
                      </td>
                      <td>
                        <strong>{r.empresaNombre}</strong>
                        <div className="text-muted" style={{ fontSize: 11 }}>
                          NIT {r.nit} · {r.aforo} pers. · {r.horas}h
                        </div>
                      </td>
                      <td>
                        {r.municipio}
                        <div className="mono-code text-muted">{r.codigoZona}</div>
                      </td>
                      <td className="mono-code">
                        {canSeeFinancials
                          ? <>{formatCOPCurrency(r.transporteFijo)}<small>{r.route?.source||" · Tarifa de zona"}</small></>
                          : "RLS OCULTO"}
                      </td>
                      <td className="mono-code">{r.ivaPct}%</td>
                      <td className="mono-code">
                        <strong>
                          {canSeeFinancials
                            ? formatCOPCurrency(r.totalPropuesta)
                            : "RLS OCULTO"}
                        </strong>
                      </td>
                      <td>
                        <div className="flex-row-wrap">
                          <button
                            type="button"
                            className="action-btn-outline"
                            onClick={() => handleDownloadRowPdf(r, "1A")}
                          >
                            Descargar 1A (Cero Precios)
                          </button>
                          {canSeeFinancials && (
                            <button
                              type="button"
                              className="action-btn-outline"
                              onClick={() => handleDownloadRowPdf(r, "1B")}
                            >
                              Descargar 1B ({r.ivaPct}% IVA)
                            </button>
                          )}
                          {onLoadRowToTriPanel && (
                            <button
                              type="button"
                              className="action-btn-primary"
                              onClick={() => onLoadRowToTriPanel(r)}
                            >
                              Abrir en 3 Paneles
                            </button>
                          )}
                          {r.linea === "LUDICA" && onOpenRowInAgenda && (
                            <button
                              type="button"
                              className="action-btn-outline"
                              onClick={() => onOpenRowInAgenda(r)}
                            >
                              Ir a Agenda ↗
                            </button>
                          )}
                          {r.linea === "NO_LUDICA" && onOpenRowInTechnical && (
                            <button
                              type="button"
                              className="action-btn-outline"
                              onClick={() => onOpenRowInTechnical(r)}
                            >
                              Ir a Técnica ↗
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="table-scroll-hint">
              <span>↔ Desliza horizontalmente para ver toda la matriz de cotizaciones y botones de descarga</span>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
