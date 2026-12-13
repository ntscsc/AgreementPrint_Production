import { PrismaClient } from '@prisma/client';
import config from './env';
import logger from '../utils/logger';
import { databaseErrorCode, databaseStartupHint } from '../utils/database-error';

const prismaClientSingleton = () => {
  return new PrismaClient({
    // Prisma's console errors can include query arguments and private customer data.
    // Application error handling records sanitized codes and request context instead.
    log: [],
  });
};

// Reuse one client across hot reloads in development (avoids exhausting connections)
const globalForPrisma = globalThis as typeof globalThis & {
  prismaGlobal?: ReturnType<typeof prismaClientSingleton>;
};

const prisma = globalForPrisma.prismaGlobal ?? prismaClientSingleton();

if (config.nodeEnv !== 'production') {
  globalForPrisma.prismaGlobal = prisma;
}

export default prisma;

// Test database connection
export const connectDatabase = async (): Promise<boolean> => {
  try {
    await prisma.$connect();
    logger.info('Database connected');
    return true;
  } catch (error) {
    logger.error('Database connection failed', {
      code: databaseErrorCode(error),
      hint: databaseStartupHint(error),
    });
    return false;
  }
};

// Disconnect database
export const disconnectDatabase = async (): Promise<void> => {
  await prisma.$disconnect();
  logger.info('Database disconnected');
};
