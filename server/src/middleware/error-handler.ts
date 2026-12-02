import type { ErrorRequestHandler, RequestHandler } from 'express';

import { env } from '../config/env';
import { AppError, NotFoundError } from '../utils/errors';
import { logger } from '../utils/logger';

interface BodyParserError {
  type?: string;
  status?: number;
  statusCode?: number;
}

export const notFoundHandler: RequestHandler = (request, _response, next) => {
  next(new NotFoundError(`Route not found: ${request.method} ${request.originalUrl}`));
};

export const errorHandler: ErrorRequestHandler = (error, request, response, _next) => {
  const requestId = request.id ?? 'unknown';
  let statusCode = 500;
  let code = 'INTERNAL_ERROR';
  let message = 'An unexpected error occurred.';
  let details: unknown;

  if (error instanceof AppError) {
    statusCode = error.statusCode;
    code = error.code;
    message = error.expose ? error.message : 'The request could not be completed.';
    details = error.details;

    if (error.headers) {
      for (const [headerName, headerValue] of Object.entries(error.headers)) {
        response.setHeader(headerName, headerValue);
      }
    }
  } else {
    const bodyParserError = error as BodyParserError;
    if (bodyParserError?.type === 'entity.parse.failed') {
      statusCode = 400;
      code = 'INVALID_JSON';
      message = 'The request body is not valid JSON.';
    } else if (bodyParserError?.type === 'entity.too.large') {
      statusCode = 413;
      code = 'PAYLOAD_TOO_LARGE';
      message = 'The request body is too large.';
    } else if (bodyParserError?.type === 'encoding.unsupported') {
      statusCode = 415;
      code = 'UNSUPPORTED_ENCODING';
      message = 'The request encoding is not supported.';
    }
  }

  const logPayload = {
    requestId,
    method: request.method,
    path: request.originalUrl,
    statusCode,
    code,
  };

  if (statusCode >= 500) {
    logger.error({ ...logPayload, err: error }, 'request failed');
  } else {
    logger.warn(logPayload, 'request rejected');
  }

  // Never leak stack traces or database details to clients.
  response.status(statusCode).json({
    error: {
      code,
      message,
      requestId,
      ...(details !== undefined ? { details } : {}),
      ...(env.NODE_ENV === 'development' && statusCode >= 500 && error instanceof Error
        ? { debug: { name: error.name } }
        : {}),
    },
  });
};
