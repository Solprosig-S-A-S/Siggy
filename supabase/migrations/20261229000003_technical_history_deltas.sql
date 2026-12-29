BEGIN;
-- Only new audit writes change. Application and recovery readers use technical_audit_complete.
ALTER TABLE public.technical_workflow_audit ADD COLUMN base_revision bigint,
 ADD CONSTRAINT technical_audit_anchor_fk FOREIGN KEY(workspace_id,base_revision)
 REFERENCES public.technical_workflow_audit(workspace_id,revision),
 ADD CONSTRAINT technical_audit_delta_range CHECK(base_revision IS NULL OR
 (base_revision<revision AND revision-base_revision<20 AND jsonb_typeof(payload)='array'));

-- The format is a list of [path,value] replacements. Include an entire subtree if
-- its shape changed. JSON null is a value, never a deletion marker.
CREATE FUNCTION public.technical_audit_diff(old_doc jsonb,new_doc jsonb,loc text[])
 RETURNS jsonb LANGUAGE plpgsql IMMUTABLE STRICT SET search_path=pg_catalog AS $$
DECLARE result jsonb:='[]'; r record; kind text:=jsonb_typeof(new_doc);
BEGIN
 IF old_doc=new_doc THEN RETURN result; END IF;
 IF cardinality(loc)>=10 OR kind<>jsonb_typeof(old_doc) OR kind NOT IN ('array','object') THEN
   RETURN jsonb_build_array(jsonb_build_array(loc,new_doc));
 END IF;
 IF kind='array' THEN
   IF jsonb_array_length(old_doc)<>jsonb_array_length(new_doc) OR jsonb_array_length(new_doc)>5000 THEN
     RETURN jsonb_build_array(jsonb_build_array(loc,new_doc));
   END IF;
   FOR r IN SELECT (x.i-1)::text k,x.v before_val,y.v after_val
     FROM jsonb_array_elements(old_doc) WITH ORDINALITY x(v,i)
     JOIN jsonb_array_elements(new_doc) WITH ORDINALITY y(v,i) USING(i)
     WHERE x.v<>y.v LIMIT 25
   LOOP
     result:=result||public.technical_audit_diff(r.before_val,r.after_val,array_append(loc,r.k));
     IF jsonb_array_length(result)>24 THEN RETURN jsonb_build_array(jsonb_build_array(loc,new_doc)); END IF;
   END LOOP;
 ELSE
   FOR r IN SELECT x.key k,x.value before_val,y.value after_val
     FROM jsonb_each(old_doc) x FULL JOIN jsonb_each(new_doc) y USING(key)
     WHERE x.value IS DISTINCT FROM y.value LIMIT 25
   LOOP
     IF r.before_val IS NULL OR r.after_val IS NULL THEN RETURN jsonb_build_array(jsonb_build_array(loc,new_doc)); END IF;
     result:=result||public.technical_audit_diff(r.before_val,r.after_val,array_append(loc,r.k));
     IF jsonb_array_length(result)>24 THEN RETURN jsonb_build_array(jsonb_build_array(loc,new_doc)); END IF;
   END LOOP;
 END IF;
 RETURN result;
END $$;

CREATE FUNCTION public.technical_audit_restore(anchor jsonb,changes jsonb)
 RETURNS jsonb LANGUAGE plpgsql IMMUTABLE STRICT SET search_path=pg_catalog AS $$
DECLARE op jsonb; loc text[];
BEGIN
 FOR op IN SELECT value FROM jsonb_array_elements(changes) LOOP
   loc:=ARRAY(SELECT jsonb_array_elements_text(op->0));
   anchor:=CASE WHEN cardinality(loc)=0 THEN op->1 ELSE jsonb_set(anchor,loc,op->1,false) END;
 END LOOP;
 RETURN anchor;
