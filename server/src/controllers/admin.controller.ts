import type { RequestHandler } from 'express';
import { isValidObjectId } from 'mongoose';

import { requireAuthContext } from '../auth/context';
import { auditContextFromRequest } from '../services/audit.service';
import {
  changeUserRole,
  changeUserStatus,
  listAuditLogs,
  listUsers,
  setLegacyUserLink,
} from '../services/user.service';
import { NotFoundError } from '../utils/errors';
import type {
  AuditLogQuery,
  LegacyLinkInput,
  RoleChangeInput,
  StatusChangeInput,
  UserListQuery,
} from '../schemas/admin.schema';

function targetIdOf(value: string | string[] | undefined): string {
  const id = Array.isArray(value) ? value[0] : value;
  if (!id || !isValidObjectId(id)) {
    throw new NotFoundError('User not found.');
  }
  return id;
}

export const adminController: {
  listUsers: RequestHandler;
  changeRole: RequestHandler;
  changeStatus: RequestHandler;
  setLegacyLink: RequestHandler;
  listAuditLogs: RequestHandler;
} = {
  listUsers: async (request, response, next) => {
    try {
      const query = request.validatedQuery as UserListQuery;
      response.status(200).json(await listUsers(query));
    } catch (error) {
      next(error);
    }
  },

  changeRole: async (request, response, next) => {
    try {
      const { user } = requireAuthContext(request);
      const body = request.body as RoleChangeInput;
      const updated = await changeUserRole(
        user,
        targetIdOf(request.params.id),
        body.role,
        auditContextFromRequest(request),
      );
      response.status(200).json({ user: updated });
    } catch (error) {
      next(error);
    }
  },

  changeStatus: async (request, response, next) => {
    try {
      const { user } = requireAuthContext(request);
      const body = request.body as StatusChangeInput;
      const updated = await changeUserStatus(
        user,
        targetIdOf(request.params.id),
        body.status,
        auditContextFromRequest(request),
      );
      response.status(200).json({ user: updated });
    } catch (error) {
      next(error);
    }
  },

  setLegacyLink: async (request, response, next) => {
    try {
      const { user } = requireAuthContext(request);
      const body = request.body as LegacyLinkInput;
      const updated = await setLegacyUserLink(
        user,
        targetIdOf(request.params.id),
        body.legacyUserId,
        auditContextFromRequest(request),
      );
      response.status(200).json({ user: updated });
    } catch (error) {
      next(error);
    }
  },

  listAuditLogs: async (request, response, next) => {
    try {
      const query = request.validatedQuery as AuditLogQuery;
      response.status(200).json(await listAuditLogs(query));
    } catch (error) {
      next(error);
    }
  },
};
