BEGIN;

CREATE TABLE public.transport_fare_observations (
  id uuid PRIMARY KEY,
  provider text NOT NULL CHECK (provider IN ('UberX', 'inDrive', 'DiDi Express')),
  origin_lat numeric(9,7) NOT NULL CHECK (origin_lat BETWEEN -90 AND 90),
  origin_lng numeric(10,7) NOT NULL CHECK (origin_lng BETWEEN -180 AND 180),
  destination_lat numeric(9,7) NOT NULL CHECK (destination_lat BETWEEN -90 AND 90),
  destination_lng numeric(10,7) NOT NULL CHECK (destination_lng BETWEEN -180 AND 180),
  amount_cop bigint NOT NULL CHECK (amount_cop BETWEEN 1 AND 9999999999),
  included boolean NOT NULL DEFAULT true,
  observed_at timestamptz NOT NULL DEFAULT now(),
  recorded_by uuid DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE SET NULL,
  CHECK ((origin_lat, origin_lng) <> (destination_lat, destination_lng))
);

CREATE INDEX transport_fare_observations_provider_origin_idx
  ON public.transport_fare_observations (provider, origin_lat, observed_at DESC);

ALTER TABLE public.transport_fare_observations ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.transport_fare_observations FROM PUBLIC, anon, authenticated;
GRANT SELECT (id, provider, origin_lat, origin_lng, destination_lat, destination_lng, amount_cop, included, observed_at)
  ON public.transport_fare_observations TO authenticated;
GRANT INSERT (id, provider, origin_lat, origin_lng, destination_lat, destination_lng, amount_cop, included)
  ON public.transport_fare_observations TO authenticated;
GRANT UPDATE (included) ON public.transport_fare_observations TO authenticated;

CREATE POLICY transport_fares_read ON public.transport_fare_observations
  FOR SELECT TO authenticated
  USING (public.current_app_role() IN ('admin_operaciones', 'gerencia_general'));

CREATE POLICY transport_fares_record ON public.transport_fare_observations
  FOR INSERT TO authenticated
  WITH CHECK (public.current_app_role() IN ('admin_operaciones', 'gerencia_general') AND recorded_by = auth.uid());

CREATE POLICY transport_fares_review ON public.transport_fare_observations
  FOR UPDATE TO authenticated
  USING (public.current_app_role() IN ('admin_operaciones', 'gerencia_general'))
  WITH CHECK (public.current_app_role() IN ('admin_operaciones', 'gerencia_general'));

COMMIT;
