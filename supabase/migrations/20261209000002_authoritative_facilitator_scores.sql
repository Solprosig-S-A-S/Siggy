BEGIN;

DROP FUNCTION public.update_facilitator_score_snapshot(uuid,integer,text);

DROP POLICY fac_eval_log_select ON public.facilitador_evaluaciones_log;
CREATE POLICY fac_eval_log_select ON public.facilitador_evaluaciones_log FOR SELECT TO authenticated
  USING (public.current_app_role() IN ('gerencia_general','admin_operaciones') OR
    (public.current_app_role()='facilitador_externo' AND EXISTS (
      SELECT 1 FROM public.facilitadores f WHERE f.id=facilitador_id AND f.user_id=auth.uid() AND f.activo)));

DROP POLICY fac_eval_log_insert ON public.facilitador_evaluaciones_log;
CREATE POLICY fac_eval_log_insert ON public.facilitador_evaluaciones_log FOR INSERT TO authenticated
  WITH CHECK (public.current_app_role() IN ('gerencia_general','admin_operaciones') AND registrado_por=auth.uid());

CREATE FUNCTION public.set_facilitator_evaluation_author() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
  IF COALESCE(public.current_app_role(),'') NOT IN ('gerencia_general','admin_operaciones') THEN
    RAISE EXCEPTION 'Solo Dirección y Operaciones pueden registrar evaluaciones.';
  END IF;
  SELECT display_name INTO NEW.registrado_por_nombre FROM public.app_user_access WHERE user_id=auth.uid() AND active;
  NEW.registrado_por:=auth.uid();
  NEW.periodo:=to_char(statement_timestamp() AT TIME ZONE 'America/Bogota','YYYY-MM');
  NEW.creado_en:=statement_timestamp();
  NEW.puntos:=CASE WHEN NEW.tipo IN ('INCUMPLIMIENTO','NO_CONFORMIDAD') THEN -abs(NEW.puntos)
    WHEN NEW.tipo IN ('POSITIVO','SATISFACCION') THEN abs(NEW.puntos) ELSE NEW.puntos END;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.set_facilitator_evaluation_author() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER set_facilitator_evaluation_author BEFORE INSERT ON public.facilitador_evaluaciones_log
FOR EACH ROW EXECUTE FUNCTION public.set_facilitator_evaluation_author();

CREATE FUNCTION public.get_facilitator_scores(p_facilitator uuid DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public AS $$
DECLARE
  actor_role text := public.current_app_role();
  today date := (statement_timestamp() AT TIME ZONE 'America/Bogota')::date;
  finance boolean := actor_role IN ('gerencia_general','admin_operaciones');
BEGIN
  IF COALESCE(actor_role,'') NOT IN ('gerencia_general','admin_operaciones','ludica_vivencial','tecnica_higiene') THEN
    RAISE EXCEPTION 'Tu cuenta no puede consultar el desempeño de facilitadores.';
  END IF;
  RETURN (
    SELECT COALESCE(jsonb_agg(jsonb_build_object('facilitatorId',f.id,'score',result.score,
      'level',CASE WHEN result.score>=90 THEN 'DESTACADO' WHEN result.score>=75 THEN 'CONFIABLE'
        WHEN result.score>=60 THEN 'EN_DESARROLLO' ELSE 'EN_OBSERVACION' END,
      'basePoints',55,'breakdown',CASE WHEN finance THEN result.breakdown ELSE '[]'::jsonb END)), '[]'::jsonb)
    FROM public.facilitadores f
    LEFT JOIN public.app_user_access a ON a.user_id=f.user_id AND a.active
    LEFT JOIN public.validaciones_seguridad_social p ON p.facilitador_id=f.id AND p.periodo_mes_anio=to_char(today,'YYYY-MM')
    CROSS JOIN LATERAL (
      SELECT count(*) FILTER(WHERE e.status='completed') AS completed,
        count(*) FILTER(WHERE (e.start_time AT TIME ZONE 'America/Bogota')::date>=today) AS upcoming,
        count(*) FILTER(WHERE (e.start_time AT TIME ZONE 'America/Bogota')::date<today AND e.status<>'completed') AS overdue,
        count(*) FILTER(WHERE (e.start_time AT TIME ZONE 'America/Bogota')::date>=today AND
          (e.latitude IS NULL OR e.longitude IS NULL OR abs(e.latitude)>90 OR abs(e.longitude)>180)) AS missing_gps
      FROM public.calendar_events e WHERE e.status<>'cancelled'
        AND (e.facilitador_id=f.id OR e.assigned_worker_id IN (f.id,f.user_id))
    ) visits
    CROSS JOIN LATERAL (
      SELECT count(*) FILTER(WHERE c.estado IN ('APROBADA','PAGADA')) AS approved,
        count(*) FILTER(WHERE c.estado IN ('DEVUELTA','REQUIERE_DETALLES','RECHAZADA')) AS returned
      FROM public.cuentas_cobro_facilitadores c
      WHERE c.facilitador_id IN (f.id::text,f.user_id::text) OR c.assigned_worker_id=f.user_id
    ) bills
    CROSS JOIN LATERAL (
      SELECT COALESCE(sum(l.puntos),0) AS points FROM public.facilitador_evaluaciones_log l WHERE l.facilitador_id=f.id
    ) history
    CROSS JOIN LATERAL (
      SELECT greatest(0,least(100,55+sum(factor.points)))::integer AS score,
        jsonb_agg(jsonb_build_object('label',factor.label,'points',factor.points,
          'tone',CASE WHEN factor.points>0 THEN 'positive' ELSE 'negative' END,'detail','') ORDER BY factor.ordinal)
          FILTER(WHERE factor.points<>0) AS breakdown
      FROM (VALUES
        (1,'Cuenta vinculada y activa',CASE WHEN a.user_id IS NOT NULL THEN 6 ELSE -6 END),
        (2,'PILA del período actual',CASE WHEN p.verificado_por_operaciones AND NOT p.bloqueado_para_servicio
          AND btrim(p.numero_planilla_pila)<>'' AND upper(btrim(p.numero_planilla_pila)) NOT LIKE 'PENDIENTE%'
          THEN 12 WHEN visits.upcoming>0 THEN -12 ELSE -4 END),
        (3,'Ficha bancaria, tributaria y de afiliaciones',CASE WHEN f.banco_nombre<>'' AND f.numero_cuenta_bancaria<>''
          AND f.rut_numero<>'' AND COALESCE(NULLIF(f.eps_nombre,''),p.eps_afiliada,'')<>''
          AND COALESCE(NULLIF(f.arl_nombre,''),p.arl_afiliada,'')<>'' AND f.afp_nombre<>'' THEN 7 ELSE -3 END),
        (4,'Actividades completadas',least(20,visits.completed*4)),
        (5,'Actividades pasadas sin cerrar',-least(25,visits.overdue*10)),
        (6,'Actividades próximas sin GPS',-least(6,visits.missing_gps*2)),
        (7,'Cuentas aprobadas o pagadas',least(10,bills.approved*5)),
        (8,'Cuentas devueltas o rechazadas',-least(24,bills.returned*8)),
        (9,'Historial de méritos y hallazgos',history.points)
      ) AS factor(ordinal,label,points)
    ) result
    WHERE f.activo AND (p_facilitator IS NULL OR f.id=p_facilitator)
  );
END;
$$;
REVOKE ALL ON FUNCTION public.get_facilitator_scores(uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.get_facilitator_scores(uuid) TO authenticated;

COMMIT;
