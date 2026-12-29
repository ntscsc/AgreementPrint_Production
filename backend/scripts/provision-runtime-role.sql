-- MANUAL privileged operation; this file is never executed by application startup.
-- Run only after migration/policies are reviewed and deployed. This creates NO password.
-- In interactive psql, set the password afterwards with: \password agreementprint_app
-- Do not put a password literal in this file or a saved SQL editor query.
BEGIN;
SET LOCAL lock_timeout='5s';
SET LOCAL search_path=pg_catalog,public;
DO $provision$
BEGIN
  IF NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname='agreementprint_runtime' AND NOT rolcanlogin
    AND NOT rolsuper AND NOT rolcreatedb AND NOT rolcreaterole AND NOT rolreplication AND NOT rolbypassrls) THEN
    RAISE EXCEPTION 'Reviewed database-security migration/privilege role is required first';
  END IF;
  -- Require reviewed backend-only authorizers on all 26 application tables.
  -- Migration metadata must remain completely inaccessible to the runtime.
  IF (SELECT count(DISTINCT p.polrelid) FROM pg_policy p
      JOIN pg_class c ON c.oid=p.polrelid JOIN pg_namespace n ON n.oid=c.relnamespace
      WHERE n.nspname='public' AND c.relname=ANY(ARRAY[
        'customers','admins','refresh_tokens','admin_refresh_tokens','otp_challenges',
        'brokers','agreement_types','agreement_templates','agreements',
        'house_rental_agreement_details','lease_agreement_details','shop_rental_agreement_details','shop_lease_agreement_details',
        'customized_agreement_details','documents','orders','payments','commissions',
        'stamp_paper_options','order_status_history','activity_logs','notifications',
        'rent_receipt_batches','pricing_revisions','daily_visitors','visitor_activity']) AND p.polpermissive
        AND p.polroles=ARRAY[(SELECT oid FROM pg_roles WHERE rolname='agreementprint_runtime')]::oid[]) < 26 THEN
    RAISE EXCEPTION 'Runtime cutover blocked: reviewed backend authorizing policies are required on all 26 application tables';
  END IF;
  IF has_table_privilege('agreementprint_runtime','public._prisma_migrations','SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER')
    OR has_any_column_privilege('agreementprint_runtime','public._prisma_migrations','SELECT,INSERT,UPDATE,REFERENCES') THEN
    RAISE EXCEPTION 'Runtime migration-metadata privileges must be revoked first';
  END IF;
  IF EXISTS(SELECT 1 FROM pg_roles WHERE rolname='agreementprint_app') THEN
    RAISE EXCEPTION 'agreementprint_app already exists: inspect it privately; do not reset an existing role automatically';
  END IF;
  CREATE ROLE agreementprint_app LOGIN INHERIT NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS;
  GRANT agreementprint_runtime TO agreementprint_app;
  ALTER ROLE agreementprint_app SET search_path=pg_catalog,public;
END
$provision$;
COMMIT;
