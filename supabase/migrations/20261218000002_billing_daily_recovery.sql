-- Private undo data for the same operator until midnight in Colombia.
-- No payment, claim status, accounting data, or storage objects are replayed.
CREATE TABLE public.billing_support_recovery (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  claim_id text NOT NULL UNIQUE REFERENCES public.cuentas_cobro_facilitadores(id) ON DELETE CASCADE,
  actor uuid NOT NULL,
  actor_role text NOT NULL,
  removed_at timestamptz NOT NULL,
  expires_at timestamptz NOT NULL,
  claim_support text,
  pila_support text,
  attachments jsonb NOT NULL
);
ALTER TABLE public.billing_support_recovery ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.billing_support_recovery FROM PUBLIC, anon, authenticated, service_role;
CREATE INDEX billing_support_recovery_expiry ON public.billing_support_recovery(expires_at);

CREATE FUNCTION public.expire_billing_recovery() RETURNS void
LANGUAGE sql SECURITY DEFINER SET search_path = '' AS $$
  DELETE FROM public.billing_support_recovery WHERE expires_at <= clock_timestamp()
$$;
REVOKE ALL ON FUNCTION public.expire_billing_recovery() FROM PUBLIC, anon, authenticated, service_role;
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_extension WHERE extname='pg_cron') THEN
    PERFORM cron.schedule('siggy-expire-billing-recovery','0 5 * * *','SELECT public.expire_billing_recovery()');
  END IF;
END $$;

CREATE FUNCTION public.billing_retention_today(p_action text, p_days integer DEFAULT 90, p_copy uuid DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  actor_id uuid := auth.uid();
  profile text := public.current_app_role();
  moment timestamptz := clock_timestamp();
  cutoff timestamptz := (date_trunc('day',moment AT TIME ZONE 'America/Bogota') + interval '1 day') AT TIME ZONE 'America/Bogota';
  retention integer := greatest(30,coalesce(p_days,90));
  affected integer := 0;
  backup public.billing_support_recovery%rowtype;
  item public.cuentas_cobro_facilitadores%rowtype;
BEGIN
  IF actor_id IS NULL OR profile IS NULL OR profile NOT IN ('admin_operaciones','gerencia_general') THEN
    RAISE EXCEPTION 'Se requiere una cuenta activa de Operaciones o Dirección.';
  END IF;
  PERFORM public.expire_billing_recovery();
  IF p_action='list' THEN
    RETURN (SELECT coalesce(jsonb_agg(jsonb_build_object(
      'id',b.id,'number',c.numero_consecutivo,'at',b.removed_at) ORDER BY b.removed_at DESC),'[]'::jsonb)
      FROM public.billing_support_recovery b JOIN public.cuentas_cobro_facilitadores c ON c.id=b.claim_id
      WHERE b.actor=actor_id AND b.actor_role=profile AND b.expires_at>clock_timestamp()
        AND c.estado='PAGADA' AND c.archivos_purgados AND c.fecha_purga=b.removed_at);
  ELSIF p_action='restore' THEN
    SELECT * INTO backup FROM public.billing_support_recovery
      WHERE id=p_copy AND actor=actor_id AND actor_role=profile FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'La copia no está disponible.'; END IF;
    SELECT * INTO item FROM public.cuentas_cobro_facilitadores WHERE id=backup.claim_id FOR UPDATE;
    IF NOT FOUND OR backup.expires_at<=clock_timestamp() OR item.estado<>'PAGADA'
      OR item.archivos_purgados IS NOT TRUE OR item.fecha_purga IS DISTINCT FROM backup.removed_at
      OR item.soporte_pila_url IS NOT NULL OR item.archivos_adjuntos IS DISTINCT FROM '[]'::jsonb
      OR item.soporte_cuenta_cobro_url IS DISTINCT FROM
        (CASE WHEN backup.claim_support LIKE 'data:application/pdf;base64,%' THEN backup.claim_support END)
    THEN RAISE EXCEPTION 'La copia venció o cambiaron los soportes de la cuenta.'; END IF;
    UPDATE public.cuentas_cobro_facilitadores SET soporte_cuenta_cobro_url=backup.claim_support,
      soporte_pila_url=backup.pila_support, archivos_adjuntos=backup.attachments,
      archivos_purgados=false, fecha_purga=NULL WHERE id=backup.claim_id;
    DELETE FROM public.billing_support_recovery WHERE id=p_copy;
    RETURN jsonb_build_object('status','success');
  ELSIF p_action IN ('simulate','purge') THEN
    FOR item IN SELECT * FROM public.cuentas_cobro_facilitadores
      WHERE estado='PAGADA' AND NOT archivos_purgados
        AND coalesce(fecha_revision,creado_en)<moment-make_interval(days=>retention)
        AND (soporte_pila_url IS NOT NULL OR archivos_adjuntos<>'[]'::jsonb
          OR soporte_cuenta_cobro_url NOT LIKE 'data:application/pdf;base64,%')
      ORDER BY id FOR UPDATE
    LOOP
      IF p_action='purge' THEN
        INSERT INTO public.billing_support_recovery
          (claim_id,actor,actor_role,removed_at,expires_at,claim_support,pila_support,attachments)
        VALUES (item.id,actor_id,profile,moment,cutoff,item.soporte_cuenta_cobro_url,item.soporte_pila_url,item.archivos_adjuntos);
        UPDATE public.cuentas_cobro_facilitadores SET
          soporte_cuenta_cobro_url=CASE WHEN item.soporte_cuenta_cobro_url LIKE 'data:application/pdf;base64,%'
            THEN item.soporte_cuenta_cobro_url END,
          soporte_pila_url=NULL, archivos_adjuntos='[]'::jsonb,
          archivos_purgados=true, fecha_purga=moment WHERE id=item.id;
      END IF;
      affected:=affected+1;
    END LOOP;
    IF cutoff<=clock_timestamp() THEN RAISE EXCEPTION 'Cambió el día. Repite la operación.'; END IF;
    RETURN jsonb_build_object('status','success','simulacion',p_action='simulate','dias_retencion',retention,
      'cuentas_afectadas',affected,'espacio_liberado_estimado_mb',0,'fecha_ejecucion',moment);
  END IF;
  RAISE EXCEPTION 'Acción de retención inválida.';
END $$;
REVOKE ALL ON FUNCTION public.billing_retention_today(text,integer,uuid) FROM PUBLIC,anon,service_role;
GRANT EXECUTE ON FUNCTION public.billing_retention_today(text,integer,uuid) TO authenticated;

-- Earlier clients also go through the transactional, operator-scoped path.
CREATE OR REPLACE FUNCTION public.purgar_soportes_cuentas_pagadas(p_retencion_dias integer DEFAULT 90,p_simulacion boolean DEFAULT false)
RETURNS jsonb LANGUAGE sql SECURITY DEFINER SET search_path = '' AS $$
  SELECT public.billing_retention_today(CASE WHEN p_simulacion IS FALSE THEN 'purge' ELSE 'simulate' END,p_retencion_dias)
$$;
REVOKE ALL ON FUNCTION public.purgar_soportes_cuentas_pagadas(integer,boolean) FROM PUBLIC,anon,service_role;
GRANT EXECUTE ON FUNCTION public.purgar_soportes_cuentas_pagadas(integer,boolean) TO authenticated;
