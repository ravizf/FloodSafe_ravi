import type { RequestHandler } from 'express';

import type { DatabaseStatus } from '../config/database';
import { env } from '../config/env';

export interface SystemController {
  info: RequestHandler;
}

export function createSystemController(getDatabaseStatus: () => DatabaseStatus): SystemController {
  return {
    info: (_request, response) => {
      const database = getDatabaseStatus();

      response.status(200).json({
        service: env.SERVICE_NAME,
        version: env.SERVICE_VERSION,
        phase: 'phase-1-foundation',
        environment: env.NODE_ENV,
        apiPrefix: env.API_PREFIX,
        capabilities: {
          express: true,
          mongodb: true,
          authentication: false,
          rbac: false,
          legacyProxy: false,
          socketIO: false,
          eventEmitter: false,
          gemini: false,
        },
        database,
        links: {
          health: `${env.API_PREFIX}/health`,
          live: `${env.API_PREFIX}/health/live`,
          ready: `${env.API_PREFIX}/health/ready`,
          legacyApi: '/api',
        },
        notes: [
          'Phase 1 implements the Express foundation, configuration, MongoDB connection, health endpoints and error handling only.',
          'Authentication, RBAC, domain CRUD, Socket.IO, EventEmitter and Gemini are planned for later phases and are reported as unavailable.',
          'The existing FastAPI API remains available under /api and is not replaced by this service yet.',
        ],
      });
    },
  };
}
