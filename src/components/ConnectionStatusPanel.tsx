import React, { useEffect, useRef, useState } from "react";
import { captureAccountGuard } from "../lib/accountStorage";
import { getRuntimeConfig, getSupabaseClient } from "../lib/supabase";
import { listPendingFiles, readLocalRecords } from "../services/localPersistence";
import { synchronizePendingChanges } from "../services/pendingChangesService";
import { listPendingQuotes } from "../services/quoteDraftService";

interface ServiceCheck {
  name: string;
  ok: boolean;
  message: string;
}

const sharedTables = [
  ["Usuarios y permisos", "app_user_access", "user_id,role,active"],
  ["Propuestas y documentos", "cotizaciones", "id,document_images,dispatch_receipts"],
  ["Agenda compartida", "calendar_events", "id,start_time,end_time"],
  ["Solicitudes por agendar", "activity_scheduling_requests", "id,state"],
  ["Historial de movimientos", "event_reschedule_logs", "id,action_type,details"],
] as const;

async function checkAiAndMail(accessToken: string): Promise<ServiceCheck[]> {
  try {
    const config = getRuntimeConfig();
    const local = import.meta.env.DEV || import.meta.env.MODE === "review";
    const response = await fetch(local ? "/api/gemini" : config.supabaseUrl.replace(/\/$/, "") + "/functions/v1/gemini-gateway", {
      headers: local ? { "x-siggy-session": accessToken } : { apikey: config.supabaseAnonKey, Authorization: "Bearer " + accessToken },
      signal: AbortSignal.timeout(12000),
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data?.message || "El servidor de Gemini no está disponible.");
    return [
      { name: "Gemini", ok: !!data.geminiConfigured, message: data.geminiConfigured ? "Configurado en el servidor." : "Gemini requiere configuración en el servidor." },
      { name: "Correo", ok: !!data.mailConfigured, message: data.mailConfigured ? "Proveedor y remitente configurados." : "El servidor requiere un proveedor y un remitente." },
    ];
  } catch (error) {
    return [{ name: "Gemini y correo", ok: false, message: error instanceof Error ? error.message : "El servidor no respondió." }];
  }
}

interface Usage {database:number;history:number;files:number;bytes:number;proofs:number;unknown:number}
function formatBytes(n:number){
  const unit=n>=1e9?3:n>=1e6?2:n>=1000?1:0;
  return (n/1000**unit).toLocaleString("es-CO",{maximumFractionDigits:2})+" "+["B","KB","MB","GB"][unit];
}
function StorageBudget({usage}:{usage:Usage}){
  const [limits,setLimits]=useState(["500","1000"]);
  const boxes=[
    {name:"Base de datos",value:usage.database,detail:"Historial técnico incluido · "+formatBytes(usage.history)},
    {name:"Archivos",value:usage.bytes,detail:usage.files+" archivos · "+usage.proofs+" de asignaciones"+(usage.unknown?" · "+usage.unknown+" sin tamaño informado":"")}
  ];
  return <section aria-label="Almacenamiento del proyecto" style={{marginBlock:16}}>
    <h3>Almacenamiento de SIGGY</h3>
    <p>Consumo actual del proyecto. Los umbrales son referencias editables para esta consulta. No indican el plan contratado ni el consumo de otros proyectos.</p>
    <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(min(240px,100%),1fr))",gap:12}}>
      {boxes.map(({name,value,detail},i)=>{
        const pct=Number(limits[i])>0?value/(Number(limits[i])*10000):null;
        const tone=pct==null?"":pct>=95?"Crítico":pct>=85?"Alto":pct>=70?"Revisar":"";
        return <div key={name} style={{padding:14,border:"1px solid #819bad55",borderRadius:12,display:"grid",gap:7}}>
          <strong>{name} · {formatBytes(value)}</strong>
          <small>{detail}</small>
          <label>Umbral en MB <input style={{width:110}} type="number" min="1" value={limits[i]} onChange={e=>setLimits(limits.map((v,j)=>i===j?e.target.value:v))}/></label>
          {pct!=null&&<><progress aria-label={name} style={{width:"100%",accentColor:tone?"#b85b0b":"#087972"}} value={pct} max={100}/>
          <span role="status">{tone&&tone+" · "}{pct.toLocaleString("es-CO",{maximumFractionDigits:2})}% del umbral</span></>}
        </div>
      })}
    </div>
  </section>
}

