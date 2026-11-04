BEGIN;

-- 1. Allow internal roles (Línea A and Línea B) to read facilitator PILA compliance status
--    when building quotes or scheduling in the calendar, while facilitators only read their own rows.
DROP POLICY IF EXISTS "pila_read_authorized" ON public.validaciones_seguridad_social;
CREATE POLICY "pila_read_authorized" ON public.validaciones_seguridad_social
  FOR SELECT TO authenticated
  USING (
    public.current_app_role() IN ('gerencia_general', 'admin_operaciones', 'ludica_vivencial', 'tecnica_higiene')
    OR EXISTS (
      SELECT 1 FROM public.facilitadores f
      WHERE f.id = validaciones_seguridad_social.facilitador_id
        AND f.user_id = auth.uid()
        AND f.activo
    )
  );

-- 2. Enforce PILA compliance on quotations using Colombia time (America/Bogota),
--    without hardcoded demo period bypasses, and only when dispatching or closing audit
--    (drafts and scheduling requests can be saved before Operations approves PILA).
CREATE OR REPLACE FUNCTION public.fn_enforce_pila_compliance()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_periodo_actual VARCHAR(7);
  v_pila_valida BOOLEAN;
  v_nombre_facilitador VARCHAR(150);
BEGIN
  IF NEW.estado IN ('DESPACHADO', 'EJECUTADO_AUDITADO') AND NEW.facilitador_asignado_id IS NOT NULL THEN
    v_periodo_actual := to_char(now() AT TIME ZONE 'America/Bogota', 'YYYY-MM');

    SELECT f.nombre_completo,
           EXISTS (
             SELECT 1
             FROM public.validaciones_seguridad_social v
             WHERE v.facilitador_id = NEW.facilitador_asignado_id
               AND v.periodo_mes_anio = v_periodo_actual
               AND v.verificado_por_operaciones = TRUE
               AND v.bloqueado_para_servicio = FALSE
           )
    INTO v_nombre_facilitador, v_pila_valida
    FROM public.facilitadores f
    WHERE f.id = NEW.facilitador_asignado_id;

    IF NOT COALESCE(v_pila_valida, FALSE) THEN
      RAISE EXCEPTION 'BLOQUEO DE CUMPLIMIENTO LEGAL (Módulo Operaciones y Auditoría): El facilitador "%" no posee Planilla PILA verificada y activa para el periodo %. Queda prohibido despachar o auditar sin PILA vigente.',
        COALESCE(v_nombre_facilitador, NEW.facilitador_asignado_id::TEXT), v_periodo_actual
        USING ERRCODE = 'P0002';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_enforce_pila_compliance ON public.cotizaciones;
CREATE TRIGGER trg_enforce_pila_compliance
BEFORE INSERT OR UPDATE OF facilitador_asignado_id, estado ON public.cotizaciones
FOR EACH ROW
EXECUTE FUNCTION public.fn_enforce_pila_compliance();

-- 3. Restrict reading of AI governance diffs (`ai_training_diffs`) exclusively to Dirección General (`gerencia_general`),
--    while allowing all internal proposal editors (including `admin_operaciones`) to record training diffs within their line.
DROP POLICY IF EXISTS "training_diffs_read_Direcci_n_General" ON public.ai_training_diffs;
CREATE POLICY "training_diffs_read_Direcci_n_General" ON public.ai_training_diffs
  FOR SELECT TO authenticated
  USING (public.is_gerencia());

DROP POLICY IF EXISTS "training_diffs_insert_leaders" ON public.ai_training_diffs;
CREATE POLICY "training_diffs_insert_leaders" ON public.ai_training_diffs
  FOR INSERT TO authenticated
  WITH CHECK (
    public.current_app_role() IN ('gerencia_general', 'admin_operaciones', 'ludica_vivencial', 'tecnica_higiene')
  );

-- 4. Ensure fn_enforce_commercial_firewall coalesces all NOT NULL financial columns
--    so methodological drafts (e.g. from ludica_vivencial) or partial payloads never fail NOT NULL constraints.
CREATE OR REPLACE FUNCTION public.fn_enforce_commercial_firewall()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
    v_texto_tecnico TEXT;
    v_patron_monetario TEXT := '(\$|\mCOP\M|\mUSD\M|\mpesos\M|\mtarifa\M|\mvalor\s+total\M|\mfactura\M|\mcosto\s+unitario\M|\miva\M|\mhonorarios\M|\d{1,3}(\.\d{3}){2,})';
BEGIN
    NEW.propuesta_tecnica_payload := COALESCE(NEW.propuesta_tecnica_payload, '{}'::jsonb);
    NEW.propuesta_economica_payload := COALESCE(NEW.propuesta_economica_payload, '{}'::jsonb);
    NEW.subtotal_honorarios := COALESCE(NEW.subtotal_honorarios, 0.00);
    NEW.subtotal_insumos := COALESCE(NEW.subtotal_insumos, 0.00);
    NEW.costo_transporte := COALESCE(NEW.costo_transporte, 0.00);
    NEW.margen_comercial_porcentaje := COALESCE(
      NEW.margen_comercial_porcentaje,
      CASE WHEN NEW.canal = 'ARL_SURA' THEN 18.00 ELSE 28.00 END
    );

    v_texto_tecnico := COALESCE(NEW.propuesta_tecnica_payload::TEXT, '');
    v_texto_tecnico := regexp_replace(v_texto_tecnico, '\d{1,3}\.\d{3}\.\d{3}-[0-9kK]', 'NIT_EMPRESARIAL_VALIDO', 'g');
    v_texto_tecnico := replace(v_texto_tecnico, 'FIREWALL ACTIVO - DOCUMENTO SIN PRECIOS', 'FIREWALL_SAFE_SEAL');

    IF NEW.canal = 'ARL_SURA' THEN
        NEW.iva_porcentaje := 0.00;
        NEW.valor_iva := 0.00;

        IF v_texto_tecnico ~* v_patron_monetario THEN
            RAISE EXCEPTION 'BRECHA DE FIREWALL COMERCIAL DETECTADA [ARL_SURA]: El payload técnico para la Empresa Usuaria contiene símbolos monetarios, cifras de dinero o términos financieros prohibidos por ARL SURA. Operación abortada.'
                USING ERRCODE = 'P0001';
        END IF;

        NEW.firewall_precios_verificado := TRUE;
        NEW.hash_integridad_firewall := encode(digest(v_texto_tecnico || '::SURA_SAFE_ZERO_PRICE', 'sha256'), 'hex');
    ELSIF NEW.canal = 'PARTICULAR' THEN
        NEW.iva_porcentaje := 19.00;
        NEW.firewall_precios_verificado := TRUE;
        NEW.hash_integridad_firewall := encode(digest(v_texto_tecnico || '::PARTICULAR_IVA_19', 'sha256'), 'hex');
    END IF;

    NEW.subtotal_operativo := ROUND(NEW.subtotal_honorarios + NEW.subtotal_insumos + NEW.costo_transporte, 2);
    NEW.valor_margen_comercial := ROUND(NEW.subtotal_operativo * (NEW.margen_comercial_porcentaje / 100.0), 2);
    NEW.base_gravable := ROUND(NEW.subtotal_operativo + NEW.valor_margen_comercial, 2);
    NEW.valor_iva := ROUND(NEW.base_gravable * (NEW.iva_porcentaje / 100.0), 2);
    NEW.total_propuesta := ROUND(NEW.base_gravable + NEW.valor_iva, 2);
    NEW.actualizado_en := timezone('utc'::text, now());

    RETURN NEW;
END;
$$;

COMMIT;

