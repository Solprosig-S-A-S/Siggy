-- Habilitar Realtime WebSockets para inventario_tecnologico y custodia_dispositivos
DO $$
BEGIN
  BEGIN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.inventario_tecnologico;
  EXCEPTION WHEN duplicate_object THEN
    NULL;
  END;

  BEGIN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.custodia_dispositivos;
  EXCEPTION WHEN duplicate_object THEN
    NULL;
  END;
END $$;
