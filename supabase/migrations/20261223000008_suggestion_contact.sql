BEGIN;
-- Provision the verified number separately. Never embed it in public web assets.
ALTER TABLE public.suggestion_destination ADD COLUMN whatsapp text
  CHECK (whatsapp ~ '^573[0-9]{9}$');
CREATE OR REPLACE FUNCTION public.suggestion_chat(p_peer uuid DEFAULT NULL,p_body text DEFAULT NULL,p_kind text DEFAULT 'Sugerencia',p_area text DEFAULT '',p_read boolean DEFAULT false,p_summary boolean DEFAULT false)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE me uuid:=auth.uid(); dev uuid; who uuid; inbox boolean;
BEGIN
 IF me IS NULL OR NOT EXISTS(SELECT FROM public.app_user_access WHERE user_id=me AND active) THEN RAISE EXCEPTION 'Se requiere cuenta activa.'; END IF;
 SELECT account INTO dev FROM public.suggestion_destination d JOIN public.app_user_access a ON a.user_id=d.account AND a.active;
 inbox:=coalesce(me=dev,false);
 who:=CASE WHEN inbox THEN p_peer ELSE me END;
 IF (NOT inbox AND p_peer IS NOT NULL AND p_peer<>me) OR (inbox AND who IS NOT NULL AND NOT EXISTS(SELECT FROM public.suggestion_messages WHERE peer=who AND sender=who))
 THEN RAISE EXCEPTION 'Conversación no autorizada.'; END IF;
 IF p_body IS NOT NULL THEN
  IF who IS NULL OR length(trim(p_body)) NOT BETWEEN 1 AND 3000 OR coalesce(p_kind,'') NOT IN ('Fallo','Sugerencia') THEN RAISE EXCEPTION 'Revisa el mensaje.'; END IF;
  PERFORM pg_advisory_xact_lock(hashtext('suggestion-'||me::text));
  IF (SELECT count(*) FROM public.suggestion_messages WHERE sender=me AND sent_at>now()-interval '1 minute')>=12 THEN RAISE EXCEPTION 'Espera un minuto antes de volver a enviar.'; END IF;
  INSERT INTO public.suggestion_messages(peer,sender,area,kind,body) VALUES(who,me,left(coalesce(p_area,''),100),CASE WHEN inbox THEN 'Respuesta' ELSE p_kind END,trim(p_body));
 END IF;
 IF p_read AND who IS NOT NULL THEN UPDATE public.suggestion_messages SET seen_at=now() WHERE peer=who AND sender<>me AND seen_at IS NULL; END IF;
 RETURN jsonb_build_object('ready',dev IS NOT NULL,'inbox',inbox,
 'whatsapp',CASE WHEN NOT p_summary AND NOT inbox AND dev IS NOT NULL THEN
    (SELECT d.whatsapp FROM public.suggestion_destination d WHERE d.account=dev) END,
 'unread',(SELECT count(*) FROM public.suggestion_messages WHERE (inbox OR peer=me) AND sender<>me AND seen_at IS NULL),
 'threads',CASE WHEN inbox AND NOT p_summary THEN (SELECT jsonb_agg(t ORDER BY t.last DESC) FROM (
 SELECT m.peer,a.display_name AS name,count(*) FILTER(WHERE m.seen_at IS NULL AND m.sender<>me) unread,max(m.id) AS last
 FROM public.suggestion_messages m JOIN public.app_user_access a ON m.peer=a.user_id GROUP BY m.peer,a.display_name) t) END,
 'messages',CASE WHEN NOT p_summary THEN (SELECT jsonb_agg(t ORDER BY t.id) FROM (SELECT id,sender=me AS mine,area,kind,body,sent_at FROM public.suggestion_messages WHERE peer=who ORDER BY id DESC LIMIT 100) t) END);
END $$;
REVOKE ALL ON FUNCTION public.suggestion_chat(uuid,text,text,text,boolean,boolean) FROM public,anon;
GRANT EXECUTE ON FUNCTION public.suggestion_chat(uuid,text,text,text,boolean,boolean) TO authenticated;
COMMIT;
