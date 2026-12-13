-- Additive backend-only analytics. Never execute automatically at application startup.
BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '60s';
CREATE TABLE public.daily_visitors (
  day VARCHAR(10) NOT NULL,
  "visitorHash" VARCHAR(64) NOT NULL,
  CONSTRAINT daily_visitors_pkey PRIMARY KEY (day, "visitorHash"),
  CONSTRAINT daily_visitors_day_check CHECK (day ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'),
  CONSTRAINT daily_visitors_hash_check CHECK ("visitorHash" ~ '^[0-9a-f]{64}$')
);
ALTER TABLE public.daily_visitors ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.daily_visitors FROM PUBLIC, agreementprint_runtime;
DO $$
DECLARE api_name text;
BEGIN
  FOREACH api_name IN ARRAY ARRAY['anon','authenticated','service_role'] LOOP
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname=api_name) THEN
      EXECUTE format('REVOKE ALL ON public.daily_visitors FROM %I', api_name);
    END IF;
  END LOOP;
END $$;
GRANT SELECT, INSERT ON public.daily_visitors TO agreementprint_runtime;
CREATE POLICY agreementprint_backend_guard ON public.daily_visitors
  AS RESTRICTIVE FOR ALL TO PUBLIC
  USING (pg_catalog.pg_has_role(current_user, 'agreementprint_runtime', 'USAGE'))
  WITH CHECK (pg_catalog.pg_has_role(current_user, 'agreementprint_runtime', 'USAGE'));
CREATE POLICY agreementprint_runtime_select ON public.daily_visitors
  FOR SELECT TO agreementprint_runtime
  USING (pg_catalog.pg_has_role(current_user, 'agreementprint_runtime', 'USAGE'));
CREATE POLICY agreementprint_runtime_insert ON public.daily_visitors
  FOR INSERT TO agreementprint_runtime
  WITH CHECK (pg_catalog.pg_has_role(current_user, 'agreementprint_runtime', 'USAGE'));
COMMIT;
