BEGIN;
-- Keep every revision. A matching predecessor can be read in one indexed hop.
ALTER TABLE public.technical_workflow_audit
 ADD COLUMN prior_revision bigint,
 ADD CONSTRAINT audit_prior_revision CHECK(prior_revision IS NULL OR
    (prior_revision=revision-1 AND previous_payload IS NULL)),
 ADD CONSTRAINT audit_prior_fk FOREIGN KEY(workspace_id,prior_revision)
    REFERENCES public.technical_workflow_audit(workspace_id,revision);
CREATE FUNCTION public.compact_audit_before_insert() RETURNS trigger LANGUAGE plpgsql
 SET search_path=pg_catalog AS $$
BEGIN
 IF NEW.previous_payload IS NOT NULL AND EXISTS(
   SELECT 1 FROM public.technical_workflow_audit a WHERE a.workspace_id=NEW.workspace_id
   AND a.revision=NEW.revision-1 AND a.payload::text=NEW.previous_payload::text
 ) THEN
   NEW.prior_revision:=NEW.revision-1;
   NEW.previous_payload:=NULL;
 END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.compact_audit_before_insert() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER compact_audit_before_insert BEFORE INSERT ON public.technical_workflow_audit
 FOR EACH ROW EXECUTE FUNCTION public.compact_audit_before_insert();

-- Never expose a history row to the client. Keep both existing role checks and projections.
CREATE VIEW public.technical_audit_complete WITH (security_invoker=true) AS
 SELECT a.id,a.workspace_id,a.revision,a.actor_id,a.actions,
 coalesce(a.previous_payload,prior.payload) AS previous_payload,a.payload,a.recorded_at
 FROM public.technical_workflow_audit a LEFT JOIN public.technical_workflow_audit prior
 ON prior.workspace_id=a.workspace_id AND prior.revision=a.prior_revision;
REVOKE ALL ON public.technical_audit_complete FROM PUBLIC,anon,authenticated;
GRANT SELECT ON public.technical_audit_complete TO service_role;
DO $patch$
DECLARE f regprocedure; src text;
BEGIN
 FOREACH f IN ARRAY ARRAY['public.technical_module_history(uuid,uuid,bigint,uuid)'::regprocedure,
   'public.technical_cell_activity(uuid,uuid,uuid,uuid,uuid)'::regprocedure]
 LOOP
   src:=pg_get_functiondef(f);
   IF strpos(src,'FROM public.technical_workflow_audit a')=0 THEN RAISE EXCEPTION 'Review history function %',f; END IF;
   EXECUTE replace(src,'FROM public.technical_workflow_audit a','FROM public.technical_audit_complete a');
 END LOOP;
END $patch$;

-- Editing a budget alone should not clone the unchanged review document.
CREATE FUNCTION public.skip_identical_review() RETURNS trigger LANGUAGE plpgsql
 SET search_path=pg_catalog AS $$
DECLARE last_version public.proposal_review_versions%ROWTYPE;
BEGIN
 SELECT * INTO last_version FROM public.proposal_review_versions WHERE quote_id=NEW.quote_id
 ORDER BY source_updated DESC LIMIT 1;
 IF FOUND AND last_version.author=NEW.author AND last_version.source_updated<NEW.source_updated
    AND last_version.document=NEW.document THEN RETURN NULL; END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.skip_identical_review() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER skip_identical_review BEFORE INSERT ON public.proposal_review_versions
 FOR EACH ROW EXECUTE FUNCTION public.skip_identical_review();

CREATE FUNCTION public.siggy_storage_summary() RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER
 SET search_path=pg_catalog AS $$
BEGIN
 IF auth.uid() IS NULL OR coalesce(public.current_app_role()::text,'') NOT IN ('gerencia_general','admin_operaciones')
 THEN RAISE EXCEPTION 'Acceso denegado.' USING ERRCODE='42501'; END IF;
 RETURN (SELECT jsonb_build_object('database',pg_database_size(current_database()),
    'history',pg_total_relation_size('public.technical_workflow_audit'::regclass),
    'files',count(*),'bytes',coalesce(sum((metadata->>'size')::bigint),0),
    'proofs',count(*) FILTER (WHERE bucket_id='assignment-proofs'),
    'unknown',count(*) FILTER (WHERE metadata->>'size' IS NULL))
   FROM storage.objects);
END $$;
REVOKE ALL ON FUNCTION public.siggy_storage_summary() FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.siggy_storage_summary() TO authenticated;
COMMIT;
