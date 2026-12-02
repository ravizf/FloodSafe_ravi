export class AppError extends Error {
  readonly statusCode: number;
  readonly code: string;
  readonly details?: unknown;
  readonly expose: boolean;
  readonly headers?: Record<string, string>;

  constructor(
    statusCode: number,
    code: string,
    message: string,
    details?: unknown,
    expose = true,
    headers?: Record<string, string>,
  ) {
    super(message);
    this.name = new.target.name;
    this.statusCode = statusCode;
    this.code = code;
    this.details = details;
    this.expose = expose;
    this.headers = headers;
  }
}

export class BadRequestError extends AppError {
  constructor(message = 'The request is invalid.', details?: unknown, code = 'BAD_REQUEST') {
    super(400, code, message, details);
  }
}

export class ValidationError extends AppError {
  constructor(details?: unknown) {
    super(400, 'VALIDATION_ERROR', 'Request validation failed.', details);
  }
}

export class UnauthorizedError extends AppError {
  constructor(message = 'Authentication is required.', code = 'UNAUTHORIZED') {
    super(401, code, message, undefined, true, { 'WWW-Authenticate': 'Bearer' });
  }
}

export class ForbiddenError extends AppError {
  constructor(message = 'You do not have permission to perform this action.', code = 'FORBIDDEN') {
    super(403, code, message);
  }
}

export class NotFoundError extends AppError {
  constructor(message = 'The requested resource was not found.') {
    super(404, 'NOT_FOUND', message);
  }
}

export class ConflictError extends AppError {
  constructor(message = 'The request conflicts with the current state.', code = 'CONFLICT') {
    super(409, code, message);
  }
}

export class TooManyRequestsError extends AppError {
  constructor(
    message = 'Too many requests. Retry after the indicated delay.',
    details?: unknown,
    retryAfterSeconds?: number,
  ) {
    const headers =
      retryAfterSeconds !== undefined
        ? { 'Retry-After': String(Math.max(1, Math.ceil(retryAfterSeconds))) }
        : undefined;
    super(429, 'RATE_LIMITED', message, details, true, headers);
  }
}

export class AccountLockedError extends AppError {
  constructor(retryAfterSeconds: number) {
    super(
      429,
      'ACCOUNT_LOCKED',
      'Account temporarily locked after repeated failed sign-ins.',
      { retryAfterSeconds: Math.max(1, Math.ceil(retryAfterSeconds)) },
      true,
      { 'Retry-After': String(Math.max(1, Math.ceil(retryAfterSeconds))) },
    );
  }
}

export class ServiceUnavailableError extends AppError {
  constructor(message = 'A required service is unavailable.', details?: unknown) {
    super(503, 'SERVICE_UNAVAILABLE', message, details);
  }
}
