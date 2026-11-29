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
  it('describes only the capabilities implemented in Phase 1', async () => {
    const app = createApp({ databaseStatus: () => databaseUp });
    const response = await request(app).get('/api/v2/system/info');

    expect(response.status).toBe(200);
    expect(response.body.phase).toBe('phase-1-foundation');
    expect(response.body.capabilities).toMatchObject({
      express: true,
      mongodb: true,
      authentication: false,
      rbac: false,
      legacyProxy: false,
      socketIO: false,
      eventEmitter: false,
      gemini: false,
    });
    expect(response.body.database.state).toBe('up');
  });

  it('exposes a root service description without secrets', async () => {
    const app = createApp({ databaseStatus: () => databaseUp });
    const response = await request(app).get('/');

    expect(response.status).toBe(200);
    expect(response.body.service).toBe('floodsafe-api-v2');
    expect(response.body.links.health).toBe('/api/v2/health');
    expect(JSON.stringify(response.body)).not.toMatch(/mongodb\+srv|password|secret/i);
  });
});
