import { randomBytes } from 'node:crypto';

import type { Types } from 'mongoose';

import { env } from '../config/env';
import { generateRefreshToken, hashRefreshToken } from '../auth/tokens';
import { RefreshToken } from '../models/RefreshToken';
import { User, type UserDocument } from '../models/User';
import { UnauthorizedError } from '../utils/errors';
import { recordAudit, type AuditRequestContext } from './audit.service';

export interface IssuedRefreshToken {
  raw: string;
  tokenHash: string;
  familyId: string;
}

export interface RotatedSession {
  user: UserDocument;
  rawRefreshToken: string;
  familyId: string;
}

function refreshExpiryDate(): Date {
  return new Date(Date.now() + env.REFRESH_TOKEN_TTL_DAYS * 86_400 * 1000);
}

export async function issueRefreshToken(
  userId: Types.ObjectId,
  familyId: string | undefined,
  context: AuditRequestContext,
): Promise<IssuedRefreshToken> {
  const generated = generateRefreshToken();
  const sessionFamilyId = familyId ?? randomBytes(16).toString('hex');

  await RefreshToken.create({
    tokenHash: generated.tokenHash,
    familyId: sessionFamilyId,
    userId,
    expiresAt: refreshExpiryDate(),
    createdByIp: context.ip ?? null,
    userAgent: context.userAgent ?? null,
  });

  return { raw: generated.raw, tokenHash: generated.tokenHash, familyId: sessionFamilyId };
}

export async function revokeFamily(familyId: string): Promise<void> {
  await RefreshToken.updateMany({ familyId, revokedAt: null }, { $set: { revokedAt: new Date() } });
}

export async function revokeAllForUser(userId: Types.ObjectId | string): Promise<void> {
  await RefreshToken.updateMany({ userId, revokedAt: null }, { $set: { revokedAt: new Date() } });
}

/**
 * Rotate a refresh token atomically. A presented token that has already been
 * rotated or revoked is treated as replay: the whole family is revoked and the
 * caller receives a generic authentication failure.
 */
export async function rotateRefreshSession(
  rawToken: string,
  context: AuditRequestContext,
): Promise<RotatedSession> {
  const tokenHash = hashRefreshToken(rawToken);
  const current = await RefreshToken.findOne({ tokenHash });

  if (!current) {
    throw new UnauthorizedError('Refresh token is invalid.', 'REFRESH_TOKEN_INVALID');
  }

  if (current.revokedAt) {
    await revokeFamily(current.familyId);
    await recordAudit({
      action: 'AUTH_REFRESH_REUSE',
      outcome: 'FAILURE',
      actorId: current.userId,
      resourceType: 'refreshTokenFamily',
      resourceId: current.familyId,
      request: context,
    });
    throw new UnauthorizedError(
      'Refresh token reuse detected. All sessions in this family were revoked.',
      'REFRESH_REUSE_DETECTED',
    );
  }

  if (current.expiresAt.getTime() <= Date.now()) {
    await RefreshToken.updateOne(
      { _id: current._id, revokedAt: null },
      { $set: { revokedAt: new Date() } },
    );
    throw new UnauthorizedError('Refresh token has expired.', 'REFRESH_TOKEN_EXPIRED');
  }

  const user = await User.findById(current.userId);
  if (!user || user.status !== 'ACTIVE') {
    await revokeFamily(current.familyId);
    throw new UnauthorizedError('Refresh token is no longer valid.', 'REFRESH_TOKEN_INVALID');
  }

  const now = new Date();
  const rotated = await RefreshToken.findOneAndUpdate(
    { _id: current._id, revokedAt: null },
    { $set: { revokedAt: now, lastUsedAt: now } },
    { returnDocument: 'after' },
  );

  if (!rotated) {
    // Lost a race with another request: treat it as replay.
    await revokeFamily(current.familyId);
    await recordAudit({
      action: 'AUTH_REFRESH_REUSE',
      outcome: 'FAILURE',
      actorId: current.userId,
      resourceType: 'refreshTokenFamily',
      resourceId: current.familyId,
      request: context,
    });
    throw new UnauthorizedError(
      'Refresh token reuse detected. All sessions in this family were revoked.',
      'REFRESH_REUSE_DETECTED',
    );
  }

  const next = await issueRefreshToken(current.userId, current.familyId, context);
  await RefreshToken.updateOne(
    { _id: current._id },
    { $set: { replacedByTokenHash: next.tokenHash } },
  );

  return { user, rawRefreshToken: next.raw, familyId: current.familyId };
}
