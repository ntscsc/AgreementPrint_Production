// Explicit READ-ONLY candidate check; never falls back to DATABASE_URL or DIRECT_URL.
const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });
const { PrismaClient } = require('@prisma/client');
const { checkRuntimeDatabase } = require('./lib/runtime-database.cjs');
async function main() {
  if (!process.env.RUNTIME_DATABASE_URL)
    throw new Error(
      'Set RUNTIME_DATABASE_URL to the candidate login connection; no database was contacted'
    );
  const db = new PrismaClient({
    datasources: { db: { url: process.env.RUNTIME_DATABASE_URL } },
    log: [],
  });
  try {
    console.log(JSON.stringify(await checkRuntimeDatabase(db), null, 2));
  } finally {
    await db.$disconnect();
  }
}
main().catch((error) => {
  // Provider error objects may contain credentials; print only controlled validation errors.
  console.error(
    error?.constructor === Error
      ? error.message
      : 'Candidate database verification failed; privately review connectivity, grants and RLS policies'
  );
  process.exitCode = 1;
});
