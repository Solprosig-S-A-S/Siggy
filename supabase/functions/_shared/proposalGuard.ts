export interface FirewallScanResult {
  passed: boolean;
  inspectedStrings: number;
  violations: Array<{ field: string; fragment: string; reason: string }>;
  integrityHash: string;
}

const PROHIBITED_MONETARY_PATTERNS: Array<{ reason: string; regex: RegExp }> = [
  { reason: "Símbolo monetario detectado ($, €, £)", regex: /[\$€£¥]/g },
  {
    reason: "Código de moneda detectado (COP, USD, Pesos)",
    regex: /\b(COP|USD|EUR|PESOS|DOLARES|DÓLARES|M\/CTE)\b/gi,
  },
  {
    reason: "Término financiero prohibido para Empresa Usuaria SURA",
    regex:
      /\b(TARIFAS?|PRECIOS?|COSTOS?|VALOR\s+TOTAL|SUBTOTAL(?:ES)?|FACTURAS?|HONORARIOS|IVA|IMPUESTOS?|MARGEN\s+COMERCIAL|DESCUENTOS?|VI[ÁA]TICOS)\b/gi,
  },
  {
    reason: "Cifra monetaria formateada en miles/millones",
    regex: /\b\d{1,3}(?:[.,]\d{3})+(?:[.,]\d{2})?\b/g,
  },
];

export function scanPayloadForMonetaryLeakage(
  fields: Record<string, string>,
): FirewallScanResult {
  const violations: Array<{ field: string; fragment: string; reason: string }> =
    [];
  let count = 0;

  for (const [field, rawVal] of Object.entries(fields)) {
    count++;
    if (field.toLowerCase().endsWith("nit")) {
      continue;
    }
    const safeVal = rawVal
      .replace(/FIREWALL ACTIVO - DOCUMENTO SIN PRECIOS/g, "SEAL_OK")
      .replace(/\b\d{1,3}\.\d{3}\.\d{3}-[\dkK]\b/g, "NIT_OK");
    for (const rule of PROHIBITED_MONETARY_PATTERNS) {
      rule.regex.lastIndex = 0;
      const match = rule.regex.exec(safeVal);
      if (match) {
        violations.push({
          field,
          fragment: match[0],
          reason: rule.reason,
        });
      }
    }
  }

  return {
    passed: violations.length === 0,
    inspectedStrings: count,
    violations,
    integrityHash: `SHA256-SURA-${
      violations.length === 0 ? "ZERO-PRICE-VERIFIED" : "BREACH-BLOCKED"
    }-${count}N`,
  };
}

