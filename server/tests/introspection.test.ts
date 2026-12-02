import { createHash, randomUUID } from 'node:crypto';

import jwt from 'jsonwebtoken';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { createApp } from '../src/app';
import { env } from '../src/config/env';
import { consumeServiceAssertion, verifyFastApiIntrospectionAssertion } from '../src/auth/introspection';
import { User } from '../src/models/User';
import { ServiceUnavailableError, UnauthorizedError } from '../src/utils/errors';
import { bearer, createTestUser, extractCookie, cookieHeader } from './helpers/auth';
import { clearTestDatabase, startTestDatabase, stopTestDatabase } from './helpers/test-db';

const app = createApp();
const privateKey = process.env.TEST_FASTAPI_INTROSPECTION_PRIVATE_KEY ?? '';

beforeAll(startTestDatabase);
afterAll(stopTestDatabase);
beforeEach(clearTestDatabase);

function serviceAssertion(accessToken: string, overrides: jwt.SignOptions = {}): string {
  const ath = createHash('sha256').update(accessToken, 'utf8').digest('base64url');
  return jwt.sign(
    { sub: env.FASTAPI_INTROSPECTION_ISSUER, typ: 'service-introspection', jti: randomUUID(), ath },
    privateKey,
    {
      algorithm: 'RS256',
      issuer: env.FASTAPI_INTROSPECTION_ISSUER,
      audience: env.FASTAPI_INTROSPECTION_AUDIENCE,
      expiresIn: 30,
      ...overrides,
    },
  );
}

async function issueAccess(email: string): Promise<{ token: string; refresh: string; csrf: string }> {
  const response = await request(app).post('/api/v2/auth/login').send({ email, password: 'Password12345' }).expect(200);
  return {
    token: response.body.accessToken as string,
    refresh: extractCookie(response, 'fs_refresh') as string,
    csrf: response.body.csrfToken as string,
  };
}

function introspect(token: string, assertion = serviceAssertion(token)) {
  return request(app)
    .post('/api/v2/internal/auth/introspect')
    .set('Authorization', `Bearer ${assertion}`)
    .send({ accessToken: token });
}

