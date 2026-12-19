/** Actual PostgreSQL ACL/RLS regressions. Only explicitly isolated loopback DBs. */
import { Prisma } from '@prisma/client';
import prisma from './helpers/fixture-database';
import { assertTestDatabase } from './helpers/test-safety';

const applicationTables = Prisma.dmmf.datamodel.models.map((model) => model.dbName || model.name);
const tables = [...applicationTables, '_prisma_migrations'];
const apiRoles = ['anon', 'authenticated', 'service_role'];
const quote = (name: string) => '"' + name.replace(/"/g, '""') + '"';
const rollback = new Error('SECURITY_PROBE_ROLLBACK');

async function withRollback(work: (tx: Prisma.TransactionClient) => Promise<void>) {
  try {
    await prisma.$transaction(async (tx) => {
      await work(tx);
      throw rollback;
    });
  } catch (error) {
    if (error !== rollback) throw error;
  }
}

async function asRole(role: string, sql: string) {
  if (![...apiRoles, 'agreementprint_runtime'].includes(role)) throw new Error('Invalid test role');
  return prisma.$transaction(async (tx) => {
    await tx.$executeRawUnsafe(`SET LOCAL ROLE ${quote(role)}`);
    return tx.$queryRawUnsafe(sql);
  });
}

describe('Database security hardening (isolated real PostgreSQL)', () => {
  beforeAll(async () => {
    assertTestDatabase(process.env.TEST_DATABASE_URL);
    expect(process.env.DIRECT_URL).toBe(
      process.env.TEST_FIXTURE_DATABASE_URL || process.env.DATABASE_URL,
    );
    // Local test fixture roles; ordinary PostgreSQL need not have Supabase installed.
    for (const name of apiRoles) {
      const found = await prisma.$queryRaw<
        Array<{ rolname: string }>
      >`SELECT rolname FROM pg_roles WHERE rolname=${name}`;
      if (!found.length)
        await prisma.$executeRawUnsafe(`CREATE ROLE ${quote(name)} NOLOGIN NOBYPASSRLS`);
    }
  });
  afterAll(async () => prisma.$disconnect());

  it('protects every model table and migration metadata with RLS while preserving owner compatibility', async () => {
    const rows = await prisma.$queryRaw<
      Array<{ relname: string; relrowsecurity: boolean; relforcerowsecurity: boolean }>
    >`
      SELECT c.relname,c.relrowsecurity,c.relforcerowsecurity FROM pg_class c
      JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public' AND c.relkind='r'`;
    for (const name of tables)
      expect(rows.find((row) => row.relname === name)).toMatchObject({
        relrowsecurity: true,
        relforcerowsecurity: false,
      });
    expect(await prisma.customer.count()).toBeGreaterThanOrEqual(0);
  });

  it.each(apiRoles)(
    'removes table, column, sequence and persistent/temporary DDL access for %s',
    async (role) => {
      const rows = await prisma.$queryRawUnsafe<
        Array<{ relname: string; table_access: boolean; column_access: boolean }>
      >(
        `SELECT c.relname,has_table_privilege($1,c.oid,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER') AS table_access,has_any_column_privilege($1,c.oid,'SELECT,INSERT,UPDATE,REFERENCES') AS column_access FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public' AND c.relname=ANY($2::text[])`,
        role,
        tables,
      );
      expect(rows).toHaveLength(tables.length);
      expect(rows.every((row) => !row.table_access && !row.column_access)).toBe(true);
      const sequences = await prisma.$queryRawUnsafe<Array<{ access: boolean }>>(
        `SELECT has_sequence_privilege($1,c.oid,'USAGE,SELECT,UPDATE') AS access FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public' AND c.relkind='S'`,
        role,
      );
      expect(sequences.every((row) => !row.access)).toBe(true);
      if (role !== 'service_role') {
        const permissions = await prisma.$queryRawUnsafe<Array<{ ddl: boolean }>>(
          `SELECT has_schema_privilege($1,'public','CREATE') OR has_database_privilege($1,current_database(),'CREATE,TEMPORARY') AS ddl`,
          role,
        );
        expect(permissions[0].ddl).toBe(false);
      }
      await expect(asRole(role, 'SELECT id FROM public.customers LIMIT 1')).rejects.toMatchObject({
        meta: { code: '42501' },
      });
      await expect(asRole(role, 'TRUNCATE public.activity_logs')).rejects.toMatchObject({
        meta: { code: '42501' },
      });
    },
  );

  it.each(['anon', 'authenticated'])(
    'RLS still denies rows/writes if a table grant is accidentally restored for %s',
    async (role) => {
      await withRollback(async (tx) => {
        await tx.$executeRawUnsafe(
          'INSERT INTO public.customers(id,"fullName","createdAt","updatedAt") VALUES (\'security-rls-probe\',\'Synthetic RLS probe\',now(),now())',
        );
        await tx.$executeRawUnsafe(`GRANT SELECT,INSERT ON public.customers TO ${quote(role)}`);
        await tx.$executeRawUnsafe(`SET LOCAL ROLE ${quote(role)}`);
        const rows = await tx.$queryRawUnsafe<unknown[]>('SELECT id FROM public.customers');
        expect(rows).toHaveLength(0);
      });
      await expect(
        withRollback(async (tx) => {
          await tx.$executeRawUnsafe(`GRANT INSERT ON public.customers TO ${quote(role)}`);
          await tx.$executeRawUnsafe(`SET LOCAL ROLE ${quote(role)}`);
          await tx.$executeRawUnsafe(
            'INSERT INTO public.customers(id,"createdAt","updatedAt") VALUES (\'denied-rls-probe\',now(),now())',
          );
        }),
      ).rejects.toMatchObject({ meta: { code: '42501' } });
    },
  );

  it('gives future migration-owner tables, sequences and functions no implicit API/runtime privileges', async () => {
    await withRollback(async (tx) => {
      await tx.$executeRawUnsafe(
        'CREATE TABLE public.security_future_probe(id serial PRIMARY KEY)',
      );
      await tx.$executeRawUnsafe(
        "CREATE FUNCTION public.security_future_probe_fn() RETURNS int LANGUAGE sql AS 'SELECT 1'",
      );
      for (const role of [...apiRoles, 'agreementprint_runtime']) {
        const rights = await tx.$queryRawUnsafe<
          Array<{ table_access: boolean; sequence_access: boolean; function_access: boolean }>
        >(
          `SELECT has_table_privilege($1,'public.security_future_probe','SELECT,INSERT,UPDATE,DELETE,TRUNCATE') AS table_access,has_sequence_privilege($1,'public.security_future_probe_id_seq','USAGE,SELECT,UPDATE') AS sequence_access,has_function_privilege($1,'public.security_future_probe_fn()','EXECUTE') AS function_access`,
          role,
        );
        expect(rights[0]).toEqual({
          table_access: false,
          sequence_access: false,
          function_access: false,
        });
      }
    });
  });

  it('uses a non-login privilege group without administrative flags or inherited parents', async () => {
    const roles = await prisma.$queryRaw<
      Array<{ rolcanlogin: boolean; elevated: boolean }>
    >`SELECT rolcanlogin,(rolsuper OR rolcreatedb OR rolcreaterole OR rolreplication OR rolbypassrls) AS elevated FROM pg_roles WHERE rolname='agreementprint_runtime'`;
    expect(roles).toEqual([{ rolcanlogin: false, elevated: false }]);
    const inherited = await prisma.$queryRaw<
      unknown[]
    >`SELECT m.roleid FROM pg_auth_members m JOIN pg_roles r ON r.oid=m.member WHERE r.rolname='agreementprint_runtime'`;
    expect(inherited).toHaveLength(0);
  });

  it('does not give runtime TRUNCATE, grant options, migration writes, or destructive financial/audit access', async () => {
    const rows = await prisma.$queryRaw<
      Array<{ relname: string; truncate_access: boolean; grant_option: boolean }>
    >`
      SELECT c.relname,has_table_privilege('agreementprint_runtime',c.oid,'TRUNCATE') AS truncate_access,
      has_table_privilege('agreementprint_runtime',c.oid,'SELECT WITH GRANT OPTION,INSERT WITH GRANT OPTION,UPDATE WITH GRANT OPTION,DELETE WITH GRANT OPTION') AS grant_option
      FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public' AND c.relkind='r'`;
    expect(rows.every((row) => !row.truncate_access && !row.grant_option)).toBe(true);
    for (const name of [
      'payments',
      'orders',
      'commissions',
      'activity_logs',
      'order_status_history',
      'pricing_revisions',
      'rent_receipt_batches',
      '_prisma_migrations',
    ]) {
      await expect(
        asRole('agreementprint_runtime', `DELETE FROM public.${quote(name)}`),
      ).rejects.toMatchObject({ meta: { code: '42501' } });
    }
    await expect(
      asRole('agreementprint_runtime', 'UPDATE public._prisma_migrations SET checksum=checksum'),
    ).rejects.toMatchObject({ meta: { code: '42501' } });
    await expect(
      asRole('agreementprint_runtime', 'CREATE TABLE public.security_forbidden(id int)'),
    ).rejects.toMatchObject({ meta: { code: '42501' } });
    await expect(
      asRole('agreementprint_runtime', 'CREATE TEMP TABLE security_forbidden_temp(id int)'),
    ).rejects.toMatchObject({ meta: { code: '42501' } });
  });
});
