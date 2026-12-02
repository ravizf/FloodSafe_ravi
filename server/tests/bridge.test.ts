import jwt from 'jsonwebtoken';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { createApp } from '../src/app';
import { env } from '../src/config/env';
import { permissionsForRole } from '../src/auth/permissions';
import { extractCookie, createTestUser } from './helpers/auth';
import { clearTestDatabase, startTestDatabase, stopTestDatabase } from './helpers/test-db';

const app = createApp();
const password = 'Password12345';

beforeAll(startTestDatabase);
afterAll(stopTestDatabase);
beforeEach(clearTestDatabase);

function decodePayload(token: string): Record<string, unknown> {
  const segment = token.split('.')[1] ?? '';
  return JSON.parse(Buffer.from(segment, 'base64url').toString('utf8')) as Record<string, unknown>;
}

describe('FastAPI token bridge claims', () => {
  it('issues a verifiable access token with legacy-compatible claims', async () => {
    const { user } = await createTestUser({
      email: 'bridge@floodsafe.test',
      role: 'EMERGENCY_AUTHORITY',
      legacyUserId: '7',
    });

    const response = await request(app)
      .post('/api/v2/auth/login')
      .send({ email: user.email, password })
      .expect(200);

    const token = response.body.accessToken as string;
    const payload = decodePayload(token);

    expect(payload.sub).toBe(user.id);
    expect(payload.legacySub).toBe('7');
    expect(payload.iss).toBe(env.JWT_ISSUER);
    expect(payload.aud).toBe(env.JWT_AUDIENCE);
    expect(payload.typ).toBe('access');
    expect(payload.appRole).toBe('EMERGENCY_AUTHORITY');
    expect(payload.role).toBe('RESPONDER');
    expect(payload.permissions).toEqual(permissionsForRole('EMERGENCY_AUTHORITY'));
    expect(typeof payload.jti).toBe('string');
    expect((payload.exp as number) - (payload.iat as number)).toBe(900);
    expect(JSON.stringify(payload)).not.toContain('passwordHash');

    const verified = jwt.verify(token, env.JWT_ACCESS_SECRET, {
      algorithms: ['HS256'],
      issuer: env.JWT_ISSUER,
      audience: env.JWT_AUDIENCE,
    });
    expect(typeof verified).toBe('object');
  });

  it('omits legacySub for an unlinked citizen account', async () => {
    const { user } = await createTestUser({
      email: 'citizen-bridge@floodsafe.test',
      role: 'REGISTERED_CITIZEN',
    });

    const response = await request(app)
      .post('/api/v2/auth/login')
      .send({ email: user.email, password })
      .expect(200);

    const payload = decodePayload(response.body.accessToken as string);
    expect(payload.legacySub).toBeUndefined();
    expect(payload.role).toBe('VIEWER');
    expect(payload.permissions).toEqual(['public:read', 'ai:use']);
  });

  it('caps field responders to the read-only legacy role', async () => {
    const { user } = await createTestUser({
      email: 'field-bridge@floodsafe.test',
      role: 'FIELD_RESPONDER',
      legacyUserId: '8',
    });
    const response = await request(app)
      .post('/api/v2/auth/login')
      .send({ email: user.email, password })
      .expect(200);
    const payload = decodePayload(response.body.accessToken as string);

    expect(payload.appRole).toBe('FIELD_RESPONDER');
    expect(payload.role).toBe('VIEWER');
  });

  it('issues an opaque refresh token rather than a JWT', async () => {
    const { user } = await createTestUser({ email: 'opaque@floodsafe.test' });

    const response = await request(app)
      .post('/api/v2/auth/login')
      .send({ email: user.email, password })
      .expect(200);

    const refreshToken = extractCookie(response, 'fs_refresh') as string;
    expect(refreshToken).toBeTruthy();
    expect(refreshToken.split('.')).toHaveLength(1);
    expect(refreshToken.length).toBeGreaterThanOrEqual(60);
  });

  it('rejects a token signed with a different secret', async () => {
    const { user } = await createTestUser({ email: 'tampered@floodsafe.test' });
    const forged = jwt.sign(
      {
        sub: user.id,
        appRole: 'ADMINISTRATOR',
        role: 'ADMIN',
        permissions: ['user:manage'],
        typ: 'access',
      },
      'a-different-secret-0123456789abcdef0123456789abcdef',
      { algorithm: 'HS256', issuer: env.JWT_ISSUER, audience: env.JWT_AUDIENCE, expiresIn: 900 },
    );

    const response = await request(app)
      .get('/api/v2/auth/me')
      .set('Authorization', `Bearer ${forged}`);

    expect(response.status).toBe(401);
    expect(response.body.error.code).toBe('TOKEN_INVALID');
  });
});
