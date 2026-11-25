BEGIN;

CREATE TABLE public.security_request_limits (
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  operation text NOT NULL,
  window_start timestamptz NOT NULL,
  requests integer NOT NULL,
  PRIMARY KEY (user_id, operation)
);
REVOKE ALL ON public.security_request_limits FROM PUBLIC, anon, authenticated;

CREATE FUNCTION public.consume_security_request(p_user uuid, p_operation text, p_limit integer)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE used integer; current_window timestamptz := date_trunc('minute', now());
BEGIN
  IF p_limit < 1 OR p_limit > 120 OR length(p_operation)>80
    OR NOT EXISTS (SELECT 1 FROM public.app_user_access WHERE user_id=p_user AND active) THEN
    RETURN false;
  END IF;
  INSERT INTO public.security_request_limits(user_id,operation,window_start,requests)
    VALUES (p_user,p_operation,current_window,1)
  ON CONFLICT (user_id,operation) DO UPDATE SET
    window_start=current_window,
    requests=CASE WHEN security_request_limits.window_start=current_window
      THEN LEAST(security_request_limits.requests+1,121) ELSE 1 END
  RETURNING requests INTO used;
  RETURN used<=p_limit;
END $$;
REVOKE ALL ON FUNCTION public.consume_security_request(uuid,text,integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.consume_security_request(uuid,text,integer) TO service_role;

-- A permissive legacy policy must never reactivate a disabled/unapproved user.
-- RESTRICTIVE policies AND with every existing permissive policy.
DO $$ DECLARE t record; BEGIN
  FOR t IN SELECT tablename FROM pg_tables WHERE schemaname='public'
    AND tablename NOT IN ('app_user_access', 'app_access_requests')
  LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t.tablename);
    EXECUTE format('REVOKE ALL ON public.%I FROM PUBLIC, anon', t.tablename);
    EXECUTE format('CREATE POLICY security_active_account ON public.%I AS RESTRICTIVE FOR ALL TO authenticated USING (public.current_app_role() IS NOT NULL) WITH CHECK (public.current_app_role() IS NOT NULL)', t.tablename);
  END LOOP;
END $$;

-- A facilitator sees only assigned calendar entries, even if an old policy
-- grants SELECT to every authenticated account. Co-workers remain supported.
CREATE POLICY security_calendar_scope ON public.calendar_events AS RESTRICTIVE
FOR ALL TO authenticated
USING (
  public.current_app_role() IN ('gerencia_general','admin_operaciones')
  OR public.app_can_schedule_category(category::text)
  OR assigned_worker_id=auth.uid() OR auth.uid()=ANY(co_workers)
  OR facilitador_id IN (SELECT id FROM public.facilitadores WHERE user_id=auth.uid())
)
WITH CHECK (
  public.current_app_role() IN ('gerencia_general','admin_operaciones')
  OR public.app_can_schedule_category(category::text)
  OR assigned_worker_id=auth.uid() OR auth.uid()=ANY(co_workers)
  OR facilitador_id IN (SELECT id FROM public.facilitadores WHERE user_id=auth.uid())
);

-- Logistics mutation is an Operations permission, not merely a valid JWT.
DO $$ DECLARE table_name text; command text; BEGIN
  FOREACH table_name IN ARRAY ARRAY['inventario_tecnologico','custodia_dispositivos','insumos_catalogo','pedidos_bodega_actividad','event_inventory'] LOOP
    FOREACH command IN ARRAY ARRAY['INSERT','UPDATE','DELETE'] LOOP
      EXECUTE format('CREATE POLICY %I ON public.%I AS RESTRICTIVE FOR %s TO authenticated %s',
        'security_operations_'||lower(command), table_name, command,
        CASE command
          WHEN 'INSERT' THEN 'WITH CHECK (public.is_admin_operaciones())'
          WHEN 'DELETE' THEN 'USING (public.is_admin_operaciones())'
          ELSE 'USING (public.is_admin_operaciones()) WITH CHECK (public.is_admin_operaciones())'
        END);
    END LOOP;
  END LOOP;
END $$;

CREATE POLICY security_custody_scope ON public.custodia_dispositivos AS RESTRICTIVE
FOR SELECT TO authenticated USING (
  public.current_app_role() IN ('gerencia_general','admin_operaciones','ludica_vivencial','tecnica_higiene')
  OR assigned_worker_id=auth.uid()
  OR facilitador_id=auth.uid()::text
  OR facilitador_id IN (SELECT id::text FROM public.facilitadores WHERE user_id=auth.uid())
);

CREATE POLICY security_orders_scope ON public.pedidos_bodega_actividad AS RESTRICTIVE
FOR SELECT TO authenticated USING (
  public.current_app_role() IN ('gerencia_general','admin_operaciones','ludica_vivencial','tecnica_higiene')
  OR facilitador_id=auth.uid()
  OR facilitador_id IN (SELECT id FROM public.facilitadores WHERE user_id=auth.uid())
);

CREATE POLICY security_event_inventory_scope ON public.event_inventory AS RESTRICTIVE
FOR SELECT TO authenticated USING (
  EXISTS (SELECT 1 FROM public.calendar_events e WHERE e.id=event_id)
);

-- Storage policies cannot bypass revocation of an account either.
CREATE POLICY security_storage_active_account ON storage.objects AS RESTRICTIVE
FOR ALL TO authenticated
USING (public.current_app_role() IS NOT NULL)
WITH CHECK (public.current_app_role() IS NOT NULL);

COMMIT;
