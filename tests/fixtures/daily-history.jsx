import React from "react";
import { createRoot } from "react-dom/client";
import * as account from "../../src/lib/accountStorage";
import * as hist from "../../src/services/moduleHistory";
import { CuentasCobroService as billing } from "../../src/services/cuentasCobroService";
import { ModuloCuentasCobroFacilitador as BillingPanel } from "../../src/components/ModuloCuentasCobroFacilitador";

account.setAccountScope("local-user", "facilitador_externo");
hist.startHistoryCleanup();
const root = createRoot(document.getElementById("root"));

async function mount(name, id = "p") {
  const today = hist.historyDay();
  let element = null;
  if (name === "bill" || name === "ops") {
    element = <BillingPanel
      mode={name === "bill" ? "FACILITADOR" : "OPERACIONES"}
      currentFacilitadorId={name === "bill" ? id : undefined}
      facilitadores={[{
        id, nombre_completo: "Prueba local", tarifa_hora: 100,
        numero_cuenta_bancaria: "000091111111", banco_nombre: "BancoPruebaLocal"
      }]}
      calendarEvents={[{
        id: "local-event", title: "Visita", facilitador_id: id, status: "completed",
        start_time: today+"T15:00:00Z", end_time: today+"T16:15:00Z", category: "ludica_arl"
      }]}
    />;
  } else if (name === "batch") {
    const { ModuloBatchSura } = await import("../../src/components/ModuloBatchSura");
    element = <ModuloBatchSura onBatchGenerated={() => {}} />;
  } else if (name === "technical-form") {
    const { TechnicalRecordForm } = await import("../../src/components/technical/TechnicalRecordForm");
    element = <TechnicalRecordForm kind="issue" initial={{id:crypto.randomUUID(),company:""}}
      actor={{id:"local-user",name:"Prueba",role:"admin_operaciones"}} people={[]} quotes={[]}
      onCancel={() => mount("none")} onSave={async () => {}} />;
  } else if (name === "map") {
    const { MapaProcesosSolprosig } = await import("../../src/components/MapaProcesosSolprosig");
    element = <MapaProcesosSolprosig currentRole="admin_operaciones" onNavigateToModule={() => {}}
      cotizacionesCount={0} facilitadoresBloqueadosCount={0} ordenesLogisticaCount={0} trainingDiffsCount={0} />;
  } else if (name === "agenda") {
    const { saveLocalScheduledEvent } = await import("../../src/services/calendarBridgeService");
    window.saveEvent = saveLocalScheduledEvent;
    const { LudicaCalendar } = await import("../../src/components/LudicaCalendar");
    element = <LudicaCalendar currentRole="admin_operaciones" />;
  } else if (name === "app") {
    const { App } = await import("../../src/App");
    const identity = {id:"local-user",role:"admin_operaciones",email:"test@example.test",displayName:"Prueba"};
    element = <App identity={identity} onSignOut={async () => {}} />;
  } else if (name === "rag") {
    account.appStorage.setItem("siggy_sst_knowledge_base", JSON.stringify([{
      id:"sample",nombreArchivo:"Prueba local.pdf",resumenMetodologico:"Resumen",tipo:"FICHA_TECNICA"
    }]));
    const { ModuloGobernanzaRag } = await import("../../src/components/ModuloGobernanzaRag");
    element = <ModuloGobernanzaRag trainingDiffs={[]} isReindexingRag={false} onReindexAllRag={() => {}} />;
  }
  root.render(element);
}
Object.assign(window,{hist,account,billing,mount});
