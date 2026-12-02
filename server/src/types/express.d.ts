import type { AccessTokenPayload } from '../auth/tokens';
import type { UserDocument } from '../models/User';

declare global {
  namespace Express {
    interface Request {
      id: string;
      auth?: {
        user: UserDocument;
        token: AccessTokenPayload;
      };
      validatedQuery?: unknown;
    }
  }
}

export {};
