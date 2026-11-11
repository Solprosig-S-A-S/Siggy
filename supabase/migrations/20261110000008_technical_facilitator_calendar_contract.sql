BEGIN;
-- Shared facilitator contract consumed by SIGGY and the native calendar.
-- Auth account and facilitator/PILA record are separate identities. The mobile
-- directory uses the same approved accounts and business records as SIGGY.
CREATE OR REPLACE FUNCTION public.get_mobile_calendar_users() RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
  SELECT COALESCE(jsonb_agg(jsonb_build_object(
    'id',a.user_id,'email',u.email,'full_name',COALESCE(f.nombre_completo,NULLIF(a.display_name,''),u.email),
    'role',a.role,'facilitador_id',f.id,'linea_operativa',f.linea_operativa,
    'active',a.active AND COALESCE(f.activo,a.role<>'facilitador_externo'),
    'receives_assignments',f.id IS NOT NULL AND f.activo,
    'reference_hourly_rate',f.tarifa_hora,'avatar_url',p.avatar_url,'phone_number',p.phone_number
  ) ORDER BY COALESCE(f.nombre_completo,a.display_name,u.email)),'[]'::jsonb)
  FROM public.app_user_access a JOIN auth.users u ON u.id=a.user_id
  LEFT JOIN public.facilitadores f ON f.user_id=a.user_id LEFT JOIN public.profiles p ON p.id=a.user_id
  WHERE a.active AND public.current_app_role() IS NOT NULL
    AND (a.user_id=auth.uid() OR (public.current_app_role() IN ('gerencia_general','admin_operaciones','ludica_vivencial','tecnica_higiene') AND (f.id IS NULL OR f.activo)));
$$;
REVOKE ALL ON FUNCTION public.get_mobile_calendar_users() FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.get_mobile_calendar_users() TO authenticated,service_role;

CREATE OR REPLACE FUNCTION public.guard_calendar_compliance_v2() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
  IF TG_OP='UPDATE' AND NEW.assigned_worker_id IS DISTINCT FROM OLD.assigned_worker_id AND NEW.facilitador_id IS NOT DISTINCT FROM OLD.facilitador_id THEN
    SELECT f.id INTO NEW.facilitador_id FROM public.facilitadores f WHERE f.user_id=NEW.assigned_worker_id;
  ELSIF NEW.facilitador_id IS NULL AND NEW.assigned_worker_id IS NOT NULL THEN
    SELECT f.id INTO NEW.facilitador_id FROM public.facilitadores f WHERE f.user_id=NEW.assigned_worker_id;
  END IF;
  IF NEW.assigned_worker_id IS NOT NULL AND NEW.facilitador_id IS NULL THEN RAISE EXCEPTION 'Vincula una ficha real a la cuenta asignada.'; END IF;
  IF NEW.assigned_worker_id IS NOT NULL AND NEW.facilitador_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM public.facilitadores f WHERE f.id=NEW.facilitador_id AND f.user_id=NEW.assigned_worker_id) THEN RAISE EXCEPTION 'La ficha y cuenta del facilitador no corresponden a la misma persona.'; END IF;
  IF TG_OP='UPDATE' AND ROW(NEW.status,NEW.facilitador_id,NEW.assigned_worker_id,NEW.start_time,NEW.end_time)
    IS NOT DISTINCT FROM ROW(OLD.status,OLD.facilitador_id,OLD.assigned_worker_id,OLD.start_time,OLD.end_time) THEN RETURN NEW; END IF;
  IF NEW.status='cancelled' THEN RETURN NEW; END IF;
  IF NEW.facilitador_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM public.facilitadores f WHERE f.id=NEW.facilitador_id AND f.activo) THEN RAISE EXCEPTION 'El facilitador está inactivo. Revisa la asignación.'; END IF;
  IF NEW.status::text IN ('pending','scheduled') THEN RETURN NEW; END IF;
  IF NEW.facilitador_id IS NULL OR NOT EXISTS(SELECT 1 FROM public.facilitadores f WHERE f.id=NEW.facilitador_id AND f.activo AND (NEW.assigned_worker_id IS NULL OR f.user_id=NEW.assigned_worker_id)) THEN RAISE EXCEPTION 'Vincula una ficha activa al facilitador de la actividad.'; END IF;
  IF NOT EXISTS(SELECT 1 FROM public.validaciones_seguridad_social s WHERE s.facilitador_id=NEW.facilitador_id
      AND s.periodo_mes_anio=to_char(NEW.start_time AT TIME ZONE 'America/Bogota','YYYY-MM')
      AND s.verificado_por_operaciones AND NOT s.bloqueado_para_servicio AND COALESCE(trim(s.soporte_pago_url),'')<>'') THEN RAISE EXCEPTION 'Falta PILA verificada del período de la actividad.'; END IF;
  IF NEW.status::text IN ('in_progress','on_site','completed') AND (NEW.start_time AT TIME ZONE 'America/Bogota')::date>(now() AT TIME ZONE 'America/Bogota')::date THEN RAISE EXCEPTION 'No puedes reportar ejecución de una actividad futura.'; END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.guard_calendar_compliance_v2() FROM PUBLIC,anon,authenticated;

