import compression from 'compression';
import cookieParser from 'cookie-parser';
import cors from 'cors';
import express, { type Express } from 'express';
import helmet from 'helmet';

import { env } from './config/env';
import { getDatabaseStatus, type DatabaseStatus } from './config/database';
import { SERVICE_PHASE } from './config/service';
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
  app.use(cookieParser());

  app.use((_request, response, next) => {
    response.setHeader('Cache-Control', 'no-store');
    next();
  });

  app.get('/', (_request, response) => {
    response.status(200).json({
      service: env.SERVICE_NAME,
      version: env.SERVICE_VERSION,
      phase: SERVICE_PHASE,
      status: 'running',
      environment: env.NODE_ENV,
      links: {
        health: `${env.API_PREFIX}/health`,
        live: `${env.API_PREFIX}/health/live`,
        ready: `${env.API_PREFIX}/health/ready`,
        system: `${env.API_PREFIX}/system/info`,
        login: `${env.API_PREFIX}/auth/login`,
        me: `${env.API_PREFIX}/auth/me`,
        legacyApi: '/api',
      },
      disclaimer:
        'FloodSafe 2.0 includes centralized authentication, operational APIs, realtime updates and advisory AI. It remains an academic project and is not an operational emergency-warning system.',
    });
  });

  app.use(env.API_PREFIX, createApiRouter({ databaseStatus }));

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
