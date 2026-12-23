import {ExecutionHistory,type Evidence} from "./ExecutionHistory";
import { LinePrices, type LinePrice } from "./LinePrices";
import { SavedInput } from "./SavedOptions";
import React, { useState } from "react";
import { FIELD_LIMITS } from "../../supabase/functions/_shared/inputConstraints.ts";
import { maxPersonnelMinutes } from "../../supabase/functions/_shared/quotationBudgetGate.ts";
import type { CanalCliente } from "../types/enterprise";
import { travelEstimate, isLodging, applyStaffEstimate, budgetCosts, budgetRowReview, budgetRowsWithPersonnel, evaluateBudgetOption, budgetKinds, budgetNumber, budgetSuggestions, formatPersonnelDuration, newBudgetRow, newBudgetStaff, repriceStaffRow, type BudgetOption, type BudgetRow, type QuoteBudget } from "../services/quoteBudget";
import type { QuoteIdea } from "../services/geminiProposalService";
import { budgetMarketSource, type BudgetMarketReference } from "../../supabase/functions/_shared/budgetMarket.ts";
import "./QuoteBudgetPlanner.css";

const emptyBudget: QuoteBudget = { clientAmount: null, rows: [], reviewed: false };
const kindLabels: Record<BudgetRow["kind"], string> = { material: "Insumo", personal: "Personal", transporte: "Transporte", otro: "Otro gasto" };
const cop = new Intl.NumberFormat("es-CO", { style: "currency", currency: "COP", minimumFractionDigits: 0, maximumFractionDigits: 2 });

function reviewInstruction(missing: string[]) {
  if (!missing.length) return "Confirma el costo estimado.";
  if (missing[0] === "destino del transporte") return "Selecciona el destino en el mapa.";
  if (missing.length === 1 && missing[0] === "cantidad de personas") return "Indica cuántas personas se necesitan.";
  const fields = missing.map(field => {
    if (field === "minutos por persona") return "los " + field;
    if (["tipo", "nivel", "costo unitario"].includes(field)) return "el " + field;
    return "la " + field;
  });
  return "Completa " + new Intl.ListFormat("es").format(fields) + ".";
}

interface Props {
  provider?: string;
  space?: string;
  company?:string;topic?:string;participants?:number;code?:string;
  technical?: boolean;
  plan: QuoteBudget | null;
  channel: CanalCliente;
  durationHours: number;
  categories: string[];
  historyCount: number;
  brief: string;
  onBriefChange: (brief: string) => void;
  getMarketReferences: () => Promise<BudgetMarketReference[]>;
  suggestOptions: (clientAmount: number | null, fitOnly: boolean, marketReferences: BudgetMarketReference[], evidence?:Evidence,rate?:number|null) => Promise<BudgetOption[]>;
  readOnly: boolean;
  onChange: (plan: QuoteBudget) => void;
  suggestIdeas: (clientAmount: number | null, marketReferences: BudgetMarketReference[], evidence?:Evidence) => Promise<QuoteIdea[]>;
  chooseIdea: (idea: QuoteIdea) => void;
  suggest: (clientAmount: number | null) => Promise<unknown[]>;
}

