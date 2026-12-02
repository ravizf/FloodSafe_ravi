import type { RequestHandler } from 'express';

/**
 * Express 5 forwards rejected promises automatically. This wrapper is kept for
 * explicit intent and for handlers that may be mounted in Express 4-compatible
 * test harnesses.
 */
export function asyncHandler(handler: RequestHandler): RequestHandler {
  return (request, response, next) => {
    Promise.resolve(handler(request, response, next)).catch(next);
  };
}