CREATE OR REPLACE FUNCTION public.guard_mobile_worker_changes() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
  IF public.current_app_role()='facilitador_externo' THEN
    IF TG_OP<>'UPDATE' OR NOT(COALESCE(OLD.assigned_worker_id=auth.uid(),false) OR COALESCE(auth.uid()=ANY(OLD.co_workers),false)) THEN RAISE EXCEPTION 'Solo puedes informar el estado de actividades asignadas.'; END IF;
    IF (to_jsonb(NEW)-ARRAY['status','updated_at','updated_by']) IS DISTINCT FROM (to_jsonb(OLD)-ARRAY['status','updated_at','updated_by']) OR NEW.status='cancelled' THEN RAISE EXCEPTION 'Coordinación administra fechas, lugares y asignaciones; el facilitador reporta ejecución.'; END IF;
  ELSIF public.current_app_role()='ludica_vivencial' AND NEW.category::text NOT IN ('ludica_arl','pausa_activa') THEN
    RAISE EXCEPTION 'La actividad pertenece a otra línea de servicio.';
  ELSIF public.current_app_role()='tecnica_higiene' AND NEW.category::text NOT IN ('capacitacion','inspeccion','auditoria','reunion_coordinacion','despacho') THEN
    RAISE EXCEPTION 'La actividad pertenece a otra línea de servicio.';
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.guard_mobile_worker_changes() FROM PUBLIC,anon,authenticated;

