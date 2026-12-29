// Explicit READ-ONLY candidate check; never falls back to DATABASE_URL or DIRECT_URL.
const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });
const { PrismaClient } = require('@prisma/client');
const { checkRuntimeDatabase, RuntimeValidationError } = require('./lib/runtime-database.cjs');
let stage = 'configuration';
let table;
const started = Date.now();
const reasons = {
  P1000: 'authentication rejected',
  P1001: 'host unreachable or DNS failure',
  P1002: 'connection timed out',
  P1003: 'database unavailable',
  P1010: 'database login denied',
  P1011: 'TLS handshake failed',
  P1013: 'invalid connection URL',
  P1017: 'server closed connection',
  P2024: 'connection pool timeout',
  P2028: 'transaction failed or expired',
  '42501': 'insufficient privilege',
  '42P01': 'missing relation',
  '42703': 'missing column',
  '42P05': 'prepared statement already exists',
  '26000': 'prepared statement missing',
  '57014': 'statement cancelled or timed out',
  '28P01': 'password authentication rejected',
};
async function main() {
  if (!process.env.RUNTIME_DATABASE_URL)
    throw new RuntimeValidationError(
      'Set RUNTIME_DATABASE_URL to the candidate login connection; no database was contacted'
    );
  const db = new PrismaClient({
    datasources: { db: { url: process.env.RUNTIME_DATABASE_URL } },
    log: [],
  });
  try {
    console.log('Validator:', require.resolve('./lib/runtime-database.cjs'));
    stage = 'connection';
    await db.$connect();
    const report = await checkRuntimeDatabase(db, (step, model) => {
      stage = step;
      table = model;
    });
    console.log(JSON.stringify(report, null, 2));
  } finally {
    await db.$disconnect();
  }
}
main().catch((error) => {
  // Never emit provider text, connection strings, stack traces or raw metadata.
  const code = [error?.meta?.code, error?.errorCode, error?.code]
    .find(value => typeof value === 'string' && /^(P[0-9]{4}|[0-9A-Z]{5})$/.test(value));
  const reason = reasons[code] || (code === 'P2010' ? 'database query failed' : 'provider failure');
  console.error(JSON.stringify({
    stage, table, code, elapsedMs: Date.now() - started,
    reason: error instanceof RuntimeValidationError ? error.message : reason,
  }));
  process.exitCode = 1;
});
