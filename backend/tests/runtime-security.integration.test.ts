/** Run in the dual-connection regression pass: HTTP/services use the actual login;
 * only setup/cleanup assertions use the explicitly isolated fixture administrator. */
import runtime from '../src/config/database';
import fixture from './helpers/fixture-database';
import { assertSchemaReady } from '../src/config/schema-readiness';
import { checkRuntimeDatabase } from '../scripts/lib/runtime-database.cjs';

(process.env.TEST_FIXTURE_DATABASE_URL ? describe : describe.skip)(
  'Actual dedicated runtime connection (no SET ROLE or elevated request client)',
  () => {
    afterAll(async () => fixture.$disconnect());

    it('connects as a distinct non-owner, non-admin, non-BYPASSRLS login', async () => {
      const identity = await runtime.$queryRaw<
        Array<{ role: string; login: string; unsafe: boolean }>
      >`
        SELECT current_user AS role, session_user AS login,(rolsuper OR rolbypassrls OR rolcreatedb OR rolcreaterole OR rolreplication) AS unsafe
        FROM pg_roles WHERE rolname=current_user`;
      const owner = await fixture.$queryRaw<Array<{ role: string }>>`SELECT current_user AS role`;
      expect(identity[0].role).not.toBe(owner[0].role);
      expect(identity[0].unsafe).toBe(false);
      expect(identity[0].role).toBe(identity[0].login);
      expect(await checkRuntimeDatabase(runtime)).toMatchObject({
        status: 'PASS',
        migrationMetadataDenied: true,
        backendOnlyPoliciesVerified: true,
      });
    });

    it('limits visitor activity updates to the last-seen timestamp', async () => {
      const grants = await runtime.$queryRaw`
        SELECT has_table_privilege(current_user, 'public.visitor_activity', 'UPDATE') AS full_update,
          has_column_privilege(current_user, 'public.visitor_activity', 'hash', 'UPDATE') AS hash_update,
          has_column_privilege(current_user, 'public.visitor_activity', 'seen', 'UPDATE') AS seen_update
      `;
      expect(grants).toEqual([{ full_update: false, hash_update: false, seen_update: true }]);
    });

    it('passes production schema readiness without any migration metadata access', async () => {
      await assertSchemaReady(runtime);
      await expect(
        runtime.$queryRawUnsafe('SELECT * FROM public._prisma_migrations LIMIT 0'),
      ).rejects.toMatchObject({ meta: { code: '42501' } });
      await expect(
        runtime.$queryRawUnsafe(
          'SELECT migration_name,checksum,finished_at,rolled_back_at FROM public._prisma_migrations',
        ),
      ).rejects.toMatchObject({ meta: { code: '42501' } });
    });

    it.each([
      'TRUNCATE public.customers',
      'ALTER TABLE public.customers DISABLE ROW LEVEL SECURITY',
      'DROP POLICY agreementprint_backend_guard ON public.customers',
      'CREATE POLICY unauthorized ON public.customers USING (true)',
      'CREATE TABLE public.runtime_forbidden(id int)',
      'CREATE TEMP TABLE runtime_forbidden_temp(id int)',
      'ALTER ROLE agreementprint_runtime BYPASSRLS',
      'CREATE ROLE runtime_forbidden_role',
      'GRANT agreementprint_runtime TO anon',
      'ALTER DEFAULT PRIVILEGES FOR ROLE postgres GRANT SELECT ON TABLES TO anon',
      'UPDATE public.admins SET "passwordHash"=\'forbidden\'',
      "INSERT INTO public.admins(id,email,\"passwordHash\",\"fullName\",\"updatedAt\") VALUES ('forbidden','forbidden@example.com','forbidden','forbidden',now())",
      'UPDATE public.visitor_activity SET hash=hash WHERE false',
      'DELETE FROM public.visitor_activity WHERE false',
      'UPDATE public.activity_logs SET action=action',
      'DELETE FROM public.payments',
      'UPDATE public._prisma_migrations SET checksum=checksum',
    ])('rejects administrative or unnecessary operation: %s', async (sql) => {
      await expect(runtime.$executeRawUnsafe(sql)).rejects.toMatchObject({
        meta: { code: '42501' },
      });
    });

    it('cannot delegate table access even if GRANT returns a warning instead of an error', async () => {
      // PostgreSQL can return a warning/no-op instead of throwing for a grant with
      // no grant option. The effective privilege must remain absent in either case.
      try {
        await runtime.$executeRawUnsafe('GRANT SELECT ON public.customers TO anon');
      } catch (error) {
        expect(error).toMatchObject({ meta: { code: '42501' } });
      }
      const rights = await fixture.$queryRaw<Array<{ access: boolean }>>`
        SELECT has_table_privilege('anon','public.customers','SELECT') AS access`;
      expect(rights[0].access).toBe(false);
    });
  },
);
