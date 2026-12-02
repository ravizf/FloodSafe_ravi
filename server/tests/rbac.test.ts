import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { createApp } from '../src/app';
import {
  ALL_PERMISSIONS,
  PERMISSIONS,
  permissionsForRole,
  roleHasPermission,
} from '../src/auth/permissions';
import { AuditLog } from '../src/models/AuditLog';
import { User } from '../src/models/User';
import { bearer, cookieHeader, createTestUser, extractCookie } from './helpers/auth';
import { clearTestDatabase, startTestDatabase, stopTestDatabase } from './helpers/test-db';

const app = createApp();
const password = 'Password12345';

beforeAll(startTestDatabase);
afterAll(stopTestDatabase);
beforeEach(clearTestDatabase);

async function sessionFor(email: string) {
  const response = await request(app)
    .post('/api/v2/auth/login')
    .send({ email, password })
    .expect(200);

  return {
    headers: bearer(response.body.accessToken as string),
    accessToken: response.body.accessToken as string,
    refreshToken: extractCookie(response, 'fs_refresh') as string,
    csrfToken: response.body.csrfToken as string,
  };
}

describe('permission matrix', () => {
  it('grants administrators every permission', () => {
    expect([...permissionsForRole('ADMINISTRATOR')].sort()).toEqual([...ALL_PERMISSIONS].sort());
  });

  it('grants emergency authorities operational command without user management', () => {
    expect(roleHasPermission('EMERGENCY_AUTHORITY', PERMISSIONS.ALERT_MANAGE)).toBe(true);
    expect(roleHasPermission('EMERGENCY_AUTHORITY', PERMISSIONS.INCIDENT_MANAGE)).toBe(true);
    expect(roleHasPermission('EMERGENCY_AUTHORITY', PERMISSIONS.TEAM_MANAGE)).toBe(true);
    expect(roleHasPermission('EMERGENCY_AUTHORITY', PERMISSIONS.ADVISORY_MANAGE)).toBe(true);
    expect(roleHasPermission('EMERGENCY_AUTHORITY', PERMISSIONS.AUDIT_READ)).toBe(true);
    expect(roleHasPermission('EMERGENCY_AUTHORITY', PERMISSIONS.USER_MANAGE)).toBe(false);
  });

  it('limits field responders to incident work and public/AI access', () => {
    expect(roleHasPermission('FIELD_RESPONDER', PERMISSIONS.INCIDENT_MANAGE)).toBe(true);
    expect(roleHasPermission('FIELD_RESPONDER', PERMISSIONS.PUBLIC_DATA_READ)).toBe(true);
    expect(roleHasPermission('FIELD_RESPONDER', PERMISSIONS.AI_ASSIST)).toBe(true);
    expect(roleHasPermission('FIELD_RESPONDER', PERMISSIONS.ADVISORY_MANAGE)).toBe(false);
    expect(roleHasPermission('FIELD_RESPONDER', PERMISSIONS.TEAM_MANAGE)).toBe(false);
    expect(roleHasPermission('FIELD_RESPONDER', PERMISSIONS.USER_MANAGE)).toBe(false);
    expect(roleHasPermission('FIELD_RESPONDER', PERMISSIONS.AUDIT_READ)).toBe(false);
  });

  it('limits citizens to public data and the AI assistant', () => {
    expect(permissionsForRole('REGISTERED_CITIZEN')).toEqual(['public:read', 'ai:use']);
    expect(roleHasPermission('REGISTERED_CITIZEN', PERMISSIONS.ALERT_MANAGE)).toBe(false);
    expect(roleHasPermission('REGISTERED_CITIZEN', PERMISSIONS.INCIDENT_MANAGE)).toBe(false);
  });

  it('returns the effective permissions for all four roles through /me', async () => {
    const roles = [
      'ADMINISTRATOR',
      'EMERGENCY_AUTHORITY',
      'FIELD_RESPONDER',
      'REGISTERED_CITIZEN',
    ] as const;

    for (const role of roles) {
      const { user } = await createTestUser({
        email: `${role.toLowerCase()}@floodsafe.test`,
        role,
      });
      const session = await sessionFor(user.email);
      const response = await request(app).get('/api/v2/auth/me').set(session.headers);

      expect(response.status).toBe(200);
      expect(response.body.user.role).toBe(role);
      expect(response.body.user.permissions.sort()).toEqual(
        [...permissionsForRole(role)].sort(),
      );
    }
  });
});

