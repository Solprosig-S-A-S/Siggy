const centsFormat = new Intl.NumberFormat("en-US", { useGrouping: false, maximumFractionDigits: 2 });

export function roundServiceAmount(amount: number) {
  return Number(centsFormat.format(amount));
}

// In cents, base * percentage / 100 is simply base * percentage. Multiply
// decimal digits before rounding, matching PostgreSQL round(numeric, 2).
function decimalParts(value: number) {
  const [mantissa, exponent = "0"] = Math.abs(value).toString().split("e");
  const [whole, fraction = ""] = mantissa.split(".");
  return { digits: BigInt(whole + fraction), scale: fraction.length - Number(exponent) };
}

export function servicePercentage(base: number, percentage: number) {
  if (!Number.isFinite(base) || !Number.isFinite(percentage)) return NaN;
  const a = decimalParts(base);
  const b = decimalParts(percentage);
  const scale = a.scale + b.scale;
  const product = a.digits * b.digits;
  const divisor = 10n ** BigInt(Math.max(0, scale));
  const cents = scale < 0 ? product * 10n ** BigInt(-scale) : (product + divisor / 2n) / divisor;
  const negative = (base < 0) !== (percentage < 0);
  return Number(String(cents) + "e-2") * (negative ? -1 : 1);
}
