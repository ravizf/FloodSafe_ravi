import { env } from '../config/env';
import { generateCsrfToken, hashRefreshToken, signAccessToken } from '../auth/tokens';
import { User, type UserDocument } from '../models/User';
import { RefreshToken } from '../models/RefreshToken';
import {
  AccountLockedError,
  ConflictError,
  ForbiddenError,
  UnauthorizedError,
} from '../utils/errors';
import { recordAudit, type AuditRequestContext } from './audit.service';
import { getTimingEqualiserHash, hashPassword, verifyPassword } from '../auth/password';
import { issueRefreshToken, revokeFamily, rotateRefreshSession } from './session.service';
import { toPublicUser, type PublicUser } from './user.service';
import type { LoginInput, RegisterInput } from '../schemas/auth.schema';

export interface AuthResult {
  user: PublicUser;
  accessToken: string;
  refreshToken: string;
  csrfToken: string;
  tokenType: 'Bearer';
  expiresIn: number;
  refreshExpiresIn: number;
}

function isDuplicateKeyError(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    (error as { code?: number }).code === 11000
  );
}

async function createSession(user: UserDocument, context: AuditRequestContext): Promise<AuthResult> {
  const refresh = await issueRefreshToken(user._id, undefined, context);
  const accessToken = signAccessToken({
    userId: user._id.toString(),
    email: user.email,
    appRole: user.role,
    sessionId: refresh.familyId,
    legacyUserId: user.legacyUserId,
  });

  return {
    user: toPublicUser(user),
    accessToken,
    refreshToken: refresh.raw,
    csrfToken: generateCsrfToken(),
    tokenType: 'Bearer',
    expiresIn: env.ACCESS_TOKEN_TTL_MINUTES * 60,
    refreshExpiresIn: env.REFRESH_TOKEN_TTL_DAYS * 86_400,
  };
}

export async function register(
  input: RegisterInput,
  context: AuditRequestContext,
): Promise<AuthResult> {
  const email = input.email.toLowerCase();

  if (await User.exists({ email })) {
    throw new ConflictError('An account with this email already exists.', 'EMAIL_IN_USE');
  }

  let user: UserDocument;
  try {
    user = await User.create({
      name: input.name,
      email,
      passwordHash: await hashPassword(input.password),
      role: 'REGISTERED_CITIZEN',
      status: 'ACTIVE',
    });
  } catch (error) {
    if (isDuplicateKeyError(error)) {
      throw new ConflictError('An account with this email already exists.', 'EMAIL_IN_USE');
    }
    throw error;
  }

  await recordAudit({
    action: 'AUTH_REGISTER',
    outcome: 'SUCCESS',
    actorId: user._id,
    actorEmail: user.email,
    resourceType: 'user',
    resourceId: user._id.toString(),
    request: context,
    metadata: { role: user.role },
  });

  return createSession(user, context);
}

export async function login(input: LoginInput, context: AuditRequestContext): Promise<AuthResult> {
  const email = input.email.toLowerCase();
  const user = await User.findOne({ email }).select('+passwordHash');

  if (!user) {
    // Equalise timing with a real bcrypt comparison for unknown accounts.
    await verifyPassword(input.password, await getTimingEqualiserHash());
    await recordAudit({
      action: 'AUTH_LOGIN_FAILURE',
      outcome: 'FAILURE',
      actorEmail: email,
      request: context,
      metadata: { reason: 'unknown_user' },
    });
    throw new UnauthorizedError('Invalid email or password.', 'INVALID_CREDENTIALS');
  }

  const now = Date.now();

  if (user.lockoutUntil && user.lockoutUntil.getTime() > now) {
    await recordAudit({
      action: 'AUTH_LOGIN_FAILURE',
      outcome: 'FAILURE',
      actorId: user._id,
      actorEmail: user.email,
      request: context,
      metadata: { reason: 'account_locked' },
    });
    throw new AccountLockedError((user.lockoutUntil.getTime() - now) / 1000);
  }

  if (user.lockoutUntil && user.lockoutUntil.getTime() <= now) {
    user.failedLoginAttempts = 0;
    user.lockoutUntil = null;
  }

  const passwordValid = await verifyPassword(input.password, user.passwordHash);

  if (!passwordValid) {
    user.failedLoginAttempts += 1;
    let lockedUntil: Date | null = null;

    if (user.failedLoginAttempts >= env.AUTH_MAX_FAILED_ATTEMPTS) {
      lockedUntil = new Date(now + env.AUTH_LOCKOUT_MINUTES * 60_000);
      user.lockoutUntil = lockedUntil;
    }

    await user.save();

    await recordAudit({
      action: 'AUTH_LOGIN_FAILURE',
      outcome: 'FAILURE',
      actorId: user._id,
      actorEmail: user.email,
      request: context,
      metadata: { reason: 'bad_password', failedAttempts: user.failedLoginAttempts },
    });

    if (lockedUntil) {
      throw new AccountLockedError((lockedUntil.getTime() - Date.now()) / 1000);
    }

    throw new UnauthorizedError('Invalid email or password.', 'INVALID_CREDENTIALS');
  }

  if (user.status !== 'ACTIVE') {
    await recordAudit({
      action: 'AUTH_LOGIN_FAILURE',
      outcome: 'FAILURE',
      actorId: user._id,
      actorEmail: user.email,
      request: context,
      metadata: { reason: 'account_suspended' },
    });
    throw new ForbiddenError('This account is suspended.', 'ACCOUNT_SUSPENDED');
  }

  user.failedLoginAttempts = 0;
  user.lockoutUntil = null;
  user.lastLoginAt = new Date();
  await user.save();

  await recordAudit({
    action: 'AUTH_LOGIN_SUCCESS',
    outcome: 'SUCCESS',
    actorId: user._id,
    actorEmail: user.email,
    resourceType: 'user',
    resourceId: user._id.toString(),
    request: context,
  });

  return createSession(user, context);
}

export async function refresh(rawRefreshToken: string, context: AuditRequestContext): Promise<AuthResult> {
  const { user, rawRefreshToken: nextRefreshToken, familyId } = await rotateRefreshSession(
    rawRefreshToken,
    context,
  );

  const accessToken = signAccessToken({
    userId: user._id.toString(),
    email: user.email,
    appRole: user.role,
    sessionId: familyId,
    legacyUserId: user.legacyUserId,
  });

  return {
    user: toPublicUser(user),
    accessToken,
    refreshToken: nextRefreshToken,
    csrfToken: generateCsrfToken(),
    tokenType: 'Bearer',
    expiresIn: env.ACCESS_TOKEN_TTL_MINUTES * 60,
    refreshExpiresIn: env.REFRESH_TOKEN_TTL_DAYS * 86_400,
  };
}

export async function logout(
  rawRefreshToken: string | undefined,
  accessSessionId: string | undefined,
  context: AuditRequestContext,
): Promise<void> {
  const record = rawRefreshToken
    ? await RefreshToken.findOne({ tokenHash: hashRefreshToken(rawRefreshToken) })
    : null;
  const familyIds = new Set<string>();
  if (record) familyIds.add(record.familyId);
  if (accessSessionId) familyIds.add(accessSessionId);
  if (familyIds.size === 0) return;

  for (const familyId of familyIds) await revokeFamily(familyId);
  await recordAudit({
    action: 'AUTH_LOGOUT',
    outcome: 'SUCCESS',
    actorId: record?.userId,
    resourceType: 'refreshTokenFamily',
    resourceId: [...familyIds].join(','),
    request: context,
  });
}
