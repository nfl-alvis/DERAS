-- Additive migration for the Admin subdomain portal:
-- 1. admin_audit_log (restricted strictly to admin JWT role via RLS)
-- 2. operational_settings singleton row (readable/writable by service_role and readable by admin)
BEGIN;

CREATE TABLE IF NOT EXISTS public.admin_audit_log (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_id text NOT NULL,
  actor_name text NOT NULL,
  action text NOT NULL,
  target_type text NOT NULL CHECK (target_type IN ('officer', 'zone', 'report', 'settings', 'auth')),
  target_id text,
  summary text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS admin_audit_log_created_idx
  ON public.admin_audit_log (created_at DESC);

ALTER TABLE public.admin_audit_log ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS admin_audit_log_read_admin ON public.admin_audit_log;
CREATE POLICY admin_audit_log_read_admin
  ON public.admin_audit_log
  FOR SELECT
  TO authenticated
  USING ((auth.jwt() -> 'app_metadata' ->> 'role') = 'admin');

GRANT SELECT ON public.admin_audit_log TO authenticated;
GRANT ALL ON public.admin_audit_log TO service_role;

CREATE TABLE IF NOT EXISTS public.operational_settings (
  id smallint PRIMARY KEY CHECK (id = 1),
  default_zone_radius_meters integer NOT NULL DEFAULT 1000 CHECK (default_zone_radius_meters BETWEEN 100 AND 5000),
  waspada_threshold integer NOT NULL DEFAULT 4 CHECK (waspada_threshold BETWEEN 2 AND 10),
  siaga_threshold integer NOT NULL DEFAULT 6 CHECK (siaga_threshold > waspada_threshold AND siaga_threshold <= 20),
  weather_cache_minutes integer NOT NULL DEFAULT 15 CHECK (weather_cache_minutes BETWEEN 1 AND 180),
  report_rate_limit_max integer NOT NULL DEFAULT 15 CHECK (report_rate_limit_max BETWEEN 1 AND 300),
  public_redact_reporter boolean NOT NULL DEFAULT true,
  updated_at timestamptz NOT NULL DEFAULT now()
);

INSERT INTO public.operational_settings (id) VALUES (1) ON CONFLICT (id) DO NOTHING;

ALTER TABLE public.operational_settings ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS operational_settings_read_admin ON public.operational_settings;
CREATE POLICY operational_settings_read_admin
  ON public.operational_settings
  FOR SELECT
  TO authenticated
  USING ((auth.jwt() -> 'app_metadata' ->> 'role') = 'admin');

GRANT SELECT ON public.operational_settings TO authenticated;
GRANT ALL ON public.operational_settings TO service_role;

COMMIT;
