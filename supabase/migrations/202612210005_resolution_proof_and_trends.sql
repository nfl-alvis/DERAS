-- Additive migration:
-- 1. Resolution proof photo & note on public.reports (before/after verification).
-- 2. public.zone_risk_history time-series table for 24h / 7d trend charts.
-- 3. Lightweight trigger logging zone risk changes and periodic BMKG refreshes.
BEGIN;

ALTER TABLE public.reports
  ADD COLUMN IF NOT EXISTS resolution_image_url text,
  ADD COLUMN IF NOT EXISTS resolution_note text;

CREATE TABLE IF NOT EXISTS public.zone_risk_history (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  zone_id uuid NOT NULL REFERENCES public.zones(id) ON DELETE CASCADE,
  rain_score smallint NOT NULL CHECK (rain_score BETWEEN 1 AND 5),
  report_weight integer NOT NULL CHECK (report_weight >= 0),
  risk_score integer NOT NULL CHECK (risk_score >= 1),
  status public.zone_status NOT NULL,
  source text NOT NULL DEFAULT 'otomatis',
  recorded_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS zone_risk_history_zone_recorded_idx
  ON public.zone_risk_history (zone_id, recorded_at DESC);

ALTER TABLE public.zone_risk_history ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS zone_risk_history_read_public ON public.zone_risk_history;
CREATE POLICY zone_risk_history_read_public
  ON public.zone_risk_history
  FOR SELECT
  TO anon, authenticated
  USING (true);

GRANT SELECT ON public.zone_risk_history TO anon, authenticated;
GRANT ALL ON public.zone_risk_history TO service_role;

-- Record an initial baseline point for every existing zone (idempotent).
INSERT INTO public.zone_risk_history (zone_id, rain_score, report_weight, risk_score, status, source, recorded_at)
SELECT
  zs.id,
  zs.effective_rain_score,
  zs.report_weight,
  zs.risk_score,
  zs.status,
  zs.weather_source,
  COALESCE(zs.weather_observed_at, zs.updated_at, now())
FROM public.zone_snapshots AS zs
WHERE NOT EXISTS (
  SELECT 1 FROM public.zone_risk_history AS h WHERE h.zone_id = zs.id
);

CREATE OR REPLACE FUNCTION public.log_zone_risk_history()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_last_at timestamptz;
  v_last_score integer;
  v_last_rain smallint;
  v_last_status public.zone_status;
BEGIN
  SELECT h.recorded_at, h.risk_score, h.rain_score, h.status
  INTO v_last_at, v_last_score, v_last_rain, v_last_status
  FROM public.zone_risk_history AS h
  WHERE h.zone_id = NEW.id
  ORDER BY h.recorded_at DESC
  LIMIT 1;

  IF TG_OP = 'INSERT'
     OR v_last_at IS NULL
     OR v_last_score IS DISTINCT FROM NEW.risk_score
     OR v_last_rain IS DISTINCT FROM (CASE WHEN NEW.is_simulated THEN 5::smallint ELSE NEW.rain_score END)
     OR v_last_status IS DISTINCT FROM NEW.status
     OR (now() - v_last_at) >= interval '14 minutes' THEN
    INSERT INTO public.zone_risk_history (
      zone_id,
      rain_score,
      report_weight,
      risk_score,
      status,
      source,
      recorded_at
    ) VALUES (
      NEW.id,
      CASE WHEN NEW.is_simulated THEN 5::smallint ELSE NEW.rain_score END,
      NEW.report_weight,
      NEW.risk_score,
      NEW.status,
      CASE WHEN NEW.is_simulated THEN 'simulasi' ELSE COALESCE(NEW.weather_source, 'otomatis') END,
      now()
    );
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS zones_log_risk_history ON public.zones;
CREATE TRIGGER zones_log_risk_history
AFTER INSERT OR UPDATE OF rain_score, report_weight, risk_score, status, weather_observed_at, is_simulated ON public.zones
FOR EACH ROW EXECUTE FUNCTION public.log_zone_risk_history();

COMMIT;
