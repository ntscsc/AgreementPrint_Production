import { PrismaClient } from '@prisma/client';
export function checkRuntimeDatabase(db: PrismaClient): Promise<Record<string, unknown>>;
