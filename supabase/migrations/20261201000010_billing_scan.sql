BEGIN;
CREATE TABLE public.billing_scan_jobs (
  claim_id text NOT NULL REFERENCES public.cuentas_cobro_facilitadores(id) ON DELETE CASCADE,
  file_key text NOT NULL, owner_id uuid, claim_code text NOT NULL, file_url text NOT NULL, label text NOT NULL,
  state text NOT NULL DEFAULT 'queued' CHECK (state IN ('queued','processing','complete','manual')),
  attempts int NOT NULL DEFAULT 0, due_at timestamptz NOT NULL DEFAULT now(), lease uuid,
  checks jsonb, issue text, checked_at timestamptz, PRIMARY KEY(claim_id,file_key)
);
ALTER TABLE public.billing_scan_jobs ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.billing_scan_jobs FROM PUBLIC,anon,authenticated;
CREATE INDEX billing_scan_due ON public.billing_scan_jobs(due_at) WHERE state IN ('queued','processing');

CREATE FUNCTION public.billing_scan_files(c public.cuentas_cobro_facilitadores)
RETURNS TABLE(file_key text,file_url text,label text) LANGUAGE sql IMMUTABLE SET search_path=public AS $$
  SELECT encode(sha256(convert_to(source.url,'UTF8')),'hex'),source.url,(array_agg(source.label ORDER BY priority,source.label))[1]
  FROM (
    SELECT c.soporte_cuenta_cobro_url AS url,'Cuenta de cobro' AS label,1 AS priority
    UNION ALL SELECT c.soporte_pila_url,'Soporte PILA',2
    UNION ALL SELECT item->>'url',left(COALESCE(NULLIF(item->>'nombre',''),'Soporte adjunto'),160),3
      FROM jsonb_array_elements(CASE WHEN jsonb_typeof(c.archivos_adjuntos)='array' THEN c.archivos_adjuntos ELSE '[]'::jsonb END) item WHERE item->>'tipo' IS DISTINCT FROM 'FIRMA_MANUSCRITA'
  ) source WHERE NULLIF(trim(source.url),'') IS NOT NULL GROUP BY source.url
$$;

CREATE FUNCTION public.queue_billing_scan() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
  IF NEW.estado='RADICADA' THEN
    INSERT INTO public.billing_scan_jobs(claim_id,file_key,owner_id,claim_code,file_url,label)
      SELECT NEW.id,f.file_key,NEW.assigned_worker_id,NEW.numero_consecutivo,f.file_url,f.label
      FROM public.billing_scan_files(NEW) f ON CONFLICT DO NOTHING;
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER queue_billing_scan AFTER INSERT OR UPDATE OF estado,soporte_cuenta_cobro_url,soporte_pila_url,archivos_adjuntos
ON public.cuentas_cobro_facilitadores FOR EACH ROW EXECUTE FUNCTION public.queue_billing_scan();

CREATE FUNCTION public.pending_billing_scan() RETURNS TABLE(claim_id text,file_key text,due_at timestamptz)
LANGUAGE sql STABLE SET search_path=public AS $$
  SELECT j.claim_id,j.file_key,j.due_at FROM public.billing_scan_jobs j JOIN public.cuentas_cobro_facilitadores c ON c.id=j.claim_id
  WHERE j.state IN ('queued','processing') AND j.due_at<=now() AND c.estado IN ('RADICADA','EN_REVISION','APROBADA','PAGADA')
    AND EXISTS(SELECT 1 FROM public.billing_scan_files(c) f WHERE f.file_key=j.file_key)
$$;
CREATE FUNCTION public.claim_billing_scan() RETURNS jsonb LANGUAGE sql SECURITY DEFINER SET search_path=public AS $$
  WITH next AS (
    SELECT j.claim_id,j.file_key FROM public.pending_billing_scan() p JOIN public.billing_scan_jobs j USING(claim_id,file_key)
    ORDER BY p.due_at FOR UPDATE OF j SKIP LOCKED LIMIT 1
  ), picked AS (
    UPDATE public.billing_scan_jobs j SET state='processing',attempts=j.attempts+1,lease=gen_random_uuid(),due_at=now()+interval '3 minutes'
    FROM next WHERE j.claim_id=next.claim_id AND j.file_key=next.file_key
     AND j.state IN ('queued','processing') AND j.due_at<=now() RETURNING j.*
  ) SELECT to_jsonb(picked) FROM picked
