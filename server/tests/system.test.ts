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

describe('system information', () => {
  it('describes the capabilities implemented in FloodSafe 2.0', async () => {
    const app = createApp({ databaseStatus: () => databaseUp });
    const response = await request(app).get('/api/v2/system/info');

    expect(response.status).toBe(200);
    expect(response.body.phase).toBe('phase-6-frontend-integration');
    expect(response.body.capabilities).toMatchObject({
      express: true,
      mongodb: true,
      authentication: true,
      rbac: true,
      auditLogs: true,
      fastapiBridge: true,
      legacyProxy: false,
      socketIO: true,
      eventEmitter: true,
      gemini: true,
    });
    expect(response.body.auth.roles).toEqual([
      'ADMINISTRATOR',
      'EMERGENCY_AUTHORITY',
      'FIELD_RESPONDER',
      'REGISTERED_CITIZEN',
    ]);
    expect(response.body.auth.accessTokenTtlSeconds).toBe(900);
    expect(response.body.database.state).toBe('up');
  });

  it('exposes a root service description without secrets', async () => {
    const app = createApp({ databaseStatus: () => databaseUp });
    const response = await request(app).get('/');

    expect(response.status).toBe(200);
    expect(response.body.service).toBe('floodsafe-api-v2');
    expect(response.body.links.health).toBe('/api/v2/health');
    expect(response.body.links.login).toBe('/api/v2/auth/login');
    expect(JSON.stringify(response.body)).not.toMatch(/mongodb\+srv|passwordHash|jwt_access_secret|secret/i);
  });
});
