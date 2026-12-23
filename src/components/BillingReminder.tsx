import React, { useEffect, useRef, useState } from "react";
import { captureAccountGuard } from "../lib/accountStorage";
import { errorMessage } from "../lib/errors";
import { getSupabaseClient } from "../lib/supabase";
import { bogotaDate, bogotaTime } from "../services/ludicaCalendarService";
import { SheetDialog } from "./SheetDialog";
import "../styles/billing-reminder.css";

type Source = { eventId: string } | { projectId: string; executionId: string };
type Action = "list" | "schedule" | "send" | "cancel";
type State = "pending" | "sent" | "cancelled" | "unavailable";
interface Recipient {
  id: string;
  name: string;
  ready: boolean;
  state: State | null;
  notifyAt: string | null;
  sentAt: string | null;
  revision: number;
}
interface Reminder {
  period: string;
  people: Recipient[];
  scheduler: boolean;
}

const date = new Intl.DateTimeFormat("es-CO", {
  dateStyle: "medium", timeStyle: "short", timeZone: "America/Bogota",
});
function localTime(iso: string) {
  return bogotaDate(new Date(iso)) + "T" + bogotaTime(iso);
}

async function request(source: Source, action: Action, person?: Recipient, notifyAt?: string): Promise<Reminder> {
  const client = getSupabaseClient();
  if (!client) throw new Error("Comprueba la conexión para consultar los avisos.");
  const guard = captureAccountGuard();
  const result = await client.rpc("billing_reminder", {
    p_action: action, p_event: "eventId" in source ? source.eventId : null,
    p_project: "projectId" in source ? source.projectId : null,
    p_execution: "executionId" in source ? source.executionId : null,
    p_person: person?.id ?? null, p_revision: person?.revision ?? 0, p_notify_at: notifyAt ?? null,
  });
  guard();
  if (result.error) throw result.error;
  if (!result.data || !Array.isArray(result.data.people)) throw new Error("El servidor no confirmó el estado de los avisos.");
  return result.data;
}

function ReminderDialog({ source, dismiss }: { source: Source; dismiss: () => void }) {
  const [reminder, setReminder] = useState<Reminder>();
  const [personId, setPersonId] = useState("");
  const [time, setTime] = useState("");
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState("");
  const pending = useRef(false);
  const mounted = useRef(false);
  const person = reminder?.people.find(item => item.id === personId);

  async function run(action: Action) {
    if (pending.current || (action !== "list" && !person)) return;
    pending.current = true;
    setBusy(true);
    setError("");
    try {
      const next = await request(source, action, action === "list" ? undefined : person,
        action === "schedule" && time ? time + ":00-05:00" : undefined);
      if (!mounted.current) return;
      setReminder(next);
      const selected = next.people.find(item => item.id === personId) ?? next.people[0];
      setPersonId(selected?.id ?? "");
      setTime(selected?.state === "pending" && selected.notifyAt ? localTime(selected.notifyAt) : "");
    } catch (cause) {
      if (mounted.current) setError(errorMessage(cause, "No se pudo confirmar el aviso. Actualiza su estado antes de reintentar."));
    } finally {
      pending.current = false;
      if (mounted.current) setBusy(false);
    }
  }

  useEffect(() => {
    mounted.current = true;
    void run("list");
    return () => { mounted.current = false; };
  }, []);

  return <SheetDialog title="Aviso de cuenta de cobro" onDismiss={dismiss} busy={busy}
    allowDismiss={() => !pending.current}>
    <section className="billing-reminder">
      <p>El facilitador recibe el aviso en su bandeja de SIGGY y en la app de calendario.</p>
      {reminder && <p>Período de cobro <strong>{reminder.period}</strong></p>}
      {reminder && reminder.people.length === 0 && <p>Vincula una cuenta activa al equipo de la visita.</p>}
      {reminder && reminder.people.length > 0 && <label>Facilitador
        <select aria-label="Facilitador" value={personId} disabled={busy} onChange={event => {
          const selected = reminder.people.find(item => item.id === event.target.value);
          setPersonId(event.target.value);
          setTime(selected?.state === "pending" && selected.notifyAt ? localTime(selected.notifyAt) : "");
          setError("");
        }}>
          {reminder.people.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
        </select>
      </label>}
      {person && <div role="status" className="billing-reminder-status">
        {person.state === "sent" && person.sentAt && "Enviado el " + date.format(new Date(person.sentAt))}
        {person.state === "pending" && person.notifyAt && "Programado para el " + date.format(new Date(person.notifyAt))}
        {person.state === "cancelled" && "Aviso cancelado."}
        {person.state === "unavailable" && "Aviso retirado por cambios en el trabajo o en los requisitos de cobro. Revisa los datos antes de programar otro."}
        {person.state !== "sent" && !person.ready &&
          <p>Revisa la ejecución, la tarifa, el soporte de seguridad social y las cuentas ya radicadas.</p>}
      </div>}
      {person && person.state !== "sent" && <form onSubmit={event => {
        event.preventDefault();
        void run("schedule");
      }}>
        {reminder?.scheduler && <label>Fecha y hora en Cartagena
          <input type="datetime-local" value={time} required disabled={busy || !person.ready}
            onChange={event => setTime(event.target.value)}/>
        </label>}
        <div className="billing-reminder-actions">
          <button type="button" className="action-btn-primary" disabled={busy || !person.ready}
            onClick={() => void run("send")}>Avisar ahora</button>
          {reminder?.scheduler && <button type="submit" className="action-btn-outline" disabled={busy || !time || !person.ready}>
            {person.state === "pending" ? "Cambiar fecha" : "Programar aviso"}
          </button>}
          {person.state === "pending" && <button type="button" className="action-btn-outline" disabled={busy}
            onClick={() => void run("cancel")}>Cancelar aviso</button>}
        </div>
      </form>}
      {error && <p role="alert">{error}</p>}
      <div className="billing-reminder-actions">
        <button type="button" className="action-btn-outline" disabled={busy} onClick={() => void run("list")}>Actualizar estado</button>
        {busy && <span role="status">Consultando SIGGY…</span>}
      </div>
    </section>
  </SheetDialog>;
}

export function BillingReminderButton({ source, disabled }: { source: Source; disabled?: boolean }) {
  const [open, setOpen] = useState(false);
  return <>
    <button type="button" className="action-btn-outline" aria-haspopup="dialog" disabled={disabled}
      onClick={() => setOpen(true)}>Aviso de cobro</button>
    {open && <ReminderDialog source={source} dismiss={() => setOpen(false)}/>}
  </>;
}
