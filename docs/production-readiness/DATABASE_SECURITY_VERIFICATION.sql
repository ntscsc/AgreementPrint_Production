-- READ ONLY: no customer rows, password hashes, tokens or function bodies are selected.
-- Run as the migration administrator before/after deployment, then the candidate runtime.
-- Runtime has NO table or column migration-history access. Use DIRECT_URL for history checks.
BEGIN TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY;

SELECT current_user AS effective_role, session_user AS login_role,
       r.rolsuper, r.rolcreatedb, r.rolcreaterole, r.rolreplication, r.rolbypassrls,
       has_schema_privilege(current_user,'public','CREATE') AS can_create_public_objects,
       has_database_privilege(current_user,current_database(),'CREATE') AS can_create_schemas,
       has_database_privilege(current_user,current_database(),'TEMPORARY') AS can_create_temp_objects
FROM pg_roles r WHERE r.rolname=current_user;

-- Expect 23 model tables + migration metadata. RLS true, FORCE false.
WITH app(name) AS (VALUES
 ('customers'),('admins'),('refresh_tokens'),('admin_refresh_tokens'),('otp_challenges'),
 ('brokers'),('agreement_types'),('agreement_templates'),('agreements'),
 ('house_rental_agreement_details'),('lease_agreement_details'),('shop_rental_agreement_details'),
 ('customized_agreement_details'),('documents'),('orders'),('payments'),('commissions'),
 ('stamp_paper_options'),('order_status_history'),('activity_logs'),('notifications'),
 ('rent_receipt_batches'),('pricing_revisions'),('_prisma_migrations'))
SELECT a.name, c.relkind, pg_get_userbyid(c.relowner) AS owner,
       c.relrowsecurity AS rls_enabled, c.relforcerowsecurity AS force_rls
FROM app a LEFT JOIN pg_namespace n ON n.nspname='public'
LEFT JOIN pg_class c ON c.relnamespace=n.oid AND c.relname=a.name ORDER BY a.name;

