import { randomBytes } from 'node:crypto';

import type { Response } from 'supertest';

import { hashPassword } from '../../src/auth/password';
import type { AppRole } from '../../src/auth/permissions';
import { signAccessToken } from '../../src/auth/tokens';
import { RefreshToken } from '../../src/models/RefreshToken';
import { User, type AccountStatus, type UserDocument } from '../../src/models/User';

let sequence = 0;

export interface TestUserOptions {
  name?: string;
  email?: string;
  password?: string;
  role?: AppRole;
  status?: AccountStatus;
  legacyUserId?: string | null;
}

export interface TestUser {
  user: UserDocument;
  password: string;
}

export interface TestSession {
  user: UserDocument;
  token: string;
  familyId: string;
  headers: Record<string, string>;
}

export interface TestSessionOptions {
  /** Override the role embedded in the token to exercise stale claims. */
  role?: AppRole;
  expiresInSeconds?: number;
  familyExpiresAt?: Date;
  revoked?: boolean;
}

export async function createTestUser(options: TestUserOptions = {}): Promise<TestUser> {
  sequence += 1;
  const password = options.password ?? 'Password12345';

  const user = await User.create({
    name: options.name ?? `Test User ${sequence}`,
    email: options.email ?? `user${sequence}@floodsafe.test`,
    passwordHash: await hashPassword(password),
    role: options.role ?? 'REGISTERED_CITIZEN',
    status: options.status ?? 'ACTIVE',
    legacyUserId: options.legacyUserId ?? null,
  });

  return { user, password };
}

/**
 * Create a real refresh-token family so the issued access token carries a live
 * `sid`, matching what the login/refresh flows produce.
 */
export async function createTestSession(
  user: UserDocument,
  options: TestSessionOptions = {},
): Promise<TestSession> {
  const familyId = randomBytes(16).toString('hex');
  const now = new Date();

  await RefreshToken.create({
    tokenHash: randomBytes(32).toString('hex'),
    familyId,
    userId: user._id,
    expiresAt: options.familyExpiresAt ?? new Date(now.getTime() + 7 * 86_400 * 1000),
    revokedAt: options.revoked ? now : null,
  });

  const token = signAccessToken({
    userId: String(user._id),
    email: user.email,
    appRole: options.role ?? user.role,
    sessionId: familyId,
    legacyUserId: user.legacyUserId,
    ...(options.expiresInSeconds === undefined ? {} : { expiresInSeconds: options.expiresInSeconds }),
  });

  return { user, token, familyId, headers: bearer(token) };
}

export function extractCookie(response: Response, name: string): string | undefined {
  const header = response.headers['set-cookie'] as unknown as string[] | string | undefined;
  const cookies = Array.isArray(header) ? header : header ? [header] : [];
  const prefix = `${name}=`;
  const match = cookies.find((cookie) => cookie.startsWith(prefix));
  return match?.split(';')[0]?.slice(prefix.length);
}

export function cookieHeader(pairs: Array<[string, string | undefined]>): string {
  return pairs
    .filter((pair): pair is [string, string] => Boolean(pair[1]))
    .map(([name, value]) => `${name}=${value}`)
    .join('; ');
}

export function bearer(token: string): Record<string, string> {
  return { Authorization: `Bearer ${token}` };
}