-- Own work candidates, independent of the currently visible calendar range.
-- Technical hours/rate come from director-approved executions and their original
-- assignment. Ordinary completed visits expose schedule hours for declaration;
-- their rate is explicitly declared for Operations review, never invented.
CREATE OR REPLACE FUNCTION public.get_calendar_facilitator_work_items(p_period text,p_facilitator uuid DEFAULT NULL,p_claim_id text DEFAULT NULL) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public AS $$
DECLARE person uuid;target_user uuid; first_day date; result jsonb;
BEGIN
  IF public.current_app_role() IS NULL THEN RAISE EXCEPTION 'Inicia sesión con acceso aprobado.'; END IF;
  IF p_facilitator IS NOT NULL AND public.current_app_role() NOT IN ('gerencia_general','admin_operaciones') AND NOT EXISTS(SELECT 1 FROM public.facilitadores f WHERE f.id=p_facilitator AND f.user_id=auth.uid()) THEN RAISE EXCEPTION 'Solo Operaciones consulta el trabajo de otros facilitadores.'; END IF;
  SELECT f.id,f.user_id INTO person,target_user FROM public.facilitadores f WHERE (p_facilitator IS NULL AND f.user_id=auth.uid()) OR f.id=p_facilitator;
  IF person IS NULL THEN RAISE EXCEPTION 'Falta vincular tu cuenta con una ficha de facilitador.'; END IF;
  IF p_period IS NULL OR p_period!~'^\d{4}-(0[1-9]|1[0-2])$' THEN RAISE EXCEPTION 'Período inválido.'; END IF;
  first_day:=(p_period||'-01')::date;
  WITH assigned AS (
    SELECT e.*,assignment.item AS technical_assignment,w.payload AS project
    FROM public.calendar_events e LEFT JOIN public.technical_workspaces w ON w.id=e.technical_workspace_id
    LEFT JOIN LATERAL (SELECT a AS item FROM jsonb_array_elements(COALESCE(w.payload->'assignments','[]'::jsonb)) a WHERE a->>'id'=e.technical_assignment_id::text AND a->>'facilitatorId'=person::text) assignment ON true
    WHERE e.assigned_worker_id=target_user OR e.facilitador_id=person
  ), work AS (
    SELECT e.id AS event_id,NULL::text AS execution_id,e.title,e.category::text AS category,e.company_name_snapshot,e.location_address,e.consecutivo_siggy,e.start_time,
      to_char(e.start_time AT TIME ZONE 'America/Bogota','YYYY-MM-DD') AS work_date,to_char(e.start_time AT TIME ZONE 'America/Bogota','HH24:MI') AS start_hour,to_char(e.end_time AT TIME ZONE 'America/Bogota','HH24:MI') AS end_hour,
      EXTRACT(epoch FROM e.end_time-e.start_time)/3600 AS hours,NULL::numeric AS hourly_rate,e.technical_workspace_id,e.technical_assignment_id
    FROM assigned e WHERE e.technical_workspace_id IS NULL AND e.status='completed' AND (e.start_time AT TIME ZONE 'America/Bogota')::date<=(now() AT TIME ZONE 'America/Bogota')::date AND e.start_time>=first_day::timestamp AT TIME ZONE 'America/Bogota' AND e.start_time<(first_day+interval '1 month')::timestamp AT TIME ZONE 'America/Bogota'
    UNION ALL
    SELECT e.id,x->>'id',e.title,e.category::text,e.company_name_snapshot,e.location_address,e.consecutivo_siggy,e.start_time,
      x->>'date','','',NULLIF(x->>'recognizedHours','')::numeric,NULLIF(e.technical_assignment->>'hourlyPay','')::numeric,e.technical_workspace_id,e.technical_assignment_id
    FROM assigned e CROSS JOIN LATERAL jsonb_array_elements(COALESCE(e.project->'executions','[]'::jsonb)) x
    WHERE e.technical_workspace_id IS NOT NULL AND e.technical_assignment IS NOT NULL AND x->>'assignmentId'=e.technical_assignment_id::text AND x->>'review'='approved'
      AND x->>'date'<=to_char(now() AT TIME ZONE 'America/Bogota','YYYY-MM-DD') AND x->>'date'>=first_day::text AND x->>'date'<(first_day+interval '1 month')::date::text AND NULLIF(x->>'recognizedHours','')::numeric>0
  )
  SELECT COALESCE(jsonb_agg(jsonb_build_object(
    'event_id',e.event_id,'evento_id',e.event_id,'technical_execution_id',e.execution_id,'titulo',e.title,'actividad_titulo',e.title,'categoria',e.category,
    'empresa',e.company_name_snapshot,'ubicacion',e.location_address,'consecutivo_siggy',COALESCE(e.consecutivo_siggy,''),
    'fecha',e.work_date,'hora_inicio',e.start_hour,'hora_fin',e.end_hour,'horas',e.hours,'duracion_horas',e.hours,'tarifa_hora',e.hourly_rate,
    'rate_source',CASE WHEN e.technical_workspace_id IS NOT NULL THEN 'technical_assignment' ELSE 'declared_for_review' END,
    'hours_source',CASE WHEN e.technical_workspace_id IS NOT NULL THEN 'recognized' ELSE 'completed_schedule' END,
    'eligible',e.technical_workspace_id IS NULL OR e.hourly_rate IS NOT NULL,
    'technical_workspace_id',e.technical_workspace_id,'technical_assignment_id',e.technical_assignment_id
  ) ORDER BY e.start_time,e.event_id,e.execution_id),'[]'::jsonb) INTO result FROM work e
  WHERE NOT EXISTS(SELECT 1 FROM public.cuentas_cobro_facilitadores c WHERE (c.assigned_worker_id=target_user OR c.facilitador_id IN (person::text,target_user::text)) AND c.id IS DISTINCT FROM p_claim_id AND c.estado NOT IN ('BORRADOR','RECHAZADA')
    AND EXISTS(SELECT 1 FROM jsonb_array_elements(c.detalles_actividades) d WHERE COALESCE(d->>'event_id',d->>'evento_id')=e.event_id::text AND (COALESCE(d->>'technical_execution_id','')='' OR d->>'technical_execution_id'=COALESCE(e.execution_id,''))));
  RETURN result;
