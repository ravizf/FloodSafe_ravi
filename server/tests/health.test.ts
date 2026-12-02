import request from 'supertest';
import { describe, expect, it } from 'vitest';

import { createApp } from '../src/app';
import type { DatabaseStatus } from '../src/config/database';

const databaseUp: DatabaseStatus = {
  state: 'up',
  readyState: 1,
  name: 'floodsafe_v2_test',
  host: '127.0.0.1',
};

const databaseDown: DatabaseStatus = {
  state: 'down',
  readyState: 0,
  name: null,
  host: null,
};

describe('health endpoints', () => {
  it('reports a healthy API and MongoDB connection', async () => {
    const app = createApp({ databaseStatus: () => databaseUp });
    const response = await request(app).get('/api/v2/health');

    expect(response.status).toBe(200);
    expect(response.body.status).toBe('ok');
    expect(response.body.phase).toBe('phase-6-frontend-integration');
    expect(response.body.checks.api.status).toBe('up');
    expect(response.body.checks.mongodb.status).toBe('up');
    expect(response.body.checks.mongodb.readyState).toBe(1);
    expect(response.headers['x-request-id']).toBeTruthy();
  });

  it('reports degraded health while keeping liveness available', async () => {
    const app = createApp({ databaseStatus: () => databaseDown });

    const health = await request(app).get('/api/v2/health');
    expect(health.status).toBe(200);
    expect(health.body.status).toBe('degraded');
    expect(health.body.checks.mongodb.status).toBe('down');

    const live = await request(app).get('/api/v2/health/live');
    expect(live.status).toBe(200);
    expect(live.body.status).toBe('alive');
  });

  it('returns 503 from readiness when MongoDB is down', async () => {
    const app = createApp({ databaseStatus: () => databaseDown });
    const response = await request(app).get('/api/v2/health/ready');

    expect(response.status).toBe(503);
    expect(response.body.error.code).toBe('SERVICE_UNAVAILABLE');
    expect(response.body.error.details.status).toBe('not_ready');
    expect(response.body.error.details.checks.mongodb.status).toBe('down');
  });

  it('returns 200 from readiness when MongoDB is up', async () => {
    const app = createApp({ databaseStatus: () => databaseUp });
    const response = await request(app).get('/api/v2/health/ready');

    expect(response.status).toBe(200);
    expect(response.body.status).toBe('ready');
    expect(response.body.checks.mongodb.status).toBe('up');
  });

  it('preserves a safe caller-supplied request id', async () => {
    const app = createApp({ databaseStatus: () => databaseUp });
    const response = await request(app)
      .get('/api/v2/health')
      .set('X-Request-Id', 'trace-phase-1');

    expect(response.headers['x-request-id']).toBe('trace-phase-1');
    expect(response.body).not.toHaveProperty('requestId');
  });

  it('rejects malformed JSON with a consistent error envelope', async () => {
    const app = createApp({ databaseStatus: () => databaseUp });
    const response = await request(app)
      .post('/api/v2/health')
      .set('Content-Type', 'application/json')
      .send('{"broken"');

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe('INVALID_JSON');
    expect(response.body.error.requestId).toBeTruthy();
  });

  it('returns a consistent 404 envelope for unknown routes', async () => {
    const app = createApp({ databaseStatus: () => databaseUp });
    const response = await request(app).get('/api/v2/does-not-exist');

    expect(response.status).toBe(404);
    expect(response.body.error.code).toBe('NOT_FOUND');
    expect(response.body.error.message).toContain('/api/v2/does-not-exist');
  });
});
