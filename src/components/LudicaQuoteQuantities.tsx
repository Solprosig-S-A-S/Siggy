import { SavedInput } from "./SavedOptions";
import React from "react";
import { budgetKinds, budgetNumber, type RequestedQuoteRow } from "../services/quoteBudget";
import "./QuoteBudgetPlanner.css";

const labels: Record<RequestedQuoteRow["kind"], string> = {
  material: "Insumo", personal: "Personal requerido", transporte: "Transporte", otro: "Otro recurso",
};

interface Props {
  rows: RequestedQuoteRow[];
  disabled: boolean;
  onChange: (rows: RequestedQuoteRow[]) => void;
  onSave: () => void;
}

export function LudicaQuoteQuantities({ rows, disabled, onChange, onSave }: Props) {
  const update = (id: string, change: Partial<RequestedQuoteRow>) =>
    onChange(rows.map(row => row.id === id ? { ...row, ...change } : row));

  return <section className="quote-budget" aria-label="Cantidades para cotizar">
    <header className="quote-budget-header"><div>
      <h3>Cantidades para cotizar</h3>
      <p>Indica los recursos y cuántos se necesitan. Operaciones completará los costos en el mismo borrador.</p>
    </div></header>
    {rows.length > 0 && <div className="quote-budget-scroll" role="region" aria-label="Partidas solicitadas" tabIndex={0}><table className="quote-budget-table">
      <thead><tr><th scope="col">Tipo</th><th scope="col">Descripción</th><th scope="col">Cantidad</th><th scope="col">Acciones</th></tr></thead>
      <tbody>{rows.map((row, index) => <tr key={row.id}>
        <td><select aria-label={`Tipo ${index + 1}`} className="input-clean" disabled={disabled}
          value={row.kind} onChange={event => update(row.id, { kind: event.target.value as RequestedQuoteRow["kind"] })}>
          {budgetKinds.map(kind => <option key={kind} value={kind}>{labels[kind]}</option>)}
        </select></td>
        <td><SavedInput catalog="resource" aria-label={`Descripción ${index + 1}`} className="input-clean" disabled={disabled}
          maxLength={180} value={row.description} onChange={event => update(row.id, { description: event.target.value })} /></td>
        <td><input aria-label={`Cantidad ${index + 1}`} className="input-clean" disabled={disabled}
          type="number" min="1" max="100000" step="1" value={row.quantity ?? ""}
          onChange={event => update(row.id, { quantity: budgetNumber(event.target.value, true) })} /></td>
        <td><button type="button" className="action-btn-outline" disabled={disabled} aria-label={`Quitar partida ${index + 1}`}
          onClick={() => onChange(rows.filter(item => item.id !== row.id))}>Quitar</button></td>
      </tr>)}</tbody>
    </table></div>}
    <div className="quote-budget-actions">
      <button type="button" className="action-btn-outline" disabled={disabled || rows.length >= 100}
        onClick={() => onChange([...rows, { id: `alcance-${crypto.randomUUID()}`, kind: "material", description: "", quantity: 1 }])}>Añadir partida</button>
      <button type="button" className="action-btn-primary" disabled={disabled || rows.some(row => !row.description.trim() || row.quantity === null)}
        onClick={onSave}>Guardar borrador para Operaciones</button>
    </div>
  </section>;
}
