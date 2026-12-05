BEGIN;

-- Supabase remains authoritative. Dropbox receives copies of storage objects;
-- no client can access the worker queue or its privileged functions.
CREATE TABLE public.dropbox_storage_backup_jobs (
  bucket_id text NOT NULL,
  object_name text NOT NULL,
  source_updated_at timestamptz NOT NULL,
  state text NOT NULL DEFAULT 'queued' CHECK (state IN ('queued','processing','archived')),
  lease_id uuid,
  lease_until timestamptz,
  ready_at timestamptz NOT NULL DEFAULT now(),
  attempts integer NOT NULL DEFAULT 0,
  last_error text,
  archived_at timestamptz,
  PRIMARY KEY(bucket_id,object_name)
);
ALTER TABLE public.dropbox_storage_backup_jobs ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.dropbox_storage_backup_jobs FROM PUBLIC,anon,authenticated;

-- Reconciliation covers files that existed before activation and later writes.
-- A changed source invalidates any outstanding lease, so a stale worker cannot
-- acknowledge the newer version. Missing/deleted objects are never deleted in Dropbox.
CREATE FUNCTION public.reconcile_dropbox_storage_backup() RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,storage AS $$
DECLARE changed integer;
BEGIN
  -- Forget queue entries for removed source objects; never delete the Dropbox copy.
  DELETE FROM public.dropbox_storage_backup_jobs j WHERE NOT EXISTS (
    SELECT 1 FROM storage.objects o WHERE o.bucket_id=j.bucket_id AND o.name=j.object_name
  );
  INSERT INTO public.dropbox_storage_backup_jobs(bucket_id,object_name,source_updated_at)
  SELECT o.bucket_id,o.name,o.updated_at FROM storage.objects o
  WHERE o.updated_at IS NOT NULL
  ON CONFLICT(bucket_id,object_name) DO UPDATE SET
    source_updated_at=EXCLUDED.source_updated_at,state='queued',lease_id=NULL,lease_until=NULL,
    ready_at=now(),attempts=0,last_error=NULL,archived_at=NULL
  WHERE public.dropbox_storage_backup_jobs.source_updated_at IS DISTINCT FROM EXCLUDED.source_updated_at;
  GET DIAGNOSTICS changed = ROW_COUNT;
  RETURN changed;
END;
$$;

CREATE FUNCTION public.claim_dropbox_storage_backup() RETURNS jsonb
LANGUAGE sql SECURITY DEFINER SET search_path=public,storage AS $$
  WITH candidate AS (
    SELECT j.bucket_id,j.object_name FROM public.dropbox_storage_backup_jobs j
    JOIN storage.objects o ON o.bucket_id=j.bucket_id AND o.name=j.object_name AND o.updated_at=j.source_updated_at
    WHERE (j.state='queued' AND j.ready_at<=now()) OR (j.state='processing' AND j.lease_until<now())
    ORDER BY j.ready_at,j.bucket_id,j.object_name FOR UPDATE OF j SKIP LOCKED LIMIT 1
  ), claimed AS (
    UPDATE public.dropbox_storage_backup_jobs j SET state='processing',lease_id=gen_random_uuid(),
      lease_until=now()+interval '4 minutes',attempts=attempts+1
    FROM candidate c WHERE j.bucket_id=c.bucket_id AND j.object_name=c.object_name
    RETURNING j.bucket_id,j.object_name,j.source_updated_at,j.lease_id
  ) SELECT to_jsonb(claimed) FROM claimed
$$;

CREATE FUNCTION public.finish_dropbox_storage_backup(p_bucket text,p_name text,p_lease uuid,p_ok boolean,p_error text DEFAULT NULL)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,storage AS $$
DECLARE changed integer;
BEGIN
  UPDATE public.dropbox_storage_backup_jobs j SET
    state=CASE WHEN p_ok THEN 'archived' ELSE 'queued' END,
    archived_at=CASE WHEN p_ok THEN now() ELSE NULL END,
    last_error=CASE WHEN p_ok THEN NULL ELSE left(COALESCE(p_error,'No se pudo copiar el archivo.'),160) END,
    ready_at=CASE WHEN p_ok THEN now() ELSE now()+interval '5 minutes' END,
    lease_id=NULL,lease_until=NULL
  WHERE j.bucket_id=p_bucket AND j.object_name=p_name AND j.lease_id=p_lease AND j.state='processing'
    AND EXISTS (SELECT 1 FROM storage.objects o WHERE o.bucket_id=j.bucket_id AND o.name=j.object_name AND o.updated_at=j.source_updated_at);
  GET DIAGNOSTICS changed=ROW_COUNT;
  RETURN changed=1;
END;
$$;

CREATE FUNCTION public.schedule_dropbox_storage_backup() RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE endpoint text; worker_key text;
BEGIN
  SELECT decrypted_secret INTO endpoint FROM vault.decrypted_secrets WHERE name='dropbox_backup_project_url';
  SELECT decrypted_secret INTO worker_key FROM vault.decrypted_secrets WHERE name='dropbox_backup_worker_key';
  IF endpoint IS NULL OR endpoint !~ '^https://[a-z]{20}\.supabase\.co$' OR length(COALESCE(worker_key,''))<32 THEN RETURN; END IF;
  PERFORM public.reconcile_dropbox_storage_backup();
  IF NOT EXISTS(SELECT 1 FROM public.dropbox_storage_backup_jobs WHERE (state='queued' AND ready_at<=now()) OR (state='processing' AND lease_until<now())) THEN RETURN; END IF;
  PERFORM net.http_post(url:=endpoint||'/functions/v1/dropbox-storage-backup',headers:=jsonb_build_object(
    'Content-Type','application/json','Authorization','Bearer '||worker_key),body:='{}'::jsonb,timeout_milliseconds:=55000);
END;
$$;

CREATE FUNCTION public.dropbox_storage_backup_status() RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
  IF COALESCE(public.current_app_role(),'') NOT IN ('gerencia_general','admin_operaciones') THEN
    RAISE EXCEPTION 'Acceso denegado.';
  END IF;
  RETURN (SELECT jsonb_build_object(
    'queued',count(*) FILTER (WHERE state='queued'),
    'processing',count(*) FILTER (WHERE state='processing'),
    'archived',count(*) FILTER (WHERE state='archived'),
    'withErrors',count(*) FILTER (WHERE last_error IS NOT NULL),
    'lastArchivedAt',max(archived_at)) FROM public.dropbox_storage_backup_jobs);
END;
$$;

REVOKE ALL ON FUNCTION public.reconcile_dropbox_storage_backup(),public.claim_dropbox_storage_backup(),
  public.finish_dropbox_storage_backup(text,text,uuid,boolean,text),public.schedule_dropbox_storage_backup(),public.dropbox_storage_backup_status() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.claim_dropbox_storage_backup(),public.finish_dropbox_storage_backup(text,text,uuid,boolean,text) TO service_role;
GRANT EXECUTE ON FUNCTION public.dropbox_storage_backup_status() TO authenticated;
DO $$ BEGIN
  IF EXISTS(SELECT 1 FROM pg_extension WHERE extname='pg_cron') AND EXISTS(SELECT 1 FROM pg_extension WHERE extname='pg_net')
    AND to_regclass('vault.decrypted_secrets') IS NOT NULL THEN
    PERFORM cron.schedule('dropbox-storage-backup','* * * * *','SELECT public.schedule_dropbox_storage_backup()');
  END IF;
END $$;
COMMIT;