describe('role enforcement', () => {
  it('denies user management to non-administrators', async () => {
    const { user } = await createTestUser({
      email: 'citizen-admin-check@floodsafe.test',
      role: 'REGISTERED_CITIZEN',
    });
    const session = await sessionFor(user.email);

    const response = await request(app).get('/api/v2/admin/users').set(session.headers);
    expect(response.status).toBe(403);
    expect(response.body.error.code).toBe('PERMISSION_DENIED');
  });

  it('allows audit access to administrators and emergency authorities only', async () => {
    const { user: authority } = await createTestUser({
      email: 'authority-audit@floodsafe.test',
      role: 'EMERGENCY_AUTHORITY',
    });
    const authoritySession = await sessionFor(authority.email);
    expect(
      (await request(app).get('/api/v2/admin/audit-logs').set(authoritySession.headers)).status,
    ).toBe(200);

    const { user: responder } = await createTestUser({
      email: 'responder-audit@floodsafe.test',
      role: 'FIELD_RESPONDER',
    });
    const responderSession = await sessionFor(responder.email);
    expect(
      (await request(app).get('/api/v2/admin/audit-logs').set(responderSession.headers)).status,
    ).toBe(403);
  });

  it('uses the current database role rather than the role embedded in the token', async () => {
    const { user } = await createTestUser({
      email: 'demoted@floodsafe.test',
      role: 'ADMINISTRATOR',
    });
    const session = await sessionFor(user.email);

    user.role = 'REGISTERED_CITIZEN';
    await user.save();

    const response = await request(app).get('/api/v2/admin/users').set(session.headers);
    expect(response.status).toBe(403);
  });
});

