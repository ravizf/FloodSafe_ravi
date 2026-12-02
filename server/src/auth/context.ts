import type { Request } from 'express';

import type { AccessTokenPayload } from './tokens';
import type { UserDocument } from '../models/User';
import { UnauthorizedError } from '../utils/errors';

export interface AuthContext {
  user: UserDocument;
  token: AccessTokenPayload;
}

export function requireAuthContext(request: Request): AuthContext {
  if (!request.auth) {
    throw new UnauthorizedError();
  }
  return request.auth;
}
