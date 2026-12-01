BEGIN;
CREATE TABLE public.billing_acknowledgments (
  claim_id text NOT NULL REFERENCES public.cuentas_cobro_facilitadores(id) ON DELETE CASCADE,
  claim_version text NOT NULL,
  accepted_by uuid NOT NULL,
  accepted_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY(claim_id,claim_version)
);
ALTER TABLE public.billing_acknowledgments ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.billing_acknowledgments FROM PUBLIC,anon,authenticated;

CREATE FUNCTION public.billing_acknowledgment(p_claim text,p_accept boolean DEFAULT false,p_version text DEFAULT NULL) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE claim public.cuentas_cobro_facilitadores; version text; accepted public.billing_acknowledgments; owner boolean; coordinator boolean;
BEGIN
  IF auth.uid() IS NULL OR public.current_app_role() IS NULL THEN RAISE EXCEPTION 'Acceso denegado.'; END IF;
  SELECT * INTO claim FROM public.cuentas_cobro_facilitadores WHERE id=p_claim FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'La cuenta no está disponible.'; END IF;
  coordinator:=public.current_app_role() IN ('gerencia_general','admin_operaciones');
  owner:=public.current_app_role()='facilitador_externo' AND (claim.assigned_worker_id=auth.uid() OR
    (claim.assigned_worker_id IS NULL AND EXISTS(SELECT 1 FROM public.facilitadores f
      WHERE f.user_id=auth.uid() AND claim.facilitador_id IN (f.id::text,auth.uid()::text))));
  IF (coordinator OR owner) IS NOT TRUE THEN RAISE EXCEPTION 'Acceso denegado.'; END IF;
  IF p_accept AND (owner IS NOT TRUE OR claim.estado<>'APROBADA') THEN
    RAISE EXCEPTION 'Solo el titular puede confirmar una cuenta en estado aprobada.';
  END IF;
  IF claim.estado NOT IN ('APROBADA','PAGADA') THEN RETURN NULL; END IF;
  version := encode(sha256(convert_to(jsonb_build_array(claim.numero_consecutivo,claim.periodo_mes_anio,claim.total_horas,
    claim.total_honorarios,claim.total_viaticos,claim.total_liquidado,claim.detalles_actividades,claim.assigned_worker_id,claim.facilitador_id)::text,'UTF8')),'hex');
  IF p_accept THEN
    IF version IS DISTINCT FROM p_version THEN RAISE EXCEPTION 'La cuenta cambió. Vuelve a consultar sus valores antes de aceptarla.'; END IF;
    INSERT INTO public.billing_acknowledgments(claim_id,claim_version,accepted_by) VALUES(claim.id,version,auth.uid())
    ON CONFLICT(claim_id,claim_version) DO NOTHING;
  END IF;
  SELECT * INTO accepted FROM public.billing_acknowledgments WHERE claim_id=claim.id AND claim_version=version;
  RETURN jsonb_build_object('version',version,'acceptedAt',accepted.accepted_at,'mayAccept',owner IS TRUE AND claim.estado='APROBADA');
END;
$$;
REVOKE ALL ON FUNCTION public.billing_acknowledgment(text,boolean,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.billing_acknowledgment(text,boolean,text) TO authenticated;
COMMIT;
