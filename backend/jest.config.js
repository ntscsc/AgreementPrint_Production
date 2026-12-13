module.exports = {
  preset: 'ts-jest',
  testEnvironment: 'node',
  roots: ['<rootDir>/tests'],
  testMatch: ['**/*.test.ts'],
  moduleFileExtensions: ['ts', 'js', 'json'],
  // Environment must be configured before application modules load
  setupFiles: ['<rootDir>/tests/setup.ts'],
  // Integration tests share one database: they must never run in parallel
  maxWorkers: 1,
  // Remote (Supabase) round-trips make individual API calls take 1-3 s
  testTimeout: 60000,
  collectCoverageFrom: ['src/**/*.ts', '!src/**/*.d.ts', '!src/server.ts'],
  coverageDirectory: 'coverage',
  coverageReporters: ['text-summary', 'lcov'],
  verbose: true,
};
