import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { createApp } from '../src/app';
import { verifyPassword } from '../src/auth/password';
import { AuditLog } from '../src/models/AuditLog';
import { User } from '../src/models/User';
import { bearer, createTestUser, extractCookie } from './helpers/auth';
import { clearTestDatabase, startTestDatabase, stopTestDatabase } from './helpers/test-db';

const app = createApp();

beforeAll(startTestDatabase);
afterAll(stopTestDatabase);
beforeEach(clearTestDatabase);

const registration = {
  name: 'Aarav Citizen',
  email: 'aarav@floodsafe.test',
  password: 'Password12345',
};

describe('registration', () => {
  it('creates a citizen session without exposing the password hash', async () => {
    const response = await request(app).post('/api/v2/auth/register').send(registration);

    expect(response.status).toBe(201);
    expect(response.body.user).toMatchObject({
      name: registration.name,
      email: registration.email,
      role: 'REGISTERED_CITIZEN',
      status: 'ACTIVE',
    });
    expect(response.body.user.permissions).toEqual(
      expect.arrayContaining(['public:read', 'ai:use']),
    );
    expect(response.body.accessToken).toBeTruthy();
    expect(response.body.csrfToken).toBeTruthy();
    expect(response.body.expiresIn).toBe(900);
    expect(response.body.refreshExpiresIn).toBe(7 * 86_400);
    expect(response.body).not.toHaveProperty('refreshToken');
    expect(JSON.stringify(response.body)).not.toContain('passwordHash');
    expect(JSON.stringify(response.body)).not.toContain(registration.password);

    const setCookie = response.headers['set-cookie'] as unknown as string[];
    expect(setCookie.some((cookie) => cookie.startsWith('fs_refresh=') && /HttpOnly/i.test(cookie))).toBe(
      true,
    );
    expect(setCookie.some((cookie) => cookie.startsWith('fs_csrf=') && !/HttpOnly/i.test(cookie))).toBe(
      true,
    );

    const stored = await User.findOne({ email: registration.email }).select('+passwordHash');
    expect(stored).not.toBeNull();
    expect(stored?.passwordHash).not.toBe(registration.password);
    expect(stored?.passwordHash.startsWith('$2')).toBe(true);
    expect(await verifyPassword(registration.password, stored?.passwordHash ?? '')).toBe(true);

    const audit = await AuditLog.findOne({ action: 'AUTH_REGISTER' });
    expect(audit?.outcome).toBe('SUCCESS');
    expect(audit?.actorEmail).toBe(registration.email);
  });

  it('rejects a duplicate email regardless of case', async () => {
    await request(app).post('/api/v2/auth/register').send(registration).expect(201);

    const response = await request(app)
      .post('/api/v2/auth/register')
      .send({ ...registration, email: 'AARAV@FLOODSAFE.TEST' });

    expect(response.status).toBe(409);
    expect(response.body.error.code).toBe('EMAIL_IN_USE');
    expect(await User.countDocuments()).toBe(1);
  });

  it('rejects a client-supplied role instead of granting it', async () => {
    const response = await request(app)
      .post('/api/v2/auth/register')
      .send({ ...registration, role: 'ADMINISTRATOR' });

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe('VALIDATION_ERROR');
    expect(await User.countDocuments()).toBe(0);
  });

  it('rejects a weak password without echoing it', async () => {
    const weakPassword = 'weakpassword';
    const response = await request(app)
      .post('/api/v2/auth/register')
      .send({ ...registration, password: weakPassword });

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe('VALIDATION_ERROR');
    expect(JSON.stringify(response.body)).not.toContain(weakPassword);
  });

  it('rejects invalid email addresses', async () => {
    const response = await request(app)
      .post('/api/v2/auth/register')
      .send({ ...registration, email: 'not-an-email' });

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe('VALIDATION_ERROR');
  });
});

