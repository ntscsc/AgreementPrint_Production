import { PrismaClient } from '@prisma/client';
export function checkMigrationHistory(db: Pick<PrismaClient, '$queryRawUnsafe'>): Promise<Record<string, unknown>>;
