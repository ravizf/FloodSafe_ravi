import express, { type Express, type RequestHandler } from 'express';
import request from 'supertest';
import { describe, expect, it } from 'vitest';

import { errorHandler, notFoundHandler } from '../src/middleware/error-handler';
import { requestId } from '../src/middleware/request-id';
import { AppError } from '../src/utils/errors';

function appWith(handler: RequestHandler): Express {
  const app = express();
  app.use(requestId);
  app.get('/boom', handler);
  app.use(notFoundHandler);
  app.use(errorHandler);
  return app;
}

describe('error handling', () => {
  it('returns an AppError status, code, message and details', async () => {
    const app = appWith(() => {
      throw new AppError(418, 'TEAPOT', 'Short and stout.', { hint: 'brew tea' });
    });

    const response = await request(app).get('/boom');

    expect(response.status).toBe(418);
    expect(response.body.error).toMatchObject({
      code: 'TEAPOT',
      message: 'Short and stout.',
      details: { hint: 'brew tea' },
    });
    expect(response.body.error.requestId).toBeTruthy();
  });

  it('does not leak an unknown error message', async () => {
    const app = appWith(() => {
      throw new Error('database password is hunter2');
    });

    const response = await request(app).get('/boom');

    expect(response.status).toBe(500);
    expect(response.body.error.code).toBe('INTERNAL_ERROR');
    expect(response.body.error.message).toBe('An unexpected error occurred.');
    expect(JSON.stringify(response.body)).not.toContain('hunter2');
  });

  it('returns a 404 envelope for unmatched routes', async () => {
    const app = appWith((_request, response) => {
      response.status(200).json({ ok: true });
    });

    const response = await request(app).get('/missing');

    expect(response.status).toBe(404);
    expect(response.body.error.code).toBe('NOT_FOUND');
  });
});