END;
$$;
REVOKE ALL ON FUNCTION public.get_calendar_facilitator_work_items(text,uuid,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.get_calendar_facilitator_work_items(text,uuid,text) TO authenticated;
CREATE OR REPLACE FUNCTION public.get_my_calendar_work_items(p_period text) RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$ SELECT public.get_calendar_facilitator_work_items(p_period,NULL,NULL) $$;
REVOKE ALL ON FUNCTION public.get_my_calendar_work_items(text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.get_my_calendar_work_items(text) TO authenticated;

CREATE OR REPLACE FUNCTION public.guard_facilitator_calendar_claim() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE actor_role text;person uuid;item jsonb;candidate jsonb;available jsonb;canonical_items jsonb:='[]'::jsonb;event_id text;unit_key text;hours numeric;rate numeric;expected_hours numeric;honorarios numeric:=0;total_hours numeric:=0;seen text[]:='{}';
BEGIN
  actor_role:=public.current_app_role();
  IF auth.role()='service_role' THEN RETURN CASE WHEN TG_OP='DELETE' THEN OLD ELSE NEW END; END IF;
  IF actor_role IS NULL THEN RAISE EXCEPTION 'No tienes acceso activo.'; END IF;
  IF TG_OP='DELETE' THEN
    IF OLD.estado<>'BORRADOR' THEN RAISE EXCEPTION 'Conserva el historial de la cuenta presentada; borrarla permitiría volver a cobrar el mismo trabajo.'; END IF;
    IF actor_role IN ('gerencia_general','admin_operaciones') OR OLD.assigned_worker_id=auth.uid() OR EXISTS(SELECT 1 FROM public.facilitadores f WHERE f.user_id=auth.uid() AND OLD.facilitador_id IN (f.id::text,auth.uid()::text)) THEN RETURN OLD; END IF;
    RAISE EXCEPTION 'Solo puedes retirar tus propios borradores.';
  END IF;
  IF TG_OP='UPDATE' AND OLD.estado='PAGADA' AND ROW(NEW.estado,NEW.id,NEW.numero_consecutivo,NEW.facilitador_id,NEW.assigned_worker_id,NEW.periodo_mes_anio,NEW.total_horas,NEW.total_honorarios,NEW.total_viaticos,NEW.total_liquidado,NEW.detalles_actividades) IS DISTINCT FROM ROW(OLD.estado,OLD.id,OLD.numero_consecutivo,OLD.facilitador_id,OLD.assigned_worker_id,OLD.periodo_mes_anio,OLD.total_horas,OLD.total_honorarios,OLD.total_viaticos,OLD.total_liquidado,OLD.detalles_actividades) THEN RAISE EXCEPTION 'La cuenta pagada conserva su estado, trabajo y valores; registra una corrección contable separada.'; END IF;
  IF NEW.estado='PAGADA' AND (TG_OP='INSERT' OR OLD.estado NOT IN ('APROBADA','PAGADA')) THEN RAISE EXCEPTION 'Aprueba la cuenta antes de registrar su pago.'; END IF;
  IF actor_role IN ('gerencia_general','admin_operaciones') THEN RETURN NEW; END IF;
  SELECT f.id INTO person FROM public.facilitadores f WHERE f.user_id=auth.uid() AND f.activo;
  IF person IS NULL THEN RAISE EXCEPTION 'La ficha del facilitador no está activa.'; END IF;
  IF NEW.assigned_worker_id IS DISTINCT FROM auth.uid() OR NEW.facilitador_id NOT IN (person::text,auth.uid()::text) THEN RAISE EXCEPTION 'Solo puedes presentar tu propia cuenta de cobro.'; END IF;
  IF NEW.estado NOT IN ('BORRADOR','RADICADA') THEN RAISE EXCEPTION 'La revisión y el pago corresponden a Operaciones.'; END IF;
  IF TG_OP='UPDATE' AND OLD.estado NOT IN ('BORRADOR','DEVUELTA','REQUIERE_DETALLES') THEN RAISE EXCEPTION 'La cuenta ya fue presentada; conserva su revisión.'; END IF;
  NEW.facilitador_id:=person::text;
  NEW.revisado_por:=NULL;NEW.revisado_por_id:=NULL;NEW.fecha_revision:=NULL;
  PERFORM pg_advisory_xact_lock(hashtextextended(auth.uid()::text||':calendar_claim',8));
  available:=public.get_calendar_facilitator_work_items(NEW.periodo_mes_anio,person,NEW.id);
  FOR item IN SELECT value FROM jsonb_array_elements(COALESCE(NEW.detalles_actividades,'[]'::jsonb)) LOOP
    event_id:=COALESCE(item->>'event_id',item->>'evento_id');
    unit_key:=event_id||':'||COALESCE(item->>'technical_execution_id','');
    IF event_id IS NULL OR unit_key=ANY(seen) THEN RAISE EXCEPTION 'Cada actividad debe tener una referencia única del calendario.'; END IF;
    seen:=array_append(seen,unit_key);
    SELECT value INTO candidate FROM jsonb_array_elements(available) WHERE value->>'event_id'=event_id AND COALESCE(value->>'technical_execution_id','')=COALESCE(item->>'technical_execution_id','');
    IF candidate IS NULL OR candidate->>'eligible'<>'true' THEN RAISE EXCEPTION 'La actividad no tiene trabajo propio reconocido o una visita completada disponible.'; END IF;
    hours:=COALESCE(NULLIF(item->>'horas','')::numeric,NULLIF(item->>'duracion_horas','')::numeric);rate:=NULLIF(item->>'tarifa_hora','')::numeric;
    expected_hours:=(candidate->>'horas')::numeric;
    IF hours IS NULL OR rate IS NULL OR hours<=0 OR rate<0 OR rate>1000000000 OR abs(hours-expected_hours)>0.0001 THEN RAISE EXCEPTION 'Revisa horas y tarifa contra la actividad del calendario.'; END IF;
    IF candidate->>'rate_source'='technical_assignment' AND abs(rate-(candidate->>'tarifa_hora')::numeric)>0.0001 THEN RAISE EXCEPTION 'Conserva la tarifa pactada de la asignación técnica.'; END IF;
    IF abs(COALESCE(NULLIF(item->>'subtotal','')::numeric,-1)-hours*rate)>0.01 THEN RAISE EXCEPTION 'El subtotal no corresponde a las horas y tarifa declaradas.'; END IF;
    IF EXISTS(SELECT 1 FROM public.cuentas_cobro_facilitadores c WHERE c.id<>NEW.id AND (c.assigned_worker_id=auth.uid() OR c.facilitador_id IN (person::text,auth.uid()::text)) AND c.estado NOT IN ('BORRADOR','RECHAZADA') AND EXISTS(SELECT 1 FROM jsonb_array_elements(c.detalles_actividades) d WHERE COALESCE(d->>'event_id',d->>'evento_id')=event_id AND (COALESCE(d->>'technical_execution_id','')='' OR d->>'technical_execution_id'=COALESCE(item->>'technical_execution_id','')))) THEN RAISE EXCEPTION 'La actividad ya figura en otra cuenta presentada, incluso si pertenece a otro período.'; END IF;
    total_hours:=total_hours+hours;honorarios:=honorarios+hours*rate;
    canonical_items:=canonical_items||jsonb_build_array(item||candidate||jsonb_build_object('tarifa_hora',rate,'subtotal',hours*rate));
  END LOOP;
  IF NEW.estado='RADICADA' AND cardinality(seen)=0 THEN RAISE EXCEPTION 'Selecciona actividades propias antes de radicar.'; END IF;
  IF NEW.total_viaticos<0 OR abs(NEW.total_horas-total_hours)>0.0001 OR abs(NEW.total_honorarios-honorarios)>0.01 OR abs(NEW.total_liquidado-(honorarios+NEW.total_viaticos))>0.01 THEN RAISE EXCEPTION 'Revisa los totales de la cuenta de cobro.'; END IF;
  NEW.detalles_actividades:=canonical_items;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.guard_facilitator_calendar_claim() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER guard_facilitator_calendar_claim BEFORE INSERT OR UPDATE OR DELETE ON public.cuentas_cobro_facilitadores FOR EACH ROW EXECUTE FUNCTION public.guard_facilitator_calendar_claim();

-- Custody is tied to the same real facilitator and assigned visit. Broad legacy
-- authenticated policies must not let a worker alter another person's assets.
ALTER TABLE public.inventario_tecnologico ALTER COLUMN creado_por DROP DEFAULT;
ALTER TABLE public.custodia_dispositivos ALTER COLUMN autorizado_por DROP DEFAULT;
CREATE OR REPLACE FUNCTION public.guard_calendar_asset_custody() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE manager boolean;person record;visit record;actor_name text;asset record;
BEGIN
  IF auth.role()='service_role' THEN RETURN CASE WHEN TG_OP='DELETE' THEN OLD ELSE NEW END; END IF;
  IF public.current_app_role() IS NULL THEN RAISE EXCEPTION 'Tu acceso no está activo.'; END IF;
  manager:=public.current_app_role() IN ('gerencia_general','admin_operaciones');
  IF TG_OP='DELETE' THEN RAISE EXCEPTION 'Conserva el historial de custodia; registra la devolución o novedad.'; END IF;
  IF TG_OP='UPDATE' THEN
    IF NOT manager AND (OLD.assigned_worker_id IS DISTINCT FROM auth.uid() OR (to_jsonb(NEW)-ARRAY['estado_prestamo','bateria_retorno_pct','observaciones_retorno','foto_estado_retorno_url','fecha_devolucion_real','actualizado_en']) IS DISTINCT FROM (to_jsonb(OLD)-ARRAY['estado_prestamo','bateria_retorno_pct','observaciones_retorno','foto_estado_retorno_url','fecha_devolucion_real','actualizado_en'])) THEN RAISE EXCEPTION 'Solo puedes registrar la devolución de tu propio préstamo.'; END IF;
    IF ROW(NEW.dispositivo_id,NEW.facilitador_id,NEW.assigned_worker_id,NEW.evento_calendario_id) IS DISTINCT FROM ROW(OLD.dispositivo_id,OLD.facilitador_id,OLD.assigned_worker_id,OLD.evento_calendario_id) THEN RAISE EXCEPTION 'Conserva la persona, visita y activo originales del préstamo.'; END IF;
    IF OLD.estado_prestamo IN ('RETORNADO','INCIDENCIA') AND NOT manager THEN RAISE EXCEPTION 'El préstamo ya está cerrado.'; END IF;
    IF NOT manager AND NEW.estado_prestamo NOT IN ('RETORNADO','INCIDENCIA') THEN RAISE EXCEPTION 'Operaciones administra la salida y reserva del equipo.'; END IF;
    IF NEW.estado_prestamo IN ('RETORNADO','INCIDENCIA') AND OLD.estado_prestamo NOT IN ('RETORNADO','INCIDENCIA') THEN NEW.fecha_devolucion_real:=now(); END IF;
    RETURN NEW;
  END IF;
  SELECT f.id,f.user_id,f.nombre_completo INTO person FROM public.facilitadores f WHERE f.activo AND (f.id::text=NEW.facilitador_id OR f.user_id=NEW.assigned_worker_id);
  IF person.id IS NULL OR person.user_id IS NULL OR (NEW.assigned_worker_id IS NOT NULL AND NEW.assigned_worker_id<>person.user_id) OR (NEW.facilitador_id IS NOT NULL AND NEW.facilitador_id NOT IN (person.id::text,person.user_id::text)) THEN RAISE EXCEPTION 'Vincula la custodia a una ficha y cuenta reales del facilitador.'; END IF;
  IF NOT manager AND person.user_id<>auth.uid() THEN RAISE EXCEPTION 'Solo puedes retirar equipos para tus propias visitas.'; END IF;
  IF NOT manager AND NEW.evento_calendario_id IS NULL THEN RAISE EXCEPTION 'Selecciona una visita asignada del calendario.'; END IF;
  IF NEW.evento_calendario_id IS NOT NULL THEN
    SELECT * INTO visit FROM public.calendar_events WHERE id=NEW.evento_calendario_id;
    IF visit.id IS NULL OR visit.status='cancelled' OR NOT(COALESCE(visit.assigned_worker_id=person.user_id,false) OR COALESCE(person.user_id=ANY(visit.co_workers),false)) THEN RAISE EXCEPTION 'La visita debe estar activa y asignada al facilitador.'; END IF;
    NEW.empresa_cliente:=visit.company_name_snapshot;NEW.consecutivo_siggy:=visit.consecutivo_siggy;
  END IF;
  IF NEW.estado_prestamo NOT IN ('RESERVADO','DESPACHADO','EN_USO') THEN RAISE EXCEPTION 'Registra primero la salida o reserva del equipo.'; END IF;
  SELECT id,estado_operativo INTO asset FROM public.inventario_tecnologico WHERE id=NEW.dispositivo_id FOR UPDATE;
  IF asset.id IS NULL OR asset.estado_operativo<>'DISPONIBLE' OR EXISTS(SELECT 1 FROM public.custodia_dispositivos c WHERE c.dispositivo_id=NEW.dispositivo_id AND c.estado_prestamo IN ('RESERVADO','DESPACHADO','EN_USO')) THEN RAISE EXCEPTION 'El equipo ya está reservado, prestado o fuera de servicio.'; END IF;
  NEW.facilitador_id:=person.id::text;NEW.assigned_worker_id:=person.user_id;NEW.facilitador_nombre:=person.nombre_completo;
  SELECT COALESCE(NULLIF(a.display_name,''),f.nombre_completo,u.email) INTO actor_name FROM public.app_user_access a JOIN auth.users u ON u.id=a.user_id LEFT JOIN public.facilitadores f ON f.user_id=a.user_id WHERE a.user_id=auth.uid();
  NEW.autorizado_por:=CASE WHEN manager THEN actor_name ELSE NULL END;NEW.fecha_prestamo:=now();NEW.fecha_devolucion_real:=NULL;
  RETURN NEW;
END;
$$;
CREATE TRIGGER aa_guard_calendar_asset_custody BEFORE INSERT OR UPDATE OR DELETE ON public.custodia_dispositivos FOR EACH ROW EXECUTE FUNCTION public.guard_calendar_asset_custody();
CREATE OR REPLACE FUNCTION public.guard_calendar_asset_changes() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
  IF auth.role()='service_role' OR pg_trigger_depth()>1 THEN RETURN CASE WHEN TG_OP='DELETE' THEN OLD ELSE NEW END; END IF;
  IF public.current_app_role() IN ('gerencia_general','admin_operaciones') THEN RETURN CASE WHEN TG_OP='DELETE' THEN OLD ELSE NEW END; END IF;
  IF public.current_app_role() IS NULL OR TG_OP<>'UPDATE' THEN RAISE EXCEPTION 'Operaciones administra el inventario.'; END IF;
  IF NOT EXISTS(SELECT 1 FROM public.facilitadores f WHERE f.user_id=auth.uid() AND f.id::text=OLD.custodio_actual_id) OR (to_jsonb(NEW)-ARRAY['nivel_bateria_pct','ultimo_check_in','actualizado_en']) IS DISTINCT FROM (to_jsonb(OLD)-ARRAY['nivel_bateria_pct','ultimo_check_in','actualizado_en']) THEN RAISE EXCEPTION 'Solo puedes actualizar la batería de tu equipo en custodia.'; END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER aa_guard_calendar_asset_changes BEFORE INSERT OR UPDATE OR DELETE ON public.inventario_tecnologico FOR EACH ROW EXECUTE FUNCTION public.guard_calendar_asset_changes();
REVOKE ALL ON FUNCTION public.guard_calendar_asset_custody(),public.guard_calendar_asset_changes() FROM PUBLIC,anon,authenticated;
DROP POLICY IF EXISTS inv_tech_read_auth ON public.inventario_tecnologico;
DROP POLICY IF EXISTS inv_tech_write_auth ON public.inventario_tecnologico;
CREATE POLICY inv_tech_read_auth ON public.inventario_tecnologico FOR SELECT TO authenticated USING(public.current_app_role() IS NOT NULL);
CREATE POLICY inv_tech_write_auth ON public.inventario_tecnologico FOR ALL TO authenticated USING(public.current_app_role() IN ('gerencia_general','admin_operaciones') OR (public.current_app_role() IS NOT NULL AND custodio_actual_id IN (SELECT id::text FROM public.facilitadores WHERE user_id=auth.uid()))) WITH CHECK(public.current_app_role() IN ('gerencia_general','admin_operaciones') OR (public.current_app_role() IS NOT NULL AND custodio_actual_id IN (SELECT id::text FROM public.facilitadores WHERE user_id=auth.uid())));
DROP POLICY IF EXISTS custodia_read_auth ON public.custodia_dispositivos;
DROP POLICY IF EXISTS custodia_write_auth ON public.custodia_dispositivos;
CREATE POLICY custodia_read_auth ON public.custodia_dispositivos FOR SELECT TO authenticated USING(public.current_app_role() IN ('gerencia_general','admin_operaciones') OR (public.current_app_role() IS NOT NULL AND assigned_worker_id=auth.uid()));
CREATE POLICY custodia_write_auth ON public.custodia_dispositivos FOR ALL TO authenticated USING(public.current_app_role() IN ('gerencia_general','admin_operaciones') OR (public.current_app_role() IS NOT NULL AND assigned_worker_id=auth.uid())) WITH CHECK(public.current_app_role() IN ('gerencia_general','admin_operaciones') OR (public.current_app_role() IS NOT NULL AND assigned_worker_id=auth.uid()));

-- A later legacy migration reopened signed documents publicly and the old
-- restrictive boundary prevented a worker from uploading their own claim. Both
-- web and Flutter now keep private references, including DOCX technical files.
UPDATE storage.buckets SET public=false WHERE id IN ('documentos-firmados','auditoria-operaciones');
UPDATE storage.buckets SET allowed_mime_types=array_append(allowed_mime_types,'application/vnd.openxmlformats-officedocument.wordprocessingml.document')
  WHERE id IN ('documentos-firmados','auditoria-operaciones') AND allowed_mime_types IS NOT NULL AND NOT('application/vnd.openxmlformats-officedocument.wordprocessingml.document'=ANY(allowed_mime_types));
DROP POLICY IF EXISTS documentos_firmados_universal_select ON storage.objects;
DROP POLICY IF EXISTS documentos_firmados_universal_insert ON storage.objects;
DROP POLICY IF EXISTS documentos_firmados_universal_update ON storage.objects;
CREATE OR REPLACE FUNCTION public.can_access_calendar_file(p_bucket text,p_name text,p_write boolean DEFAULT false) RETURNS boolean
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public AS $$
DECLARE actor_role text;project jsonb;own_path boolean;assigned boolean;
BEGIN
  IF p_bucket NOT IN ('auditoria-operaciones','documentos-firmados','propuestas-pdf','dinamicas-galeria') THEN RETURN true; END IF;
  actor_role:=public.current_app_role();IF actor_role IS NULL THEN RETURN false; END IF;
  own_path:=split_part(p_name,'/',1)=auth.uid()::text;
  IF p_bucket IN ('auditoria-operaciones','documentos-firmados') AND split_part(p_name,'/',2)='technical' THEN
    IF split_part(p_name,'/',3)!~*'^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$' THEN RETURN false; END IF;
    SELECT payload INTO project FROM public.technical_workspaces WHERE id=split_part(p_name,'/',3)::uuid;
    IF project IS NULL THEN RETURN false; END IF;
    assigned:=actor_role IN ('gerencia_general','admin_operaciones','tecnica_higiene') OR EXISTS(SELECT 1 FROM jsonb_array_elements(project->'assignments') a JOIN public.facilitadores f ON f.id::text=a->>'facilitatorId' WHERE f.user_id=auth.uid());
    RETURN assigned AND CASE WHEN p_write THEN own_path ELSE own_path OR actor_role IN ('gerencia_general','admin_operaciones','tecnica_higiene') END;
  END IF;
  IF p_bucket='documentos-firmados' THEN RETURN actor_role IN ('gerencia_general','admin_operaciones') OR own_path; END IF;
  RETURN actor_role IN ('gerencia_general','admin_operaciones','ludica_vivencial','tecnica_higiene') OR (actor_role='facilitador_externo' AND p_bucket IN ('auditoria-operaciones','dinamicas-galeria') AND own_path);
END;
$$;
REVOKE ALL ON FUNCTION public.can_access_calendar_file(text,text,boolean) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.can_access_calendar_file(text,text,boolean) TO anon,authenticated,service_role;
DROP POLICY IF EXISTS app_bucket_boundary ON storage.objects;
CREATE POLICY app_bucket_boundary ON storage.objects AS RESTRICTIVE FOR ALL TO public USING(public.can_access_calendar_file(bucket_id,name,false)) WITH CHECK(public.can_access_calendar_file(bucket_id,name,true));
CREATE POLICY calendar_private_files_read ON storage.objects FOR SELECT TO authenticated USING(bucket_id IN ('documentos-firmados','auditoria-operaciones') AND public.can_access_calendar_file(bucket_id,name,false));
CREATE POLICY calendar_private_files_insert ON storage.objects FOR INSERT TO authenticated WITH CHECK(bucket_id IN ('documentos-firmados','auditoria-operaciones') AND public.can_access_calendar_file(bucket_id,name,true));
-- Each technical attachment has a new object key. Preserve submitted versions;
-- replacing a document must upload a new object rather than mutate its history.
CREATE POLICY calendar_technical_files_immutable_update ON storage.objects AS RESTRICTIVE FOR UPDATE TO authenticated USING(bucket_id NOT IN ('documentos-firmados','auditoria-operaciones') OR split_part(name,'/',2)<>'technical') WITH CHECK(bucket_id NOT IN ('documentos-firmados','auditoria-operaciones') OR split_part(name,'/',2)<>'technical');
CREATE POLICY calendar_technical_files_immutable_delete ON storage.objects AS RESTRICTIVE FOR DELETE TO authenticated USING(bucket_id NOT IN ('documentos-firmados','auditoria-operaciones') OR split_part(name,'/',2)<>'technical');
COMMIT;
