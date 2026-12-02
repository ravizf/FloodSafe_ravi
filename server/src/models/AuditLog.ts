import { Schema, model, type Types } from 'mongoose';

export const AUDIT_ACTIONS = [
  'AUTH_REGISTER',
  'AUTH_LOGIN_SUCCESS',
  'AUTH_LOGIN_FAILURE',
  'AUTH_LOGOUT',
  'AUTH_REFRESH_REUSE',
  'USER_ROLE_CHANGED',
  'USER_STATUS_CHANGED',
  'USER_LEGACY_LINK_CHANGED',
  'ADMIN_SEEDED',
  'ALERT_CREATED', 'ALERT_UPDATED', 'ALERT_STATUS_CHANGED',
  'INCIDENT_CREATED', 'INCIDENT_UPDATED', 'INCIDENT_ASSIGNED', 'INCIDENT_STATUS_CHANGED',
  'TEAM_CREATED', 'TEAM_UPDATED', 'TEAM_AVAILABILITY_CHANGED',
] as const;

export type AuditAction = (typeof AUDIT_ACTIONS)[number];
export type AuditOutcome = 'SUCCESS' | 'FAILURE';

export interface AuditLogAttrs {
  action: AuditAction;
  outcome: AuditOutcome;
  actorId?: Types.ObjectId | null;
  actorEmail?: string | null;
  resourceType?: string | null;
  resourceId?: string | null;
  requestId?: string | null;
  ip?: string | null;
  userAgent?: string | null;
  metadata?: Record<string, unknown>;
  createdAt?: Date;
}

/**
 * Append-only operational audit trail. Callers pass explicit, non-sensitive
 * fields; passwords, hashes, bearer tokens and refresh tokens are never
 * accepted by this schema.
 */
const auditLogSchema = new Schema<AuditLogAttrs>(
  {
    action: { type: String, enum: AUDIT_ACTIONS, required: true },
    outcome: { type: String, enum: ['SUCCESS', 'FAILURE'], required: true },
    actorId: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    actorEmail: { type: String, default: null, maxlength: 254 },
    resourceType: { type: String, default: null, maxlength: 60 },
    resourceId: { type: String, default: null, maxlength: 120 },
    requestId: { type: String, default: null, maxlength: 128 },
    ip: { type: String, default: null, maxlength: 64 },
    userAgent: { type: String, default: null, maxlength: 220 },
    metadata: { type: Schema.Types.Mixed, default: undefined },
  },
  {
    timestamps: { createdAt: true, updatedAt: false },
  },
);

auditLogSchema.index({ createdAt: -1 });
auditLogSchema.index({ actorId: 1, createdAt: -1 });
auditLogSchema.index({ action: 1, createdAt: -1 });

export const AuditLog = model<AuditLogAttrs>('AuditLog', auditLogSchema);
