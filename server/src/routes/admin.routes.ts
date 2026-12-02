import { Router } from 'express';

import { PERMISSIONS } from '../auth/permissions';
import { adminController } from '../controllers/admin.controller';
import { authenticate } from '../middleware/authenticate';
import { authorize } from '../middleware/authorize';
import { validateBody, validateQuery } from '../middleware/validate';
import {
  auditLogQuerySchema,
  legacyLinkSchema,
  roleChangeSchema,
  statusChangeSchema,
  userListQuerySchema,
} from '../schemas/admin.schema';

export function createAdminRouter(): Router {
  const router = Router();

  router.use(authenticate);

  router.get(
    '/users',
    authorize(PERMISSIONS.USER_MANAGE),
    validateQuery(userListQuerySchema),
    adminController.listUsers,
  );

  router.patch(
    '/users/:id/role',
    authorize(PERMISSIONS.USER_MANAGE),
    validateBody(roleChangeSchema),
    adminController.changeRole,
  );

  router.patch(
    '/users/:id/status',
    authorize(PERMISSIONS.USER_MANAGE),
    validateBody(statusChangeSchema),
    adminController.changeStatus,
  );

  router.patch(
    '/users/:id/legacy-link',
    authorize(PERMISSIONS.USER_MANAGE),
    validateBody(legacyLinkSchema),
    adminController.setLegacyLink,
  );

  router.get(
    '/audit-logs',
    authorize(PERMISSIONS.AUDIT_READ),
    validateQuery(auditLogQuerySchema),
    adminController.listAuditLogs,
  );

  return router;
}