describe('FastAPI access-token introspection boundary', () => {
  it('authenticates the RSA FastAPI service and confirms a current linked Express session', async () => {
    const { user } = await createTestUser({ email: 'introspect@floodsafe.test', legacyUserId: '42', role: 'EMERGENCY_AUTHORITY' });
    const session = await issueAccess(user.email);
    const assertion = serviceAssertion(session.token);
    verifyFastApiIntrospectionAssertion(assertion, session.token);

    const result = await introspect(session.token, assertion);
    expect(result.status, JSON.stringify(result.body)).toBe(200);
    expect(result.body).toMatchObject({
      active: true,
      sub: String(user._id),
      legacySub: '42',
      appRole: 'EMERGENCY_AUTHORITY',
      role: 'RESPONDER',
    });
    expect(result.body.sid).toBeTruthy();
    expect(result.body.jti).toBeTruthy();
  });

  it('rejects an invalid service signature and an assertion bound to another token', async () => {
    const { user } = await createTestUser({ email: 'assertion@floodsafe.test' });
    const session = await issueAccess(user.email);
    const forged = jwt.sign({ typ: 'service-introspection', ath: 'x'.repeat(43) }, 'not-a-private-key');
    await introspect(session.token, forged).expect(401);

    const otherUser = await createTestUser({ email: 'other-assertion@floodsafe.test' });
    const otherSession = await issueAccess(otherUser.user.email);
    await introspect(otherSession.token, serviceAssertion(session.token)).expect(401);
  });

  it('rejects an expired or wrong-audience service assertion', async () => {
    const { user } = await createTestUser({ email: 'assertion-expiry@floodsafe.test' });
    const session = await issueAccess(user.email);

    await introspect(session.token, serviceAssertion(session.token, { expiresIn: -10 })).expect(401);
    await introspect(
      session.token,
      serviceAssertion(session.token, { audience: 'floodsafe-other-service' }),
    ).expect(401);
  });

  it('rejects a logged-out access token even when the access token itself has not expired', async () => {
    const { user } = await createTestUser({ email: 'logout-introspect@floodsafe.test', legacyUserId: '5' });
    const session = await issueAccess(user.email);
    await request(app)
      .post('/api/v2/auth/logout')
      .set(bearer(session.token))
      .set('Cookie', cookieHeader([['fs_refresh', session.refresh], ['fs_csrf', session.csrf]]))
      .set('X-CSRF-Token', session.csrf)
      .expect(200);

    await introspect(session.token).expect(200).expect(({ body }) => expect(body).toEqual({ active: false }));
  });

  it('rejects the newest access token after refresh-token reuse revokes its family', async () => {
    const { user } = await createTestUser({ email: 'reuse-introspect@floodsafe.test' });
    const session = await issueAccess(user.email);
    const rotated = await request(app)
      .post('/api/v2/auth/refresh')
      .set('Cookie', cookieHeader([['fs_refresh', session.refresh], ['fs_csrf', session.csrf]]))
      .set('X-CSRF-Token', session.csrf)
      .expect(200);
    const nextToken = rotated.body.accessToken as string;

    await request(app)
      .post('/api/v2/auth/refresh')
      .set('Cookie', cookieHeader([['fs_refresh', session.refresh], ['fs_csrf', session.csrf]]))
      .set('X-CSRF-Token', session.csrf)
      .expect(401);

    await introspect(nextToken).expect(200).expect(({ body }) => expect(body.active).toBe(false));
  });

  it('rejects a suspended account and a token after its role changes', async () => {
    const suspended = await createTestUser({ email: 'suspended-introspect@floodsafe.test' });
    const suspendedSession = await issueAccess(suspended.user.email);
    await User.updateOne({ _id: suspended.user._id }, { $set: { status: 'SUSPENDED' } });
    await introspect(suspendedSession.token).expect(200).expect(({ body }) => expect(body.active).toBe(false));

    const changed = await createTestUser({ email: 'role-introspect@floodsafe.test', role: 'FIELD_RESPONDER' });
    const changedSession = await issueAccess(changed.user.email);
    await User.updateOne({ _id: changed.user._id }, { $set: { role: 'ADMINISTRATOR' } });
    await introspect(changedSession.token).expect(200).expect(({ body }) => expect(body.active).toBe(false));
  });

  it('verifies an assertion by its kid and rejects an unknown key id', async () => {
    const { user } = await createTestUser({ email: 'kid-introspect@floodsafe.test' });
    const session = await issueAccess(user.email);

    await introspect(session.token, serviceAssertion(session.token, { keyid: 'test-key-1' }))
      .expect(200)
      .expect(({ body }) => expect(body.active).toBe(true));

    await introspect(session.token, serviceAssertion(session.token, { keyid: 'retired-key' }))
      .expect(401)
      .expect(({ body }) => expect(body.error.code).toBe('SERVICE_AUTH_INVALID'));
  });

  it('accepts only one concurrent use of the same service assertion', async () => {
    const { user } = await createTestUser({ email: 'replay-introspect@floodsafe.test' });
    const session = await issueAccess(user.email);
    const assertion = serviceAssertion(session.token);

    const results = await Promise.all([
      introspect(session.token, assertion),
      introspect(session.token, assertion),
    ]);

    expect(results.map((result) => result.status).sort()).toEqual([200, 401]);
    expect(results.find((result) => result.status === 401)?.body.error.code).toBe(
      'SERVICE_AUTH_INVALID',
    );
  });

  it('does not grant bridge activity to old tokens without a session family', async () => {
    const { user } = await createTestUser({ email: 'no-sid@floodsafe.test' });
    const oldToken = jwt.sign(
      { sub: String(user._id), appRole: user.role, role: 'VIEWER', typ: 'access', jti: randomUUID() },
      env.JWT_ACCESS_SECRET,
      { algorithm: 'HS256', issuer: env.JWT_ISSUER, audience: env.JWT_AUDIENCE, expiresIn: 900 },
    );
    await introspect(oldToken).expect(200).expect(({ body }) => expect(body).toEqual({ active: false }));
  });

  it('fails closed at replay-cache capacity without evicting live replay guards', () => {
    const retainedId = `retained-${randomUUID()}`;
    consumeServiceAssertion(retainedId);

    let capacityError: unknown;
    for (let index = 0; index < 5_001; index += 1) {
      try {
        consumeServiceAssertion(`capacity-${randomUUID()}`);
      } catch (error) {
        capacityError = error;
        break;
      }
    }

    expect(capacityError).toBeInstanceOf(ServiceUnavailableError);
    expect(() => consumeServiceAssertion(retainedId)).toThrow(UnauthorizedError);
  });
});
