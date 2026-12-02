import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { createApp } from '../src/app';
import { signAccessToken } from '../src/auth/tokens';
import { User } from '../src/models/User';
import { RefreshToken } from '../src/models/RefreshToken';
import {
  bearer,
  cookieHeader,
  createTestSession,
  createTestUser,
  extractCookie,
} from './helpers/auth';
import { clearTestDatabase, startTestDatabase, stopTestDatabase } from './helpers/test-db';

const app = createApp();
const password = 'Password12345';

beforeAll(startTestDatabase);
afterAll(stopTestDatabase);
beforeEach(clearTestDatabase);

async function login(email: string, agent = request.agent(app)) {
  const response = await agent.post('/api/v2/auth/login').send({ email, password }).expect(200);
  return {
    agent,
    accessToken: response.body.accessToken as string,
    refreshToken: extractCookie(response, 'fs_refresh') as string,
    csrfToken: response.body.csrfToken as string,
  };
}

describe('centralized Express session validation', () => {
  it('allows a protected request with a live session family', async () => {
    const { user } = await createTestUser({ email: 'live-session@floodsafe.test' });
    const session = await createTestSession(user);

    const response = await request(app).get('/api/v2/auth/me').set(session.headers);

    expect(response.status).toBe(200);
    expect(response.body.user.id).toBe(String(user._id));
  });

  it('rejects a token whose session family has been revoked', async () => {
    const { user } = await createTestUser({ email: 'revoked-session@floodsafe.test' });
    const session = await createTestSession(user, { revoked: true });

    const response = await request(app).get('/api/v2/auth/me').set(session.headers);

    expect(response.status).toBe(401);
    expect(response.body.error.code).toBe('SESSION_REVOKED');
  });

  it('rejects a token whose session family has expired', async () => {
    const { user } = await createTestUser({ email: 'expired-session@floodsafe.test' });
    const session = await createTestSession(user, {
      familyExpiresAt: new Date(Date.now() - 60_000),
    });

    const response = await request(app).get('/api/v2/auth/me').set(session.headers);

    expect(response.status).toBe(401);
    expect(response.body.error.code).toBe('SESSION_REVOKED');
  });

  it('rejects a token without a session id', async () => {
    const { user } = await createTestUser({ email: 'missing-sid@floodsafe.test' });
    const token = signAccessToken({
      userId: String(user._id),
      email: user.email,
      appRole: user.role,
    });

    const response = await request(app).get('/api/v2/auth/me').set(bearer(token));

    expect(response.status).toBe(401);
    expect(response.body.error.code).toBe('SESSION_INVALID');
  });

  it('rejects a token with a malformed session id', async () => {
    const { user } = await createTestUser({ email: 'bad-sid@floodsafe.test' });
    const token = signAccessToken({
      userId: String(user._id),
      email: user.email,
      appRole: user.role,
      sessionId: 'not-a-session-family',
    });

    const response = await request(app).get('/api/v2/auth/me').set(bearer(token));

    expect(response.status).toBe(401);
    expect(response.body.error.code).toBe('SESSION_INVALID');
  });

  it('rejects a suspended user even while the session family is live', async () => {
    const { user } = await createTestUser({ email: 'suspended-session@floodsafe.test' });
    const session = await createTestSession(user);

    await User.updateOne({ _id: user._id }, { $set: { status: 'SUSPENDED' } });

    const response = await request(app).get('/api/v2/auth/me').set(session.headers);

    expect(response.status).toBe(403);
    expect(response.body.error.code).toBe('ACCOUNT_SUSPENDED');
  });

  it('does not grant permissions from a stale role claim after demotion', async () => {
    const { user } = await createTestUser({
      email: 'demoted-session@floodsafe.test',
      role: 'ADMINISTRATOR',
    });
    const session = await createTestSession(user);

    await User.updateOne({ _id: user._id }, { $set: { role: 'REGISTERED_CITIZEN' } });

    const denied = await request(app).get('/api/v2/admin/users').set(session.headers);
    expect(denied.status).toBe(403);

    const me = await request(app).get('/api/v2/auth/me').set(session.headers);
    expect(me.status).toBe(200);
    expect(me.body.user.role).toBe('REGISTERED_CITIZEN');
  });

  it('applies a promotion from the current database role on the next request', async () => {
    const { user } = await createTestUser({
      email: 'promoted-session@floodsafe.test',
      role: 'REGISTERED_CITIZEN',
    });
    const session = await createTestSession(user);

    await User.updateOne({ _id: user._id }, { $set: { role: 'ADMINISTRATOR' } });

    const response = await request(app).get('/api/v2/admin/users').set(session.headers);
    expect(response.status).toBe(200);
  });

  it('rejects a protected request after logout', async () => {
    await createTestUser({ email: 'logout-session@floodsafe.test' });
    const session = await login('logout-session@floodsafe.test');

    await session.agent
      .post('/api/v2/auth/logout')
      .set(bearer(session.accessToken))
      .set('X-CSRF-Token', session.csrfToken)
      .expect(200);

    const response = await request(app)
      .get('/api/v2/auth/me')
      .set(bearer(session.accessToken));

    expect(response.status).toBe(401);
    expect(response.body.error.code).toBe('SESSION_REVOKED');
  });

  it('rejects already-issued access tokens after refresh-token reuse revokes the family', async () => {
    await createTestUser({ email: 'reuse-session@floodsafe.test' });
    const session = await login('reuse-session@floodsafe.test');

    const rotated = await session.agent
      .post('/api/v2/auth/refresh')
      .set('X-CSRF-Token', session.csrfToken)
      .expect(200);
    const nextAccessToken = rotated.body.accessToken as string;

    const replay = await request(app)
      .post('/api/v2/auth/refresh')
      .set(
        'Cookie',
        cookieHeader([
          ['fs_refresh', session.refreshToken],
          ['fs_csrf', session.csrfToken],
        ]),
      )
      .set('X-CSRF-Token', session.csrfToken);

    expect(replay.status).toBe(401);
    expect(replay.body.error.code).toBe('REFRESH_REUSE_DETECTED');

    for (const token of [session.accessToken, nextAccessToken]) {
      const response = await request(app).get('/api/v2/auth/me').set(bearer(token));
      expect(response.status).toBe(401);
      expect(response.body.error.code).toBe('SESSION_REVOKED');
    }
  });

  it('does not grant an elevated public-list view through a revoked token', async () => {
    const { user } = await createTestUser({
      email: 'optional-auth@floodsafe.test',
      role: 'ADMINISTRATOR',
    });
    const session = await createTestSession(user);

    await RefreshToken.updateOne(
      { familyId: session.familyId },
      { $set: { revokedAt: new Date() } },
    );

    const response = await request(app)
      .get('/api/v2/alerts?status=EXPIRED')
      .set(session.headers);

    expect(response.status).toBe(401);
    expect(response.body.error.code).toBe('SESSION_REVOKED');

    expect((await request(app).get('/api/v2/alerts?status=EXPIRED')).status).toBe(200);
  });

  it('keeps public routes accessible without a session', async () => {
    const response = await request(app).get('/api/v2/alerts');
    expect(response.status).toBe(200);
  });

  it('keeps the internal introspection route behind service authentication', async () => {
    const response = await request(app)
      .post('/api/v2/internal/auth/introspect')
      .send({ accessToken: 'irrelevant' });

    expect(response.status).toBe(401);
    expect(response.body.error.code).toBe('SERVICE_AUTH_INVALID');
  });
});
