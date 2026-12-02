import type { Request } from 'express';
import type { Types } from 'mongoose';

import { AuditLog, type AuditAction, type AuditOutcome } from '../models/AuditLog';
import { logger } from '../utils/logger';

export interface AuditRequestContext {
  requestId?: string;
  ip?: string;
  userAgent?: string;
}

export interface AuditEntry {
  action: AuditAction;
  outcome: AuditOutcome;
  actorId?: Types.ObjectId | string | null;
  actorEmail?: string | null;
  resourceType?: string | null;
  resourceId?: string | null;
  request?: AuditRequestContext;
  metadata?: Record<string, unknown>;
}

export function auditContextFromRequest(request: Request): AuditRequestContext {
  return {
    requestId: String(request.id),
    ip: request.ip,
    userAgent: request.get('user-agent')?.slice(0, 220),
  };
}

/**
 * Write an audit entry without ever failing the caller's request. Passwords,
 * hashes and tokens must never be placed in `metadata`.
 */
export async function recordAudit(entry: AuditEntry): Promise<void> {
  try {
    await AuditLog.create({
      action: entry.action,
      outcome: entry.outcome,
      actorId: entry.actorId ?? null,
      actorEmail: entry.actorEmail ?? null,
      resourceType: entry.resourceType ?? null,
      resourceId: entry.resourceId ?? null,
      requestId: entry.request?.requestId ?? null,
      ip: entry.request?.ip ?? null,
      userAgent: entry.request?.userAgent ?? null,
      metadata: entry.metadata,
    });
  } catch (error) {
    logger.error({ err: error, action: entry.action }, 'failed to write audit log');
  }
}