$$;

CREATE FUNCTION public.finish_billing_scan(p_claim text,p_file text,p_lease uuid,p_checks jsonb,p_issue text,p_retry boolean)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
  UPDATE public.billing_scan_jobs SET state=CASE WHEN p_checks IS NOT NULL THEN 'complete'
    WHEN p_retry AND attempts<3 THEN 'queued' ELSE 'manual' END,
    checks=p_checks,issue=left(p_issue,300),lease=NULL,checked_at=now(),due_at=now()+make_interval(mins=>attempts)
  WHERE claim_id=p_claim AND file_key=p_file AND lease=p_lease AND state='processing';
  RETURN FOUND;
END;
$$;

CREATE FUNCTION public.billing_scan_status(p_claim text) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public AS $$
DECLARE c public.cuentas_cobro_facilitadores;
BEGIN
  IF auth.uid() IS NULL OR public.current_app_role() IS NULL THEN RAISE EXCEPTION 'Acceso denegado.'; END IF;
  SELECT * INTO c FROM public.cuentas_cobro_facilitadores WHERE id=p_claim;
  IF NOT FOUND OR (public.current_app_role() NOT IN ('gerencia_general','admin_operaciones')
    AND c.assigned_worker_id IS DISTINCT FROM auth.uid()) THEN RAISE EXCEPTION 'Acceso denegado.'; END IF;
  RETURN COALESCE((
    SELECT jsonb_agg(jsonb_build_object('id',j.file_key,'name',j.label,'state',j.state,'checks',j.checks,
      'issue',j.issue,'checkedAt',j.checked_at) ORDER BY j.label,j.file_key)
    FROM public.billing_scan_jobs j JOIN public.billing_scan_files(c) f ON f.file_key=j.file_key WHERE j.claim_id=c.id
  ),'[]'::jsonb);
END;
$$;

CREATE FUNCTION public.schedule_billing_scan_request() RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE endpoint text; worker_key text;
BEGIN
  IF NOT EXISTS(SELECT 1 FROM public.pending_billing_scan()) THEN RETURN; END IF;
  SELECT decrypted_secret INTO endpoint FROM vault.decrypted_secrets WHERE name='billing_scan_project_url';
  SELECT decrypted_secret INTO worker_key FROM vault.decrypted_secrets WHERE name='billing_scan_worker_key';
  IF endpoint IS NULL OR endpoint !~ '^https://[a-z]{20}\.supabase\.co$' OR length(COALESCE(worker_key,''))<32 THEN RETURN; END IF;
  PERFORM net.http_post(url:=endpoint||'/functions/v1/billing-scan',headers:=jsonb_build_object(
    'Content-Type','application/json','Authorization','Bearer '||worker_key),body:='{}'::jsonb,timeout_milliseconds:=55000);
END;
$$;
DO $$
BEGIN
  IF EXISTS(SELECT 1 FROM pg_extension WHERE extname='pg_cron') AND EXISTS(SELECT 1 FROM pg_extension WHERE extname='pg_net')
    AND to_regclass('vault.decrypted_secrets') IS NOT NULL THEN
    PERFORM cron.schedule('billing-scan','* * * * *','SELECT public.schedule_billing_scan_request()');
  END IF;
END;
$$;
REVOKE ALL ON FUNCTION public.billing_scan_files(public.cuentas_cobro_facilitadores),public.queue_billing_scan(),
  public.pending_billing_scan(),public.claim_billing_scan(),public.finish_billing_scan(text,text,uuid,jsonb,text,boolean),
  public.billing_scan_status(text),public.schedule_billing_scan_request() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.claim_billing_scan(),public.finish_billing_scan(text,text,uuid,jsonb,text,boolean) TO service_role;
GRANT EXECUTE ON FUNCTION public.billing_scan_status(text) TO authenticated;
COMMIT;
