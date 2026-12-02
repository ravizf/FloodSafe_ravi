import { createHash, randomBytes, randomUUID } from 'node:crypto';

import jwt, { TokenExpiredError, type JwtPayload, type SignOptions } from 'jsonwebtoken';

import { env } from '../config/env';
import { UnauthorizedError } from '../utils/errors';
import {
  isAppRole,
  legacyRoleFor,
  permissionsForRole,
  type AppRole,
  type Permission,
} from './permissions';

export type LegacyRole = 'ADMIN' | 'RESPONDER' | 'VIEWER';

export interface AccessTokenPayload extends JwtPayload {
  sub: string;
  email: string;
  appRole: AppRole;
  role: LegacyRole;
  permissions: Permission[];
  typ: 'access';
  jti: string;
  sid?: string;
  legacySub?: string;
}

export interface SignAccessTokenInput {
  userId: string;
  email: string;
  appRole: AppRole;
  sessionId?: string;
  legacyUserId?: string | null;
  /** Test hook for expiry scenarios; production uses the configured TTL. */
  expiresInSeconds?: number;
}

export function signAccessToken(input: SignAccessTokenInput): string {
  const payload = {
    sub: input.userId,
    email: input.email,
    appRole: input.appRole,
    role: legacyRoleFor(input.appRole),
    permissions: permissionsForRole(input.appRole),
    typ: 'access',
    jti: randomUUID(),
    ...(input.sessionId ? { sid: input.sessionId } : {}),
    ...(input.legacyUserId ? { legacySub: input.legacyUserId } : {}),
  };

  const options: SignOptions = {
    algorithm: 'HS256',
    issuer: env.JWT_ISSUER,
    audience: env.JWT_AUDIENCE,
    expiresIn: input.expiresInSeconds ?? env.ACCESS_TOKEN_TTL_MINUTES * 60,
  };

  return jwt.sign(payload, env.JWT_ACCESS_SECRET, options);
}

export function verifyAccessToken(token: string): AccessTokenPayload {
  try {
    const decoded = jwt.verify(token, env.JWT_ACCESS_SECRET, {
      algorithms: ['HS256'],
      issuer: env.JWT_ISSUER,
      audience: env.JWT_AUDIENCE,
    });

    if (
      typeof decoded === 'string' ||
      decoded.typ !== 'access' ||
      typeof decoded.sub !== 'string' ||
      !isAppRole(decoded.appRole)
    ) {
      throw new UnauthorizedError('Access token is invalid.', 'TOKEN_INVALID');
    }

    return decoded as AccessTokenPayload;
  } catch (error) {
    if (error instanceof UnauthorizedError) throw error;
    if (error instanceof TokenExpiredError) {
      throw new UnauthorizedError('Access token has expired.', 'TOKEN_EXPIRED');
    }
    throw new UnauthorizedError('Access token is invalid.', 'TOKEN_INVALID');
  }
}

export interface GeneratedRefreshToken {
  raw: string;
  tokenHash: string;
}

export function hashRefreshToken(rawToken: string): string {
  return createHash('sha256').update(rawToken, 'utf8').digest('hex');
}

export function generateRefreshToken(): GeneratedRefreshToken {
  const raw = randomBytes(48).toString('base64url');
  return { raw, tokenHash: hashRefreshToken(raw) };
}

export function generateCsrfToken(): string {
  return randomBytes(32).toString('base64url');
}
