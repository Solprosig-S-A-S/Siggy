import React, { useEffect, useRef, useState } from "react";
import { emailError, FIELD_LIMITS } from "../../supabase/functions/_shared/inputConstraints.ts";

interface Props { id: string; label: string; value: string; onChange: (value: string) => void; placeholder?: string }
export function EmailField({ id, label, value, onChange, placeholder }: Props) {
  const [touched, setTouched] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const error = emailError(value);
  useEffect(() => { input.current?.setCustomValidity(error || ""); }, [error]);
  return <div className="email-field"><label htmlFor={id} className="field-label">{label}</label><input ref={input} id={id} name={id} type="email" inputMode="email" autoComplete="email" spellCheck={false} autoCapitalize="none" maxLength={FIELD_LIMITS.email} className="input-clean" value={value} placeholder={placeholder || "nombre@empresa.com"} aria-invalid={touched && !!error} aria-describedby={`${id}-hint`} onChange={event => onChange(event.target.value)} onBlur={() => { setTouched(true); onChange(value.trim()); }} /><small id={`${id}-hint`} className={touched && error ? "field-constraint-error" : "field-constraint-hint"} role={touched && error ? "alert" : undefined}>{touched && error ? error : `Formato: nombre@empresa.com · Máximo ${FIELD_LIMITS.email} caracteres. Se solicita al enviar.`}</small></div>;
}