export function ConnectionStatusPanel({ offline, onClose }: { offline: boolean; onClose: () => void }) {
  const [status, setStatus] = useState<{ message: string; failed?: boolean } | null>(null);
  const [usage,setUsage]=useState<Usage>();
  const [checks, setChecks] = useState<ServiceCheck[]>([]);
  const [pending, setPending] = useState<{ files: number; records: number; quotes: number } | null>(null);
  const [pendingError, setPendingError] = useState(false);
  const [busy, setBusy] = useState<"check" | "sync" | null>(null);
  const inProgress = useRef(false);

  useEffect(() => {
    let active = true;
    let revision = 0;
    const refresh = async () => {
      const request = ++revision;
      try {
        const [files, records] = await Promise.all([listPendingFiles(), readLocalRecords("action:")]);
        if (!active || request !== revision) return;
        setPending({ files: files.length, records: records.length, quotes: listPendingQuotes().length });
        setPendingError(false);
      } catch {
        if (!active || request !== revision) return;
        setPending(null);
        setPendingError(true);
      }
    };
    void refresh();
    window.addEventListener("siggy_pending_files_updated", refresh);
    window.addEventListener("storage", refresh);
    return () => {
      active = false;
      window.removeEventListener("siggy_pending_files_updated", refresh);
      window.removeEventListener("storage", refresh);
    };
  }, []);

  const run = async (operation: "check" | "sync") => {
    if (inProgress.current || offline) return;
    inProgress.current = true;
    setBusy(operation);
    setStatus(null);
    try {
      if (operation === "sync") {
        setStatus({ message: await synchronizePendingChanges() });
        return;
      }
      setChecks([]);
      setUsage(undefined);
      const guard=captureAccountGuard();
      const client = getSupabaseClient();
      if (!client) throw new Error("Supabase requiere configuración para comprobar los servicios.");
      const { data } = await client.auth.getSession();
      if (!data?.session?.access_token) throw new Error("Inicia sesión de nuevo para comprobar los servicios.");
      const [remote, shared, access] = await Promise.all([
        checkAiAndMail(data.session.access_token),
        Promise.all(sharedTables.map(async ([name, table, columns]): Promise<ServiceCheck> => {
          try {
            const { error } = await client.from(table).select(columns).limit(0).abortSignal(AbortSignal.timeout(10000));
            return { name, ok: !error, message: error ? "No disponible para esta sesión." : "Disponible en Supabase." };
          } catch {
            return { name, ok: false, message: "Supabase no respondió." };
          }
        })),
        (async (): Promise<ServiceCheck> => {
          try {
            const { data: verified, error } = await client.rpc("get_my_app_access").abortSignal(AbortSignal.timeout(10000));
            const active = !error && verified?.active === true;
            return { name: "Cuenta y permisos", ok: active, message: active ? "La cuenta está activa en Supabase." : "No se pudo confirmar una cuenta activa; revisa sesión, permisos y migraciones." };
          } catch { return { name: "Cuenta y permisos", ok: false, message: "No se pudo comprobar la cuenta en Supabase." }; }
        })(),
      ]);
      const results = [access, ...remote, ...shared];
      // The RPC authorizes managers on the server; other profiles simply do not
      // receive backup status or names of private files.
      try {
        const { data: backup, error } = await client.rpc("dropbox_storage_backup_status").abortSignal(AbortSignal.timeout(10000));
        if (!error && backup && typeof backup === "object") {
          const queued = Number(backup.queued) || 0, processing = Number(backup.processing) || 0;
          const archived = Number(backup.archived) || 0, errors = Number(backup.withErrors) || 0;
          results.push({ name: "Copia Dropbox", ok: errors === 0 && queued === 0 && processing === 0 && archived > 0,
            message: `${archived} copias confirmadas · ${queued} pendientes · ${processing} en proceso · ${errors} con error. Solo incluye objetos registrados de Storage; requiere configuración y revisión de activación.` });
        }
      } catch { /* The optional status does not grant access or assert activation. */ }
      try {
        const {data,error}=await client.rpc("siggy_storage_summary").abortSignal(AbortSignal.timeout(10000));
        guard();
        if(!error&&data)setUsage(data);
        else if(error&&error.code!=="42501")results.push({name:"Almacenamiento",ok:false,message:"No se pudo medir el consumo."});
      } catch { results.push({name:"Almacenamiento",ok:false,message:"No se pudo consultar el consumo."}); }
      guard();
      setChecks(results);
      setStatus({ message: results.every(row => row.ok) ? "Servicios disponibles." : "Revisa los servicios marcados como no disponibles." });
    } catch (error) {
      setStatus({ message: error instanceof Error ? error.message : "No se pudo completar la operación.", failed: true });
    } finally {
      setBusy(null);
      inProgress.current = false;
    }
  };

  const count = pending ? pending.files + pending.records + pending.quotes : 0;
  return (
    <section className="connection-status-panel" aria-label="Estado de conexiones y sincronización">
      <header>
        <div>
          <strong>Sincronización y servicios</strong>
          <p role="status">{pendingError ? "No se pudo consultar el almacenamiento local."
            : !pending ? "Consultando cambios locales…"
            : count ? pending.files + " archivos · " + pending.quotes + " cotizaciones · " + pending.records + " registros pendientes"
            : "Sin archivos, cotizaciones ni registros en espera en este navegador."}</p>
        </div>
        <div>
          <button type="button" className="action-btn-outline" disabled={!!busy || offline} onClick={() => void run("check")}>Comprobar servicios</button>
          <button type="button" className="action-btn-primary" disabled={!!busy || offline} onClick={() => void run("sync")}>Sincronizar pendientes</button>
          <button type="button" className="action-btn-outline" onClick={onClose}>Cerrar</button>
        </div>
      </header>
      <p role="status" data-status={status?.failed ? "error" : undefined}>{busy === "check" ? "Comprobando servicios…" : busy === "sync" ? "Sincronizando cambios…" : offline ? "La sincronización estará disponible cuando vuelva la conexión." : status?.message}</p>
      {usage&&<StorageBudget usage={usage}/>}
      {checks.length > 0 && <ul>{checks.map(row => <li key={row.name} data-ok={row.ok}><strong>{row.name}</strong><span>{row.message}</span></li>)}</ul>}
    </section>
  );
}
