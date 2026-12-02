import { Router } from 'express';

import { authController } from '../controllers/auth.controller';
import { authenticate } from '../middleware/authenticate';
import { buildAuthRateLimiter } from '../middleware/auth-rate-limit';
import { validateBody } from '../middleware/validate';
import { loginSchema, registerSchema } from '../schemas/auth.schema';

export function createAuthRouter(): Router {
  const router = Router();
  const authLimiter = buildAuthRateLimiter();

  router.post('/register', authLimiter, validateBody(registerSchema), authController.register);
  router.post('/login', authLimiter, validateBody(loginSchema), authController.login);
  router.post('/refresh', authLimiter, authController.refresh);
  router.post('/logout', authLimiter, authController.logout);
  router.get('/me', authenticate, authController.me);

  return router;
}
