import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { createApp } from '../src/app';
import { hashRefreshToken, signAccessToken } from '../src/auth/tokens';
import { AuditLog } from '../src/models/AuditLog';
import { RefreshToken } from '../src/models/RefreshToken';
import { User } from '../src/models/User';
import {
  bearer,
  cookieHeader,
  createTestUser,
  extractCookie,
} from './helpers/auth';
import { clearTestDatabase, startTestDatabase, stopTestDatabase } from './helpers/test-db';

const app = createApp();

beforeAll(startTestDatabase);
afterAll(stopTestDatabase);
beforeEach(clearTestDatabase);

const password = 'Password12345';

async function login(email: string, agent = request.agent(app)) {
  const response = await agent
    .post('/api/v2/auth/login')
    .send({ email, password })
    .expect(200);

  return {
    agent,
    response,
    refreshToken: extractCookie(response, 'fs_refresh') as string,
    csrfToken: response.body.csrfToken as string,
    accessToken: response.body.accessToken as string,
  };
}

describe('refresh-token rotation', () => {
  it('rotates the refresh token and stores only its hash', async () => {
    await createTestUser({ email: 'rotate@floodsafe.test' });
    const session = await login('rotate@floodsafe.test');

    expect(session.refreshToken.split('.')).toHaveLength(1);

    const rotated = await session.agent
      .post('/api/v2/auth/refresh')
      .set('X-CSRF-Token', session.csrfToken)
      .expect(200);

    const nextRefreshToken = extractCookie(rotated, 'fs_refresh') as string;
    expect(nextRefreshToken).toBeTruthy();
    expect(nextRefreshToken).not.toBe(session.refreshToken);
    expect(rotated.body.accessToken).toBeTruthy();
    expect(rotated.body.csrfToken).not.toBe(session.csrfToken);

    const rows = await RefreshToken.find({}).sort({ createdAt: 1 });
    expect(rows).toHaveLength(2);
    expect(rows[0]?.tokenHash).toBe(hashRefreshToken(session.refreshToken));
    expect(rows[0]?.tokenHash).not.toBe(session.refreshToken);
    expect(rows[0]?.revokedAt).toBeInstanceOf(Date);
    expect(rows[0]?.replacedByTokenHash).toBe(rows[1]?.tokenHash);
    expect(rows[1]?.revokedAt).toBeNull();
  });

  it('allows only one of two concurrent refresh requests and revokes the family', async () => {
    await createTestUser({ email: 'concurrent@floodsafe.test' });
    const session = await login('concurrent@floodsafe.test');

    const attempt = () =>
      request(app)
        .post('/api/v2/auth/refresh')
        .set(
          'Cookie',
          cookieHeader([
            ['fs_refresh', session.refreshToken],
            ['fs_csrf', session.csrfToken],
          ]),
        )
        .set('X-CSRF-Token', session.csrfToken);

    const [first, second] = await Promise.all([attempt(), attempt()]);
    expect([first.status, second.status].sort()).toEqual([200, 401]);

    const failed = first.status === 401 ? first : second;
    expect(failed.body.error.code).toBe('REFRESH_REUSE_DETECTED');
    expect(await RefreshToken.countDocuments({ revokedAt: null })).toBe(0);
  });

  it('detects reuse, revokes the family and blocks the newest token', async () => {
    await createTestUser({ email: 'reuse@floodsafe.test' });
    const session = await login('reuse@floodsafe.test');

    const rotated = await session.agent
      .post('/api/v2/auth/refresh')
      .set('X-CSRF-Token', session.csrfToken)
      .expect(200);
    const secondRefreshToken = extractCookie(rotated, 'fs_refresh') as string;
    const secondCsrf = rotated.body.csrfToken as string;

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

    const blocked = await request(app)
      .post('/api/v2/auth/refresh')
      .set(
        'Cookie',
        cookieHeader([
          ['fs_refresh', secondRefreshToken],
          ['fs_csrf', secondCsrf],
        ]),
      )
      .set('X-CSRF-Token', secondCsrf);

    // The newest token belongs to the now-revoked family, so it is itself
    // treated as reuse rather than a plain invalid token.
    expect(blocked.status).toBe(401);
    expect(blocked.body.error.code).toBe('REFRESH_REUSE_DETECTED');

    expect(await AuditLog.countDocuments({ action: 'AUTH_REFRESH_REUSE' })).toBe(2);
  });

  it('rejects an unknown refresh token', async () => {
    const response = await request(app)
      .post('/api/v2/auth/refresh')
      .set('Cookie', cookieHeader([['fs_refresh', 'unknown-token'], ['fs_csrf', 'csrf-value']]))
      .set('X-CSRF-Token', 'csrf-value');

    expect(response.status).toBe(401);
    expect(response.body.error.code).toBe('REFRESH_TOKEN_INVALID');
  });
});

