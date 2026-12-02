import { Router, type RequestHandler } from 'express';
import { rateLimit } from 'express-rate-limit';
import { z } from 'zod';

import { consumeServiceAssertion, introspectAccessToken, verifyFastApiIntrospectionAssertion } from '../auth/introspection';
import { validateBody } from '../middleware/validate';
import { UnauthorizedError } from '../utils/errors';

const requestSchema = z.object({ accessToken: z.string().min(1).max(8192) }).strict();

const authenticateFastApi: RequestHandler = (request, _response, next) => {
  const authorization = request.header('authorization');
  const match = authorization ? /^Bearer ([A-Za-z0-9._~-]+)$/i.exec(authorization) : null;
  const body = request.body as z.infer<typeof requestSchema>;
  if (!match) {
    next(new UnauthorizedError('Service authentication failed.', 'SERVICE_AUTH_INVALID'));
    return;
  }

  try {
    const { jti } = verifyFastApiIntrospectionAssertion(match[1] ?? '', body.accessToken);
    consumeServiceAssertion(jti);
    next();
  } catch (error) {
    next(error);
  }
};

export function createInternalAuthRouter(): Router {
  const router = Router();
  router.post(
    '/introspect',
    rateLimit({ windowMs: 60_000, limit: 120, standardHeaders: true, legacyHeaders: false }),
    validateBody(requestSchema),
    authenticateFastApi,
    async (request, response, next) => {
      try {
        const body = request.body as z.infer<typeof requestSchema>;
        response.status(200).json(await introspectAccessToken(body.accessToken));
      } catch (error) {
        next(error);
      }
    },
  );
  return router;
}
