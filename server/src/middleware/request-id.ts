import { randomUUID } from 'node:crypto';
import type { RequestHandler } from 'express';

const SAFE_REQUEST_ID = /^[A-Za-z0-9._-]{1,128}$/;

/**
 * Attach a stable request identifier to every request and response. A caller
 * may supply X-Request-Id for tracing, but only a conservative character set is
 * accepted; otherwise the server generates a fresh UUID.
 */
export const requestId: RequestHandler = (request, response, next) => {
  const supplied = request.header('x-request-id');
  const id = supplied && SAFE_REQUEST_ID.test(supplied) ? supplied : randomUUID();

  request.id = id;
  response.locals.requestId = id;
  response.setHeader('X-Request-Id', id);
  next();
};
