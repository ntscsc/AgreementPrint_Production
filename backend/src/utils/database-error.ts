import { Prisma } from '@prisma/client';

/** Safe classifications only; never copy connection strings or query parameters. */
export function databaseErrorCode(error: unknown): string | undefined {
  if (error instanceof Prisma.PrismaClientInitializationError)
    return error.errorCode || 'DATABASE_INITIALIZATION';
  if (error instanceof Prisma.PrismaClientKnownRequestError) return error.code;
  return undefined;
}

export function databaseStartupHint(error: unknown): string {
  switch (databaseErrorCode(error)) {
    case 'P1000':
      return 'Database authentication failed. Check the existing database credentials; do not replace them with test credentials.';
    case 'P1001':
      return 'Cannot reach the configured database. Check the Supabase project, network/VPN/firewall access and DATABASE_URL host/port. A local PostgreSQL service does not start a hosted Supabase database.';
    case 'P1002':
      return 'Database connection timed out. Check network access and database availability.';
    case 'P2021':
    case 'P2022':
      return 'Database schema is incompatible. Review migration status, back up the configured database and deploy pending migrations.';
    default:
      return 'Check the configured database connection and reviewed migration history before restarting.';
  }
}

export function databasePublicError(error: unknown) {
  const code = databaseErrorCode(error);
  if (code === 'P2021' || code === 'P2022')
    return {
      code: 'DATABASE_SCHEMA_NOT_READY',
      message: 'The service is being updated. Please try again shortly.',
      status: 503,
    };
  if (
    error instanceof Prisma.PrismaClientInitializationError ||
    (code && ['P1000', 'P1001', 'P1002', 'P1008', 'P1017', 'P2024'].includes(code))
  ) {
    return {
      code: 'DATABASE_UNAVAILABLE',
      message: 'The database service is temporarily unavailable. Please try again shortly.',
      status: 503,
    };
  }
  return null;
}
