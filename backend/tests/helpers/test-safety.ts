/** Destructive test fixtures are restricted to explicitly named loopback databases. */
export function assertTestDatabase(target: string | undefined): string {
  const message =
    'Set TEST_DATABASE_URL to an isolated loopback PostgreSQL database whose name ends in _test or _tests';
  if (!target) throw new Error(message);
  let url: URL;
  try {
    url = new URL(target);
  } catch {
    throw new Error(message);
  }
  if (
    !['postgres:', 'postgresql:'].includes(url.protocol) ||
    !['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname) ||
    !/\/(?:test_[a-z0-9_]+|[a-z0-9_]+_tests?)$/i.test(url.pathname) ||
    [...url.searchParams.keys()].some(
      (key) => !['schema', 'connection_limit', 'pool_timeout', 'connect_timeout'].includes(key),
    )
  )
    throw new Error(message);
  return target;
}

/** Fixture admin and application runtime must address the same isolated database. */
export function assertSameTestDatabase(runtime: string | undefined, fixture: string): string {
  const target = new URL(assertTestDatabase(runtime));
  const admin = new URL(assertTestDatabase(fixture));
  if (
    target.hostname !== admin.hostname ||
    target.port !== admin.port ||
    target.pathname !== admin.pathname ||
    target.search !== admin.search
  ) {
    throw new Error('Fixture and runtime must address the same isolated test database');
  }
  return fixture;
}
