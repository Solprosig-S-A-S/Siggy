import React, { useEffect, useState } from "react";
import { getRuntimeConfig, getSupabaseClient } from "../lib/supabase";
import { listPendingFiles, readLocalRecords } from "../services/localPersistence";
import { synchronizePendingChanges } from "../services/pendingChangesService";

export const ConnectionStatusPanel: React.FC = () => {
  const [status, setStatus] = useState("Las conexiones todavía no se han comprobado.");
  const [checks, setChecks] = useState<Array<{ name: string; ok: boolean; message: string }>>([]);
  const [pending, setPending] = useState(0);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    const refresh = () => { void Promise.all([listPendingFiles(), readLocalRecords("action:")]).then(([files, actions]) => setPending(files.length + actions.length)).catch(() => setStatus("No se pudo consultar el almacenamiento local.")); };
    refresh(); window.addEventListener("siggy_pending_files_updated", refresh);
    return () => window.removeEventListener("siggy_pending_files_updated", refresh);
  }, []);
  const check = async () => {
    setBusy(true); setStatus("Consultando servicios…");
    const results: typeof checks = [];
    try {
      const client = getSupabaseClient(), config = getRuntimeConfig();
      let response: Response;
      if (import.meta.env.DEV || import.meta.env.MODE === "review") {
        const { data } = await client!.auth.getSession();
        response = await fetch("/api/gemini", { headers: { "x-siggy-session": data?.session?.access_token || "" }, signal: AbortSignal.timeout(15000) });
      }
      else {
        const { data } = await client!.auth.getSession();
        response = await fetch(`${config.supabaseUrl}/functions/v1/gemini-gateway`, { headers: { apikey: config.supabaseAnonKey, Authorization: `Bearer ${data?.session?.access_token || config.supabaseAnonKey}` }, signal: AbortSignal.timeout(10000) });
      }
      const data = await response.json();
      if (!response.ok) throw new Error(data.message || "El gateway no está disponible.");
      results.push({ name: "Gemini", ok: !!data.geminiConfigured, message: data.geminiConfigured ? "Clave configurada en el servidor. La generación confirma la respuesta de Google." : "Falta GEMINI_API_KEY en el servidor." });
      results.push({ name: "Correo", ok: !!data.mailConfigured, message: data.mailConfigured ? "Proveedor y remitente configurados." : "Faltan RESEND_API_KEY o RESEND_FROM en el servidor." });
    } catch (error) { results.push({ name: "Servidor de IA", ok: false, message: error instanceof Error ? error.message : "Sin respuesta." }); }
    const client = getSupabaseClient();
    if (client) {
      for (const [name, table, columns] of [
        ["Usuarios y permisos", "app_user_access", "user_id,role,active"],
        ["Propuestas y documentos", "cotizaciones", "id,document_images,dispatch_receipts"],
        ["Agenda compartida", "calendar_events", "id,start_time,end_time"],
        ["Solicitudes por agendar", "activity_scheduling_requests", "id,state"],
        ["Historial de movimientos", "event_reschedule_logs", "id,action_type,details"],
      ]) {
        try {
          const { error } = await client.from(table).select(columns).limit(0).abortSignal(AbortSignal.timeout(10000));
          results.push({ name, ok: !error, message: error ? `No disponible: ${error.message}` : "Estructura disponible en Supabase." });
        } catch { results.push({ name, ok: false, message: "No se pudo consultar Supabase." }); }
      }
    } else results.push({ name: "Supabase", ok: false, message: "Configura la URL y la clave pública para compartir los registros." });
    setChecks(results); setStatus("Comprobación terminada. No se generaron propuestas ni se enviaron correos."); setBusy(false);
  };
  return <section className="connection-status-panel" aria-label="Estado de conexiones y sincronización"><header><div><strong>Servicios y datos compartidos</strong><p>{pending ? `${pending} archivo(s) o registro(s) pendientes de sincronizar` : "Borradores locales y servicios del servidor"}</p></div><div><button type="button" className="action-btn-outline" disabled={busy} onClick={check}>Comprobar conexiones</button><button type="button" className="action-btn-primary" disabled={busy} onClick={async () => { setBusy(true); try { setStatus(await synchronizePendingChanges()); } catch (error) { setStatus(error instanceof Error ? error.message : "No se pudo sincronizar."); } finally { setBusy(false); } }}>Sincronizar pendientes</button></div></header><p role="status">{busy ? "Procesando…" : status}</p>{checks.length > 0 && <ul>{checks.map(row => <li key={row.name} data-ok={row.ok}><strong>{row.name}</strong><span>{row.message}</span></li>)}</ul>}</section>;
};
