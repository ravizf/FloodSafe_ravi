import type { Types } from 'mongoose';

import { RefreshToken } from '../models/RefreshToken';

/**
 * Session family ids are generated as 16 random bytes rendered as hex by
 * `session.service`. Access tokens carry the value as the signed `sid` claim.
 */
export const SESSION_ID_PATTERN = /^[a-f\d]{32}$/i;

export function isSessionId(value: unknown): value is string {
  return typeof value === 'string' && SESSION_ID_PATTERN.test(value);
}

/**
 * A session is live only while its refresh-token family has an unrevoked,
 * unexpired member owned by the same user. Logout and refresh-token reuse
 * revoke every member of the family, so this single indexed lookup makes
 * revocation effective on the next protected request instead of waiting for
 * the access token to expire.
 *
 * No caching is applied: a cache would delay revocation by its TTL, and the
 * query hits the `{ familyId: 1 }` index.
 */
export async function isLiveSessionFamily(
  familyId: string,
  userId: Types.ObjectId | string,
): Promise<boolean> {
  if (!isSessionId(familyId)) return false;

  const live = await RefreshToken.exists({
    familyId,
    userId,
    revokedAt: null,
    expiresAt: { $gt: new Date() },
  });

  return Boolean(live);
}
