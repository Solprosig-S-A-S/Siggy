BEGIN;
CREATE TABLE public.billing_archive_jobs (
  claim_id text NOT NULL,
  claim_version text NOT NULL,
  accepted_by uuid NOT NULL,
  accepted_at timestamptz NOT NULL,
  claim_code text NOT NULL,
  billing_period text NOT NULL,
  files jsonb NOT NULL,
  state text NOT NULL DEFAULT 'queued' CHECK(state IN ('queued','processing','archived','blocked')),
  attempts integer NOT NULL DEFAULT 0,
  lease_until timestamptz,
  lease_id uuid,
  ready_at timestamptz NOT NULL DEFAULT now(),
  archived_at timestamptz,
  failure text,
  PRIMARY KEY(claim_id,claim_version),
  FOREIGN KEY(claim_id,claim_version) REFERENCES public.billing_acknowledgments(claim_id,claim_version) ON DELETE CASCADE
);
ALTER TABLE public.billing_archive_jobs ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.billing_archive_jobs FROM PUBLIC,anon,authenticated;
CREATE INDEX billing_archive_due ON public.billing_archive_jobs(ready_at) WHERE state IN ('queued','processing');

CREATE FUNCTION public.queue_billing_archive() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE c public.cuentas_cobro_facilitadores; refs jsonb;
BEGIN
  SELECT * INTO STRICT c FROM public.cuentas_cobro_facilitadores WHERE id=NEW.claim_id;
  SELECT COALESCE(jsonb_agg(jsonb_build_object('url',ref.url,'kind',ref.kind) ORDER BY ref.kind,ref.url),'[]'::jsonb)
  INTO refs FROM (
    SELECT DISTINCT ON (url) url,kind FROM (
      SELECT c.soporte_cuenta_cobro_url AS url,'cuenta' AS kind
      UNION ALL SELECT c.soporte_pila_url,'pila'
      UNION ALL SELECT a->>'url','soporte' FROM jsonb_array_elements(c.archivos_adjuntos) a
    ) source WHERE NULLIF(trim(url),'') IS NOT NULL ORDER BY url,kind
  ) ref;
  INSERT INTO public.billing_archive_jobs(claim_id,claim_version,accepted_by,accepted_at,claim_code,billing_period,files)
    VALUES(NEW.claim_id,NEW.claim_version,NEW.accepted_by,NEW.accepted_at,c.numero_consecutivo,c.periodo_mes_anio,refs)
    ON CONFLICT DO NOTHING;
  RETURN NEW;
END;
$$;
CREATE TRIGGER queue_billing_archive AFTER INSERT ON public.billing_acknowledgments
FOR EACH ROW EXECUTE FUNCTION public.queue_billing_archive();

CREATE FUNCTION public.claim_billing_archive() RETURNS jsonb
LANGUAGE sql SECURITY DEFINER SET search_path=public AS $$
  WITH available AS (
    SELECT claim_id,claim_version FROM public.billing_archive_jobs
    WHERE (state='queued' AND ready_at<=now()) OR (state='processing' AND lease_until<now())
    ORDER BY ready_at FOR UPDATE SKIP LOCKED LIMIT 1
  ), claimed AS (
    UPDATE public.billing_archive_jobs j SET state='processing',attempts=j.attempts+1,lease_until=now()+interval '4 minutes',lease_id=gen_random_uuid()
    FROM available a WHERE j.claim_id=a.claim_id AND j.claim_version=a.claim_version RETURNING j.*
  ) SELECT to_jsonb(claimed) FROM claimed
$$;

CREATE FUNCTION public.finish_billing_archive(p_claim text,p_version text,p_lease uuid,p_result text,p_failure text DEFAULT NULL) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
  IF p_result NOT IN ('archived','queued','blocked') THEN RAISE EXCEPTION 'Resultado inválido.'; END IF;
  UPDATE public.billing_archive_jobs SET state=p_result,lease_until=NULL,lease_id=NULL,
    archived_at=CASE WHEN p_result='archived' THEN now() END, failure=left(p_failure,160),
    ready_at=now()+make_interval(mins=>LEAST(60,attempts*5))
  WHERE claim_id=p_claim AND claim_version=p_version AND state='processing' AND lease_id=p_lease;
  RETURN FOUND;
END;
$$;

CREATE FUNCTION public.billing_archive_status(p_claim text,p_version text) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public AS $$
BEGIN
  IF auth.uid() IS NULL OR NOT EXISTS(SELECT 1 FROM public.billing_acknowledgments a WHERE a.claim_id=p_claim
    AND a.claim_version=p_version AND ((a.accepted_by=auth.uid() AND public.current_app_role()='facilitador_externo')
      OR public.current_app_role() IN ('gerencia_general','admin_operaciones'))) THEN
    RAISE EXCEPTION 'Acceso denegado.';
  END IF;
  RETURN (SELECT jsonb_build_object('state',j.state,'archivedAt',j.archived_at,'failure',j.failure)
    FROM public.billing_archive_jobs j WHERE j.claim_id=p_claim AND j.claim_version=p_version);
END;
$$;
REVOKE ALL ON FUNCTION public.queue_billing_archive(),public.claim_billing_archive(),
  public.finish_billing_archive(text,text,uuid,text,text),public.billing_archive_status(text,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.claim_billing_archive(),public.finish_billing_archive(text,text,uuid,text,text) TO service_role;
GRANT EXECUTE ON FUNCTION public.billing_archive_status(text,text) TO authenticated;
CREATE FUNCTION public.schedule_billing_archive_request() RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE endpoint text; worker_key text;
BEGIN
  IF NOT EXISTS(SELECT 1 FROM public.billing_archive_jobs
    WHERE (state='queued' AND ready_at<=now()) OR (state='processing' AND lease_until<now())) THEN RETURN; END IF;
  SELECT decrypted_secret INTO endpoint FROM vault.decrypted_secrets WHERE name='billing_archive_project_url';
  SELECT decrypted_secret INTO worker_key FROM vault.decrypted_secrets WHERE name='billing_archive_worker_key';
  IF endpoint IS NULL OR endpoint !~ '^https://[a-z]{20}\.supabase\.co$' OR length(COALESCE(worker_key,''))<32 THEN RETURN; END IF;
  PERFORM net.http_post(url:=endpoint||'/functions/v1/billing-archive',headers:=jsonb_build_object(
    'Content-Type','application/json','Authorization','Bearer '||worker_key),body:='{}'::jsonb,timeout_milliseconds:=5000);
END;
$$;
REVOKE ALL ON FUNCTION public.schedule_billing_archive_request() FROM PUBLIC,anon,authenticated;
DO $$
BEGIN
  IF EXISTS(SELECT 1 FROM pg_extension WHERE extname='pg_cron') AND EXISTS(SELECT 1 FROM pg_extension WHERE extname='pg_net')
    AND to_regclass('vault.decrypted_secrets') IS NOT NULL THEN
    PERFORM cron.schedule('billing-dropbox-archive','* * * * *','SELECT public.schedule_billing_archive_request()');
  END IF;
END;
$$;

COMMIT;
