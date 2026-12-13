-- AgreementPrint: private backend-only database access. No credentials in migrations.
-- Existing owners retain access; runtime credentials/membership are provisioned separately.
-- Intentionally scoped to application tables and non-extension public routines/views
-- owned by this migration owner. Supabase-managed schemas/roles are never rewritten.
BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '60s';
SET LOCAL search_path = pg_catalog, public;

DO $hardening$
DECLARE
  application_tables constant text[] := ARRAY[
    'customers', 'admins', 'refresh_tokens', 'admin_refresh_tokens', 'otp_challenges',
    'brokers', 'agreement_types', 'agreement_templates', 'agreements',
    'house_rental_agreement_details', 'lease_agreement_details',
    'shop_rental_agreement_details', 'customized_agreement_details', 'documents',
    'orders', 'payments', 'commissions', 'stamp_paper_options',
    'order_status_history', 'activity_logs', 'notifications',
    'rent_receipt_batches', 'pricing_revisions'
  ];
  protected_tables text[] := application_tables || ARRAY['_prisma_migrations'];
  target_name text;
  target_oid oid;
  role_name text;
  role_sql text;
  role_oid oid;
  runtime_oid oid;
  columns_sql text;
  privileges_sql text;
  object_record record;
  owner_oid oid := (SELECT oid FROM pg_roles WHERE rolname = current_user);
