import type { RequestHandler } from 'express';
import rateLimit from 'express-rate-limit';

import { env } from '../config/env';

/**
 * A stricter limiter for credential endpoints. Account lockout protects a
 * single account; this limiter protects the service from distributed guessing.
 */
export function buildAuthRateLimiter(): RequestHandler {
  return rateLimit({
    windowMs: env.AUTH_RATE_LIMIT_WINDOW_MS,
    limit: env.AUTH_RATE_LIMIT_MAX,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    skip: () => !env.RATE_LIMIT_ENABLED,
    handler: (request, response) => {
      response.status(429).json({
        error: {
          code: 'RATE_LIMITED',
          message: 'Too many authentication attempts. Try again shortly.',
          requestId: request.id,
        },
      });
    },
  });
}
