-- Additive migration:
-- 1. Add explicit SELECT RLS policy on report_status_history for authenticated officers.
-- 2. Update risk calculation & triggers to respect zones.radius_meters instead of hardcoded 1000m.
BEGIN;

DROP POLICY IF EXISTS report_status_history_read_authenticated ON public.report_status_history;
CREATE POLICY report_status_history_read_authenticated
  ON public.report_status_history
  FOR SELECT
  TO authenticated
  USING (true);

CREATE OR REPLACE FUNCTION public.zone_risk_components(p_zone_id uuid)
RETURNS TABLE (
  rain_score smallint,
  report_weight integer,
  risk_score integer,
  status public.zone_status
)
LANGUAGE sql
STABLE
SET search_path = ''
AS $$
  WITH selected_zone AS (
    SELECT
      z.id,
      z.location,
      z.radius_meters,
      CASE WHEN z.is_simulated THEN 5::smallint ELSE z.rain_score END AS effective_rain_score
    FROM public.zones AS z
    WHERE z.id = p_zone_id
  ), weighted_reports AS (
    SELECT
      sz.effective_rain_score,
      COALESCE(SUM(
        CASE
          WHEN r.id IS NULL THEN 0
          WHEN r.issue_type = 'genangan' OR r.severity = 'parah' THEN 3
          WHEN r.severity = 'sedang' THEN 2
          ELSE 1
        END
      ), 0)::integer AS total_report_weight
    FROM selected_zone AS sz
    LEFT JOIN public.reports AS r
      ON public.ST_DWithin(sz.location, r.location, sz.radius_meters)
      AND r.verification_status = 'verified'
      AND r.status IN ('aktif', 'ditangani')
    GROUP BY sz.effective_rain_score
  )
  SELECT
    wr.effective_rain_score,
    wr.total_report_weight,
    (wr.effective_rain_score + wr.total_report_weight)::integer AS calculated_risk_score,
    CASE
      WHEN wr.effective_rain_score + wr.total_report_weight >= 6 THEN 'siaga'::public.zone_status
      WHEN wr.effective_rain_score + wr.total_report_weight >= 4 THEN 'waspada'::public.zone_status
      ELSE 'aman'::public.zone_status
    END AS calculated_status
  FROM weighted_reports AS wr;
$$;

CREATE OR REPLACE FUNCTION public.refresh_risk_nearby_report()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_zone_id uuid;
BEGIN
  IF TG_OP = 'INSERT' THEN
    FOR v_zone_id IN
      SELECT z.id FROM public.zones AS z
      WHERE public.ST_DWithin(z.location, NEW.location, z.radius_meters)
    LOOP
      PERFORM public.recalculate_zone_risk(v_zone_id);
    END LOOP;
  ELSIF TG_OP = 'DELETE' THEN
    FOR v_zone_id IN
      SELECT z.id FROM public.zones AS z
      WHERE public.ST_DWithin(z.location, OLD.location, z.radius_meters)
    LOOP
      PERFORM public.recalculate_zone_risk(v_zone_id);
    END LOOP;
  ELSE
    FOR v_zone_id IN
      SELECT z.id FROM public.zones AS z
      WHERE public.ST_DWithin(z.location, OLD.location, z.radius_meters)
      UNION
      SELECT z.id FROM public.zones AS z
      WHERE public.ST_DWithin(z.location, NEW.location, z.radius_meters)
    LOOP
      PERFORM public.recalculate_zone_risk(v_zone_id);
    END LOOP;
  END IF;

  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS zones_recalculate_on_weather_or_simulation ON public.zones;
CREATE TRIGGER zones_recalculate_on_weather_or_simulation
AFTER UPDATE OF lat, lng, radius_meters, rain_score, is_simulated ON public.zones
FOR EACH ROW EXECUTE FUNCTION public.handle_zone_risk_inputs();

COMMIT;
