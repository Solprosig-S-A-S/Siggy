BEGIN;

CREATE FUNCTION public.validate_confirmed_quotation_personnel() RETURNS trigger
LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE
  matrix jsonb := NEW.propuesta_economica_payload->'matriz_presupuesto';
  item jsonb;
  staff jsonb;
  minutes numeric;
  hourly_rate numeric;
  unit_cost numeric;
  quote_hours numeric := NEW.duracion_horas;
  exact_hours numeric;
  personnel_amount numeric := 0;
  has_hourly_staff boolean := false;
BEGIN
  IF NEW.requires_financial_review IS NOT FALSE OR
     NEW.propuesta_tecnica_payload->'flujo_presupuesto' IS DISTINCT FROM 'true'::jsonb OR
     jsonb_typeof(matrix->'rows') IS DISTINCT FROM 'array' THEN RETURN NEW; END IF;

  IF jsonb_typeof(NEW.propuesta_tecnica_payload#>'{empresa_usuaria,duracion_total_horas}') = 'number' THEN
    exact_hours := (NEW.propuesta_tecnica_payload#>>'{empresa_usuaria,duracion_total_horas}')::numeric;
    IF exact_hours > 0 AND abs(exact_hours - quote_hours) <= 0.050000001 THEN quote_hours := exact_hours; END IF;
  END IF;

  FOR item IN SELECT value FROM jsonb_array_elements(matrix->'rows') LOOP
    IF item ? 'staff' THEN
      staff := item->'staff';
      IF item->>'kind' IS DISTINCT FROM 'personal' OR jsonb_typeof(staff) IS DISTINCT FROM 'object' OR
         jsonb_typeof(staff->'minutes') IS DISTINCT FROM 'number' OR
         jsonb_typeof(staff->'hourlyRate') IS DISTINCT FROM 'number' OR
         jsonb_typeof(staff->'useQuoteDuration') IS DISTINCT FROM 'boolean' OR
         jsonb_typeof(staff->'useStandardRate') IS DISTINCT FROM 'boolean' OR
         jsonb_typeof(item->'unitCost') IS DISTINCT FROM 'number' THEN
        RAISE EXCEPTION 'Completa las horas y la tarifa por persona.';
      END IF;
      minutes := (staff->>'minutes')::numeric;
      hourly_rate := (staff->>'hourlyRate')::numeric;
      unit_cost := round(minutes * hourly_rate / 60);
      IF minutes NOT BETWEEN 1 AND 2400 OR trunc(minutes) <> minutes OR
         hourly_rate NOT BETWEEN 1 AND 9999999999 OR trunc(hourly_rate) <> hourly_rate OR
         unit_cost NOT BETWEEN 1 AND 9999999999 OR unit_cost <> (item->>'unitCost')::numeric OR
         (staff->'useQuoteDuration' = 'true'::jsonb AND minutes IS DISTINCT FROM round(quote_hours * 60)) OR
         (staff->'useStandardRate' = 'true'::jsonb AND staff->'hourlyRate' IS DISTINCT FROM matrix->'personnelHourlyRate') THEN
        RAISE EXCEPTION 'El costo de personal no coincide con las horas y tarifa de la matriz.';
      END IF;
      has_hourly_staff := true;
    END IF;
  END LOOP;

  IF has_hourly_staff THEN
    FOR item IN SELECT value FROM jsonb_array_elements(matrix->'rows') WHERE value->>'kind' = 'personal' LOOP
      IF jsonb_typeof(item->'quantity') IS DISTINCT FROM 'number' OR
         jsonb_typeof(item->'unitCost') IS DISTINCT FROM 'number' OR
         item->>'quantity' !~ '^([1-9][0-9]{0,4}|100000)$' OR item->>'unitCost' !~ '^[0-9]{1,10}$' OR
         item->'estimate' IS DISTINCT FROM 'false'::jsonb THEN
        RAISE EXCEPTION 'Confirma la cantidad y el costo de todas las partidas de personal.';
      END IF;
      personnel_amount := personnel_amount + (item->>'quantity')::numeric * (item->>'unitCost')::numeric;
    END LOOP;
    IF NEW.subtotal_honorarios IS DISTINCT FROM personnel_amount THEN
      RAISE EXCEPTION 'El subtotal de honorarios no coincide con la cantidad de personas y sus costos.';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER validate_confirmed_quotation_personnel
BEFORE INSERT OR UPDATE OF propuesta_economica_payload, propuesta_tecnica_payload, duracion_horas,
  requires_financial_review, subtotal_honorarios
ON public.cotizaciones FOR EACH ROW EXECUTE FUNCTION public.validate_confirmed_quotation_personnel();

REVOKE ALL ON FUNCTION public.validate_confirmed_quotation_personnel() FROM PUBLIC, anon, authenticated;

COMMIT;
