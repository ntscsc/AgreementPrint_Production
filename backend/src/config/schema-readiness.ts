import { Prisma, PrismaClient } from '@prisma/client';
import { checkMigrationHistory } from '../../scripts/lib/migration-history.cjs';
import { checkRuntimeDatabase } from '../../scripts/lib/runtime-database.cjs';

/** Validate history and model columns without changing the database. */
export async function assertSchemaReady(prisma: PrismaClient): Promise<void> {
  // Restricted runtime never connects with DIRECT_URL or reads Prisma history.
  // History/checksums are a privileged deployment preflight; runtime validates
  // effective permissions, RLS and every model column on its own connection.
  const [identity] = await prisma.$queryRawUnsafe<Array<{ restricted_runtime: boolean }>>(
    `SELECT (NOT r.rolsuper AND NOT r.rolbypassrls AND
      COALESCE(pg_has_role(r.oid,(SELECT oid FROM pg_roles WHERE rolname='agreementprint_runtime'),'USAGE'),false)) AS restricted_runtime
      FROM pg_roles r WHERE r.rolname=current_user`,
  );
  if (identity?.restricted_runtime) {
    await checkRuntimeDatabase(prisma);
    return;
  }
  await checkMigrationHistory(prisma);
  const quote = (name: string): string => '"' + name.replace(/"/g, '""') + '"';
  for (const model of Prisma.dmmf.datamodel.models) {
    const columns = model.fields
      .filter((field) => field.kind !== 'object')
      .map((field) => quote(field.dbName ?? field.name));
    await prisma.$queryRawUnsafe(
      'SELECT ' + columns.join(', ') + ' FROM ' + quote(model.dbName ?? model.name) + ' LIMIT 0',
    );
  }
}
