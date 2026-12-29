// Shared by compiled startup and the explicit candidate check. Catalogs + empty
// model SELECTs only: no migration-history access, writes, credentials or row output.
const { Prisma } = require('@prisma/client');
const quote = (name) => '"' + name.replace(/"/g, '""') + '"';
const appendOnly = new Set([
  'daily_visitors',
  'activity_logs',
  'order_status_history',
  'pricing_revisions',
  'rent_receipt_batches',
]);
// Column-scoped UPDATE still requires an RLS UPDATE policy.
const updateColumns = new Map([
  ['admins', ['lastLoginAt', 'updatedAt']],
  ['visitor_activity', ['seen']],
]);
const deletable = new Set([
  'agreements',
  'agreement_types',
  'agreement_templates',
  'refresh_tokens',
  'admin_refresh_tokens',
  'otp_challenges',
]);

class RuntimeValidationError extends Error {}

async function checkRuntimeDatabase(db, progress = () => {}) {
  progress("transaction");
  return db.$transaction(
    async (tx) => {
      await tx.$executeRawUnsafe('SET TRANSACTION READ ONLY');
      await tx.$executeRawUnsafe("SET LOCAL statement_timeout='15s'");
      progress("login and membership");
      const [role] =
        await tx.$queryRawUnsafe(`SELECT (session_user=current_user) AS original_login,r.oid,r.rolsuper,r.rolcreatedb,r.rolcreaterole,r.rolreplication,r.rolbypassrls,r.rolcanlogin,r.rolinherit,
      has_database_privilege(current_user,current_database(),'CREATE,TEMPORARY') AS database_ddl
      FROM pg_roles r WHERE r.rolname=current_user`);
      if (
        !role ||
        !role.rolcanlogin ||
        !role.rolinherit ||
        role.rolsuper ||
        role.rolcreatedb ||
        role.rolcreaterole ||
        role.rolreplication ||
        role.rolbypassrls ||
        role.database_ddl
      )
        throw new RuntimeValidationError(
          'Candidate must be an inheriting login without administrative, bypass or database DDL privileges'
        );
      if (!role.original_login)
        throw new RuntimeValidationError('Candidate must connect directly as its dedicated login, without SET ROLE');
      const parents = await tx.$queryRawUnsafe(
        `SELECT r.oid,r.rolname,r.rolcanlogin,(r.rolsuper OR r.rolcreatedb OR r.rolcreaterole OR r.rolreplication OR r.rolbypassrls) AS elevated FROM pg_roles r WHERE r.oid<>$1 AND pg_has_role($1,r.oid,'MEMBER')`,
        role.oid
      );
      if (parents.length !== 1 || parents[0].rolname !== 'agreementprint_runtime')
        throw new RuntimeValidationError(
          'Candidate must inherit only the reviewed agreementprint_runtime privilege group'
        );
      if (parents[0].rolcanlogin || parents[0].elevated)
        throw new RuntimeValidationError('Candidate privilege group must remain non-login and non-administrative');
      progress("ownership and DDL");
      const owned = await tx.$queryRawUnsafe(
        `SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
      WHERE c.relowner IN ($1::oid,$2::oid) AND n.nspname NOT IN ('pg_catalog','information_schema')
      UNION ALL SELECT 1 FROM pg_proc p WHERE p.proowner IN ($1::oid,$2::oid)
      UNION ALL SELECT 1 FROM pg_namespace n WHERE n.nspowner IN ($1::oid,$2::oid)
      UNION ALL SELECT 1 FROM pg_database d WHERE d.datdba IN ($1::oid,$2::oid)`,
        role.oid,
        parents[0].oid
      );
      if (owned.length) throw new RuntimeValidationError('Candidate must not own database objects');
      const writableSchemas = await tx.$queryRawUnsafe(
        `SELECT n.oid FROM pg_namespace n WHERE has_schema_privilege(current_user,n.oid,'CREATE')`
      );
      if (writableSchemas.length)
        throw new RuntimeValidationError('Candidate has schema DDL access; review direct and inherited grants');
      progress("migration metadata privileges");
      const [metadata] = await tx.$queryRawUnsafe(`SELECT
      has_table_privilege(current_user,'public._prisma_migrations','SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER') OR
      has_any_column_privilege(current_user,'public._prisma_migrations','SELECT,INSERT,UPDATE,REFERENCES') AS access`);
      if (metadata.access)
        throw new RuntimeValidationError(
          'Runtime must have no migration metadata privileges; verify history separately using DIRECT_URL'
        );

      const models = Prisma.dmmf.datamodel.models;
      for (const model of models) {
        const table = model.dbName || model.name;
        progress("schema", table);
        const allowedUpdates = updateColumns.get(table);
        const qualified = 'public.' + quote(table);
        await tx.$queryRawUnsafe(
          'SELECT ' +
            model.fields
              .filter((f) => f.kind !== 'object')
              .map((f) => quote(f.dbName || f.name))
              .join(',') +
            ' FROM ' +
            qualified +
            ' LIMIT 0'
        );
        progress("table privileges and RLS", table);
        const [rights] = await tx.$queryRawUnsafe(
          `SELECT c.relrowsecurity,c.relforcerowsecurity,
        has_table_privilege(current_user,c.oid,'SELECT') AS read,
        has_table_privilege(current_user,c.oid,'INSERT') AS insert,
        has_table_privilege(current_user,c.oid,'UPDATE') AS update,
        has_table_privilege(current_user,c.oid,'DELETE') AS delete,
        has_table_privilege(current_user,c.oid,'TRUNCATE,REFERENCES,TRIGGER,SELECT WITH GRANT OPTION,INSERT WITH GRANT OPTION,UPDATE WITH GRANT OPTION,DELETE WITH GRANT OPTION') AS admin
        FROM pg_class c WHERE c.oid=$1::regclass`,
          qualified
        );
        const expected = {
          relrowsecurity: true,
          relforcerowsecurity: false,
          read: true,
          admin: false,
          insert: table !== 'admins',
          update: !appendOnly.has(table) && !allowedUpdates,
          delete: deletable.has(table),
        };
        for (const [permission, required] of Object.entries(expected)) {
          if (rights?.[permission] !== required)
            throw new RuntimeValidationError(`Unexpected runtime application grants or RLS configuration: ${table} ${permission} expected ${required}`);
        }
        progress("column privileges", table);
        const columns = await tx.$queryRawUnsafe(
          `SELECT a.attname,
        has_column_privilege(current_user,a.attrelid,a.attnum,'UPDATE') AS update,
        has_column_privilege(current_user,a.attrelid,a.attnum,'INSERT') AS insert,
        has_column_privilege(current_user,a.attrelid,a.attnum,'SELECT WITH GRANT OPTION,INSERT WITH GRANT OPTION,UPDATE WITH GRANT OPTION,REFERENCES') AS admin
        FROM pg_attribute a WHERE a.attrelid=$1::regclass AND a.attnum>0 AND NOT a.attisdropped`,
          qualified
        );
        for (const column of columns) {
          const canUpdate = !appendOnly.has(table) &&
            (!allowedUpdates || allowedUpdates.includes(column.attname));
          const name = /^[a-zA-Z0-9_]+$/.test(column.attname) ? column.attname : '[unexpected column]';
          if (column.admin) throw new RuntimeValidationError(`Unexpected runtime column privileges: ${table}.${name} delegation or REFERENCES`);
          if (column.insert !== (table !== 'admins'))
            throw new RuntimeValidationError(`Unexpected runtime column privileges: ${table}.${name} INSERT`);
          if (column.update !== canUpdate)
            throw new RuntimeValidationError(`Unexpected runtime column privileges: ${table}.${name} UPDATE expected ${canUpdate}`);
        }
        progress("policies", table);
        const policies = await tx.$queryRawUnsafe(
          `SELECT p.polname,p.polcmd,p.polpermissive,
        p.polroles=ARRAY[(SELECT oid FROM pg_roles WHERE rolname='agreementprint_runtime')]::oid[] AS backend_only
        FROM pg_policy p WHERE p.polrelid=$1::regclass`,
          qualified
        );
        const commands = [
          'r',
          ...(table !== 'admins' ? ['a'] : []),
          ...(!appendOnly.has(table) ? ['w'] : []),
          ...(deletable.has(table) ? ['d'] : []),
        ];
        const authorizers = policies.filter((p) => p.polpermissive);
        if (!policies.some((p) => p.polname === 'agreementprint_backend_guard' && !p.polpermissive))
          throw new RuntimeValidationError(`${table}: missing restrictive agreementprint_backend_guard`);
        for (const cmd of commands) {
          if (!authorizers.some((p) => p.polcmd === cmd && p.backend_only))
            throw new RuntimeValidationError(`${table}: missing runtime-only policy for ${cmd}`);
        }
        if (authorizers.length !== commands.length)
          throw new RuntimeValidationError(`${table}: unexpected additional permissive policies`);
      }
      const modelTables = models.map((model) => model.dbName || model.name);
      progress("other public objects");
      const unsafeObjects = await tx.$queryRawUnsafe(
        `SELECT c.oid FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
      WHERE n.nspname='public' AND (
        (c.relkind IN ('r','p','v','m','f') AND NOT (c.relname=ANY($1::text[]))
          AND (has_table_privilege(current_user,c.oid,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER') OR has_any_column_privilege(current_user,c.oid,'SELECT,INSERT,UPDATE,REFERENCES')))
        OR (c.relkind='S' AND (has_sequence_privilege(current_user,c.oid,'SELECT,UPDATE,USAGE WITH GRANT OPTION')
          OR (has_sequence_privilege(current_user,c.oid,'USAGE') AND NOT EXISTS(
            SELECT 1 FROM pg_depend d JOIN pg_class t ON t.oid=d.refobjid JOIN pg_namespace tn ON tn.oid=t.relnamespace
            WHERE d.classid='pg_class'::regclass AND d.objid=c.oid AND d.deptype IN ('a','i')
              AND tn.nspname='public' AND t.relname=ANY($1::text[]))))))
      UNION ALL SELECT p.oid FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
      WHERE n.nspname='public' AND p.prokind IN ('f','p') AND has_function_privilege(current_user,p.oid,'EXECUTE')
      AND NOT EXISTS(SELECT 1 FROM pg_depend d WHERE d.classid='pg_proc'::regclass AND d.objid=p.oid AND d.deptype='e')`,
        modelTables
      );
      if (unsafeObjects.length)
        throw new RuntimeValidationError(
          'Runtime has unnecessary public table, view, sequence or routine privileges'
        );
      return {
        status: 'PASS',
        readOnly: true,
        roleAttributesSafe: true,
        membershipRestricted: true,
        ownsNoObjects: true,
        noDatabaseOrSchemaDdl: true,
        migrationMetadataDenied: true,
        operationGrantsVerified: true,
        backendOnlyPoliciesVerified: true,
        modelColumnsReadable: models.length,
        migrationHistory: 'Verify separately with privileged prisma:status/deploy',
      };
    },
    { timeout: 30000 }
  );
}
module.exports = { checkRuntimeDatabase, RuntimeValidationError };
