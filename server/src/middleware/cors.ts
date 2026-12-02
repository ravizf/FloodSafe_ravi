import cors from 'cors';
import type { CorsOptions } from 'cors';

import { env } from '../config/env';
import { ForbiddenError } from '../utils/errors';

const ALLOWED_METHODS = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'];
const ALLOWED_HEADERS = ['Authorization', 'Content-Type', 'Accept', 'X-Request-Id', 'X-CSRF-Token'];

export function buildCorsOptions(): CorsOptions {
  return {
    origin(origin, callback) {
      // Non-browser clients (curl, server-to-server) do not send an Origin.
      if (!origin || env.CORS_ORIGINS.includes(origin)) {
        callback(null, true);
        return;
      }
      callback(new ForbiddenError(`Origin is not allowed by CORS: ${origin}`));
    },
    credentials: true,
    methods: ALLOWED_METHODS,
    allowedHeaders: ALLOWED_HEADERS,
    exposedHeaders: ['X-Request-Id'],
    maxAge: 600,
  };
}
