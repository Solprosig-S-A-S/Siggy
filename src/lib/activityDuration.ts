import { FIELD_LIMITS } from "../../supabase/functions/_shared/inputConstraints.ts";

function withinQuoteLimits(minutes: number) {
  return minutes >= FIELD_LIMITS.minHours * 60 && minutes <= FIELD_LIMITS.maxHours * 60;
}

// Interpret only an explicit duration. A clock time by itself is not a duration.
export function durationFromText(text: string): number | null {
  const lower = text.toLowerCase().replace(/\s+/g, " ");
  const hour = lower.match(/(?<![\d.,:\-])\b(\d+(?:[.,]\d+)?)\s*(?:horas?|hrs?|h)(?=\b|\d)(?:\s*(?:y\s*)?(?:(\d+)\s*(?:minutos?|mins?|m)\b|(media|cuarto)\b))?/);
  const minute = lower.match(/(?<![\d.,:\-])\b(\d+)\s*(?:minutos?|mins?|m)\b/);
  let minutes: number;
  if (hour) {
    const extra = hour[3] === "media" ? 30 : hour[3] === "cuarto" ? 15 : Number(hour[2] ?? 0);
    minutes = Math.round(Number(hour[1].replace(",", ".")) * 60) + extra;
  } else if (minute) minutes = Number(minute[1]);
  else if (/\bmedia hora\b/.test(lower)) minutes = 30;
  else if (/\buna hora y media\b/.test(lower)) minutes = 90;
  else if (/\b(media jornada|medio turno)\b/.test(lower)) minutes = 240;
  else if (/\b(jornada completa|turno completo|todo el día)\b/.test(lower)) minutes = 480;
  else return null;
  return withinQuoteLimits(minutes) ? minutes / 60 : null;
}

export function adjustQuoteHours(hours: number, deltaMinutes: -30 | 30) {
  const next = Math.round(hours * 60) + deltaMinutes;
  return Math.max(FIELD_LIMITS.minHours * 60, Math.min(FIELD_LIMITS.maxHours * 60, next)) / 60;
}

export function experienceMinutes(item: { duracion_sugerida_min?: number | null; duracion_minutos?: number | null }) {
  const minutes = item.duracion_sugerida_min ?? item.duracion_minutos;
  return minutes != null && Number.isSafeInteger(minutes) && minutes > 0 ? minutes : null;
}
