import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from '../src/app';

describe('browser CSRF CORS policy', () => {
  it('allows the configured frontend to send the CSRF header with credentials', async () => {
    const response = await request(createApp())
      .options('/api/v2/auth/refresh')
      .set('Origin', 'http://localhost:5173')
      .set('Access-Control-Request-Method', 'POST')
      .set('Access-Control-Request-Headers', 'content-type,x-csrf-token');

    expect(response.status).toBe(204);
    expect(response.headers['access-control-allow-credentials']).toBe('true');
    expect(response.headers['access-control-allow-headers']?.toLowerCase() ?? '').toContain('x-csrf-token');
  });

  it('does not grant an unconfigured browser origin access', async () => {
    const response = await request(createApp())
      .options('/api/v2/auth/refresh')
      .set('Origin', 'https://untrusted.example')
      .set('Access-Control-Request-Method', 'POST');

    expect(response.headers['access-control-allow-origin']).toBeUndefined();
  });
});
