BEGIN;
CREATE TABLE public.technical_satisfaction (
  workspace_id uuid NOT NULL REFERENCES public.technical_workspaces(id),
  assignment_id uuid NOT NULL,
  token_hash text NOT NULL UNIQUE CHECK (token_hash ~ '^[a-f0-9]{64}$'),
  expires_at timestamptz NOT NULL,
  response jsonb,
  responded_at timestamptz,
  resolution text,
  resolved_at timestamptz,
  resolved_by uuid,
  PRIMARY KEY (workspace_id,assignment_id)
);
ALTER TABLE public.technical_satisfaction ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.technical_satisfaction FROM PUBLIC,anon,authenticated;

CREATE FUNCTION public.technical_satisfaction_access(p_workspace uuid,p_assignment uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
  SELECT public.current_app_role() IN ('gerencia_general','admin_operaciones','tecnica_higiene') OR (
    public.current_app_role()='facilitador_externo' AND EXISTS(
      SELECT 1 FROM public.technical_workspaces w CROSS JOIN LATERAL jsonb_array_elements(w.payload->'assignments') a
      JOIN public.facilitadores f ON f.id::text=a->>'facilitatorId'
      WHERE w.id=p_workspace AND a->>'id'=p_assignment::text AND f.user_id=auth.uid()
    )
  )
$$;

CREATE FUNCTION public.manage_technical_satisfaction(p_workspace uuid,p_assignment uuid,p_action text,p_value text DEFAULT '')
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE row public.technical_satisfaction;
BEGIN
  IF public.technical_satisfaction_access(p_workspace,p_assignment) IS NOT TRUE THEN RAISE EXCEPTION 'Acceso denegado.'; END IF;
  IF p_action='issue' THEN
    IF p_value IS NULL OR p_value !~ '^[a-f0-9]{64}$' OR NOT EXISTS(
      SELECT 1 FROM public.technical_workspaces w
      CROSS JOIN LATERAL jsonb_array_elements(w.payload->'executions') e
      WHERE w.id=p_workspace AND e->>'assignmentId'=p_assignment::text AND e->>'outcome' IN ('completed','partial')
    ) THEN RAISE EXCEPTION 'Registra la ejecución de la asignación antes de emitir la encuesta.'; END IF;
    INSERT INTO public.technical_satisfaction(workspace_id,assignment_id,token_hash,expires_at)
      VALUES(p_workspace,p_assignment,p_value,now()+interval '30 days')
    ON CONFLICT (workspace_id,assignment_id) DO UPDATE SET token_hash=EXCLUDED.token_hash,expires_at=EXCLUDED.expires_at
      WHERE technical_satisfaction.response IS NULL;
    IF NOT FOUND THEN RAISE EXCEPTION 'La encuesta de esta asignación ya fue respondida.'; END IF;
  ELSIF p_action='resolve' THEN
    IF public.current_app_role() NOT IN ('gerencia_general','admin_operaciones','tecnica_higiene')
      OR COALESCE(length(trim(p_value)),0) NOT BETWEEN 1 AND 2000 THEN RAISE EXCEPTION 'Registra la acción tomada para resolver la queja.'; END IF;
    UPDATE public.technical_satisfaction SET resolution=trim(p_value),resolved_at=now(),resolved_by=auth.uid()
      WHERE workspace_id=p_workspace AND assignment_id=p_assignment AND response @> '{"complaint":true}' AND resolved_at IS NULL;
    IF NOT FOUND THEN RAISE EXCEPTION 'Esta encuesta no tiene una queja abierta.'; END IF;
  ELSIF p_action IS DISTINCT FROM 'view' THEN RAISE EXCEPTION 'Acción no admitida.';
  END IF;
  SELECT * INTO row FROM public.technical_satisfaction WHERE workspace_id=p_workspace AND assignment_id=p_assignment;
  IF NOT FOUND THEN RETURN NULL; END IF;
  RETURN to_jsonb(row)-'token_hash';
END;
$$;

CREATE FUNCTION public.technical_satisfaction_link(p_hash text,p_response jsonb DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE survey public.technical_satisfaction; project jsonb; reviewer uuid;
BEGIN
  SELECT * INTO survey FROM public.technical_satisfaction WHERE token_hash=p_hash AND expires_at>now() FOR UPDATE;
  IF NOT FOUND THEN RETURN NULL; END IF;
  SELECT payload INTO project FROM public.technical_workspaces WHERE id=survey.workspace_id;
  IF p_response IS NOT NULL AND survey.response IS NULL THEN
    IF jsonb_typeof(p_response->'quality') IS DISTINCT FROM 'number' OR COALESCE(p_response->>'quality','') !~ '^[1-5]$'
      OR jsonb_typeof(p_response->'usefulness') IS DISTINCT FROM 'number' OR COALESCE(p_response->>'usefulness','') !~ '^[1-5]$'
      OR jsonb_typeof(p_response->'complaint') IS DISTINCT FROM 'boolean' OR jsonb_typeof(p_response->'comment') IS DISTINCT FROM 'string'
      OR length(p_response->>'comment')>2000 OR (p_response @> '{"complaint":true}' AND length(trim(p_response->>'comment'))=0)
    THEN RAISE EXCEPTION 'Revisa las calificaciones y el comentario.'; END IF;
    UPDATE public.technical_satisfaction SET responded_at=now(),
      response=jsonb_build_object('quality',p_response->'quality','usefulness',p_response->'usefulness',
        'complaint',p_response->'complaint','comment',trim(p_response->>'comment'))
      WHERE workspace_id=survey.workspace_id AND assignment_id=survey.assignment_id RETURNING * INTO survey;
    IF survey.response @> '{"complaint":true}' THEN
      FOR reviewer IN
        SELECT user_id FROM public.app_user_access WHERE active AND role IN ('admin_operaciones','gerencia_general')
        UNION
        SELECT f.user_id FROM jsonb_array_elements(project->'assignments') a JOIN public.facilitadores f ON f.id::text=a->>'facilitatorId'
          WHERE a->>'id'=survey.assignment_id::text AND f.user_id IS NOT NULL
      LOOP
        INSERT INTO public.technical_notifications(recipient_user_id,workspace_id,workspace_revision,subject_id,kind,title,body)
          SELECT reviewer,w.id,w.revision,survey.assignment_id,'satisfaction_complaint','Queja en encuesta de satisfacción',w.payload->'core'->>'title'
          FROM public.technical_workspaces w WHERE w.id=survey.workspace_id ON CONFLICT DO NOTHING;
      END LOOP;
    END IF;
  END IF;
  RETURN jsonb_build_object('company',project->'core'->>'company','title',project->'core'->>'title','answered',survey.response IS NOT NULL);
END;
$$;

REVOKE ALL ON FUNCTION public.technical_satisfaction_access(uuid,uuid),public.manage_technical_satisfaction(uuid,uuid,text,text),
  public.technical_satisfaction_link(text,jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.manage_technical_satisfaction(uuid,uuid,text,text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.technical_satisfaction_link(text,jsonb) TO service_role;
CREATE FUNCTION public.technical_satisfaction_summary(p_workspace uuid) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public AS $$
DECLARE result jsonb;
BEGIN
  IF (public.current_app_role() IN ('gerencia_general','admin_operaciones','tecnica_higiene')) IS NOT TRUE OR auth.uid() IS NULL
    THEN RAISE EXCEPTION 'Acceso denegado.'; END IF;
  SELECT jsonb_build_object('issued',count(*),'responses',count(response),
    'quality',round(avg((response->>'quality')::numeric),1),
    'usefulness',round(avg((response->>'usefulness')::numeric),1),
    'openComplaints',count(*) FILTER (WHERE response @> '{"complaint":true}' AND resolved_at IS NULL))
    INTO result FROM public.technical_satisfaction WHERE workspace_id=p_workspace;
  RETURN result;
END;
$$;
REVOKE ALL ON FUNCTION public.technical_satisfaction_summary(uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.technical_satisfaction_summary(uuid) TO authenticated;
COMMIT;