export function QuoteBudgetPlanner({ space, technical=false, company,topic="",participants=0,code="", provider = "", plan, channel, durationHours, categories, historyCount, brief, onBriefChange, getMarketReferences, suggestOptions, readOnly, onChange, suggest, suggestIdeas, chooseIdea }: Props) {
  const group=JSON.stringify([technical,channel,topic,participants,durationHours,code]);
  const [reference,learn]=useState<{group:string;value?:Evidence}>();
  const evidence=reference?.group===group?reference.value:undefined;
  const [preferred,setPreferred]=useState<LinePrice>();
  const [suggestions, setSuggestions] = useState<BudgetRow[]>([]);
  const [ideas, setIdeas] = useState<QuoteIdea[]>([]);
  const [chosenIdea, setChosenIdea] = useState<QuoteIdea | null>(null);
  const [options, setOptions] = useState<BudgetOption[]>([]);
  React.useEffect(() => { setOptions([]); setIdeas([]); }, [space]);
  const [editingExperience, setEditingExperience] = useState(false);
  const [expTitle, setExpTitle] = useState("");
  const [expDescription, setExpDescription] = useState("");
  const [expSteps, setExpSteps] = useState("");
  const [expError, setExpError] = useState("");
  const [pending, setPending] = useState<"resources" | "ideas" | "options" | null>(null);
  const [message, setMessage] = useState("");
  const [messageIsError, setMessageIsError] = useState(false);
  const [useMarket, setUseMarket] = useState(false);
  const [marketResult, setMarketResult] = useState<BudgetMarketReference[] | null>(null);
  const current = plan ?? emptyBudget;
  const personnelRows = current.rows.filter(row => row.kind === "personal");
  const usePreferred = !readOnly && current.personnelHourlyRate===undefined && !personnelRows.length ? preferred : undefined;
  const standardRate = current.personnelHourlyRate ?? usePreferred?.amount ?? null;
  const plannedPeople = personnelRows.reduce((count, row) => count + (row.quantity ?? 0), 0);
  const plannedPersonnelMinutes = personnelRows.every(row => row.quantity !== null && row.staff?.minutes)
    ? personnelRows.reduce((minutes, row) => minutes + (row.quantity ?? 0) * (row.staff?.minutes ?? 0), 0) : null;
  const travel = travelEstimate(current, provider);
  const lodgingRows = current.rows.filter(isLodging);
  const transportRows = current.rows.filter(row => row.kind === "transporte");
  const { financial, valid, pending: rowsPending } = budgetCosts(current, channel);
  const comparisons = options.map(option => {
    const combined = { ...option, rows: [...option.rows.filter(row=>row.kind!=="transporte" && !(travel.hasLodging && isLodging(row))).map(row => repriceStaffRow(row, durationHours, standardRate)), ...transportRows, ...lodgingRows] };
    return { option: combined, ...evaluateBudgetOption(combined, channel, current.clientAmount) };
  });
  const completePrices = comparisons.filter(entry => !entry.incomplete).map(entry => entry.financial.totalPropuesta);
  const lacksFit = current.clientAmount !== null && comparisons.length > 0 && !comparisons.some(entry => entry.balance !== null && entry.balance >= 0);
  const reviewedRows = current.rows.map((row, index) => ({ row, index, ...budgetRowReview(row) }));
  const outstanding = reviewedRows.filter(item => item.pending);
  const incompleteMatrix = outstanding.length > 0;
  const priceLabel = !valid ? "Precio provisional" : current.reviewed ? "Precio confirmado" : "Precio al cliente";
  const matrix = React.useRef<HTMLTableElement>(null);
  const standardRateInput = React.useRef<HTMLInputElement>(null);
  const focusMissing = (index: number, field: string) => {
    const tr = matrix.current?.tBodies[0].rows[index];
    const target = field === "destino del transporte" ? document.getElementById("ubicacion-cotizacion")
      : field === "tarifa estándar" ? standardRateInput.current
      : field === "duración de la cotización" ? document.querySelector<HTMLElement>('[aria-describedby="quote-duration-hint"]')
      : tr?.querySelector<HTMLElement>('[data-budget-field="' + field + '"]');
    const control = target || tr?.querySelector<HTMLElement>("input");
    control?.scrollIntoView({block:"center", inline:"center"});
    control?.focus({preventScroll:true});
  };
  const remaining = current.clientAmount === null ? null : current.clientAmount - financial.totalPropuesta;
  const update = (patch: Partial<QuoteBudget>) => {
    const addingLinked=patch.rows?.some(row=>row.kind==="personal"&&row.staff?.useStandardRate);
    onChange({...current,...(addingLinked&&usePreferred?{personnelHourlyRate:usePreferred.amount}:{}),...patch,reviewed:false});
  };
  const openExperienceEditor = (blank = false) => {
    setExpError("");
    if (blank || !current.experience) {
      setExpTitle("");
      setExpDescription("");
      setExpSteps("");
    } else {
      setExpTitle(current.experience.title);
      setExpDescription(current.experience.description);
      setExpSteps(current.experience.steps.join("\n"));
    }
    setEditingExperience(true);
  };
  const saveManualExperience = () => {
    const title = expTitle.trim();
    const description = expDescription.trim();
    const steps = expSteps.split(/\r?\n/).map(line => line.trim()).filter(Boolean);
    if (!title) {
      setExpError("Escribe un nombre para la experiencia.");
      return;
    }
    if (!description) {
      setExpError("Describe brevemente la experiencia.");
      return;
    }
    if (!steps.length) {
      setExpError("Escribe al menos un paso de desarrollo (uno por línea).");
      return;
    }
    update({ experience: { title, description, steps } });
    setChosenIdea(null);
    setEditingExperience(false);
    setExpError("");
    setMessageIsError(false);
    setMessage("Experiencia actualizada en la matriz.");
  };
  const updateRow = (id: string, patch: Partial<BudgetRow>) => update({
    rows: current.rows.map(row => {
      if (row.id !== id) return row;
      const updated = { ...row, ...patch };
      if (updated.kind === row.kind) return updated;
      return { ...updated,
        ...(updated.kind !== "transporte" ? { transportDestination: undefined, transportOrigin: undefined, transportProvisional: undefined } : {}),
        staff: updated.kind === "personal" ? newBudgetStaff() : undefined,
        unitCost: updated.kind === "personal" || row.kind === "personal" ? null : updated.unitCost,
      };
    }),
  });
  const addRow = (row: BudgetRow) => update({ rows: [...current.rows, row] });
  const applyRate = (value:number|null) => {
    setOptions([]);
    update({personnelHourlyRate:value,rows:current.rows.map(row=>repriceStaffRow(row,durationHours,value))});
  };
  function addPrice(p:LinePrice){
    const kind=p.kind==="hospedaje"?"otro":p.kind;
    const base={...newBudgetRow(kind),description:p.label,category:p.kind==="hospedaje"?"Hospedaje":kindLabels[kind],unitCost:p.amount};
    setOptions([]);
    if(kind==="personal"){
      addRow(repriceStaffRow({...base,level:p.label.slice(0,100),estimate:true,staff:{...newBudgetStaff(),useStandardRate:false,hourlyRate:p.amount}},durationHours,standardRate));
    }else addRow(base);
  }
  const requestSuggestions = async () => {
    setPending("resources");
    setMessage("");
    setMessageIsError(false);
    setSuggestions([]);
    try {
      const rows = budgetSuggestions(await suggest(current.clientAmount)).filter(row => row.kind !== "transporte");
      setSuggestions(rows.length ? budgetRowsWithPersonnel(rows).map(row => applyStaffEstimate(row, durationHours, standardRate)) : []);
      if (!rows.length) {
        setMessage("La IA no devolvió recursos utilizables.");
        setMessageIsError(true);
      }
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "No se pudieron estimar los recursos.");
      setMessageIsError(true);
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
    setMessageIsError(false);
    try {
      const proposed = await suggestOptions(current.clientAmount, fitOnly, await loadMarketReferences(),evidence,standardRate);
      setOptions(proposed);
      if (!proposed.length) {
        setMessage("La IA no devolvió alternativas de presupuesto. Intenta nuevamente.");
        setMessageIsError(true);
      }
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "No se pudieron proponer presupuestos.");
      setMessageIsError(true);
    } finally { setPending(null); }
  };

  const requestIdeas = async () => {
    setPending("ideas");
    setMessage("");
    setMessageIsError(false);
    setIdeas([]);
    try {
      const proposed = await suggestIdeas(current.clientAmount, await loadMarketReferences(),evidence);
      setIdeas(proposed);
      if (!proposed.length) {
        setMessage("La IA no devolvió ideas para esta actividad. Intenta detallar un poco más el objetivo.");
        setMessageIsError(true);
      }
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "No se pudieron sugerir ideas.");
      setMessageIsError(true);
    } finally {
      setPending(null);
    }
  };

  return (
    <section id="presupuesto-cotizacion" tabIndex={-1} className="quote-budget" aria-label="Matriz de presupuesto">
      <header className="quote-budget-header">
        <div>
          <h2>Matriz de presupuesto</h2>
          <p>Puedes redactar primero y confirmar los costos antes de enviar.</p>
        </div>
        {current.reviewed && valid && <span className="quote-budget-reviewed">Presupuesto revisado</span>}
      </header>
      <fieldset disabled={readOnly}>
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
        {!readOnly&&topic&&<ExecutionHistory technical={technical} topic={topic} participants={participants} minutes={Math.round(durationHours*60)} code={code}
          channel={channel} operating={financial.subtotalOperativo} apply={value=>learn({group,value})} useIdea={title=>{
            const next=[brief.trim(),"Inspirarse en «"+title+"» y adaptar el reto al grupo y los recursos disponibles."].filter(Boolean).join("\n");
            if(next.length>FIELD_LIMITS.instructions){setMessageIsError(true);setMessage("Acorta las indicaciones antes de añadir otra referencia.");return;}
            setOptions([]);setIdeas([]);onBriefChange(next);setMessageIsError(false);setMessage("Referencia añadida a tus indicaciones.");
          }}/>}
        <small>La IA de presupuesto usa cantidades, costos y referencias disponibles. Evita nombres y datos de contacto en las indicaciones.</small>
        {!readOnly&&<LinePrices company={company} agreement={provider} technical={technical} disabled={!!pending} canAdd={current.rows.length<100}
          onDefault={setPreferred} currentRate={standardRate} onRate={applyRate} onAdd={addPrice}/>}
        <div className="quote-budget-personnel">
          <div>
            <h3>Facilitadores y personal</h3>
            <label>Tarifa estándar por hora (COP)
              <input ref={standardRateInput} className="input-clean" type="number" min="1" step="1" placeholder="Por definir"
                value={standardRate ?? ""} onChange={event => {
                  applyRate(budgetNumber(event.target.value) || null);
                }} />
            </label>
          </div>
          <div className="quote-budget-actions">
            <button type="button" className="action-btn-outline" disabled={current.rows.length >= 100}
              onClick={() => {
                const rate = standardRate;
                const staffRow = applyStaffEstimate({
                  ...newBudgetRow("personal"),
                  quantity: 1,
                  description: usePreferred?.label ?? "Facilitación",
                  level: usePreferred?.label.slice(0,100) ?? "",
                  category: "Facilitador",
                  staff: newBudgetStaff(),
                  estimate: true,
                }, durationHours, rate);
                const nextIndex = current.rows.length;
                update({personnelHourlyRate:rate,rows:[...current.rows,staffRow]});
                requestAnimationFrame(() => {
                  const tr = matrix.current?.tBodies[0]?.rows[nextIndex];
                  const target = tr?.querySelector<HTMLElement>('[data-budget-field="cantidad de personas"]') ?? tr?.querySelector<HTMLElement>("input");
                  target?.scrollIntoView({ block: "center", inline: "nearest" });
                  target?.focus({ preventScroll: true });
                });
              }}>
              Agregar facilitadores
            </button>
            {personnelRows.length > 0 && <p>
              {personnelRows.some(row => row.quantity === null) ? `${plannedPeople} personas con cantidad definida` : `${plannedPeople} personas previstas`}
              {" · "}{cop.format(financial.subtotalHonorarios)} en honorarios estimados
            </p>}
            {plannedPersonnelMinutes !== null && plannedPersonnelMinutes > 0 &&
              <p>Tiempo total del equipo {formatPersonnelDuration(plannedPersonnelMinutes)}</p>}
          </div>
        </div>
        <details className="travel-summary">
          <summary>Transporte y hospedaje · {travel.incomplete ? "Faltan importes" : cop.format(travel.transport + travel.lodging)}{channel==="ARL_SURA" ? " · ARL" : ""}</summary>
          <p>Transporte {cop.format(travel.transport)} · Hospedaje {cop.format(travel.lodging)}. Registra las noches y el valor por noche en la tabla.</p>
          <button type="button" className="action-btn-outline" disabled={current.rows.length>=100 || !!pending}
            onClick={()=>{ setOptions([]); addRow({...newBudgetRow("otro"),category:"Hospedaje",description:"Hospedaje por noche"}); }}>+ Hospedaje</button>
          {provider && <div className="grid-two-columns">{(["transport","lodging"] as const).map(key=>
            <label key={key}>Reembolso previsto de la ARL por {key==="transport"?"transporte":"hospedaje"} (COP)
              <input className="input-clean" type="number" min="0" step="1" placeholder="Sin informar" disabled={!!pending}
                value={travel.coverage?.[key] ?? ""} onChange={e=>{
                  setOptions([]);
                  const coverage={transport:null,lodging:null,...travel.coverage,provider,[key]:budgetNumber(e.target.value)};
                  update({coverage:coverage.transport===null && coverage.lodging===null ? undefined : coverage});
                }} />
            </label>)}</div>}
          {current.coverage && !travel.coverage && <p role="alert">Cambió el pagador. Se excluyó la cobertura anterior. <button type="button" onClick={()=>update({coverage:undefined})}>Quitar cobertura anterior</button></p>}
          {travel.excess && <p role="alert">La cobertura supera el gasto. Solo se proyecta recuperar hasta lo gastado por concepto.</p>}
          {travel.coverage && <p>Recuperación estimada {cop.format(travel.projectedRecovery)} · Costo directo después de recuperar {cop.format(financial.subtotalOperativo-travel.projectedRecovery)}. El precio al cliente se mantiene.</p>}
        </details>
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
          {!readOnly && !editingExperience && <button type="button" className="action-btn-outline" disabled={pending !== null}
            onClick={() => openExperienceEditor(!current.experience)}>
            {current.experience ? "Cambiar experiencia" : "Escribir experiencia propia"}
          </button>}
          {historyCount > 0 && <small>{historyCount === 1 ? "1 matriz anterior comparable" : `${historyCount} matrices anteriores comparables`}</small>}
          {chosenIdea && <span>Idea elegida <strong>{chosenIdea.title}</strong></span>}
        </div>
        {pending && <p role="status">
          {pending === "ideas"
            ? "Consultando ideas con Gemini… esto puede tardar unos segundos."
            : pending === "options"
              ? "Preparando alternativas de presupuesto con Gemini… esto puede tardar unos segundos."
              : "Estimando recursos con Gemini…"}
        </p>}
        {!pending && message && <p role={messageIsError ? "alert" : "status"} className={messageIsError ? "quote-budget-error" : undefined}>{message}</p>}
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
        {ideas.length > 0 && <div className="quote-budget-ideas-block">
          <div className="quote-budget-actions">
            <strong>Ideas sugeridas ({ideas.length})</strong>
            <button type="button" className="action-btn-outline" onClick={() => setIdeas([])}>Ocultar ideas</button>
          </div>
          <ul className="quote-budget-ideas">
          {ideas.map((idea, index) => {
            const activeIdea = chosenIdea?.title === idea.title && chosenIdea?.description === idea.description;
            return <li key={index} className={activeIdea ? "is-selected" : undefined}>
              <div className="quote-budget-option-head">
                <strong>{idea.title}</strong>
                {activeIdea && <span className="quote-budget-badge">Elegida como base</span>}
              </div>
              <p>{idea.description}</p>
              <button type="button" className="action-btn-outline" disabled={activeIdea}
                onClick={() => {
                  try {
                    const prevBase = chosenIdea ? [chosenIdea.title, chosenIdea.description].join(". ") : "";
                    const nextBase = [idea.title, idea.description].join(". ");
                    if (prevBase && brief.includes(prevBase)) {
                      const replaced = brief.replace(prevBase, nextBase);
                      if (replaced.length > FIELD_LIMITS.instructions) throw new Error("Acorta las instrucciones actuales para añadir la idea.");
                      onBriefChange(replaced);
                    } else {
                      chooseIdea(idea);
                    }
                    if (current.experience) update({ experience: undefined });
                    setChosenIdea(idea);
                    setEditingExperience(false);
                    setMessageIsError(false);
                    setMessage(current.experience
                      ? "Idea aplicada como base y se retiró la experiencia anterior. Ahora puedes proponer presupuestos o escribir los pasos."
                      : "Idea aplicada como base en las instrucciones.");
                  } catch (error) {
                    setMessageIsError(true);
                    setMessage(error instanceof Error ? error.message : "La idea quedó pendiente de aplicar.");
                  }
                }}>{activeIdea ? "Idea seleccionada" : chosenIdea || current.experience ? "Cambiar a esta idea" : "Usar como base"}</button>
            </li>;
          })}
          </ul>
        </div>}
        {editingExperience && !readOnly && <div className="quote-budget-experience-editor" role="region" aria-label="Definir o cambiar experiencia">
          <div className="quote-budget-actions">
            <strong>{current.experience ? "Cambiar experiencia elegida" : "Escribir experiencia propia"}</strong>
            {current.experience && <button type="button" className="action-btn-outline" onClick={() => openExperienceEditor(true)}>Empezar en blanco</button>}
          </div>
          <label>
            Nombre de la experiencia
            <input className="input-clean" type="text" value={expTitle}
              placeholder="Ej. Circuito práctico de prevención de riesgos"
              onChange={event => { setExpTitle(event.target.value); setExpError(""); }} />
          </label>
          <label>
            Descripción
            <textarea className="input-clean" rows={3} value={expDescription}
              placeholder="Explica de qué trata la experiencia y cómo participa el grupo."
              onChange={event => { setExpDescription(event.target.value); setExpError(""); }} />
          </label>
          <label>
            Pasos de desarrollo (uno por línea)
            <textarea className="input-clean" rows={4} value={expSteps}
              placeholder={"1. Apertura y organización de equipos (10 min).\n2. Desarrollo del reto principal (40 min).\n3. Cierre y compromisos de seguridad (10 min)."}
              onChange={event => { setExpSteps(event.target.value); setExpError(""); }} />
          </label>
          {expError && <p role="alert" className="quote-budget-error">{expError}</p>}
          <div className="quote-budget-actions">
            <button type="button" className="action-btn-primary" onClick={saveManualExperience}>Guardar experiencia</button>
            <button type="button" className="action-btn-outline" onClick={() => { setEditingExperience(false); setExpError(""); }}>Cancelar</button>
          </div>
        </div>}
        {current.experience && !editingExperience && <details className="quote-budget-experience" open>
          <summary>Experiencia elegida · {current.experience.title}</summary>
          <p>{current.experience.description}</p>
          <ol>{current.experience.steps.map((step, index) => <li key={index}>{step}</li>)}</ol>
          {!readOnly && <div className="quote-budget-actions">
            <button type="button" className="action-btn-outline"
              onClick={() => openExperienceEditor(true)}>Poner otra experiencia</button>
            <button type="button" className="action-btn-outline"
              onClick={() => openExperienceEditor(false)}>Editar esta experiencia</button>
            <button type="button" className="action-btn-outline"
              onClick={() => { update({ experience: undefined }); setChosenIdea(null); }}>Quitar idea de la matriz</button>
          </div>}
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
        {comparisons.length > 0 && <div className="quote-budget-options-block">
          <div className="quote-budget-actions">
            <strong>Alternativas propuestas por IA ({comparisons.length})</strong>
            <button type="button" className="action-btn-outline" onClick={() => setOptions([])}>Ocultar alternativas</button>
          </div>
          <div className="quote-budget-options">
          {comparisons.map(({ option, financial, incomplete, balance, knownOverage }, index) => {
            const isSelected = current.experience?.title === option.title && current.experience?.description === option.description;
            return <article key={index} className={isSelected ? "is-selected" : undefined}>
              <div className="quote-budget-option-head">
                <h3>{option.title}</h3>
                {isSelected && <span className="quote-budget-badge">Idea elegida</span>}
              </div>
              <p>{option.description}</p>
              <h4>Cómo se desarrolla</h4>
              <ol>{option.steps.map((step, number) => <li key={number}>{step}</li>)}</ol>
              <p><strong>Qué incluye y qué se puede ajustar</strong> {option.tradeoff}</p>
              <p><strong>Supuestos por verificar</strong> {option.assumptions}</p>
              <p>{incomplete ? "Precio parcial estimado" : "Precio estimado"} <strong>{cop.format(financial.totalPropuesta)}</strong></p>
              <dl className="quote-budget-costs" aria-label="Desglose del precio estimado">
                <div><dt>Personal</dt><dd>{option.rows.some(row => row.kind === "personal" && row.unitCost !== null && row.quantity !== null) ? cop.format(financial.subtotalHonorarios) : "Por estimar"}</dd></div>
                <div><dt>Insumos y otros gastos</dt><dd>{cop.format(financial.subtotalInsumos)}</dd></div>
                <div><dt>Transporte</dt><dd>{!transportRows.length ? "Sin partida" : transportRows.some(row => row.unitCost !== null && row.quantity !== null) ? cop.format(financial.costoTransporte) : "Por estimar"}</dd></div>
              </dl>
              {incomplete && knownOverage > 0 && <p>Las partidas estimadas ya superan el monto en {cop.format(knownOverage)}.</p>}
              {balance !== null && <p>{balance < 0 ? "Excede el presupuesto en" : balance === 0 ? "Cabe justo en el monto" : "Cabe en el monto. Saldo estimado"} {balance !== 0 && cop.format(Math.abs(balance))}</p>}
              <ul>{option.rows.map(row => <li key={row.id}>
                <strong>{kindLabels[row.kind]}</strong> · {row.description}
                {row.kind === "personal" && [row.level, row.shift, row.group].filter(Boolean).map(item => ` · ${item}`).join("")}
                {" · "}{row.quantity ?? "Cantidad pendiente"}
                {row.staff?.minutes && ` · ${formatPersonnelDuration(row.staff.minutes)} por persona`}
                {row.staff?.hourlyRate && ` · ${cop.format(row.staff.hourlyRate)}/h`}
                {" · "}{row.unitCost === null ? "Costo pendiente" : cop.format(row.unitCost) + (row.kind === "personal" ? " por persona" : " por unidad")}
              </li>)}</ul>
              {option.rows.length > 100 && <p>Reduce las partidas de transporte para cargar esta opción en la matriz.</p>}
              {current.rows.length>0&&<button type="button" className="action-btn-outline" disabled={pending!==null}
                onClick={()=>{
                  update({experience:{title:option.title,description:option.description,steps:option.steps}});
                  setChosenIdea(null);setEditingExperience(false);setMessageIsError(false);
                  setMessage("Idea aplicada. Conservaste todas las partidas. Revisa si cubren la actividad.");
                }}>Usar solo la idea y conservar mis partidas</button>}
              <button type="button" className="action-btn-outline" disabled={pending !== null || option.rows.length > 100} onClick={() => {
                const replaced=current.rows.filter(r=>r.kind!=="transporte"&&!isLodging(r)).length;
                if(replaced&&!window.confirm("Se reemplazarán "+replaced+" partidas de la matriz. Se conservan transporte y hospedaje. ¿Continuar?"))return;
                update({ rows: option.rows, experience: { title: option.title, description: option.description, steps: option.steps } });
                setChosenIdea(null);
                setEditingExperience(false);
                setSuggestions([]);
                setMessageIsError(false);
                setMessage("Opción cargada. Puedes elegir otra alternativa arriba o confirmar los costos estimados.");
              }}>{current.rows.length ? "Reemplazar matriz con esta opción" : "Cargar esta opción"}</button>
            </article>;
          })}
          </div>
        </div>}
        <div className="quote-budget-resource-heading">
          <div><h3>Recursos</h3><small>Escribe una descripción o categoría nueva para reutilizarla en otras cotizaciones.</small></div>
          <div className="quote-budget-actions">
            <button type="button" className="action-btn-outline" disabled={current.rows.length >= 100}
              onClick={() => addRow(newBudgetRow())}>Agregar recurso</button>
            <a className="action-btn-outline" href="#ubicacion-cotizacion">Ir a ubicación y transporte</a>
            <button type="button" className="action-btn-outline" disabled={pending !== null || current.rows.length >= 100}
              onClick={() => void requestSuggestions()}>{pending === "resources" ? "Consultando IA…" : "Estimar recursos con IA"}</button>
          </div>
        </div>
        {current.rows.length === 0 && <p className="quote-budget-empty">Agrega un recurso o carga una propuesta de la IA para empezar.</p>}
        {current.rows.length > 0 && <div className="quote-budget-scroll" role="region" aria-label="Editar partidas del presupuesto" tabIndex={0}>
          <table ref={matrix} className="quote-budget-table">
            <thead><tr>{["Tipo", "Descripción", "Categoría", "Cantidad", "Costo unitario (COP)", "Grupo", "Nivel", "Turno", "Subtotal", "Acciones"].map(header =>
              <th key={header} scope="col">{header}</th>)}</tr></thead>
            <tbody>{current.rows.map((row, index) => {
              const label = (field: string) => field + ", partida " + (index + 1);
              const staff = row.kind === "personal" ? row.staff : undefined;
              return <tr key={row.id}>
                <td><select data-budget-field="tipo" aria-label={label("Tipo")} className="input-clean" value={row.kind}
                  onChange={event => updateRow(row.id, { kind: event.target.value as BudgetRow["kind"] })}>
                  {budgetKinds.map(kind => <option key={kind} value={kind}>{kindLabels[kind]}</option>)}
                </select></td>
                <td><SavedInput catalog="resource" data-budget-field="descripción" aria-label={label("Descripción")} className="input-clean" maxLength={180} value={row.description}
                  onChange={event => updateRow(row.id, { description: event.target.value })} /></td>
                <td><SavedInput catalog="budget-category" aria-label={label("Categoría")} className="input-clean" options={categories} maxLength={100} value={row.category}
                  onChange={event => updateRow(row.id, { category: event.target.value })} /></td>
                <td><input data-budget-field={row.kind === "personal" ? "cantidad de personas" : "cantidad"} aria-label={label(row.kind === "personal" ? "Cantidad de personas" : "Cantidad")} className="input-clean" type="number" min="1" step="1" value={row.quantity ?? ""}
                  onChange={event => updateRow(row.id, { quantity: budgetNumber(event.target.value, true) })} /></td>
                <td>{staff ? <div className="quote-budget-personnel-fields">
                  <label><input type="checkbox" checked={staff.useQuoteDuration} aria-label={label("Usar duración de la cotización")}
                    onChange={event => updateRow(row.id, { staff: { ...staff, useQuoteDuration: event.target.checked } })} /> Usar duración de la cotización</label>
                  {staff.useQuoteDuration ? <small>{staff.minutes === null ? "Duración pendiente" : formatPersonnelDuration(staff.minutes) + " por persona"}</small>
                    : <label>Minutos por persona<input className="input-clean" type="number" min="1" max={maxPersonnelMinutes} step="1"
                      data-budget-field="minutos por persona" aria-label={label("Minutos por persona")} value={staff.minutes ?? ""}
                      onChange={event => {
                        const minutes = budgetNumber(event.target.value, true);
                        updateRow(row.id, { staff: { ...staff, minutes: minutes !== null && minutes <= maxPersonnelMinutes ? minutes : null } });
                      }} /></label>}
                  <label><input type="checkbox" checked={staff.useStandardRate} aria-label={label("Usar tarifa estándar")}
                    onChange={event => updateRow(row.id, { staff: { ...staff, useStandardRate: event.target.checked } })} /> Usar tarifa estándar</label>
                  {staff.useStandardRate ? <small>{staff.hourlyRate ? cop.format(staff.hourlyRate) + "/h" : "Tarifa pendiente"}</small>
                    : <label>Tarifa por hora (COP)<input className="input-clean" type="number" min="1" step="1"
                      data-budget-field="tarifa por hora" aria-label={label("Tarifa por hora")} value={staff.hourlyRate ?? ""}
                      onChange={event => updateRow(row.id, { staff: { ...staff, hourlyRate: budgetNumber(event.target.value) || null } })} /></label>}
                  <output aria-label={label("Costo por persona")}>{row.unitCost === null ? "Costo por persona pendiente" : cop.format(row.unitCost) + " por persona"}</output>
                </div> : <>
                  <input data-budget-field="costo unitario" aria-label={label("Costo unitario")} className="input-clean" type="number" min="0" step="1" value={row.unitCost ?? ""}
                    onChange={event => updateRow(row.id, { unitCost: budgetNumber(event.target.value) })} />
                  {row.kind === "personal" && <button type="button" className="action-btn-outline"
                    onClick={() => updateRow(row.id, { staff: newBudgetStaff(), estimate: true })}>Desglosar por hora</button>}
                </>}</td>
                <td><SavedInput catalog="group" aria-label={label("Grupo")} className="input-clean" maxLength={100} value={row.group}
                  onChange={event => updateRow(row.id, { group: event.target.value })} /></td>
                {row.kind === "personal" ? <>
                  <td><SavedInput catalog="level" data-budget-field="nivel" aria-label={label("Nivel")} className="input-clean" maxLength={100} value={row.level}
                    onChange={event => updateRow(row.id, { level: event.target.value })} /></td>
                  <td><SavedInput catalog="shift" aria-label={label("Turno")} className="input-clean" maxLength={100} value={row.shift}
                    onChange={event => updateRow(row.id, { shift: event.target.value })} /></td>
                </> : <><td>—</td><td>—</td></>}
                <td>{row.quantity !== null && row.unitCost !== null ? cop.format(row.quantity * row.unitCost) : "Pendiente"}</td>
                <td><div className="quote-budget-actions">
                  {row.transportProvisional && <small>Define el destino para revisar esta partida.</small>}
                  {row.estimate && <button type="button" className="action-btn-outline" disabled={reviewedRows[index].missing.length > 0}
                    aria-label={label("Confirmar costo estimado")} onClick={() => updateRow(row.id, { estimate: false })}>Confirmar costo</button>}
                  <button type="button" className="action-btn-outline" aria-label={label("Quitar")}
                    onClick={() => update({ rows: current.rows.filter(item => item.id !== row.id) })}>Quitar</button>
                </div></td>
              </tr>;
            })}</tbody>
          </table>
        </div>}
        {suggestions.length > 0 && <div className="quote-budget-ideas-block">
          <div className="quote-budget-actions">
            <strong>Recursos sugeridos por IA ({suggestions.length})</strong>
            <button type="button" className="action-btn-outline" disabled={current.rows.length >= 100}
              onClick={() => {
                const room = Math.max(0, 100 - current.rows.length);
                const toAdd = suggestions.slice(0, room).map(s => repriceStaffRow(s, durationHours, standardRate));
                if (toAdd.length) update({ rows: [...current.rows, ...toAdd] });
                setSuggestions(previous => previous.slice(toAdd.length));
              }}>Agregar todos</button>
            <button type="button" className="action-btn-outline" onClick={() => setSuggestions([])}>Ocultar sugerencias</button>
          </div>
          <ul>
          {suggestions.map(suggestion => {
            const row = repriceStaffRow(suggestion, durationHours, standardRate);
            return <li key={row.id}>
              {kindLabels[row.kind]} · {row.description} {row.unitCost === null ? "· Costo pendiente" : "· " + cop.format(row.unitCost) + " estimado por unidad"}
              {" "}<button type="button" className="action-btn-outline" disabled={current.rows.length >= 100}
                onClick={() => { addRow(row); setSuggestions(previous => previous.filter(item => item.id !== row.id)); }}>Agregar</button>
            </li>;
          })}
          </ul>
        </div>}
        {current.rows.length > 0 && <footer className="budget-review">
          {incompleteMatrix && <section aria-label="Recursos pendientes">
            <h3 role="status">{rowsPending === 1 ? "1 recurso por revisar" : rowsPending + " recursos por revisar"}</h3>
            <ul>{outstanding.map(({row,index,missing,priced}) => (
              <li key={row.id}>
                <div>
                  <strong>{index + 1}. {row.description.trim() || kindLabels[row.kind]}</strong>
                  <p>{reviewInstruction(missing)}
                    {!priced && " Aún no se suma al precio."}</p>
                </div>
                {priced && <b>{cop.format(row.quantity! * row.unitCost!)}</b>}
                {!readOnly && (missing.length
                  ? <button type="button" className="action-btn-outline" onClick={() => focusMissing(index, missing[0])}>
                      {row.transportProvisional ? "Ir al mapa" : "Completar"}
                    </button>
                  : <button type="button" className="action-btn-outline" onClick={() => updateRow(row.id,{estimate:false})}>Confirmar costo</button>)}
              </li>
            ))}</ul>
          </section>}
          <div className="quote-budget-summary">
            <dl>
              <div><dt>Costos de recursos</dt><dd>{cop.format(financial.subtotalOperativo)}</dd></div>
              <div><dt>Margen ({financial.margenPorcentaje} %)</dt><dd>+ {cop.format(financial.valorMargen)}</dd></div>
              {financial.ivaPorcentaje > 0 && <div><dt>IVA ({financial.ivaPorcentaje} %)</dt><dd>+ {cop.format(financial.valorIva)}</dd></div>}
              <div className="budget-price"><dt>{priceLabel}</dt><dd>{cop.format(financial.totalPropuesta)}</dd></div>
              {remaining !== null && !incompleteMatrix && valid && <div data-over={remaining < 0 ? "true" : undefined}>
                <dt>{remaining < 0 ? "Saldo faltante" : "Saldo disponible"}</dt><dd>{cop.format(Math.abs(remaining))}</dd>
              </div>}
            </dl>
            {valid && !current.reviewed && !readOnly && <button type="button" className="action-btn-primary"
              onClick={() => onChange({ ...current, reviewed: true })}>Confirmar presupuesto</button>}
          </div>
          {!incompleteMatrix && !valid && <p role="status">Revisa los importes. El total debe ser positivo y estar dentro del límite permitido.</p>}
          <details>
            <summary>Ver desglose de costos</summary>
            <ul>{reviewedRows.map(({row,index,priced}) => (
              <li key={row.id}>
                <span>{index + 1}. {row.description || kindLabels[row.kind]}</span>
                {priced && <span>{row.quantity} × {row.kind === "personal" && row.staff?.minutes && row.staff.hourlyRate
                  ? formatPersonnelDuration(row.staff.minutes) + " × " + cop.format(row.staff.hourlyRate) + "/h"
                  : cop.format(row.unitCost!)}</span>}
                <b>{priced ? cop.format(row.quantity! * row.unitCost!) : "Sin calcular"}</b>
              </li>
            ))}</ul>
          </details>
        </footer>}
      </fieldset>
    </section>
  );
}
