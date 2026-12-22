import React, { useState } from "react";
import { captureAccountGuard } from "../../lib/accountStorage";
import { technicalSimulation } from "../../lib/technicalSimulationMode";
import { requestGeminiJson } from "../../services/geminiClient";
import { columnKey as keyForName, suggestModuleFormula, usesColumn } from "../../services/moduleFormula";
import { isNumericField, moduleLimits, referencingModule, type ModuleField, type ModuleFieldKind, type TechnicalModule } from "../../../supabase/functions/_shared/technicalModules";

const kinds: Record<ModuleFieldKind, string> = {
  text: "Texto", number: "Número", money: "Moneda · COP", date: "Fecha",
  check: "Casilla", select: "Lista", formula: "Fórmula",
};
export const summaries = { none: "Sin resumen", sum: "Suma", avg: "Promedio", min: "Mínimo", max: "Máximo", count: "Conteo" };
export const blankField = (): ModuleField => ({ id: crypto.randomUUID(), name: "", kind: "text", summary: "none" });

// Keep the last unambiguous reference while the user types a longer name.
// This property only exists in a local draft. It must be resolved before saving.
type EditingField = ModuleField & { pendingName?: string };
export function checkPendingNames(fields: EditingField[]) {
  const index = fields.findIndex(f => f.pendingName !== undefined);
  if (index >= 0) throw new Error("Revisa la columna " + (index + 1) + ". Escribe un nombre único sin corchetes.");
}

export function reorder<T>(items: T[], from: number, to: number) {
  const next = [...items];
  if (from < 0 || to < 0 || from >= items.length || to >= items.length) return items;
  next.splice(to, 0, ...next.splice(from, 1));
  return next;
}

function FormulaEditor({ field, fields, edit }: {
  field: ModuleField; fields: ModuleField[]; edit: (field: ModuleField) => void;
}) {
  const [prompt, setPrompt] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [proposal, setProposal] = useState<{ formula: string; local: boolean; basis: string }>();
  const basis = JSON.stringify([prompt, fields]);
  async function propose() {
    setPending(true);
    setError("");
    setProposal(undefined);
    const guard = captureAccountGuard();
    try {
      const result = await suggestModuleFormula(prompt, fields, field.id, technicalSimulation ? undefined : requestGeminiJson);
      guard();
      setProposal({ ...result, basis });
    } catch (e) { setError((e as Error).message); }
    finally { setPending(false); }
  }
  return (
    <div className="pm-formula">
      <label>Fórmula por fila
        <input aria-label={"Fórmula de " + field.name} value={field.formula || ""} maxLength={moduleLimits.expression}
          placeholder="[Cantidad] * [Precio]" onChange={e => edit({ ...field, formula: e.target.value })} />
      </label>
      <div className="pm-references">
        {fields.filter(f => f.id !== field.id && isNumericField(f) && f.name.trim()).map(f =>
          <button key={f.id} type="button" title="Insertar columna" onClick={() =>
            edit({ ...field, formula: (field.formula || "") + "[" + f.name.trim() + "]" })}>[{f.name}]</button>)}
        <label><input type="checkbox" checked={!!field.currency} onChange={e => edit({ ...field, currency: e.target.checked })} /> Mostrar en COP</label>
      </div>
      <details>
        <summary>{technicalSimulation ? "Ayuda de cálculo local" : "Crear fórmula con IA"}</summary>
        <p>{technicalSimulation
          ? "El simulador interpreta operaciones sencillas en este navegador. Gemini se usa en SIGGY con sesión iniciada."
          : "Se enviarán a Gemini tu instrucción y los nombres y tipos de las columnas numéricas. Evita incluir información sensible."}</p>
        <label>¿Qué quieres calcular?
          <input maxLength={800} value={prompt} disabled={pending} placeholder="Multiplica Cantidad por Precio"
            onChange={e => { setPrompt(e.target.value); setError(""); }} />
        </label>
        <button type="button" disabled={pending || !prompt.trim()} onClick={propose}>
          {pending ? "Preparando…" : "Proponer fórmula"}
        </button>
        {error && <p role="alert">{error}</p>}
        {proposal && proposal.basis === basis && <div className="pm-proposal">
          <strong>{proposal.local ? "Sugerencia local" : "Propuesta de IA"}</strong>
          <code>{proposal.formula}</code>
          <button type="button" onClick={() => { edit({ ...field, formula: proposal.formula }); setProposal(undefined); }}>Usar fórmula</button>
        </div>}
      </details>
    </div>
  );
}

