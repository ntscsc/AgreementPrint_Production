-- Approved backend-only authorizers. Never grant API/PUBLIC table access.
-- Additive: previous migrations, including the deny-stage hardening, stay immutable.
BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '60s';
SET LOCAL search_path = pg_catalog, public;

DO $runtime$
DECLARE
  app_tables constant text[] := ARRAY[
    'customers','admins','refresh_tokens','admin_refresh_tokens','otp_challenges',
    'brokers','agreement_types','agreement_templates','agreements',
    'house_rental_agreement_details','lease_agreement_details','shop_rental_agreement_details',
    'customized_agreement_details','documents','orders','payments','commissions',
    'stamp_paper_options','order_status_history','activity_logs','notifications',
    'rent_receipt_batches','pricing_revisions'
  ];
  table_name text;
  operation text;
  relation_oid oid;
  runtime_oid oid;
  api_oid oid;
  api_name text;
  columns_sql text;
  predicate constant text := 'pg_catalog.pg_has_role(current_user, ''agreementprint_runtime'', ''USAGE'')';
BEGIN
  SELECT oid INTO runtime_oid FROM pg_roles WHERE rolname='agreementprint_runtime';
  IF runtime_oid IS NULL OR EXISTS(SELECT 1 FROM pg_roles WHERE oid=runtime_oid AND
      (rolcanlogin OR rolsuper OR rolbypassrls OR rolcreatedb OR rolcreaterole OR rolreplication))
    OR EXISTS(SELECT 1 FROM pg_auth_members WHERE member=runtime_oid)
    OR EXISTS(SELECT 1 FROM pg_class WHERE relowner=runtime_oid) THEN
    RAISE EXCEPTION 'Reviewed safe runtime privilege group is required';
  END IF;

  -- Runtime never reads or writes privileged Prisma history, including column ACLs.
  REVOKE ALL PRIVILEGES ON TABLE public._prisma_migrations FROM agreementprint_runtime;
  SELECT string_agg(quote_ident(attname),', ' ORDER BY attnum) INTO columns_sql
    FROM pg_attribute WHERE attrelid='public._prisma_migrations'::regclass AND attnum>0 AND NOT attisdropped;
  EXECUTE format('REVOKE ALL PRIVILEGES (%s) ON TABLE public._prisma_migrations FROM agreementprint_runtime',columns_sql);

  -- Admin creation/password/status changes are privileged provisioning operations.
  -- The application authentication path updates only lastLoginAt and Prisma updatedAt.
  REVOKE UPDATE ON TABLE public.admins FROM agreementprint_runtime;
  GRANT UPDATE ("lastLoginAt","updatedAt") ON public.admins TO agreementprint_runtime;

  FOREACH table_name IN ARRAY app_tables LOOP
    relation_oid := to_regclass(format('public.%I',table_name));
    IF relation_oid IS NULL OR NOT EXISTS(SELECT 1 FROM pg_class WHERE oid=relation_oid
       AND relkind='r' AND relrowsecurity AND NOT relforcerowsecurity)
      OR NOT EXISTS(SELECT 1 FROM pg_policy WHERE polrelid=relation_oid
         AND polname='agreementprint_backend_guard' AND NOT polpermissive)
      OR EXISTS(SELECT 1 FROM pg_policy WHERE polrelid=relation_oid AND polpermissive) THEN
      RAISE EXCEPTION 'Unexpected RLS state on public.%: review before authorizing runtime',table_name;
    END IF;
    -- Each authorizer is scoped to the backend group and only to an allowed ACL
    -- operation. Restrictive guard continues to deny API roles after accidental grants.
    FOREACH operation IN ARRAY ARRAY['SELECT','INSERT','UPDATE','DELETE'] LOOP
      IF NOT (has_table_privilege(runtime_oid,relation_oid,operation)
          OR (operation='UPDATE' AND has_any_column_privilege(runtime_oid,relation_oid,'UPDATE'))) THEN
        CONTINUE;
      END IF;
      EXECUTE format('CREATE POLICY %I ON public.%I AS PERMISSIVE FOR %s TO agreementprint_runtime %s',
        'agreementprint_runtime_'||lower(operation),table_name,operation,
        CASE operation WHEN 'INSERT' THEN format('WITH CHECK (%s)',predicate)
          WHEN 'UPDATE' THEN format('USING (%s) WITH CHECK (%s)',predicate,predicate)
          ELSE format('USING (%s)',predicate) END);
    END LOOP;
  END LOOP;

  FOREACH api_name IN ARRAY ARRAY['anon','authenticated','service_role'] LOOP
    SELECT oid INTO api_oid FROM pg_roles WHERE rolname=api_name;
    IF api_oid IS NULL THEN CONTINUE; END IF;
    IF pg_has_role(api_oid,runtime_oid,'MEMBER') THEN
      RAISE EXCEPTION 'API role must not inherit the backend runtime group';
    END IF;
    FOREACH table_name IN ARRAY app_tables||ARRAY['_prisma_migrations'] LOOP
      relation_oid := to_regclass(format('public.%I',table_name));
      IF has_table_privilege(api_oid,relation_oid,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER')
        OR has_any_column_privilege(api_oid,relation_oid,'SELECT,INSERT,UPDATE,REFERENCES') THEN
        RAISE EXCEPTION 'API role still has effective application privileges';
      END IF;
    END LOOP;
  END LOOP;
END
$runtime$;
COMMIT;
