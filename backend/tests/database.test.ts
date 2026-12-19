import prisma from '../src/config/database';

describe('Database Connection', () => {
  let dbAvailable = false;

  beforeAll(async () => {
    try {
      await prisma.$connect();
      await prisma.$queryRaw`SELECT 1`;
      dbAvailable = true;
    } catch {
      dbAvailable = false;
    }
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  it('should connect to database when available', async () => {
    if (!dbAvailable) {
      console.warn(
        'Skipping database test: PostgreSQL not available. ' +
          'Configure DATABASE_URL in .env to run database tests.',
      );
      return;
    }

    const result = await prisma.$queryRaw<Array<{ result: number }>>`SELECT 1 as result`;
    expect(result).toBeDefined();
    expect(Array.isArray(result)).toBe(true);
  });
});
