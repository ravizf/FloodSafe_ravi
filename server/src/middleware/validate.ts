import type { RequestHandler } from 'express';
import type { ZodTypeAny } from 'zod';

import { ValidationError } from '../utils/errors';

function issueDetails(error: { issues: { path: PropertyKey[]; message: string }[] }) {
  return {
    issues: error.issues.map((issue) => ({
      path: issue.path.map(String).join('.'),
      message: issue.message,
    })),
  };
}

export function validateBody(schema: ZodTypeAny): RequestHandler {
  return (request, _response, next) => {
    const result = schema.safeParse(request.body);
    if (!result.success) {
      next(new ValidationError(issueDetails(result.error)));
      return;
    }

    request.body = result.data;
    next();
  };
}

export function validateQuery(schema: ZodTypeAny): RequestHandler {
  return (request, _response, next) => {
    const result = schema.safeParse(request.query);
    if (!result.success) {
      next(new ValidationError(issueDetails(result.error)));
      return;
    }

    request.validatedQuery = result.data;
    next();
  };
}
