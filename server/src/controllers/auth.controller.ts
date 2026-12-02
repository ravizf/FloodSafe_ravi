import type { RequestHandler } from 'express';

import { assertCsrf, readRefreshCookie, setAuthCookies, clearAuthCookies } from '../auth/cookies';
import { requireAuthContext } from '../auth/context';
import {
  login,
  logout,
  refresh,
  register,
  type AuthResult,
} from '../services/auth.service';
import { auditContextFromRequest } from '../services/audit.service';
import { toPublicUser } from '../services/user.service';
import { UnauthorizedError } from '../utils/errors';
import { verifyAccessToken } from '../auth/tokens';
import type { LoginInput, RegisterInput } from '../schemas/auth.schema';

function sessionBody(result: AuthResult): Omit<AuthResult, 'refreshToken'> {
  const { refreshToken: _refreshToken, ...body } = result;
  return body;
}

export const authController: {
  register: RequestHandler;
  login: RequestHandler;
  refresh: RequestHandler;
  logout: RequestHandler;
  me: RequestHandler;
} = {
  register: async (request, response, next) => {
    try {
      const result = await register(request.body as RegisterInput, auditContextFromRequest(request));
      setAuthCookies(response, result.refreshToken, result.csrfToken);
      response.status(201).json(sessionBody(result));
    } catch (error) {
      next(error);
    }
  },

  login: async (request, response, next) => {
    try {
      const result = await login(request.body as LoginInput, auditContextFromRequest(request));
      setAuthCookies(response, result.refreshToken, result.csrfToken);
      response.status(200).json(sessionBody(result));
    } catch (error) {
      next(error);
    }
  },

  refresh: async (request, response, next) => {
    try {
      assertCsrf(request);
      const rawRefreshToken = readRefreshCookie(request);
      if (!rawRefreshToken) {
        throw new UnauthorizedError('Refresh token is missing.', 'REFRESH_TOKEN_MISSING');
      }

      const result = await refresh(rawRefreshToken, auditContextFromRequest(request));
      setAuthCookies(response, result.refreshToken, result.csrfToken);
      response.status(200).json(sessionBody(result));
    } catch (error) {
      next(error);
    }
  },

  logout: async (request, response, next) => {
    try {
      assertCsrf(request);
      const header = request.header('authorization');
      const bearer = header && /^Bearer\s+(.+)$/i.exec(header)?.[1];
      let sessionId: string | undefined;
      if (bearer) {
        try {
          sessionId = verifyAccessToken(bearer.trim()).sid;
        } catch {
          // The refresh cookie can still revoke its family when the access JWT
          // has expired or is malformed.
        }
      }
      await logout(readRefreshCookie(request), sessionId, auditContextFromRequest(request));
      clearAuthCookies(response);
      response.status(200).json({ message: 'Signed out.' });
    } catch (error) {
      next(error);
    }
  },

  me: (request, response, next) => {
    try {
      const { user } = requireAuthContext(request);
      response.status(200).json({ user: toPublicUser(user) });
    } catch (error) {
      next(error);
    }
  },
};
