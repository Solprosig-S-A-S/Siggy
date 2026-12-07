BEGIN;

ALTER TABLE public.facilitadores
  ADD COLUMN IF NOT EXISTS puntuacion_actual integer NOT NULL DEFAULT 70
    CHECK (puntuacion_actual BETWEEN 0 AND 100),
  ADD COLUMN IF NOT EXISTS nivel_desempeno text NOT NULL DEFAULT 'EN_DESARROLLO'
    CHECK (nivel_desempeno IN ('DESTACADO', 'CONFIABLE', 'EN_DESARROLLO', 'EN_OBSERVACION')),
  ADD COLUMN IF NOT EXISTS ultima_evaluacion_at timestamptz;

CREATE TABLE IF NOT EXISTS public.facilitador_evaluaciones_log (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  facilitador_id uuid NOT NULL REFERENCES public.facilitadores(id) ON DELETE CASCADE,
  periodo text NOT NULL,
  tipo text NOT NULL CHECK (tipo IN ('POSITIVO', 'INCUMPLIMIENTO', 'NO_CONFORMIDAD', 'SATISFACCION', 'AJUSTE_DIRECCION')),
  categoria text NOT NULL CHECK (categoria IN ('PILA', 'EJECUCION', 'EVIDENCIAS', 'COBRO', 'SATISFACCION_CLIENTE', 'GESTION')),
  puntos integer NOT NULL CHECK (puntos BETWEEN -50 AND 50),
  motivo text NOT NULL CHECK (length(trim(motivo)) BETWEEN 3 AND 600),
  referencia_id text,
  registrado_por uuid,
  registrado_por_nombre text,
  creado_en timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_fac_eval_log_facilitador
  ON public.facilitador_evaluaciones_log (facilitador_id, creado_en DESC);

CREATE UNIQUE INDEX IF NOT EXISTS idx_fac_eval_log_ref_unique
  ON public.facilitador_evaluaciones_log (facilitador_id, referencia_id)
  WHERE referencia_id IS NOT NULL;

ALTER TABLE public.facilitador_evaluaciones_log ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "fac_eval_log_select" ON public.facilitador_evaluaciones_log;
CREATE POLICY "fac_eval_log_select"
  ON public.facilitador_evaluaciones_log
  FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.app_user_access a
      WHERE a.user_id = auth.uid()
        AND a.active
        AND a.role IN ('gerencia_general', 'admin_operaciones', 'tecnica_higiene', 'ludica_vivencial')
    )
    OR EXISTS (
      SELECT 1
      FROM public.facilitadores f
      WHERE f.id = facilitador_evaluaciones_log.facilitador_id
        AND f.user_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS "fac_eval_log_insert" ON public.facilitador_evaluaciones_log;
CREATE POLICY "fac_eval_log_insert"
  ON public.facilitador_evaluaciones_log
  FOR INSERT
  TO authenticated
  WITH CHECK (
    EXISTS (
      SELECT 1
      FROM public.app_user_access a
      WHERE a.user_id = auth.uid()
        AND a.active
        AND a.role IN ('gerencia_general', 'admin_operaciones', 'tecnica_higiene', 'ludica_vivencial')
    )
  );

DROP POLICY IF EXISTS "fac_eval_log_delete" ON public.facilitador_evaluaciones_log;
CREATE POLICY "fac_eval_log_delete"
  ON public.facilitador_evaluaciones_log
  FOR DELETE
  TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.app_user_access a
      WHERE a.user_id = auth.uid()
        AND a.active
        AND a.role IN ('gerencia_general', 'admin_operaciones')
    )
  );

CREATE OR REPLACE FUNCTION public.update_facilitator_score_snapshot(
  p_facilitador_id uuid,
  p_score integer,
  p_level text
) RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  actor_role text;
BEGIN
  SELECT role INTO actor_role
  FROM public.app_user_access
  WHERE user_id = auth.uid() AND active;

  IF actor_role IS NULL OR actor_role NOT IN ('gerencia_general', 'admin_operaciones', 'tecnica_higiene', 'ludica_vivencial') THEN
    RAISE EXCEPTION 'Sin permisos para actualizar la puntuación del facilitador.';
  END IF;

  IF p_score < 0 OR p_score > 100 OR p_level NOT IN ('DESTACADO', 'CONFIABLE', 'EN_DESARROLLO', 'EN_OBSERVACION') THEN
    RAISE EXCEPTION 'Puntuación o nivel de desempeño inválido.';
  END IF;

  UPDATE public.facilitadores
  SET puntuacion_actual = p_score,
      nivel_desempeno = p_level,
      ultima_evaluacion_at = now()
  WHERE id = p_facilitador_id;
END;
$$;

GRANT EXECUTE ON FUNCTION public.update_facilitator_score_snapshot(uuid, integer, text) TO authenticated;

COMMIT;
