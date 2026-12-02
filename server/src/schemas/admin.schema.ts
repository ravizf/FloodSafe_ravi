import { z } from 'zod';

import { APP_ROLES } from '../auth/permissions';
import { AUDIT_ACTIONS } from '../models/AuditLog';

const objectIdSchema = z.string().regex(/^[a-f\d]{24}$/i, 'A valid identifier is required.');

export const roleChangeSchema = z
  .object({
    role: z.enum(APP_ROLES),
  })
  .strict();

export const statusChangeSchema = z
  .object({
    status: z.enum(['ACTIVE', 'SUSPENDED']),
  })
  .strict();

export const legacyLinkSchema = z
  .object({
    legacyUserId: z
      .string()
      .regex(/^\d{1,19}$/, 'legacyUserId must be a positive numeric identifier.')
      .nullable(),
  })
  .strict();

export const userListQuerySchema = z
  .object({
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(100).default(20),
    role: z.enum(APP_ROLES).optional(),
    status: z.enum(['ACTIVE', 'SUSPENDED']).optional(),
  })
  .strict();

export const auditLogQuerySchema = z
  .object({
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(100).default(20),
    action: z.enum(AUDIT_ACTIONS).optional(),
    actorId: objectIdSchema.optional(),
  })
  .strict();

export type RoleChangeInput = z.infer<typeof roleChangeSchema>;
export type StatusChangeInput = z.infer<typeof statusChangeSchema>;
export type LegacyLinkInput = z.infer<typeof legacyLinkSchema>;
export type UserListQuery = z.infer<typeof userListQuerySchema>;
export type AuditLogQuery = z.infer<typeof auditLogQuerySchema>;
