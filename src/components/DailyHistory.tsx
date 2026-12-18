import React, { useEffect, useImperativeHandle, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { captureAccountGuard } from "../lib/accountStorage";
import { editorHistory, historyDay, historyTime, historyWarning, protectEditor, readEditorCopy, type HistoryEntry } from "../services/moduleHistory";
import "./DailyHistory.css";

interface Props<T> {
  section: string;
  label: string;
  hint?: string;
  title?: string;
  snapshot?: T | null;
  disabled?: boolean;
  protectBeforeClose?: React.Ref<() => Promise<void>>;
  recover: (value:T, assertCurrent:()=>void) => void | Promise<void>;
}

type Copy = { section:string; title:string; serialized:string; guard:()=>void; pending?:Promise<void>; day:string };

// Group ordinary typing. Preserve the previous state immediately on removal,
// replacement, navigation or closing an editor, even before the idle timer fires.
function useCopies<T>(section:string, title:string, snapshot?:T|null) {
  const [warning,setWarning] = useState(false);
  const current = useRef<Copy>();
  const removing = useRef(false);
  const serialized = snapshot == null ? "" : JSON.stringify(snapshot);
  // A close, a restore and the idle timer can target exactly the same snapshot.
  // Share the write and let explicit actions wait for its transaction to commit.
  function persist(copy:Copy,reason:string) {
    copy.guard();
    if (copy.day !== historyDay()) {
      copy.day = historyDay();
      copy.pending = undefined;
    }
    if (!copy.pending) {
      copy.pending = protectEditor(copy.section,copy.title,JSON.parse(copy.serialized),reason)
        .catch(cause => { copy.pending = undefined; throw cause; });
    }
    return copy.pending;
  }
  function save(copy:Copy|undefined, reason:string) {
    if (!copy) return;
    try { void persist(copy,reason).catch(() => setWarning(true)); }
    catch { /* Never store a previous account's draft under the current user. */ }
  }
  async function protect(reason:string) {
    const copy = current.current;
    if (!copy || copy.section !== section || copy.serialized !== serialized) throw new Error(historyWarning);
    await persist(copy,reason);
    copy.guard();
    if (copy !== current.current || copy.day !== historyDay()) throw new Error("Cambió el borrador o el día. Revisa los datos.");
  }
  useLayoutEffect(() => {
    const previous = current.current;
    // Holding Backspace should not create one large document copy per character.
    const backspace = !!previous && previous.day === historyDay() && !!serialized && previous.section === section &&
      previous.serialized.length === serialized.length + 1 && isInsertion(serialized,previous.serialized);
    const switching = previous?.section !== section;
    if (previous && !(switching && previous.day !== historyDay()) && !(backspace && removing.current) &&
        (previous.section !== section || previous.serialized.length >= serialized.length ||
          !isInsertion(previous.serialized,serialized))) save(previous,"Antes del cambio");
    removing.current = backspace;
    const copy = serialized ? { section,title,serialized,guard:captureAccountGuard(),day:historyDay() } : undefined;
    current.current = copy;
    if (!copy) return;
    const timer = window.setTimeout(() => {
      removing.current = false;
      if (copy.day === historyDay()) save(copy,"Borrador");
    },750);
    return () => window.clearTimeout(timer);
  },[serialized,section]); // A label alone never creates a new version.
  useEffect(() => {
    const flush = () => {
      if (current.current?.day === historyDay()) save(current.current,"Al salir");
    };
    window.addEventListener("pagehide",flush);
    const onVisibility = () => { if (document.hidden) flush(); };
    document.addEventListener("visibilitychange",onVisibility);
    return () => {
      window.removeEventListener("pagehide",flush);
      document.removeEventListener("visibilitychange",onVisibility);
      flush();
    };
  },[]);
  return {warning,protect,serialized};
}

function isInsertion(before:string,after:string) {
  let i = 0;
  while (i < before.length && before[i] === after[i]) i++;
  return after.endsWith(before.slice(i));
}

export function DailyHistory<T>({section,label,hint,title=label,snapshot,disabled,recover,protectBeforeClose}:Props<T>) {
  const {warning,protect,serialized} = useCopies(section,title,snapshot);
  useImperativeHandle(protectBeforeClose,() => () => protect("Antes de cerrar"));
  const dialog = useRef<HTMLDialogElement>(null);
  const [open,setOpen] = useState(false);
  const [rows,setRows] = useState<HistoryEntry[]>([]);
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState("");
  const [message,setMessage] = useState("");
  const latest = useRef({section,disabled,recover,serialized});
  useLayoutEffect(() => { latest.current = {section,disabled,recover,serialized}; });

  useEffect(() => {
    if (!open) return;
    const node = dialog.current!;
    node.showModal();
    let active = true;
    const today = historyDay();
    setRows([]); setError(""); setBusy(true);
    void editorHistory(section).then(result => { if (active) setRows(result); })
      .catch(() => { if (active) setError(historyWarning); })
      .finally(() => { if (active) setBusy(false); });
    const expire = () => {
      if (today !== historyDay()) { setRows([]); setOpen(false); }
    };
    const timer = window.setInterval(expire,1000);
    document.addEventListener("visibilitychange",expire);
    return () => {
      active = false;
      node.close();
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange",expire);
    };
  },[open,section]);
  const mounted = useRef(true);
  useLayoutEffect(() => {
    mounted.current = true;
    setMessage("");
    setOpen(false);
    setRows([]);
    return () => { mounted.current = false; };
  },[section]);

  async function restore(row:HistoryEntry) {
    if (busy || disabled || !window.confirm("¿Recuperar «" + row.title + "» de las " + historyTime.format(row.at) + "? " +
      (snapshot != null ? "El contenido actual del editor se guardará en este historial." : ""))) return;
    setBusy(true); setError("");
    try {
      const guard = captureAccountGuard();
      const assertCurrent = () => {
        guard();
        if (!mounted.current || latest.current.section !== section || historyDay(row.at) !== historyDay())
          throw new Error("La sección o el día cambió. Vuelve a abrir el historial.");
        if (latest.current.serialized !== serialized)
          throw new Error("El formulario cambió durante la recuperación. Revisa los datos actuales.");
      };
      const value = await readEditorCopy<T>(section,row.id);
      assertCurrent();
      if (snapshot != null) await protect("Antes de recuperar");
      assertCurrent();
      if (latest.current.disabled) throw new Error("El formulario ya no se puede modificar.");
      await latest.current.recover(value,assertCurrent);
      setOpen(false);
      setMessage("Recuperado · " + historyTime.format(row.at));
    } catch (cause) { setError(cause instanceof Error ? cause.message : historyWarning); }
    finally { setBusy(false); }
  }
  return <>
    <button type="button" className="action-btn-outline daily-trigger" disabled={disabled}
      aria-label={"Historial de hoy · " + label} aria-haspopup="dialog"
      onClick={() => { setMessage(""); setOpen(true); }}>↶ Historial de hoy</button>
    {warning && <small role="alert" className="daily-warning">{historyWarning}</small>}
    {message && <small role="status">{message}</small>}
    {open && createPortal(<dialog className="daily-dialog" ref={dialog} aria-label={"Historial de hoy · " + label}
      onKeyDown={event => event.stopPropagation()}
      onClick={event => event.stopPropagation()}
      onCancel={event => { event.preventDefault(); event.stopPropagation(); if (!busy) setOpen(false); }}>
      <header><div><small>{label}</small><h3>Historial de hoy</h3></div>
        <button type="button" className="action-btn-outline" disabled={busy} onClick={() => setOpen(false)}>Cerrar</button>
      </header>
      <p>Copias de tu cuenta y perfil en este navegador. Vencen a medianoche, hora de Colombia.</p>
      {hint && <p>{hint}</p>}
      {error && <p role="alert" className="daily-warning">{error}</p>}
      {busy ? <p role="status">Consultando…</p> : !rows.length && !error ? <p>Aún no hay copias de hoy en esta sección.</p> : null}
      <ul>{rows.map(row => <li key={row.id}>
        <div><strong>{row.title}</strong><small>{historyTime.format(row.at)} · {row.reason}</small></div>
        <button type="button" className="action-btn-outline" disabled={disabled || busy} onClick={() => void restore(row)}>Recuperar</button>
      </li>)}</ul>
    </dialog>,document.body)}
  </>;
}
