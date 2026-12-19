import { assertTestDatabase, assertSameTestDatabase } from './helpers/test-safety';
import { RazorpayGateway } from '../src/services/providers/razorpay.gateway';
import { getPagination } from '../src/utils/request-context';
import config from '../src/config/env';
import logger from '../src/utils/logger';

describe('Release safety boundaries', () => {
  it('allows a distinct fixture administrator only on the identical isolated database', () => {
    const runtime = 'postgresql://app@127.0.0.1:55451/runtime_test?connection_limit=3';
    const fixture = 'postgresql://postgres@127.0.0.1:55451/runtime_test?connection_limit=3';
    expect(assertSameTestDatabase(runtime, fixture)).toBe(fixture);
    for (const target of [
      fixture.replace('55451', '5432'),
      fixture.replace('runtime_test', 'other_test'),
      fixture.replace('127.0.0.1', 'production.example'),
      fixture + '&schema=private',
    ]) {
      expect(() => assertSameTestDatabase(runtime, target)).toThrow();
    }
  });

  it.each([
    undefined,
    'not-a-url',
    'postgresql://user@production.example/application_test',
    'postgresql://user@127.0.0.1/postgres',
    'postgresql://user@127.0.0.1/application_test?host=production.example',
    'postgresql://user@127.0.0.1/application_test?schema=public&options=-hremote',
    'https://127.0.0.1/application_test',
  ])('refuses an unsafe destructive test target without exposing its URL', (url) => {
    expect(() => assertTestDatabase(url)).toThrow('isolated loopback');
  });
  it.each(['application_test', 'document_render_tests', 'test_release'])(
    'accepts explicit isolated database %s',
    (name) => {
      const url = `postgresql://postgres@127.0.0.1:55450/${name}`;
      expect(assertTestDatabase(url)).toBe(url);
    },
  );
  it.each([
    { nodeEnv: 'test', allowLive: true },
    { nodeEnv: 'development', allowLive: true },
    { nodeEnv: 'production', allowLive: false },
    { nodeEnv: 'production' },
  ])('blocks live credentials without both production and explicit activation (%j)', (options) => {
    expect(
      new RazorpayGateway({
        keyId: 'rzp_live_synthetic',
        keySecret: 'synthetic-only',
        ...options,
      }).isConfigured(),
    ).toBe(false);
  });
  it('prepares the production live adapter without making a gateway request', () => {
    expect(
      new RazorpayGateway({
        keyId: 'rzp_live_synthetic',
        keySecret: 'synthetic-only',
        nodeEnv: 'production',
        allowLive: true,
      }).isConfigured(),
    ).toBe(true);
  });
  it('rejects overflowing pagination before passing it to Prisma', () => {
    expect(() => getPagination({ page: '9'.repeat(1000) })).toThrow('Page number is too large');
    expect(getPagination({ page: '2', limit: '100000' })).toEqual({
      page: 2,
      limit: 100,
      skip: 100,
    });
  });
  it('redacts nested error metadata and omits private Error messages and stacks', () => {
    const previous = config.nodeEnv;
    config.nodeEnv = 'production';
    const output = jest.spyOn(console, 'error').mockImplementation(() => undefined);
    try {
      logger.error('Upload failed', {
        password: 'private-password',
        nested: { mobile: 'private-mobile', databaseUrl: 'private-url' },
        error: new Error('private customer and credential details'),
      });
      const logged = JSON.stringify(output.mock.calls);
      expect(logged).toContain('[REDACTED]');
      expect(logged).not.toContain('private-');
      expect(logged).not.toContain('private customer');
    } finally {
      config.nodeEnv = previous;
      output.mockRestore();
    }
  });
});
