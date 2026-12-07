BEGIN;

ALTER TABLE public.facilitadores
  ADD COLUMN IF NOT EXISTS tipo_documento text NOT NULL DEFAULT 'CC',
  ADD COLUMN IF NOT EXISTS rut_numero text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS regimen_tributario text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS banco_nombre text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS tipo_cuenta_bancaria text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS numero_cuenta_bancaria text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS titular_cuenta text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS eps_nombre text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS arl_nombre text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS afp_nombre text NOT NULL DEFAULT '';

DROP FUNCTION IF EXISTS public.set_technical_consultant(uuid, uuid, boolean, text, numeric, text);

CREATE OR REPLACE FUNCTION public.set_technical_consultant(
  p_id uuid,
  p_actor uuid,
  p_active boolean,
  p_level text,
  p_rate numeric,
  p_reason text,
  p_payment_profile jsonb DEFAULT NULL
) RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  previous public.facilitadores%ROWTYPE;
  actor_role text;
  next_doc_type text;
  next_doc_num text;
  next_rut text;
  next_tax_regime text;
  next_sst_license text;
  next_bank_name text;
  next_account_type text;
  next_account_number text;
  next_account_holder text;
  next_eps text;
  next_arl text;
  next_afp text;
BEGIN
  SELECT role INTO actor_role FROM public.app_user_access WHERE user_id = p_actor AND active;
  IF actor_role IS NULL OR actor_role NOT IN ('gerencia_general', 'admin_operaciones') THEN
    RAISE EXCEPTION 'Solo Dirección y Operaciones administran consultores.';
  END IF;

  IF length(trim(p_reason)) = 0 OR length(p_reason) > 10000 OR length(p_level) > 120 OR p_rate < 0 OR p_rate > 1000000000 THEN
    RAISE EXCEPTION 'Revisa nivel, tarifa y motivo.';
  END IF;

  SELECT * INTO previous
  FROM public.facilitadores
  WHERE id = p_id AND linea_operativa::text IN ('TECNICA_HIGIENE', 'MIXTA')
  FOR UPDATE;

  IF previous.id IS NULL THEN
    RAISE EXCEPTION 'La ficha técnica no existe.';
  END IF;

  next_doc_type := CASE
    WHEN p_payment_profile ? 'documentType' THEN left(trim(COALESCE(p_payment_profile->>'documentType', 'CC')), 20)
    ELSE previous.tipo_documento
  END;
  next_doc_num := CASE
    WHEN p_payment_profile ? 'documentNumber' AND length(trim(COALESCE(p_payment_profile->>'documentNumber', ''))) > 0
      THEN left(trim(p_payment_profile->>'documentNumber'), 40)
    ELSE previous.documento_identidad
  END;
  next_rut := CASE
    WHEN p_payment_profile ? 'rutNumber' THEN left(trim(COALESCE(p_payment_profile->>'rutNumber', '')), 40)
    ELSE previous.rut_numero
  END;
  next_tax_regime := CASE
    WHEN p_payment_profile ? 'taxRegime' THEN left(trim(COALESCE(p_payment_profile->>'taxRegime', '')), 60)
    ELSE previous.regimen_tributario
  END;
  next_sst_license := CASE
    WHEN p_payment_profile ? 'sstLicense' THEN left(trim(COALESCE(p_payment_profile->>'sstLicense', '')), 80)
    ELSE COALESCE(previous.licencia_sst_numero, '')
  END;
  next_bank_name := CASE
    WHEN p_payment_profile ? 'bankName' THEN left(trim(COALESCE(p_payment_profile->>'bankName', '')), 80)
    ELSE previous.banco_nombre
  END;
  next_account_type := CASE
    WHEN p_payment_profile ? 'accountType' THEN left(trim(COALESCE(p_payment_profile->>'accountType', '')), 40)
    ELSE previous.tipo_cuenta_bancaria
  END;
  next_account_number := CASE
    WHEN p_payment_profile ? 'accountNumber' THEN left(trim(COALESCE(p_payment_profile->>'accountNumber', '')), 50)
    ELSE previous.numero_cuenta_bancaria
  END;
  next_account_holder := CASE
    WHEN p_payment_profile ? 'accountHolder' THEN left(trim(COALESCE(p_payment_profile->>'accountHolder', '')), 140)
    ELSE previous.titular_cuenta
  END;
  next_eps := CASE
    WHEN p_payment_profile ? 'eps' THEN left(trim(COALESCE(p_payment_profile->>'eps', '')), 80)
    ELSE previous.eps_nombre
  END;
  next_arl := CASE
    WHEN p_payment_profile ? 'arl' THEN left(trim(COALESCE(p_payment_profile->>'arl', '')), 80)
    ELSE previous.arl_nombre
  END;
  next_afp := CASE
    WHEN p_payment_profile ? 'afp' THEN left(trim(COALESCE(p_payment_profile->>'afp', '')), 80)
    ELSE previous.afp_nombre
  END;

  UPDATE public.facilitadores
  SET
    activo = p_active,
    technical_level = p_level,
    tarifa_hora = COALESCE(p_rate, tarifa_hora),
    tipo_documento = next_doc_type,
    documento_identidad = next_doc_num,
    rut_numero = next_rut,
    regimen_tributario = next_tax_regime,
    licencia_sst_numero = next_sst_license,
    banco_nombre = next_bank_name,
    tipo_cuenta_bancaria = next_account_type,
    numero_cuenta_bancaria = next_account_number,
    titular_cuenta = next_account_holder,
    eps_nombre = next_eps,
    arl_nombre = next_arl,
    afp_nombre = next_afp
  WHERE id = p_id;

  INSERT INTO public.technical_directory_audit(actor_id, subject_id, kind, before_value, after_value, reason)
  VALUES (
    p_actor,
    p_id,
    'consultant',
    jsonb_build_object(
      'active', previous.activo,
      'level', previous.technical_level,
      'rate', previous.tarifa_hora,
      'bankName', previous.banco_nombre,
      'accountType', previous.tipo_cuenta_bancaria,
      'rutNumber', previous.rut_numero,
      'taxRegime', previous.regimen_tributario
    ),
    jsonb_build_object(
      'active', p_active,
      'level', p_level,
      'rate', COALESCE(p_rate, previous.tarifa_hora),
      'bankName', next_bank_name,
      'accountType', next_account_type,
      'rutNumber', next_rut,
      'taxRegime', next_tax_regime
    ),
    p_reason
  );
END;
$$;

REVOKE ALL ON FUNCTION public.set_technical_consultant(uuid, uuid, boolean, text, numeric, text, jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.set_technical_consultant(uuid, uuid, boolean, text, numeric, text, jsonb) TO service_role;

COMMIT;