describe('CSRF protection', () => {
  it('rejects refresh and logout without a matching CSRF header', async () => {
    await createTestUser({ email: 'csrf@floodsafe.test' });
    const session = await login('csrf@floodsafe.test');

    const refresh = await session.agent.post('/api/v2/auth/refresh');
    expect(refresh.status).toBe(403);
    expect(refresh.body.error.code).toBe('CSRF_INVALID');

    const wrong = await session.agent
      .post('/api/v2/auth/refresh')
      .set('X-CSRF-Token', 'wrong-token');
    expect(wrong.status).toBe(403);

    const logout = await session.agent.post('/api/v2/auth/logout');
    expect(logout.status).toBe(403);
  });
});

describe('logout and revocation', () => {
  it('revokes the family, clears cookies and audits the logout', async () => {
    await createTestUser({ email: 'logout@floodsafe.test' });
    const session = await login('logout@floodsafe.test');

    const logout = await session.agent
      .post('/api/v2/auth/logout')
      .set('X-CSRF-Token', session.csrfToken)
      .expect(200);

    expect(logout.body.message).toBe('Signed out.');
    const setCookie = logout.headers['set-cookie'] as unknown as string[];
    expect(setCookie.some((cookie) => cookie.startsWith('fs_refresh=;'))).toBe(true);

    const afterLogout = await request(app)
      .post('/api/v2/auth/refresh')
      .set(
        'Cookie',
        cookieHeader([
          ['fs_refresh', session.refreshToken],
          ['fs_csrf', session.csrfToken],
        ]),
      )
      .set('X-CSRF-Token', session.csrfToken);

    expect(afterLogout.status).toBe(401);
    expect(await AuditLog.countDocuments({ action: 'AUTH_LOGOUT' })).toBe(1);
  });

  it('revokes the family from the access token sid when the refresh cookie is absent', async () => {
    await createTestUser({ email: 'logout-bearer@floodsafe.test' });
    const session = await login('logout-bearer@floodsafe.test');

    await request(app)
      .post('/api/v2/auth/logout')
      .set(bearer(session.accessToken))
      .set('Cookie', cookieHeader([['fs_csrf', session.csrfToken]]))
      .set('X-CSRF-Token', session.csrfToken)
      .expect(200);

    const afterLogout = await request(app)
      .post('/api/v2/auth/refresh')
      .set(
        'Cookie',
        cookieHeader([
          ['fs_refresh', session.refreshToken],
          ['fs_csrf', session.csrfToken],
        ]),
      )
      .set('X-CSRF-Token', session.csrfToken);

    expect(afterLogout.status).toBe(401);
    expect(afterLogout.body.error.code).toBe('REFRESH_REUSE_DETECTED');
  });
});

describe('access-token expiry', () => {
  it('rejects an expired access token', async () => {
    const { user } = await createTestUser({ email: 'expired@floodsafe.test' });

    const token = signAccessToken({
      userId: user._id.toString(),
      email: user.email,
      appRole: user.role,
      expiresInSeconds: -1,
    });

    const response = await request(app).get('/api/v2/auth/me').set(bearer(token));

    expect(response.status).toBe(401);
    expect(response.body.error.code).toBe('TOKEN_EXPIRED');
  });
});

describe('suspension', () => {
  it('blocks refresh and access immediately after suspension', async () => {
    const { user } = await createTestUser({ email: 'suspend@floodsafe.test' });
    const session = await login('suspend@floodsafe.test');

    user.status = 'SUSPENDED';
    await user.save();

    const me = await request(app)
      .get('/api/v2/auth/me')
      .set(bearer(session.accessToken));
    expect(me.status).toBe(403);
    expect(me.body.error.code).toBe('ACCOUNT_SUSPENDED');

    const refresh = await request(app)
      .post('/api/v2/auth/refresh')
      .set(
        'Cookie',
        cookieHeader([
          ['fs_refresh', session.refreshToken],
          ['fs_csrf', session.csrfToken],
        ]),
      )
      .set('X-CSRF-Token', session.csrfToken);

    expect(refresh.status).toBe(401);
    expect(refresh.body.error.code).toBe('REFRESH_TOKEN_INVALID');
    expect(await User.countDocuments({ status: 'SUSPENDED' })).toBe(1);
  });
});
