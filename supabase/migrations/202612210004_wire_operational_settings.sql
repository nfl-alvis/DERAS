-- Additive migration:
-- 1. Wire operational_settings (waspada_threshold, siaga_threshold) directly into
--    zone_risk_components() so admin console threshold updates take effect live in SQL.
-- 2. Trigger automatic recalculation across all zones whenever thresholds change.
-- 3. Tighten report_status_history SELECT RLS policy to officer/admin roles only.
BEGIN;

DROP POLICY IF EXISTS report_status_history_read_authenticated ON public.report_status_history;
CREATE POLICY report_status_history_read_authenticated
  ON public.report_status_history
  FOR SELECT
  TO authenticated
  USING ((auth.jwt() -> 'app_metadata' ->> 'role') IN ('officer', 'admin'));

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
  WITH cfg AS (
    SELECT
      COALESCE((SELECT os.waspada_threshold FROM public.operational_settings AS os WHERE os.id = 1), 4) AS waspada_threshold,
      COALESCE((SELECT os.siaga_threshold FROM public.operational_settings AS os WHERE os.id = 1), 6) AS siaga_threshold
  ), selected_zone AS (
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
      WHEN wr.effective_rain_score + wr.total_report_weight >= cfg.siaga_threshold THEN 'siaga'::public.zone_status
      WHEN wr.effective_rain_score + wr.total_report_weight >= cfg.waspada_threshold THEN 'waspada'::public.zone_status
      ELSE 'aman'::public.zone_status
    END AS calculated_status
  FROM weighted_reports AS wr
  CROSS JOIN cfg;
$$;

CREATE OR REPLACE FUNCTION public.handle_operational_settings_change()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_zone_id uuid;
BEGIN
  FOR v_zone_id IN SELECT z.id FROM public.zones AS z LOOP
    PERFORM public.recalculate_zone_risk(v_zone_id);
  END LOOP;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS operational_settings_recalculate_zones ON public.operational_settings;
CREATE TRIGGER operational_settings_recalculate_zones
AFTER UPDATE OF waspada_threshold, siaga_threshold ON public.operational_settings
FOR EACH ROW EXECUTE FUNCTION public.handle_operational_settings_change();

COMMIT;
