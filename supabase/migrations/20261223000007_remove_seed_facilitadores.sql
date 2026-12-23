BEGIN;

-- Remove seeded fictional facilitators (101..105) and their seeded PILA rows without touching real accounts.
DO $$
DECLARE
  seed_ids uuid[] := ARRAY[
    '00000000-0000-4000-8000-000000000101'::uuid,
    '00000000-0000-4000-8000-000000000102'::uuid,
    '00000000-0000-4000-8000-000000000103'::uuid,
    '00000000-0000-4000-8000-000000000104'::uuid,
    '00000000-0000-4000-8000-000000000105'::uuid
  ];
  seed_emails text[] := ARRAY[
    'samuel.henriquez@solprosig.com',
    'carlos.mendoza@solprosig.com',
    'maria.gomez@solprosig.com',
    'andres.torres@solprosig.com',
    'laura.castro@solprosig.com'
  ];
  target_id uuid;
BEGIN
  FOR target_id IN
    SELECT id FROM public.facilitadores
    WHERE user_id IS NULL
      AND (id = ANY(seed_ids) OR lower(email) = ANY(seed_emails))
  LOOP
    DELETE FROM public.validaciones_seguridad_social WHERE facilitador_id = target_id;
    BEGIN
      DELETE FROM public.facilitadores WHERE id = target_id;
    EXCEPTION WHEN foreign_key_violation THEN
      UPDATE public.facilitadores SET activo = false WHERE id = target_id;
    END;
  END LOOP;
END $$;

COMMIT;
