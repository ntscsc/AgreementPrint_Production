import { config } from 'dotenv';
import os from 'os';
import path from 'path';
import { assertTestDatabase, assertSameTestDatabase } from './helpers/test-safety';

const explicitTestDatabase = process.env.TEST_DATABASE_URL;
const explicitFixtureDatabase = process.env.TEST_FIXTURE_DATABASE_URL;

/**
 * Test environment. Loaded before any test module (jest "setupFiles").
 *
 * WARNING: integration tests delete all rows from the configured database between test files.
 * Point TEST_DATABASE_URL at a dedicated test database; never run tests against production data.
 */
config({ path: path.join(__dirname, '../.env') });

process.env.NODE_ENV = 'test';
process.env.STORAGE_PROVIDER = 'local';
delete process.env.SUPABASE_URL;
delete process.env.SUPABASE_SECRET_KEY;
delete process.env.SUPABASE_STORAGE_BUCKET;
process.env.ALLOW_TEST_DB_RESET = 'false';
if (explicitTestDatabase) {
  process.env.TEST_DATABASE_URL = assertTestDatabase(explicitTestDatabase);
  process.env.DATABASE_URL = explicitTestDatabase;
} else {
  // Safety net: without a dedicated test database, database tests fail to connect instead of
  // deleting data in the development/production database. Unit tests are unaffected.
  delete process.env.TEST_DATABASE_URL;
  process.env.DATABASE_URL = 'postgresql://no-test-database@127.0.0.1:1/set_TEST_DATABASE_URL';
}
// Migration wrappers must never inherit a production DIRECT_URL from application dotenv.
if (explicitFixtureDatabase) {
  process.env.TEST_FIXTURE_DATABASE_URL = assertSameTestDatabase(
    explicitTestDatabase,
    explicitFixtureDatabase,
  );
  process.env.DIRECT_URL = explicitFixtureDatabase;
} else {
  delete process.env.TEST_FIXTURE_DATABASE_URL;
  process.env.DIRECT_URL = process.env.DATABASE_URL;
}
// Never inherit credentials from the application's dotenv file in automated tests.
process.env.JWT_SECRET = 'isolated-jest-access-signing-secret-only';
process.env.JWT_REFRESH_SECRET = 'isolated-jest-refresh-signing-secret-only';
process.env.RAZORPAY_KEY_ID = '';
process.env.RAZORPAY_KEY_SECRET = '';
process.env.RAZORPAY_ALLOW_LIVE = 'false';
process.env.GOOGLE_CLIENT_ID = '';
process.env.GOOGLE_CLIENT_SECRET = '';
process.env.GOOGLE_REDIRECT_URI = '';
// Isolated upload directory so tests never touch real uploads
process.env.UPLOAD_DIR =
  process.env.TEST_UPLOAD_DIR || path.join(os.tmpdir(), 'nettimesystems-test-uploads');
// Rate limits are exercised by dedicated unit tests; keep API tests unthrottled
process.env.RATE_LIMIT_AUTH_MAX = '100000';
// Deterministic test configuration for external integrations (fakes are injected in tests)
process.env.RAZORPAY_WEBHOOK_SECRET = 'test_webhook_secret_value';
process.env.OTP_PROVIDER = 'console';
