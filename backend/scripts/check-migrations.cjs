// Privileged operator preflight only. The application never loads this entry point.
const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });
const { PrismaClient } = require('@prisma/client');
const { checkMigrationHistory } = require('./lib/migration-history.cjs');
async function main() {
  if (!process.env.DIRECT_URL)
    throw new Error(
      'Set explicit DIRECT_URL for privileged migration verification; no database was contacted'
    );
  let target;
  try {
    target = new URL(process.env.DIRECT_URL);
  } catch {
    throw new Error('Configure a valid privileged PostgreSQL DIRECT_URL');
  }
  if (
    !['postgres:', 'postgresql:'].includes(target.protocol) ||
    target.port === '6543' ||
    target.searchParams.get('pgbouncer') === 'true'
  )
    throw new Error('Migration verification requires a direct or session PostgreSQL connection');
  const db = new PrismaClient({ datasources: { db: { url: process.env.DIRECT_URL } }, log: [] });
  try {
    const result = await db.$transaction(
      async (tx) => {
        await tx.$executeRawUnsafe('SET TRANSACTION READ ONLY');
        await tx.$executeRawUnsafe("SET LOCAL statement_timeout='15s'");
        return checkMigrationHistory(tx);
      },
      { timeout: 30000 }
    );
    console.log(JSON.stringify(result, null, 2));
  } finally {
    await db.$disconnect();
  }
}
main().catch((error) => {
  console.error(
    error?.constructor === Error
      ? error.message
      : 'Privileged migration verification failed; privately review connectivity, permissions and history'
  );
  process.exitCode = 1;
});
