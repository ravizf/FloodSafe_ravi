import type { QueryFilter, Types } from 'mongoose';

import { permissionsForRole, type AppRole } from '../auth/permissions';
import { AuditLog, type AuditAction, type AuditLogAttrs } from '../models/AuditLog';
import { User, type AccountStatus, type UserAttrs, type UserDocument } from '../models/User';
import { ConflictError, NotFoundError } from '../utils/errors';
import { recordAudit, type AuditRequestContext } from './audit.service';
import { revokeAllForUser } from './session.service';

export interface PublicUser {
  id: string;
  name: string;
  email: string;
  role: AppRole;
  status: AccountStatus;
  legacyUserId: string | null;
  lastLoginAt: string | null;
  createdAt: string | null;
  updatedAt: string | null;
  permissions: string[];
}

export interface UserLike {
  _id: Types.ObjectId;
  name: string;
  email: string;
  role: AppRole;
  status: AccountStatus;
  legacyUserId?: string | null;
  lastLoginAt?: Date | null;
  createdAt?: Date;
  updatedAt?: Date;
}

export function toPublicUser(user: UserLike): PublicUser {
  return {
    id: user._id.toString(),
    name: user.name,
    email: user.email,
    role: user.role,
    status: user.status,
    legacyUserId: user.legacyUserId ?? null,
    lastLoginAt: user.lastLoginAt ? user.lastLoginAt.toISOString() : null,
    createdAt: user.createdAt ? user.createdAt.toISOString() : null,
    updatedAt: user.updatedAt ? user.updatedAt.toISOString() : null,
    permissions: permissionsForRole(user.role),
  };
}

export async function countActiveAdministrators(): Promise<number> {
  return User.countDocuments({ role: 'ADMINISTRATOR', status: 'ACTIVE' });
}

export interface UserListOptions {
  page: number;
  limit: number;
  role?: AppRole;
  status?: AccountStatus;
}

export async function listUsers(options: UserListOptions): Promise<{
  users: PublicUser[];
  pagination: { page: number; limit: number; total: number; totalPages: number };
}> {
  const filter: QueryFilter<UserAttrs> = {};
  if (options.role) filter.role = options.role;
  if (options.status) filter.status = options.status;

  const [users, total] = await Promise.all([
    User.find(filter)
      .sort({ createdAt: -1 })
      .skip((options.page - 1) * options.limit)
      .limit(options.limit),
    User.countDocuments(filter),
  ]);

  return {
    users: users.map(toPublicUser),
    pagination: {
      page: options.page,
      limit: options.limit,
      total,
      totalPages: Math.ceil(total / options.limit),
    },
  };
}

async function requireUser(targetId: string): Promise<UserDocument> {
  const target = await User.findById(targetId);
  if (!target) throw new NotFoundError('User not found.');
  return target;
}

export async function changeUserRole(
  actor: UserDocument,
  targetId: string,
  role: AppRole,
  context: AuditRequestContext,
): Promise<PublicUser> {
  const target = await requireUser(targetId);

  if (target._id.equals(actor._id) && target.role !== role) {
    throw new ConflictError('You cannot change your own role.', 'SELF_MODIFICATION_FORBIDDEN');
  }

  if (
    target.role === 'ADMINISTRATOR' &&
    role !== 'ADMINISTRATOR' &&
    (await countActiveAdministrators()) <= 1
  ) {
    throw new ConflictError('The last active administrator cannot be demoted.', 'LAST_ADMIN_PROTECTED');
  }

  if (target.role === role) return toPublicUser(target);

  const previousRole = target.role;
  target.role = role;
  await target.save();
  await revokeAllForUser(target._id);

  await recordAudit({
    action: 'USER_ROLE_CHANGED',
    outcome: 'SUCCESS',
    actorId: actor._id,
    actorEmail: actor.email,
    resourceType: 'user',
    resourceId: target._id.toString(),
    request: context,
    metadata: { from: previousRole, to: role },
  });

  return toPublicUser(target);
}

export async function changeUserStatus(
  actor: UserDocument,
  targetId: string,
  status: AccountStatus,
  context: AuditRequestContext,
): Promise<PublicUser> {
  const target = await requireUser(targetId);

  if (target._id.equals(actor._id) && status === 'SUSPENDED') {
    throw new ConflictError('You cannot suspend your own account.', 'SELF_MODIFICATION_FORBIDDEN');
  }

  if (
    status === 'SUSPENDED' &&
    target.role === 'ADMINISTRATOR' &&
    target.status === 'ACTIVE' &&
    (await countActiveAdministrators()) <= 1
  ) {
    throw new ConflictError('The last active administrator cannot be suspended.', 'LAST_ADMIN_PROTECTED');
  }

  if (target.status === status) return toPublicUser(target);

  const previousStatus = target.status;
  target.status = status;
  await target.save();

  if (status === 'SUSPENDED') {
    await revokeAllForUser(target._id);
  }

  await recordAudit({
    action: 'USER_STATUS_CHANGED',
    outcome: 'SUCCESS',
    actorId: actor._id,
    actorEmail: actor.email,
    resourceType: 'user',
    resourceId: target._id.toString(),
    request: context,
    metadata: { from: previousStatus, to: status },
  });

  return toPublicUser(target);
}

export async function setLegacyUserLink(
  actor: UserDocument,
  targetId: string,
  legacyUserId: string | null,
  context: AuditRequestContext,
): Promise<PublicUser> {
  const target = await requireUser(targetId);

  if (legacyUserId) {
    const existing = await User.findOne({ legacyUserId, _id: { $ne: target._id } });
    if (existing) {
      throw new ConflictError('That legacy user is already linked to another account.', 'LEGACY_LINK_IN_USE');
    }
  }

  const previous = target.legacyUserId ?? null;
  target.legacyUserId = legacyUserId;
  await target.save();
  // Force a fresh login so future access tokens carry the new legacySub claim.
  await revokeAllForUser(target._id);

  await recordAudit({
    action: 'USER_LEGACY_LINK_CHANGED',
    outcome: 'SUCCESS',
    actorId: actor._id,
    actorEmail: actor.email,
    resourceType: 'user',
    resourceId: target._id.toString(),
    request: context,
    metadata: { from: previous, to: legacyUserId },
  });

  return toPublicUser(target);
}

export interface AuditLogListOptions {
  page: number;
  limit: number;
  action?: AuditAction;
  actorId?: string;
}

export async function listAuditLogs(options: AuditLogListOptions): Promise<{
  logs: Record<string, unknown>[];
  pagination: { page: number; limit: number; total: number; totalPages: number };
}> {
  const filter: QueryFilter<AuditLogAttrs> = {};
  if (options.action) filter.action = options.action;
  if (options.actorId) filter.actorId = options.actorId;

  const [logs, total] = await Promise.all([
    AuditLog.find(filter)
      .sort({ createdAt: -1 })
      .skip((options.page - 1) * options.limit)
      .limit(options.limit)
      .lean(),
    AuditLog.countDocuments(filter),
  ]);

  return {
    logs: logs as unknown as Record<string, unknown>[],
    pagination: {
      page: options.page,
      limit: options.limit,
      total,
      totalPages: Math.ceil(total / options.limit),
    },
  };
}
