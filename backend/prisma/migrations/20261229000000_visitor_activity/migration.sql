-- Additive backend-only analytics. Never execute automatically at application startup.
BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '60s';
CREATE TABLE public.visitor_activity (
  hash VARCHAR(64) PRIMARY KEY CHECK (hash ~ '^[0-9a-f]{64}$'),
  seen TIMESTAMPTZ(3) NOT NULL
);
CREATE INDEX visitor_activity_seen_idx ON public.visitor_activity(seen);
ALTER TABLE public.visitor_activity ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.visitor_activity FROM PUBLIC, agreementprint_runtime;
DO $$
DECLARE api_name text;
BEGIN
  FOREACH api_name IN ARRAY ARRAY['anon','authenticated','service_role'] LOOP
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname=api_name) THEN
      EXECUTE format('REVOKE ALL ON public.visitor_activity FROM %I', api_name);
    END IF;
  END LOOP;
END $$;
GRANT SELECT, INSERT ON public.visitor_activity TO agreementprint_runtime;
CREATE POLICY agreementprint_backend_guard ON public.visitor_activity
  AS RESTRICTIVE FOR ALL TO PUBLIC
  USING (pg_catalog.pg_has_role(current_user, 'agreementprint_runtime', 'USAGE'))
  WITH CHECK (pg_catalog.pg_has_role(current_user, 'agreementprint_runtime', 'USAGE'));
CREATE POLICY agreementprint_runtime_select ON public.visitor_activity
  FOR SELECT TO agreementprint_runtime
  USING (pg_catalog.pg_has_role(current_user, 'agreementprint_runtime', 'USAGE'));
CREATE POLICY agreementprint_runtime_insert ON public.visitor_activity
  FOR INSERT TO agreementprint_runtime
  WITH CHECK (pg_catalog.pg_has_role(current_user, 'agreementprint_runtime', 'USAGE'));
GRANT UPDATE (seen) ON public.visitor_activity TO agreementprint_runtime;
CREATE POLICY agreementprint_runtime_update ON public.visitor_activity
  FOR UPDATE TO agreementprint_runtime USING (true) WITH CHECK (true);
COMMIT;