END $$;
REVOKE ALL ON FUNCTION public.technical_audit_diff(jsonb,jsonb,text[]),public.technical_audit_restore(jsonb,jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.technical_audit_diff(jsonb,jsonb,text[]),public.technical_audit_restore(jsonb,jsonb) TO service_role;

CREATE OR REPLACE VIEW public.technical_audit_complete WITH (security_invoker=true) AS
 SELECT a.id,a.workspace_id,a.revision,a.actor_id,a.actions,
 CASE WHEN a.prior_revision IS NULL THEN a.previous_payload
      WHEN prior.base_revision IS NULL THEN prior.payload
      ELSE public.technical_audit_restore(prior_base.payload,prior.payload) END AS previous_payload,
 CASE WHEN a.base_revision IS NULL THEN a.payload
      ELSE public.technical_audit_restore(base.payload,a.payload) END AS payload,a.recorded_at
 FROM public.technical_workflow_audit a
 LEFT JOIN public.technical_workflow_audit base ON base.workspace_id=a.workspace_id AND base.revision=a.base_revision
 LEFT JOIN public.technical_workflow_audit prior ON prior.workspace_id=a.workspace_id AND prior.revision=a.prior_revision
 LEFT JOIN public.technical_workflow_audit prior_base ON prior_base.workspace_id=prior.workspace_id AND prior_base.revision=prior.base_revision;

CREATE OR REPLACE FUNCTION public.compact_audit_before_insert() RETURNS trigger
 LANGUAGE plpgsql SET search_path=pg_catalog AS $$
DECLARE anchor_rev bigint; anchor jsonb; changes jsonb; prior jsonb;
BEGIN
 NEW.base_revision:=NULL;
 NEW.prior_revision:=NULL;
 SELECT CASE WHEN a.base_revision IS NULL THEN a.payload ELSE public.technical_audit_restore(b.payload,a.payload) END,
        coalesce(a.base_revision,a.revision),coalesce(b.payload,a.payload)
 INTO prior,anchor_rev,anchor FROM public.technical_workflow_audit a
 LEFT JOIN public.technical_workflow_audit b ON b.workspace_id=a.workspace_id AND b.revision=a.base_revision
 WHERE a.workspace_id=NEW.workspace_id AND a.revision=NEW.revision-1;
 IF NOT FOUND THEN RETURN NEW; END IF;
 IF NEW.previous_payload IS NOT NULL AND prior::text=NEW.previous_payload::text THEN
   NEW.prior_revision:=NEW.revision-1;
   NEW.previous_payload:=NULL;
 END IF;
 IF NEW.revision-anchor_rev>=20 OR pg_column_size(NEW.payload)<2048
    OR jsonb_typeof(NEW.payload)<>'object' OR jsonb_typeof(anchor)<>'object' THEN RETURN NEW; END IF;
 changes:=public.technical_audit_diff(anchor,NEW.payload,ARRAY[]::text[]);
 -- Never persist a patch unless the exact serialized JSONB round-trips.
 IF pg_column_size(changes)*4::bigint < pg_column_size(NEW.payload)
    AND public.technical_audit_restore(anchor,changes)::text=NEW.payload::text THEN
   NEW.base_revision:=anchor_rev;
   NEW.payload:=changes;
 END IF;
 RETURN NEW;
END $$;
-- Filter the existing protected projection before building documents and history.
CREATE INDEX calendar_activity_lookup ON public.calendar_events ((coalesce(technical_activity_id,id)));
DO $scoped$
DECLARE src text:=pg_get_functiondef('public.coordination_board()'::regprocedure);
BEGIN
 IF strpos(src,'public.coordination_board()')=0 OR strpos(src,'where public.assignment_manager(e.id)')=0
   OR strpos(src,'auth.uid() is not null')=0 THEN RAISE EXCEPTION 'Review coordination_board before changing its scope'; END IF;
 src:=replace(src,'public.coordination_board()','public.coordination_for_activities(p_activities uuid[])');
 EXECUTE replace(src,'where public.assignment_manager(e.id)',
  'where (p_activities is null or coalesce(e.technical_activity_id,e.id)=any(p_activities)) and public.assignment_manager(e.id)');
END $scoped$;
REVOKE ALL ON FUNCTION public.coordination_for_activities(uuid[]) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.coordination_for_activities(uuid[]) TO authenticated;
CREATE OR REPLACE FUNCTION public.coordination_board() RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER
 SET search_path='' AS $$ SELECT public.coordination_for_activities(null::uuid[]) $$;
NOTIFY pgrst,'reload schema';
COMMIT;
