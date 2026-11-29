import type { RequestHandler } from 'express';

import type { DatabaseStatus } from '../config/database';
import { buildHealthReport, buildReadinessReport } from '../services/health.service';
import { ServiceUnavailableError } from '../utils/errors';

export interface HealthController {
  health: RequestHandler;
  live: RequestHandler;
  ready: RequestHandler;
}

export function createHealthController(getDatabaseStatus: () => DatabaseStatus): HealthController {
  return {
    health: (_request, response) => {
      response.status(200).json(buildHealthReport(getDatabaseStatus()));
    },

    live: (_request, response) => {
      response.status(200).json({
        status: 'alive',
        service: 'floodsafe-api-v2',
        timestamp: new Date().toISOString(),
      });
    },

    ready: (_request, response, next) => {
      const database = getDatabaseStatus();
      const report = buildReadinessReport(database);

      if (report.status !== 'ready') {
        next(new ServiceUnavailableError('MongoDB is not ready.', report));
        return;
      }

      response.status(200).json(report);
    },
  };
}
