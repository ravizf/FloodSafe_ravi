import type { RequestHandler } from 'express';

import type { AuthContext } from '../auth/context';
import { isLiveSessionFamily, isSessionId } from '../auth/session';
import { verifyAccessToken } from '../auth/tokens';
import { User } from '../models/User';
import { ForbiddenError, UnauthorizedError } from '../utils/errors';

/**
 * Verify a bearer token and resolve it to the current database identity.
 *
 * The signed `sid` must still map to a live refresh-token family, so logout
 * and refresh-token reuse take effect on the next request instead of waiting
 * for the 15-minute access token to expire. The user is reloaded so role
 * changes and suspensions are applied immediately.
 */
export async function authenticateToken(token: string): Promise<AuthContext> {
  const payload = verifyAccessToken(token);

  if (!payload.sid || !isSessionId(payload.sid)) {
    throw new UnauthorizedError('Session is no longer valid.', 'SESSION_INVALID');
  }

  // The user lookup and family lookup are independent; the family query is
  // scoped by the signed subject, so running them together stays safe.
  const [user, sessionLive] = await Promise.all([
    User.findById(payload.sub),
    isLiveSessionFamily(payload.sid, payload.sub),
  ]);

  if (!user) {
    throw new UnauthorizedError('Account no longer exists.', 'ACCOUNT_NOT_FOUND');
  }

  // Account state is reported before session liveness: suspending an account
  // also revokes its families, and "suspended" is the more specific reason.
  if (user.status !== 'ACTIVE') {
    throw new ForbiddenError('This account is suspended.', 'ACCOUNT_SUSPENDED');
  }

  if (!sessionLive) {
    throw new UnauthorizedError('Session is no longer valid.', 'SESSION_REVOKED');
  }

  return { user, token: payload };
}

/** Require a valid bearer token. Used by every non-public API route. */
export const authenticate: RequestHandler = async (request, _response, next) => {
  try {
    const header = request.header('authorization');
    if (!header || !header.toLowerCase().startsWith('bearer ')) {
      throw new UnauthorizedError('Authentication is required.');
    }

    const token = header.slice(7).trim();
    if (!token) {
      throw new UnauthorizedError('Authentication is required.');
    }

    request.auth = await authenticateToken(token);
    next();
  } catch (error) {
    next(error);
  }
};
