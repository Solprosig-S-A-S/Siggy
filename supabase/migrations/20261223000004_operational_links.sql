BEGIN;
-- Each catalogue belongs to one operating line. Changes never alter a quote.
CREATE TABLE public.line_agreements(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 line text NOT NULL CHECK(line IN ('LUDICA_VIVENCIAL','TECNICA_HIGIENE')),
 kind text NOT NULL CHECK(kind IN ('personal','material','transporte','hospedaje','otro')),
 label text NOT NULL CHECK(length(label) BETWEEN 1 AND 150),
 company text NOT NULL DEFAULT '' CHECK(length(company)<=80),
 agreement text NOT NULL DEFAULT '' CHECK(length(agreement)<=100),
 supplier text NOT NULL DEFAULT '' CHECK(length(supplier)<=120),
 amount bigint NOT NULL CHECK(amount BETWEEN 1 AND 9999999999),
 valid_from date NOT NULL, valid_until date CHECK(valid_until>=valid_from),
 revision int NOT NULL DEFAULT 1, active boolean NOT NULL DEFAULT true,
 author uuid NOT NULL, changed_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE UNIQUE INDEX line_agreement_name ON public.line_agreements(line,kind,lower(label),lower(company),lower(agreement),lower(supplier),valid_from) WHERE active;
ALTER TABLE public.line_agreements ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.line_agreements FROM PUBLIC,anon,authenticated;

CREATE FUNCTION public.line_agreement_prices(p_line text,p_change jsonb DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE today date:=(now() AT TIME ZONE 'America/Bogota')::date;
 manager boolean:=coalesce(public.current_app_role() IN ('gerencia_general','admin_operaciones'),false);
 oldrow public.line_agreements; item public.line_agreements;
BEGIN
 IF auth.uid() IS NULL OR p_line IS NULL OR p_line NOT IN ('LUDICA_VIVENCIAL','TECNICA_HIGIENE')
 OR public.app_can_use_line(p_line) IS NOT TRUE THEN RAISE EXCEPTION 'Línea no autorizada.'; END IF;
 IF p_change IS NOT NULL THEN
   IF NOT manager THEN RAISE EXCEPTION 'Solo Dirección y Operaciones publican precios compartidos.'; END IF;
   IF p_change->>'id' IS NOT NULL THEN
     SELECT * INTO oldrow FROM public.line_agreements WHERE id=(p_change->>'id')::uuid AND line=p_line AND active FOR UPDATE;
     IF NOT FOUND OR oldrow.revision IS DISTINCT FROM (p_change->>'revision')::int THEN RAISE EXCEPTION 'El precio cambió. Actualiza la lista.'; END IF;
   END IF;
   IF p_change->>'action'='retire' AND oldrow.id IS NOT NULL THEN
     UPDATE public.line_agreements SET active=false,author=auth.uid(),changed_at=clock_timestamp(),revision=revision+1 WHERE id=oldrow.id;
   ELSIF p_change->>'action'='save' THEN
     IF coalesce(p_change->>'amount','') !~ '^[1-9][0-9]{0,9}$' THEN RAISE EXCEPTION 'Usa pesos enteros positivos.'; END IF;
     item:=jsonb_populate_record(null::public.line_agreements,p_change);
     IF NOT isfinite(item.valid_from) OR item.valid_until<item.valid_from OR NOT isfinite(item.valid_until)
     THEN RAISE EXCEPTION 'Revisa la vigencia.'; END IF;
     IF oldrow.id IS NOT NULL THEN
       UPDATE public.line_agreements SET active=false WHERE id=oldrow.id;
     END IF;
     INSERT INTO public.line_agreements(line,kind,label,amount,company,agreement,supplier,valid_from,valid_until,author,revision)
       VALUES(p_line,item.kind,trim(item.label),item.amount,trim(coalesce(item.company,'')),trim(coalesce(item.agreement,'')),
       trim(coalesce(item.supplier,'')),item.valid_from,item.valid_until,auth.uid(),coalesce(oldrow.revision,0)+1);
   ELSE RAISE EXCEPTION 'Acción no válida.'; END IF;
 END IF;
 RETURN jsonb_build_object('manage',manager,'rows',(SELECT coalesce(jsonb_agg((to_jsonb(a)-'author')||
   jsonb_build_object('current',today BETWEEN valid_from AND coalesce(valid_until,today)) ORDER BY lower(label),valid_from DESC),'[]')
   FROM public.line_agreements a WHERE a.line=p_line AND active AND (manager OR today BETWEEN valid_from AND coalesce(valid_until,today))));
EXCEPTION WHEN unique_violation THEN RAISE EXCEPTION 'Ya hay una tarifa con esa vigencia. Edita la existente.';
END $$;

-- Keep the technical assignment authority in the workspace, never in a Lúdica visit.
CREATE FUNCTION public.check_plan_line_people() RETURNS trigger LANGUAGE plpgsql SET search_path='' AS $$
DECLARE target text; prev jsonb; item jsonb;
BEGIN
 SELECT CASE WHEN linea_operativa::text='LUDICA_VIVENCIAL' THEN 'LUDICA_VIVENCIAL' ELSE 'TECNICA_HIGIENE' END
 INTO target FROM public.cotizaciones WHERE id=NEW.quote_id;
 SELECT items INTO prev FROM public.line_plan_versions WHERE quote_id=NEW.quote_id ORDER BY revision DESC LIMIT 1;
 FOR item IN SELECT value FROM jsonb_array_elements(NEW.items) WHERE value->>'person'<>''
 LOOP
   IF NOT EXISTS(SELECT FROM public.facilitadores f WHERE f.id::text=item->>'person' AND f.activo AND f.linea_operativa::text IN (target,'MIXTA'))
     AND NOT EXISTS(SELECT FROM jsonb_array_elements(prev) r WHERE r=item)
   THEN RAISE EXCEPTION 'El responsable debe estar activo en esta línea o en ambas.'; END IF;
   IF target='TECNICA_HIGIENE' AND item->>'kind'='personal' AND NOT EXISTS(
      SELECT FROM jsonb_array_elements(prev) r WHERE r->>'kind'='personal' AND r->>'person'=item->>'person')
   THEN RAISE EXCEPTION 'Asigna consultores en la orden y el PDT de Técnica.'; END IF;
 END LOOP;
 RETURN NEW;
END $$;
CREATE TRIGGER check_plan_line_people BEFORE INSERT ON public.line_plan_versions FOR EACH ROW EXECUTE FUNCTION public.check_plan_line_people();
REVOKE ALL ON FUNCTION public.check_plan_line_people() FROM PUBLIC,anon,authenticated;

-- Publish against all scheduled slots, even when two supervisors work on different visits.
ALTER FUNCTION public.field_plan_budget(public.calendar_events,boolean) RENAME TO field_plan_budget_one_visit;
REVOKE ALL ON FUNCTION public.field_plan_budget_one_visit(public.calendar_events,boolean) FROM PUBLIC,anon,authenticated;
CREATE FUNCTION public.field_plan_budget(ev public.calendar_events,lock_quote boolean)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE b jsonb; visits jsonb;
BEGIN
 b:=public.field_plan_budget_one_visit(ev,lock_quote);
 IF b IS NULL OR ev.technical_workspace_id IS NOT NULL OR NOT EXISTS(
   SELECT FROM public.cotizaciones WHERE id=(b->>'quote')::uuid AND linea_operativa::text='LUDICA_VIVENCIAL')
 THEN RETURN b; END IF;
 SELECT jsonb_agg(jsonb_build_object('id',e.id,'worker',f.user_id,'capacity',least(1440,floor(extract(epoch from (e.end_time-e.start_time))/60)),
   'start',e.start_time,'finished',e.status::text='completed','minutes',p.minutes,'travel',p.travel_estimate,'rate',p.hourly_rate)
   ORDER BY e.start_time,e.id,f.user_id)
 INTO visits FROM public.cotizaciones q JOIN public.calendar_events e ON e.cotizacion_id=q.id OR
  (e.cotizacion_id IS NULL AND e.consecutivo_siggy=q.codigo_consecutivo AND nullif(trim(q.codigo_consecutivo),'') IS NOT NULL
    AND NOT EXISTS(SELECT FROM public.cotizaciones q2 WHERE q2.codigo_consecutivo=q.codigo_consecutivo AND q2.id<>q.id))
 JOIN public.facilitadores f ON f.activo AND f.linea_operativa::text IN ('LUDICA_VIVENCIAL','MIXTA')
   AND (e.assigned_worker_id=f.user_id OR f.user_id=ANY(e.co_workers) OR (e.assigned_worker_id IS NULL AND e.facilitador_id=f.id))
 JOIN public.app_user_access a ON a.active AND a.user_id=f.user_id
 LEFT JOIN public.field_plans p ON p.event_id=e.id AND p.worker_id=f.user_id AND p.invalidated_at IS NULL
 WHERE q.id=(b->>'quote')::uuid AND e.technical_workspace_id IS NULL AND e.status::text NOT IN ('cancelled','canceled')
   AND public.field_member(e,f.user_id,f.id,true);
 RETURN b||jsonb_build_object('event',ev.id,'visits',coalesce(visits,'[]'));
END $$;
REVOKE ALL ON FUNCTION public.field_plan_budget(public.calendar_events,boolean) FROM PUBLIC,anon,authenticated;

CREATE FUNCTION public.guard_field_line() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE ev public.calendar_events; line text;
BEGIN
 IF NEW.invalidated_at IS NOT NULL THEN RETURN NEW; END IF;
 SELECT * INTO ev FROM public.calendar_events WHERE id=NEW.event_id;
 SELECT q.linea_operativa::text INTO line FROM public.cotizaciones q
 WHERE q.id=ev.cotizacion_id OR (ev.cotizacion_id IS NULL AND nullif(trim(ev.consecutivo_siggy),'') IS NOT NULL AND q.codigo_consecutivo=ev.consecutivo_siggy);
 IF ev.technical_workspace_id IS NOT NULL OR line IN ('TECNICA_HIGIENE','MIXTA')
 THEN RAISE EXCEPTION 'Publica las asignaciones de Técnica desde el PDT.'; END IF;
 IF line='LUDICA_VIVENCIAL' AND NOT EXISTS (SELECT FROM public.facilitadores f
   WHERE f.user_id=NEW.worker_id AND f.activo AND f.linea_operativa::text IN ('LUDICA_VIVENCIAL','MIXTA')
   AND public.field_member(ev,f.user_id,f.id,true))
 THEN RAISE EXCEPTION 'Selecciona personal de Lúdica o mixto.'; END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.guard_field_line() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER guard_field_line BEFORE INSERT OR UPDATE OF minutes,hourly_rate,travel_estimate,worker_id,instructions,event_id ON public.field_plans
 FOR EACH ROW EXECUTE FUNCTION public.guard_field_line();
CREATE TABLE public.learning_exclusions(
 quote_id uuid PRIMARY KEY REFERENCES public.cotizaciones(id), excluded boolean NOT NULL, author uuid NOT NULL,
 changed_at timestamptz DEFAULT clock_timestamp());
ALTER TABLE public.learning_exclusions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.learning_exclusions FROM PUBLIC,anon,authenticated;

CREATE FUNCTION public.change_learning_sample(p_quote uuid,p_exclude boolean)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 IF auth.uid() IS NULL OR coalesce(public.current_app_role(),'') NOT IN ('admin_operaciones','gerencia_general')
 OR public.quotation_accepted(p_quote) IS NOT TRUE THEN RAISE EXCEPTION 'Acceso denegado.'; END IF;
 INSERT INTO public.learning_exclusions(quote_id,excluded,author) VALUES(p_quote,p_exclude,auth.uid())
 ON CONFLICT(quote_id) DO UPDATE SET excluded=p_exclude,author=auth.uid(),changed_at=clock_timestamp();
 RETURN p_exclude;
END $$;
-- An order already dispatched reduced stock in warehouse_move. Count its
-- delivered quantities on this service without subtracting them a second time.
CREATE TABLE public.quote_material_links(
 quote_id uuid REFERENCES public.cotizaciones(id), row_key text CHECK(length(row_key) BETWEEN 1 AND 100),
 description text NOT NULL, sku text NOT NULL, author uuid NOT NULL,
 PRIMARY KEY(quote_id,row_key)
);
ALTER TABLE public.quote_material_links ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.quote_material_links FROM PUBLIC,anon,authenticated;
CREATE FUNCTION public.quote_stock(p_code text,p_link jsonb DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE q public.cotizaciones; material jsonb; existing text; rows_data jsonb;
BEGIN
 IF auth.uid() IS NULL OR public.can_manage_quote_supplies(p_code) IS NOT TRUE THEN RAISE EXCEPTION 'Sin acceso a la bodega de esta línea.'; END IF;
 SELECT * INTO q FROM public.cotizaciones WHERE codigo_consecutivo=p_code FOR SHARE;
 IF NOT FOUND OR EXISTS(SELECT FROM public.cotizaciones WHERE codigo_consecutivo=p_code AND id<>q.id)
 THEN RAISE EXCEPTION 'Revisa el consecutivo en la base compartida.'; END IF;
 rows_data:=coalesce(q.propuesta_economica_payload#>'{matriz_presupuesto,rows}',q.propuesta_tecnica_payload->'cantidades_ludica','[]');
 IF p_link IS NOT NULL THEN
   PERFORM pg_advisory_xact_lock(hashtext(q.id::text||':stock'));
   SELECT r INTO material FROM jsonb_array_elements(rows_data) r WHERE r->>'kind'='material'
    AND r->>'id'=p_link->>'key' AND r->>'description'=p_link->>'label';
   IF material IS NULL THEN RAISE EXCEPTION 'El material cambió. Actualiza la cotización.'; END IF;
   SELECT sku INTO existing FROM public.quote_material_links WHERE quote_id=q.id AND row_key=material->>'id';
   IF existing IS DISTINCT FROM p_link->>'previous' THEN RAISE EXCEPTION 'El vínculo cambió. Actualiza la bodega.'; END IF;
   DELETE FROM public.quote_material_links WHERE quote_id=q.id AND row_key=material->>'id';
   IF p_link->>'sku' IS NOT NULL THEN
     IF NOT EXISTS(SELECT FROM public.insumos_catalogo WHERE activo AND sku=p_link->>'sku') THEN RAISE EXCEPTION 'SKU no disponible.'; END IF;
     INSERT INTO public.quote_material_links VALUES(q.id,material->>'id',material->>'description',p_link->>'sku',auth.uid());
   END IF;
 END IF;
 RETURN jsonb_build_object('materials',(SELECT coalesce(jsonb_agg(jsonb_build_object('key',r->>'id','label',r->>'description','quantity',r->'quantity')),'[]') FROM jsonb_array_elements(rows_data) r WHERE r->>'kind'='material'),'links',(SELECT coalesce(jsonb_object_agg(row_key,jsonb_build_object('sku',sku,'label',description)),'{}')
 FROM public.quote_material_links WHERE quote_id=q.id),
 'items',(WITH orders AS (
 SELECT j->>'sku' sku,p.estado_pedido::text state,
   CASE WHEN ev.cotizacion_id IS NOT NULL THEN ev.cotizacion_id=q.id ELSE coalesce(p.consecutivo_siggy=q.codigo_consecutivo,false) END AS own,
   CASE WHEN j->>'cantidad_solicitada' ~ '^[0-9]+$' THEN (j->>'cantidad_solicitada')::numeric ELSE 0 END requested,
   CASE WHEN j->>'cantidad_despachada' ~ '^[0-9]+$' THEN (j->>'cantidad_despachada')::numeric END delivered
 FROM public.pedidos_bodega_actividad p LEFT JOIN public.calendar_events ev ON ev.id=p.event_id
 CROSS JOIN LATERAL jsonb_array_elements(p.items_pedido) j WHERE p.estado_pedido<>'CANCELADO'
 ), stock AS (
 SELECT sku, sum(requested) FILTER(WHERE state='SOLICITADO' AND own IS NOT TRUE) reserved,
 sum(requested) FILTER(WHERE state='SOLICITADO' AND own) requested,
 sum(coalesce(delivered,requested)) FILTER(WHERE own AND state IN ('DESPACHADO_BODEGA','EN_CAMPO','NOVEDAD_PENDIENTE','DEVUELTO_COMPLETO')) delivered
 FROM orders GROUP BY sku)
 SELECT coalesce(jsonb_agg(jsonb_build_object('sku',c.sku,'name',c.nombre_insumo,'unit',c.unidad_medida,
 'stock',c.stock_actual,'minimum',c.stock_seguridad,'reserved',coalesce(s.reserved,0),
 'requested',coalesce(s.requested,0),'delivered',coalesce(s.delivered,0)) ORDER BY c.nombre_insumo),'[]')
 FROM public.insumos_catalogo c LEFT JOIN stock s ON s.sku=c.sku WHERE c.activo));
END $$;

-- Compare ledgers by quotation. A reported operational payment can also be
-- recorded in billing. Never add the two automatically.
CREATE FUNCTION public.service_comparisons()
RETURNS TABLE(quote_id uuid,movements jsonb,visits uuid[],visit_pending boolean,comparison jsonb)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT base.*,jsonb_build_object('line',q.linea_operativa,'budget',q.subtotal_operativo,
   'provider',CASE WHEN q.canal::text='ARL_SURA' THEN q.nombre_arl END,
   'coverage',CASE WHEN q.canal::text='ARL_SURA' AND trim(q.nombre_arl)=q.propuesta_economica_payload#>>'{matriz_presupuesto,coverage,provider}'
     THEN q.propuesta_economica_payload#>'{matriz_presupuesto,coverage}' END,
   'revision',v.revision,'items',(SELECT coalesce(jsonb_agg(r-'person'),'[]') FROM jsonb_array_elements(v.items) r),
   'excluded',coalesce(x.excluded,false))
 FROM public.service_settlements() base JOIN public.cotizaciones q ON q.id=base.quote_id
 LEFT JOIN LATERAL (SELECT * FROM public.line_plan_versions WHERE quote_id=q.id ORDER BY revision DESC LIMIT 1) v ON true
 LEFT JOIN public.learning_exclusions x ON x.quote_id=q.id
 WHERE public.current_app_role() IN ('gerencia_general','admin_operaciones')
$$;
-- Only aggregate outcomes or figures validated at execution. No customer,
-- worker, free-text feedback or invoice references are sent to the model.
CREATE FUNCTION public.service_learning(p_line text,p_channel text,p_topic text,p_size int,p_minutes int,p_code text)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
DECLARE result jsonb;
BEGIN
 IF auth.uid() IS NULL OR public.app_can_use_line(p_line) IS NOT TRUE OR p_line NOT IN ('LUDICA_VIVENCIAL','TECNICA_HIGIENE')
 OR p_line IS NULL THEN RAISE EXCEPTION 'Línea no autorizada.'; END IF;
 IF length(trim(p_topic))<3 OR p_size<=0 OR p_minutes<=0 THEN RETURN '[]'; END IF;
 WITH candidates AS (
   SELECT q.id,q.tematica,q.aforo,q.linea_operativa,q.creado_en,q.propuesta_economica_payload#>>'{matriz_presupuesto,experience,title}' title,
     public.quotation_scheduling_minutes(q.duracion_horas,q.propuesta_tecnica_payload) duration,
     q.subtotal_operativo budget
   FROM public.cotizaciones q WHERE (q.linea_operativa::text=p_line OR (p_line='TECNICA_HIGIENE' AND q.linea_operativa::text='MIXTA'))
   AND q.canal::text=p_channel AND q.codigo_consecutivo IS DISTINCT FROM p_code
   AND NOT EXISTS(SELECT FROM public.learning_exclusions x WHERE x.quote_id=q.id AND x.excluded)
   AND q.requires_financial_review IS NOT TRUE AND public.quotation_accepted(q.id)
   AND (lower(trim(q.tematica))=lower(trim(p_topic)) OR EXISTS (
    SELECT FROM regexp_split_to_table(lower(left(p_topic,250)),'[^[:alnum:]]+') w
    WHERE length(w)>=4 AND w NOT IN ('para','sobre','taller','actividad','servicio','capacitación')
    AND w=ANY(regexp_split_to_array(lower(q.tematica),'[^[:alnum:]]+'))))
   AND EXISTS(SELECT FROM public.calendar_events e WHERE e.cotizacion_id=q.id AND e.status::text='completed')
   AND NOT EXISTS(SELECT FROM public.calendar_events e WHERE e.cotizacion_id=q.id AND e.status::text NOT IN ('completed','cancelled','canceled'))
   AND q.aforo BETWEEN greatest(1,p_size*0.5) AND p_size*2::numeric
   AND public.quotation_scheduling_minutes(q.duracion_horas,q.propuesta_tecnica_payload) BETWEEN p_minutes*0.5 AND p_minutes*2::numeric
   ORDER BY lower(trim(q.tematica))=lower(trim(p_topic)) DESC,abs(q.aforo-p_size),q.creado_en DESC LIMIT 30
 )
 SELECT coalesce(jsonb_agg(jsonb_build_object('key',c.id,'title',c.title,'size',c.aforo,'duration',c.duration,
  'date',(c.creado_en AT TIME ZONE 'America/Bogota')::date,'reports',feedback.n,'improve',feedback.improve,
  'resources',feedback.missing,'worked',feedback.worked,'minutes',feedback.minutes,
  'rating',CASE WHEN p_line='LUDICA_VIVENCIAL' THEN survey.rating ELSE ts.rating END,
  'complaints',coalesce(ts.complaints,0),
  'paid',CASE WHEN public.current_app_role() IN ('admin_operaciones','gerencia_general') AND costs.complete THEN costs.paid END,
  'budget',CASE WHEN public.current_app_role() IN ('admin_operaciones','gerencia_general') AND costs.complete THEN c.budget END)
  ORDER BY abs(c.aforo-p_size),c.creado_en DESC),'[]') INTO result
 FROM candidates c
 CROSS JOIN LATERAL (SELECT count(*) n,
   count(*) FILTER(WHERE nullif(trim(v.report#>>'{feedback,improve}'),'') IS NOT NULL) improve,
   count(*) FILTER(WHERE nullif(trim(v.report#>>'{feedback,resources}'),'') IS NOT NULL) missing,
   count(*) FILTER(WHERE nullif(trim(v.report#>>'{feedback,worked}'),'') IS NOT NULL) worked,
   round(avg(CASE WHEN v.report#>>'{feedback,minutes}' ~ '^[1-9][0-9]{0,3}$' THEN (v.report#>>'{feedback,minutes}')::numeric END)) minutes
   FROM public.field_visits v JOIN public.calendar_events e ON e.id=v.event_id
   WHERE e.cotizacion_id=c.id AND e.status::text='completed' AND v.invalidated_at IS NULL AND jsonb_typeof(v.report->'feedback')='object') feedback
 CROSS JOIN LATERAL (SELECT round(avg(a.evaluacion_satisfaccion_puntaje),2) rating
   FROM public.auditoria_sura_paquetes a WHERE a.cotizacion_id=c.id AND a.evaluacion_satisfaccion_puntaje BETWEEN 1 AND 5) survey
 CROSS JOIN LATERAL (SELECT round(avg((s.response->>'quality')::numeric),2) rating,
    count(*) FILTER(WHERE s.response @> '{"complaint":true}' AND s.resolved_at IS NULL) complaints
    FROM public.technical_satisfaction s JOIN public.technical_workspaces t ON t.id=s.workspace_id
    WHERE t.payload#>>'{core,quoteId}'=c.id::text AND s.responded_at IS NOT NULL) ts
 CROSS JOIN LATERAL (SELECT bool_and(r->>'settled'='true' AND (r->>'paid')::numeric>0) complete,
    sum((r->>'paid')::numeric) paid FROM jsonb_array_elements((SELECT v.items FROM public.line_plan_versions v
     WHERE v.quote_id=c.id ORDER BY revision DESC LIMIT 1)) r) costs;
 RETURN result;
END $$;
REVOKE ALL ON FUNCTION public.line_agreement_prices(text,jsonb),public.quote_stock(text,jsonb),public.service_comparisons(),public.change_learning_sample(uuid,boolean),public.service_learning(text,text,text,int,int,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.line_agreement_prices(text,jsonb),public.quote_stock(text,jsonb),public.service_comparisons(),public.change_learning_sample(uuid,boolean),public.service_learning(text,text,text,int,int,text) TO authenticated;
COMMIT;
