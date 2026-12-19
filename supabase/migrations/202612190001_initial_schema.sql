-- DERAS / Deteksi Risiko Air & Saluran
-- Initial Supabase schema. Run through `supabase db reset` or Supabase migrations.
-- All privileged writes are intended to go through Next.js server routes using
-- the service-role key; browser clients only receive the public read grants below.

BEGIN;

CREATE EXTENSION IF NOT EXISTS pgcrypto;
CREATE EXTENSION IF NOT EXISTS postgis;

CREATE TYPE public.zone_status AS ENUM ('aman', 'waspada', 'siaga');
CREATE TYPE public.report_issue_type AS ENUM (
  'drainase_tersumbat',
  'genangan',
  'sungai_meluap',
  'tidak_valid'
);
CREATE TYPE public.report_severity AS ENUM ('ringan', 'sedang', 'parah');
CREATE TYPE public.report_verification_status AS ENUM (
  'menunggu_verifikasi',
  'verified',
  'review_required',
  'rejected'
);
CREATE TYPE public.report_status AS ENUM (
  'menunggu_verifikasi',
  'aktif',
  'ditangani',
  'selesai',
  'ditolak'
);
CREATE TYPE public.alert_trigger AS ENUM ('otomatis', 'simulasi');
CREATE TYPE public.alert_delivery_channel AS ENUM ('in_app', 'telegram');
CREATE TYPE public.alert_delivery_status AS ENUM ('pending', 'sent', 'failed', 'skipped');

CREATE TABLE public.zones (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  district text NOT NULL,
  city text NOT NULL DEFAULT 'Kota Malang',
  adm4_code text NOT NULL UNIQUE,
  lat double precision NOT NULL,
  lng double precision NOT NULL,
  location geography(Point, 4326) GENERATED ALWAYS AS (
    ST_SetSRID(ST_MakePoint(lng, lat), 4326)::geography
  ) STORED,
  radius_meters integer NOT NULL DEFAULT 1000,
  weather_condition text NOT NULL DEFAULT 'Belum diperbarui',
  rain_score smallint NOT NULL DEFAULT 1,
  report_weight integer NOT NULL DEFAULT 0,
  risk_score integer NOT NULL DEFAULT 1,
  status public.zone_status NOT NULL DEFAULT 'aman',
  weather_source text NOT NULL DEFAULT 'bmkg',
  weather_observed_at timestamptz,
  weather_expires_at timestamptz,
  is_simulated boolean NOT NULL DEFAULT false,
  simulation_started_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT zones_lat_valid CHECK (lat BETWEEN -90 AND 90),
  CONSTRAINT zones_lng_valid CHECK (lng BETWEEN -180 AND 180),
  CONSTRAINT zones_radius_valid CHECK (radius_meters BETWEEN 100 AND 5000),
  CONSTRAINT zones_rain_score_valid CHECK (rain_score BETWEEN 1 AND 5),
  CONSTRAINT zones_risk_score_valid CHECK (risk_score >= 1),
  CONSTRAINT zones_report_weight_valid CHECK (report_weight >= 0),
  CONSTRAINT zones_adm4_format CHECK (
    adm4_code ~ '^[0-9]{2}[.][0-9]{2}[.][0-9]{2}[.][0-9]{4}$'
  ),
  CONSTRAINT zones_simulation_time CHECK (
    (is_simulated AND simulation_started_at IS NOT NULL)
    OR (NOT is_simulated AND simulation_started_at IS NULL)
  )
);

CREATE INDEX zones_location_gix ON public.zones USING gist (location);
CREATE INDEX zones_status_idx ON public.zones (status);

