/** Privileged fixture setup/assertions only; application code keeps its runtime client. */
import { PrismaClient } from '@prisma/client';
import runtime from '../../src/config/database';
import { assertSameTestDatabase } from './test-safety';

const fixtureUrl = process.env.TEST_FIXTURE_DATABASE_URL;
if (fixtureUrl) assertSameTestDatabase(process.env.TEST_DATABASE_URL, fixtureUrl);

class FixtureClient extends PrismaClient {
  async $disconnect(): Promise<void> {
    await super.$disconnect();
    await runtime.$disconnect();
  }
}

// Explicit opt-in: no dotenv/production DIRECT_URL fallback is ever accepted.
const fixture = fixtureUrl
  ? new FixtureClient({ datasources: { db: { url: fixtureUrl } }, log: [] })
  : runtime;
export default fixture;
