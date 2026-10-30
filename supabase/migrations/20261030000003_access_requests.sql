BEGIN;
CREATE TABLE public.app_access_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email varchar(150) NOT NULL UNIQUE,
  display_name varchar(150) NOT NULL,
  requested_role text NOT NULL CHECK(requested_role IN ('admin_operaciones','ludica_vivencial','tecnica_higiene','facilitador_externo')),
  reason varchar(1000) NOT NULL,
  state text NOT NULL DEFAULT 'pending' CHECK(state IN ('pending','processing','approved','rejected','error')),
  resolved_by uuid REFERENCES auth.users(id),
  resolved_at timestamptz,
  user_id uuid REFERENCES auth.users(id),
  assigned_role text,
  processing_note text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE public.app_access_request_limits (
  key text PRIMARY KEY,
  window_start timestamptz NOT NULL,
  attempts int NOT NULL DEFAULT 1
);
ALTER TABLE public.app_access_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.app_access_request_limits ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.app_access_requests, public.app_access_request_limits FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.app_access_requests, public.app_access_request_limits TO service_role;

CREATE OR REPLACE FUNCTION public.submit_app_access_request(p_email text,p_name text,p_role text,p_reason text,p_client_key text) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE attempts int;
BEGIN
  IF length(p_email)>150 OR p_email !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' OR length(trim(p_name)) NOT BETWEEN 1 AND 150 OR length(trim(p_reason)) NOT BETWEEN 1 AND 1000 OR p_role NOT IN ('admin_operaciones','ludica_vivencial','tecnica_higiene','facilitador_externo') OR length(p_client_key)<>64 THEN RAISE EXCEPTION 'Solicitud no válida.'; END IF;
  INSERT INTO public.app_access_request_limits AS limits(key,window_start,attempts) VALUES(p_client_key,now(),1)
    ON CONFLICT(key) DO UPDATE SET window_start=CASE WHEN limits.window_start<now()-interval '1 hour' THEN now() ELSE limits.window_start END,
      attempts=CASE WHEN limits.window_start<now()-interval '1 hour' THEN 1 ELSE limits.attempts+1 END RETURNING limits.attempts INTO attempts;
  IF attempts>5 THEN RAISE EXCEPTION 'Demasiadas solicitudes. Intenta más tarde.'; END IF;
  INSERT INTO public.app_access_requests(email,display_name,requested_role,reason) VALUES(lower(trim(p_email)),trim(p_name),p_role,trim(p_reason)) ON CONFLICT(email) DO NOTHING;
END;
$$;
REVOKE ALL ON FUNCTION public.submit_app_access_request(text,text,text,text,text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.submit_app_access_request(text,text,text,text,text) TO service_role;
COMMIT;
