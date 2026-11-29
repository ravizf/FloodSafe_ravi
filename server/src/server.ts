import http from 'node:http';

import { createApp } from './app';
import { connectToDatabase, disconnectFromDatabase } from './config/database';
import { env } from './config/env';
import { logger } from './utils/logger';

async function start(): Promise<void> {
  await connectToDatabase(env.MONGODB_URI, {
    serverSelectionTimeoutMS: env.MONGODB_SERVER_SELECTION_TIMEOUT_MS,
    autoIndex: env.NODE_ENV !== 'production',
  });

  const app = createApp();
  const server = http.createServer(app);

  server.listen(env.PORT, env.HOST, () => {
    logger.info(
      {
        host: env.HOST,
        port: env.PORT,
        apiPrefix: env.API_PREFIX,
        environment: env.NODE_ENV,
      },
      'FloodSafe 2.0 API gateway listening',
    );
  });

  const shutdown = (signal: string): void => {
    logger.info({ signal }, 'shutdown requested');

    const forcedExit = setTimeout(() => {
      logger.error({ signal }, 'shutdown timed out; forcing exit');
      process.exit(1);
    }, env.SHUTDOWN_TIMEOUT_MS);
    forcedExit.unref();

    server.close((serverError) => {
      void (async () => {
        if (serverError) {
          logger.error({ err: serverError }, 'HTTP server failed to close cleanly');
        }

        try {
          await disconnectFromDatabase();
        } catch (databaseError) {
          logger.error({ err: databaseError }, 'MongoDB disconnect failed');
        }

        clearTimeout(forcedExit);
        process.exit(serverError ? 1 : 0);
      })();
    });
  };

  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
}

void start().catch((error: unknown) => {
  logger.fatal({ err: error }, 'FloodSafe 2.0 API gateway failed to start');
  process.exit(1);
});
