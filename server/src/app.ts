import compression from 'compression';
import cors from 'cors';
import express, { type Express } from 'express';
import helmet from 'helmet';

import { env } from './config/env';
import { getDatabaseStatus, type DatabaseStatus } from './config/database';
import { buildCorsOptions } from './middleware/cors';
import { errorHandler, notFoundHandler } from './middleware/error-handler';
import { buildRateLimiter } from './middleware/rate-limit';
import { requestId } from './middleware/request-id';
import { requestLogger } from './middleware/request-logger';
import { createApiRouter } from './routes';

export interface AppDependencies {
  /**
   * Injectable so health and readiness tests can exercise up/down states
   * without opening a real MongoDB connection.
   */
  databaseStatus?: () => DatabaseStatus;
}

export function createApp(dependencies: AppDependencies = {}): Express {
  const databaseStatus = dependencies.databaseStatus ?? getDatabaseStatus;
  const app = express();

  app.disable('x-powered-by');
  app.set('trust proxy', env.TRUST_PROXY);

  app.use(requestId);
  app.use(requestLogger);
  app.use(helmet());
  app.use(cors(buildCorsOptions()));
  app.use(compression());

  if (env.RATE_LIMIT_ENABLED) {
    app.use(env.API_PREFIX, buildRateLimiter());
  }

  app.use(express.json({ limit: '1mb' }));
  app.use(express.urlencoded({ extended: false, limit: '1mb' }));

  app.use((_request, response, next) => {
    response.setHeader('Cache-Control', 'no-store');
    next();
  });

  app.get('/', (_request, response) => {
    response.status(200).json({
      service: env.SERVICE_NAME,
      version: env.SERVICE_VERSION,
      phase: 'phase-1-foundation',
      status: 'running',
      environment: env.NODE_ENV,
      links: {
        health: `${env.API_PREFIX}/health`,
        live: `${env.API_PREFIX}/health/live`,
        ready: `${env.API_PREFIX}/health/ready`,
        system: `${env.API_PREFIX}/system/info`,
        legacyApi: '/api',
      },
      disclaimer:
        'FloodSafe 2.0 is under active development. Phase 1 is the Express foundation only; authentication, domain modules, realtime events and AI are not enabled yet.',
    });
  });

  app.use(env.API_PREFIX, createApiRouter({ databaseStatus }));

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
