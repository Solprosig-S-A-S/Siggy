// ========================================================================================
// SUPABASE EDGE FUNCTIONS - COMMERCIAL FIREWALL & ZERO-PRICE COMPILER GUARD
// ========================================================================================
// REGLA DE SEGURIDAD ABSOLUTA: ARL SURA prohíbe taxativamente que la empresa usuaria
// conozca los montos o tarifas. Cualquier mención de dinero, signos monetarios o
// términos financieros en `propuesta_tecnica_payload` lanza FirewallBreachError.
// ========================================================================================

import { PropuestaTecnicaPayload } from "./schemas.ts";

export class FirewallBreachError extends Error {
  public readonly violations: Array<{ path: string; matchedFragment: string; rule: string }>;

  constructor(
    message: string,
    violations: Array<{ path: string; matchedFragment: string; rule: string }>,
  ) {
    super(message);
    this.name = "FirewallBreachError";
    this.violations = violations;
  }
}

interface ProhibitionRule {
  id: string;
  description: string;
  regex: RegExp;
}

const MONETARY_PROHIBITION_RULES: ProhibitionRule[] = [
  {
    id: "CURRENCY_SYMBOL",
    description: "Símbolos monetarios ($, €, £, ¥)",
    regex: /[\$€£¥]/g,
  },
  {
    id: "ISO_CURRENCY_CODE",
    description: "Códigos de divisa (COP, USD, EUR, PESOS, DÓLARES)",
    regex: /\b(COP|USD|EUR|PESOS|DOLARES|DÓLARES|M\/CTE|MCTE)\b/gi,
  },
  {
    id: "FINANCIAL_TERMS",
    description: "Términos financieros o de facturación prohibidos en documento pedagógico",
    regex:
      /\b(TARIFAS?|PRECIOS?|COSTOS?(?:\s+UNITARIOS?)?|VALOR\s+TOTAL|SUBTOTAL(?:ES)?|FACTURAS?|COTIZACI[ÓO]N\s+ECON[ÓO]MICA|HONORARIOS|IVA|IMPUESTOS?|MARGEN\s+COMERCIAL|DESCUENTOS?|VI[ÁA]TICOS(?:\s+PAGADOS)?)\b/gi,
  },
  {
    id: "FORMATTED_THOUSANDS_AMOUNT",
    description: "Cifras numéricas con formato de miles/millones monetarios (ej. 1.250.000 o 450,000)",
    regex: /\b\d{1,3}(?:[.,]\d{3})+(?:[.,]\d{2})?\b/g,
  },
];

function walkObjectStrings(
  node: unknown,
  currentPath = "root",
  out: Array<{ path: string; value: string }> = [],
): Array<{ path: string; value: string }> {
  if (typeof node === "string") {
    out.push({ path: currentPath, value: node });
  } else if (Array.isArray(node)) {
    node.forEach((item, index) =>
      walkObjectStrings(item, `${currentPath}[${index}]`, out)
    );
  } else if (node !== null && typeof node === "object") {
    for (const [key, val] of Object.entries(node as Record<string, unknown>)) {
      walkObjectStrings(val, `${currentPath}.${key}`, out);
    }
  }
  return out;
}

/**
 * Escanea recursivamente cada nodo del payload técnico para garantizar CERO filtración de precios.
 * Lanza FirewallBreachError si detecta cualquier rastro financiero.
 */
export function assertZeroMonetaryLeakage(
  payload: PropuestaTecnicaPayload | Record<string, unknown>,
): { verified: true; inspectedNodes: number; integrityHashInput: string } {
  const stringNodes = walkObjectStrings(payload);
  const violations: Array<{ path: string; matchedFragment: string; rule: string }> = [];

  for (const node of stringNodes) {
    if (node.path.endsWith(".nit")) {
      continue;
    }

    // El sello oficial del firewall contiene la palabra "SIN PRECIOS" y los NITs empresariales (ej. 890.901.442-1) son explícitamente permitidos
    const normalizedForScan = node.value
      .replace(
        /FIREWALL ACTIVO - DOCUMENTO SIN PRECIOS/g,
        "FIREWALL_SAFE_SEAL",
      )
      .replace(/\b\d{1,3}\.\d{3}\.\d{3}-[\dkK]\b/g, "NIT_EMPRESARIAL_VALIDO");

    for (const rule of MONETARY_PROHIBITION_RULES) {
      rule.regex.lastIndex = 0;
      const match = rule.regex.exec(normalizedForScan);
      if (match) {
        violations.push({
          path: node.path,
          matchedFragment: match[0],
          rule: `${rule.id}: ${rule.description}`,
        });
      }
    }
  }

  if (violations.length > 0) {
    throw new FirewallBreachError(
      `[FIREWALL COMERCIAL CRÍTICO] Se bloqueó la compilación del documento para la Empresa Usuaria por detectar ${violations.length} filtración(es) financiera(s).`,
      violations,
    );
  }

  return {
    verified: true,
    inspectedNodes: stringNodes.length,
    integrityHashInput: JSON.stringify(payload),
  };
}

/**
 * Sanitiza preventivamente texto generado por el LLM antes de pasarlo por el compilador estricto.
 */
export function sanitizeAiPedagogicalText(rawText: string): string {
  return rawText
    .replace(/\$+\s*\d+(?:[.,]\d+)*/g, "[INCLUIDO EN CONVENIO]")
    .replace(/\b(COP|USD|pesos|tarifa|costo|precio|factura|IVA|honorarios)\b/gi, "alcance")
    .trim();
}

