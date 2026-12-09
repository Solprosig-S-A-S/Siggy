import React, { useId, useState } from "react";
import { FIELD_LIMITS } from "../../supabase/functions/_shared/inputConstraints.ts";
import type { CanalCliente } from "../types/enterprise";
import { budgetCosts, evaluateBudgetOption, budgetKinds, budgetNumber, budgetSuggestions, newBudgetRow, type BudgetOption, type BudgetRow, type QuoteBudget } from "../services/quoteBudget";
import type { QuoteIdea } from "../services/geminiProposalService";
import { budgetMarketSource, type BudgetMarketReference } from "../../supabase/functions/_shared/budgetMarket.ts";
import { transportDestinationKey, type MapLocation } from "../../supabase/functions/_shared/location.ts";
import { TransportEstimate } from "./TransportEstimate";
import "./QuoteBudgetPlanner.css";

const emptyBudget: QuoteBudget = { clientAmount: null, rows: [], reviewed: false };
const kindLabels: Record<BudgetRow["kind"], string> = { material: "Insumo", personal: "Personal", transporte: "Transporte", otro: "Otro gasto" };
const cop = new Intl.NumberFormat("es-CO", { style: "currency", currency: "COP", minimumFractionDigits: 0, maximumFractionDigits: 2 });

interface Props {
  plan: QuoteBudget | null;
  activityLocation: MapLocation | null;
  channel: CanalCliente;
  categories: string[];
  historyCount: number;
  brief: string;
  onBriefChange: (brief: string) => void;
  getMarketReferences: () => Promise<BudgetMarketReference[]>;
  suggestOptions: (clientAmount: number | null, fitOnly: boolean, marketReferences: BudgetMarketReference[]) => Promise<BudgetOption[]>;
  readOnly: boolean;
  onChange: (plan: QuoteBudget) => void;
  suggestIdeas: (clientAmount: number | null, marketReferences: BudgetMarketReference[]) => Promise<QuoteIdea[]>;
  chooseIdea: (idea: QuoteIdea) => void;
  suggest: (clientAmount: number | null) => Promise<unknown[]>;
}