CREATE TABLE public.reports (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  zone_id uuid REFERENCES public.zones(id) ON DELETE SET NULL,
  reporter_name text NOT NULL DEFAULT 'Warga DERAS',
  lat double precision NOT NULL,
  lng double precision NOT NULL,
  location geography(Point, 4326) GENERATED ALWAYS AS (
    ST_SetSRID(ST_MakePoint(lng, lat), 4326)::geography
  ) STORED,
  image_url text NOT NULL,
  description text NOT NULL,
  verification_status public.report_verification_status NOT NULL
    DEFAULT 'menunggu_verifikasi',
  ai_verified boolean NOT NULL DEFAULT false,
  issue_type public.report_issue_type NOT NULL DEFAULT 'tidak_valid',
  severity public.report_severity,
  ai_confidence numeric(4,3),
  ai_summary text,
  recommended_action text,
  rejection_reason text,
  ai_model text,
  ai_raw_response jsonb,
  ai_verified_at timestamptz,
  status public.report_status NOT NULL DEFAULT 'menunggu_verifikasi',
  is_demo boolean NOT NULL DEFAULT false,
  resolved_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT reports_lat_valid CHECK (lat BETWEEN -90 AND 90),
  CONSTRAINT reports_lng_valid CHECK (lng BETWEEN -180 AND 180),
  CONSTRAINT reports_confidence_valid CHECK (
    ai_confidence IS NULL OR ai_confidence BETWEEN 0 AND 1
  ),
  CONSTRAINT reports_verification_consistent CHECK (
    ai_verified = (verification_status = 'verified')
  ),
  CONSTRAINT reports_verified_payload_complete CHECK (
    verification_status <> 'verified'
    OR (
      issue_type <> 'tidak_valid'
      AND severity IS NOT NULL
      AND ai_summary IS NOT NULL
      AND recommended_action IS NOT NULL
      AND ai_verified_at IS NOT NULL
    )
  ),
  CONSTRAINT reports_resolution_consistent CHECK (
    (status = 'selesai' AND resolved_at IS NOT NULL)
    OR (status <> 'selesai' AND resolved_at IS NULL)
  ),
  CONSTRAINT reports_demo_description CHECK (char_length(description) >= 10)
);

CREATE INDEX reports_location_gix ON public.reports USING gist (location);
CREATE INDEX reports_zone_idx ON public.reports (zone_id, created_at DESC);
CREATE INDEX reports_active_risk_idx ON public.reports (status, verification_status)
  WHERE status IN ('aktif', 'ditangani');
CREATE INDEX reports_created_idx ON public.reports (created_at DESC);

CREATE TABLE public.alerts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  zone_id uuid NOT NULL REFERENCES public.zones(id) ON DELETE CASCADE,
  title text NOT NULL,
  message text NOT NULL,
  severity public.zone_status NOT NULL DEFAULT 'siaga',
  risk_score integer NOT NULL,
  triggered_by public.alert_trigger NOT NULL DEFAULT 'otomatis',
  dedupe_key text NOT NULL UNIQUE,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT alerts_emergency_level CHECK (severity IN ('waspada', 'siaga')),
  CONSTRAINT alerts_risk_score_valid CHECK (risk_score >= 1)
);

CREATE INDEX alerts_zone_created_idx ON public.alerts (zone_id, created_at DESC);
CREATE INDEX alerts_created_idx ON public.alerts (created_at DESC);

CREATE TABLE public.zone_status_history (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  zone_id uuid NOT NULL REFERENCES public.zones(id) ON DELETE CASCADE,
  previous_status public.zone_status,
  new_status public.zone_status NOT NULL,
  rain_score smallint NOT NULL,
  report_weight integer NOT NULL,
  risk_score integer NOT NULL,
  triggered_by public.alert_trigger NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX zone_status_history_zone_idx
  ON public.zone_status_history (zone_id, created_at DESC);

CREATE TABLE public.alert_deliveries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  alert_id uuid NOT NULL REFERENCES public.alerts(id) ON DELETE CASCADE,
  channel public.alert_delivery_channel NOT NULL,
  target text NOT NULL DEFAULT 'dashboard',
  status public.alert_delivery_status NOT NULL DEFAULT 'pending',
  attempt_count integer NOT NULL DEFAULT 0,
  last_error text,
  sent_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT alert_deliveries_unique_target UNIQUE (alert_id, channel, target),
  CONSTRAINT alert_deliveries_attempt_valid CHECK (attempt_count >= 0),
  CONSTRAINT alert_deliveries_sent_consistent CHECK (
    (status = 'sent' AND sent_at IS NOT NULL)
    OR (status <> 'sent' AND sent_at IS NULL)
  )
);