BEGIN
  -- Fail closed on a role-name collision rather than trusting an elevated/login role.
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'agreementprint_runtime') THEN
    CREATE ROLE agreementprint_runtime NOLOGIN INHERIT NOSUPERUSER NOCREATEDB
      NOCREATEROLE NOREPLICATION NOBYPASSRLS;
  END IF;
  SELECT oid INTO runtime_oid FROM pg_roles WHERE rolname = 'agreementprint_runtime';
  IF EXISTS (SELECT 1 FROM pg_roles WHERE oid = runtime_oid AND
      (rolcanlogin OR rolsuper OR rolcreatedb OR rolcreaterole OR rolreplication OR rolbypassrls))
    OR EXISTS (SELECT 1 FROM pg_auth_members WHERE member = runtime_oid)
    OR EXISTS (SELECT 1 FROM pg_class WHERE relowner = runtime_oid)
  THEN
    RAISE EXCEPTION 'Unsafe agreementprint_runtime role: review attributes, memberships and ownership before deploying';
  END IF;
  FOREACH role_name IN ARRAY ARRAY['anon', 'authenticated', 'service_role'] LOOP
    SELECT oid INTO role_oid FROM pg_roles WHERE rolname = role_name;
    IF role_oid IS NOT NULL AND pg_has_role(role_oid, runtime_oid, 'MEMBER') THEN
      RAISE EXCEPTION 'API role inherits agreementprint_runtime; remove unsafe membership before deploying';
    END IF;
  END LOOP;

  FOREACH target_name IN ARRAY protected_tables LOOP
    SELECT c.oid INTO target_oid FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
      WHERE n.nspname='public' AND c.relname=target_name AND c.relkind='r';
    IF target_oid IS NULL THEN
      RAISE EXCEPTION 'Expected application table public.% is missing or not an ordinary table', target_name;
    END IF;
    IF EXISTS (SELECT 1 FROM pg_policy WHERE polrelid=target_oid) THEN
      RAISE EXCEPTION 'Unexpected existing RLS policies on public.%: audit them before deploying', target_name;
    END IF;
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', target_name);
    -- No FORCE RLS: the existing postgres/owner runtime and migration path remain valid.
    SELECT string_agg(quote_ident(attname), ', ' ORDER BY attnum) INTO columns_sql
      FROM pg_attribute WHERE attrelid=target_oid AND attnum>0 AND NOT attisdropped;
    FOREACH role_name IN ARRAY ARRAY['PUBLIC','anon','authenticated','service_role','agreementprint_runtime'] LOOP
      IF role_name <> 'PUBLIC' AND NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname=role_name) THEN CONTINUE; END IF;
      role_sql := CASE WHEN role_name='PUBLIC' THEN 'PUBLIC' ELSE quote_ident(role_name) END;
      EXECUTE format('REVOKE ALL PRIVILEGES ON TABLE public.%I FROM %s', target_name, role_sql);
      -- Table REVOKE does not remove independent column grants.
      EXECUTE format('REVOKE ALL PRIVILEGES (%s) ON TABLE public.%I FROM %s', columns_sql, target_name, role_sql);
    END LOOP;

    -- Restrictive defense-in-depth also blocks accidental future API grants.
    EXECUTE format(
      'CREATE POLICY agreementprint_backend_guard ON public.%I AS RESTRICTIVE FOR ALL TO PUBLIC USING (pg_catalog.pg_has_role(current_user, ''agreementprint_runtime'', ''USAGE'')) WITH CHECK (pg_catalog.pg_has_role(current_user, ''agreementprint_runtime'', ''USAGE''))',
      target_name);

    IF target_name='_prisma_migrations' THEN
      -- Startup/readiness use these four columns. Runtime cannot write migration history
      -- or read error logs, nor deploy migrations; the privileged DIRECT_URL does that.
      EXECUTE 'GRANT SELECT (migration_name, checksum, finished_at, rolled_back_at) ON public._prisma_migrations TO agreementprint_runtime';
    ELSE
      privileges_sql := CASE
        WHEN target_name IN ('activity_logs','order_status_history','pricing_revisions','rent_receipt_batches') THEN 'SELECT, INSERT'
        WHEN target_name='admins' THEN 'SELECT, UPDATE'
        WHEN target_name IN ('agreement_types','agreement_templates','refresh_tokens','admin_refresh_tokens','otp_challenges') THEN 'SELECT, INSERT, UPDATE, DELETE'
        ELSE 'SELECT, INSERT, UPDATE'
      END;
      EXECUTE format('GRANT %s ON TABLE public.%I TO agreementprint_runtime', privileges_sql, target_name);
    END IF;
  END LOOP;

  -- Only sequences owned by application columns (currently the pricing revision serial).
  FOR object_record IN
    SELECT DISTINCT s.oid, n.nspname, s.relname
    FROM pg_class s JOIN pg_namespace n ON n.oid=s.relnamespace
    JOIN pg_depend d ON d.objid=s.oid AND d.classid='pg_class'::regclass AND d.deptype IN ('a','i')
    JOIN pg_class t ON t.oid=d.refobjid JOIN pg_namespace tn ON tn.oid=t.relnamespace
    WHERE s.relkind='S' AND n.nspname='public' AND tn.nspname='public' AND t.relname=ANY(protected_tables)
  LOOP
    FOREACH role_name IN ARRAY ARRAY['PUBLIC','anon','authenticated','service_role','agreementprint_runtime'] LOOP
      IF role_name <> 'PUBLIC' AND NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname=role_name) THEN CONTINUE; END IF;
      role_sql := CASE WHEN role_name='PUBLIC' THEN 'PUBLIC' ELSE quote_ident(role_name) END;
      EXECUTE format('REVOKE ALL PRIVILEGES ON SEQUENCE %I.%I FROM %s', object_record.nspname, object_record.relname, role_sql);
    END LOOP;
    EXECUTE format('GRANT USAGE ON SEQUENCE %I.%I TO agreementprint_runtime', object_record.nspname, object_record.relname);
  END LOOP;

  -- Owner-backed views/functions can expose data despite table ACL/RLS. The application
  -- has no dependency on public views or custom SQL functions. Do not touch extensions
  -- or any auth/storage/vault/internal-schema object.
  FOR object_record IN
    SELECT c.oid,c.relname FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
    WHERE n.nspname='public' AND c.relkind IN ('v','m') AND c.relowner=owner_oid
      AND NOT EXISTS (SELECT 1 FROM pg_depend d WHERE d.classid='pg_class'::regclass AND d.objid=c.oid AND d.deptype='e')
  LOOP
    FOREACH role_name IN ARRAY ARRAY['PUBLIC','anon','authenticated','service_role','agreementprint_runtime'] LOOP
      IF role_name <> 'PUBLIC' AND NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname=role_name) THEN CONTINUE; END IF;
      role_sql := CASE WHEN role_name='PUBLIC' THEN 'PUBLIC' ELSE quote_ident(role_name) END;
      EXECUTE format('REVOKE ALL PRIVILEGES ON TABLE public.%I FROM %s',object_record.relname,role_sql);
      SELECT string_agg(quote_ident(attname), ', ' ORDER BY attnum) INTO columns_sql
        FROM pg_attribute WHERE attrelid=object_record.oid AND attnum>0 AND NOT attisdropped;
      EXECUTE format('REVOKE ALL PRIVILEGES (%s) ON TABLE public.%I FROM %s',columns_sql,object_record.relname,role_sql);
    END LOOP;
  END LOOP;
  FOR object_record IN
    SELECT p.oid,p.proname,pg_get_function_identity_arguments(p.oid) AS arguments
    FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
    WHERE n.nspname='public' AND p.proowner=owner_oid AND p.prokind IN ('f','p')
      AND NOT EXISTS (SELECT 1 FROM pg_depend d WHERE d.classid='pg_proc'::regclass AND d.objid=p.oid AND d.deptype='e')
  LOOP
    FOREACH role_name IN ARRAY ARRAY['PUBLIC','anon','authenticated','service_role','agreementprint_runtime'] LOOP
      IF role_name <> 'PUBLIC' AND NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname=role_name) THEN CONTINUE; END IF;
      role_sql := CASE WHEN role_name='PUBLIC' THEN 'PUBLIC' ELSE quote_ident(role_name) END;
      EXECUTE format('REVOKE ALL PRIVILEGES ON ROUTINE public.%I(%s) FROM %s',object_record.proname,object_record.arguments,role_sql);
    END LOOP;
  END LOOP;

  -- Prevent persistent schema creation and inherited temporary-object DDL. These are
  -- database-level PUBLIC defaults, not modifications to Supabase-managed schemas.
  EXECUTE format('REVOKE CREATE, TEMPORARY ON DATABASE %I FROM PUBLIC',current_database());
  REVOKE CREATE ON SCHEMA public FROM PUBLIC;
  FOREACH role_name IN ARRAY ARRAY['anon','authenticated','agreementprint_runtime'] LOOP
    IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname=role_name) THEN CONTINUE; END IF;
    EXECUTE format('REVOKE CREATE, TEMPORARY ON DATABASE %I FROM %I',current_database(),role_name);
    EXECUTE format('REVOKE CREATE ON SCHEMA public FROM %I',role_name);
  END LOOP;
  GRANT USAGE ON SCHEMA public TO agreementprint_runtime;
  EXECUTE format('GRANT CONNECT ON DATABASE %I TO agreementprint_runtime',current_database());

  -- Defaults are creator-specific. Remove both global and schema-specific API grants;
  -- a schema-only revoke cannot undo a global grant. PUBLIC EXECUTE is a built-in
  -- global function default: revoking it globally for THIS owner is required. Existing
  -- managed functions/schemas are unchanged; future functions need explicit grants.
  FOREACH role_name IN ARRAY ARRAY['PUBLIC','anon','authenticated','service_role','agreementprint_runtime'] LOOP
    IF role_name <> 'PUBLIC' AND NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname=role_name) THEN CONTINUE; END IF;
    role_sql := CASE WHEN role_name='PUBLIC' THEN 'PUBLIC' ELSE quote_ident(role_name) END;
    EXECUTE format('ALTER DEFAULT PRIVILEGES FOR ROLE %I REVOKE ALL PRIVILEGES ON TABLES FROM %s',current_user,role_sql);
    EXECUTE format('ALTER DEFAULT PRIVILEGES FOR ROLE %I REVOKE ALL PRIVILEGES ON SEQUENCES FROM %s',current_user,role_sql);
    EXECUTE format('ALTER DEFAULT PRIVILEGES FOR ROLE %I REVOKE ALL PRIVILEGES ON FUNCTIONS FROM %s',current_user,role_sql);
    EXECUTE format('ALTER DEFAULT PRIVILEGES FOR ROLE %I IN SCHEMA public REVOKE ALL PRIVILEGES ON TABLES FROM %s',current_user,role_sql);
    EXECUTE format('ALTER DEFAULT PRIVILEGES FOR ROLE %I IN SCHEMA public REVOKE ALL PRIVILEGES ON SEQUENCES FROM %s',current_user,role_sql);
    EXECUTE format('ALTER DEFAULT PRIVILEGES FOR ROLE %I IN SCHEMA public REVOKE ALL PRIVILEGES ON FUNCTIONS FROM %s',current_user,role_sql);
  END LOOP;

  -- Refuse unsafe inherited/owner API access instead of silently claiming success.
  FOREACH role_name IN ARRAY ARRAY['anon','authenticated','service_role'] LOOP
    SELECT oid INTO role_oid FROM pg_roles WHERE rolname=role_name;
    IF role_oid IS NULL THEN CONTINUE; END IF;
    FOREACH target_name IN ARRAY protected_tables LOOP
      target_oid := to_regclass(format('public.%I',target_name));
      IF has_table_privilege(role_oid,target_oid,'SELECT, INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER')
        OR has_any_column_privilege(role_oid,target_oid,'SELECT, INSERT, UPDATE, REFERENCES') THEN
        RAISE EXCEPTION 'API role still has effective application access via ownership/inheritance; review role graph before deploying';
      END IF;
    END LOOP;
  END LOOP;
END
$hardening$;

-- Runtime authorizing policies are added only after resolving the explicit policy
-- requirement. The restrictive guard above always denies API roles independently.
COMMIT;
