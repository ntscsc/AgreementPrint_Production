import { startAgreementCleanup } from './services/agreement-cleanup.service';
import app from './app';
import config from './config/env';
import { connectDatabase, disconnectDatabase } from './config/database';
import logger from './utils/logger';
import prisma from './config/database';
import { assertSchemaReady } from './config/schema-readiness';

const PORT = config.port;

const startServer = async (): Promise<void> => {
  const dbConnected = await connectDatabase();
  if (!dbConnected) {
    await disconnectDatabase();
    throw new Error('Database unavailable at startup; refusing to serve requests');
  }
  try {
    await assertSchemaReady(prisma);
  } catch (error) {
    logger.error('Startup database schema check failed', {
      reason: error instanceof Error ? error.message : 'Unknown schema error',
    });
    await disconnectDatabase();
    throw Object.assign(
      new Error(
        'Database schema is not ready. Review prisma:status, back up the database, deploy reviewed migrations and regenerate the client before restarting.',
      ),
      { cause: error },
    );
  }

  const server = app.listen(PORT, () => {
    logger.info(`NetTimeSystems Backend API (${config.nodeEnv}) listening on port ${PORT}`);
    logger.info(`Local API: http://127.0.0.1:${PORT}/api/${config.apiVersion}`);
  });
  server.on('error', (error: NodeJS.ErrnoException) => {
    logger.error('HTTP server could not listen', {
      code: error.code,
      port: PORT,
      hint:
        error.code === 'EADDRINUSE'
          ? 'This port is already in use. Stop the duplicate server before restarting.'
          : 'Check the configured port and local network permissions.',
    });
    disconnectDatabase().finally(() => process.exit(1));
  });

  const stopAgreementCleanup = startAgreementCleanup();
  let shuttingDown = false;
  const gracefulShutdown = (signal: string, exitCode = 0): void => {
    if (shuttingDown) return;
    shuttingDown = true;
    stopAgreementCleanup();
    logger.info(`${signal} received. Starting graceful shutdown...`);

    // Force exit if connections do not drain in time
    const timer = setTimeout(() => {
      logger.error('Forced shutdown after timeout');
      process.exit(1);
    }, 10000);
    timer.unref();

    server.close(() => {
      disconnectDatabase()
        .catch((error) => logger.error('Error disconnecting database', error))
        .finally(() => {
          logger.info('Graceful shutdown completed');
          process.exit(exitCode);
        });
    });
  };

  process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));
  process.on('SIGINT', () => gracefulShutdown('SIGINT'));
  process.on('unhandledRejection', (reason: unknown) => {
    logger.error('Unhandled Rejection:', reason);
    if (config.nodeEnv === 'production') gracefulShutdown('UNHANDLED_REJECTION', 1);
  });
  process.on('uncaughtException', (error: Error) => {
    logger.error('Uncaught Exception:', error);
    gracefulShutdown('UNCAUGHT_EXCEPTION', 1);
  });
};

startServer().catch((error) => {
  logger.error('Failed to start server:', error);
  process.exit(1);
});