CREATE INDEX alert_deliveries_pending_idx
  ON public.alert_deliveries (status, created_at)
  WHERE status = 'pending';

CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  NEW.updated_at := now();
  RETURN NEW;
END;
$$;

CREATE TRIGGER zones_set_updated_at
BEFORE UPDATE ON public.zones
FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TRIGGER reports_set_updated_at
BEFORE UPDATE ON public.reports
FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TRIGGER alert_deliveries_set_updated_at
BEFORE UPDATE ON public.alert_deliveries
FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- Genangan aktif always contributes +3, as do all parah reports. Other valid
-- unresolved reports contribute +1 (ringan) or +2 (sedang). The 1 km rule is
-- geographic and intentionally does not depend on reports.zone_id.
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
      ON public.ST_DWithin(sz.location, r.location, 1000)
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

CREATE OR REPLACE FUNCTION public.recalculate_zone_risk(
  p_zone_id uuid,
  p_triggered_by public.alert_trigger DEFAULT 'otomatis'
)
RETURNS public.zones
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_previous_status public.zone_status;
  v_zone_is_simulated boolean;
  v_components record;
  v_zone public.zones;
  v_history_id bigint;
BEGIN
  -- Serialize recalculation per zone so simultaneous report submissions cannot
  -- both observe the same previous status and emit duplicate SIAGA alerts.
  SELECT z.status, z.is_simulated
  INTO v_previous_status, v_zone_is_simulated
  FROM public.zones AS z
  WHERE z.id = p_zone_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Zona dengan id % tidak ditemukan', p_zone_id;
  END IF;

  IF v_zone_is_simulated THEN
    p_triggered_by := 'simulasi';
  END IF;

  SELECT * INTO v_components
  FROM public.zone_risk_components(p_zone_id);

  UPDATE public.zones AS z
  SET
    report_weight = v_components.report_weight,
    risk_score = v_components.risk_score,
    status = v_components.status
  WHERE z.id = p_zone_id
  RETURNING z.* INTO v_zone;

  IF v_previous_status IS DISTINCT FROM v_zone.status THEN
    INSERT INTO public.zone_status_history (
      zone_id,
      previous_status,
      new_status,
      rain_score,
      report_weight,
      risk_score,
      triggered_by
    ) VALUES (
      p_zone_id,
      v_previous_status,
      v_zone.status,
      v_components.rain_score,
      v_components.report_weight,
      v_zone.risk_score,
      p_triggered_by
    )
    RETURNING id INTO v_history_id;

    IF v_zone.status = 'siaga' THEN
      INSERT INTO public.alerts (
        zone_id,
        title,
        message,
        severity,
        risk_score,
        triggered_by,
        dedupe_key
      ) VALUES (
        p_zone_id,
        'SIAGA BANJIR - ' || v_zone.name,
        format(
          'Skor risiko %s: hujan %s + bobot drainase %s. Warga dalam radius 1 km diminta waspada dan petugas perlu memeriksa prioritas pembersihan.',
          v_zone.risk_score,
          v_components.rain_score,
          v_components.report_weight
        ),
        'siaga',
        v_zone.risk_score,
        p_triggered_by,
        'zone:' || p_zone_id::text || ':status-transition:' || v_history_id::text
      );

      INSERT INTO public.alert_deliveries (alert_id, channel, target)
      SELECT a.id, 'in_app', 'dashboard'
      FROM public.alerts AS a
      WHERE a.dedupe_key = 'zone:' || p_zone_id::text || ':status-transition:' || v_history_id::text;
    END IF;
  END IF;

  RETURN v_zone;
END;
$$;

