-- La RLS de calendar_events valida al actor. Solo el disparador escribe el
-- historial, que se mantiene de solo lectura para los clientes.
alter function public.audit_ludica_calendar_change() set search_path = '';
alter function public.audit_ludica_calendar_change() security definer;
revoke all on function public.audit_ludica_calendar_change() from public, anon, authenticated;