describe('administrative actions and audit logging', () => {
  it('lists users for an administrator', async () => {
    const { user: admin } = await createTestUser({
      email: 'admin-list@floodsafe.test',
      role: 'ADMINISTRATOR',
    });
    await createTestUser({ email: 'listed@floodsafe.test', role: 'FIELD_RESPONDER' });
    const session = await sessionFor(admin.email);

    const response = await request(app)
      .get('/api/v2/admin/users?role=FIELD_RESPONDER')
      .set(session.headers);

    expect(response.status).toBe(200);
    expect(response.body.users).toHaveLength(1);
    expect(response.body.users[0].email).toBe('listed@floodsafe.test');
    expect(JSON.stringify(response.body)).not.toContain('passwordHash');
  });

  it('changes a role, audits it and revokes the target sessions', async () => {
    const { user: admin } = await createTestUser({
      email: 'admin-role@floodsafe.test',
      role: 'ADMINISTRATOR',
    });
    const { user: target } = await createTestUser({
      email: 'target-role@floodsafe.test',
      role: 'REGISTERED_CITIZEN',
    });
    const adminSession = await sessionFor(admin.email);
    const targetSession = await sessionFor(target.email);

    const response = await request(app)
      .patch(`/api/v2/admin/users/${target.id}/role`)
      .set(adminSession.headers)
      .send({ role: 'FIELD_RESPONDER' });

    expect(response.status).toBe(200);
    expect(response.body.user.role).toBe('FIELD_RESPONDER');

    const audit = await AuditLog.findOne({ action: 'USER_ROLE_CHANGED' });
    expect(audit?.resourceId).toBe(target.id);
    expect(audit?.metadata).toMatchObject({ from: 'REGISTERED_CITIZEN', to: 'FIELD_RESPONDER' });

    const refresh = await request(app)
      .post('/api/v2/auth/refresh')
      .set(
        'Cookie',
        cookieHeader([
          ['fs_refresh', targetSession.refreshToken],
          ['fs_csrf', targetSession.csrfToken],
        ]),
      )
      .set('X-CSRF-Token', targetSession.csrfToken);
    expect(refresh.status).toBe(401);
  });

  it('prevents an administrator from changing their own role', async () => {
    const { user: admin } = await createTestUser({
      email: 'admin-self@floodsafe.test',
      role: 'ADMINISTRATOR',
    });
    const session = await sessionFor(admin.email);

    const response = await request(app)
      .patch(`/api/v2/admin/users/${admin.id}/role`)
      .set(session.headers)
      .send({ role: 'REGISTERED_CITIZEN' });

    expect(response.status).toBe(409);
    expect(response.body.error.code).toBe('SELF_MODIFICATION_FORBIDDEN');
  });

  it('suspends an account, audits it and blocks its access', async () => {
    const { user: admin } = await createTestUser({
      email: 'admin-suspend@floodsafe.test',
      role: 'ADMINISTRATOR',
    });
    const { user: target } = await createTestUser({
      email: 'target-suspend@floodsafe.test',
      role: 'FIELD_RESPONDER',
    });
    const adminSession = await sessionFor(admin.email);
    const targetSession = await sessionFor(target.email);

    const response = await request(app)
      .patch(`/api/v2/admin/users/${target.id}/status`)
      .set(adminSession.headers)
      .send({ status: 'SUSPENDED' });

    expect(response.status).toBe(200);
    expect(response.body.user.status).toBe('SUSPENDED');

    const me = await request(app).get('/api/v2/auth/me').set(targetSession.headers);
    expect(me.status).toBe(403);
    expect(me.body.error.code).toBe('ACCOUNT_SUSPENDED');

    expect(await AuditLog.countDocuments({ action: 'USER_STATUS_CHANGED' })).toBe(1);
  });

  it('links a legacy user id and includes legacySub in the next access token', async () => {
    const { user: admin } = await createTestUser({
      email: 'admin-link@floodsafe.test',
      role: 'ADMINISTRATOR',
    });
    const { user: target } = await createTestUser({
      email: 'target-link@floodsafe.test',
      role: 'REGISTERED_CITIZEN',
    });
    const adminSession = await sessionFor(admin.email);

    const response = await request(app)
      .patch(`/api/v2/admin/users/${target.id}/legacy-link`)
      .set(adminSession.headers)
      .send({ legacyUserId: '42' });

    expect(response.status).toBe(200);
    expect(response.body.user.legacyUserId).toBe('42');

    const login = await request(app)
      .post('/api/v2/auth/login')
      .send({ email: target.email, password })
      .expect(200);

    const payload = JSON.parse(
      Buffer.from((login.body.accessToken as string).split('.')[1] ?? '', 'base64url').toString('utf8'),
    ) as Record<string, unknown>;

    expect(payload.legacySub).toBe('42');
    expect(await AuditLog.countDocuments({ action: 'USER_LEGACY_LINK_CHANGED' })).toBe(1);
  });

  it('exposes audit logs without secrets and supports filtering', async () => {
    const { user: admin } = await createTestUser({
      email: 'admin-audit@floodsafe.test',
      role: 'ADMINISTRATOR',
    });
    const session = await sessionFor(admin.email);

    await request(app)
      .post('/api/v2/auth/login')
      .send({ email: 'admin-audit@floodsafe.test', password: 'WrongPassword123' })
      .expect(401);

    const response = await request(app)
      .get('/api/v2/admin/audit-logs?action=AUTH_LOGIN_FAILURE')
      .set(session.headers);

    expect(response.status).toBe(200);
    expect(response.body.logs.length).toBeGreaterThan(0);
    expect(response.body.logs[0].action).toBe('AUTH_LOGIN_FAILURE');
    expect(JSON.stringify(response.body)).not.toContain(password);
    expect(JSON.stringify(response.body)).not.toContain('fs_refresh');
  });
});
