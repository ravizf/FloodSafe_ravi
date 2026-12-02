import type { RequestHandler } from 'express';
import pinoHttp from 'pino-http';

import { logger } from '../utils/logger';

export const requestLogger: RequestHandler = pinoHttp({
  logger,
  genReqId: (request) => (request as { id?: string }).id ?? 'unknown',
  customLogLevel: (_request, response, error) => {
    if (error || response.statusCode >= 500) return 'error';
    if (response.statusCode >= 400) return 'warn';
    return 'info';
  },
  customSuccessMessage: (request, response) => `${request.method} ${request.url} completed`,
  customErrorMessage: (request, response) => `${request.method} ${request.url} failed with ${response.statusCode}`,
  autoLogging: {
    ignore: (request) => request.url === '/api/v2/health/live',
  },
});