CREATE OR REPLACE FUNCTION public.handle_zone_risk_inputs()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_trigger public.alert_trigger := 'otomatis';
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.is_simulated THEN
      v_trigger := 'simulasi';
    END IF;
  ELSIF NEW.is_simulated OR OLD.is_simulated THEN
    v_trigger := 'simulasi';
  END IF;

  PERFORM public.recalculate_zone_risk(NEW.id, v_trigger);
  RETURN NEW;
END;
$$;

CREATE TRIGGER zones_recalculate_on_insert
AFTER INSERT ON public.zones
FOR EACH ROW EXECUTE FUNCTION public.handle_zone_risk_inputs();

CREATE TRIGGER zones_recalculate_on_weather_or_simulation
AFTER UPDATE OF lat, lng, rain_score, is_simulated ON public.zones
FOR EACH ROW EXECUTE FUNCTION public.handle_zone_risk_inputs();

CREATE OR REPLACE FUNCTION public.refresh_risk_nearby_report()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_zone_id uuid;
BEGIN
  -- Keep INSERT/DELETE record references in separate branches: OLD is not
  -- assigned for INSERT and NEW is not assigned for DELETE.
  IF TG_OP = 'INSERT' THEN
    FOR v_zone_id IN
      SELECT z.id FROM public.zones AS z
      WHERE public.ST_DWithin(z.location, NEW.location, 1000)
    LOOP
      PERFORM public.recalculate_zone_risk(v_zone_id);
    END LOOP;
  ELSIF TG_OP = 'DELETE' THEN
    FOR v_zone_id IN
      SELECT z.id FROM public.zones AS z
      WHERE public.ST_DWithin(z.location, OLD.location, 1000)
    LOOP
      PERFORM public.recalculate_zone_risk(v_zone_id);
    END LOOP;
  ELSE
    -- Include old and new coordinates; UNION removes duplicate zone IDs.
    FOR v_zone_id IN
      SELECT z.id FROM public.zones AS z
      WHERE public.ST_DWithin(z.location, OLD.location, 1000)
      UNION
      SELECT z.id FROM public.zones AS z
      WHERE public.ST_DWithin(z.location, NEW.location, 1000)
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

CREATE TRIGGER reports_refresh_risk_on_insert
AFTER INSERT ON public.reports
FOR EACH ROW EXECUTE FUNCTION public.refresh_risk_nearby_report();

CREATE TRIGGER reports_refresh_risk_on_update
AFTER UPDATE OF lat, lng, verification_status, ai_verified, issue_type, severity, status
ON public.reports
FOR EACH ROW EXECUTE FUNCTION public.refresh_risk_nearby_report();

CREATE TRIGGER reports_refresh_risk_on_delete
AFTER DELETE ON public.reports
FOR EACH ROW EXECUTE FUNCTION public.refresh_risk_nearby_report();

-- Enables demo mode only on zones that have at least one active verified report.
-- Original BMKG readings remain intact, so reset is lossless. All transitions
-- still use the same risk and alert functions as real weather updates.
CREATE OR REPLACE FUNCTION public.set_rain_simulation(
  p_enabled boolean,
  p_zone_ids uuid[] DEFAULT NULL
)
RETURNS SETOF public.zones
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_zone_id uuid;
BEGIN
  FOR v_zone_id IN
    SELECT z.id
    FROM public.zones AS z
    WHERE (p_zone_ids IS NULL OR z.id = ANY(p_zone_ids))
      AND (
        NOT p_enabled
        OR EXISTS (
          SELECT 1
          FROM public.reports AS r
          WHERE public.ST_DWithin(z.location, r.location, 1000)
            AND r.verification_status = 'verified'
            AND r.status IN ('aktif', 'ditangani')
        )
      )
    ORDER BY z.name
  LOOP
    UPDATE public.zones AS z
    SET
      is_simulated = p_enabled,
      simulation_started_at = CASE WHEN p_enabled THEN now() ELSE NULL END
    WHERE z.id = v_zone_id;

    RETURN QUERY
    SELECT * FROM public.zones AS z WHERE z.id = v_zone_id;
  END LOOP;