-- No API role should have either table-level or independent column privileges.
-- Missing Supabase roles simply produce no rows for those roles.
WITH api AS (SELECT oid,rolname FROM pg_roles WHERE rolname IN ('anon','authenticated','service_role'))
SELECT api.rolname,c.relname,
 has_table_privilege(api.oid,c.oid,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER') AS any_table_access,
 has_any_column_privilege(api.oid,c.oid,'SELECT,INSERT,UPDATE,REFERENCES') AS any_column_access
FROM api CROSS JOIN pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
WHERE n.nspname='public' AND c.relkind IN ('r','v','m') ORDER BY api.rolname,c.relname;

-- API role access must be false. Runtime USAGE only on application-owned serials;
-- it must not have sequence UPDATE/setval or table TRUNCATE/grant options.
SELECT r.rolname,c.relname,
 has_sequence_privilege(r.oid,c.oid,'USAGE') AS usage,
 has_sequence_privilege(r.oid,c.oid,'SELECT') AS read_state,
 has_sequence_privilege(r.oid,c.oid,'UPDATE') AS change_state
FROM pg_roles r CROSS JOIN pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
WHERE n.nspname='public' AND c.relkind='S'
 AND r.rolname IN ('anon','authenticated','service_role','agreementprint_runtime','agreementprint_app')
ORDER BY r.rolname,c.relname;

SELECT r.rolname,c.relname,
 has_table_privilege(r.oid,c.oid,'SELECT') AS can_select_all_columns,
 has_table_privilege(r.oid,c.oid,'INSERT') AS can_insert,
 has_table_privilege(r.oid,c.oid,'UPDATE') AS can_update,
 has_table_privilege(r.oid,c.oid,'DELETE') AS can_delete,
 has_table_privilege(r.oid,c.oid,'TRUNCATE') AS can_truncate,
 has_table_privilege(r.oid,c.oid,'SELECT WITH GRANT OPTION,INSERT WITH GRANT OPTION,UPDATE WITH GRANT OPTION,DELETE WITH GRANT OPTION') AS can_delegate
FROM pg_roles r CROSS JOIN pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
WHERE n.nspname='public' AND c.relkind='r'
 AND r.rolname IN ('agreementprint_runtime','agreementprint_app') ORDER BY r.rolname,c.relname;

SELECT grantee,table_name,column_name,privilege_type,is_grantable
FROM information_schema.column_privileges
WHERE table_schema='public' AND table_name='_prisma_migrations'
 AND grantee IN ('PUBLIC','anon','authenticated','service_role','agreementprint_runtime','agreementprint_app')
ORDER BY grantee,column_name,privilege_type;

-- Must be false for both runtime privilege group and provisioned login.
SELECT r.rolname,
 has_table_privilege(r.oid,'public._prisma_migrations','SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER') AS metadata_table_access,
 has_any_column_privilege(r.oid,'public._prisma_migrations','SELECT,INSERT,UPDATE,REFERENCES') AS metadata_column_access
FROM pg_roles r WHERE r.rolname IN ('agreementprint_runtime','agreementprint_app');

-- Admin UPDATE must be limited to these two timestamp columns; SELECT is required
-- for authentication. No runtime INSERT/DELETE/password/status/role provisioning.
SELECT r.rolname,a.attname,
 has_column_privilege(r.oid,a.attrelid,a.attnum,'UPDATE') AS can_update,
 has_column_privilege(r.oid,a.attrelid,a.attnum,'UPDATE WITH GRANT OPTION') AS can_delegate
FROM pg_roles r CROSS JOIN pg_attribute a
WHERE a.attrelid='public.admins'::regclass AND a.attnum>0 AND NOT a.attisdropped
 AND r.rolname IN ('agreementprint_runtime','agreementprint_app') ORDER BY r.rolname,a.attnum;

-- Expect 23 application tables with authorizers, each exclusively TO runtime.
-- Migration history has only its restrictive guard and zero runtime ACLs.
SELECT tablename,count(*) FILTER (WHERE permissive='PERMISSIVE') AS authorizing_policies,
 bool_and(permissive='RESTRICTIVE' OR roles=ARRAY['agreementprint_runtime']::name[]) AS authorizers_backend_only
FROM pg_policies WHERE schemaname='public' GROUP BY tablename ORDER BY tablename;

-- Policies must never authorize PUBLIC, anon, authenticated or service_role.
-- A restrictive PUBLIC guard is a deny condition, not an authorizing policy.
SELECT schemaname,tablename,policyname,permissive,roles,cmd,qual,with_check
FROM pg_policies WHERE schemaname='public' ORDER BY tablename,policyname;

-- No passwords/password hashes are queried from the role catalogs.
SELECT rolname,rolcanlogin,rolinherit,rolsuper,rolcreatedb,rolcreaterole,rolreplication,rolbypassrls
FROM pg_roles WHERE rolname IN ('agreementprint_runtime','agreementprint_app','anon','authenticated','service_role')
ORDER BY rolname;
SELECT parent.rolname AS granted_role,member.rolname AS member_role,m.admin_option
FROM pg_auth_members m JOIN pg_roles parent ON parent.oid=m.roleid JOIN pg_roles member ON member.oid=m.member
WHERE parent.rolname IN ('agreementprint_runtime','agreementprint_app')
 OR member.rolname IN ('agreementprint_runtime','agreementprint_app','anon','authenticated','service_role')
ORDER BY parent.rolname,member.rolname;

-- Creator-specific global and per-schema defaults both need review. Global defaults
-- do not automatically transfer when a different role creates future objects.
SELECT pg_get_userbyid(d.defaclrole) AS creator,
 CASE WHEN d.defaclnamespace=0 THEN '<all schemas>' ELSE n.nspname END AS scope,
 d.defaclobjtype,d.defaclacl::text AS acl
FROM pg_default_acl d LEFT JOIN pg_namespace n ON n.oid=d.defaclnamespace
WHERE d.defaclnamespace=0 OR n.nspname='public'
ORDER BY creator,scope,d.defaclobjtype;

-- Inventory views/routines and effective EXECUTE. Bodies are deliberately omitted:
-- unknown function definitions may themselves contain secrets. Audit privately.
SELECT c.relname,c.relkind,pg_get_userbyid(c.relowner) AS owner,c.relacl::text AS acl
FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
WHERE n.nspname='public' AND c.relkind IN ('v','m','f') ORDER BY c.relname;
SELECT p.proname,pg_get_function_identity_arguments(p.oid) AS arguments,
 pg_get_userbyid(p.proowner) AS owner,p.prosecdef AS security_definer,
 r.rolname,has_function_privilege(r.oid,p.oid,'EXECUTE') AS can_execute,
 EXISTS(SELECT 1 FROM pg_depend d WHERE d.classid='pg_proc'::regclass AND d.objid=p.oid AND d.deptype='e') AS extension_member
FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
CROSS JOIN pg_roles r
WHERE n.nspname='public' AND p.prokind IN ('f','p')
 AND r.rolname IN ('anon','authenticated','service_role','agreementprint_runtime','agreementprint_app')
ORDER BY p.proname,arguments,r.rolname;

-- Ownership outside the expected migration owner needs review before deployment.
SELECT n.nspname,c.relname,pg_get_userbyid(c.relowner) AS owner,c.relkind
FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
WHERE n.nspname='public' AND c.relkind IN ('r','v','m','S','f') ORDER BY c.relname;

COMMIT;