describe('login', () => {
  it('returns a session, updates lastLoginAt and writes an audit entry', async () => {
    const { user, password } = await createTestUser({ email: 'login@floodsafe.test' });

    const response = await request(app)
      .post('/api/v2/auth/login')
      .send({ email: 'LOGIN@floodsafe.test', password });

    expect(response.status).toBe(200);
    expect(response.body.user.id).toBe(user.id);
    expect(response.body.accessToken).toBeTruthy();
    expect(extractCookie(response, 'fs_refresh')).toBeTruthy();
    expect(JSON.stringify(response.body)).not.toContain('passwordHash');

    const refreshed = await User.findById(user._id);
    expect(refreshed?.lastLoginAt).toBeInstanceOf(Date);
    expect(refreshed?.failedLoginAttempts).toBe(0);

    const audit = await AuditLog.findOne({ action: 'AUTH_LOGIN_SUCCESS' });
    expect(audit?.actorEmail).toBe('login@floodsafe.test');
  });

  it('rejects invalid credentials with a generic error', async () => {
    const { user } = await createTestUser({ email: 'wrong@floodsafe.test' });

    const response = await request(app)
      .post('/api/v2/auth/login')
      .send({ email: 'wrong@floodsafe.test', password: 'WrongPassword123' });

    expect(response.status).toBe(401);
    expect(response.body.error.code).toBe('INVALID_CREDENTIALS');
    expect(response.body.error.message).toBe('Invalid email or password.');

    const stored = await User.findById(user._id);
    expect(stored?.failedLoginAttempts).toBe(1);
    expect(await AuditLog.countDocuments({ action: 'AUTH_LOGIN_FAILURE' })).toBe(1);
  });

  it('does not reveal whether an email exists', async () => {
    const response = await request(app)
      .post('/api/v2/auth/login')
      .send({ email: 'nobody@floodsafe.test', password: 'WrongPassword123' });

    expect(response.status).toBe(401);
    expect(response.body.error.code).toBe('INVALID_CREDENTIALS');
    expect(response.body.error.message).toBe('Invalid email or password.');
  });

  it('locks an account after repeated failures and rejects the correct password', async () => {
    const { user, password } = await createTestUser({ email: 'lock@floodsafe.test' });

    for (let attempt = 0; attempt < 5; attempt += 1) {
      const response = await request(app)
        .post('/api/v2/auth/login')
        .send({ email: 'lock@floodsafe.test', password: 'WrongPassword123' });
      expect(response.status).toBe(attempt < 4 ? 401 : 429);
    }

    const locked = await request(app)
      .post('/api/v2/auth/login')
      .send({ email: 'lock@floodsafe.test', password });

    expect(locked.status).toBe(429);
    expect(locked.body.error.code).toBe('ACCOUNT_LOCKED');
    expect(locked.headers['retry-after']).toBeTruthy();

    const stored = await User.findById(user._id);
    expect(stored?.lockoutUntil).toBeInstanceOf(Date);
  });

  it('refuses a suspended account even with the correct password', async () => {
    const { password } = await createTestUser({
      email: 'suspended@floodsafe.test',
      status: 'SUSPENDED',
    });

    const response = await request(app)
      .post('/api/v2/auth/login')
      .send({ email: 'suspended@floodsafe.test', password });

    expect(response.status).toBe(403);
    expect(response.body.error.code).toBe('ACCOUNT_SUSPENDED');
  });
});

describe('current user', () => {
  it('returns the authenticated user and permissions', async () => {
    const { user, password } = await createTestUser({
      email: 'me@floodsafe.test',
      role: 'FIELD_RESPONDER',
    });

    const login = await request(app)
      .post('/api/v2/auth/login')
      .send({ email: 'me@floodsafe.test', password })
      .expect(200);

    const response = await request(app)
      .get('/api/v2/auth/me')
      .set(bearer(login.body.accessToken));

    expect(response.status).toBe(200);
    expect(response.body.user.id).toBe(user.id);
    expect(response.body.user.role).toBe('FIELD_RESPONDER');
    expect(response.body.user.permissions).toContain('incident:manage');
    expect(response.body.user).not.toHaveProperty('passwordHash');
  });

  it('rejects a missing or malformed bearer token', async () => {
    await request(app).get('/api/v2/auth/me').expect(401);
    const response = await request(app)
      .get('/api/v2/auth/me')
      .set('Authorization', 'Bearer not-a-token');
    expect(response.status).toBe(401);
    expect(response.body.error.code).toBe('TOKEN_INVALID');
  });
});
