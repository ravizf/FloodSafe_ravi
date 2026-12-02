import type { RequestHandler } from 'express';

import { roleHasPermission, type Permission } from '../auth/permissions';
import { ForbiddenError, UnauthorizedError } from '../utils/errors';

/**
 * Enforce a permission from the central matrix using the user's current role
 * from the database, not the role embedded in the access token.
 */
export function authorize(permission: Permission): RequestHandler {
  return (request, _response, next) => {
    try {
      if (!request.auth) {
        throw new UnauthorizedError();
      }

      if (!roleHasPermission(request.auth.user.role, permission)) {
        throw new ForbiddenError(`Missing required permission: ${permission}.`, 'PERMISSION_DENIED');
      }

      next();
    } catch (error) {
      next(error);
    }
  };
}
