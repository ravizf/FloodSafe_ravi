import { createHash, timingSafeEqual } from 'node:crypto';

import jwt, { type JwtPayload } from 'jsonwebtoken';

import { env } from '../config/env';
import { User } from '../models/User';
import { ServiceUnavailableError, UnauthorizedError } from '../utils/errors';
import { legacyRoleFor, isAppRole } from './permissions';
import { isLiveSessionFamily, isSessionId } from './session';
import { verifyAccessToken } from './tokens';

export interface IntrospectedIdentity {
  active: boolean;
  sub?: string;
  legacySub?: string | null;
  appRole?: string;
  role?: string;
  sid?: string;
  jti?: string;
}

function digestAccessToken(accessToken: string): string {
  return createHash('sha256').update(accessToken, 'utf8').digest('base64url');
}

/**
 * The FastAPI caller authenticates with a separate RSA client assertion. The
 * assertion is short lived and cryptographically bound to the exact access
 * token using `ath`; it never shares the Express JWT signing secret.
 *
 * Key rotation: an assertion may name its key with a `kid` header. When it
 * does, the key id must exist in `FASTAPI_INTROSPECTION_PUBLIC_KEYS`; when it
 * does not, the single legacy `FASTAPI_INTROSPECTION_PUBLIC_KEY` is used.
 * Unknown key ids are rejected rather than falling back.
 */
export function verifyFastApiIntrospectionAssertion(
  assertion: string,
  accessToken: string,
): { jti: string } {
  const singleKey = env.FASTAPI_INTROSPECTION_PUBLIC_KEY.trim();
  const keyRing = env.FASTAPI_INTROSPECTION_PUBLIC_KEYS;
  if (!singleKey && Object.keys(keyRing).length === 0) {
    throw new ServiceUnavailableError('Token authority is not configured.');
  }

  let keyId: string | undefined;
  try {
    const decoded = jwt.decode(assertion, { complete: true });
    if (!decoded || typeof decoded === 'string') throw new Error('Malformed assertion');
    const candidate = decoded.header.kid;
    if (candidate !== undefined && typeof candidate !== 'string') throw new Error('Malformed kid');
    keyId = candidate;
  } catch {
    throw new UnauthorizedError('Service authentication failed.', 'SERVICE_AUTH_INVALID');
  }

  let verificationKey: string;
  if (keyId !== undefined) {
    const resolved = keyRing[keyId];
    if (!resolved) {
      throw new UnauthorizedError('Service authentication failed.', 'SERVICE_AUTH_INVALID');
    }
    verificationKey = resolved;
  } else {
    if (!singleKey) {
      throw new UnauthorizedError('Service authentication failed.', 'SERVICE_AUTH_INVALID');
    }
    verificationKey = singleKey.replace(/\\n/g, '\n');
  }

  try {
    const verified = jwt.verify(assertion, verificationKey, {
      algorithms: ['RS256'],
      issuer: env.FASTAPI_INTROSPECTION_ISSUER,
      audience: env.FASTAPI_INTROSPECTION_AUDIENCE,
      maxAge: '45s',
      clockTolerance: 3,
    });
    if (
      typeof verified === 'string' ||
      verified.typ !== 'service-introspection' ||
      verified.sub !== env.FASTAPI_INTROSPECTION_ISSUER ||
      typeof verified.jti !== 'string' ||
      verified.jti.length < 16 ||
      typeof verified.ath !== 'string'
    ) {
      throw new Error('Invalid service assertion claims');
    }

    const expected = Buffer.from(digestAccessToken(accessToken), 'base64url');
    const actual = Buffer.from(verified.ath, 'base64url');
    if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) {
      throw new Error('Service assertion is not bound to this token');
    }

    return { jti: verified.jti };
  } catch {
    throw new UnauthorizedError('Service authentication failed.', 'SERVICE_AUTH_INVALID');
  }
}

// Assertions are valid for at most 30s and accepted for at most 48s (45s maxAge
// plus 3s clock tolerance). The replay set never needs to remember a jti for
// longer than that. If its bound is reached while entries are still live, the
// endpoint fails closed instead of evicting a replay guard.
const ASSERTION_REPLAY_WINDOW_MS = 48_000;
const MAX_REPLAY_ENTRIES = 5_000;
const consumedAssertionIds = new Map<string, number>();

/**
 * Atomically consume an assertion id for the lifetime of this process.
 * A second use of the same assertion is rejected. The check and insert happen
 * synchronously, so concurrent requests cannot both succeed.
 *
 * This is process-local replay protection. Multi-instance deployments with
 * more than one Express replica would need a shared store (for example Redis)
 * to reject a replay on a different instance; see docs/SECURITY.md.
 */
export function consumeServiceAssertion(jti: string): void {
  const now = Date.now();

  const existing = consumedAssertionIds.get(jti);
  if (existing !== undefined && existing > now) {
    throw new UnauthorizedError('Service authentication failed.', 'SERVICE_AUTH_INVALID');
  }
  if (existing !== undefined) consumedAssertionIds.delete(jti);

  if (consumedAssertionIds.size >= MAX_REPLAY_ENTRIES) {
    for (const [key, expiresAt] of consumedAssertionIds) {
      if (expiresAt <= now) consumedAssertionIds.delete(key);
    }
    if (consumedAssertionIds.size >= MAX_REPLAY_ENTRIES) {
      throw new ServiceUnavailableError('Service authentication is temporarily unavailable.');
    }
  }

  consumedAssertionIds.set(jti, now + ASSERTION_REPLAY_WINDOW_MS);
}

export async function introspectAccessToken(accessToken: string): Promise<IntrospectedIdentity> {
  let claims: JwtPayload & {
    sub: string;
    appRole: string;
    role: string;
    sid?: string;
    jti?: string;
    legacySub?: string;
  };
  try {
    claims = verifyAccessToken(accessToken);
  } catch {
    return { active: false };
  }

  if (
    !claims.sid ||
    !isSessionId(claims.sid) ||
    !claims.jti ||
    !isAppRole(claims.appRole) ||
    claims.role !== legacyRoleFor(claims.appRole)
  ) {
    return { active: false };
  }

  const user = await User.findById(claims.sub).select('_id role status legacyUserId').lean();
  if (!user || user.status !== 'ACTIVE' || user.role !== claims.appRole) return { active: false };

  const currentLegacyId = user.legacyUserId ?? undefined;
  if (currentLegacyId !== claims.legacySub) return { active: false };

  if (!await isLiveSessionFamily(claims.sid, user._id)) return { active: false };

  return {
    active: true,
    sub: String(user._id),
    legacySub: currentLegacyId ?? null,
    appRole: user.role,
    role: legacyRoleFor(user.role),
    sid: claims.sid,
    jti: claims.jti,
  };
}