END;
$$;

-- Read model for map clients: actual BMKG values and effective demo values are
-- kept separate so simulated rainfall can never be mistaken for a real reading.
CREATE VIEW public.zone_snapshots
WITH (security_invoker = true) AS
SELECT
  z.id,
  z.name,
  z.district,
  z.city,
  z.adm4_code,
  z.lat,
  z.lng,
  z.location,
  z.radius_meters,
  z.weather_condition AS observed_weather_condition,
  z.rain_score AS observed_rain_score,
  CASE WHEN z.is_simulated THEN 'Hujan Ekstrem (Simulasi)' ELSE z.weather_condition END
    AS effective_weather_condition,
  CASE WHEN z.is_simulated THEN 5 ELSE z.rain_score END AS effective_rain_score,
  z.report_weight,
  z.risk_score,
  z.status,
  z.weather_source,
  z.weather_observed_at,
  z.weather_expires_at,
  z.is_simulated,
  z.simulation_started_at,
  z.updated_at
FROM public.zones AS z;

-- RLS: public map reads only. All report writes, verification, weather updates,
-- simulation and Telegram delivery go through trusted server API routes.
ALTER TABLE public.zones ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.reports ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.alerts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.zone_status_history ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.alert_deliveries ENABLE ROW LEVEL SECURITY;

CREATE POLICY zones_public_read
ON public.zones FOR SELECT TO anon, authenticated
USING (true);

CREATE POLICY verified_reports_public_read
ON public.reports FOR SELECT TO anon, authenticated
USING (verification_status = 'verified');

CREATE POLICY alerts_public_read
ON public.alerts FOR SELECT TO anon, authenticated
USING (true);

CREATE POLICY zone_status_history_public_read
ON public.zone_status_history FOR SELECT TO anon, authenticated
USING (true);

GRANT SELECT ON public.zones, public.reports, public.alerts,
  public.zone_status_history, public.zone_snapshots
TO anon, authenticated;

GRANT ALL ON public.zones, public.reports, public.alerts,
  public.zone_status_history, public.alert_deliveries TO service_role;
GRANT ALL ON public.zone_snapshots TO service_role;
GRANT USAGE, SELECT ON SEQUENCE public.zone_status_history_id_seq TO service_role;

REVOKE ALL ON FUNCTION public.recalculate_zone_risk(uuid, public.alert_trigger)
  FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.set_rain_simulation(boolean, uuid[])
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.recalculate_zone_risk(uuid, public.alert_trigger)
  TO service_role;
GRANT EXECUTE ON FUNCTION public.set_rain_simulation(boolean, uuid[])
  TO service_role;

-- Private photo bucket: Next.js creates short-lived signed URLs after a report
-- passes verification. No anonymous storage writes are granted.
INSERT INTO storage.buckets (
  id,
  name,
  public,
  file_size_limit,
  allowed_mime_types
) VALUES (
  'report-photos',
  'report-photos',
  false,
  5242880,
  ARRAY['image/jpeg', 'image/png', 'image/webp']
)
ON CONFLICT (id) DO UPDATE SET
  public = EXCLUDED.public,
  file_size_limit = EXCLUDED.file_size_limit,
  allowed_mime_types = EXCLUDED.allowed_mime_types;

-- Realtime broadcasts committed changes only; RLS still applies to subscribers.
ALTER PUBLICATION supabase_realtime ADD TABLE public.zones;
ALTER PUBLICATION supabase_realtime ADD TABLE public.reports;
ALTER PUBLICATION supabase_realtime ADD TABLE public.alerts;

COMMENT ON TABLE public.reports IS
  'Laporan warga. is_demo=true identifies seeded demonstrations, never real incidents.';
COMMENT ON COLUMN public.zones.rain_score IS
  'Observed/fallback BMKG score only. Simulation never overwrites this value.';
COMMENT ON FUNCTION public.set_rain_simulation(boolean, uuid[]) IS
  'Demo-only entry point; restricted to service_role and fully audited.';

COMMIT;