export function QuoteBudgetPlanner({ plan, activityLocation, channel, categories, historyCount, brief, onBriefChange, getMarketReferences, suggestOptions, readOnly, onChange, suggest, suggestIdeas, chooseIdea }: Props) {
  const categoriesId = useId();
  const [suggestions, setSuggestions] = useState<BudgetRow[]>([]);
  const [ideas, setIdeas] = useState<QuoteIdea[]>([]);
  const [chosenIdea, setChosenIdea] = useState<QuoteIdea | null>(null);
  const [options, setOptions] = useState<BudgetOption[]>([]);
  const [pending, setPending] = useState<"resources" | "ideas" | "options" | null>(null);
  const [message, setMessage] = useState("");
  const [useMarket, setUseMarket] = useState(false);
  const [marketResult, setMarketResult] = useState<BudgetMarketReference[] | null>(null);
  const [showTransport, setShowTransport] = useState(false);
  const current = plan ?? emptyBudget;
  const transportRows = current.rows.flatMap((row, index) => row.kind === "transporte"
    ? [{ id: row.id, label: row.description || `Partida ${index + 1}`, quantity: row.quantity }] : []);
  const { financial, valid, pending: rowsPending } = budgetCosts(current, channel);
  const comparisons = options.map(option => ({ option, ...evaluateBudgetOption(option, channel, current.clientAmount) }));
  const completePrices = comparisons.filter(entry => !entry.incomplete).map(entry => entry.financial.totalPropuesta);
  const lacksFit = current.clientAmount !== null && comparisons.length > 0 && !comparisons.some(entry => entry.balance !== null && entry.balance >= 0);
  const incompleteMatrix = current.rows.some(row => row.quantity === null || row.unitCost === null);
  const priceLabel = incompleteMatrix ? "Precio parcial estimado" : current.reviewed ? "Precio de la propuesta" : "Precio aproximado";
  const remaining = current.clientAmount === null ? null : current.clientAmount - financial.totalPropuesta;
  const update = (patch: Partial<QuoteBudget>) => onChange({ ...current, ...patch, reviewed: false });
  const updateRow = (id: string, patch: Partial<BudgetRow>) => update({
    rows: current.rows.map(row => row.id === id ? { ...row, ...patch, ...(patch.kind && patch.kind !== "transporte" ? { transportDestination: undefined, transportProvisional: undefined } : {}) } : row),
  });
  const addRow = (row: BudgetRow) => update({ rows: [...current.rows, row] });
  const requestSuggestions = async () => {
    setPending("resources");
    setMessage("");
    setSuggestions([]);
    try {
      const rows = budgetSuggestions(await suggest(current.clientAmount));
      setSuggestions(rows);
      if (!rows.length) setMessage("La IA no devolvió recursos utilizables.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "No se pudieron estimar los recursos.");
    } finally {
      setPending(null);
    }
  };

  const loadMarketReferences = async () => {
    if (!useMarket) return [];
    setMarketResult(null);
    const references = await getMarketReferences().catch(() => []);
    setMarketResult(references);
    return references;
  };

  const requestOptions = async (fitOnly = false) => {
    setPending("options");
    setMessage("");
    try {
      setOptions(await suggestOptions(current.clientAmount, fitOnly, await loadMarketReferences()));
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "No se pudieron proponer presupuestos.");
    } finally { setPending(null); }
  };

  const requestIdeas = async () => {
    setPending("ideas");
    setMessage("");
    setIdeas([]);
    try {
      setIdeas(await suggestIdeas(current.clientAmount, await loadMarketReferences()));
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "No se pudieron sugerir ideas.");
    } finally {
      setPending(null);
    }
  };

  return (
    <section className="quote-budget" aria-label="Matriz de presupuesto">
      <header className="quote-budget-header">
        <div>
          <h2>Matriz de presupuesto</h2>
          <p>Estima los recursos y revisa el precio antes de generar la propuesta.</p>
        </div>
        {current.reviewed && valid && <span className="quote-budget-reviewed">Presupuesto revisado</span>}
      </header>
      <fieldset disabled={readOnly}>
        <datalist id={categoriesId}>{categories.map(category => <option key={category} value={category} />)}</datalist>
        <div className="quote-budget-setup">
          <label className="quote-budget-brief">
            Qué quieres que viva o aprenda el grupo
            <textarea className="input-clean" rows={3} maxLength={FIELD_LIMITS.instructions} value={brief}
              placeholder="Describe el objetivo, el espacio y los recursos disponibles."
              disabled={pending !== null}
              onChange={event => { setOptions([]); setIdeas([]); onBriefChange(event.target.value); }} />
          </label>
          <label>
            Presupuesto del cliente
            <span className="quote-budget-money">
              <span aria-hidden="true">COP</span>
              <input className="input-clean" type="number" min="0" step="1" placeholder="Sin monto definido"
                aria-label="Presupuesto del cliente en COP" value={current.clientAmount ?? ""} disabled={pending !== null}
                onChange={event => { setOptions([]); update({ clientAmount: budgetNumber(event.target.value) }); }} />
            </span>
            <small>Déjalo vacío para comparar precios estimados.</small>
          </label>
        </div>
        {!readOnly && <label className="quote-budget-market-toggle">
          <input type="checkbox" checked={useMarket} disabled={pending !== null}
            onChange={event => { setUseMarket(event.target.checked); setMarketResult(null); }} />
          <span>Consultar referencias de internet</span>
        </label>}
        <div className="quote-budget-actions quote-budget-ai">
          <button type="button" className="action-btn-primary" disabled={pending !== null || readOnly}
            onClick={() => void requestOptions()}>{pending === "options" ? "Preparando presupuestos…" : "Proponer presupuestos con IA"}</button>
          <button type="button" className="action-btn-outline" disabled={pending !== null}
            onClick={() => void requestIdeas()}>{pending === "ideas" ? "Consultando IA…" : "Sugerir ideas con IA"}</button>
          {historyCount > 0 && <small>{historyCount === 1 ? "1 matriz anterior comparable" : `${historyCount} matrices anteriores comparables`}</small>}
          {chosenIdea && <span>Idea elegida <strong>{chosenIdea.title}</strong></span>}
        </div>
        {useMarket && marketResult && (marketResult.length > 0
          ? <details className="quote-budget-experience">
            <summary>Referencias de compra en Colombia ({marketResult.length})</summary>
            <p>Precios históricos. Verifica la presentación, el precio y la disponibilidad antes de confirmar.</p>
            <ul>{marketResult.map(({ item, price, unit, date }, index) => <li key={index}>
              {item} · {cop.format(price)}{unit ? " / " + unit : ""}{date ? " · " + date.slice(0, 10) : ""}
            </li>)}</ul>
            <a href={budgetMarketSource} target="_blank" rel="noreferrer">Ver datos de la Tienda Virtual del Estado Colombiano</a>
          </details>
          : <small role="status">Sin referencias en línea. La IA puede sugerir ideas y usar estimaciones.</small>)}
        {ideas.length > 0 && <ul className="quote-budget-ideas">
          {ideas.map((idea, index) => <li key={index}>
            <strong>{idea.title}</strong> <p>{idea.description}</p>
            <button type="button" className="action-btn-outline"
              onClick={() => {
                try {
                  chooseIdea(idea);
                  setChosenIdea(idea);
                  setIdeas([]);
                  setMessage("");
                } catch (error) {
                  setMessage(error instanceof Error ? error.message : "La idea quedó pendiente de aplicar.");
                }
              }}>Usar como base</button>
          </li>)}
        </ul>}
        {current.experience && <details className="quote-budget-experience">
          <summary>Experiencia elegida · {current.experience.title}</summary>
          <p>{current.experience.description}</p>
          <ol>{current.experience.steps.map((step, index) => <li key={index}>{step}</li>)}</ol>
          {!readOnly && <button type="button" className="action-btn-outline"
            onClick={() => update({ experience: undefined })}>Quitar idea de la matriz</button>}
        </details>}
        {current.clientAmount === null && completePrices.length > 0 && <p>
          {completePrices.length > 1 ? "Rango orientativo para esta actividad" : "Referencia para esta actividad"}{" "}
          <strong>{cop.format(Math.min(...completePrices))}{Math.max(...completePrices) !== Math.min(...completePrices) ? " a " + cop.format(Math.max(...completePrices)) : ""}</strong>.
          {" Se calcula con los costos estimados de las opciones completas."}
        </p>}
        {lacksFit && <div className="quote-budget-actions">
          <span>{comparisons.some(entry => entry.incomplete && entry.knownOverage === 0) ? "Faltan datos para comprobar si las alternativas caben en el monto." : "Ninguna alternativa con precio completo cabe en el monto ingresado."}</span>
          <button type="button" className="action-btn-outline" disabled={pending !== null} onClick={() => void requestOptions(true)}>Replantear para este monto</button>
        </div>}
        {comparisons.length > 0 && <div className="quote-budget-options">
          {comparisons.map(({ option, financial, incomplete, balance, knownOverage }, index) => {
            return <article key={index}>
              <h3>{option.title}</h3>
              <p>{option.description}</p>
              <h4>Cómo se desarrolla</h4>
              <ol>{option.steps.map((step, number) => <li key={number}>{step}</li>)}</ol>
              <p><strong>Qué incluye y qué se puede ajustar</strong> {option.tradeoff}</p>
              <p><strong>Supuestos por verificar</strong> {option.assumptions}</p>
              <p>{incomplete ? "Precio parcial estimado" : "Precio estimado"} <strong>{cop.format(financial.totalPropuesta)}</strong></p>
              {incomplete && knownOverage > 0 && <p>Las partidas estimadas ya superan el monto en {cop.format(knownOverage)}.</p>}
              {balance !== null && <p>{balance < 0 ? "Excede el presupuesto en" : balance === 0 ? "Cabe justo en el monto" : "Cabe en el monto. Saldo estimado"} {balance !== 0 && cop.format(Math.abs(balance))}</p>}
              <ul>{option.rows.map(row => <li key={row.id}>{row.quantity ?? "Pendiente"} · {row.description} · {row.unitCost === null ? "Costo pendiente" : cop.format(row.unitCost) + " por unidad"}</li>)}</ul>
              <button type="button" className="action-btn-outline" disabled={pending !== null} onClick={() => {
                update({ rows: option.rows, experience: { title: option.title, description: option.description, steps: option.steps } });
                setOptions([]);
                setSuggestions([]);
                setMessage("Opción cargada. Revisa cantidades y confirma los costos estimados.");
              }}>{current.rows.length ? "Reemplazar matriz con esta opción" : "Cargar esta opción"}</button>
            </article>;
          })}
        </div>}
        <div className="quote-budget-resource-heading">
          <h3>Recursos</h3>
          <div className="quote-budget-actions">
            <button type="button" className="action-btn-outline" disabled={current.rows.length >= 100}
              onClick={() => addRow(newBudgetRow())}>Agregar recurso</button>
            <button type="button" className="action-btn-outline" aria-expanded={showTransport && !readOnly}
              disabled={pending !== null || (current.rows.length >= 100 && !transportRows.length)}
              onClick={() => setShowTransport(value => !value)}>Estimar transporte</button>
            <button type="button" className="action-btn-outline" disabled={pending !== null || current.rows.length >= 100}
              onClick={() => void requestSuggestions()}>{pending === "resources" ? "Consultando IA…" : "Estimar recursos con IA"}</button>
          </div>
        </div>
        {showTransport && !readOnly && <TransportEstimate key={transportDestinationKey(activityLocation)} destination={activityLocation}
              transportRows={transportRows} canAddRow={current.rows.length < 100}
              onApply={({ rowId, description, quantity, unitCost }) => {
                const destination = transportDestinationKey(activityLocation);
                const values = { description, quantity, unitCost, category: "Transporte en carro", estimate: true,
                  transportDestination: destination || undefined, transportProvisional: destination ? undefined : true as const };
                if (rowId && transportRows.some(row => row.id === rowId)) updateRow(rowId, values);
                else if (!rowId && current.rows.length < 100) addRow({ ...newBudgetRow("transporte"), ...values });
                else return;
                setShowTransport(false);
                setMessage("Estimado de transporte cargado. Revisa y confirma el costo en su partida.");
              }} />}
        {current.rows.length === 0 && <p className="quote-budget-empty">Agrega un recurso o carga una propuesta de la IA para empezar.</p>}
        {current.rows.length > 0 && <div className="quote-budget-scroll" role="region" aria-label="Editar partidas del presupuesto" tabIndex={0}>
          <table className="quote-budget-table">
            <thead><tr>{["Tipo", "Descripción", "Categoría", "Cantidad", "Costo unitario (COP)", "Grupo", "Nivel", "Turno", "Subtotal", "Acciones"].map(header =>
              <th key={header} scope="col">{header}</th>)}</tr></thead>
            <tbody>{current.rows.map((row, index) => {
              const label = (field: string) => field + ", partida " + (index + 1);
              return <tr key={row.id}>
                <td><select aria-label={label("Tipo")} className="input-clean" value={row.kind}
                  onChange={event => updateRow(row.id, { kind: event.target.value as BudgetRow["kind"] })}>
                  {budgetKinds.map(kind => <option key={kind} value={kind}>{kindLabels[kind]}</option>)}
                </select></td>
                <td><input aria-label={label("Descripción")} className="input-clean" maxLength={180} value={row.description}
                  onChange={event => updateRow(row.id, { description: event.target.value })} /></td>
                <td><input aria-label={label("Categoría")} className="input-clean" list={categoriesId} maxLength={100} value={row.category}
                  onChange={event => updateRow(row.id, { category: event.target.value })} /></td>
                <td><input aria-label={label("Cantidad")} className="input-clean" type="number" min="1" step="1" value={row.quantity ?? ""}
                  onChange={event => updateRow(row.id, { quantity: budgetNumber(event.target.value, true) })} /></td>
                <td><input aria-label={label("Costo unitario")} className="input-clean" type="number" min="0" step="1" value={row.unitCost ?? ""}
                  onChange={event => updateRow(row.id, { unitCost: budgetNumber(event.target.value) })} /></td>
                <td><input aria-label={label("Grupo")} className="input-clean" maxLength={100} value={row.group}
                  onChange={event => updateRow(row.id, { group: event.target.value })} /></td>
                {row.kind === "personal" ? <>
                  <td><input aria-label={label("Nivel")} className="input-clean" maxLength={100} value={row.level}
                    onChange={event => updateRow(row.id, { level: event.target.value })} /></td>
                  <td><input aria-label={label("Turno")} className="input-clean" maxLength={100} value={row.shift}
                    onChange={event => updateRow(row.id, { shift: event.target.value })} /></td>
                </> : <><td>—</td><td>—</td></>}
                <td>{row.quantity !== null && row.unitCost !== null ? cop.format(row.quantity * row.unitCost) : "Pendiente"}</td>
                <td><div className="quote-budget-actions">
                  {row.transportProvisional && <small>Define el destino para revisar esta partida.</small>}
                  {row.estimate && <button type="button" className="action-btn-outline" disabled={row.unitCost === null || row.transportProvisional}
                    aria-label={label("Confirmar costo estimado")} onClick={() => updateRow(row.id, { estimate: false })}>Confirmar costo</button>}
                  <button type="button" className="action-btn-outline" aria-label={label("Quitar")}
                    onClick={() => update({ rows: current.rows.filter(item => item.id !== row.id) })}>Quitar</button>
                </div></td>
              </tr>;
            })}</tbody>
          </table>
        </div>}
        {suggestions.length > 0 && <ul>
          {suggestions.map(row => <li key={row.id}>
            {kindLabels[row.kind]} · {row.description} {row.unitCost === null ? "· Costo pendiente" : "· " + cop.format(row.unitCost) + " estimado por unidad"}
            {" "}<button type="button" className="action-btn-outline" disabled={current.rows.length >= 100}
              onClick={() => { addRow(row); setSuggestions(previous => previous.filter(item => item.id !== row.id)); }}>Agregar</button>
          </li>)}
        </ul>}
        {message && <p role="status">{message}</p>}
        <footer className="quote-budget-summary">
          <dl>
            <div><dt>Costos directos</dt><dd>{cop.format(financial.subtotalOperativo)}</dd></div>
            {current.rows.length > 0 && <div><dt>{priceLabel}</dt><dd>{cop.format(financial.totalPropuesta)}</dd></div>}
            {remaining !== null && current.rows.length > 0 && !incompleteMatrix && <div data-over={remaining < 0 ? "true" : undefined}>
              <dt>{remaining < 0 ? "Saldo faltante" : "Saldo disponible"}</dt><dd>{cop.format(Math.abs(remaining))}</dd>
            </div>}
          </dl>
          <button type="button" className="action-btn-primary" disabled={!valid || current.reviewed}
            onClick={() => onChange({ ...current, reviewed: true })}>{current.reviewed && valid ? "Presupuesto revisado" : "Confirmar presupuesto"}</button>
        </footer>
        {current.rows.length > 0 && rowsPending === 0 && !valid && <p role="status">El precio de la propuesta debe ser mayor que cero y estar dentro del importe admitido.</p>}
        {rowsPending > 0 && <p role="status">Recursos pendientes de completar o confirmar: {rowsPending}.</p>}
      </fieldset>
    </section>
  );
}