export function ModuleFields({ model, modules, change }: { model: TechnicalModule; modules: TechnicalModule[]; change: (m: TechnicalModule) => void }) {
  const fields: EditingField[] = model.fields;
  const { rows } = model;
  const [moving, setMoving] = useState(-1);
  function move(from: number, to: number) {
    change({ ...model, fields: reorder(fields, from, to) });
    setMoving(-1);
  }
  function rename(index: number, name: string) {
    const next = { ...fields[index] };
    const key = keyForName(name);
    if (!key || /[\[\]]/.test(name) || fields.some((f,i) => i !== index && keyForName(f.name) === key)) {
      next.pendingName = name;
    } else {
      delete next.pendingName;
      next.name = name;
    }
    update(index, next);
  }
  function update(index: number, field?: EditingField) {
    const old = fields[index];
    const linked = (!field || !isNumericField(field)) && referencingModule(modules, model.id, { field: old.id });
    if (linked) {
      window.alert("El módulo «" + linked.title + "» utiliza esta columna. Modifica su fórmula antes de quitarla o cambiar su tipo.");
      return;
    }
    if (field && field.kind !== old.kind && !["number","money"].includes(field.kind) &&
      rows.some(r => r.formulas?.[old.id])) {
      window.alert("Quita las fórmulas de las celdas antes de cambiar esta columna a un tipo no numérico.");
      return;
    }
    if ((!field || !isNumericField(field)) && (
      fields.some(f => f.id !== old.id && f.formula && usesColumn(f.formula, old)) ||
      rows.some(row => Object.values(row.formulas || {}).some(
        formula => formula.refs.some(ref => !ref.module && ref.field === old.id))))) {
      window.alert("Esta columna se utiliza en una operación. Modifica la fórmula antes de quitarla o cambiar su tipo.");
      return;
    }
    const clear = !field || (old.kind !== field.kind && field.kind === "formula");
    if (clear && rows.some(r => r.cells[old.id] || r.formulas?.[old.id]) &&
      !window.confirm("Se quitarán los valores escritos en «" + old.name + "». ¿Continuar?")) return;
    const next = fields.flatMap((f,i) => {
      if (index === i) return field ? [field] : [];
      if (!field || !f.formula || !old.name.trim() || old.name === field.name) return [f];
      return [{ ...f, formula: f.formula.replace(/\[([^\[\]]*)\]/g, (match, name) =>
        keyForName(name) === keyForName(old.name) ? "[" + field.name.trim() + "]" : match) }];
    });
    change({ ...model, fields: next, rows: !clear ? rows : rows.map(row => {
      const cells = { ...row.cells };
      delete cells[old.id];
      const formulas = { ...row.formulas };
      delete formulas[old.id];
      return { ...row, cells, formulas };
    }) });
  }
  return <div className="pm-fields">
    <div className="pm-bar">
      <strong>Columnas · {fields.length}</strong>
      <button type="button" disabled={fields.length >= moduleLimits.fields}
        onClick={() => change({ ...model, fields: [...fields, blankField()] })}>+ Columna</button>
    </div>
    {fields.map((f, i) => (
      <div key={f.id} className={"pm-field" + (moving === i ? " pm-moving" : "")}
        onDragOver={e => { if (moving >= 0) e.preventDefault(); }}
        onDrop={e => { if (moving >= 0) { e.preventDefault(); move(moving, i); } }}>
        <div className="pm-field-line">
          <button type="button" className="pm-handle" title="Arrastra para ordenar las columnas" aria-label={"Mover columna " + (i+1)}
            draggable onDragStart={e => { e.dataTransfer.setData("application/x-siggy-field", f.id); setMoving(i); }} onDragEnd={() => setMoving(-1)}>⠿ {i+1}</button>
          <input aria-label={"Nombre de columna " + (i+1)} maxLength={70} placeholder="Nombre de columna" value={f.pendingName ?? f.name}
            aria-invalid={f.pendingName !== undefined} onChange={e => rename(i, e.target.value)} />
          <select aria-label={"Tipo de columna " + (i+1)} value={f.kind} onChange={e => {
            const kind = e.target.value as ModuleFieldKind;
            const next = { ...f, kind };
            delete next.formula;
            delete next.currency;
            delete next.choices;
            next.summary = ["money","number","formula"].includes(kind) ? "sum" : "none";
            update(i, next);
          }}>
            {Object.entries(kinds).map(([v,l]) => <option key={v} value={v}>{l}</option>)}
          </select>
          <select aria-label={"Resumen de columna " + (i+1)} value={f.summary}
            onChange={e => update(i, { ...f, summary: e.target.value as ModuleField["summary"] })}>
            {Object.entries(summaries).filter(([v]) => isNumericField(f) || ["none","count"].includes(v))
              .map(([v,l]) => <option key={v} value={v}>{l}</option>)}
          </select>
          <div className="pm-bar">
            <button type="button" aria-label={"Subir columna " + (i+1)} disabled={!i} onClick={() => move(i,i-1)}>↑</button>
            <button type="button" aria-label={"Bajar columna " + (i+1)} disabled={i === fields.length-1} onClick={() => move(i,i+1)}>↓</button>
            <button type="button" aria-label={"Eliminar columna " + (i+1)} disabled={fields.length === 1} onClick={() => update(i)}>×</button>
          </div>
        </div>
        {f.pendingName !== undefined && <small role="alert">Elige un nombre único sin corchetes. Las fórmulas conservan la referencia anterior.</small>}
        {f.kind === "select" && <label>Opciones separadas con |
          <input value={f.choices || ""} maxLength={moduleLimits.choices} placeholder="Pendiente | En proceso | Listo"
            onChange={e => update(i, { ...f, choices: e.target.value })} /></label>}
        {f.kind === "formula" && <FormulaEditor field={f} fields={fields} edit={v => update(i,v)} />}
      </div>
    ))}
    <details className="pm-help">
      <summary>Cómo escribir fórmulas</summary>
      <p>Usa [Nombre de columna], +, −, *, /, %, paréntesis y comparaciones. Las casillas valen 1 o 0. Si falta un dato numérico, el resultado queda en blanco.</p>
      <p>Funciones disponibles · SUMA, PROMEDIO, MIN, MAX, ABS, REDONDEAR y SI. Separa sus argumentos con punto y coma.</p>
      <code>SI([Horas] &gt; 0; REDONDEAR([Costo] / [Horas]; 2); 0)</code>
    </details>
  </div>;
}
