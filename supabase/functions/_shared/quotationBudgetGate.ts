export function hasConfirmedQuotationBudget(quote: {
  requires_financial_review?: boolean;
  propuesta_tecnica_payload?: { flujo_presupuesto?: boolean };
  propuesta_economica_payload?: { matriz_presupuesto?: { reviewed?: boolean }; matriz_generada?: string };
}): boolean {
  const economic = quote.propuesta_economica_payload;
  return quote.propuesta_tecnica_payload?.flujo_presupuesto === true &&
    quote.requires_financial_review === false && economic?.matriz_presupuesto?.reviewed === true &&
    typeof economic?.matriz_generada === "string" && economic.matriz_generada.length > 0;
}
